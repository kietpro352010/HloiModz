import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
import React from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const revalidatePathMock = vi.fn();
const updateTagMock = vi.fn();
vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  updateTag: (...args: unknown[]) => updateTagMock(...args),
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
  revalidateTag: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: vi.fn((target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  }),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/tickets",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.55" }),
  cookies: async () => ({ getAll: () => [] }),
}));

const dispatchAdminAlertMock = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/notifications/admin-alerts", () => ({
  dispatchAdminAlert: (...args: unknown[]) => dispatchAdminAlertMock(...args),
}));

import TicketDetailPage from "@/app/(member)/tickets/[id]/page";
import {
  createTicketAction,
  replyTicketAction,
} from "@/app/(member)/tickets/actions";
import AdminTicketsPage from "@/app/admin/tickets/page";
import { adminReplyTicketAction } from "@/app/admin/tickets/actions";
import { resolveUnmatchedBankTransferAction } from "@/app/admin/transactions/actions";
import { POST as postLicenseVerify } from "@/app/api/v1/license/verify/route";
import * as authGuards from "@/lib/auth/guards";
import * as supabaseAdmin from "@/lib/supabase/admin";
import * as supabaseServer from "@/lib/supabase/server";
import type { Profile } from "@/lib/supabase/types";
import { extractOwnedTicketVaultPath } from "@/lib/utils/private-vault";
import { resetRateLimitL1Cache } from "@/lib/utils/rate-limit";
import { parseSiteSettingsWithFallback } from "@/lib/validation/settings";

const ROOT = process.cwd();
const SUPABASE_TEST_ORIGIN = "https://shopvault-v121.supabase.co";

function assertSafeIdentifier(ident: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(ident)) {
    throw new Error(`Unsafe SQL identifier: ${ident}`);
  }
  return `"${ident}"`;
}

function normalizePgRow<T = Record<string, unknown>>(
  row: Record<string, unknown>
): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (typeof v === "bigint") {
      out[k] = Number(v);
    } else if (v instanceof Date) {
      out[k] = v.toISOString();
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

async function renderRscElementToHtml(element: React.ReactElement): Promise<string> {
  const stream = await renderToReadableStream(element);
  await stream.allReady;
  return await new Response(stream).text();
}

function createPGliteRunner(db: PGlite) {
  let queue: Promise<void> = Promise.resolve();

  function runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    const task = queue.then(fn, fn);
    queue = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  }

  async function asRole<T>(
    role: "anon" | "authenticated" | "service_role",
    userId: string | null,
    fn: () => Promise<T>
  ): Promise<T> {
    return runExclusive(async () => {
      await db.exec("BEGIN");
      try {
        await db.query(
          `SELECT set_config('request.jwt.claim.sub', $1, true),
                  set_config('request.jwt.claims', $2, true)`,
          [
            userId ?? "",
            JSON.stringify(userId ? { sub: userId, role } : { role }),
          ]
        );
        await db.exec(`SET LOCAL ROLE ${role}`);
        const result = await fn();
        await db.exec("COMMIT");
        return result;
      } catch (err) {
        await db.exec("ROLLBACK");
        throw err;
      }
    });
  }

  return { asRole, runExclusive };
}

async function bootstrapPgliteRolesAndSchemas(db: PGlite): Promise<void> {
  await db.exec(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        CREATE ROLE anon NOLOGIN;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        CREATE ROLE authenticated NOLOGIN;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        CREATE ROLE service_role NOLOGIN BYPASSRLS;
      END IF;
    END $$;

    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE auth.users (
      id uuid PRIMARY KEY,
      email text,
      raw_user_meta_data jsonb DEFAULT '{}'::jsonb,
      raw_app_meta_data jsonb DEFAULT '{}'::jsonb,
      created_at timestamptz DEFAULT now()
    );
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT COALESCE(
        NULLIF(current_setting('request.jwt.claim.sub', true), ''),
        NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'), '')
      )::uuid;
    $$;
    CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
      SELECT COALESCE(
        NULLIF(current_setting('request.jwt.claims', true), '')::jsonb,
        '{}'::jsonb
      );
    $$;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION auth.jwt() TO anon, authenticated, service_role;
    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

    CREATE SCHEMA IF NOT EXISTS storage;
    CREATE TABLE storage.buckets (
      id text PRIMARY KEY,
      name text NOT NULL,
      public boolean NOT NULL DEFAULT false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    CREATE TABLE storage.objects (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      bucket_id text NOT NULL REFERENCES storage.buckets(id) ON DELETE CASCADE,
      name text NOT NULL,
      owner uuid,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;
    GRANT SELECT ON storage.buckets TO anon, authenticated, service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated, service_role;
  `);
}

async function grantServiceRoleDefaults(db: PGlite): Promise<void> {
  await db.exec(`
    GRANT ALL ON ALL TABLES IN SCHEMA auth TO service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA storage TO service_role;
    GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;
  `);
}

function createPgliteSupabaseClient(
  db: PGlite,
  runner: ReturnType<typeof createPGliteRunner>,
  options: {
    role: "authenticated" | "service_role";
    userId: string | null;
    onCreateSignedUrl?: (bucketId: string, objectPath: string) => void;
    onTableQuery?: (table: string, op: string) => void;
  }
) {
  const RPC_SQL_MAP: Record<
    string,
    { sql: string; buildParams: (args: Record<string, unknown>) => unknown[] }
  > = {
    consume_rate_limit: {
      sql: `SELECT public.consume_rate_limit($1::text, $2::integer, $3::integer) AS data`,
      buildParams: (a) => [a.p_key, a.p_limit, a.p_window_seconds],
    },
    admin_resolve_unmatched_transfer: {
      sql: `SELECT public.admin_resolve_unmatched_transfer($1::uuid, $2::text, $3::uuid, $4::uuid, $5::text, $6::boolean) AS data`,
      buildParams: (a) => [
        a.p_transfer_id,
        a.p_action,
        a.p_target_user_id ?? null,
        a.p_deposit_id ?? null,
        a.p_note ?? "",
        Boolean(a.p_ignore_matched_deposit),
      ],
    },
    create_support_ticket: {
      sql: `SELECT public.create_support_ticket($1::text, $2::text, $3::text, $4::uuid, $5::text) AS data`,
      buildParams: (a) => [
        a.p_category,
        a.p_subject,
        a.p_message,
        a.p_order_id ?? null,
        a.p_attachment_url ?? null,
      ],
    },
    reply_support_ticket: {
      sql: `SELECT public.reply_support_ticket($1::uuid, $2::text, $3::text) AS data`,
      buildParams: (a) => [
        a.p_ticket_id,
        a.p_message,
        a.p_attachment_url ?? null,
      ],
    },
    get_my_order_keys: {
      sql: `SELECT COALESCE(jsonb_agg(r), '[]'::jsonb) AS data FROM public.get_my_order_keys($1::uuid) AS r`,
      buildParams: (a) => [a.p_order_id],
    },
  };

  function createTableBuilder(tableName: string) {
    const safeTable = `public.${assertSafeIdentifier(tableName)}`;
    let op: "select" | "insert" | "update" | "delete" = "select";
    let selectCols = "*";
    let selectCountExact = false;
    let payloadData: Record<string, unknown> | null = null;
    const whereClauses: Array<(nextParam: (val: unknown) => string) => string> = [];
    const orderClauses: string[] = [];
    let rangeFrom: number | null = null;
    let rangeTo: number | null = null;
    let limitCount: number | null = null;
    let wantMaybeSingle = false;
    let wantReturnSelect = false;

    async function executeQuery(): Promise<{
      data: unknown;
      count?: number | null;
      error: { code?: string; message: string; details?: string } | null;
    }> {
      options.onTableQuery?.(tableName, op);
      try {
        return await runner.asRole(options.role, options.userId, async () => {
          const params: unknown[] = [];
          const nextParam = (val: unknown): string => {
            params.push(val);
            return `$${params.length}`;
          };

          const buildWhereSql = () =>
            whereClauses.length > 0
              ? ` WHERE ${whereClauses.map((fn) => fn(nextParam)).join(" AND ")}`
              : "";

          if (op === "insert" && payloadData) {
            const keys = Object.keys(payloadData);
            const colsSql = keys.map(assertSafeIdentifier).join(", ");
            const valsSql = keys
              .map((k) => {
                const v = payloadData![k];
                if (v !== null && typeof v === "object" && !(v instanceof Date)) {
                  return `${nextParam(JSON.stringify(v))}::jsonb`;
                }
                return nextParam(v ?? null);
              })
              .join(", ");
            const res = await db.query<Record<string, unknown>>(
              `INSERT INTO ${safeTable} (${colsSql}) VALUES (${valsSql}) RETURNING *`,
              params
            );
            const rows = res.rows.map((r) => normalizePgRow(r));
            return {
              data: wantMaybeSingle ? (rows[0] ?? null) : rows,
              error: null,
            };
          }

          if (op === "update" && payloadData) {
            const keys = Object.keys(payloadData);
            const setSql = keys
              .map((k) => {
                const v = payloadData![k];
                if (v !== null && typeof v === "object" && !(v instanceof Date)) {
                  return `${assertSafeIdentifier(k)} = ${nextParam(JSON.stringify(v))}::jsonb`;
                }
                return `${assertSafeIdentifier(k)} = ${nextParam(v ?? null)}`;
              })
              .join(", ");
            const whereSql = buildWhereSql();
            const res = await db.query<Record<string, unknown>>(
              `UPDATE ${safeTable} SET ${setSql}${whereSql} RETURNING *`,
              params
            );
            const rows = res.rows.map((r) => normalizePgRow(r));
            return {
              data: wantMaybeSingle
                ? (rows[0] ?? null)
                : wantReturnSelect
                  ? rows
                  : null,
              error: null,
            };
          }

          if (op === "delete") {
            const whereSql = buildWhereSql();
            const res = await db.query<Record<string, unknown>>(
              `DELETE FROM ${safeTable}${whereSql} RETURNING *`,
              params
            );
            return { data: res.rows.map((r) => normalizePgRow(r)), error: null };
          }

          const whereSql = buildWhereSql();
          let exactCount: number | undefined;
          if (selectCountExact) {
            const cntRes = await db.query<{ cnt: number }>(
              `SELECT COUNT(*)::integer AS cnt FROM ${safeTable}${whereSql}`,
              params
            );
            exactCount = cntRes.rows[0]?.cnt ?? 0;
          }

          const colsSql =
            selectCols.trim() === "*"
              ? "*"
              : selectCols
                  .split(",")
                  .map((c) => assertSafeIdentifier(c.trim()))
                  .join(", ");
          const orderSql =
            orderClauses.length > 0 ? ` ORDER BY ${orderClauses.join(", ")}` : "";
          let paginationSql = "";
          if (rangeFrom !== null && rangeTo !== null) {
            const count = Math.max(0, rangeTo - rangeFrom + 1);
            paginationSql = ` LIMIT ${count} OFFSET ${Math.max(0, rangeFrom)}`;
          } else if (limitCount !== null) {
            paginationSql = ` LIMIT ${Math.max(0, Math.floor(limitCount))}`;
          }

          const res = await db.query<Record<string, unknown>>(
            `SELECT ${colsSql} FROM ${safeTable}${whereSql}${orderSql}${paginationSql}`,
            params
          );
          const rows = res.rows.map((r) => normalizePgRow(r));
          return {
            data: wantMaybeSingle ? (rows[0] ?? null) : rows,
            count: exactCount,
            error: null,
          };
        });
      } catch (err) {
        const pgErr = err as { code?: string; message?: string; detail?: string };
        return {
          data: null,
          error: {
            code: pgErr.code,
            message: pgErr.message ?? String(err),
            details: pgErr.detail,
          },
        };
      }
    }

    const builder = {
      select(cols = "*", opts?: { count?: "exact" }) {
        if (op === "insert" || op === "update") {
          wantReturnSelect = true;
        } else {
          op = "select";
          selectCols = cols;
          selectCountExact = opts?.count === "exact";
        }
        return builder;
      },
      insert(row: Record<string, unknown>) {
        op = "insert";
        payloadData = row;
        return builder;
      },
      update(patch: Record<string, unknown>) {
        op = "update";
        payloadData = patch;
        return builder;
      },
      delete() {
        op = "delete";
        return builder;
      },
      eq(col: string, val: unknown) {
        const safeCol = assertSafeIdentifier(col);
        whereClauses.push((nextParam) => `${safeCol} = ${nextParam(val)}`);
        return builder;
      },
      is(col: string, val: null | boolean) {
        const safeCol = assertSafeIdentifier(col);
        if (val === null) {
          whereClauses.push(() => `${safeCol} IS NULL`);
        } else {
          whereClauses.push(
            () => `${safeCol} IS ${val ? "TRUE" : "FALSE"}`
          );
        }
        return builder;
      },
      in(col: string, vals: unknown[]) {
        const safeCol = assertSafeIdentifier(col);
        if (vals.length === 0) {
          whereClauses.push(() => "FALSE");
        } else {
          whereClauses.push(
            (nextParam) =>
              `${safeCol} IN (${vals.map((v) => nextParam(v)).join(", ")})`
          );
        }
        return builder;
      },
      or(expr: string) {
        const parts = expr
          .split(",")
          .map((p) => p.trim())
          .filter(Boolean);
        whereClauses.push((nextParam) => {
          const sqlParts = parts.map((part) => {
            const ilikeMatch = /^([a-zA-Z_][a-zA-Z0-9_]*)\.ilike\.(.+)$/.exec(part);
            if (ilikeMatch) {
              const rawVal = ilikeMatch[2]!.replace(/^"+|"+$/g, "");
              return `${assertSafeIdentifier(ilikeMatch[1]!)} ILIKE ${nextParam(rawVal)}`;
            }
            const eqMatch = /^([a-zA-Z_][a-zA-Z0-9_]*)\.eq\.(.+)$/.exec(part);
            if (eqMatch) {
              const rawVal = eqMatch[2]!.replace(/^"+|"+$/g, "");
              return `${assertSafeIdentifier(eqMatch[1]!)} = ${nextParam(rawVal)}`;
            }
            return "FALSE";
          });
          return `(${sqlParts.join(" OR ")})`;
        });
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        const dir = opts?.ascending === false ? "DESC" : "ASC";
        orderClauses.push(`${assertSafeIdentifier(col)} ${dir}`);
        return builder;
      },
      range(from: number, to: number) {
        rangeFrom = from;
        rangeTo = to;
        return builder;
      },
      limit(n: number) {
        limitCount = n;
        return builder;
      },
      maybeSingle() {
        wantMaybeSingle = true;
        if (limitCount === null) limitCount = 1;
        return executeQuery();
      },
      then<TResult1 = unknown, TResult2 = never>(
        onfulfilled?:
          | ((value: Awaited<ReturnType<typeof executeQuery>>) => TResult1 | PromiseLike<TResult1>)
          | null,
        onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
      ) {
        return executeQuery().then(onfulfilled, onrejected);
      },
    };

    return builder;
  }

  return {
    from(table: string) {
      return createTableBuilder(table);
    },
    async rpc(fnName: string, args: Record<string, unknown> = {}) {
      const def = RPC_SQL_MAP[fnName];
      if (!def) {
        return {
          data: null,
          error: { code: "PGRST202", message: `Unmapped RPC: ${fnName}` },
        };
      }
      try {
        const data = await runner.asRole(options.role, options.userId, async () => {
          const res = await db.query<{ data: unknown }>(
            def.sql,
            def.buildParams(args)
          );
          return res.rows[0]?.data ?? null;
        });
        return { data, error: null };
      } catch (err) {
        const pgErr = err as { code?: string; message?: string; detail?: string };
        return {
          data: null,
          error: {
            code: pgErr.code,
            message: pgErr.message ?? String(err),
            details: pgErr.detail,
          },
        };
      }
    },
    storage: {
      from(bucketId: string) {
        return {
          async createSignedUrl(
            objectPath: string,
            expiresIn: number,
            opts?: { download?: string | boolean }
          ) {
            options.onCreateSignedUrl?.(bucketId, objectPath);
            const dl =
              typeof opts?.download === "string"
                ? `&download=${encodeURIComponent(opts.download)}`
                : "";
            return {
              data: {
                signedUrl: `${SUPABASE_TEST_ORIGIN}/storage/v1/object/sign/${bucketId}/${objectPath}?token=signed-ttl-${expiresIn}${dl}`,
              },
              error: null,
            };
          },
        };
      },
    },
  };
}

function makeMockProfile(
  id: string,
  username: string,
  role: "admin" | "staff" | "member",
  staffPermissions: Record<string, boolean> = {}
): Profile {
  return {
    id,
    username,
    email: `${username}@users.hloimods.local`,
    full_name: username,
    avatar_url: null,
    role,
    balance: 0,
    bonus_balance: 0,
    is_banned: false,
    banned_reason: null,
    staff_permissions: staffPermissions,
    created_at: "2026-12-04T00:00:00.000Z",
    updated_at: "2026-12-04T00:00:00.000Z",
  };
}

const OWNER_ID = "d0000000-0000-4000-8000-000000000001";
const STAFF_SUPPORT_ID = "d0000000-0000-4000-8000-000000000002";
const USER_A_ID = "e0000000-0000-4000-8000-000000000001";
const USER_B_ID = "e0000000-0000-4000-8000-000000000002";
const USER_CASH_POS_ID = "e0000000-0000-4000-8000-000000000003";
const USER_CLAWBACK_ID = "e0000000-0000-4000-8000-000000000004";
const USER_FUZZ_ID = "e0000000-0000-4000-8000-000000000005";
const USER_TICKET_ATTACKER_ID = "e0000000-0000-4000-8000-000000000006";
const USER_TICKET_VICTIM_ID = "e0000000-0000-4000-8000-000000000007";
const USER_LICENSE_BUYER_ID = "e0000000-0000-4000-8000-000000000008";

const PROD_FIXED_ID = "f0000000-0000-4000-8000-000000000001";
const PROD_KEY_A_ID = "f0000000-0000-4000-8000-000000000002";
const PROD_KEY_B_OPT_HWID_ID = "f0000000-0000-4000-8000-000000000003";
const PROD_KEY_C_REQ_HWID_ID = "f0000000-0000-4000-8000-000000000004";

describe("HLoi Mods v12.1 Surgical Hardening & Smoothness Regression Lock Suite (Real PGlite 0001..0021 + Idempotent full-setup.sql)", () => {
  let db: PGlite;
  let runner: ReturnType<typeof createPGliteRunner>;
  let migrationsLoaded: string[] = [];

  beforeAll(async () => {
    db = new PGlite();
    await bootstrapPgliteRolesAndSchemas(db);

    const migDir = path.join(ROOT, "supabase/migrations");
    migrationsLoaded = fs
      .readdirSync(migDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of migrationsLoaded) {
      await db.exec(fs.readFileSync(path.join(migDir, file), "utf8"));
    }
    await grantServiceRoleDefaults(db);

    runner = createPGliteRunner(db);

    await runner.asRole("service_role", null, async () => {
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
          ($1, 'owner121@users.hloimods.local',      '{"username":"owner_v121"}'::jsonb),
          ($2, 'support121@users.hloimods.local',    '{"username":"staff_support"}'::jsonb),
          ($3, 'user_a@users.hloimods.local',        '{"username":"user_a"}'::jsonb),
          ($4, 'user_b@users.hloimods.local',        '{"username":"user_b"}'::jsonb),
          ($5, 'cash_pos@users.hloimods.local',      '{"username":"cash_pos"}'::jsonb),
          ($6, 'clawback@users.hloimods.local',      '{"username":"clawback"}'::jsonb),
          ($7, 'fuzzer121@users.hloimods.local',     '{"username":"fuzzer121"}'::jsonb),
          ($8, 'tck_attacker@users.hloimods.local',  '{"username":"tck_attacker"}'::jsonb),
          ($9, 'tck_victim@users.hloimods.local',    '{"username":"tck_victim"}'::jsonb),
          ($10,'lic_buyer@users.hloimods.local',     '{"username":"lic_buyer"}'::jsonb)`,
        [
          OWNER_ID,
          STAFF_SUPPORT_ID,
          USER_A_ID,
          USER_B_ID,
          USER_CASH_POS_ID,
          USER_CLAWBACK_ID,
          USER_FUZZ_ID,
          USER_TICKET_ATTACKER_ID,
          USER_TICKET_VICTIM_ID,
          USER_LICENSE_BUYER_ID,
        ]
      );

      await db.query(
        `UPDATE public.profiles SET role = 'admin', username = 'owner_v121' WHERE id = $1::uuid`,
        [OWNER_ID]
      );
      await db.query(
        `UPDATE public.profiles
         SET role = 'staff',
             username = 'staff_support',
             staff_permissions = '{"manage_orders": true, "manage_deposits": true}'::jsonb
         WHERE id = $1::uuid`,
        [STAFF_SUPPORT_ID]
      );
      await db.query(
        `UPDATE public.profiles SET username = 'user_a' WHERE id = $1::uuid`,
        [USER_A_ID]
      );
      await db.query(
        `UPDATE public.profiles SET username = 'user_b' WHERE id = $1::uuid`,
        [USER_B_ID]
      );

      await db.query(
        `INSERT INTO public.products (
           id, name, slug, price, cost_price, is_visible, is_on_sale,
           product_mode, stock_limit, free_public_code, product_specs
         ) VALUES
           ($1::uuid, 'Instant Fixed Pack v12.1', 'instant-fixed-pack-v121', 100000, 20000, true, true,
            'paid_auto', 100, 'FIXED-V121-ACCESS-CODE', '{"auto_delivery_kind":"fixed"}'::jsonb),
           ($2::uuid, 'Legacy Key Product A', 'legacy-key-product-a', 50000, 10000, true, true,
            'paid_auto', NULL, NULL, '{"auto_delivery_kind":"key_pool","hwid_lock":true}'::jsonb),
           ($3::uuid, 'Active Key Product B (Optional HWID)', 'active-key-product-b', 50000, 10000, true, true,
            'paid_auto', NULL, NULL, '{"auto_delivery_kind":"key_pool","hwid_lock":true,"require_hwid":false}'::jsonb),
           ($4::uuid, 'Strict Key Product C (Required HWID)', 'strict-key-product-c', 50000, 10000, true, true,
            'paid_auto', NULL, NULL, '{"auto_delivery_kind":"key_pool","hwid_lock":true,"require_hwid":true}'::jsonb)`,
        [
          PROD_FIXED_ID,
          PROD_KEY_A_ID,
          PROD_KEY_B_OPT_HWID_ID,
          PROD_KEY_C_REQ_HWID_ID,
        ]
      );
    });
  }, 60_000);

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    resetRateLimitL1Cache();
    revalidatePathMock.mockReset();
    updateTagMock.mockReset();
    dispatchAdminAlertMock.mockClear();
  });

  afterAll(async () => {
    if (db) {
      await db.close();
    }
  });

  it("0. Schema & Bundle Parity: loads all 24 migrations (0001..0024) and executes supabase/full-setup.sql twice consecutively with 0 errors", async () => {
    expect(migrationsLoaded.length).toBe(24);
    expect(migrationsLoaded.at(-1)).toBe(
      "202612060024_v14_0_postgres_rls_initplan_fk_indexes_and_hwid_telemetry.sql"
    );

    const bundleSql = fs.readFileSync(
      path.join(ROOT, "supabase/full-setup.sql"),
      "utf8"
    );
    const bundleDb = new PGlite();
    try {
      await bootstrapPgliteRolesAndSchemas(bundleDb);
      // 1st fresh install + 2nd idempotent re-run must both succeed cleanly!
      await bundleDb.exec(bundleSql);
      await bundleDb.exec(bundleSql);

      const fnCheck = await bundleDb.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt
         FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public'
           AND p.proname IN (
             'admin_resolve_unmatched_transfer',
             'update_pending_deposit_checkout_intent',
             'is_product_hwid_lock_enabled',
             'verify_license_key'
           )`
      );
      expect(fnCheck.rows[0]?.cnt).toBe(4);
    } finally {
      await bundleDb.close();
    }
  });

  it("1. [P0-01] & [P1-04] Unmatched Bank Transfers & transactions/actions.ts: overrides matched_user_id via @user_b, honors ignoreMatchedDeposit on cancelled deposits, awards topup_bonus_tiers, blocks DEPOSIT_USER_MISMATCH, and auto-fulfills expired/pending intents", async () => {
    // Enable 10% top-up bonus for deposits >= 100,000 VND
    await runner.asRole("authenticated", OWNER_ID, async () => {
      await db.query(
        `SELECT public.admin_patch_site_settings_section(
           'general',
           '{"topup_bonus_tiers":[{"min_amount":100000,"bonus_percent":10}]}'::jsonb,
           'Enable 10% topup bonus for v12.1 test'
         )`
      );
    });

    try {
      // User_A creates a 200,000 VND deposit with checkout_intent, then CANCELS it
      const depCancelledOfA = await runner.asRole(
        "authenticated",
        USER_A_ID,
        async () => {
          const r = await db.query<{
            dep: { id: string; transfer_note: string };
          }>(
            `SELECT public.create_manual_deposit_request(200000, '', $1::jsonb) AS dep`,
            [
              JSON.stringify({
                kind: "single",
                product_id: PROD_FIXED_ID,
                quantity: 1,
                expected_total_amount: 100_000,
              }),
            ]
          );
          return r.rows[0]!.dep;
        }
      );
      await runner.asRole("authenticated", USER_A_ID, async () => {
        await db.query(`SELECT public.cancel_my_pending_deposit($1::uuid)`, [
          depCancelledOfA.id,
        ]);
      });

      // Unmatched transfer arrives carrying suggested matched_user_id = User_A & matched_deposit_id = depCancelledOfA
      const unmatched1 = await runner.asRole("service_role", null, async () => {
        const r = await db.query<{ rec: { id: string } }>(
          `SELECT public.record_unmatched_bank_transfer(
             'sepay', 'REF-V121-P001-USERB', 200000, $1,
             ARRAY[$1], 'deposit_cancelled_or_stale', $2::uuid, $3::uuid, '{}'::jsonb
           ) AS rec`,
          [depCancelledOfA.transfer_note, depCancelledOfA.id, USER_A_ID]
        );
        return r.rows[0]!.rec;
      });

      // Wire real PGlite authenticated Owner client into resolveUnmatchedBankTransferAction
      const ownerClient = createPgliteSupabaseClient(db, runner, {
        role: "authenticated",
        userId: OWNER_ID,
      });
      const adminServiceClient = createPgliteSupabaseClient(db, runner, {
        role: "service_role",
        userId: null,
      });
      vi.spyOn(authGuards, "requirePermission").mockResolvedValue({
        userId: OWNER_ID,
        username: "owner_v121",
        email: "owner121@users.hloimods.local",
        profile: makeMockProfile(OWNER_ID, "owner_v121", "admin"),
      });
      vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
        ownerClient as never
      );
      vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
        adminServiceClient as never
      );

      // 1A. Passing explicit foreign depositId of User_A while targeting @user_b MUST fail with DEPOSIT_USER_MISMATCH!
      const mismatchRes = await resolveUnmatchedBankTransferAction({
        transferId: unmatched1.id,
        action: "credit",
        targetUserId: null,
        targetIdentifier: "@user_b",
        depositId: depCancelledOfA.id,
        ignoreMatchedDeposit: false,
        note: "Attempt mismatched deposit ID",
      });
      expect(mismatchRes.ok).toBe(false);
      expect(mismatchRes.message).toMatch(
        /thuộc về tài khoản khác|DEPOSIT_USER_MISMATCH/i
      );

      // 1B. Admin overrides target to `@user_b` with `depositId: null, ignoreMatchedDeposit: true`
      const resolveToB = await resolveUnmatchedBankTransferAction({
        transferId: unmatched1.id,
        action: "credit",
        targetUserId: null,
        targetIdentifier: "@user_b",
        depositId: null,
        ignoreMatchedDeposit: true,
        note: "Sao ke xac nhan tien cua user_b",
      });
      expect(resolveToB.ok).toBe(true);
      expect(resolveToB.message).toContain("20.000");

      const stateAfterB = await runner.asRole(
        "service_role",
        null,
        async () => {
          const pA = await db.query<{ balance: string; bonus_balance: string }>(
            `SELECT balance, bonus_balance FROM public.profiles WHERE id = $1::uuid`,
            [USER_A_ID]
          );
          const pB = await db.query<{ balance: string; bonus_balance: string }>(
            `SELECT balance, bonus_balance FROM public.profiles WHERE id = $1::uuid`,
            [USER_B_ID]
          );
          const depA = await db.query<{
            status: string;
            fulfilled_order_id: string | null;
          }>(
            `SELECT status, fulfilled_order_id FROM public.deposits WHERE id = $1::uuid`,
            [depCancelledOfA.id]
          );
          return {
            userABalance: Number(pA.rows[0]!.balance),
            userBBalance: Number(pB.rows[0]!.balance),
            userBBonus: Number(pB.rows[0]!.bonus_balance),
            depAStatus: depA.rows[0]!.status,
            depAFulfilledOrder: depA.rows[0]!.fulfilled_order_id,
          };
        }
      );
      expect(stateAfterB.userABalance).toBe(0);
      expect(stateAfterB.userBBalance).toBe(220_000); // 200k cash + 20k 10% topup bonus
      expect(stateAfterB.userBBonus).toBe(20_000);
      expect(stateAfterB.depAStatus).toBe("cancelled");
      expect(stateAfterB.depAFulfilledOrder).toBeNull();

      // 1C. Expired (non-cancelled) deposit with checkout_intent STILL auto-fulfills & returns checkout_intent_outcome + bonus_credited!
      const depExpiredOfA = await runner.asRole(
        "authenticated",
        USER_A_ID,
        async () => {
          const r = await db.query<{
            dep: { id: string; transfer_note: string };
          }>(
            `SELECT public.create_manual_deposit_request(100000, '', $1::jsonb) AS dep`,
            [
              JSON.stringify({
                kind: "single",
                product_id: PROD_FIXED_ID,
                quantity: 1,
                expected_total_amount: 100_000,
              }),
            ]
          );
          return r.rows[0]!.dep;
        }
      );
      await runner.asRole("service_role", null, async () => {
        await db.query(
          `UPDATE public.deposits SET status = 'expired' WHERE id = $1::uuid`,
          [depExpiredOfA.id]
        );
      });
      const unmatchedExpired = await runner.asRole(
        "service_role",
        null,
        async () => {
          const r = await db.query<{ rec: { id: string } }>(
            `SELECT public.record_unmatched_bank_transfer(
               'sepay', 'REF-V121-EXPIRED-INTENT', 100000, $1,
               ARRAY[$1], 'deposit_expired_over_48h', $2::uuid, $3::uuid, '{}'::jsonb
             ) AS rec`,
            [depExpiredOfA.transfer_note, depExpiredOfA.id, USER_A_ID]
          );
          return r.rows[0]!.rec;
        }
      );

      const directRpcOutcome = await runner.asRole(
        "authenticated",
        OWNER_ID,
        async () => {
          const r = await db.query<{
            res: {
              status: string;
              bonus_credited: number;
              balance_after: number;
              checkout_intent_outcome: {
                attempted: boolean;
                fulfilled: boolean;
                order_code: string;
              };
            };
          }>(
            `SELECT public.admin_resolve_unmatched_transfer($1::uuid, 'credit', $2::uuid, $3::uuid, 'Duyet don tre han', false) AS res`,
            [unmatchedExpired.id, USER_A_ID, depExpiredOfA.id]
          );
          return r.rows[0]!.res;
        }
      );
      expect(directRpcOutcome.status).toBe("resolved");
      expect(directRpcOutcome.bonus_credited).toBe(10_000);
      expect(directRpcOutcome.checkout_intent_outcome.attempted).toBe(true);
      expect(directRpcOutcome.checkout_intent_outcome.fulfilled).toBe(true);
      expect(directRpcOutcome.balance_after).toBe(10_000); // 100k + 10k bonus - 100k order = 10k cash left!
    } finally {
      // Reset topup_bonus_tiers so subsequent tests always start with 0% tier bonus
      await runner.asRole("authenticated", OWNER_ID, async () => {
        await db.query(
          `SELECT public.admin_patch_site_settings_section('general', '{"topup_bonus_tiers":[]}'::jsonb, 'Reset bonus tiers')`
        );
      });
    }
  });

  it("2. [P0-02] Bidirectional admin_adjust_balance(p_is_bonus := false) & O(1) create_withdrawal_request: allows withdrawing +100k cash compensation, preserves bonus_balance on -90k cash clawback, and keeps wallet_integrity = 0", async () => {
    // 2A. Positive non-bonus cash credit (+100,000 VND, p_is_bonus = false) -> 100% withdrawable!
    await runner.asRole("authenticated", OWNER_ID, async () => {
      await db.query(
        `SELECT public.admin_adjust_balance($1::uuid, 100000, 'Bu tien chuyen khoan thuc te', false)`,
        [USER_CASH_POS_ID]
      );
    });

    const cashPosWithdrawal = await runner.asRole(
      "authenticated",
      USER_CASH_POS_ID,
      async () => {
        const r = await db.query<{
          w: {
            id: string;
            withdrawal_id: string;
            status: string;
            amount: number;
            balance_after: number;
          };
        }>(
          `SELECT public.create_withdrawal_request(100000, 'Vietcombank', '0123456789', 'NGUYEN CASH POS', '') AS w`
        );
        return r.rows[0]!.w;
      }
    );
    expect(cashPosWithdrawal.status).toBe("pending");
    expect(cashPosWithdrawal.id).toBe(cashPosWithdrawal.withdrawal_id);
    expect(cashPosWithdrawal.amount).toBe(100_000);
    expect(cashPosWithdrawal.balance_after).toBe(0);

    // 2B. Negative cash clawback (-90,000 VND, p_is_bonus = false) on user with 100k real deposit + 50k bonus
    const clawDep = await runner.asRole(
      "authenticated",
      USER_CLAWBACK_ID,
      async () => {
        const r = await db.query<{ dep: { id: string } }>(
          `SELECT public.create_manual_deposit_request(100000, '') AS dep`
        );
        return r.rows[0]!.dep;
      }
    );
    await runner.asRole("authenticated", OWNER_ID, async () => {
      await db.query(
        `SELECT public.admin_approve_manual_deposit($1::uuid, 'Approve 100k cash')`,
        [clawDep.id]
      );
      await db.query(
        `SELECT public.admin_adjust_balance($1::uuid, 50000, 'Grant 50k promo bonus', true)`,
        [USER_CLAWBACK_ID]
      );
    });

    const debitCashRes = await runner.asRole(
      "authenticated",
      OWNER_ID,
      async () => {
        const r = await db.query<{
          res: { balance_after: number; bonus_balance_after: number };
        }>(
          `SELECT public.admin_adjust_balance($1::uuid, -90000, 'Thu hoi 90k tien mat duyet nham', false) AS res`,
          [USER_CLAWBACK_ID]
        );
        return r.rows[0]!.res;
      }
    );
    expect(debitCashRes.balance_after).toBe(60_000);
    expect(debitCashRes.bonus_balance_after).toBe(50_000); // 50k bonus stays locked; only 10k withdrawable!

    await expect(
      runner.asRole("authenticated", USER_CLAWBACK_ID, () =>
        db.query(
          `SELECT public.create_withdrawal_request(20000, 'MBBank', '0987654321', 'CLAWBACK USER', '')`
        )
      )
    ).rejects.toThrow(/BONUS_NOT_WITHDRAWABLE/);

    const valid10kWdr = await runner.asRole(
      "authenticated",
      USER_CLAWBACK_ID,
      async () => {
        const r = await db.query<{
          w: { status: string; balance_after: number };
        }>(
          `SELECT public.create_withdrawal_request(10000, 'MBBank', '0987654321', 'CLAWBACK USER', '') AS w`
        );
        return r.rows[0]!.w;
      }
    );
    expect(valid10kWdr.status).toBe("pending");
    expect(valid10kWdr.balance_after).toBe(50_000);

    // 2C. 60-step deterministic multi-op ledger mini-fuzzer -> wallet_integrity = 0 discrepancies
    let seed = 12102026;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const fuzzerOrders: string[] = [];
    const fuzzerWithdrawals: string[] = [];

    for (let step = 1; step <= 60; step += 1) {
      const p = rand();
      try {
        if (p < 0.35) {
          const isBonus = rand() < 0.5;
          const delta =
            rand() < 0.65
              ? (1 + Math.floor(rand() * 5)) * 20_000
              : -(1 + Math.floor(rand() * 3)) * 20_000;
          await runner.asRole("authenticated", OWNER_ID, () =>
            db.query(
              `SELECT public.admin_adjust_balance($1::uuid, $2::bigint, 'Mini fuzzer step', $3::boolean)`,
              [USER_FUZZ_ID, delta, isBonus]
            )
          );
        } else if (p < 0.6) {
          const ord = await runner.asRole("authenticated", USER_FUZZ_ID, () =>
            db.query<{ ord: { order_id: string } }>(
              `SELECT public.purchase_product($1::uuid, 1, $2) AS ord`,
              [PROD_FIXED_ID, `v121-fuzz-ord-${step}`]
            )
          );
          fuzzerOrders.push(ord.rows[0]!.ord.order_id);
        } else if (p < 0.75 && fuzzerOrders.length > 0) {
          const targetOrd =
            fuzzerOrders[Math.floor(rand() * fuzzerOrders.length)]!;
          await runner.asRole("authenticated", OWNER_ID, () =>
            db.query(
              `SELECT public.admin_refund_order($1::uuid, 'Mini fuzzer refund', true)`,
              [targetOrd]
            )
          );
        } else if (p < 0.9) {
          const w = await runner.asRole("authenticated", USER_FUZZ_ID, () =>
            db.query<{ w: { withdrawal_id: string } }>(
              `SELECT public.create_withdrawal_request(20000, 'ACB', '11223344', 'FUZZER', '') AS w`
            )
          );
          fuzzerWithdrawals.push(w.rows[0]!.w.withdrawal_id);
        } else if (fuzzerWithdrawals.length > 0) {
          const targetWdr =
            fuzzerWithdrawals[Math.floor(rand() * fuzzerWithdrawals.length)]!;
          if (rand() < 0.5) {
            await runner.asRole("authenticated", USER_FUZZ_ID, () =>
              db.query(`SELECT public.cancel_my_withdrawal_request($1::uuid)`, [
                targetWdr,
              ])
            );
          } else {
            await runner.asRole("authenticated", OWNER_ID, () =>
              db.query(
                `SELECT public.admin_review_withdrawal_request($1::uuid, $2, 'Fuzzer review note')`,
                [targetWdr, rand() < 0.5 ? "approve" : "reject"]
              )
            );
          }
        }
      } catch (err) {
        const pgErr = err as { code?: string };
        expect(pgErr.code).not.toBe("23514");
        expect(pgErr.code).not.toBe("40P01");
      }
    }

    const integrityCheck = await runner.asRole("service_role", null, async () => {
      const wi = await db.query(`SELECT * FROM public.wallet_integrity`);
      const invalidBuckets = await db.query(
        `SELECT id FROM public.profiles WHERE balance < 0 OR bonus_balance < 0 OR bonus_balance > balance`
      );
      return {
        discrepancies: wi.rows.length,
        invalidProfiles: invalidBuckets.rows.length,
      };
    });
    expect(integrityCheck.discrepancies).toBe(0);
    expect(integrityCheck.invalidProfiles).toBe(0);
  });

  it("3. [P1-03] Ticket Private-Vault Signing Oracle Defeated: blocks deliveries/* and cross-user tickets/* at write-time AND fail-closed read-time on both Member & Admin Ticket pages", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_TEST_ORIGIN);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-v121-test");

    const signedPathsLog: string[] = [];
    const adminServiceClient = createPgliteSupabaseClient(db, runner, {
      role: "service_role",
      userId: null,
      onCreateSignedUrl: (_bucket, objPath) => {
        signedPathsLog.push(objPath);
      },
    });
    const attackerClient = createPgliteSupabaseClient(db, runner, {
      role: "authenticated",
      userId: USER_TICKET_ATTACKER_ID,
    });
    const staffClient = createPgliteSupabaseClient(db, runner, {
      role: "authenticated",
      userId: STAFF_SUPPORT_ID,
    });

    vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
      adminServiceClient as never
    );

    const deliveryVaultUrl = `${SUPABASE_TEST_ORIGIN}/storage/v1/object/authenticated/private-vault/deliveries/secret.zip`;
    const victimTicketUrl = `${SUPABASE_TEST_ORIGIN}/storage/v1/object/authenticated/private-vault/tickets/${USER_TICKET_VICTIM_ID}/receipt.webp`;
    const attackerOwnUrl = `${SUPABASE_TEST_ORIGIN}/storage/v1/object/authenticated/private-vault/tickets/${USER_TICKET_ATTACKER_ID}/own-proof.webp`;

    expect(
      extractOwnedTicketVaultPath(
        deliveryVaultUrl,
        USER_TICKET_ATTACKER_ID,
        SUPABASE_TEST_ORIGIN
      )
    ).toBeNull();
    expect(
      extractOwnedTicketVaultPath(
        victimTicketUrl,
        USER_TICKET_ATTACKER_ID,
        SUPABASE_TEST_ORIGIN
      )
    ).toBeNull();
    expect(
      extractOwnedTicketVaultPath(
        attackerOwnUrl,
        USER_TICKET_ATTACKER_ID,
        SUPABASE_TEST_ORIGIN
      )
    ).toBe(`tickets/${USER_TICKET_ATTACKER_ID}/own-proof.webp`);

    // 3A. Member `createTicketAction` & `replyTicketAction` reject deliveries/* and victim tickets/*
    vi.spyOn(authGuards, "requireUser").mockResolvedValue({
      userId: USER_TICKET_ATTACKER_ID,
      username: "tck_attacker",
      email: "tck_attacker@users.hloimods.local",
      profile: makeMockProfile(USER_TICKET_ATTACKER_ID, "tck_attacker", "member"),
    });
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      attackerClient as never
    );

    const blockedCreateDelivery = await createTicketAction({
      category: "other",
      subject: "Attempt vault delivery exfil",
      message: "Trying to attach paid delivery zip",
      attachmentUrl: deliveryVaultUrl,
    });
    expect(blockedCreateDelivery.ok).toBe(false);

    const blockedCreateVictim = await createTicketAction({
      category: "other",
      subject: "Attempt cross-user receipt exfil",
      message: "Trying to attach victim receipt",
      attachmentUrl: victimTicketUrl,
    });
    expect(blockedCreateVictim.ok).toBe(false);

    const validTicketRes = await createTicketAction({
      category: "other",
      subject: "Valid owned screenshot ticket",
      message: "Submitting my own screenshot proof",
      attachmentUrl: attackerOwnUrl,
    });
    expect(validTicketRes.ok).toBe(true);
    if (!validTicketRes.ok) throw new Error("Expected valid ticket creation");
    const ticketId = validTicketRes.data.ticketId;

    const blockedReplyVictim = await replyTicketAction({
      ticketId,
      message: "Reply with victim receipt URL",
      attachmentUrl: victimTicketUrl,
    });
    expect(blockedReplyVictim.ok).toBe(false);

    // 3B. Staff `adminReplyTicketAction` also blocks deliveries/* and unowned tickets/*
    vi.spyOn(authGuards, "requirePermission").mockResolvedValue({
      userId: STAFF_SUPPORT_ID,
      username: "staff_support",
      email: "support121@users.hloimods.local",
      profile: makeMockProfile(STAFF_SUPPORT_ID, "staff_support", "staff", {
        manage_orders: true,
      }),
    });
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      staffClient as never
    );

    const blockedAdminReplyDelivery = await adminReplyTicketAction({
      ticketId,
      message: "Staff reply attempting deliveries path",
      attachmentUrl: deliveryVaultUrl,
    });
    expect(blockedAdminReplyDelivery.ok).toBe(false);

    const blockedAdminReplyForeign = await adminReplyTicketAction({
      ticketId,
      message: "Staff reply attempting victim path",
      attachmentUrl: victimTicketUrl,
    });
    expect(blockedAdminReplyForeign.ok).toBe(false);

    // 3C. Read-Time Fail-Closed Defense-in-Depth:
    // Inject legacy/tampered rows directly into `support_ticket_messages` via service_role,
    // then render BOTH `/tickets/[id]` and `/admin/tickets` RSC pages and verify `createSignedUrl`
    // is NEVER invoked for `deliveries/*` or `tickets/<victim_uuid>/*`!
    await runner.asRole("service_role", null, async () => {
      await db.query(
        `INSERT INTO public.support_ticket_messages (ticket_id, sender_id, sender_role, body, attachment_url)
         VALUES
           ($1::uuid, $2::uuid, 'member', 'Tampered delivery row', $3),
           ($1::uuid, $2::uuid, 'member', 'Tampered victim row', $4)`,
        [ticketId, USER_TICKET_ATTACKER_ID, deliveryVaultUrl, victimTicketUrl]
      );
    });

    signedPathsLog.length = 0;
    vi.spyOn(authGuards, "requireUserOrRedirect").mockResolvedValue({
      userId: USER_TICKET_ATTACKER_ID,
      username: "tck_attacker",
      email: "tck_attacker@users.hloimods.local",
      profile: makeMockProfile(USER_TICKET_ATTACKER_ID, "tck_attacker", "member"),
    });
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      attackerClient as never
    );

    const memberHtml = await renderRscElementToHtml(
      React.createElement(TicketDetailPage, {
        params: Promise.resolve({ id: ticketId }),
        searchParams: Promise.resolve({}),
      })
    );
    expect(memberHtml).toContain("Valid owned screenshot ticket");
    expect(memberHtml).not.toContain("secret.zip");
    expect(memberHtml).not.toContain("receipt.webp");
    expect(signedPathsLog).toEqual([
      `tickets/${USER_TICKET_ATTACKER_ID}/own-proof.webp`,
    ]);

    signedPathsLog.length = 0;
    vi.spyOn(authGuards, "getAdminPageAccessOrRedirect").mockResolvedValue({
      allowed: true,
      ctx: {
        userId: STAFF_SUPPORT_ID,
        username: "staff_support",
        email: "support121@users.hloimods.local",
        profile: makeMockProfile(STAFF_SUPPORT_ID, "staff_support", "staff", {
          manage_orders: true,
        }),
      },
    });
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      staffClient as never
    );

    const adminHtml = await renderRscElementToHtml(
      React.createElement(AdminTicketsPage, {
        searchParams: Promise.resolve({ ticketId }),
      })
    );
    expect(adminHtml).toContain("Valid owned screenshot ticket");
    expect(adminHtml).not.toContain("secret.zip");
    expect(adminHtml).not.toContain("receipt.webp");
    expect(signedPathsLog).toEqual([
      `tickets/${USER_TICKET_ATTACKER_ID}/own-proof.webp`,
    ]);
  });

  it("4. [P1-05], [P1-08], [P1-09] & [P2-19]: update_pending_deposit_checkout_intent, cross-product sold-first /api/v1/license/verify, optional vs required HWID, deep-merge site_settings, and 0021 indexes", async () => {
    vi.stubEnv("LICENSE_API_SECRET", "v121_loader_hmac_secret");

    // 4A. `update_pending_deposit_checkout_intent`: owner can update pending intent; non-owner & non-pending rejected!
    const pendingDep = await runner.asRole(
      "authenticated",
      USER_LICENSE_BUYER_ID,
      async () => {
        const r = await db.query<{ dep: { id: string } }>(
          `SELECT public.create_manual_deposit_request(100000, '') AS dep`
        );
        return r.rows[0]!.dep;
      }
    );

    const updateIntentOk = await runner.asRole(
      "authenticated",
      USER_LICENSE_BUYER_ID,
      async () => {
        const r = await db.query<{ res: { updated: boolean; deposit_id: string } }>(
          `SELECT public.update_pending_deposit_checkout_intent($1::uuid, $2::jsonb) AS res`,
          [
            pendingDep.id,
            JSON.stringify({
              kind: "single",
              product_id: PROD_FIXED_ID,
              quantity: 1,
              expected_total_amount: 100_000,
            }),
          ]
        );
        return r.rows[0]!.res;
      }
    );
    expect(updateIntentOk.updated).toBe(true);

    await expect(
      runner.asRole("authenticated", USER_A_ID, () =>
        db.query(
          `SELECT public.update_pending_deposit_checkout_intent($1::uuid, NULL)`,
          [pendingDep.id]
        )
      )
    ).rejects.toThrow(/DEPOSIT_NOT_FOUND/);

    // Approve deposit (which also fulfills intent); updating non-pending deposit must now fail!
    await runner.asRole("authenticated", OWNER_ID, async () => {
      await db.query(
        `SELECT public.admin_approve_manual_deposit($1::uuid, 'Approve updated intent deposit')`,
        [pendingDep.id]
      );
    });

    await expect(
      runner.asRole("authenticated", USER_LICENSE_BUYER_ID, () =>
        db.query(
          `SELECT public.update_pending_deposit_checkout_intent($1::uuid, NULL)`,
          [pendingDep.id]
        )
      )
    ).rejects.toThrow(/DEPOSIT_NOT_PAYABLE/);

    // 4B. Cross-product duplicate key (`revoked` on Product A vs `sold` on Product B) + `hwid_lock` vs `require_hwid`
    const sharedKey = "SHARED-V121-SOLD-WINS-KEY";
    const strictKey = "STRICT-V121-REQ-HWID-KEY";

    await runner.asRole("service_role", null, async () => {
      await db.query(
        `INSERT INTO public.product_keys (product_id, key_value, status, revoked_at, seq)
         VALUES ($1::uuid, $2, 'revoked', now(), 1)`,
        [PROD_KEY_A_ID, sharedKey]
      );
      await db.query(
        `INSERT INTO public.product_keys (product_id, key_value, status, seq)
         VALUES ($1::uuid, $2, 'available', 1),
                ($3::uuid, $4, 'available', 1)`,
        [PROD_KEY_B_OPT_HWID_ID, sharedKey, PROD_KEY_C_REQ_HWID_ID, strictKey]
      );
    });

    // Fund buyer with 100,000 VND and buy both Product B (`require_hwid: false`) and Product C (`require_hwid: true`)
    await runner.asRole("authenticated", OWNER_ID, async () => {
      await db.query(
        `SELECT public.admin_adjust_balance($1::uuid, 100000, 'Fund license buyer', true)`,
        [USER_LICENSE_BUYER_ID]
      );
    });
    const ordB = await runner.asRole(
      "authenticated",
      USER_LICENSE_BUYER_ID,
      async () => {
        const r = await db.query<{ ord: { order_id: string } }>(
          `SELECT public.purchase_product($1::uuid, 1, 'buy-opt-hwid-b') AS ord`,
          [PROD_KEY_B_OPT_HWID_ID]
        );
        return r.rows[0]!.ord;
      }
    );
    await runner.asRole("authenticated", USER_LICENSE_BUYER_ID, async () => {
      await db.query(
        `SELECT public.purchase_product($1::uuid, 1, 'buy-req-hwid-c')`,
        [PROD_KEY_C_REQ_HWID_ID]
      );
    });

    // Verify trigger `trg_orders_enrich_product_snapshot` stamped `hwid_lock: true` on `orders.product_snapshot`
    const snapshotHwidFlag = await runner.asRole(
      "service_role",
      null,
      async () => {
        const r = await db.query<{ hwid_lock: boolean }>(
          `SELECT (product_snapshot -> 'hwid_lock')::boolean AS hwid_lock
           FROM public.orders WHERE id = $1::uuid`,
          [ordB.order_id]
        );
        return r.rows[0]?.hwid_lock;
      }
    );
    expect(snapshotHwidFlag).toBe(true);

    // Also verify 4-arg SQL RPC `verify_license_key` directly on PGlite
    const sqlVerifyBNoHwid = await runner.asRole(
      "service_role",
      null,
      async () => {
        const r = await db.query<{
          v: { valid: boolean; product_id: string; hwid_locked: boolean; hwid_bound: boolean };
        }>(`SELECT public.verify_license_key($1, NULL, NULL, NULL) AS v`, [
          sharedKey,
        ]);
        return r.rows[0]!.v;
      }
    );
    expect(sqlVerifyBNoHwid.valid).toBe(true);
    expect(sqlVerifyBNoHwid.product_id).toBe(PROD_KEY_B_OPT_HWID_ID);
    expect(sqlVerifyBNoHwid.hwid_locked).toBe(true);
    expect(sqlVerifyBNoHwid.hwid_bound).toBe(false);

    const sqlVerifyCNoHwid = await runner.asRole(
      "service_role",
      null,
      async () => {
        const r = await db.query<{ v: { valid: boolean; reason: string } }>(
          `SELECT public.verify_license_key($1, NULL, 'strict-key-product-c', NULL) AS v`,
          [strictKey]
        );
        return r.rows[0]!.v;
      }
    );
    expect(sqlVerifyCNoHwid.valid).toBe(false);
    expect(sqlVerifyCNoHwid.reason).toBe("HWID_REQUIRED");

    // Verify HTTP `POST /api/v1/license/verify` against live PGlite (confirming 0 queries to `admin_audit_logs`!)
    const queriedTables: string[] = [];
    const licenseAdminClient = createPgliteSupabaseClient(db, runner, {
      role: "service_role",
      userId: null,
      onTableQuery: (tbl) => queriedTables.push(tbl),
    });
    vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
      licenseAdminClient as never
    );

    const buildSignedVerifyReq = (
      payload: Record<string, unknown>,
      ipOctet: number
    ) => {
      const raw = JSON.stringify(payload);
      const sig = crypto
        .createHmac("sha256", "v121_loader_hmac_secret")
        .update(raw, "utf8")
        .digest("hex");
      return new NextRequest("http://localhost:3000/api/v1/license/verify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": `198.51.100.${ipOctet}`,
          "x-hloi-signature": `sha256=${sig}`,
        },
        body: raw,
      });
    };

    // Product B (`hwid_lock: true, require_hwid: false`) without HWID -> 200 LICENSE_VALID (NOT shadowed by Product A revoked!)
    const httpBNoHwid = await postLicenseVerify(
      buildSignedVerifyReq({ license_key: sharedKey }, 61)
    );
    expect(httpBNoHwid.status).toBe(200);
    const httpBNoHwidBody = (await httpBNoHwid.json()) as {
      valid: boolean;
      hwid_locked: boolean;
      hwid_bound: boolean;
      product: { id: string };
    };
    expect(httpBNoHwidBody.valid).toBe(true);
    expect(httpBNoHwidBody.product.id).toBe(PROD_KEY_B_OPT_HWID_ID);
    expect(httpBNoHwidBody.hwid_locked).toBe(true);
    expect(httpBNoHwidBody.hwid_bound).toBe(false);

    // Product B WITH HWID -> binds directly on `product_keys.hwid_hash` with 0 `admin_audit_logs` table queries, then blocks 2nd PC!
    queriedTables.length = 0;
    const httpBBind1 = await postLicenseVerify(
      buildSignedVerifyReq(
        { license_key: sharedKey, hwid_hash: "PC-V121-PRIMARY" },
        62
      )
    );
    expect(httpBBind1.status).toBe(200);
    expect(((await httpBBind1.json()) as { hwid_bound: boolean }).hwid_bound).toBe(
      true
    );
    expect(queriedTables).not.toContain("admin_audit_logs");

    const httpBMismatch = await postLicenseVerify(
      buildSignedVerifyReq(
        { license_key: sharedKey, hwid_hash: "PC-V121-ROGUE-2" },
        63
      )
    );
    expect(httpBMismatch.status).toBe(403);
    expect(((await httpBMismatch.json()) as { code: string }).code).toBe(
      "HWID_MISMATCH"
    );

    // Product C (`require_hwid: true`) without HWID -> 400 HWID_REQUIRED
    const httpCNoHwid = await postLicenseVerify(
      buildSignedVerifyReq({ license_key: strictKey }, 64)
    );
    expect(httpCNoHwid.status).toBe(400);
    expect(((await httpCNoHwid.json()) as { code: string }).code).toBe(
      "HWID_REQUIRED"
    );

    // 4C. `parseSiteSettingsWithFallback` 3-level deep-merge on partial `character_slots.gojo`
    const mergedSettings = parseSiteSettingsWithFallback({
      character_slots: {
        gojo: {
          label: "Gojo Satoru V12.1 Custom",
        },
      },
    });
    expect(mergedSettings.character_slots.gojo.label).toBe(
      "Gojo Satoru V12.1 Custom"
    );
    expect(mergedSettings.character_slots.gojo.subtitle).toBe(
      "Từ 29.000 ₫ · Kiểm duyệt & giao qua hóa đơn"
    );
    expect(mergedSettings.character_slots.gojo.href).toBe("/store");
    expect(mergedSettings.character_slots.gojo.media_type).toBe("fallback");
    expect(mergedSettings.character_slots.sukuna.label).toBe(
      "Công Cụ & Tiện Ích Tối Ưu PC"
    );
    expect(mergedSettings.character_slots.leon.label).toBe(
      "Gói Dịch Vụ & Cài Đặt 1-1"
    );

    // 4D. Verify all 3 Migration `0021` indexes in `pg_indexes`
    const indexes = await runner.asRole("service_role", null, async () => {
      const r = await db.query<{ indexname: string; indexdef: string }>(
        `SELECT indexname, indexdef
         FROM pg_indexes
         WHERE schemaname = 'public'
           AND indexname IN (
             'idx_product_keys_key_value',
             'idx_audit_logs_target_lookup',
             'idx_deposits_pending_provider_poll'
           )`
      );
      return new Map(r.rows.map((row) => [row.indexname, row.indexdef]));
    });
    expect(indexes.get("idx_product_keys_key_value")).toContain(
      "(key_value, status)"
    );
    expect(indexes.get("idx_audit_logs_target_lookup")).toContain(
      "(target_type, target_id, created_at DESC)"
    );
    expect(indexes.get("idx_deposits_pending_provider_poll")).toContain(
      "(provider, created_at)"
    );
  });
});

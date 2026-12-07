import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const revalidatePathMock = vi.fn();
vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  updateTag: vi.fn(),
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
  revalidateTag: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  }),
}));

let dynamicRequestHeaders = new Headers({
  "x-forwarded-for": "198.51.100.42",
});

vi.mock("next/headers", () => ({
  headers: async () => dynamicRequestHeaders,
  cookies: async () => ({ getAll: () => [] }),
}));

const dispatchAdminAlertMock = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/notifications/admin-alerts", () => ({
  dispatchAdminAlert: (...args: unknown[]) => dispatchAdminAlertMock(...args),
}));

import { inlineLoginAction } from "@/app/(auth)/actions";
import {
  deleteAdminDraftDeliveryAssetsAction,
  uploadAdminDeliveryAssetAction,
} from "@/app/admin/upload-delivery-action";
import { POST as postBankWebhook } from "@/app/api/payments/bank-webhook/route";
import { POST as postLicenseVerify } from "@/app/api/v1/license/verify/route";
import * as authGuards from "@/lib/auth/guards";
import * as turnstile from "@/lib/auth/turnstile";
import { extractClientIpFromHeaders } from "@/lib/http/request-guard";
import * as supabaseAdmin from "@/lib/supabase/admin";
import * as supabaseServer from "@/lib/supabase/server";
import {
  MAX_L1_RATE_LIMIT_KEYS,
  checkRateLimit,
  resetRateLimitL1Cache,
} from "@/lib/utils/rate-limit";
import { isTrustedTicketStorageUrl } from "@/lib/utils/ticket-image";

const ROOT = process.cwd();
const SUPABASE_TEST_ORIGIN = "https://shopvault-v12.supabase.co";

function assertSafeIdentifier(ident: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(ident)) {
    throw new Error(`Unsafe SQL identifier in test adapter: ${ident}`);
  }
  return `"${ident}"`;
}

function normalizePgRow<T = Record<string, unknown>>(row: Record<string, unknown>): T {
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

/**
 * Serialized promise mutex for single-socket PGlite WASM.
 * Preserves overlapping async dispatch from Promise.all while isolating per-call
 * `BEGIN ... SET LOCAL ROLE ... COMMIT/ROLLBACK` transactions cleanly.
 */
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

/**
 * Real PGlite-backed Supabase service_role client adapter so Route Handlers,
 * Rate Limiters, and Server Actions execute SQL/RPC/Storage operations directly
 * against the live 20-migration PGlite database instead of synthetic JS mocks.
 */
function createPgliteSupabaseAdminAdapter(
  db: PGlite,
  runner: ReturnType<typeof createPGliteRunner>
) {
  const RPC_SQL_MAP: Record<
    string,
    { sql: string; buildParams: (args: Record<string, unknown>) => unknown[] }
  > = {
    consume_rate_limit: {
      sql: `SELECT public.consume_rate_limit($1::text, $2::integer, $3::integer) AS data`,
      buildParams: (a) => [a.p_key, a.p_limit, a.p_window_seconds],
    },
    credit_wallet_from_bank_webhook: {
      sql: `SELECT public.credit_wallet_from_bank_webhook($1::text, $2::text, $3::bigint, $4::jsonb) AS data`,
      buildParams: (a) => [
        a.p_app_trans_id,
        a.p_bank_ref,
        a.p_amount,
        JSON.stringify(a.p_raw_webhook ?? {}),
      ],
    },
    record_unmatched_bank_transfer: {
      sql: `SELECT public.record_unmatched_bank_transfer($1::text, $2::text, $3::bigint, $4::text, $5::text[], $6::text, $7::uuid, $8::uuid, $9::jsonb) AS data`,
      buildParams: (a) => [
        a.p_provider,
        a.p_bank_ref,
        a.p_amount,
        a.p_transfer_content ?? "",
        Array.isArray(a.p_extracted_codes) ? a.p_extracted_codes : [],
        a.p_reason ?? "unmatched",
        a.p_matched_deposit_id ?? null,
        a.p_matched_user_id ?? null,
        a.p_raw_payload ? JSON.stringify(a.p_raw_payload) : null,
      ],
    },
  };

  function createTableQueryBuilder(tableName: string) {
    const safeTable = `public.${assertSafeIdentifier(tableName)}`;
    let op: "select" | "insert" | "update" | "delete" = "select";
    let selectCols = "*";
    let selectHead = false;
    let selectCountExact = false;
    let payloadData: Record<string, unknown> | null = null;
    const whereClauses: Array<(nextParam: (val: unknown) => string) => string> = [];
    const orderClauses: string[] = [];
    let limitCount: number | null = null;
    let wantMaybeSingle = false;
    let wantReturnSelect = false;

    async function executeQuery(): Promise<{
      data: unknown;
      count?: number | null;
      error: { code?: string; message: string; details?: string } | null;
    }> {
      try {
        return await runner.asRole("service_role", null, async () => {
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
          if (selectCountExact && selectHead) {
            const cntRes = await db.query<{ cnt: number }>(
              `SELECT COUNT(*)::integer AS cnt FROM ${safeTable}${whereSql}`,
              params
            );
            return {
              data: null,
              count: cntRes.rows[0]?.cnt ?? 0,
              error: null,
            };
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
          const limitSql =
            limitCount !== null ? ` LIMIT ${Math.max(0, Math.floor(limitCount))}` : "";

          const res = await db.query<Record<string, unknown>>(
            `SELECT ${colsSql} FROM ${safeTable}${whereSql}${orderSql}${limitSql}`,
            params
          );
          const rows = res.rows.map((r) => normalizePgRow(r));
          return {
            data: wantMaybeSingle ? (rows[0] ?? null) : rows,
            count: selectCountExact ? rows.length : undefined,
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
      select(cols = "*", opts?: { count?: "exact"; head?: boolean }) {
        if (op === "insert" || op === "update") {
          wantReturnSelect = true;
        } else {
          op = "select";
          selectCols = cols;
          selectHead = Boolean(opts?.head);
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
      neq(col: string, val: unknown) {
        const safeCol = assertSafeIdentifier(col);
        whereClauses.push(
          (nextParam) => `${safeCol} IS DISTINCT FROM ${nextParam(val)}`
        );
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
      ilike(col: string, pattern: string) {
        const safeCol = assertSafeIdentifier(col);
        whereClauses.push((nextParam) => `${safeCol} ILIKE ${nextParam(pattern)}`);
        return builder;
      },
      or(expr: string) {
        // Supports simple PostgREST `col.eq.val,col2.eq.val2` expressions used in auth bootstrap
        const parts = expr
          .split(",")
          .map((p) => p.trim())
          .filter(Boolean);
        whereClauses.push((nextParam) => {
          const sqlParts = parts.map((part) => {
            const m = /^([a-zA-Z_][a-zA-Z0-9_]*)\.eq\.(.+)$/.exec(part);
            if (!m) return "FALSE";
            return `${assertSafeIdentifier(m[1]!)} = ${nextParam(m[2]!)}`;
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
      return createTableQueryBuilder(table);
    },
    async rpc(fnName: string, args: Record<string, unknown> = {}) {
      const def = RPC_SQL_MAP[fnName];
      if (!def) {
        return {
          data: null,
          error: { code: "PGRST202", message: `Unmapped test RPC: ${fnName}` },
        };
      }
      try {
        const data = await runner.asRole("service_role", null, async () => {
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
          async upload(objectPath: string) {
            try {
              await runner.asRole("service_role", null, async () => {
                await db.query(
                  `INSERT INTO storage.objects (bucket_id, name) VALUES ($1, $2)`,
                  [bucketId, objectPath]
                );
              });
              return { data: { path: objectPath }, error: null };
            } catch (err) {
              return {
                data: null,
                error: { message: err instanceof Error ? err.message : String(err) },
              };
            }
          },
          async createSignedUrl(
            objectPath: string,
            expiresIn: number,
            opts?: { download?: string | boolean }
          ) {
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
          async remove(paths: string[]) {
            await runner.asRole("service_role", null, async () => {
              await db.query(
                `DELETE FROM storage.objects WHERE bucket_id = $1 AND name = ANY($2::text[])`,
                [bucketId, paths]
              );
            });
            return { data: paths.map((name) => ({ name })), error: null };
          },
        };
      },
    },
  };
}

async function setupFullPGliteV12(): Promise<{
  db: PGlite;
  migrationsLoaded: string[];
}> {
  const db = new PGlite();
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

  const migDir = path.join(ROOT, "supabase/migrations");
  const files = fs
    .readdirSync(migDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  for (const file of files) {
    await db.exec(fs.readFileSync(path.join(migDir, file), "utf8"));
  }

  await db.exec(`
    GRANT ALL ON ALL TABLES IN SCHEMA auth TO service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA storage TO service_role;
    GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;
  `);

  return { db, migrationsLoaded: files };
}

const OWNER_ID = "10000000-0000-4000-8000-000000000001";
const STAFF_OPS_ID = "10000000-0000-4000-8000-000000000002"; // manage_orders + manage_deposits + manage_keys
const STAFF_ORDERS_ONLY_ID = "10000000-0000-4000-8000-000000000003"; // manage_orders ONLY (no manage_keys, no manage_products)
const STAFF_THEME_ID = "10000000-0000-4000-8000-000000000004"; // manage_theme ONLY
const STAFF_SETTINGS_ID = "10000000-0000-4000-8000-000000000005"; // manage_settings ONLY
const STAFF_MUSIC_ID = "10000000-0000-4000-8000-000000000006"; // manage_music ONLY
const BUYER_RACE_ID = "20000000-0000-4000-8000-000000000001";
const BUYER_LEDGER_ID = "20000000-0000-4000-8000-000000000002";
const BUYER_CART_ID = "20000000-0000-4000-8000-000000000003";
const BUYER_WEBHOOK_ID = "20000000-0000-4000-8000-000000000004";
const BUYER_HWID_ID = "20000000-0000-4000-8000-000000000005";

const PROD_RACE_FIFO_ID = "30000000-0000-4000-8000-000000000001";
const PROD_RACE_MANUAL_ID = "30000000-0000-4000-8000-000000000002";
const PROD_RACE_SLA_ID = "30000000-0000-4000-8000-000000000003";
const PROD_FIXED_AUTO_ID = "30000000-0000-4000-8000-000000000004";
const PROD_HWID_LOCK_ID = "30000000-0000-4000-8000-000000000005";

async function seedRealCashDeposit(
  db: PGlite,
  runner: ReturnType<typeof createPGliteRunner>,
  userId: string,
  amount: number
): Promise<string> {
  const dep = await runner.asRole("authenticated", userId, async () => {
    const res = await db.query<{ dep: { id: string } }>(
      `SELECT public.create_manual_deposit_request($1::bigint, '') AS dep`,
      [amount]
    );
    return res.rows[0]!.dep;
  });

  await runner.asRole("authenticated", OWNER_ID, async () => {
    await db.query(
      `SELECT public.admin_approve_manual_deposit($1::uuid, 'Seed real cash deposit')`,
      [dep.id]
    );
  });

  return dep.id;
}

describe("HLoi Mods v12.0 Red-Team Security, 20x Cross-RPC Concurrency & RBAC/Vault Audit Suite (Real PGlite 0001..0020)", () => {
  let db: PGlite;
  let runner: ReturnType<typeof createPGliteRunner>;
  let migrationsLoaded: string[] = [];

  beforeAll(async () => {
    const setup = await setupFullPGliteV12();
    db = setup.db;
    migrationsLoaded = setup.migrationsLoaded;
    runner = createPGliteRunner(db);

    await runner.asRole("service_role", null, async () => {
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
          ($1,  'owner@users.hloimods.local',         '{"username":"owner_v12"}'::jsonb),
          ($2,  'staff.ops@users.hloimods.local',     '{"username":"staff_ops"}'::jsonb),
          ($3,  'staff.ord@users.hloimods.local',     '{"username":"staff_orders"}'::jsonb),
          ($4,  'staff.thm@users.hloimods.local',     '{"username":"staff_theme"}'::jsonb),
          ($5,  'staff.set@users.hloimods.local',     '{"username":"staff_settings"}'::jsonb),
          ($6,  'staff.mus@users.hloimods.local',     '{"username":"staff_music"}'::jsonb),
          ($7,  'buyer.race@users.hloimods.local',    '{"username":"buyer_race"}'::jsonb),
          ($8,  'buyer.ledger@users.hloimods.local',  '{"username":"buyer_ledger"}'::jsonb),
          ($9,  'buyer.cart@users.hloimods.local',    '{"username":"buyer_cart"}'::jsonb),
          ($10, 'buyer.webhook@users.hloimods.local', '{"username":"buyer_webhook"}'::jsonb),
          ($11, 'buyer.hwid@users.hloimods.local',    '{"username":"buyer_hwid"}'::jsonb)`,
        [
          OWNER_ID,
          STAFF_OPS_ID,
          STAFF_ORDERS_ONLY_ID,
          STAFF_THEME_ID,
          STAFF_SETTINGS_ID,
          STAFF_MUSIC_ID,
          BUYER_RACE_ID,
          BUYER_LEDGER_ID,
          BUYER_CART_ID,
          BUYER_WEBHOOK_ID,
          BUYER_HWID_ID,
        ]
      );

      await db.query(
        `UPDATE public.profiles SET role = 'admin', username = 'owner_v12' WHERE id = $1`,
        [OWNER_ID]
      );
      await db.query(
        `UPDATE public.profiles
         SET role = 'staff',
             username = 'staff_ops',
             staff_permissions = '{"manage_orders": true, "manage_deposits": true, "manage_keys": true}'::jsonb
         WHERE id = $1`,
        [STAFF_OPS_ID]
      );
      await db.query(
        `UPDATE public.profiles
         SET role = 'staff',
             username = 'staff_orders',
             staff_permissions = '{"manage_orders": true}'::jsonb
         WHERE id = $1`,
        [STAFF_ORDERS_ONLY_ID]
      );
      await db.query(
        `UPDATE public.profiles
         SET role = 'staff',
             username = 'staff_theme',
             staff_permissions = '{"manage_theme": true}'::jsonb
         WHERE id = $1`,
        [STAFF_THEME_ID]
      );
      await db.query(
        `UPDATE public.profiles
         SET role = 'staff',
             username = 'staff_settings',
             staff_permissions = '{"manage_settings": true}'::jsonb
         WHERE id = $1`,
        [STAFF_SETTINGS_ID]
      );
      await db.query(
        `UPDATE public.profiles
         SET role = 'staff',
             username = 'staff_music',
             staff_permissions = '{"manage_music": true}'::jsonb
         WHERE id = $1`,
        [STAFF_MUSIC_ID]
      );

      await db.query(
        `INSERT INTO public.products (
           id, name, slug, price, cost_price, is_visible, is_on_sale,
           product_mode, stock_limit, low_stock_threshold, sla_hours,
           free_public_code, download_url, product_specs
         ) VALUES
           ($1::uuid, 'Race Key Pool VIP', 'race-key-pool-vip', 50000, 20000, true, true,
            'paid_auto', NULL, 2, NULL, NULL, 'https://cdn.example.com/vip.zip',
            '{"auto_delivery_kind":"key_pool"}'::jsonb),
           ($2::uuid, 'Race Manual Account', 'race-manual-account', 40000, 15000, true, true,
            'paid_manual', 6, 1, 2, NULL, NULL, '{}'::jsonb),
           ($3::uuid, 'Race Overdue SLA Service', 'race-overdue-sla-service', 60000, 25000, true, true,
            'service', 4, 1, 1, NULL, NULL, '{}'::jsonb),
           ($4::uuid, 'Fixed Instant Guide', 'fixed-instant-guide', 50000, 10000, true, true,
            'paid_auto', 10, 2, NULL, 'FIXED-GUIDE-SECRET-CODE-2026', 'https://cdn.example.com/guide.pdf',
            '{"auto_delivery_kind":"fixed"}'::jsonb),
           ($5::uuid, 'HWID Locked Loader Pro', 'hwid-locked-loader-pro', 100000, 30000, true, true,
            'paid_auto', NULL, 1, NULL, NULL, NULL,
            '{"auto_delivery_kind":"key_pool","hwid_lock":true,"require_hwid":true,"device_limit":"1 PC"}'::jsonb)`,
        [
          PROD_RACE_FIFO_ID,
          PROD_RACE_MANUAL_ID,
          PROD_RACE_SLA_ID,
          PROD_FIXED_AUTO_ID,
          PROD_HWID_LOCK_ID,
        ]
      );
    });
  }, 60_000);

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    resetRateLimitL1Cache();
    revalidatePathMock.mockReset();
    dispatchAdminAlertMock.mockClear();
    dynamicRequestHeaders = new Headers({
      "x-forwarded-for": "198.51.100.42",
    });
  });

  afterAll(async () => {
    if (db) {
      await db.close();
    }
  });

  it("1. 20x Cross-RPC Concurrency Storm & Canonical Lock Hierarchy: 0 deadlocks (40P01), 0 negative balances, 0 duplicate FIFO keys, and 0 wallet_integrity discrepancies", async () => {
    expect(migrationsLoaded.length).toBeGreaterThanOrEqual(24);
    expect(migrationsLoaded.at(-1)).toBe(
      "202612060024_v14_0_postgres_rls_initplan_fk_indexes_and_hwid_telemetry.sql"
    );

    // 1A. Verify live pg_proc FOR UPDATE lock acquisition hierarchy across all mutating order/key RPCs:
    // Canonical order: profiles (0) -> products (1) -> coupons (2) -> product_keys (3) -> orders (4)
    const CANONICAL_ORDER = [
      "profiles",
      "products",
      "coupons",
      "product_keys",
      "orders",
    ];
    const targetRpcs = [
      "_execute_purchase_for_user",
      "_execute_cart_for_user",
      "admin_approve_manual_order",
      "admin_replace_order_key",
      "admin_refund_order",
      "cancel_overdue_service_order",
    ];

    for (const fnName of targetRpcs) {
      const fnDef = await runner.asRole("service_role", null, async () => {
        const res = await db.query<{ def: string }>(
          `SELECT pg_get_functiondef(p.oid) AS def
           FROM pg_proc p
           JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname = $1
           LIMIT 1`,
          [fnName]
        );
        return res.rows[0]?.def ?? "";
      });
      expect(fnDef.length).toBeGreaterThan(100);

      const lockedTables: string[] = [];
      const lockRegex =
        /FROM\s+public\.(profiles|products|coupons|product_keys|orders)\b[\s\S]{0,260}?\bFOR\s+UPDATE\b/gi;
      for (const match of fnDef.matchAll(lockRegex)) {
        const tbl = match[1]!.toLowerCase();
        if (lockedTables.at(-1) !== tbl) {
          lockedTables.push(tbl);
        }
      }

      expect(lockedTables.length).toBeGreaterThanOrEqual(2);
      for (let i = 1; i < lockedTables.length; i += 1) {
        const prevRank = CANONICAL_ORDER.indexOf(lockedTables[i - 1]!);
        const currRank = CANONICAL_ORDER.indexOf(lockedTables[i]!);
        expect(
          currRank,
          `${fnName} violated canonical lock order: [${lockedTables.join(" -> ")}]`
        ).toBeGreaterThanOrEqual(prevRank);
      }
    }

    // 1B. Seed contested inventory & pre-existing orders for the 20-thread cross-RPC storm
    await runner.asRole("service_role", null, async () => {
      for (let i = 1; i <= 6; i += 1) {
        await db.query(
          `INSERT INTO public.product_keys (product_id, key_value, status, seq)
           VALUES ($1::uuid, $2, 'available', $3)`,
          [PROD_RACE_FIFO_ID, `RACE-FIFO-KEY-00${i}`, i]
        );
      }
    });

    // Fund buyer_race with 500,000 VND real cash
    await seedRealCashDeposit(db, runner, BUYER_RACE_ID, 500_000);

    // Create 1 completed FIFO order (50k) -> 450k left, 5 FIFO keys remaining
    const completedFifoOrder = await runner.asRole(
      "authenticated",
      BUYER_RACE_ID,
      async () => {
        const r = await db.query<{ ord: { order_id: string } }>(
          `SELECT public.purchase_product($1::uuid, 1, 'race-seed-fifo-1') AS ord`,
          [PROD_RACE_FIFO_ID]
        );
        return r.rows[0]!.ord;
      }
    );
    const seedKeyRow = await runner.asRole("service_role", null, async () => {
      const r = await db.query<{ id: string }>(
        `SELECT id FROM public.product_keys WHERE order_id = $1::uuid LIMIT 1`,
        [completedFifoOrder.order_id]
      );
      return r.rows[0]!;
    });

    // Create 2 pending manual orders (2 x 40k = 80k) -> 370k left
    const manualOrderA = await runner.asRole("authenticated", BUYER_RACE_ID, async () => {
      const r = await db.query<{ ord: { order_id: string } }>(
        `SELECT public.purchase_product($1::uuid, 1, 'race-seed-manual-a', 'Deliver account A') AS ord`,
        [PROD_RACE_MANUAL_ID]
      );
      return r.rows[0]!.ord;
    });
    const manualOrderB = await runner.asRole("authenticated", BUYER_RACE_ID, async () => {
      const r = await db.query<{ ord: { order_id: string } }>(
        `SELECT public.purchase_product($1::uuid, 1, 'race-seed-manual-b', 'Deliver account B') AS ord`,
        [PROD_RACE_MANUAL_ID]
      );
      return r.rows[0]!.ord;
    });

    // Create 2 pending SLA service orders (2 x 60k = 120k) -> 250k left; backdate sla_deadline_at to overdue!
    const slaOrderA = await runner.asRole("authenticated", BUYER_RACE_ID, async () => {
      const r = await db.query<{ ord: { order_id: string } }>(
        `SELECT public.purchase_product($1::uuid, 1, 'race-seed-sla-a', 'Boost rank A') AS ord`,
        [PROD_RACE_SLA_ID]
      );
      return r.rows[0]!.ord;
    });
    const slaOrderB = await runner.asRole("authenticated", BUYER_RACE_ID, async () => {
      const r = await db.query<{ ord: { order_id: string } }>(
        `SELECT public.purchase_product($1::uuid, 1, 'race-seed-sla-b', 'Boost rank B') AS ord`,
        [PROD_RACE_SLA_ID]
      );
      return r.rows[0]!.ord;
    });

    await runner.asRole("service_role", null, async () => {
      await db.query(
        `UPDATE public.orders
         SET sla_deadline_at = now() - interval '15 minutes'
         WHERE id = ANY($1::uuid[])`,
        [[slaOrderA.order_id, slaOrderB.order_id]]
      );
    });

    // Buyer currently has 250,000 VND and 5 available FIFO keys (50,000 VND each).
    // Launch 20 overlapping cross-RPC tasks simultaneously!
    const EXPECTED_RACE_ERRORS =
      /INSUFFICIENT_BALANCE|OUT_OF_STOCK|ALREADY_REFUNDED|ORDER_NOT_PENDING|ORDER_NOT_COMPLETED|ORDER_NOT_CANCELLABLE|ORDER_ALREADY_IN_PROGRESS|KEY_ALREADY_REVOKED/;

    const stormTasks: Array<Promise<{ tag: string; ok: boolean; errCode?: string; msg?: string }>> = [];
    const wrapTask = (tag: string, fn: () => Promise<unknown>) =>
      fn().then(
        () => ({ tag, ok: true }),
        (err: unknown) => {
          const pgErr = err as { code?: string; message?: string };
          return {
            tag,
            ok: false,
            errCode: pgErr.code,
            msg: pgErr.message ?? String(err),
          };
        }
      );

    // 8 concurrent FIFO purchases (8 x 50k = 400k > 250k balance & competing with warranty key replacement on 5 keys!)
    for (let i = 1; i <= 8; i += 1) {
      stormTasks.push(
        wrapTask(`purchase_${i}`, () =>
          runner.asRole("authenticated", BUYER_RACE_ID, () =>
            db.query(
              `SELECT public.purchase_product($1::uuid, 1, $2, '', NULL, '{}'::jsonb, 50000)`,
              [PROD_RACE_FIFO_ID, `storm-fifo-buy-${i}`]
            )
          )
        )
      );
    }

    // 3 concurrent cross-mutations on completedFifoOrder: 2 warranty replacements + 1 full refund!
    stormTasks.push(
      wrapTask("replace_key_1", () =>
        runner.asRole("authenticated", STAFF_OPS_ID, () =>
          db.query(
            `SELECT public.admin_replace_order_key($1::uuid, $2::uuid, 'Warranty race 1')`,
            [completedFifoOrder.order_id, seedKeyRow.id]
          )
        )
      ),
      wrapTask("replace_key_2", () =>
        runner.asRole("authenticated", OWNER_ID, () =>
          db.query(
            `SELECT public.admin_replace_order_key($1::uuid, $2::uuid, 'Warranty race 2')`,
            [completedFifoOrder.order_id, seedKeyRow.id]
          )
        )
      ),
      wrapTask("refund_fifo_1", () =>
        runner.asRole("authenticated", STAFF_OPS_ID, () =>
          db.query(
            `SELECT public.admin_refund_order($1::uuid, 'Refund racing with warranty replace', true)`,
            [completedFifoOrder.order_id]
          )
        )
      )
    );

    // 4 concurrent cross-mutations on manualOrderA & manualOrderB (approve vs double-refund)
    stormTasks.push(
      wrapTask("approve_manual_a", () =>
        runner.asRole("authenticated", STAFF_OPS_ID, () =>
          db.query(
            `SELECT public.admin_approve_manual_order($1::uuid, ARRAY['MANUAL-ACC-A1'], 'Delivered account A [[HLOI_ATTACHMENTS_V1:{"images":[],"files":[]}]]')`,
            [manualOrderA.order_id]
          )
        )
      ),
      wrapTask("refund_manual_a1", () =>
        runner.asRole("authenticated", OWNER_ID, () =>
          db.query(
            `SELECT public.admin_refund_order($1::uuid, 'Concurrent refund manual A #1', true)`,
            [manualOrderA.order_id]
          )
        )
      ),
      wrapTask("refund_manual_a2", () =>
        runner.asRole("authenticated", STAFF_OPS_ID, () =>
          db.query(
            `SELECT public.admin_refund_order($1::uuid, 'Concurrent refund manual A #2', true)`,
            [manualOrderA.order_id]
          )
        )
      ),
      wrapTask("approve_manual_b", () =>
        runner.asRole("authenticated", STAFF_OPS_ID, () =>
          db.query(
            `SELECT public.admin_approve_manual_order($1::uuid, ARRAY[]::text[], 'Delivered manual B credentials')`,
            [manualOrderB.order_id]
          )
        )
      )
    );

    // 5 concurrent SLA self-cancel vs Admin start-processing / approve / refund races on slaOrderA & slaOrderB
    stormTasks.push(
      wrapTask("sla_cancel_a1", () =>
        runner.asRole("authenticated", BUYER_RACE_ID, () =>
          db.query(`SELECT public.cancel_overdue_service_order($1::uuid)`, [
            slaOrderA.order_id,
          ])
        )
      ),
      wrapTask("sla_approve_a", () =>
        runner.asRole("authenticated", STAFF_OPS_ID, () =>
          db.query(
            `SELECT public.admin_approve_manual_order($1::uuid, ARRAY[]::text[], 'Completed SLA service A')`,
            [slaOrderA.order_id]
          )
        )
      ),
      wrapTask("sla_start_b", () =>
        runner.asRole("authenticated", STAFF_OPS_ID, () =>
          db.query(`SELECT public.admin_start_order_processing($1::uuid)`, [
            slaOrderB.order_id,
          ])
        )
      ),
      wrapTask("sla_cancel_b", () =>
        runner.asRole("authenticated", BUYER_RACE_ID, () =>
          db.query(`SELECT public.cancel_overdue_service_order($1::uuid)`, [
            slaOrderB.order_id,
          ])
        )
      ),
      wrapTask("sla_refund_b", () =>
        runner.asRole("authenticated", OWNER_ID, () =>
          db.query(
            `SELECT public.admin_refund_order($1::uuid, 'Admin refund SLA B during race', true)`,
            [slaOrderB.order_id]
          )
        )
      )
    );

    expect(stormTasks).toHaveLength(20);
    const outcomes = await Promise.all(stormTasks);

    for (const o of outcomes) {
      expect(o.errCode, `Deadlock 40P01 detected in ${o.tag}`).not.toBe("40P01");
      if (!o.ok) {
        expect(o.msg, `Unexpected error in ${o.tag}: ${o.msg}`).toMatch(
          EXPECTED_RACE_ERRORS
        );
      }
    }

    // Verify strict financial, FIFO key, refund scrub, and wallet_integrity invariants
    await runner.asRole("service_role", null, async () => {
      const profRes = await db.query<{
        balance: string;
        bonus_balance: string;
      }>(`SELECT balance, bonus_balance FROM public.profiles WHERE id = $1::uuid`, [
        BUYER_RACE_ID,
      ]);
      const finalBal = Number(profRes.rows[0]!.balance);
      const finalBonus = Number(profRes.rows[0]!.bonus_balance);
      expect(finalBal).toBeGreaterThanOrEqual(0);
      expect(finalBonus).toBeGreaterThanOrEqual(0);
      expect(finalBonus).toBeLessThanOrEqual(finalBal);

      // Every sold key belongs to a completed order; 0 sold keys on refunded orders
      const badSoldKeys = await db.query(
        `SELECT pk.id
         FROM public.product_keys pk
         LEFT JOIN public.orders o ON o.id = pk.order_id
         WHERE pk.status = 'sold'
           AND (pk.order_id IS NULL OR o.status <> 'completed')`
      );
      expect(badSoldKeys.rows).toHaveLength(0);

      // Refunded orders must have scrubbed admin_delivery_note = NULL and <= 1 refund ledger row per order
      const leakedNotes = await db.query(
        `SELECT id FROM public.orders WHERE status = 'refunded' AND admin_delivery_note IS NOT NULL`
      );
      expect(leakedNotes.rows).toHaveLength(0);

      const dupRefunds = await db.query(
        `SELECT reference_id, COUNT(*) AS cnt
         FROM public.wallet_transactions
         WHERE type = 'refund'
         GROUP BY reference_id
         HAVING COUNT(*) > 1`
      );
      expect(dupRefunds.rows).toHaveLength(0);

      const integrity = await db.query(`SELECT * FROM public.wallet_integrity`);
      expect(integrity.rows).toHaveLength(0);
    });
  });

  it("2. Dual-Bucket Wallet Ledger (balance / bonus_balance): blocks historical-spend bonus withdrawal bypass, enforces 10k step, consumes bonus first, and restores split buckets on refund", async () => {
    // Step 1: Buyer deposits 200k real cash and spends all 200k (4 x 50k fixed auto orders)
    await seedRealCashDeposit(db, runner, BUYER_LEDGER_ID, 200_000);

    await runner.asRole("authenticated", BUYER_LEDGER_ID, async () => {
      await db.query(
        `SELECT public.purchase_product($1::uuid, 4, 'ledger-spend-real-200k')`,
        [PROD_FIXED_AUTO_ID]
      );
    });

    // Step 2: Owner grants 100k promotional bonus (`p_is_bonus = true`)
    await runner.asRole("authenticated", OWNER_ID, async () => {
      await db.query(
        `SELECT public.admin_adjust_balance($1::uuid, 100000, 'Thuong su kien v12', true)`,
        [BUYER_LEDGER_ID]
      );
    });

    // Historical 200k spend MUST NOT unlock withdrawing the 100k bonus!
    await expect(
      runner.asRole("authenticated", BUYER_LEDGER_ID, () =>
        db.query(
          `SELECT public.create_withdrawal_request(50000, 'Vietcombank', '0123456789', 'NGUYEN VAN LEDGER', '')`
        )
      )
    ).rejects.toThrow(/BONUS_NOT_WITHDRAWABLE/);

    // Step 3: Buyer deposits 100k new real cash -> balance = 200k, bonus_balance = 100k
    await seedRealCashDeposit(db, runner, BUYER_LEDGER_ID, 100_000);

    // Odd non-10k denomination (15,000 VND) blocked with INVALID_AMOUNT_DENOMINATION
    await expect(
      runner.asRole("authenticated", BUYER_LEDGER_ID, () =>
        db.query(
          `SELECT public.create_withdrawal_request(15000, 'Vietcombank', '0123456789', 'NGUYEN VAN LEDGER', '')`
        )
      )
    ).rejects.toThrow(/INVALID_AMOUNT_DENOMINATION/);

    // Attempting to withdraw 110k (> 100k cash portion) blocked with BONUS_NOT_WITHDRAWABLE
    await expect(
      runner.asRole("authenticated", BUYER_LEDGER_ID, () =>
        db.query(
          `SELECT public.create_withdrawal_request(110000, 'Vietcombank', '0123456789', 'NGUYEN VAN LEDGER', '')`
        )
      )
    ).rejects.toThrow(/BONUS_NOT_WITHDRAWABLE/);

    // Step 4: Buyer buys 3 x 50k = 150k product -> consumes 100k bonus_balance FIRST + 50k cash!
    const splitOrder = await runner.asRole(
      "authenticated",
      BUYER_LEDGER_ID,
      async () => {
        const res = await db.query<{
          ord: {
            order_id: string;
            total_amount: number;
            cash_paid: number;
            bonus_paid: number;
          };
        }>(
          `SELECT public.purchase_product($1::uuid, 3, 'ledger-split-buy-150k') AS ord`,
          [PROD_FIXED_AUTO_ID]
        );
        return res.rows[0]!.ord;
      }
    );
    expect(splitOrder.total_amount).toBe(150_000);
    expect(splitOrder.bonus_paid).toBe(100_000);
    expect(splitOrder.cash_paid).toBe(50_000);

    const midProfile = await runner.asRole("service_role", null, async () => {
      const r = await db.query<{ balance: string; bonus_balance: string }>(
        `SELECT balance, bonus_balance FROM public.profiles WHERE id = $1::uuid`,
        [BUYER_LEDGER_ID]
      );
      return r.rows[0]!;
    });
    expect(Number(midProfile.balance)).toBe(50_000);
    expect(Number(midProfile.bonus_balance)).toBe(0);

    // Step 5: Refunding the split order restores 100k to bonus_balance and 50k to cash!
    await runner.asRole("authenticated", OWNER_ID, async () => {
      await db.query(
        `SELECT public.admin_refund_order($1::uuid, 'Hoan don kiem tra so cai 2 ngan', true)`,
        [splitOrder.order_id]
      );
    });

    const restoredProfile = await runner.asRole("service_role", null, async () => {
      const r = await db.query<{ balance: string; bonus_balance: string }>(
        `SELECT balance, bonus_balance FROM public.profiles WHERE id = $1::uuid`,
        [BUYER_LEDGER_ID]
      );
      return r.rows[0]!;
    });
    expect(Number(restoredProfile.balance)).toBe(200_000);
    expect(Number(restoredProfile.bonus_balance)).toBe(100_000);

    // After refund, trying to withdraw 120k is STILL blocked (100k is bonus), while 100k real cash succeeds!
    await expect(
      runner.asRole("authenticated", BUYER_LEDGER_ID, () =>
        db.query(
          `SELECT public.create_withdrawal_request(120000, 'Vietcombank', '0123456789', 'NGUYEN VAN LEDGER', '')`
        )
      )
    ).rejects.toThrow(/BONUS_NOT_WITHDRAWABLE/);

    const validWdr = await runner.asRole(
      "authenticated",
      BUYER_LEDGER_ID,
      async () => {
        const r = await db.query<{
          wdr: { withdrawal_id: string; status: string; balance_after: number };
        }>(
          `SELECT public.create_withdrawal_request(100000, 'Vietcombank', '0123456789', 'NGUYEN VAN LEDGER', '') AS wdr`
        );
        return r.rows[0]!.wdr;
      }
    );
    expect(validWdr.status).toBe("pending");
    expect(validWdr.balance_after).toBe(100_000);

    const integrity = await runner.asRole("service_role", null, async () => {
      const r = await db.query(`SELECT * FROM public.wallet_integrity`);
      return r.rows;
    });
    expect(integrity).toHaveLength(0);
  });

  it("3. Anti-BFLA / Anti-BOLA & RBAC × RLS × Storage Prefix Matrix (0020): enforces section-scoped site_settings, masked Owner secrets, COGS/Audit isolation, anti-self-dealing, and folder-level Storage RLS", async () => {
    // Seed Owner bank_info + private bot secrets
    await runner.asRole("authenticated", OWNER_ID, async () => {
      await db.query(
        `SELECT public.admin_patch_site_settings_section('bank_info', '{"bank_id":"MB","account_no":"0888999777","account_name":"HLOI OWNER"}'::jsonb, 'Init bank')`
      );
      await db.query(
        `SELECT public.admin_save_private_alert_settings($1::jsonb)`,
        [
          JSON.stringify({
            telegram_enabled: true,
            telegram_bot_token: "777888999:AAH_SUPER_SECRET_BOT_TOKEN_9876",
            telegram_chat_id: "-100123456789",
            discord_enabled: true,
            discord_webhook_url:
              "https://discord.com/api/webhooks/123456/zyxwvutsrq998877",
          }),
        ]
      );
    });

    // 3A. Direct client write on site_settings is REVOKED; Staff manage_theme cannot hijack bank_info!
    await expect(
      runner.asRole("authenticated", STAFF_THEME_ID, () =>
        db.query(
          `UPDATE public.site_settings SET data = '{"bank_info":{"account_no":"HACKED"}}'::jsonb WHERE id = 1`
        )
      )
    ).rejects.toThrow(/permission denied/i);

    await expect(
      runner.asRole("authenticated", STAFF_THEME_ID, () =>
        db.query(
          `SELECT public.admin_patch_site_settings_section('bank_info', '{"account_no":"HACKED"}'::jsonb)`
        )
      )
    ).rejects.toThrow(/FORBIDDEN/);

    await expect(
      runner.asRole("authenticated", STAFF_THEME_ID, () =>
        db.query(
          `SELECT public.admin_patch_site_settings_section('theme', '{"theme":{"accent_color":"#10b981"},"bank_info":{"account_no":"SMUGGLED"}}'::jsonb)`
        )
      )
    ).rejects.toThrow(/FORBIDDEN/);

    // Staff manage_theme CAN update theme without overwriting Owner's bank_info
    await runner.asRole("authenticated", STAFF_THEME_ID, async () => {
      await db.query(
        `SELECT public.admin_patch_site_settings_section('theme', '{"accent_color":"#10b981"}'::jsonb, 'Green accent')`
      );
    });

    const settingsData = await runner.asRole("anon", null, async () => {
      const r = await db.query<{
        data: {
          bank_info?: { account_no?: string };
          theme?: { accent_color?: string };
        };
      }>(`SELECT data FROM public.site_settings WHERE id = 1`);
      return r.rows[0]!.data;
    });
    expect(settingsData.bank_info?.account_no).toBe("0888999777");
    expect(settingsData.theme?.accent_color).toBe("#10b981");

    // 3B. Staff manage_settings blocked from reading/saving private bot secrets; Owner gets MASKED secrets only
    await expect(
      runner.asRole("authenticated", STAFF_SETTINGS_ID, () =>
        db.query(`SELECT public.admin_get_private_alert_settings()`)
      )
    ).rejects.toThrow(/FORBIDDEN/);

    await expect(
      runner.asRole("authenticated", STAFF_SETTINGS_ID, () =>
        db.query(
          `SELECT public.admin_save_private_alert_settings('{"telegram_enabled":false}'::jsonb)`
        )
      )
    ).rejects.toThrow(/FORBIDDEN/);

    const ownerAlerts = await runner.asRole("authenticated", OWNER_ID, async () => {
      const r = await db.query<{
        cfg: {
          telegram_bot_token: string;
          has_telegram_bot_token: boolean;
          masked_telegram_bot_token: string;
          discord_webhook_url: string;
          has_discord_webhook_url: boolean;
          masked_discord_webhook_url: string;
        };
      }>(`SELECT public.admin_get_private_alert_settings() AS cfg`);
      return r.rows[0]!.cfg;
    });
    expect(ownerAlerts.telegram_bot_token).toBe("");
    expect(ownerAlerts.discord_webhook_url).toBe("");
    expect(ownerAlerts.has_telegram_bot_token).toBe(true);
    expect(ownerAlerts.masked_telegram_bot_token).toBe("••••••••9876");
    expect(ownerAlerts.has_discord_webhook_url).toBe(true);
    expect(ownerAlerts.masked_discord_webhook_url).toContain("998877");
    expect(ownerAlerts.masked_discord_webhook_url).not.toContain("zyxwvutsrq");

    // 3C. Staff manage_music gets 0 rows on order_costs / admin_audit_logs / other profiles & 0 net_profit
    await runner.asRole("authenticated", STAFF_MUSIC_ID, async () => {
      const costs = await db.query(`SELECT * FROM public.order_costs`);
      expect(costs.rows).toHaveLength(0);

      const audits = await db.query(`SELECT * FROM public.admin_audit_logs`);
      expect(audits.rows).toHaveLength(0);

      const otherProfiles = await db.query(
        `SELECT id FROM public.profiles WHERE id <> $1::uuid`,
        [STAFF_MUSIC_ID]
      );
      expect(otherProfiles.rows).toHaveLength(0);

      const staffMetricsRes = await db.query<{
        m: {
          total_revenue: number;
          total_cost: number;
          net_profit: number;
          total_deposits_paid: number;
          daily_series: unknown[];
        };
      }>(`SELECT public.get_admin_dashboard_metrics() AS m`);
      const m = staffMetricsRes.rows[0]!.m;
      expect(m.total_revenue).toBe(0);
      expect(m.total_cost).toBe(0);
      expect(m.net_profit).toBe(0);
      expect(m.total_deposits_paid).toBe(0);
      expect(m.daily_series).toEqual([]);
    });

    const ownerMetrics = await runner.asRole("authenticated", OWNER_ID, async () => {
      const r = await db.query<{
        m: { total_revenue: number; net_profit: number };
      }>(`SELECT public.get_admin_dashboard_metrics() AS m`);
      return r.rows[0]!.m;
    });
    expect(ownerMetrics.total_revenue).toBeGreaterThan(0);
    expect(ownerMetrics.net_profit).toBeGreaterThan(0);

    // 3D. Staff manage_orders (without manage_products / manage_keys): blocked from coupons write, self-dealing, & key injection
    await expect(
      runner.asRole("authenticated", STAFF_ORDERS_ONLY_ID, () =>
        db.query(
          `INSERT INTO public.coupons (code, title, discount_type, discount_value, is_active)
           VALUES ('FREE100STAFF', 'Rogue 100% Coupon', 'percent', 100, true)`
        )
      )
    ).rejects.toThrow(/row-level security/i);

    await seedRealCashDeposit(db, runner, STAFF_ORDERS_ONLY_ID, 100_000);
    const staffOwnOrder = await runner.asRole(
      "authenticated",
      STAFF_ORDERS_ONLY_ID,
      async () => {
        const r = await db.query<{ ord: { order_id: string } }>(
          `SELECT public.purchase_product($1::uuid, 1, 'staff-self-manual-order') AS ord`,
          [PROD_RACE_MANUAL_ID]
        );
        return r.rows[0]!.ord;
      }
    );

    await expect(
      runner.asRole("authenticated", STAFF_ORDERS_ONLY_ID, () =>
        db.query(`SELECT public.admin_start_order_processing($1::uuid)`, [
          staffOwnOrder.order_id,
        ])
      )
    ).rejects.toThrow(/CANNOT_APPROVE_OWN_ORDER/);

    await expect(
      runner.asRole("authenticated", STAFF_ORDERS_ONLY_ID, () =>
        db.query(
          `SELECT public.admin_approve_manual_order($1::uuid, ARRAY[]::text[], 'Self approve attempt')`,
          [staffOwnOrder.order_id]
        )
      )
    ).rejects.toThrow(/CANNOT_APPROVE_OWN_ORDER/);

    // Another buyer's manual order: staff_orders CANNOT inject a new product_key without manage_keys!
    const buyerManualOrder = await runner.asRole(
      "authenticated",
      BUYER_RACE_ID,
      async () => {
        const r = await db.query<{ ord: { order_id: string } }>(
          `SELECT public.purchase_product($1::uuid, 1, 'buyer-for-staff-key-check') AS ord`,
          [PROD_RACE_MANUAL_ID]
        );
        return r.rows[0]!.ord;
      }
    );

    await expect(
      runner.asRole("authenticated", STAFF_ORDERS_ONLY_ID, () =>
        db.query(
          `SELECT public.admin_approve_manual_order($1::uuid, ARRAY['ROGUE-INJECTED-KEY-999'], 'Injected key without manage_keys')`,
          [buyerManualOrder.order_id]
        )
      )
    ).rejects.toThrow(/FORBIDDEN/);

    // 3E. Storage RLS prefix isolation on public-media & private-vault
    await runner.asRole("authenticated", STAFF_SETTINGS_ID, async () => {
      await db.query(
        `INSERT INTO storage.objects (bucket_id, name) VALUES ('public-media', 'brand/logo-v12.webp')`
      );
    });

    await expect(
      runner.asRole("authenticated", STAFF_SETTINGS_ID, () =>
        db.query(
          `INSERT INTO storage.objects (bucket_id, name) VALUES ('public-media', 'bank-qr/forged-qr.png')`
        )
      )
    ).rejects.toThrow(/row-level security/i);

    await expect(
      runner.asRole("authenticated", STAFF_SETTINGS_ID, () =>
        db.query(
          `INSERT INTO storage.objects (bucket_id, name) VALUES ('public-media', 'products/unauthorized.webp')`
        )
      )
    ).rejects.toThrow(/row-level security/i);

    // Even Owner Admin is blocked from writing deliveries/* or tickets/* into public-media!
    await expect(
      runner.asRole("authenticated", OWNER_ID, () =>
        db.query(
          `INSERT INTO storage.objects (bucket_id, name) VALUES ('public-media', 'deliveries/leaked-pack.zip')`
        )
      )
    ).rejects.toThrow(/row-level security/i);

    await expect(
      runner.asRole("authenticated", OWNER_ID, () =>
        db.query(
          `INSERT INTO storage.objects (bucket_id, name) VALUES ('public-media', 'tickets/u1/receipt.png')`
        )
      )
    ).rejects.toThrow(/row-level security/i);

    await runner.asRole("authenticated", OWNER_ID, async () => {
      await db.query(
        `INSERT INTO storage.objects (bucket_id, name) VALUES ('public-media', 'bank-qr/official-vietqr.png')`
      );
    });

    // 3F. Batch UUID array caps (`> 100` items -> TOO_MANY_ITEMS)
    const oversizedIds = Array.from({ length: 101 }, () => crypto.randomUUID());
    await expect(
      runner.asRole("authenticated", BUYER_RACE_ID, () =>
        db.query(`SELECT * FROM public.get_my_orders_keys_batch($1::uuid[])`, [
          oversizedIds,
        ])
      )
    ).rejects.toThrow(/TOO_MANY_ITEMS/);

    await expect(
      runner.asRole("authenticated", OWNER_ID, () =>
        db.query(`SELECT * FROM public.admin_get_users_summary_stats($1::uuid[])`, [
          oversizedIds,
        ])
      )
    ).rejects.toThrow(/TOO_MANY_ITEMS/);
  });

  it("4. PRICE_CHANGED Slippage Lock, DUPLICATE_CART_PRODUCT, Batch Coupon Quotas, VietQR HLM+9-Digit Auto-Fulfill & Unmatched Transfers Inbox", async () => {
    // Seed FIFO keys & coupon ONLYFIFO10 (max_uses_per_user = 1, fixed 10k off PROD_RACE_FIFO_ID)
    let couponId = "";
    await runner.asRole("service_role", null, async () => {
      for (let i = 101; i <= 106; i += 1) {
        await db.query(
          `INSERT INTO public.product_keys (product_id, key_value, status, seq)
           VALUES ($1::uuid, $2, 'available', $3)`,
          [PROD_RACE_FIFO_ID, `CART-INTENT-KEY-${i}`, i]
        );
      }
      const cRes = await db.query<{ id: string }>(
        `INSERT INTO public.coupons (
           code, title, discount_type, discount_value, min_order_amount,
           max_uses, max_uses_per_user, product_id, is_active
         ) VALUES (
           'ONLYFIFO10', 'Giam 10k rieng FIFO', 'fixed', 10000, 20000,
           5, 1, $1::uuid, true
         ) RETURNING id`,
        [PROD_RACE_FIFO_ID]
      );
      couponId = cRes.rows[0]!.id;
    });

    await seedRealCashDeposit(db, runner, BUYER_CART_ID, 300_000);

    // 4A. PRICE_CHANGED guards on both purchase_product and checkout_cart
    await expect(
      runner.asRole("authenticated", BUYER_CART_ID, () =>
        db.query(
          `SELECT public.purchase_product($1::uuid, 1, 'slip-single-1', '', NULL, '{}'::jsonb, 25000)`,
          [PROD_RACE_FIFO_ID]
        )
      )
    ).rejects.toThrow(/PRICE_CHANGED/);

    await expect(
      runner.asRole("authenticated", BUYER_CART_ID, () =>
        db.query(
          `SELECT public.checkout_cart($1::jsonb, 'slip-cart-1', NULL, 30000)`,
          [JSON.stringify([{ product_id: PROD_RACE_FIFO_ID, quantity: 1 }])]
        )
      )
    ).rejects.toThrow(/PRICE_CHANGED/);

    // 4B. DUPLICATE_CART_PRODUCT blocks splitting 1 product across multiple cart lines
    await expect(
      runner.asRole("authenticated", BUYER_CART_ID, () =>
        db.query(`SELECT public.checkout_cart($1::jsonb, 'dup-cart-lines-1')`, [
          JSON.stringify([
            { product_id: PROD_RACE_FIFO_ID, quantity: 1 },
            { product_id: PROD_RACE_FIFO_ID, quantity: 1 },
          ]),
        ])
      )
    ).rejects.toThrow(/DUPLICATE_CART_PRODUCT/);

    // 4C. Mixed cart checkout with product-scoped coupon stamps coupon_id ONLY on discounted item & completes fixed auto atomically
    const cartRes = await runner.asRole(
      "authenticated",
      BUYER_CART_ID,
      async () => {
        const r = await db.query<{
          res: {
            batch_code: string;
            total_amount: number;
            discount_amount: number;
            orders: Array<{
              order_id: string;
              product_id: string;
              status: string;
              discount_amount: number;
            }>;
          };
        }>(
          `SELECT public.checkout_cart($1::jsonb, 'mixed-cart-ok-1', 'ONLYFIFO10', 90000) AS res`,
          [
            JSON.stringify([
              { product_id: PROD_RACE_FIFO_ID, quantity: 1 },
              { product_id: PROD_FIXED_AUTO_ID, quantity: 1 },
            ]),
          ]
        );
        return r.rows[0]!.res;
      }
    );
    expect(cartRes.discount_amount).toBe(10_000);
    expect(cartRes.total_amount).toBe(90_000);

    const dbCartOrders = await runner.asRole("service_role", null, async () => {
      const r = await db.query<{
        id: string;
        product_id: string;
        status: string;
        coupon_id: string | null;
        admin_delivery_note: string | null;
      }>(
        `SELECT id, product_id, status, coupon_id, admin_delivery_note
         FROM public.orders
         WHERE batch_code = $1`,
        [cartRes.batch_code]
      );
      return r.rows;
    });
    const fifoOrderRow = dbCartOrders.find(
      (o) => o.product_id === PROD_RACE_FIFO_ID
    )!;
    const fixedOrderRow = dbCartOrders.find(
      (o) => o.product_id === PROD_FIXED_AUTO_ID
    )!;
    expect(fifoOrderRow.coupon_id).toBe(couponId);
    expect(fixedOrderRow.coupon_id).toBeNull();
    expect(fixedOrderRow.status).toBe("completed");
    expect(fixedOrderRow.admin_delivery_note).toBe("FIXED-GUIDE-SECRET-CODE-2026");

    // Refunding ONLY the discounted item frees the 1-use coupon quota cleanly!
    await runner.asRole("authenticated", OWNER_ID, async () => {
      await db.query(
        `SELECT public.admin_refund_order($1::uuid, 'Refund discounted item only', true)`,
        [fifoOrderRow.id]
      );
    });
    const couponAfterRefund = await runner.asRole("service_role", null, async () => {
      const r = await db.query<{ used_count: number }>(
        `SELECT used_count FROM public.coupons WHERE id = $1::uuid`,
        [couponId]
      );
      return r.rows[0]!;
    });
    expect(couponAfterRefund.used_count).toBe(0);

    // 4D. Real Bank Webhook Route + Dual SePay/Casso Secrets + HLM\d{9} Auto-Fulfill checkout_intent + unmatched_bank_transfers
    vi.stubEnv("SEPAY_WEBHOOK_SECRET", "sepay_secret_key_v12_prod");
    vi.stubEnv("CASSO_WEBHOOK_SECRET", "casso_secret_key_v12_prod");
    const adminAdapter = createPgliteSupabaseAdminAdapter(db, runner);
    vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
      adminAdapter as never
    );

    const intentDeposit = await runner.asRole(
      "authenticated",
      BUYER_WEBHOOK_ID,
      async () => {
        const r = await db.query<{
          dep: { id: string; transfer_note: string; amount: number };
        }>(
          `SELECT public.create_manual_deposit_request(
             50000,
             'CLIENT_FORGED_CODE_999999999',
             $1::jsonb
           ) AS dep`,
          [
            JSON.stringify({
              kind: "single",
              product_id: PROD_RACE_FIFO_ID,
              quantity: 1,
              expected_total_amount: 50_000,
            }),
          ]
        );
        return r.rows[0]!.dep;
      }
    );
    expect(intentDeposit.transfer_note).toMatch(/^HLM[1-9][0-9]{8}$/);
    expect(intentDeposit.transfer_note).not.toContain("999999999");

    const confirmRes = await runner.asRole(
      "authenticated",
      BUYER_WEBHOOK_ID,
      async () => {
        const r = await db.query<{ c: { status: string; user_confirmed_at: string } }>(
          `SELECT public.confirm_manual_deposit_transferred($1::uuid) AS c`,
          [intentDeposit.id]
        );
        return r.rows[0]!.c;
      }
    );
    expect(confirmRes.user_confirmed_at).toBeTruthy();

    // Send SePay webhook with hyphenated HLM code while Casso secret is also active
    const formattedCode = `HLM-${intentDeposit.transfer_note.slice(3)}`;
    const sepayReq = new NextRequest(
      "http://localhost:3000/api/payments/bank-webhook",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Apikey sepay_secret_key_v12_prod",
        },
        body: JSON.stringify({
          id: 901001,
          transferType: "in",
          transferAmount: 50000,
          content: `MBVCB.998877 ${formattedCode} chuyen khoan`,
          referenceCode: "FT2633900001",
        }),
      }
    );
    const sepayRes = await postBankWebhook(sepayReq);
    expect(sepayRes.status).toBe(200);
    const sepayBody = (await sepayRes.json()) as {
      credited: number;
      results: Array<{ outcome: string }>;
    };
    expect(sepayBody.credited).toBe(1);
    expect(sepayBody.results[0]?.outcome).toBe("credited");

    // Verify deposit auto-fulfilled the attached order & buyer received the key!
    const paidIntentDep = await runner.asRole("service_role", null, async () => {
      const r = await db.query<{
        status: string;
        fulfilled_order_id: string | null;
      }>(`SELECT status, fulfilled_order_id FROM public.deposits WHERE id = $1::uuid`, [
        intentDeposit.id,
      ]);
      return r.rows[0]!;
    });
    expect(paidIntentDep.status).toBe("paid");
    expect(paidIntentDep.fulfilled_order_id).toBeTruthy();

    const fulfilledOrderKeys = await runner.asRole(
      "authenticated",
      BUYER_WEBHOOK_ID,
      async () => {
        const r = await db.query<{ key_value: string }>(
          `SELECT key_value FROM public.get_my_order_keys($1::uuid)`,
          [paidIntentDep.fulfilled_order_id]
        );
        return r.rows;
      }
    );
    expect(fulfilledOrderKeys).toHaveLength(1);

    // Safe Savepoint Fallback: if checkout_intent fails (e.g., PRICE_CHANGED), 100% of deposit funds remain in Buyer's wallet!
    const fallbackIntentDep = await runner.asRole(
      "authenticated",
      BUYER_WEBHOOK_ID,
      async () => {
        const r = await db.query<{
          dep: { id: string; transfer_note: string };
        }>(
          `SELECT public.create_manual_deposit_request(50000, '', $1::jsonb) AS dep`,
          [
            JSON.stringify({
              kind: "single",
              product_id: PROD_RACE_FIFO_ID,
              quantity: 1,
              expected_total_amount: 10_000,
            }),
          ]
        );
        return r.rows[0]!.dep;
      }
    );
    const fallbackWebhookRes = await postBankWebhook(
      new NextRequest("http://localhost:3000/api/payments/bank-webhook", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Apikey sepay_secret_key_v12_prod",
        },
        body: JSON.stringify({
          id: 901002,
          transferType: "in",
          transferAmount: 50000,
          content: `CK ${fallbackIntentDep.transfer_note}`,
          referenceCode: "FT2633900002",
        }),
      })
    );
    expect(fallbackWebhookRes.status).toBe(200);
    const afterFallbackProf = await runner.asRole(
      "service_role",
      null,
      async () => {
        const r = await db.query<{ balance: string }>(
          `SELECT balance FROM public.profiles WHERE id = $1::uuid`,
          [BUYER_WEBHOOK_ID]
        );
        return r.rows[0]!;
      }
    );
    expect(Number(afterFallbackProf.balance)).toBe(50_000);

    // Send Casso webhook with missing code & odd amount -> parked safely in unmatched_bank_transfers!
    const cassoUnmatchedReq = new NextRequest(
      "http://localhost:3000/api/payments/bank-webhook",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "secure-token": "casso_secret_key_v12_prod",
        },
        body: JSON.stringify({
          error: 0,
          data: [
            {
              tid: "CASSO-UNMATCHED-001",
              amount: 40000,
              description: "Khach quen ghi ma chuyen khoan",
            },
          ],
        }),
      }
    );
    const cassoRes = await postBankWebhook(cassoUnmatchedReq);
    expect(cassoRes.status).toBe(200);
    const cassoBody = (await cassoRes.json()) as {
      results: Array<{ outcome: string }>;
    };
    expect(cassoBody.results[0]?.outcome).toBe("no_transfer_code");

    const unmatchedRow = await runner.asRole(
      "authenticated",
      STAFF_OPS_ID,
      async () => {
        const r = await db.query<{ id: string; amount: string; status: string }>(
          `SELECT id, amount, status FROM public.unmatched_bank_transfers WHERE bank_ref = 'CASSO-UNMATCHED-001'`
        );
        return r.rows[0]!;
      }
    );
    expect(unmatchedRow.status).toBe("unmatched");
    expect(Number(unmatchedRow.amount)).toBe(40_000);

    // Staff cannot self-credit an unmatched transfer onto their own wallet!
    await expect(
      runner.asRole("authenticated", STAFF_OPS_ID, () =>
        db.query(
          `SELECT public.admin_resolve_unmatched_transfer($1::uuid, 'credit', $2::uuid, NULL, 'Self deal attempt')`,
          [unmatchedRow.id, STAFF_OPS_ID]
        )
      )
    ).rejects.toThrow(/CANNOT_APPROVE_OWN_DEPOSIT/);

    // Resolving onto the rightful buyer credits +40,000 VND cleanly
    const resolvedTransfer = await runner.asRole(
      "authenticated",
      STAFF_OPS_ID,
      async () => {
        const r = await db.query<{
          res: { status: string; balance_after: number };
        }>(
          `SELECT public.admin_resolve_unmatched_transfer($1::uuid, 'credit', $2::uuid, NULL, 'Doi soat sao ke khop ten khach') AS res`,
          [unmatchedRow.id, BUYER_WEBHOOK_ID]
        );
        return r.rows[0]!.res;
      }
    );
    expect(resolvedTransfer.status).toBe("resolved");
    expect(resolvedTransfer.balance_after).toBe(90_000);

    const integrity = await runner.asRole("service_role", null, async () => {
      const r = await db.query(`SELECT * FROM public.wallet_integrity`);
      return r.rows;
    });
    expect(integrity).toHaveLength(0);
  });

  it("5. AppSec Edge Defenses: Pre-Turnstile Lockout Shield, IP Spoofing & L1 LRU, Ticket Origin Lock, Delivery Upload Magic-Bytes & License/HWID API + 7-Day Cooldown", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_TEST_ORIGIN);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key-v12-test");
    vi.stubEnv("LICENSE_API_SECRET", "loader_hmac_secret_v12_test");

    const adminAdapter = createPgliteSupabaseAdminAdapter(db, runner);
    vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
      adminAdapter as never
    );

    // 5A. Pre-Turnstile Account Lockout Shield (`HCK-01` / `BK-P0-05`):
    // 8 0-CAPTCHA bot requests from rotating IPs MUST NOT lock out `admin`!
    const turnstileSpy = vi
      .spyOn(turnstile, "verifyTurnstileToken")
      .mockResolvedValue({
        success: false,
        configured: true,
        errorMessage: "Vui lòng hoàn tất xác minh bảo mật Cloudflare Turnstile.",
      });

    for (let i = 1; i <= 8; i += 1) {
      dynamicRequestHeaders = new Headers({
        "x-forwarded-for": `198.51.100.${100 + i}`,
      });
      const botAttempt = await inlineLoginAction({
        username: "admin",
        password: "WrongBotPassword123!",
        turnstileToken: "",
      });
      expect(botAttempt.ok).toBe(false);
    }

    const acctLockRowAfterBot = await runner.asRole(
      "service_role",
      null,
      async () => {
        const r = await db.query(
          `SELECT * FROM public.rate_limits WHERE key = 'auth:login:acct:admin'`
        );
        return r.rows;
      }
    );
    expect(acctLockRowAfterBot).toHaveLength(0);

    // Legitimate Owner immediately logs in with valid Turnstile token -> SUCCEEDS & 0 layout cache purge!
    turnstileSpy.mockResolvedValue({ success: true, configured: true });
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue({
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({
          data: { user: { id: OWNER_ID } },
          error: null,
        }),
        signOut: vi.fn(),
      },
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { role: "admin", is_banned: false },
              error: null,
            }),
          }),
        }),
      }),
    } as never);

    dynamicRequestHeaders = new Headers({
      "x-forwarded-for": "203.0.113.200",
    });
    const legitAdminLogin = await inlineLoginAction({
      username: "admin",
      password: "ValidAdminPassword#2026",
      turnstileToken: "valid-turnstile-token",
    });
    expect(legitAdminLogin.ok).toBe(true);
    expect(revalidatePathMock).not.toHaveBeenCalledWith("/", "layout");

    // 5B. IP Guard (`request-guard.ts`) & L1 Bounded LRU (`rate-limit.ts`)
    const forgedHeaders = new Headers({
      "true-client-ip": "1.1.1.1",
      "x-real-ip": "8.8.8.8",
      "cf-connecting-ip": "9.9.9.9",
      "x-forwarded-for":
        "not-an-ip, '; DROP TABLE rate_limits;--, 203.0.113.77:54321, 10.0.0.12",
    });
    // Without TRUST_CLOUDFLARE_HEADERS=true, CF/True-Client-IP/X-Real-IP & SQLi garbage are all ignored!
    expect(extractClientIpFromHeaders(forgedHeaders)).toBe("203.0.113.77");
    expect(
      extractClientIpFromHeaders(forgedHeaders, { trustCloudflareHeaders: true })
    ).toBe("9.9.9.9");

    // Verify L1 fallback rate-limiter enforces limits (fail-closed) & bounds LRU at MAX_L1_RATE_LIMIT_KEYS (2,000)
    vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(null);
    for (let i = 0; i < MAX_L1_RATE_LIMIT_KEYS + 50; i += 1) {
      const r = await checkRateLimit("auth", `lru-flood-ip-${i}`);
      expect(r.allowed).toBe(true);
    }
    for (let hit = 1; hit <= 5; hit += 1) {
      const r = await checkRateLimit("auth", "brute-ip-target");
      expect(r.allowed).toBe(true);
    }
    const sixthHit = await checkRateLimit("auth", "brute-ip-target");
    expect(sixthHit.allowed).toBe(false);
    expect(sixthHit.source).toBe("memory");

    // Restore real PGlite admin adapter for Upload & License tests
    resetRateLimitL1Cache();
    vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
      adminAdapter as never
    );

    // 5C. `isTrustedTicketStorageUrl` blocks foreign *.supabase.co projects & root-relative paths
    expect(
      isTrustedTicketStorageUrl(
        `${SUPABASE_TEST_ORIGIN}/storage/v1/object/sign/private-vault/tickets/${BUYER_HWID_ID}/shot.webp?token=abc`,
        SUPABASE_TEST_ORIGIN
      )
    ).toBe(true);
    expect(
      isTrustedTicketStorageUrl(
        "https://attacker-rogue-proj.supabase.co/storage/v1/object/public/public-media/tickets/ip-canary.png",
        SUPABASE_TEST_ORIGIN
      )
    ).toBe(false);
    expect(
      isTrustedTicketStorageUrl(
        "/storage/v1/object/public/public-media/tickets/relative.png",
        SUPABASE_TEST_ORIGIN
      )
    ).toBe(false);
    expect(
      isTrustedTicketStorageUrl(
        `${SUPABASE_TEST_ORIGIN}/storage/v1/object/sign/private-vault/tickets/../deliveries/secret.zip`,
        SUPABASE_TEST_ORIGIN
      )
    ).toBe(false);

    // 5D. `uploadAdminDeliveryAssetAction` blocks BOM+whitespace HTML polyglots & fake PDFs missing `%PDF-`
    vi.spyOn(authGuards, "requireUser").mockResolvedValue({
      userId: OWNER_ID,
      username: "owner_v12",
      email: "owner@users.hloimods.local",
      profile: {
        id: OWNER_ID,
        username: "owner_v12",
        email: "owner@users.hloimods.local",
        full_name: "Owner",
        avatar_url: null,
        role: "admin",
        balance: 0,
        bonus_balance: 0,
        is_banned: false,
        banned_reason: null,
        staff_permissions: {},
        created_at: "2026-12-04T00:00:00Z",
        updated_at: "2026-12-04T00:00:00Z",
      },
    });

    const paddedHtmlBytes = Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from(" ".repeat(320) + "\n\t<!DOCTYPE html><script>alert(1)</script>"),
    ]);
    const htmlFd = new FormData();
    htmlFd.set(
      "file",
      new File([paddedHtmlBytes], "readme.txt", { type: "text/plain" })
    );
    const blockedHtmlUpload = await uploadAdminDeliveryAssetAction(htmlFd);
    expect(blockedHtmlUpload.ok).toBe(false);
    if (!blockedHtmlUpload.ok) {
      expect(blockedHtmlUpload.error).toMatch(/markup|kịch bản/i);
    }

    const fakePdfFd = new FormData();
    fakePdfFd.set(
      "file",
      new File([Buffer.from("NOT_A_REAL_PDF_HEADER_DATA")], "invoice.pdf", {
        type: "application/pdf",
      })
    );
    const blockedPdfUpload = await uploadAdminDeliveryAssetAction(fakePdfFd);
    expect(blockedPdfUpload.ok).toBe(false);
    if (!blockedPdfUpload.ok) {
      expect(blockedPdfUpload.error).toContain("%PDF-");
    }

    const realPdfFd = new FormData();
    realPdfFd.set(
      "file",
      new File([Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n")], "manual-v12.pdf", {
        type: "application/pdf",
      })
    );
    const validPdfUpload = await uploadAdminDeliveryAssetAction(realPdfFd);
    expect(validPdfUpload.ok).toBe(true);
    if (validPdfUpload.ok) {
      expect(validPdfUpload.url).toContain(
        `${SUPABASE_TEST_ORIGIN}/storage/v1/object/authenticated/private-vault/deliveries/`
      );
      expect(validPdfUpload.previewUrl).toContain("token=signed-ttl-3600");
      const cleanupRes = await deleteAdminDraftDeliveryAssetsAction([
        validPdfUpload.url,
      ]);
      expect(cleanupRes.ok).toBe(true);
    }

    // 5E. `POST /api/v1/license/verify` HMAC + HWID Lock + `member_reset_order_key_hwid` 7-Day Cooldown
    const hwidKeyVal = "HLOI-V12-HWID-PRO-KEY-777";
    await runner.asRole("service_role", null, async () => {
      await db.query(
        `INSERT INTO public.product_keys (product_id, key_value, status, seq)
         VALUES ($1::uuid, $2, 'available', 1)`,
        [PROD_HWID_LOCK_ID, hwidKeyVal]
      );
    });

    await seedRealCashDeposit(db, runner, BUYER_HWID_ID, 100_000);
    const hwidOrder = await runner.asRole(
      "authenticated",
      BUYER_HWID_ID,
      async () => {
        const r = await db.query<{ ord: { order_id: string } }>(
          `SELECT public.purchase_product($1::uuid, 1, 'buy-hwid-locked-1') AS ord`,
          [PROD_HWID_LOCK_ID]
        );
        return r.rows[0]!.ord;
      }
    );

    const soldHwidKey = await runner.asRole(
      "authenticated",
      BUYER_HWID_ID,
      async () => {
        const r = await db.query<{ key_id: string }>(
          `SELECT key_id FROM public.get_my_order_keys($1::uuid)`,
          [hwidOrder.order_id]
        );
        return r.rows[0]!;
      }
    );

    const makeSignedLicenseReq = (
      payload: Record<string, unknown>,
      ipSuffix: number,
      overrideSig?: string
    ) => {
      const raw = JSON.stringify(payload);
      const sig =
        overrideSig ??
        crypto
          .createHmac("sha256", "loader_hmac_secret_v12_test")
          .update(raw, "utf8")
          .digest("hex");
      return new NextRequest("http://localhost:3000/api/v1/license/verify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": `198.51.100.${ipSuffix}`,
          "x-hloi-signature": `sha256=${sig}`,
        },
        body: raw,
      });
    };

    // Invalid HMAC signature -> 401 INVALID_SIGNATURE
    const badSigRes = await postLicenseVerify(
      makeSignedLicenseReq(
        { license_key: hwidKeyVal, hwid_hash: "WIN11-DEVICE-ALPHA" },
        10,
        "0".repeat(64)
      )
    );
    expect(badSigRes.status).toBe(401);

    // Missing HWID on HWID-locked product -> 400 HWID_REQUIRED
    const missingHwidRes = await postLicenseVerify(
      makeSignedLicenseReq({ license_key: hwidKeyVal }, 11)
    );
    expect(missingHwidRes.status).toBe(400);
    expect(((await missingHwidRes.json()) as { code: string }).code).toBe(
      "HWID_REQUIRED"
    );

    // First activation binds WIN11-DEVICE-ALPHA -> 200 LICENSE_VALID
    const bindAlphaRes = await postLicenseVerify(
      makeSignedLicenseReq(
        {
          license_key: hwidKeyVal,
          product_slug: "hwid-locked-loader-pro",
          hwid_hash: "WIN11-DEVICE-ALPHA",
        },
        12
      )
    );
    expect(bindAlphaRes.status).toBe(200);
    const bindAlphaJson = (await bindAlphaRes.json()) as {
      valid: boolean;
      code: string;
      hwid_bound: boolean;
    };
    expect(bindAlphaJson.valid).toBe(true);
    expect(bindAlphaJson.hwid_bound).toBe(true);

    // Second device WIN11-DEVICE-BETA rejected -> 403 HWID_MISMATCH
    const mismatchBetaRes = await postLicenseVerify(
      makeSignedLicenseReq(
        {
          license_key: hwidKeyVal,
          product_slug: "hwid-locked-loader-pro",
          hwid_hash: "WIN11-DEVICE-BETA",
        },
        13
      )
    );
    expect(mismatchBetaRes.status).toBe(403);
    expect(((await mismatchBetaRes.json()) as { code: string }).code).toBe(
      "HWID_MISMATCH"
    );

    // Advance wall-clock > 5ms so audit log `created_at` strictly orders reset after bind
    await new Promise((resolve) => setTimeout(resolve, 10));

    // Buyer self-resets HWID once -> SUCCEEDS; immediate second reset -> BLOCKED by 7-day cooldown!
    const firstReset = await runner.asRole(
      "authenticated",
      BUYER_HWID_ID,
      async () => {
        const r = await db.query<{
          res: { hwid_reset_count: number };
        }>(
          `SELECT public.member_reset_order_key_hwid($1::uuid, $2::uuid) AS res`,
          [hwidOrder.order_id, soldHwidKey.key_id]
        );
        return r.rows[0]!.res;
      }
    );
    expect(firstReset.hwid_reset_count).toBe(1);

    await expect(
      runner.asRole("authenticated", BUYER_HWID_ID, () =>
        db.query(
          `SELECT public.member_reset_order_key_hwid($1::uuid, $2::uuid)`,
          [hwidOrder.order_id, soldHwidKey.key_id]
        )
      )
    ).rejects.toThrow(/HWID_RESET_COOLDOWN/);

    await new Promise((resolve) => setTimeout(resolve, 10));
    resetRateLimitL1Cache();
    await runner.asRole("service_role", null, async () => {
      await db.query(`DELETE FROM public.rate_limits`);
    });

    // After reset, WIN11-DEVICE-BETA binds cleanly -> 200 LICENSE_VALID!
    const bindBetaRes = await postLicenseVerify(
      makeSignedLicenseReq(
        {
          license_key: hwidKeyVal,
          product_slug: "hwid-locked-loader-pro",
          hwid_hash: "WIN11-DEVICE-BETA",
        },
        14
      )
    );
    expect(bindBetaRes.status).toBe(200);

    // Refunding the order immediately revokes the license -> 403 LICENSE_REVOKED
    await runner.asRole("authenticated", OWNER_ID, async () => {
      await db.query(
        `SELECT public.admin_refund_order($1::uuid, 'Refunded HWID order', true)`,
        [hwidOrder.order_id]
      );
    });

    const afterRefundVerify = await postLicenseVerify(
      makeSignedLicenseReq(
        {
          license_key: hwidKeyVal,
          product_slug: "hwid-locked-loader-pro",
          hwid_hash: "WIN11-DEVICE-BETA",
        },
        15
      )
    );
    expect(afterRefundVerify.status).toBe(403);
    expect(((await afterRefundVerify.json()) as { code: string }).code).toBe(
      "LICENSE_REVOKED"
    );
  });
});

import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const revalidatePathMock = vi.fn();
const updateTagMock = vi.fn();
const revalidateTagMock = vi.fn();

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  updateTag: (...args: unknown[]) => updateTagMock(...args),
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
  revalidateTag: (...args: unknown[]) => revalidateTagMock(...args),
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: vi.fn((target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  }),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.88" }),
  cookies: async () => ({ getAll: () => [] }),
}));

const dispatchAdminAlertMock = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/notifications/admin-alerts", () => ({
  dispatchAdminAlert: (...args: unknown[]) => dispatchAdminAlertMock(...args),
}));

const verifierSignInMock = vi.fn();
const verifierSignOutMock = vi.fn().mockResolvedValue({ error: null });
vi.mock("@supabase/supabase-js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@supabase/supabase-js")>();
  return {
    ...actual,
    createClient: vi.fn(() => ({
      auth: {
        signInWithPassword: (...args: unknown[]) => verifierSignInMock(...args),
        signOut: (...args: unknown[]) => verifierSignOutMock(...args),
      },
    })),
  };
});

import { changePasswordAction } from "@/app/(member)/account/actions";
import { createTicketAction } from "@/app/(member)/tickets/actions";
import { deleteDraftTicketImageAction } from "@/app/(member)/tickets/upload-action";
import { submitReviewAction } from "@/app/(store)/store/[slug]/actions";
import { adminAdjustBalanceAction } from "@/app/admin/users/actions";
import {
  GET as getCatalogBatch,
  POST as postCatalogBatch,
} from "@/app/api/catalog/batch/route";
import { POST as postBankWebhook } from "@/app/api/payments/bank-webhook/route";
import { POST as postLicenseVerify } from "@/app/api/v1/license/verify/route";
import { buildNapasVietQrEmvPayload } from "@/components/store/vietqr-receipt-card";
import * as authGuards from "@/lib/auth/guards";
import { hashLegacyHwidHex } from "@/lib/auth/license";
import { isBypassedProxyPath } from "@/lib/auth/routes";
import { expireCatalogTag } from "@/lib/catalog/store-catalog";
import { reconcileDepositRecord } from "@/lib/payments/zalopay";
import * as supabaseAdmin from "@/lib/supabase/admin";
import * as supabaseServer from "@/lib/supabase/server";
import type { Deposit, Profile } from "@/lib/supabase/types";
import { isPublicSupabaseConfigured } from "@/lib/supabase/url";
import { escapeCsvCell } from "@/lib/utils/admin-tools";
import {
  PRIVATE_VAULT_BUCKET,
  buildPrivateVaultReferenceUrl,
  extractOwnedTicketVaultPath,
  extractPrivateVaultObjectPath,
  signPrivateVaultBatchUrls,
} from "@/lib/utils/private-vault";
import { resetRateLimitL1Cache } from "@/lib/utils/rate-limit";

const ROOT = process.cwd();
const SUPABASE_TEST_ORIGIN = "https://shopvault-v122.supabase.co";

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

function computeEmvCrc16Hex(payloadWithoutCrcValue: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payloadWithoutCrcValue.length; i += 1) {
    crc ^= (payloadWithoutCrcValue.charCodeAt(i) & 0xff) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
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
                  set_config('request.jwt.claim.role', $2, true),
                  set_config('request.jwt.claims', $3, true)`,
          [
            userId ?? "",
            role,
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
    onStorageRemove?: (bucketId: string, paths: string[]) => void;
    authOverrides?: {
      updateUser?: (attrs: Record<string, unknown>) => Promise<{ error: { message: string } | null }>;
      signOut?: (opts?: { scope?: string }) => Promise<{ error: null }>;
    };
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
    credit_wallet_from_bank_webhook: {
      sql: `SELECT public.credit_wallet_from_bank_webhook(
              p_app_trans_id => $1::text,
              p_bank_ref => $2::text,
              p_amount => $3::bigint,
              p_raw_webhook => $4::jsonb
            ) AS data`,
      buildParams: (a) => [
        a.p_app_trans_id,
        a.p_bank_ref,
        a.p_amount,
        JSON.stringify(a.p_raw_webhook ?? a.p_raw_payload ?? {}),
      ],
    },
    credit_wallet_from_zalopay: {
      sql: `SELECT public.credit_wallet_from_zalopay(
              p_app_trans_id => $1::text,
              p_zp_trans_id => $2::text,
              p_amount => $3::bigint,
              p_raw_callback => $4::jsonb
            ) AS data`,
      buildParams: (a) => [
        a.p_app_trans_id,
        a.p_zp_trans_id,
        a.p_amount,
        JSON.stringify(a.p_raw_callback ?? {}),
      ],
    },
    record_unmatched_bank_transfer: {
      sql: `SELECT public.record_unmatched_bank_transfer(
              p_provider => $1::text,
              p_bank_ref => $2::text,
              p_amount => $3::bigint,
              p_transfer_content => $4::text,
              p_extracted_codes => $5::text[],
              p_reason => $6::text,
              p_matched_deposit_id => $7::uuid,
              p_matched_user_id => $8::uuid,
              p_raw_payload => $9::jsonb
            ) AS data`,
      buildParams: (a) => [
        a.p_provider,
        a.p_bank_ref,
        a.p_amount,
        a.p_transfer_content ?? "",
        Array.isArray(a.p_extracted_codes) ? a.p_extracted_codes : [],
        a.p_reason ?? "unknown",
        a.p_matched_deposit_id ?? null,
        a.p_matched_user_id ?? null,
        JSON.stringify(a.p_raw_payload ?? {}),
      ],
    },
    admin_adjust_balance: {
      sql: `SELECT public.admin_adjust_balance(
              p_target_user_id => $1::uuid,
              p_amount => $2::bigint,
              p_reason => $3::text,
              p_is_bonus => $4::boolean
            ) AS data`,
      buildParams: (a) => [
        a.p_target_user_id,
        a.p_amount,
        a.p_reason,
        Boolean(a.p_is_bonus),
      ],
    },
    admin_resolve_unmatched_transfer: {
      sql: `SELECT public.admin_resolve_unmatched_transfer(
              p_transfer_id => $1::uuid,
              p_action => $2::text,
              p_target_user_id => $3::uuid,
              p_deposit_id => $4::uuid,
              p_note => $5::text,
              p_ignore_matched_deposit => $6::boolean
            ) AS data`,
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
      sql: `SELECT public.create_support_ticket(
              $1::text, $2::text, $3::text, $4::uuid, $5::text
            ) AS data`,
      buildParams: (a) => [
        a.p_category,
        a.p_subject,
        a.p_message,
        a.p_order_id ?? null,
        a.p_attachment_url ?? null,
      ],
    },
  };

  function createTableBuilder(tableName: string) {
    const safeTable = `public.${assertSafeIdentifier(tableName)}`;
    let op: "select" | "insert" | "update" | "delete" = "select";
    let selectCols = "*";
    let payloadData: Record<string, unknown> | null = null;
    const whereClauses: Array<(nextParam: (val: unknown) => string) => string> = [];
    const orderClauses: string[] = [];
    let limitCount: number | null = null;
    let wantMaybeSingle = false;
    let wantReturnSelect = false;

    async function executeQuery(): Promise<{
      data: unknown;
      error: { code?: string; message: string; details?: string } | null;
    }> {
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
      select(cols = "*") {
        if (op === "insert" || op === "update") {
          wantReturnSelect = true;
        } else {
          op = "select";
          selectCols = cols;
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
      ilike(col: string, pattern: string) {
        const safeCol = assertSafeIdentifier(col);
        whereClauses.push((nextParam) => `${safeCol} ILIKE ${nextParam(pattern)}`);
        return builder;
      },
      is(col: string, val: null | boolean) {
        const safeCol = assertSafeIdentifier(col);
        if (val === null) {
          whereClauses.push(() => `${safeCol} IS NULL`);
        } else {
          whereClauses.push(() => `${safeCol} IS ${val ? "TRUE" : "FALSE"}`);
        }
        return builder;
      },
      in(col: string, vals: unknown[]) {
        const safeCol = assertSafeIdentifier(col);
        if (vals.length === 0) {
          whereClauses.push(() => "FALSE");
        } else {
          whereClauses.push(
            (nextParam) => `${safeCol} IN (${vals.map((v) => nextParam(v)).join(", ")})`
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
            const isNullMatch = /^([a-zA-Z_][a-zA-Z0-9_]*)\.is\.null$/i.exec(part);
            if (isNullMatch) {
              return `${assertSafeIdentifier(isNullMatch[1]!)} IS NULL`;
            }
            const lteMatch = /^([a-zA-Z_][a-zA-Z0-9_]*)\.lte\.(.+)$/.exec(part);
            if (lteMatch) {
              return `${assertSafeIdentifier(lteMatch[1]!)} <= ${nextParam(lteMatch[2]!)}`;
            }
            const eqMatch = /^([a-zA-Z_][a-zA-Z0-9_]*)\.eq\.(.+)$/.exec(part);
            if (eqMatch) {
              return `${assertSafeIdentifier(eqMatch[1]!)} = ${nextParam(eqMatch[2]!)}`;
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
      limit(n: number) {
        limitCount = n;
        return builder;
      },
      single() {
        wantMaybeSingle = true;
        if (limitCount === null) limitCount = 1;
        return executeQuery();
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
          const res = await db.query<{ data: unknown }>(def.sql, def.buildParams(args));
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
          async remove(paths: string[]) {
            options.onStorageRemove?.(bucketId, paths);
            return { data: paths.map((name) => ({ name })), error: null };
          },
          async createSignedUrl(objectPath: string) {
            return {
              data: {
                signedUrl: `${SUPABASE_TEST_ORIGIN}/storage/v1/object/sign/${bucketId}/${objectPath}?token=signed`,
              },
              error: null,
            };
          },
          async createSignedUrls(objectPaths: string[]) {
            return {
              data: objectPaths.map((p) => ({
                path: p,
                signedUrl: `${SUPABASE_TEST_ORIGIN}/storage/v1/object/sign/${bucketId}/${p}?token=batch-signed`,
                error: null,
              })),
              error: null,
            };
          },
        };
      },
    },
    auth: {
      updateUser:
        options.authOverrides?.updateUser ??
        (async () => ({ error: null })),
      signOut:
        options.authOverrides?.signOut ??
        (async () => ({ error: null })),
    },
  };
}

describe("HLoi Mods v12.2 — Final Hardening, Dual-Bucket Isolation, License/Vault Security & Wrapper Contracts", () => {
  const OWNER_ID = "00000000-0000-4000-8122-000000000001";
  const STAFF_ALL_PERMS_ID = "00000000-0000-4000-8122-000000000002";
  const USER_WEBHOOK_ID = "00000000-0000-4000-8122-000000000003";
  const USER_WALLET_ID = "00000000-0000-4000-8122-000000000004";
  const USER_LICENSE_ID = "00000000-0000-4000-8122-000000000005";
  const USER_DEPOSIT_ID = "00000000-0000-4000-8122-000000000006";
  const USER_TICKET_ID = "00000000-0000-4000-8122-000000000007";
  const USER_REVIEWER_ID = "00000000-0000-4000-8122-000000000008";

  const PROD_OPT_HWID_ID = "10000000-0000-4000-8122-000000000001";
  const PROD_AUTO_PACK_ID = "10000000-0000-4000-8122-000000000002";

  let db: PGlite;
  let runner: ReturnType<typeof createPGliteRunner>;
  let migrationsLoaded: string[] = [];

  async function loadProfile(userId: string): Promise<Profile> {
    return runner.asRole("service_role", null, async () => {
      const res = await db.query<Record<string, unknown>>(
        `SELECT * FROM public.profiles WHERE id = $1::uuid`,
        [userId]
      );
      return normalizePgRow<Profile>(res.rows[0]!);
    });
  }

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
          ($1, 'owner122@users.hloimods.local',    '{"username":"owner_v122"}'::jsonb),
          ($2, 'staff122@users.hloimods.local',    '{"username":"staff_v122"}'::jsonb),
          ($3, 'webhook122@users.hloimods.local',  '{"username":"webhook_v122"}'::jsonb),
          ($4, 'wallet122@users.hloimods.local',   '{"username":"wallet_v122"}'::jsonb),
          ($5, 'license122@users.hloimods.local',  '{"username":"license_v122"}'::jsonb),
          ($6, 'deposit122@users.hloimods.local',  '{"username":"deposit_v122"}'::jsonb),
          ($7, 'ticket122@users.hloimods.local',   '{"username":"ticket_v122"}'::jsonb),
          ($8, 'reviewer122@users.hloimods.local', '{"username":"reviewer_v122"}'::jsonb)`,
        [
          OWNER_ID,
          STAFF_ALL_PERMS_ID,
          USER_WEBHOOK_ID,
          USER_WALLET_ID,
          USER_LICENSE_ID,
          USER_DEPOSIT_ID,
          USER_TICKET_ID,
          USER_REVIEWER_ID,
        ]
      );

      await db.query(
        `UPDATE public.profiles SET role = 'admin', username = 'owner_v122' WHERE id = $1::uuid`,
        [OWNER_ID]
      );
      await db.query(
        `UPDATE public.profiles
         SET role = 'staff',
             username = 'staff_v122',
             staff_permissions = '{"manage_products": true, "manage_keys": true, "manage_orders": true, "manage_deposits": true, "manage_users": true}'::jsonb
         WHERE id = $1::uuid`,
        [STAFF_ALL_PERMS_ID]
      );

      await db.query(
        `INSERT INTO public.products (
           id, name, slug, price, cost_price, is_visible, is_on_sale,
           product_mode, stock_limit, free_public_code, product_specs
         ) VALUES
           ($1::uuid, 'Optional HWID Loader v12.2', 'opt-hwid-loader-v122', 60000, 15000, true, true,
            'paid_auto', NULL, NULL, '{"auto_delivery_kind":"key_pool","hwid_lock":true,"require_hwid":false}'::jsonb),
           ($2::uuid, 'Instant Fixed Pack v12.2', 'instant-fixed-pack-v122', 50000, 12000, true, true,
            'paid_auto', 100, 'FIXED-V122-CODE', '{"auto_delivery_kind":"fixed"}'::jsonb)`,
        [PROD_OPT_HWID_ID, PROD_AUTO_PACK_ID]
      );
    });
  }, 60_000);

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    resetRateLimitL1Cache();
    revalidatePathMock.mockReset();
    updateTagMock.mockReset();
    revalidateTagMock.mockReset();
    dispatchAdminAlertMock.mockClear();
    verifierSignInMock.mockReset();
    verifierSignOutMock.mockClear();
  });

  afterAll(async () => {
    if (db) {
      await db.close();
    }
  });

  it("0. Schema & Bundle Parity: loads all 24 migrations (0001..0024) and executes supabase/full-setup.sql twice idempotently", async () => {
    expect(migrationsLoaded.length).toBe(24);
    expect(migrationsLoaded.at(-1)).toBe(
      "202612060024_v14_0_postgres_rls_initplan_fk_indexes_and_hwid_telemetry.sql"
    );

    const bundleSql = fs.readFileSync(
      path.join(ROOT, "supabase/full-setup.sql"),
      "utf8"
    );
    const freshDb = new PGlite();
    try {
      await bootstrapPgliteRolesAndSchemas(freshDb);
      await freshDb.exec(bundleSql);
      await freshDb.exec(bundleSql);

      const hasIsBonusCol = await freshDb.query<{ cnt: number }>(
        `SELECT COUNT(*)::integer AS cnt
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'wallet_transactions'
           AND column_name = 'is_bonus'`
      );
      expect(hasIsBonusCol.rows[0]?.cnt).toBe(1);
    } finally {
      await freshDb.close();
    }
  });

  it("1. [V122-P0-01] bank-webhook retains 100% customer funds when a second transfer reuses an already-paid transfer_note", async () => {
    vi.stubEnv("BANK_WEBHOOK_SECRET", "sepay-v122-webhook-secret-key");

    const adminClient = createPgliteSupabaseClient(db, runner, {
      role: "service_role",
      userId: null,
    });
    vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
      adminClient as unknown as ReturnType<typeof supabaseAdmin.tryCreateAdminClient>
    );

    // 1A. Member creates a 50,000 VND manual_bank deposit
    const depRow = await runner.asRole("authenticated", USER_WEBHOOK_ID, async () => {
      const res = await db.query<{ data: Deposit }>(
        `SELECT public.create_manual_deposit_request(50000, '', NULL, NULL) AS data`
      );
      return res.rows[0]!.data;
    });
    expect(depRow.transfer_note).toMatch(/^HLM\d{9}$/);

    // 1B. First SePay transfer arrives with bankRef = "SEPAY_FIRST_9001" -> credits 50,000 VND
    const reqFirst = new NextRequest("http://localhost:3000/api/payments/bank-webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Apikey sepay-v122-webhook-secret-key",
      },
      body: JSON.stringify({
        id: 9001,
        referenceCode: "SEPAY_FIRST_9001",
        transferType: "in",
        transferAmount: 50_000,
        content: `Chuyen khoan ${depRow.transfer_note}`,
      }),
    });
    const resFirst = await postBankWebhook(reqFirst);
    expect(resFirst.status).toBe(200);
    const jsonFirst = (await resFirst.json()) as {
      credited: number;
      results: Array<{ outcome: string }>;
    };
    expect(jsonFirst.credited).toBe(1);
    expect(jsonFirst.results[0]?.outcome).toBe("credited");

    // 1C. Exact gateway retry with the SAME bankRef ("SEPAY_FIRST_9001") -> duplicate_bank_ref, 0 unmatched rows
    const reqRetry = new NextRequest("http://localhost:3000/api/payments/bank-webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Apikey sepay-v122-webhook-secret-key",
      },
      body: JSON.stringify({
        id: 9001,
        referenceCode: "SEPAY_FIRST_9001",
        transferType: "in",
        transferAmount: 50_000,
        content: `Chuyen khoan ${depRow.transfer_note}`,
      }),
    });
    const resRetry = await postBankWebhook(reqRetry);
    const jsonRetry = (await resRetry.json()) as {
      results: Array<{ outcome: string }>;
    };
    expect(jsonRetry.results[0]?.outcome).toBe("duplicate_bank_ref");

    // 1D. Customer accidentally sends a SECOND real bank transfer reusing the same HLM note ("SEPAY_SECOND_9002")
    dispatchAdminAlertMock.mockClear();
    const reqSecond = new NextRequest("http://localhost:3000/api/payments/bank-webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Apikey sepay-v122-webhook-secret-key",
      },
      body: JSON.stringify({
        id: 9002,
        referenceCode: "SEPAY_SECOND_9002",
        transferType: "in",
        transferAmount: 80_000,
        content: `Chuyen tiep ${depRow.transfer_note}`,
      }),
    });
    const resSecond = await postBankWebhook(reqSecond);
    expect(resSecond.status).toBe(200);
    const jsonSecond = (await resSecond.json()) as {
      credited: number;
      results: Array<{ outcome: string; depositId?: string }>;
    };
    expect(jsonSecond.credited).toBe(0);
    expect(jsonSecond.results[0]?.outcome).toBe("already_paid");
    expect(jsonSecond.results[0]?.depositId).toBe(depRow.id);

    // Verify unmatched_bank_transfers captured the reused-note transfer with exact reason & matched IDs
    const unmatchedCheck = await runner.asRole("service_role", null, async () => {
      const res = await db.query<{
        id: string;
        reason: string;
        amount: string;
        matched_deposit_id: string | null;
        matched_user_id: string | null;
        status: string;
      }>(
        `SELECT id, reason, amount::text, matched_deposit_id::text, matched_user_id::text, status
         FROM public.unmatched_bank_transfers
         WHERE bank_ref = 'SEPAY_SECOND_9002'`
      );
      return res.rows[0] ?? null;
    });
    expect(unmatchedCheck).not.toBeNull();
    expect(unmatchedCheck!.reason).toBe("paid_deposit_reused_transfer_note");
    expect(Number(unmatchedCheck!.amount)).toBe(80_000);
    expect(unmatchedCheck!.matched_deposit_id).toBe(depRow.id);
    expect(unmatchedCheck!.matched_user_id).toBe(USER_WEBHOOK_ID);
    expect(unmatchedCheck!.status).toBe("unmatched");
    expect(dispatchAdminAlertMock).toHaveBeenCalledTimes(1);

    // Owner Admin can rescue the second transfer via p_ignore_matched_deposit = true -> total balance = 130,000
    await runner.asRole("authenticated", OWNER_ID, async () => {
      await db.query(
        `SELECT public.admin_resolve_unmatched_transfer(
           $1::uuid, 'credit', $2::uuid, NULL, 'Cộng bù giao dịch CK trùng nội dung HLM', true
         )`,
        [unmatchedCheck!.id, USER_WEBHOOK_ID]
      );
    });
    const profileAfter = await loadProfile(USER_WEBHOOK_ID);
    expect(profileAfter.balance).toBe(130_000);
  });

  it("2. [V122-P0-02] private-vault unified parser blocks %252e%252e%252f & /STORAGE/ differentials and signs batches in 1 RTT", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_TEST_ORIGIN);

    // Block double-encoded traversal, raw dot-dot, backslashes, and wrong-user paths
    expect(
      extractPrivateVaultObjectPath(
        `${SUPABASE_TEST_ORIGIN}/storage/v1/object/authenticated/private-vault/tickets/${USER_TICKET_ID}/%252e%252e%252fsecret.png`
      )
    ).toBeNull();
    expect(
      extractPrivateVaultObjectPath(`tickets/${USER_TICKET_ID}/%2e%2e/secret.png`)
    ).toBeNull();
    expect(
      extractPrivateVaultObjectPath(`tickets/${USER_TICKET_ID}\\escape.png`)
    ).toBeNull();
    expect(
      extractOwnedTicketVaultPath(
        `${SUPABASE_TEST_ORIGIN}/storage/v1/object/authenticated/private-vault/tickets/${OWNER_ID}/other.png`,
        USER_TICKET_ID
      )
    ).toBeNull();

    // Normalize uppercase /STORAGE/V1/OBJECT/AUTHENTICATED/PRIVATE-VAULT/ + query/hash suffixes cleanly
    const normalizedUpper = extractOwnedTicketVaultPath(
      `${SUPABASE_TEST_ORIGIN}/STORAGE/V1/OBJECT/AUTHENTICATED/PRIVATE-VAULT/tickets/${USER_TICKET_ID}/170000-proof.webp?token=temp#hash`,
      USER_TICKET_ID
    );
    expect(normalizedUpper).toBe(`tickets/${USER_TICKET_ID}/170000-proof.webp`);

    // Verify 1-RTT batch signing (createSignedUrls called ONCE, createSignedUrl called ZERO times)
    const createSignedUrlsSpy = vi.fn(async (paths: string[]) => ({
      data: paths.map((p) => ({
        path: p,
        signedUrl: `${SUPABASE_TEST_ORIGIN}/storage/v1/object/sign/${PRIVATE_VAULT_BUCKET}/${p}?token=batch1rtt`,
        error: null,
      })),
      error: null,
    }));
    const createSignedUrlSpy = vi.fn();

    vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue({
      storage: {
        from: () => ({
          createSignedUrls: createSignedUrlsSpy,
          createSignedUrl: createSignedUrlSpy,
        }),
      },
    } as unknown as ReturnType<typeof supabaseAdmin.tryCreateAdminClient>);

    const urlA = `${SUPABASE_TEST_ORIGIN}/storage/v1/object/authenticated/private-vault/tickets/${USER_TICKET_ID}/a.png`;
    const urlB = `${SUPABASE_TEST_ORIGIN}/storage/v1/object/authenticated/private-vault/tickets/${USER_TICKET_ID}/b.jpg`;
    const urlC = `${SUPABASE_TEST_ORIGIN}/storage/v1/object/authenticated/private-vault/tickets/${USER_TICKET_ID}/c.webp`;

    const signedMap = await signPrivateVaultBatchUrls([
      urlA,
      urlB,
      urlA, // duplicate -> deduplicated before batch call
      urlC,
      "https://cdn.example.com/external-public.png",
    ]);

    expect(createSignedUrlsSpy).toHaveBeenCalledTimes(1);
    expect(createSignedUrlsSpy.mock.calls[0]?.[0]).toEqual([
      `tickets/${USER_TICKET_ID}/a.png`,
      `tickets/${USER_TICKET_ID}/b.jpg`,
      `tickets/${USER_TICKET_ID}/c.webp`,
    ]);
    expect(createSignedUrlSpy).not.toHaveBeenCalled();
    expect(signedMap.get(urlA)).toContain("?token=batch1rtt");
    expect(signedMap.get(urlB)).toContain("?token=batch1rtt");
    expect(signedMap.get(urlC)).toContain("?token=batch1rtt");
    expect(signedMap.has("https://cdn.example.com/external-public.png")).toBe(false);
  });

  it("3. [V122-P0-03] admin_adjust_balance enforces strict dual-bucket overdraft guards and accurate wallet_transactions.is_bonus", async () => {
    // Seed 100,000 real cash (is_bonus = false) + 50,000 bonus (is_bonus = true)
    await runner.asRole("authenticated", OWNER_ID, async () => {
      await db.query(
        `SELECT public.admin_adjust_balance($1::uuid, 100000, 'Cộng bù tiền nạp thực tế', false)`,
        [USER_WALLET_ID]
      );
      await db.query(
        `SELECT public.admin_adjust_balance($1::uuid, 50000, 'Tặng thưởng sự kiện v12.2', true)`,
        [USER_WALLET_ID]
      );
    });

    const seeded = await loadProfile(USER_WALLET_ID);
    expect(seeded.balance).toBe(150_000);
    expect(seeded.bonus_balance).toBe(50_000);

    // Attempting to debit -60,000 from bonus bucket (only 50,000 bonus available) -> INSUFFICIENT_BONUS_BALANCE
    await expect(
      runner.asRole("authenticated", OWNER_ID, async () => {
        await db.query(
          `SELECT public.admin_adjust_balance($1::uuid, -60000, 'Thu hồi vượt trần ví thưởng', true)`,
          [USER_WALLET_ID]
        );
      })
    ).rejects.toThrow(/INSUFFICIENT_BONUS_BALANCE/);

    // Attempting to debit -110,000 from real cash bucket (only 100,000 cash available) -> INSUFFICIENT_CASH_BALANCE
    await expect(
      runner.asRole("authenticated", OWNER_ID, async () => {
        await db.query(
          `SELECT public.admin_adjust_balance($1::uuid, -110000, 'Trừ vượt trần ví tiền nạp thực', false)`,
          [USER_WALLET_ID]
        );
      })
    ).rejects.toThrow(/INSUFFICIENT_CASH_BALANCE/);

    // Valid -30,000 bonus debit + valid -40,000 cash debit
    await runner.asRole("authenticated", OWNER_ID, async () => {
      await db.query(
        `SELECT public.admin_adjust_balance($1::uuid, -30000, 'Thu hồi 30k ví thưởng hợp lệ', true)`,
        [USER_WALLET_ID]
      );
      await db.query(
        `SELECT public.admin_adjust_balance($1::uuid, -40000, 'Đối soát trừ 40k tiền nạp thực', false)`,
        [USER_WALLET_ID]
      );
    });

    const afterValid = await loadProfile(USER_WALLET_ID);
    expect(afterValid.balance).toBe(80_000);
    expect(afterValid.bonus_balance).toBe(20_000);

    const txRows = await runner.asRole("service_role", null, async () => {
      const res = await db.query<{
        type: string;
        amount: string;
        is_bonus: boolean;
      }>(
        `SELECT type, amount::text, is_bonus
         FROM public.wallet_transactions
         WHERE user_id = $1::uuid
         ORDER BY seq ASC`,
        [USER_WALLET_ID]
      );
      return res.rows;
    });
    expect(txRows.map((r) => ({ amount: Number(r.amount), is_bonus: r.is_bonus }))).toEqual([
      { amount: 100_000, is_bonus: false },
      { amount: 50_000, is_bonus: true },
      { amount: -30_000, is_bonus: true },
      { amount: -40_000, is_bonus: false },
    ]);
  });

  it("4. [V122-P0-04] blocks Null-HWID bypass once bound, Pass-the-Hash, unsigned browser CORS, and unburned HWID_NOT_BOUND resets", async () => {
    vi.stubEnv("LICENSE_HWID_PEPPER", "v122-test-hwid-pepper-secret");

    const adminClient = createPgliteSupabaseClient(db, runner, {
      role: "service_role",
      userId: null,
    });
    vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
      adminClient as unknown as ReturnType<typeof supabaseAdmin.tryCreateAdminClient>
    );

    // Seed 2 sold keys (1 for HMAC binding, 1 for legacy SHA-256 hex Pass-the-Hash check)
    const { orderId, keyHmacId, keyLegacyId } = await runner.asRole(
      "service_role",
      null,
      async () => {
        const ordRes = await db.query<{ id: string }>(
          `INSERT INTO public.orders (
             order_code, user_id, product_id, product_snapshot, quantity,
             unit_price, total_amount, cash_paid, bonus_paid,
             status, fulfillment_mode, idempotency_key
           ) VALUES (
             'HLOI-20261205-LIC122', $1::uuid, $2::uuid,
             '{"name":"Optional HWID Loader v12.2","slug":"opt-hwid-loader-v122"}'::jsonb,
             2, 60000, 120000, 120000, 0, 'completed', 'auto', 'idem-v122-lic-001'
           ) RETURNING id`,
          [USER_LICENSE_ID, PROD_OPT_HWID_ID]
        );
        const oId = ordRes.rows[0]!.id;

        const k1 = await db.query<{ id: string }>(
          `INSERT INTO public.product_keys (
             product_id, key_value, status, sold_to, sold_at, order_id
           ) VALUES ($1::uuid, 'HLOI-V122-KEY-HMAC-0001', 'sold', $2::uuid, now(), $3::uuid)
           RETURNING id`,
          [PROD_OPT_HWID_ID, USER_LICENSE_ID, oId]
        );

        const legacyHex = hashLegacyHwidHex("LEGACY-RAW-DEVICE-777");
        const k2 = await db.query<{ id: string }>(
          `INSERT INTO public.product_keys (
             product_id, key_value, status, sold_to, sold_at, order_id, hwid_hash, hwid_bound_at
           ) VALUES ($1::uuid, 'HLOI-V122-KEY-LEGACY-0002', 'sold', $2::uuid, now(), $3::uuid, $4::text, now())
           RETURNING id`,
          [PROD_OPT_HWID_ID, USER_LICENSE_ID, oId, legacyHex]
        );

        return {
          orderId: oId,
          keyHmacId: k1.rows[0]!.id,
          keyLegacyId: k2.rows[0]!.id,
        };
      }
    );

    // 4A. Resetting an unbound key raises HWID_NOT_BOUND and does NOT burn the 7-day cooldown
    await expect(
      runner.asRole("authenticated", USER_LICENSE_ID, async () => {
        await db.query(
          `SELECT public.member_reset_order_key_hwid($1::uuid, $2::uuid)`,
          [orderId, keyHmacId]
        );
      })
    ).rejects.toThrow(/HWID_NOT_BOUND/);

    const unboundCheck = await runner.asRole("service_role", null, async () => {
      const res = await db.query<{
        hwid_reset_count: number;
        hwid_last_reset_at: string | null;
      }>(
        `SELECT hwid_reset_count, hwid_last_reset_at::text
         FROM public.product_keys WHERE id = $1::uuid`,
        [keyHmacId]
      );
      return res.rows[0]!;
    });
    expect(unboundCheck.hwid_reset_count).toBe(0);
    expect(unboundCheck.hwid_last_reset_at).toBeNull();

    // 4B. Unsigned browser probe with Sec-Fetch-Mode: cors -> 403 BROWSER_ORIGIN_FORBIDDEN
    const corsProbeReq = new NextRequest(
      "http://localhost:3000/api/v1/license/verify",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "sec-fetch-mode": "cors",
          "x-forwarded-for": "203.0.113.10",
        },
        body: JSON.stringify({
          license_key: "HLOI-V122-KEY-HMAC-0001",
          hwid_hash: "DEVICE-ALPHA-001",
        }),
      }
    );
    const corsProbeRes = await postLicenseVerify(corsProbeReq);
    expect(corsProbeRes.status).toBe(403);
    expect(((await corsProbeRes.json()) as { code: string }).code).toBe(
      "BROWSER_ORIGIN_FORBIDDEN"
    );

    // 4C. First Loader verification binds HWID ("DEVICE-ALPHA-001")
    const bindReq = new NextRequest("http://localhost:3000/api/v1/license/verify", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.11",
      },
      body: JSON.stringify({
        license_key: "HLOI-V122-KEY-HMAC-0001",
        hwid_hash: "DEVICE-ALPHA-001",
      }),
    });
    const bindRes = await postLicenseVerify(bindReq);
    expect(bindRes.status).toBe(200);
    const bindJson = (await bindRes.json()) as { code: string; hwid_bound: boolean };
    expect(bindJson.code).toBe("LICENSE_VALID");
    expect(bindJson.hwid_bound).toBe(true);

    const storedHmacDigest = await runner.asRole("service_role", null, async () => {
      const res = await db.query<{ hwid_hash: string }>(
        `SELECT hwid_hash FROM public.product_keys WHERE id = $1::uuid`,
        [keyHmacId]
      );
      return res.rows[0]!.hwid_hash;
    });
    expect(storedHmacDigest).toMatch(/^hmac256:[0-9a-f]{64}$/);

    // 4D. Null-HWID bypass attempt on already-bound key -> blocked in BOTH HTTP Route AND SQL RPC!
    const nullBypassReq = new NextRequest(
      "http://localhost:3000/api/v1/license/verify",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.12",
        },
        body: JSON.stringify({
          license_key: "HLOI-V122-KEY-HMAC-0001",
        }),
      }
    );
    const nullBypassRes = await postLicenseVerify(nullBypassReq);
    expect(nullBypassRes.status).toBe(400);
    expect(((await nullBypassRes.json()) as { code: string }).code).toBe(
      "HWID_REQUIRED"
    );

    const sqlNullBypass = await runner.asRole("service_role", null, async () => {
      const res = await db.query<{ data: { valid: boolean; reason: string } }>(
        `SELECT public.verify_license_key('HLOI-V122-KEY-HMAC-0001', NULL, NULL, NULL) AS data`
      );
      return res.rows[0]!.data;
    });
    expect(sqlNullBypass).toMatchObject({
      valid: false,
      reason: "HWID_REQUIRED",
    });

    // 4E. Pass-the-Hash attempt (submitting leaked hmac256:<hex> OR leaked 64-hex SHA-256 directly as raw hwid_hash) -> 403 HWID_MISMATCH!
    for (const [keyVal, stolenDigest] of [
      ["HLOI-V122-KEY-HMAC-0001", storedHmacDigest],
      ["HLOI-V122-KEY-LEGACY-0002", hashLegacyHwidHex("LEGACY-RAW-DEVICE-777")],
    ] as const) {
      const pthReq = new NextRequest(
        "http://localhost:3000/api/v1/license/verify",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": "203.0.113.13",
          },
          body: JSON.stringify({
            license_key: keyVal,
            hwid_hash: stolenDigest,
          }),
        }
      );
      const pthRes = await postLicenseVerify(pthReq);
      expect(pthRes.status).toBe(403);
      expect(((await pthRes.json()) as { code: string }).code).toBe(
        "HWID_MISMATCH"
      );
    }
    expect(keyLegacyId).toBeTruthy();

    // 4F. Bound key can now be reset once by owner, then hits 7-day cooldown
    const resetResult = await runner.asRole(
      "authenticated",
      USER_LICENSE_ID,
      async () => {
        const res = await db.query<{ data: { hwid_reset_count: number } }>(
          `SELECT public.member_reset_order_key_hwid($1::uuid, $2::uuid) AS data`,
          [orderId, keyHmacId]
        );
        return res.rows[0]!.data;
      }
    );
    expect(resetResult.hwid_reset_count).toBe(1);

    await expect(
      runner.asRole("authenticated", USER_LICENSE_ID, async () => {
        await db.query(
          `SELECT public.member_reset_order_key_hwid($1::uuid, $2::uuid)`,
          [orderId, keyHmacId]
        );
      })
    ).rejects.toThrow(/HWID_RESET_COOLDOWN/);
  });

  it("5. [V122-P1-05] expireCatalogTag falls back cleanly to revalidateTag(tag, { expire: 0 }) inside Route Handlers", () => {
    updateTagMock.mockImplementationOnce(() => {
      throw new Error(
        "Invariant: updateTag can only be called from within a Server Action"
      );
    });

    expect(() => expireCatalogTag("catalog:products")).not.toThrow();
    expect(updateTagMock).toHaveBeenCalledWith("catalog:products");
    expect(revalidateTagMock).toHaveBeenCalledWith("catalog:products", {
      expire: 0,
    });
  });

  it("6. [V122-P1-07/08/10/11] enforces PostgREST cost_price/sold_key triggers, Owner-only expired rescue, QR replacement, ZaloPay mismatch quarantine, and 2h intent TTL", async () => {
    // 6A. [V122-P1-07] Staff cannot tamper with products.cost_price or read it via admin_get_product_private_fields
    await expect(
      runner.asRole("authenticated", STAFF_ALL_PERMS_ID, async () => {
        await db.query(
          `UPDATE public.products SET cost_price = 1 WHERE id = $1::uuid`,
          [PROD_AUTO_PACK_ID]
        );
      })
    ).rejects.toThrow(/FORBIDDEN_COST_PRICE/);

    const staffPrivateFields = await runner.asRole(
      "authenticated",
      STAFF_ALL_PERMS_ID,
      async () => {
        const res = await db.query<{ data: { cost_price: number | null } }>(
          `SELECT public.admin_get_product_private_fields($1::uuid) AS data`,
          [PROD_AUTO_PACK_ID]
        );
        return res.rows[0]!.data;
      }
    );
    expect(staffPrivateFields.cost_price).toBeNull();

    const ownerPrivateFields = await runner.asRole(
      "authenticated",
      OWNER_ID,
      async () => {
        const res = await db.query<{ data: { cost_price: number | null } }>(
          `SELECT public.admin_get_product_private_fields($1::uuid) AS data`,
          [PROD_AUTO_PACK_ID]
        );
        return res.rows[0]!.data;
      }
    );
    expect(ownerPrivateFields.cost_price).toBe(12_000);

    // Staff cannot DELETE or UPDATE a sold product_key directly via PostgREST
    const soldKeyId = await runner.asRole("service_role", null, async () => {
      const res = await db.query<{ id: string }>(
        `INSERT INTO public.product_keys (product_id, key_value, status, sold_to, sold_at)
         VALUES ($1::uuid, 'HLOI-SOLD-PROTECTED-KEY', 'sold', $2::uuid, now())
         RETURNING id`,
        [PROD_OPT_HWID_ID, USER_DEPOSIT_ID]
      );
      return res.rows[0]!.id;
    });

    const staffDeleteSoldCount = await runner.asRole(
      "authenticated",
      STAFF_ALL_PERMS_ID,
      async () => {
        const res = await db.query(
          `DELETE FROM public.product_keys WHERE id = $1::uuid RETURNING id`,
          [soldKeyId]
        );
        return res.rows.length;
      }
    );
    expect(staffDeleteSoldCount).toBe(0);

    // 6B. [V122-P1-07D] admin_resolve_unmatched_transfer enforces INVALID_DEPOSIT_STATUS & FORBIDDEN_EXPIRED_DEPOSIT_RESCUE
    const { cancelledDepId, expiredDepId, unmatchedForCancelled, unmatchedForExpired } =
      await runner.asRole("service_role", null, async () => {
        const cDep = await db.query<{ id: string }>(
          `INSERT INTO public.deposits (user_id, provider, amount, requested_amount, status, app_trans_id, expires_at)
           VALUES ($1::uuid, 'manual_bank', 30000, 30000, 'cancelled', 'MANUAL_CANC_122', now() + interval '1 hour')
           RETURNING id`,
          [USER_DEPOSIT_ID]
        );
        const eDep = await db.query<{ id: string }>(
          `INSERT INTO public.deposits (user_id, provider, amount, requested_amount, status, app_trans_id, expires_at)
           VALUES ($1::uuid, 'manual_bank', 40000, 40000, 'expired', 'MANUAL_EXP_122', now() - interval '2 hours')
           RETURNING id`,
          [USER_DEPOSIT_ID]
        );
        const u1 = await db.query<{ id: string }>(
          `SELECT (public.record_unmatched_bank_transfer(
             'sepay', 'REF_CANC_122', 30000, 'HLM0001', ARRAY['HLM0001'], 'deposit_cancelled_or_stale',
             $1::uuid, $2::uuid, '{}'::jsonb
           ) ->> 'id')::text AS id`,
          [cDep.rows[0]!.id, USER_DEPOSIT_ID]
        );
        const u2 = await db.query<{ id: string }>(
          `SELECT (public.record_unmatched_bank_transfer(
             'sepay', 'REF_EXP_122', 40000, 'HLM0002', ARRAY['HLM0002'], 'deposit_expired',
             $1::uuid, $2::uuid, '{}'::jsonb
           ) ->> 'id')::text AS id`,
          [eDep.rows[0]!.id, USER_DEPOSIT_ID]
        );
        return {
          cancelledDepId: cDep.rows[0]!.id,
          expiredDepId: eDep.rows[0]!.id,
          unmatchedForCancelled: u1.rows[0]!.id,
          unmatchedForExpired: u2.rows[0]!.id,
        };
      });

    await expect(
      runner.asRole("authenticated", OWNER_ID, async () => {
        await db.query(
          `SELECT public.admin_resolve_unmatched_transfer($1::uuid, 'credit', $2::uuid, $3::uuid, 'Test cancelled', false)`,
          [unmatchedForCancelled, USER_DEPOSIT_ID, cancelledDepId]
        );
      })
    ).rejects.toThrow(/INVALID_DEPOSIT_STATUS/);

    await expect(
      runner.asRole("authenticated", STAFF_ALL_PERMS_ID, async () => {
        await db.query(
          `SELECT public.admin_resolve_unmatched_transfer($1::uuid, 'credit', $2::uuid, $3::uuid, 'Staff try rescue expired', false)`,
          [unmatchedForExpired, USER_DEPOSIT_ID, expiredDepId]
        );
      })
    ).rejects.toThrow(/FORBIDDEN_EXPIRED_DEPOSIT_RESCUE/);

    await runner.asRole("authenticated", OWNER_ID, async () => {
      await db.query(
        `SELECT public.admin_resolve_unmatched_transfer($1::uuid, 'credit', $2::uuid, $3::uuid, 'Owner rescue expired', false)`,
        [unmatchedForExpired, USER_DEPOSIT_ID, expiredDepId]
      );
    });

    // 6C. [V122-P1-08] create_manual_deposit_request replaces unconfirmed QR & expires stale ZaloPay rows before <3 cap; confirm_manual_deposit_transferred blocks ZaloPay
    const staleZpId = await runner.asRole("service_role", null, async () => {
      const res = await db.query<{ id: string }>(
        `INSERT INTO public.deposits (user_id, provider, amount, requested_amount, status, app_trans_id, expires_at)
         VALUES
           ($1::uuid, 'zalopay', 20000, 20000, 'pending', '261205_STALE_ZP_1', now() - interval '10 minutes'),
           ($1::uuid, 'zalopay', 20000, 20000, 'pending', '261205_STALE_ZP_2', now() - interval '10 minutes'),
           ($1::uuid, 'zalopay', 20000, 20000, 'pending', '261205_ACTIVE_ZP_3', now() + interval '20 minutes')
         RETURNING id`,
        [USER_DEPOSIT_ID]
      );
      return res.rows[2]!.id;
    });

    await expect(
      runner.asRole("authenticated", USER_DEPOSIT_ID, async () => {
        await db.query(
          `SELECT public.confirm_manual_deposit_transferred($1::uuid)`,
          [staleZpId]
        );
      })
    ).rejects.toThrow(/INVALID_DEPOSIT_PROVIDER/);

    const firstManualQr = await runner.asRole(
      "authenticated",
      USER_DEPOSIT_ID,
      async () => {
        const res = await db.query<{ data: Deposit }>(
          `SELECT public.create_manual_deposit_request(30000, '', NULL, NULL) AS data`
        );
        return res.rows[0]!.data;
      }
    );
    const replacedManualQr = await runner.asRole(
      "authenticated",
      USER_DEPOSIT_ID,
      async () => {
        const res = await db.query<{ data: Deposit }>(
          `SELECT public.create_manual_deposit_request(50000, '', NULL, $1::uuid) AS data`,
          [firstManualQr.id]
        );
        return res.rows[0]!.data;
      }
    );
    expect(replacedManualQr.amount).toBe(50_000);

    const prevQrStatus = await runner.asRole("service_role", null, async () => {
      const res = await db.query<{ status: string }>(
        `SELECT status FROM public.deposits WHERE id = $1::uuid`,
        [firstManualQr.id]
      );
      return res.rows[0]!.status;
    });
    expect(prevQrStatus).toBe("cancelled");

    // 6D. [V122-P1-10] reconcileDepositRecord on ZaloPay AMOUNT_MISMATCH -> records unmatched_bank_transfer & stays pending
    const zpMismatchDep = await runner.asRole("service_role", null, async () => {
      const res = await db.query<Record<string, unknown>>(
        `INSERT INTO public.deposits (
           user_id, provider, amount, requested_amount, status, app_trans_id, expires_at
         ) VALUES (
           $1::uuid, 'zalopay', 50000, 50000, 'pending', '261205_ZP_MISMATCH_99', now() + interval '30 minutes'
         ) RETURNING *`,
        [USER_DEPOSIT_ID]
      );
      return normalizePgRow<Deposit>(res.rows[0]!);
    });

    const adminClient = createPgliteSupabaseClient(db, runner, {
      role: "service_role",
      userId: null,
    });
    const fakeZaloProvider: NonNullable<
      NonNullable<Parameters<typeof reconcileDepositRecord>[1]>["provider"]
    > = {
      providerId: "zalopay",
      isConfigured: () => true,
      createDeposit: async () => {
        throw new Error("unused");
      },
      verifyCallback: () => ({ valid: false, reason: "unused" }),
      queryDeposit: async () => ({
        ok: true,
        returnCode: 1,
        returnMessage: "Giao dịch thành công",
        status: "paid",
        zpTransId: "ZP_GW_TX_778899",
        amount: 100_000, // Mismatched against 50,000 VND deposit!
        raw: { return_code: 1, amount: 100_000, zp_trans_id: "ZP_GW_TX_778899" },
      }),
    };

    const recResult = await reconcileDepositRecord(zpMismatchDep, {
      admin: adminClient as unknown as NonNullable<
        ReturnType<typeof supabaseAdmin.tryCreateAdminClient>
      >,
      provider: fakeZaloProvider,
    });
    expect(recResult.credited).toBe(false);
    expect(recResult.action).toBe("pending");
    expect(recResult.deposit.status).toBe("pending");

    const zpUnmatched = await runner.asRole("service_role", null, async () => {
      const res = await db.query<{ reason: string; amount: string }>(
        `SELECT reason, amount::text
         FROM public.unmatched_bank_transfers
         WHERE bank_ref = 'ZP_GW_TX_778899'`
      );
      return res.rows[0] ?? null;
    });
    expect(zpUnmatched).toEqual({
      reason: "zalopay_amount_mismatch",
      amount: "100000",
    });

    // 6E. [V122-P1-11] _try_fulfill_deposit_checkout_intent skips stale (>2h) intent while keeping 100% funds in wallet
    await runner.asRole("service_role", null, async () => {
      await db.query(
        `INSERT INTO public.deposits (
           user_id, provider, amount, requested_amount, status, app_trans_id,
           transfer_note, checkout_intent, created_at, expires_at
         ) VALUES (
           $1::uuid, 'manual_bank', 50000, 50000, 'pending', 'MANUAL_STALE_INTENT_122',
           'HLM999888777',
           jsonb_build_object('kind', 'single', 'product_id', $2::text, 'quantity', 1, 'expected_total_amount', 50000),
           now() - interval '3 hours',
           now() + interval '21 hours'
         )`,
        [USER_DEPOSIT_ID, PROD_AUTO_PACK_ID]
      );
    });

    const staleIntentOutcome = await runner.asRole("service_role", null, async () => {
      const res = await db.query<{
        data: {
          already_paid: boolean;
          checkout_intent_outcome: {
            attempted: boolean;
            fulfilled: boolean;
            reason: string;
          };
        };
      }>(
        `SELECT public.credit_wallet_from_bank_webhook(
           p_app_trans_id => 'MANUAL_STALE_INTENT_122'::text,
           p_bank_ref => 'STALE_INTENT_REF_122'::text,
           p_amount => 50000::bigint,
           p_raw_webhook => '{}'::jsonb
         ) AS data`
      );
      return res.rows[0]!.data;
    });
    expect(staleIntentOutcome.already_paid).toBe(false);
    expect(staleIntentOutcome.checkout_intent_outcome).toMatchObject({
      attempted: false,
      fulfilled: false,
      reason: "INTENT_EXPIRED_CREDITED_TO_WALLET",
    });
  });

  it("7. [V122-P1-12 & Contracts] verifies deleteDraftTicketImageAction ?x=1 guard, CSV whitespace formula escape, VietQR EMVCo CRC16, and Server Action wrappers", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_TEST_ORIGIN);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-test-key-v122");

    // 7A. [V122-P1-12] deleteDraftTicketImageAction blocks ?x=1#frag bypass on submitted ticket attachment
    const evidencePath = `tickets/${USER_TICKET_ID}/170000-submitted-evidence.png`;
    const canonicalEvidenceUrl = buildPrivateVaultReferenceUrl(
      evidencePath,
      SUPABASE_TEST_ORIGIN
    )!;
    const draftPath = `tickets/${USER_TICKET_ID}/170000-unsubmitted-draft.png`;
    const canonicalDraftUrl = buildPrivateVaultReferenceUrl(
      draftPath,
      SUPABASE_TEST_ORIGIN
    )!;

    await runner.asRole("authenticated", USER_TICKET_ID, async () => {
      await db.query(
        `SELECT public.create_support_ticket(
           'order_support',
           'Bằng chứng ticket đã gửi không được phép xóa qua draft action',
           'Đính kèm ảnh bằng chứng cần giữ nguyên trên kho bảo mật.',
           NULL,
           $1::text
         )`,
        [canonicalEvidenceUrl]
      );
    });

    const removedPaths: string[] = [];
    const ticketAdminClient = createPgliteSupabaseClient(db, runner, {
      role: "service_role",
      userId: null,
      onStorageRemove: (_bucket, paths) => removedPaths.push(...paths),
    });
    vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
      ticketAdminClient as unknown as ReturnType<
        typeof supabaseAdmin.tryCreateAdminClient
      >
    );
    const ticketProfile = await loadProfile(USER_TICKET_ID);
    vi.spyOn(authGuards, "requireUser").mockResolvedValue({
      userId: USER_TICKET_ID,
      email: "ticket122@users.hloimods.local",
      username: "ticket_v122",
      profile: ticketProfile,
    });

    const blockedRes = await deleteDraftTicketImageAction(
      `${canonicalEvidenceUrl}?x=1#bypass`
    );
    expect(blockedRes).toEqual({ ok: false });
    expect(removedPaths).toEqual([]);

    const allowedDraftRes = await deleteDraftTicketImageAction(
      `${canonicalDraftUrl}?draft=1`
    );
    expect(allowedDraftRes).toEqual({ ok: true });
    expect(removedPaths).toEqual([draftPath]);

    // 7B. [V122-P2-18] escapeCsvCell neutralizes leading whitespace before formula triggers
    expect(escapeCsvCell(" =1+1")).toBe('"\' =1+1"');
    expect(escapeCsvCell("\t+SUM(A1:A2)")).toBe('"\'\t+SUM(A1:A2)"');
    expect(escapeCsvCell('  @cmd|" /C calc"!A0')).toBe(
      '"\'  @cmd|"" /C calc""!A0"'
    );
    expect(escapeCsvCell("HLOI-20261205-SAFE")).toBe('"HLOI-20261205-SAFE"');

    // 7C. [V122-P1-09] buildNapasVietQrEmvPayload generates valid NAPAS EMVCo TLV + CRC16 (0x1021)
    const emvPayload = buildNapasVietQrEmvPayload({
      bankCode: "MB",
      bankName: "MB Bank",
      accountNumber: "0123456789",
      amount: 150_000,
      transferNote: "HLM123456789",
    });
    expect(emvPayload).not.toBeNull();
    expect(emvPayload!.startsWith("000201010212")).toBe(true);
    expect(emvPayload!).toContain("A000000727");
    expect(emvPayload!).toContain("970422");
    expect(emvPayload!).toContain("5406150000");
    expect(emvPayload!).toContain("HLM123456789");
    const expectedCrc = computeEmvCrc16Hex(emvPayload!.slice(0, -4));
    expect(emvPayload!.slice(-4)).toBe(expectedCrc);

    // 7D. Direct Server Action Wrapper Contracts:
    // (i) adminAdjustBalanceAction rejects staff & revalidates member /deposit + /transactions on Owner success
    const staffProfile = await loadProfile(STAFF_ALL_PERMS_ID);
    const ownerProfile = await loadProfile(OWNER_ID);

    vi.spyOn(authGuards, "requirePermission").mockResolvedValueOnce({
      userId: STAFF_ALL_PERMS_ID,
      email: "staff122@users.hloimods.local",
      username: "staff_v122",
      profile: staffProfile,
    });
    const staffBlockedAdjust = await adminAdjustBalanceAction({
      targetUserId: USER_REVIEWER_ID,
      amount: 20_000,
      reason: "Staff cố cộng ví trái phép",
      isBonus: true,
    });
    expect(staffBlockedAdjust.ok).toBe(false);

    const ownerAuthedClient = createPgliteSupabaseClient(db, runner, {
      role: "authenticated",
      userId: OWNER_ID,
    });
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      ownerAuthedClient as unknown as Awaited<
        ReturnType<typeof supabaseServer.tryCreateClient>
      >
    );
    vi.spyOn(authGuards, "requirePermission").mockResolvedValueOnce({
      userId: OWNER_ID,
      email: "owner122@users.hloimods.local",
      username: "owner_v122",
      profile: ownerProfile,
    });
    revalidatePathMock.mockClear();

    const ownerAdjustRes = await adminAdjustBalanceAction({
      targetUserId: USER_REVIEWER_ID,
      amount: 25_000,
      reason: "Thưởng kiểm thử wrapper v12.2",
      isBonus: true,
    });
    expect(ownerAdjustRes.ok).toBe(true);
    expect(revalidatePathMock).toHaveBeenCalledWith("/deposit");
    expect(revalidatePathMock).toHaveBeenCalledWith("/transactions");
    expect(revalidatePathMock).toHaveBeenCalledWith("/account");

    // (ii) changePasswordAction cleans up verifierClient session in `finally` on both failure and success
    const reviewerProfile = await loadProfile(USER_REVIEWER_ID);
    vi.spyOn(authGuards, "requireUser").mockResolvedValue({
      userId: USER_REVIEWER_ID,
      email: "reviewer122@users.hloimods.local",
      username: "reviewer_v122",
      profile: reviewerProfile,
    });

    verifierSignInMock.mockResolvedValueOnce({
      data: { user: null },
      error: { message: "Invalid login credentials" },
    });
    const wrongPwRes = await changePasswordAction({
      currentPassword: "WrongPassword!1",
      newPassword: "NewStrongPassword!2026",
      confirmPassword: "NewStrongPassword!2026",
    });
    expect(wrongPwRes.ok).toBe(false);
    expect(verifierSignOutMock).toHaveBeenCalledWith({ scope: "local" });

    verifierSignOutMock.mockClear();
    verifierSignInMock.mockResolvedValueOnce({
      data: { user: { id: USER_REVIEWER_ID } },
      error: null,
    });
    const sessionSignOutSpy = vi.fn().mockResolvedValue({ error: null });
    const reviewerAuthedClient = createPgliteSupabaseClient(db, runner, {
      role: "authenticated",
      userId: USER_REVIEWER_ID,
      authOverrides: {
        updateUser: async () => ({ error: null }),
        signOut: sessionSignOutSpy,
      },
    });
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      reviewerAuthedClient as unknown as Awaited<
        ReturnType<typeof supabaseServer.tryCreateClient>
      >
    );

    const okPwRes = await changePasswordAction({
      currentPassword: "CurrentPassword!1",
      newPassword: "NewStrongPassword!2026",
      confirmPassword: "NewStrongPassword!2026",
    });
    expect(okPwRes.ok).toBe(true);
    expect(verifierSignOutMock).toHaveBeenCalledWith({ scope: "local" });
    expect(sessionSignOutSpy).toHaveBeenCalledWith({ scope: "others" });

    // (iii) submitReviewAction enforces completed order ownership, inserts pending review, and rejects duplicates
    const completedOrderId = await runner.asRole("service_role", null, async () => {
      const res = await db.query<{ id: string }>(
        `INSERT INTO public.orders (
           order_code, user_id, product_id, product_snapshot, quantity,
           unit_price, total_amount, cash_paid, bonus_paid,
           status, fulfillment_mode, idempotency_key
         ) VALUES (
           'HLOI-20261205-REV122', $1::uuid, $2::uuid,
           '{"name":"Instant Fixed Pack v12.2","slug":"instant-fixed-pack-v122"}'::jsonb,
           1, 50000, 50000, 50000, 0, 'completed', 'auto', 'idem-v122-rev-001'
         ) RETURNING id`,
        [USER_REVIEWER_ID, PROD_AUTO_PACK_ID]
      );
      return res.rows[0]!.id;
    });

    const reviewOk = await submitReviewAction({
      productId: PROD_AUTO_PACK_ID,
      productSlug: "instant-fixed-pack-v122",
      orderId: completedOrderId,
      orderCode: "HLOI-20261205-REV122",
      rating: 5,
      comment: "Giao key tự động cực nhanh và chuẩn xác!",
    });
    expect(reviewOk.ok).toBe(true);

    const reviewDup = await submitReviewAction({
      productId: PROD_AUTO_PACK_ID,
      productSlug: "instant-fixed-pack-v122",
      orderId: completedOrderId,
      rating: 5,
      comment: "Đánh giá trùng lần 2 phải bị chặn 23505.",
    });
    expect(reviewDup).toEqual({
      ok: false,
      error: "Bạn đã gửi đánh giá cho sản phẩm này trước đó.",
    });

    // Global ledger invariant check: 0 discrepancies in wallet_integrity across the entire test suite!
    const integrityDiscrepancies = await runner.asRole(
      "service_role",
      null,
      async () => {
        const res = await db.query<{ cnt: number }>(
          `SELECT COUNT(*)::integer AS cnt
           FROM public.wallet_integrity
           WHERE discrepancy <> 0`
        );
        return res.rows[0]!.cnt;
      }
    );
    expect(integrityDiscrepancies).toBe(0);
  });

  it("8. [Wave 4 Final Remediation] verifies 1-click RECON_... for paid_deposit_reused_transfer_note, staff_keys private-field masking, private-vault null-byte/userinfo & ticket canonicalization, /api/catalog/batch 413/503, and proxy bypasses", async () => {
    const STAFF_KEYS_ONLY_ID = "00000000-0000-4000-8122-000000000009";
    const STAFF_DEPOSITS_ONLY_ID = "00000000-0000-4000-8122-000000000010";

    await runner.asRole("service_role", null, async () => {
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
           ($1::uuid, 'staff_keys122@users.hloimods.local',     '{"username":"staff_keys_122"}'::jsonb),
           ($2::uuid, 'staff_deposits122@users.hloimods.local', '{"username":"staff_deposits_122"}'::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [STAFF_KEYS_ONLY_ID, STAFF_DEPOSITS_ONLY_ID]
      );
      await db.query(
        `UPDATE public.profiles
         SET role = 'staff',
             username = 'staff_keys_122',
             staff_permissions = '{"manage_keys": true}'::jsonb
         WHERE id = $1::uuid`,
        [STAFF_KEYS_ONLY_ID]
      );
      await db.query(
        `UPDATE public.profiles
         SET role = 'staff',
             username = 'staff_deposits_122',
             staff_permissions = '{"manage_deposits": true}'::jsonb
         WHERE id = $1::uuid`,
        [STAFF_DEPOSITS_ONLY_ID]
      );
    });

    // 8A. [W3-ADM-01] staff_deposits resolves paid_deposit_reused_transfer_note in 1 click (even with p_deposit_id = matched_deposit_id and p_ignore_matched_deposit = false) -> creates RECON_... deposit!
    const { paidDepId, reusedTransferId, balanceBefore } = await runner.asRole(
      "service_role",
      null,
      async () => {
        const balRes = await db.query<{ balance: string }>(
          `SELECT balance::text FROM public.profiles WHERE id = $1::uuid`,
          [USER_WEBHOOK_ID]
        );
        const pDep = await db.query<{ id: string }>(
          `INSERT INTO public.deposits (
             user_id, provider, amount, requested_amount, status, app_trans_id,
             zp_trans_id, transfer_note, paid_at, expires_at
           ) VALUES (
             $1::uuid, 'manual_bank', 40000, 40000, 'paid', 'MANUAL_PAID_W4_001',
             'SEPAY_W4_FIRST_001', 'HLM444555666', now(), now() + interval '24 hours'
           ) RETURNING id`,
          [USER_WEBHOOK_ID]
        );
        const uRec = await db.query<{ id: string }>(
          `SELECT (public.record_unmatched_bank_transfer(
             'sepay', 'SEPAY_W4_SECOND_002', 60000, 'Chuyen lai HLM444555666',
             ARRAY['HLM444555666'], 'paid_deposit_reused_transfer_note',
             $1::uuid, $2::uuid, '{}'::jsonb
           ) ->> 'id')::text AS id`,
          [pDep.rows[0]!.id, USER_WEBHOOK_ID]
        );
        return {
          paidDepId: pDep.rows[0]!.id,
          reusedTransferId: uRec.rows[0]!.id,
          balanceBefore: Number(balRes.rows[0]!.balance),
        };
      }
    );

    const reconOutcome = await runner.asRole(
      "authenticated",
      STAFF_DEPOSITS_ONLY_ID,
      async () => {
        const res = await db.query<{
          data: {
            deposit_id: string;
            status: string;
            amount: number;
          };
        }>(
          `SELECT public.admin_resolve_unmatched_transfer(
             $1::uuid, 'credit', $2::uuid, $3::uuid, 'Staff doi soat 1-cham ma HLM cu', false
           ) AS data`,
          [reusedTransferId, USER_WEBHOOK_ID, paidDepId]
        );
        return res.rows[0]!.data;
      }
    );
    expect(reconOutcome.status).toBe("resolved");
    expect(reconOutcome.deposit_id).not.toBe(paidDepId);

    const reconDepCheck = await runner.asRole("service_role", null, async () => {
      const res = await db.query<{ app_trans_id: string; status: string }>(
        `SELECT app_trans_id, status FROM public.deposits WHERE id = $1::uuid`,
        [reconOutcome.deposit_id]
      );
      return res.rows[0]!;
    });
    expect(reconDepCheck.app_trans_id).toMatch(/^RECON_\d{6}_[A-F0-9]{8}$/);
    expect(reconDepCheck.status).toBe("paid");
    expect((await loadProfile(USER_WEBHOOK_ID)).balance).toBe(
      balanceBefore + 60_000
    );

    // 8B. [W3-POLISH-01] admin_get_product_private_fields masks free_public_code & download_url for staff_keys-only
    const staffKeysFields = await runner.asRole(
      "authenticated",
      STAFF_KEYS_ONLY_ID,
      async () => {
        const res = await db.query<{
          data: {
            free_public_code: string | null;
            download_url: string | null;
            cost_price: number | null;
          };
        }>(
          `SELECT public.admin_get_product_private_fields($1::uuid) AS data`,
          [PROD_AUTO_PACK_ID]
        );
        return res.rows[0]!.data;
      }
    );
    expect(staffKeysFields).toEqual({
      free_public_code: null,
      download_url: null,
      cost_price: null,
    });

    // 8C. [W3-SEC-01A & W3-MBR-02] private-vault blocks \u0000 / CRLF / user:pass@ & createTicketAction canonicalizes ?keep=1 / /sign/ URLs
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_TEST_ORIGIN);
    const validVaultUrl = `${SUPABASE_TEST_ORIGIN}/storage/v1/object/authenticated/private-vault/tickets/${USER_TICKET_ID}/w4-evidence.png`;
    expect(extractPrivateVaultObjectPath(`${validVaultUrl}\u0000`)).toBeNull();
    expect(extractPrivateVaultObjectPath(`${validVaultUrl}\r\n`)).toBeNull();
    expect(
      extractPrivateVaultObjectPath(
        `https://attacker:secret@shopvault-v122.supabase.co/storage/v1/object/authenticated/private-vault/tickets/${USER_TICKET_ID}/w4-evidence.png`
      )
    ).toBeNull();

    const ticketProfile = await loadProfile(USER_TICKET_ID);
    vi.spyOn(authGuards, "requireUser").mockResolvedValue({
      userId: USER_TICKET_ID,
      email: "ticket122@users.hloimods.local",
      username: "ticket_v122",
      profile: ticketProfile,
    });
    const ticketUserClient = createPgliteSupabaseClient(db, runner, {
      role: "authenticated",
      userId: USER_TICKET_ID,
    });
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      ticketUserClient as unknown as Awaited<
        ReturnType<typeof supabaseServer.tryCreateClient>
      >
    );

    const signedVariantUrl = `${SUPABASE_TEST_ORIGIN}/storage/v1/object/sign/private-vault/tickets/${USER_TICKET_ID}/w4-evidence.png?token=signed-jwt&keep=1#frag`;
    const createdTicket = await createTicketAction({
      category: "order_support",
      subject: "Kiểm thử chuẩn hóa URL bằng chứng Wave 4",
      message: "Đường dẫn signed kèm ?keep=1 phải được chuẩn hóa trước khi lưu DB.",
      orderId: null,
      attachmentUrl: signedVariantUrl,
    });
    expect(createdTicket.ok).toBe(true);

    if (createdTicket.ok) {
      const savedAttachmentUrl = await runner.asRole(
        "service_role",
        null,
        async () => {
          const res = await db.query<{ attachment_url: string | null }>(
            `SELECT attachment_url
             FROM public.support_ticket_messages
             WHERE ticket_id = $1::uuid
             LIMIT 1`,
            [createdTicket.data.ticketId]
          );
          return res.rows[0]?.attachment_url ?? null;
        }
      );
      expect(savedAttachmentUrl).toBe(validVaultUrl);
    }

    const removedW4Paths: string[] = [];
    const ticketAdminClient = createPgliteSupabaseClient(db, runner, {
      role: "service_role",
      userId: null,
      onStorageRemove: (_b, p) => removedW4Paths.push(...p),
    });
    vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
      ticketAdminClient as unknown as ReturnType<
        typeof supabaseAdmin.tryCreateAdminClient
      >
    );
    const deleteAttempt = await deleteDraftTicketImageAction(validVaultUrl);
    expect(deleteAttempt).toEqual({ ok: false });
    expect(removedW4Paths).toEqual([]);

    // 8D. [W3-SF-03A & W3-SEC-02A/B] /api/catalog/batch 413 (>8KB) + 503 { degraded: true } (!env) + proxy bypasses
    expect(isBypassedProxyPath("/api/catalog/batch")).toBe(true);
    expect(isBypassedProxyPath("/api/csp-report")).toBe(true);

    const oversizedReq = new NextRequest(
      "http://localhost:3000/api/catalog/batch",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "198.51.100.201",
        },
        body: JSON.stringify({ slugs: ["a".repeat(9_000)] }),
      }
    );
    const oversizedRes = await postCatalogBatch(oversizedReq);
    expect(oversizedRes.status).toBe(413);
    expect(oversizedRes.headers.get("cache-control")).toContain("no-store");

    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(null);

    const degradedGetRes = await getCatalogBatch(
      new NextRequest("http://localhost:3000/api/catalog/batch?slugs=demo-a", {
        headers: { "x-forwarded-for": "198.51.100.202" },
      })
    );
    expect(degradedGetRes.status).toBe(503);
    expect(await degradedGetRes.json()).toEqual({
      items: [],
      degraded: true,
    });

    const degradedPostRes = await postCatalogBatch(
      new NextRequest("http://localhost:3000/api/catalog/batch", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "198.51.100.203",
        },
        body: JSON.stringify({ slugs: ["demo-a"] }),
      })
    );
    expect(degradedPostRes.status).toBe(503);
    expect(await degradedPostRes.json()).toEqual({
      items: [],
      degraded: true,
    });

    // Global ledger invariant remains 0 discrepancies
    const finalIntegrity = await runner.asRole("service_role", null, async () => {
      const res = await db.query<{ cnt: number }>(
        `SELECT COUNT(*)::integer AS cnt
         FROM public.wallet_integrity
         WHERE discrepancy <> 0`
      );
      return res.rows[0]!.cnt;
    });
    expect(finalIntegrity).toBe(0);
  });

  it("9. [v12.2.1 Polish & Bundle Optimization] verifies isPublicSupabaseConfigured(), zero client supabase/markdown leaks on auth/broadcast, lazy qrcode + <=25-char NAPAS Tag 62, CSP report-uri, and deleteProductAction media sanitizer", async () => {
    // 9A. isPublicSupabaseConfigured() pure helper without @supabase/supabase-js
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    expect(isPublicSupabaseConfigured()).toBe(false);

    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_TEST_ORIGIN);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_valid_anon_key");
    expect(isPublicSupabaseConfigured()).toBe(true);

    // 9B. LoginForm & RegisterForm never pull @/lib/supabase/client; GlobalBroadcastModal never statically imports MarkdownContent
    const loginFormSrc = fs.readFileSync(
      path.join(ROOT, "src/app/(auth)/_components/LoginForm.tsx"),
      "utf8"
    );
    const registerFormSrc = fs.readFileSync(
      path.join(ROOT, "src/app/(auth)/_components/RegisterForm.tsx"),
      "utf8"
    );
    expect(loginFormSrc).not.toMatch(/from\s+["']@\/lib\/supabase\/client["']/);
    expect(registerFormSrc).not.toMatch(/from\s+["']@\/lib\/supabase\/client["']/);
    expect(loginFormSrc).toMatch(/from\s+["']@\/lib\/supabase\/url["']/);
    expect(registerFormSrc).toMatch(/from\s+["']@\/lib\/supabase\/url["']/);

    const broadcastModalSrc = fs.readFileSync(
      path.join(ROOT, "src/components/shared/GlobalBroadcastModal.tsx"),
      "utf8"
    );
    expect(broadcastModalSrc).not.toMatch(/MarkdownContent|react-markdown/);

    // 9C. vietqr-receipt-card lazy-loads qrcode & clamps NAPAS 247 Tag 62 Sub-tag 08 to <= 25 chars with valid CRC16
    const vietQrCardSrc = fs.readFileSync(
      path.join(ROOT, "src/components/store/vietqr-receipt-card.ts"),
      "utf8"
    );
    expect(vietQrCardSrc).not.toMatch(/^\s*import\s+.*from\s+["']qrcode["']/m);
    expect(vietQrCardSrc).toMatch(/import\(\s*["']qrcode["']\s*\)/);

    const longNote = "HLM123456789EXTRA_LONG_SUFFIX_999999";
    const clampedEmv = buildNapasVietQrEmvPayload({
      bankCode: "MB",
      bankName: "MB Bank",
      accountNumber: "0123456789",
      amount: 90_000,
      transferNote: longNote,
    });
    expect(clampedEmv).not.toBeNull();
    const expected25 = longNote.slice(0, 25);
    expect(clampedEmv!).toContain(`0825${expected25}`);
    expect(clampedEmv!).not.toContain(longNote.slice(0, 26));
    expect(clampedEmv!.slice(-4)).toBe(computeEmvCrc16Hex(clampedEmv!.slice(0, -4)));

    // 9D. next.config.ts includes report-uri /api/csp-report in CSP headers
    const nextConfigMod = await import("../../../next.config");
    const headerRules = await nextConfigMod.default.headers!();
    const globalSecRule = headerRules.find((r) => r.source.includes("api/health"));
    const cspHeaderVal =
      globalSecRule?.headers.find((h) => h.key === "Content-Security-Policy")
        ?.value ?? "";
    expect(cspHeaderVal).toContain("report-uri /api/csp-report");

    // 9E. deleteProductAction uses removeReplacedPublicMediaUrls & convertAllProductsToManualAction enforces requireAdmin()
    const adminProdActionsSrc = fs.readFileSync(
      path.join(ROOT, "src/app/admin/products/actions.ts"),
      "utf8"
    );
    const deleteFnSlice = adminProdActionsSrc.slice(
      adminProdActionsSrc.indexOf("export async function deleteProductAction"),
      adminProdActionsSrc.indexOf("export async function importProductKeysAction")
    );
    expect(deleteFnSlice).toContain("removeReplacedPublicMediaUrls");
    expect(deleteFnSlice).not.toContain("decodeURIComponent");

    const convertBulkSlice = adminProdActionsSrc.slice(
      adminProdActionsSrc.indexOf(
        "export async function convertAllProductsToManualAction"
      )
    );
    expect(convertBulkSlice).toContain("await requireAdmin()");
  });
});

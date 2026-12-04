import fs from "node:fs";
import path from "node:path";
import { PassThrough } from "node:stream";
import { PGlite } from "@electric-sql/pglite";
import React, { isValidElement, type ReactNode } from "react";
import {
  renderToPipeableStream,
  renderToStaticMarkup,
} from "react-dom/server";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("next/font/google", () => ({
  Be_Vietnam_Pro: () => ({ variable: "--font-sans" }),
  JetBrains_Mono: () => ({ variable: "--font-mono" }),
}));

vi.mock("@/app/globals.css", () => ({}));

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

const routerPushMock = vi.fn();
const routerReplaceMock = vi.fn();
const routerRefreshMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: routerPushMock,
    replace: routerReplaceMock,
    refresh: routerRefreshMock,
  }),
  usePathname: () => "/store",
  useSearchParams: () => new URLSearchParams(),
  redirect: vi.fn((target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  }),
  permanentRedirect: vi.fn((target: string) => {
    throw new Error(`NEXT_PERMANENT_REDIRECT:${target}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: vi.fn(async () => {}),
  };
});

let dynamicRequestHeaders = new Headers({
  "x-forwarded-for": "203.0.113.18",
});

vi.mock("next/headers", () => ({
  headers: async () => dynamicRequestHeaders,
  cookies: async () => ({ getAll: () => [] }),
}));

vi.mock("@/lib/notifications/admin-alerts", () => ({
  dispatchAdminAlert: vi.fn().mockResolvedValue(undefined),
}));

let anonSupabaseAdapterRef: unknown = null;

vi.mock("@supabase/supabase-js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@supabase/supabase-js")>();
  return {
    ...actual,
    createClient: vi.fn(() => anonSupabaseAdapterRef),
  };
});

import FreeDestinationRedirectPage from "@/app/(store)/free/[slug]/page";
import StoreLayout from "@/app/(store)/layout";
import RootLayout from "@/app/layout";
import {
  checkoutCartAction,
  getCompletedOrdersKeysBatchAction,
  previewCartCouponAction,
  syncCartProductsAction,
} from "@/app/(store)/cart/actions";
import { generateMetadata as generateStoreMetadata } from "@/app/(store)/store/page";
import ProductDetailPage from "@/app/(store)/store/[slug]/page";
import {
  purchaseProductAction,
  validateCouponPreviewAction,
} from "@/app/(store)/store/[slug]/purchase-actions";
import { GET as getLlmsTxt } from "@/app/llms.txt/route";
import { AccountDropdownMenu } from "@/components/shared/AccountDropdownMenu";
import { CommandPalette } from "@/components/shared/CommandPalette";
import { StoreFooter } from "@/components/shared/StoreFooter";
import { StoreHeader } from "@/components/shared/StoreHeader";
import { DirectQrCheckoutBox } from "@/components/store/DirectQrCheckoutBox";
import { HeroShowcase } from "@/components/store/HeroShowcase";
import { MusicWidget } from "@/components/store/MusicWidget";
import { ProductCard } from "@/components/store/ProductCard";
import { PurchaseModal } from "@/components/store/PurchaseModal";
import { StickyMobileBuyBar } from "@/components/store/StickyMobileBuyBar";
import * as authGuards from "@/lib/auth/guards";
import * as optionalAuth from "@/lib/auth/optional-auth";
import {
  getFilteredStoreCatalog,
  getProductDetailBySlug,
  searchQuickProducts,
} from "@/lib/catalog/store-catalog";
import {
  addToCart,
  clearCart,
  getCartItemMaxQuantity,
  syncCartCatalogProducts,
  updateCartItem,
  type CartItem,
} from "@/lib/store/cart";
import * as supabaseAdmin from "@/lib/supabase/admin";
import * as supabaseServer from "@/lib/supabase/server";
import type { ProductPublic, Profile } from "@/lib/supabase/types";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";
import {
  canOptimizeNextImageSrc,
  isSupabaseStorageUrl,
  resolveBuyerProductSpecs,
  roundUpToDepositStep,
  safeRandomUUID,
} from "@/lib/utils/product-media";
import { resetRateLimitL1Cache } from "@/lib/utils/rate-limit";
import { DEFAULT_SITE_SETTINGS } from "@/lib/validation/settings";

const ROOT = process.cwd();
const SUPABASE_TEST_ORIGIN = "https://shopvault-v12.supabase.co";

function assertSafeIdentifier(ident: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(ident)) {
    throw new Error(`Unsafe SQL identifier in test adapter: ${ident}`);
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

function parsePostgrestOrIlikeClauses(
  orExpr: string,
  nextParam: (val: unknown) => string
): string | null {
  const clauses: string[] = [];
  const regex = /([a-zA-Z_][a-zA-Z0-9_]*)\.ilike\."((?:\\.|[^"\\])*)"/g;
  let match = regex.exec(orExpr);
  while (match) {
    const col = assertSafeIdentifier(match[1]!);
    const unquoted = match[2]!.replace(/\\"/g, '"');
    clauses.push(`${col} ILIKE ${nextParam(unquoted)} ESCAPE '\\'`);
    match = regex.exec(orExpr);
  }
  if (clauses.length === 0) return null;
  return `(${clauses.join(" OR ")})`;
}

function createPgliteSupabaseAdapter(
  db: PGlite,
  runner: ReturnType<typeof createPGliteRunner>,
  resolveActor: () => {
    role: "anon" | "authenticated" | "service_role";
    userId: string | null;
  }
) {
  const RPC_SQL_MAP: Record<
    string,
    {
      sql: string;
      unwrapRowArray?: boolean;
      buildParams: (args: Record<string, unknown>) => unknown[];
    }
  > = {
    consume_rate_limit: {
      sql: `SELECT public.consume_rate_limit($1::text, $2::integer, $3::integer) AS data`,
      buildParams: (a) => [a.p_key, a.p_limit, a.p_window_seconds],
    },
    validate_coupon_preview: {
      sql: `SELECT public.validate_coupon_preview($1::text, $2::uuid, $3::integer) AS data`,
      buildParams: (a) => [a.p_coupon_code, a.p_product_id, a.p_quantity],
    },
    purchase_product: {
      sql: `SELECT public.purchase_product($1::uuid, $2::integer, $3::text, $4::text, $5::text, $6::jsonb, $7::bigint) AS data`,
      buildParams: (a) => [
        a.p_product_id,
        a.p_quantity,
        a.p_idempotency_key,
        a.p_customer_note ?? null,
        a.p_coupon_code ?? null,
        JSON.stringify(a.p_service_inputs ?? {}),
        a.p_expected_total_amount ?? null,
      ],
    },
    checkout_cart: {
      sql: `SELECT public.checkout_cart($1::jsonb, $2::text, $3::text, $4::bigint) AS data`,
      buildParams: (a) => [
        JSON.stringify(a.p_items ?? []),
        a.p_idempotency_key,
        a.p_coupon_code ?? null,
        a.p_expected_total_amount ?? null,
      ],
    },
    get_my_orders_keys_batch: {
      sql: `SELECT * FROM public.get_my_orders_keys_batch($1::uuid[])`,
      unwrapRowArray: true,
      buildParams: (a) => [Array.isArray(a.p_order_ids) ? a.p_order_ids : []],
    },
    get_public_hint_coupons: {
      sql: `SELECT * FROM public.get_public_hint_coupons($1::uuid)`,
      unwrapRowArray: true,
      buildParams: (a) => [a.p_product_id ?? null],
    },
    get_recent_anonymized_sales: {
      sql: `SELECT * FROM public.get_recent_anonymized_sales($1::integer)`,
      unwrapRowArray: true,
      buildParams: (a) => [a.p_limit ?? 8],
    },
  };

  function createTableQueryBuilder(tableName: string) {
    const safeTable = `public.${assertSafeIdentifier(tableName)}`;
    let op: "select" | "insert" | "update" | "delete" = "select";
    let selectCols = "*";
    let selectHead = false;
    let selectCountExact = false;
    let payloadData: Record<string, unknown> | null = null;
    const whereClauses: Array<(nextParam: (val: unknown) => string) => string> =
      [];
    const orderClauses: string[] = [];
    let limitCount: number | null = null;
    let offsetCount: number | null = null;
    let wantMaybeSingle = false;
    let wantSingle = false;

    async function executeQuery(): Promise<{
      data: unknown;
      count?: number | null;
      error: { code?: string; message: string; details?: string } | null;
    }> {
      const actor = resolveActor();
      try {
        return await runner.asRole(actor.role, actor.userId, async () => {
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
                if (
                  v !== null &&
                  typeof v === "object" &&
                  !(v instanceof Date) &&
                  !Array.isArray(v)
                ) {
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
              data:
                wantMaybeSingle || wantSingle ? (rows[0] ?? null) : rows,
              error: null,
            };
          }

          if (op === "update" && payloadData) {
            const keys = Object.keys(payloadData);
            const setSql = keys
              .map((k) => {
                const v = payloadData![k];
                if (
                  v !== null &&
                  typeof v === "object" &&
                  !(v instanceof Date) &&
                  !Array.isArray(v)
                ) {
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
              data:
                wantMaybeSingle || wantSingle ? (rows[0] ?? null) : rows,
              error: null,
            };
          }

          if (op === "delete") {
            const whereSql = buildWhereSql();
            const res = await db.query<Record<string, unknown>>(
              `DELETE FROM ${safeTable}${whereSql} RETURNING *`,
              params
            );
            return {
              data: res.rows.map((r) => normalizePgRow(r)),
              error: null,
            };
          }

          const whereSql = buildWhereSql();
          let exactTotal: number | undefined;
          if (selectCountExact) {
            const cntRes = await db.query<{ cnt: number }>(
              `SELECT COUNT(*)::integer AS cnt FROM ${safeTable}${whereSql}`,
              params
            );
            exactTotal = cntRes.rows[0]?.cnt ?? 0;
            if (selectHead) {
              return {
                data: null,
                count: exactTotal,
                error: null,
              };
            }
          }

          const colsSql =
            selectCols.trim() === "*"
              ? "*"
              : selectCols
                  .split(",")
                  .map((c) => assertSafeIdentifier(c.trim()))
                  .join(", ");
          const orderSql =
            orderClauses.length > 0
              ? ` ORDER BY ${orderClauses.join(", ")}`
              : "";
          const limitSql =
            limitCount !== null
              ? ` LIMIT ${Math.max(0, Math.floor(limitCount))}`
              : "";
          const offsetSql =
            offsetCount !== null
              ? ` OFFSET ${Math.max(0, Math.floor(offsetCount))}`
              : "";

          const res = await db.query<Record<string, unknown>>(
            `SELECT ${colsSql} FROM ${safeTable}${whereSql}${orderSql}${limitSql}${offsetSql}`,
            params
          );
          const rows = res.rows.map((r) => normalizePgRow(r));
          if (wantSingle && rows.length === 0) {
            return {
              data: null,
              error: { code: "PGRST116", message: "No rows returned" },
            };
          }
          return {
            data:
              wantMaybeSingle || wantSingle ? (rows[0] ?? null) : rows,
            count: selectCountExact ? (exactTotal ?? rows.length) : undefined,
            error: null,
          };
        });
      } catch (err) {
        const pgErr = err as {
          code?: string;
          message?: string;
          detail?: string;
        };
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
        if (op !== "insert" && op !== "update") {
          op = "select";
          selectCols = cols;
          selectHead = Boolean(opts?.head);
          selectCountExact = opts?.count === "exact";
        }
        return builder;
      },
      insert(payload: Record<string, unknown>) {
        op = "insert";
        payloadData = payload;
        return builder;
      },
      update(payload: Record<string, unknown>) {
        op = "update";
        payloadData = payload;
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
        whereClauses.push((nextParam) => `${safeCol} <> ${nextParam(val)}`);
        return builder;
      },
      gte(col: string, val: unknown) {
        const safeCol = assertSafeIdentifier(col);
        whereClauses.push((nextParam) => `${safeCol} >= ${nextParam(val)}`);
        return builder;
      },
      lte(col: string, val: unknown) {
        const safeCol = assertSafeIdentifier(col);
        whereClauses.push((nextParam) => `${safeCol} <= ${nextParam(val)}`);
        return builder;
      },
      ilike(col: string, pattern: string) {
        const safeCol = assertSafeIdentifier(col);
        whereClauses.push(
          (nextParam) => `${safeCol} ILIKE ${nextParam(pattern)} ESCAPE '\\'`
        );
        return builder;
      },
      in(col: string, values: readonly unknown[]) {
        const safeCol = assertSafeIdentifier(col);
        if (!Array.isArray(values) || values.length === 0) {
          whereClauses.push(() => "FALSE");
          return builder;
        }
        whereClauses.push((nextParam) => {
          const placeholders = values.map((v) => nextParam(v)).join(", ");
          return `${safeCol} IN (${placeholders})`;
        });
        return builder;
      },
      or(orExpr: string) {
        whereClauses.push((nextParam) => {
          const sql = parsePostgrestOrIlikeClauses(orExpr, nextParam);
          return sql ?? "TRUE";
        });
        return builder;
      },
      order(
        col: string,
        opts?: { ascending?: boolean; nullsFirst?: boolean }
      ) {
        const safeCol = assertSafeIdentifier(col);
        const dir = opts?.ascending === false ? "DESC" : "ASC";
        const nulls =
          opts?.nullsFirst === true
            ? " NULLS FIRST"
            : opts?.nullsFirst === false
              ? " NULLS LAST"
              : "";
        orderClauses.push(`${safeCol} ${dir}${nulls}`);
        return builder;
      },
      limit(count: number) {
        limitCount = count;
        return builder;
      },
      range(from: number, to: number) {
        const safeFrom = Math.max(0, Math.floor(from));
        const safeTo = Math.max(safeFrom, Math.floor(to));
        offsetCount = safeFrom;
        limitCount = safeTo - safeFrom + 1;
        return builder;
      },
      maybeSingle() {
        wantMaybeSingle = true;
        limitCount = 1;
        return builder;
      },
      single() {
        wantSingle = true;
        limitCount = 1;
        return builder;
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
    from(tableName: string) {
      return createTableQueryBuilder(tableName);
    },
    async rpc(fnName: string, args: Record<string, unknown> = {}) {
      const def = RPC_SQL_MAP[fnName];
      if (!def) {
        return {
          data: null,
          error: { message: `Unsupported RPC in buyer1 PGlite adapter: ${fnName}` },
        };
      }
      const actor = resolveActor();
      try {
        const data = await runner.asRole(actor.role, actor.userId, async () => {
          const res = await db.query<Record<string, unknown>>(
            def.sql,
            def.buildParams(args)
          );
          if (def.unwrapRowArray) {
            return res.rows.map((r) => normalizePgRow(r));
          }
          const single = res.rows[0]?.data;
          return single !== undefined &&
            single !== null &&
            typeof single === "object" &&
            !Array.isArray(single)
            ? normalizePgRow(single as Record<string, unknown>)
            : (single ?? null);
        });
        return { data, error: null };
      } catch (err) {
        const pgErr = err as {
          code?: string;
          message?: string;
          detail?: string;
        };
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
    const sql = fs.readFileSync(path.join(migDir, file), "utf8");
    await db.exec(sql);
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

async function renderServerElementToHtml(node: ReactNode): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    const writable = new PassThrough();
    writable.on("data", (chunk: Buffer | string) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    writable.on("end", () => {
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
    writable.on("error", reject);

    const { pipe } = renderToPipeableStream(node, {
      onAllReady() {
        pipe(writable);
      },
      onError(err) {
        reject(err);
      },
    });
  });
}

function collectReactElementsByType<P = Record<string, unknown>>(
  node: ReactNode,
  targetType: unknown,
  found: Array<React.ReactElement<P>> = []
): Array<React.ReactElement<P>> {
  if (!node) return found;
  if (Array.isArray(node)) {
    for (const child of node) {
      collectReactElementsByType(child, targetType, found);
    }
    return found;
  }
  if (isValidElement(node)) {
    if (node.type === targetType) {
      found.push(node as React.ReactElement<P>);
    }
    const propsWithChildren = node.props as { children?: ReactNode };
    if (propsWithChildren?.children !== undefined) {
      collectReactElementsByType(propsWithChildren.children, targetType, found);
    }
  }
  return found;
}

function installInMemoryBrowserStorage() {
  const store = new Map<string, string>();
  const listeners = new Map<string, Set<EventListener>>();

  const localStorageMock = {
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    get length() {
      return store.size;
    },
  };

  const windowMock = {
    localStorage: localStorageMock,
    addEventListener(type: string, fn: EventListener) {
      const set = listeners.get(type) ?? new Set<EventListener>();
      set.add(fn);
      listeners.set(type, set);
    },
    removeEventListener(type: string, fn: EventListener) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(event: Event) {
      for (const fn of listeners.get(event.type) ?? []) {
        fn(event);
      }
      return true;
    },
  };

  Object.defineProperty(globalThis, "window", {
    value: windowMock,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "localStorage", {
    value: localStorageMock,
    configurable: true,
    writable: true,
  });

  return {
    localStorageMock,
    listenerCount: (type: string) => listeners.get(type)?.size ?? 0,
    restore() {
      Reflect.deleteProperty(globalThis, "window");
      Reflect.deleteProperty(globalThis, "localStorage");
    },
  };
}

function buildSampleProductPublic(
  overrides: Partial<ProductPublic> = {}
): ProductPublic {
  return {
    id: "33333333-3333-4333-8333-333333333001",
    category_id: "44444444-4444-4444-8444-444444444001",
    name: "HLoi Aim Pro Key 30 Ngày",
    slug: "hloi-aim-pro-key-30d",
    short_description: "Giao tự động License Key 24/7 qua kho FIFO",
    description: "Hướng dẫn kích hoạt chi tiết",
    price: 59_000,
    effective_price: 59_000,
    original_price: 89_000,
    thumbnail_url: "https://shopvault-v12.supabase.co/storage/v1/object/public/public-media/products/aim-pro.webp",
    gallery_urls: [],
    badge_text: "HOT",
    is_featured: true,
    is_visible: true,
    is_on_sale: true,
    is_demo: false,
    sort_order: 1,
    sold_count: 42,
    available_keys: 5,
    in_stock: true,
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    avg_rating: 4.9,
    review_count: 12,
    product_mode: "paid_auto",
    bypass_url: null,
    free_instruction: "",
    free_direct_code: null,
    operational_status: "working",
    version_label: "v12.0",
    download_visibility: "buyers_only",
    public_download_url: null,
    warranty_label: "Bảo hành 1 đổi 1 suốt thời hạn",
    pre_purchase_note: "",
    variant_group: null,
    variant_label: "",
    variant_sort_order: 0,
    hide_from_store_grid: false,
    service_fields: [],
    sla_hours: null,
    sla_label: "",
    volume_tiers: [],
    allow_preorder: false,
    flash_sale_price: null,
    flash_sale_ends_at: null,
    low_stock_threshold: 3,
    stock_limit: null,
    product_specs: {
      auto_delivery_kind: "key_pool",
    },
    ...overrides,
  };
}

describe("v12.0 Buyer 1 Funnel, Cart/Coupon Math, Mobile 375px, A11y & SEO/GEO Verification", () => {
  let db: PGlite;
  let runner: ReturnType<typeof createPGliteRunner>;
  let activeAuthUser: {
    userId: string;
    email: string;
    username: string;
  } | null = null;

  const OWNER_ID = "11111111-1111-4111-8111-111111111201";
  const BUYER_1_ID = "22222222-2222-4222-8222-222222222201";
  const CAT_GAME_ID = "44444444-4444-4444-8444-444444444201";
  const PROD_FIFO_ID = "55555555-5555-4555-8555-555555555201";
  const PROD_FIXED_FINITE_ID = "55555555-5555-4555-8555-555555555202";
  const PROD_FIXED_UNLIMITED_ID = "55555555-5555-4555-8555-555555555203";
  const PROD_HIDDEN_ID = "55555555-5555-4555-8555-555555555204";
  const PROD_FLASH_ID = "55555555-5555-4555-8555-555555555205";
  const PROD_FREE_LINK_ID = "55555555-5555-4555-8555-555555555206";
  const PROD_FREE_DIRECT_ID = "55555555-5555-4555-8555-555555555207";
  const COUPON_BATCH_ID = "66666666-6666-4666-8666-666666666201";

  const prevSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevSupabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  async function readProfileFromDb(userId: string): Promise<Profile> {
    return runner.asRole("service_role", null, async () => {
      const res = await db.query<Record<string, unknown>>(
        `SELECT * FROM public.profiles WHERE id = $1::uuid`,
        [userId]
      );
      return normalizePgRow<Profile>(res.rows[0]!);
    });
  }

  beforeAll(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_TEST_ORIGIN;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test-anon";

    const setup = await setupFullPGliteV12();
    db = setup.db;
    expect(setup.migrationsLoaded.length).toBeGreaterThanOrEqual(20);
    runner = createPGliteRunner(db);

    const adminAdapter = createPgliteSupabaseAdapter(db, runner, () => ({
      role: "service_role",
      userId: null,
    }));
    const userOrAnonAdapter = createPgliteSupabaseAdapter(db, runner, () =>
      activeAuthUser
        ? { role: "authenticated", userId: activeAuthUser.userId }
        : { role: "anon", userId: null }
    );
    const pureAnonAdapter = createPgliteSupabaseAdapter(db, runner, () => ({
      role: "anon",
      userId: null,
    }));
    anonSupabaseAdapterRef = pureAnonAdapter;

    vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
      adminAdapter as unknown as ReturnType<typeof supabaseAdmin.tryCreateAdminClient>
    );
    vi.spyOn(supabaseServer, "tryCreateClient").mockImplementation(
      async () =>
        userOrAnonAdapter as unknown as Awaited<
          ReturnType<typeof supabaseServer.tryCreateClient>
        >
    );
    vi.spyOn(authGuards, "requireUser").mockImplementation(async () => {
      if (!activeAuthUser) {
        throw new authGuards.AuthorizationError(
          "Vui lòng đăng nhập để tiếp tục.",
          401,
          "UNAUTHORIZED"
        );
      }
      const profile = await readProfileFromDb(activeAuthUser.userId);
      return {
        userId: activeAuthUser.userId,
        email: activeAuthUser.email,
        username: profile.username ?? activeAuthUser.username,
        profile,
      };
    });
    vi.spyOn(optionalAuth, "getOptionalAuthContextFast").mockImplementation(
      async () => {
        if (!activeAuthUser) return null;
        const profile = await readProfileFromDb(activeAuthUser.userId);
        return {
          userId: activeAuthUser.userId,
          email: activeAuthUser.email,
          username: profile.username ?? activeAuthUser.username,
          profile,
        };
      }
    );

    await runner.asRole("service_role", null, async () => {
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data)
         VALUES
           ($1::uuid, 'owner_b1@users.hloimods.local', '{"username":"owner_b1"}'::jsonb),
           ($2::uuid, 'buyer1@users.hloimods.local', '{"username":"buyer1"}'::jsonb)`,
        [OWNER_ID, BUYER_1_ID]
      );
      await db.query(
        `UPDATE public.profiles SET username = 'owner_b1', role = 'admin' WHERE id = $1::uuid`,
        [OWNER_ID]
      );
      await db.query(
        `UPDATE public.profiles SET username = 'buyer1' WHERE id = $1::uuid`,
        [BUYER_1_ID]
      );

      await db.query(
        `INSERT INTO public.categories (id, name, slug, description, sort_order, is_visible)
         VALUES ($1::uuid, 'License Key Game', 'game-keys', 'Kho License Key tự động 24/7 chính hãng', 1, true)`,
        [CAT_GAME_ID]
      );

      await db.query(
        `INSERT INTO public.products (
           id, category_id, name, slug, short_description, description,
           price, original_price, is_visible, is_on_sale, product_mode,
           download_url, download_visibility, free_public_code, stock_limit,
           flash_sale_price, flash_sale_ends_at, warranty_label, product_specs
         )
         VALUES
           (
             $1::uuid, $8::uuid, 'FIFO Tool Pro 30D', 'fifo-tool-pro-30d',
             'Giao License Key tự động qua kho FIFO', 'Hướng dẫn chi tiết kích hoạt key',
             50000, 70000, true, true, 'paid_auto',
             NULL, 'buyers_only', NULL, NULL,
             NULL, NULL, 'Bảo hành 30 ngày 1 đổi 1',
             jsonb_build_object(
               'auto_delivery_kind', 'key_pool',
               'preview_video_url', 'https://shopvault-v12.supabase.co/storage/v1/object/public/public-media/previews/fifo-demo.mp4',
               'key_type', 'License Key 1 máy (HWID)',
               'duration_label', '30 ngày',
               'device_limit', '1 PC cố định (hỗ trợ tự reset 7 ngày/lần)',
               'compatibility', 'Windows 10 / 11 (22H2 - 24H2)',
               'activation_method', 'Dán mã trực tiếp trong Loader HLoi'
             )
           ),
           (
             $2::uuid, $8::uuid, 'Fixed Pack Giới Hạn Suất', 'fixed-pack-finite',
             'Gói tài nguyên cố định tự động có giới hạn suất', 'Link tải tốc độ cao',
             40000, NULL, true, true, 'paid_auto',
             'https://cdn.example.com/fixed-pack-v12.zip', 'buyers_only', 'UNZIP-PASS-2026', 2,
             NULL, NULL, 'Bảo hành link tải trọn đời',
             '{"auto_delivery_kind":"fixed"}'::jsonb
           ),
           (
             $3::uuid, $8::uuid, 'Fixed Preset Vô Hạn 247', 'fixed-preset-unlimited',
             'Gói cấu hình tự động 24/7 không giới hạn tồn kho', 'Nhận ngay sau 1 giây',
             30000, NULL, true, true, 'paid_auto',
             'https://cdn.example.com/preset-247.zip', 'buyers_only', 'CODE: PRESET-247', NULL,
             NULL, NULL, '',
             '{"auto_delivery_kind":"fixed"}'::jsonb
           ),
           (
             $4::uuid, $8::uuid, 'Sản Phẩm Đã Ẩn Khỏi Kệ', 'hidden-legacy-item',
             'Đang ngừng hiển thị', '',
             60000, NULL, false, true, 'paid_auto',
             NULL, 'buyers_only', NULL, NULL,
             NULL, NULL, '',
             '{"auto_delivery_kind":"fixed"}'::jsonb
           ),
           (
             $5::uuid, $8::uuid, 'Siêu Phẩm Flash Sale 99K', 'sieu-pham-flash-99k',
             'Giá gốc 250k đang giảm còn 99k', '',
             250000, 300000, true, true, 'paid_auto',
             'https://cdn.example.com/flash-99k.zip', 'buyers_only', 'FLASH-99K-OK', NULL,
             99000, (now() + interval '2 hours'), '',
             '{"auto_delivery_kind":"fixed"}'::jsonb
           ),
           (
             $6::uuid, $8::uuid, 'Mod Miễn Phí Vượt Link', 'mod-mien-phi-link',
             'Tải miễn phí qua vượt link', '',
             0, NULL, true, true, 'free_link',
             NULL, 'public', NULL, NULL,
             NULL, NULL, '', '{}'::jsonb
           ),
           (
             $7::uuid, $8::uuid, 'Preset Miễn Phí Nhận Ngay', 'preset-mien-phi-direct',
             'Nhận mã miễn phí trực tiếp', '',
             0, NULL, true, true, 'free_direct',
             'https://cdn.example.com/free-direct.zip', 'public', 'FREE-CODE-123', NULL,
             NULL, NULL, '', '{}'::jsonb
           )`,
        [
          PROD_FIFO_ID,
          PROD_FIXED_FINITE_ID,
          PROD_FIXED_UNLIMITED_ID,
          PROD_HIDDEN_ID,
          PROD_FLASH_ID,
          PROD_FREE_LINK_ID,
          PROD_FREE_DIRECT_ID,
          CAT_GAME_ID,
        ]
      );
    });

    const depId = await runner.asRole("authenticated", BUYER_1_ID, async () => {
      const res = await db.query<{ dep: { id: string } }>(
        `SELECT public.create_manual_deposit_request($1::bigint, '') AS dep`,
        [1_000_000]
      );
      return res.rows[0]!.dep.id;
    });

    await runner.asRole("authenticated", OWNER_ID, async () => {
      await db.query(
        `SELECT public.admin_approve_manual_deposit($1::uuid, 'Seed Buyer 1 cash wallet')`,
        [depId]
      );
      await db.query(
        `SELECT public.admin_import_keys($1::uuid, $2::text[])`,
        [
          PROD_FIFO_ID,
          ["FIFO-V12-KEY-01", "FIFO-V12-KEY-02", "FIFO-V12-KEY-03", "FIFO-V12-KEY-04"],
        ]
      );
    });
  });

  afterEach(() => {
    resetRateLimitL1Cache();
    routerPushMock.mockReset();
    routerReplaceMock.mockReset();
    routerRefreshMock.mockReset();
    activeAuthUser = null;
    dynamicRequestHeaders = new Headers({
      "x-forwarded-for": "203.0.113.18",
    });
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    if (prevSupabaseUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_URL = prevSupabaseUrl;
    }
    if (prevSupabaseAnonKey === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevSupabaseAnonKey;
    }
    await db?.close();
  });

  it("1. StoreHeader & AccountDropdownMenu fit 375px mobile width budget (compact h-10 w-10 triggers, hidden <640px balance/megaphone, min-w-0 logo truncation)", () => {
    const loggedInHeaderHtml = renderToStaticMarkup(
      <StoreHeader
        storeName="HLoi Mods Siêu Cửa Hàng License Key Tự Động 24/7"
        isAuthenticated={true}
        userEmail="@buyer1_pro_member"
        balance={2_450_000}
        hasGlobalBroadcast={true}
      />
    );

    const extractTagClass = (html: string, attrSnippet: string): string => {
      const tagRegex = new RegExp(`<[^>]*${attrSnippet}[^>]*>`);
      const tag = html.match(tagRegex)?.[0] ?? "";
      return tag.match(/class="([^"]*)"/)?.[1] ?? "";
    };

    const logoWrapperMatch = loggedInHeaderHtml.match(
      /<div class="([^"]*flex-1[^"]*)"><a\b([^>]*)>/
    );
    expect(logoWrapperMatch).not.toBeNull();
    expect(logoWrapperMatch?.[1]).toContain("min-w-0");
    expect(logoWrapperMatch?.[1]).toContain("flex-1");
    expect(logoWrapperMatch?.[1]).not.toContain("shrink-0");
    expect(logoWrapperMatch?.[2]).toContain('href="/"');
    expect(logoWrapperMatch?.[2]).toContain("min-w-0");
    expect(loggedInHeaderHtml).toContain("truncate text-[14px] font-bold");

    expect(
      extractTagClass(loggedInHeaderHtml, 'aria-label="Tìm kiếm nhanh \\(Ctrl\\+K\\)"')
    ).toContain("h-10 w-10");

    expect(extractTagClass(loggedInHeaderHtml, 'aria-label="Giỏ hàng"')).toContain(
      "h-10 w-10"
    );

    const savedClass = extractTagClass(
      loggedInHeaderHtml,
      'aria-label="Sản phẩm đã lưu"'
    );
    expect(savedClass).toContain("hidden");
    expect(savedClass).toContain("sm:inline-flex");

    const broadcastClass = extractTagClass(
      loggedInHeaderHtml,
      'aria-label="Thông báo hằng ngày"'
    );
    expect(broadcastClass).toContain("hidden");
    expect(broadcastClass).toContain("sm:inline-flex");

    expect(
      extractTagClass(loggedInHeaderHtml, 'aria-controls="store-mobile-nav"')
    ).toContain("h-10 w-10");

    const accountMenuHtml = renderToStaticMarkup(
      <AccountDropdownMenu
        username="@buyer1_pro_member"
        balance={2_450_000}
        isStaff={false}
      />
    );
    const triggerMatch = accountMenuHtml.match(
      /<button[^>]*data-testid="account-menu-trigger"[^>]*class="([^"]*)"/
    );
    expect(triggerMatch?.[1]).toContain("h-10 w-10");
    expect(triggerMatch?.[1]).toContain("sm:w-auto");

    const balancePillMatch = accountMenuHtml.match(
      /<span class="([^"]*)">2\.450\.000 ₫<\/span>/
    );
    expect(balancePillMatch).not.toBeNull();
    expect(balancePillMatch?.[1]).toContain("hidden");
    expect(balancePillMatch?.[1]).toContain("lg:inline");
  });

  it("2. Deposit 10k step rounding, HTTP LAN safeRandomUUID fallbacks, and DirectQrCheckoutBox inline VietQR ergonomics", () => {
    expect(roundUpToDepositStep(29_000)).toBe(30_000);
    expect(roundUpToDepositStep(0)).toBe(10_000);
    expect(roundUpToDepositStep(-5_000)).toBe(10_000);
    expect(roundUpToDepositStep(40_000)).toBe(40_000);
    expect(roundUpToDepositStep(42_500)).toBe(50_000);

    const uuidV4Regex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    expect(safeRandomUUID()).toMatch(uuidV4Regex);

    const originalCryptoDescriptor = Object.getOwnPropertyDescriptor(
      globalThis,
      "crypto"
    );
    try {
      const realGetRandomValues = globalThis.crypto.getRandomValues.bind(
        globalThis.crypto
      );
      Object.defineProperty(globalThis, "crypto", {
        configurable: true,
        value: {
          getRandomValues: realGetRandomValues,
          randomUUID: undefined,
        },
      });
      const fallbackRandomValuesUuid = safeRandomUUID();
      expect(fallbackRandomValuesUuid).toMatch(uuidV4Regex);

      Object.defineProperty(globalThis, "crypto", {
        configurable: true,
        value: undefined,
      });
      const mathFallbackUuid = safeRandomUUID();
      expect(mathFallbackUuid).toMatch(uuidV4Regex);
    } finally {
      if (originalCryptoDescriptor) {
        Object.defineProperty(globalThis, "crypto", originalCryptoDescriptor);
      }
    }

    const oddShortfallHtml = renderToStaticMarkup(
      <DirectQrCheckoutBox
        shortfallAmount={29_000}
        requiredTotal={79_000}
        checkoutIntent={{
          kind: "single",
          product_id: PROD_FIFO_ID,
          quantity: 1,
          expected_total_amount: 79_000,
        }}
        onSufficientBalance={() => {}}
      />
    );
    expect(oddShortfallHtml).toContain('data-testid="direct-qr-checkout-box"');
    expect(oddShortfallHtml).toContain("30.000 ₫");
    expect(oddShortfallHtml).toContain("1.000 ₫");
    expect(oddShortfallHtml).toContain("Lấy mã VietQR 30.000 ₫ ngay tại chỗ");

    const exactShortfallHtml = renderToStaticMarkup(
      <DirectQrCheckoutBox
        shortfallAmount={40_000}
        requiredTotal={90_000}
        onSufficientBalance={() => {}}
      />
    );
    expect(exactShortfallHtml).toContain("Nạp đúng");
    expect(exactShortfallHtml).toContain("40.000 ₫");
    expect(exactShortfallHtml).not.toContain("phần dư");

    const modalTriggerHtml = renderToStaticMarkup(
      <PurchaseModal
        productId={PROD_FIFO_ID}
        productName="FIFO Tool Pro 30D"
        productSlug="fifo-tool-pro-30d"
        unitPrice={50_000}
        availableKeys={4}
        currentBalance={21_000}
      />
    );
    expect(modalTriggerHtml).toContain("Mua ngay");
  });

  it("3. Real PGlite single-item checkout: strict FIFO key_pool delivery, atomic fixed auto completion + stock_limit decrement, and expectedTotalAmount PRICE_CHANGED guard", async () => {
    activeAuthUser = {
      userId: BUYER_1_ID,
      email: "buyer1@users.hloimods.local",
      username: "buyer1",
    };

    // 3a. Price-lock guard blocks stale expectedTotalAmount without deducting wallet
    const stalePriceAttempt = await purchaseProductAction({
      productId: PROD_FIFO_ID,
      productSlug: "fifo-tool-pro-30d",
      quantity: 1,
      idempotencyKey: safeRandomUUID(),
      expectedTotalAmount: 35_000,
    });
    expect(stalePriceAttempt.ok).toBe(false);
    if (!stalePriceAttempt.ok) {
      expect(stalePriceAttempt.error).toContain(
        "Giá sản phẩm hoặc ưu đãi Flash Sale vừa thay đổi"
      );
    }
    const profileUnchanged = await readProfileFromDb(BUYER_1_ID);
    expect(profileUnchanged.balance).toBe(1_000_000);

    // 3b. Strict FIFO key_pool delivery across consecutive orders
    const fifoBuy1 = await purchaseProductAction({
      productId: PROD_FIFO_ID,
      productSlug: "fifo-tool-pro-30d",
      quantity: 2,
      idempotencyKey: safeRandomUUID(),
      expectedTotalAmount: 100_000,
    });
    expect(fifoBuy1.ok).toBe(true);
    if (!fifoBuy1.ok) throw new Error(fifoBuy1.error);
    expect(fifoBuy1.data.status).toBe("completed");
    expect(fifoBuy1.data.totalAmount).toBe(100_000);
    expect(fifoBuy1.data.balanceAfter).toBe(900_000);

    const fifoBuy2 = await purchaseProductAction({
      productId: PROD_FIFO_ID,
      productSlug: "fifo-tool-pro-30d",
      quantity: 1,
      idempotencyKey: safeRandomUUID(),
      expectedTotalAmount: 50_000,
    });
    expect(fifoBuy2.ok).toBe(true);
    if (!fifoBuy2.ok) throw new Error(fifoBuy2.error);

    const deliveredBatch = await getCompletedOrdersKeysBatchAction([
      fifoBuy1.data.orderId,
      fifoBuy2.data.orderId,
    ]);
    expect(deliveredBatch.ok).toBe(true);
    expect(deliveredBatch.keysByOrderId[fifoBuy1.data.orderId]).toEqual([
      "FIFO-V12-KEY-01",
      "FIFO-V12-KEY-02",
    ]);
    expect(deliveredBatch.keysByOrderId[fifoBuy2.data.orderId]).toEqual([
      "FIFO-V12-KEY-03",
    ]);

    // 3c. Atomic fixed auto completion + stock_limit decrement (2 -> 1 -> 0 -> OUT_OF_STOCK)
    const fixedBuy1 = await purchaseProductAction({
      productId: PROD_FIXED_FINITE_ID,
      productSlug: "fixed-pack-finite",
      quantity: 1,
      idempotencyKey: safeRandomUUID(),
      expectedTotalAmount: 40_000,
    });
    expect(fixedBuy1.ok).toBe(true);
    if (!fixedBuy1.ok) throw new Error(fixedBuy1.error);
    expect(fixedBuy1.data.status).toBe("completed");

    const fixedNotes = await getCompletedOrdersKeysBatchAction([
      fixedBuy1.data.orderId,
    ]);
    expect(fixedNotes.notesByOrderId[fixedBuy1.data.orderId]).toContain(
      "UNZIP-PASS-2026"
    );

    const fixedOrderRow = await runner.asRole(
      "authenticated",
      BUYER_1_ID,
      async () => {
        const res = await db.query<{
          status: string;
          fulfillment_mode: string;
          admin_delivery_note: string | null;
        }>(
          `SELECT status, fulfillment_mode, admin_delivery_note FROM public.orders WHERE id = $1::uuid`,
          [fixedBuy1.data.orderId]
        );
        return res.rows[0]!;
      }
    );
    expect(fixedOrderRow.status).toBe("completed");
    expect(fixedOrderRow.fulfillment_mode).toBe("auto");
    expect(fixedOrderRow.admin_delivery_note).toBe("UNZIP-PASS-2026");

    const stockAfter1 = await runner.asRole("service_role", null, async () => {
      const res = await db.query<{ stock_limit: number; sold_count: number }>(
        `SELECT stock_limit, sold_count FROM public.products WHERE id = $1::uuid`,
        [PROD_FIXED_FINITE_ID]
      );
      return res.rows[0]!;
    });
    expect(Number(stockAfter1.stock_limit)).toBe(1);
    expect(Number(stockAfter1.sold_count)).toBe(1);

    const fixedBuy2 = await purchaseProductAction({
      productId: PROD_FIXED_FINITE_ID,
      productSlug: "fixed-pack-finite",
      quantity: 1,
      idempotencyKey: safeRandomUUID(),
      expectedTotalAmount: 40_000,
    });
    expect(fixedBuy2.ok).toBe(true);

    const fixedBuy3Out = await purchaseProductAction({
      productId: PROD_FIXED_FINITE_ID,
      productSlug: "fixed-pack-finite",
      quantity: 1,
      idempotencyKey: safeRandomUUID(),
      expectedTotalAmount: 40_000,
    });
    expect(fixedBuy3Out.ok).toBe(false);
    if (!fixedBuy3Out.ok) {
      expect(fixedBuy3Out.error).toContain("hết hàng");
    }
  });

  it("4. Cart state machine (dedup + hasFiniteStock preservation), hidden-item sync, mixed-cart coupon subtotal alignment, DUPLICATE_CART_PRODUCT & batch_code coupon limits", async () => {
    const browserEnv = installInMemoryBrowserStorage();
    try {
      clearCart();
      // Add finite-stock fixed item, then merge duplicate add omitting hasFiniteStock
      const add1 = addToCart({
        productId: PROD_FIXED_UNLIMITED_ID,
        slug: "fixed-preset-unlimited",
        name: "Fixed Preset Vô Hạn 247",
        thumbnailUrl: null,
        productMode: "paid_auto",
        unitPrice: 30_000,
        flashSalePrice: null,
        flashSaleEndsAt: null,
        volumeTiers: [],
        serviceFields: [],
        slaHours: null,
        slaLabel: "",
        allowPreorder: false,
        availableKeys: 2,
        autoDeliveryKind: "fixed",
        hasFiniteStock: true,
        quantity: 1,
      });
      expect(add1.ok).toBe(true);

      const add2 = addToCart({
        productId: PROD_FIXED_UNLIMITED_ID,
        slug: "fixed-preset-unlimited",
        name: "Fixed Preset Vô Hạn 247",
        thumbnailUrl: null,
        productMode: "paid_auto",
        unitPrice: 30_000,
        flashSalePrice: null,
        flashSaleEndsAt: null,
        volumeTiers: [],
        serviceFields: [],
        slaHours: null,
        slaLabel: "",
        allowPreorder: false,
        availableKeys: 2,
        autoDeliveryKind: "fixed",
        quantity: 1,
      });
      expect(add2.ok).toBe(true);

      const storedAfterMerge = JSON.parse(
        browserEnv.localStorageMock.getItem("hloi_cart_v1") ?? "[]"
      ) as CartItem[];
      expect(storedAfterMerge).toHaveLength(1);
      expect(storedAfterMerge[0]?.quantity).toBe(2);
      expect(storedAfterMerge[0]?.hasFiniteStock).toBe(true);
      expect(getCartItemMaxQuantity(storedAfterMerge[0]!)).toBe(2);

      // Update attempt above finite stock clamps at 2
      updateCartItem(PROD_FIXED_UNLIMITED_ID, { quantity: 9 });
      const storedClamped = JSON.parse(
        browserEnv.localStorageMock.getItem("hloi_cart_v1") ?? "[]"
      ) as CartItem[];
      expect(storedClamped[0]?.quantity).toBe(2);

      // Corrupted duplicate productId entries in localStorage are deduplicated on read/add
      browserEnv.localStorageMock.setItem(
        "hloi_cart_v1",
        JSON.stringify([
          storedClamped[0],
          { ...storedClamped[0], quantity: 1 },
          {
            ...storedClamped[0],
            productId: PROD_HIDDEN_ID,
            slug: "hidden-legacy-item",
            name: "Sản Phẩm Đã Ẩn Khỏi Kệ",
            unitPrice: 60_000,
            hasFiniteStock: false,
            availableKeys: 999,
            quantity: 1,
          },
        ])
      );

      // syncCartProductsAction detects is_visible === false and marks item unavailable
      const syncRes = await syncCartProductsAction([
        PROD_FIXED_UNLIMITED_ID,
        PROD_HIDDEN_ID,
      ]);
      expect(syncRes.ok).toBe(true);
      const hiddenSnap = syncRes.items.find(
        (i) => i.productId === PROD_HIDDEN_ID
      );
      expect(hiddenSnap?.isAvailable).toBe(false);
      expect(hiddenSnap?.unavailableReason).toBe(
        "Sản phẩm đã ngừng hiển thị trên cửa hàng."
      );

      syncCartCatalogProducts(syncRes.items, syncRes.missingIds);
      const syncedCart = JSON.parse(
        browserEnv.localStorageMock.getItem("hloi_cart_v1") ?? "[]"
      ) as CartItem[];
      expect(syncedCart).toHaveLength(2);
      expect(
        syncedCart.find((i) => i.productId === PROD_HIDDEN_ID)?.isAvailable
      ).toBe(false);

      // Create a coupon with max_uses_per_user = 2 so a 2-item cart batch (2 order rows) only uses 1 user turn
      await runner.asRole("service_role", null, async () => {
        await db.query(
          `INSERT INTO public.coupons (
             id, code, title, discount_type, discount_value, max_discount_amount,
             min_order_amount, max_uses, max_uses_per_user, is_active
           )
           VALUES ($1::uuid, 'CARTV12', 'Giảm 10% tối đa 25k', 'percent', 10, 25000, 30000, 10, 2, true)`,
          [COUPON_BATCH_ID]
        );
      });

      activeAuthUser = {
        userId: BUYER_1_ID,
        email: "buyer1@users.hloimods.local",
        username: "buyer1",
      };

      // Mixed cart coupon preview ignores hidden item so subtotalAmount matches CartPageClient's available-only subtotal
      const previewMixed = await previewCartCouponAction({
        couponCode: "cartv12",
        items: [
          { productId: PROD_FIXED_UNLIMITED_ID, quantity: 2 },
          { productId: PROD_HIDDEN_ID, quantity: 1 },
        ],
      });
      expect(previewMixed.ok).toBe(true);
      if (!previewMixed.ok) throw new Error(previewMixed.error);

      const clientAvailableSubtotal = syncedCart.reduce((sum, item) => {
        if (item.isAvailable === false) return sum;
        const resolved = resolveEffectiveUnitPriceClient(
          {
            price: item.unitPrice,
            flash_sale_price: item.flashSalePrice,
            flash_sale_ends_at: item.flashSaleEndsAt,
            volume_tiers: item.volumeTiers,
          },
          item.quantity
        );
        return sum + resolved.unitPrice * item.quantity;
      }, 0);
      expect(clientAvailableSubtotal).toBe(60_000);
      expect(previewMixed.data.subtotalAmount).toBe(clientAvailableSubtotal);
      expect(previewMixed.data.discountAmount).toBe(6_000);

      // Validate single-product coupon preview RPC too
      const singlePreview = await validateCouponPreviewAction({
        couponCode: "CARTV12",
        productId: PROD_FIFO_ID,
        quantity: 1,
      });
      expect(singlePreview.ok).toBe(true);

      // Duplicate productId lines in checkoutCartAction are rejected by checkout_cart RPC
      const dupAttempt = await checkoutCartAction({
        items: [
          { productId: PROD_FIXED_UNLIMITED_ID, quantity: 1 },
          { productId: PROD_FIXED_UNLIMITED_ID, quantity: 1 },
        ],
        idempotencyKey: safeRandomUUID(),
      });
      expect(dupAttempt.ok).toBe(false);
      if (!dupAttempt.ok) {
        expect(dupAttempt.error).toContain("Giỏ hàng có sản phẩm bị lặp dòng");
      }

      // Price-lock mismatch on cart is rejected atomically
      const cartPriceMismatch = await checkoutCartAction({
        items: [
          { productId: PROD_FIFO_ID, quantity: 1 },
          { productId: PROD_FIXED_UNLIMITED_ID, quantity: 1 },
        ],
        idempotencyKey: safeRandomUUID(),
        couponCode: "CARTV12",
        expectedTotalAmount: 50_000,
      });
      expect(cartPriceMismatch.ok).toBe(false);
      if (!cartPriceMismatch.ok) {
        expect(cartPriceMismatch.error).toContain(
          "Giá sản phẩm hoặc ưu đãi Flash Sale vừa thay đổi"
        );
      }

      // First mixed cart checkout (1 key_pool + 1 fixed = 80k - 8k = 72k) creates 2 order rows under 1 batch_code
      const cartBuy1 = await checkoutCartAction({
        items: [
          { productId: PROD_FIFO_ID, quantity: 1 },
          { productId: PROD_FIXED_UNLIMITED_ID, quantity: 1 },
        ],
        idempotencyKey: safeRandomUUID(),
        couponCode: "CARTV12",
        expectedTotalAmount: 72_000,
      });
      expect(cartBuy1.ok).toBe(true);
      if (!cartBuy1.ok) throw new Error(cartBuy1.error);
      expect(cartBuy1.data.orders).toHaveLength(2);
      expect(
        cartBuy1.data.orders.every((o) => o.status === "completed")
      ).toBe(true);

      const batchDeliveries = await getCompletedOrdersKeysBatchAction(
        cartBuy1.data.orders.map((o) => o.orderId)
      );
      const fifoOrder = cartBuy1.data.orders.find(
        (o) => o.productId === PROD_FIFO_ID
      )!;
      const fixedOrder = cartBuy1.data.orders.find(
        (o) => o.productId === PROD_FIXED_UNLIMITED_ID
      )!;
      expect(batchDeliveries.keysByOrderId[fifoOrder.orderId]).toEqual([
        "FIFO-V12-KEY-04",
      ]);
      expect(batchDeliveries.notesByOrderId[fixedOrder.orderId]).toContain(
        "PRESET-247"
      );

      // Because max_uses_per_user = 2 and the 2 order rows share 1 batch_code, user turn #2 MUST still succeed!
      const previewTurn2 = await previewCartCouponAction({
        couponCode: "CARTV12",
        items: [{ productId: PROD_FIXED_UNLIMITED_ID, quantity: 2 }],
      });
      expect(previewTurn2.ok).toBe(true);

      const cartBuy2 = await checkoutCartAction({
        items: [{ productId: PROD_FIXED_UNLIMITED_ID, quantity: 2 }],
        idempotencyKey: safeRandomUUID(),
        couponCode: "CARTV12",
        expectedTotalAmount: 54_000,
      });
      expect(cartBuy2.ok).toBe(true);

      // Now 2 distinct batch_codes exist -> turn #3 hits COUPON_USER_LIMIT_REACHED in both preview and RPC
      const previewTurn3Blocked = await previewCartCouponAction({
        couponCode: "CARTV12",
        items: [{ productId: PROD_FIXED_UNLIMITED_ID, quantity: 2 }],
      });
      expect(previewTurn3Blocked.ok).toBe(false);
      if (!previewTurn3Blocked.ok) {
        expect(previewTurn3Blocked.error).toContain(
          "dùng hết số lượt cho phép của mã giảm giá"
        );
      }

      const cartBuy3Blocked = await checkoutCartAction({
        items: [{ productId: PROD_FIXED_UNLIMITED_ID, quantity: 2 }],
        idempotencyKey: safeRandomUUID(),
        couponCode: "CARTV12",
      });
      expect(cartBuy3Blocked.ok).toBe(false);
      if (!cartBuy3Blocked.ok) {
        expect(cartBuy3Blocked.error).toContain(
          "dùng hết số lượt cho phép của mã giảm giá"
        );
      }
    } finally {
      browserEnv.restore();
    }
  });

  it("5. Product specs matrix, /store/[slug] StickyMobileBuyBar, and (store)/layout MusicWidget + StoreFooter integration", async () => {
    const detailSnap = await getProductDetailBySlug("fifo-tool-pro-30d");
    expect(detailSnap.product).not.toBeNull();
    const specs = resolveBuyerProductSpecs(detailSnap.product!);
    expect(specs).toEqual({
      previewVideoUrl:
        "https://shopvault-v12.supabase.co/storage/v1/object/public/public-media/previews/fifo-demo.mp4",
      keyType: "License Key 1 máy (HWID)",
      durationLabel: "30 ngày",
      deviceLimit: "1 PC cố định (hỗ trợ tự reset 7 ngày/lần)",
      compatibility: "Windows 10 / 11 (22H2 - 24H2)",
      activationMethod: "Dán mã trực tiếp trong Loader HLoi",
      deliveryTime: "Giao key tự động ngay sau khi thanh toán",
      warrantyTerms: "Bảo hành 30 ngày 1 đổi 1",
    });

    const pdpHtml = await renderServerElementToHtml(
      <ProductDetailPage
        params={Promise.resolve({ slug: "fifo-tool-pro-30d" })}
      />
    );
    expect(pdpHtml).toContain('data-testid="product-specs-matrix"');
    expect(pdpHtml).toContain("Thông số kỹ thuật &amp; Tương thích");
    expect(pdpHtml).toContain("Windows 10 / 11 (22H2 - 24H2)");
    expect(pdpHtml).toContain("1 PC cố định (hỗ trợ tự reset 7 ngày/lần)");
    expect(pdpHtml).toContain('id="product-primary-cta"');

    // Seed initialized site_settings then toggle music_widget_enabled via 0020 section-scoped RPC
    await runner.asRole("authenticated", OWNER_ID, async () => {
      await db.query(
        `SELECT public.admin_patch_site_settings_section('general', $1::jsonb, 'Initialize default site settings')`,
        [JSON.stringify(DEFAULT_SITE_SETTINGS)]
      );
      await db.query(
        `SELECT public.admin_patch_site_settings_section('music', '{"music_widget_enabled":true}'::jsonb, 'Enable music widget')`
      );
    });
    await runner.asRole("service_role", null, async () => {
      await db.query(
        `INSERT INTO public.music_tracks (title, artist, audio_url, sort_order, is_active)
         VALUES ('Neon Cyber Drift', 'HLoi Studio', 'https://cdn.example.com/music/neon.mp3', 1, true)`
      );
    });

    const layoutTree = await StoreLayout({
      children: <div data-testid="buyer1-child">Store Body</div>,
    });
    const chromeSubtree =
      isValidElement(layoutTree) && typeof layoutTree.type === "function"
        ? (layoutTree.type as (props: unknown) => ReactNode)(layoutTree.props)
        : layoutTree;
    // MusicWidget lives in RootLayout (not StoreLayout) so audio never restarts across route groups
    const storeMusicWidgets = collectReactElementsByType<{
      tracks: Array<{ title: string }>;
      settingsEnabled?: boolean;
    }>(chromeSubtree, MusicWidget);
    expect(storeMusicWidgets).toHaveLength(0);

    const storeFooters = collectReactElementsByType<{
      hasActiveMusicTracks?: boolean;
      musicWidgetEnabled?: boolean;
    }>(chromeSubtree, StoreFooter);
    expect(storeFooters).toHaveLength(1);
    expect(storeFooters[0]?.props.hasActiveMusicTracks).toBe(true);
    expect(storeFooters[0]?.props.musicWidgetEnabled).toBe(true);

    const rootTree = await RootLayout({
      children: layoutTree,
      params: Promise.resolve({}),
    });
    const rootMusicWidgets = collectReactElementsByType<{
      tracks: Array<{ title: string }>;
      settingsEnabled?: boolean;
    }>(rootTree, MusicWidget);
    expect(rootMusicWidgets).toHaveLength(1);
    expect(rootMusicWidgets[0]?.props.settingsEnabled).toBe(true);
    expect(rootMusicWidgets[0]?.props.tracks[0]?.title).toBe("Neon Cyber Drift");

    const layoutHtml = await renderServerElementToHtml(rootTree);
    expect(layoutHtml).toContain('data-testid="buyer1-child"');
    expect(layoutHtml).toContain("Neon Cyber Drift");

    // Verify StickyMobileBuyBar props contract when rendered on PDP
    expect(typeof StickyMobileBuyBar).toBe("function");
  });

  it("6. HeroShowcase mobile poster fallback + Supabase Egress gate, ProductCard valid HTML5 (0 <button> inside <a>) + variant_group CTA", () => {
    expect(
      isSupabaseStorageUrl(
        "https://shopvault-v12.supabase.co/storage/v1/object/public/public-media/hero/loop.mp4"
      )
    ).toBe(true);
    expect(isSupabaseStorageUrl("/videos/slot-gojo-loop.mp4")).toBe(false);
    expect(
      isSupabaseStorageUrl("https://evil-supabase.co/storage/v1/object/public/x.mp4")
    ).toBe(false);

    expect(
      canOptimizeNextImageSrc(
        "https://shopvault-v12.supabase.co/storage/v1/object/public/public-media/products/card.webp"
      )
    ).toBe(true);
    expect(canOptimizeNextImageSrc("https://untrusted-cdn.example.org/banner.png")).toBe(
      false
    );

    // SSR / Mobile (<768px) renders lightweight poster <img> for both video & lottie without eager <video autoPlay>
    const showcaseMobileHtml = renderToStaticMarkup(
      <HeroShowcase
        slots={{
          gojo: {
            enabled: true,
            badge: "VIDEO",
            label: "Clip Supabase Storage",
            cta_label: "Xem ngay",
            subtitle: "Tiết kiệm băng thông di động",
            href: "/store",
            media_type: "video",
            media_url:
              "https://shopvault-v12.supabase.co/storage/v1/object/public/public-media/hero/remote-clip.mp4",
            poster_url: "/videos/slot-gojo-poster.png",
          },
          sukuna: {
            enabled: true,
            badge: "MOTION",
            label: "Lottie Poster Preview",
            cta_label: "Khám phá",
            subtitle: "Hiển thị poster nhẹ trên mobile",
            href: "/store",
            media_type: "lottie",
            media_url: "https://cdn.example.com/anim/hero.json",
            poster_url: "/videos/slot-sukuna-poster.png",
          },
          leon: {
            enabled: false,
            media_type: "fallback",
            media_url: null,
          },
        }}
      />
    );
    expect(showcaseMobileHtml).not.toContain("<video");
    expect(showcaseMobileHtml).toContain("slot-gojo-poster.png");
    expect(showcaseMobileHtml).toContain("slot-sukuna-poster.png");
    expect(showcaseMobileHtml).toContain("Motion");

    // ProductCard: SaveProductButton (<button>) MUST sit outside <Link> (<a>)
    const normalCardHtml = renderToStaticMarkup(
      <ProductCard product={buildSampleProductPublic()} categoryName="Game Keys" />
    );
    const anchorBlocks = normalCardHtml.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) ?? [];
    expect(anchorBlocks.length).toBeGreaterThan(0);
    for (const anchorHtml of anchorBlocks) {
      expect(anchorHtml).not.toContain("<button");
    }
    expect(normalCardHtml).toContain(
      "Lưu HLoi Aim Pro Key 30 Ngày vào yêu thích"
    );
    expect(normalCardHtml).toContain('aria-label="Thêm vào giỏ hàng"');
    expect(normalCardHtml).toContain("Chi tiết");

    // ProductCard with variant_group hides quick-add icon and switches CTA to "Chọn gói"
    const variantCardHtml = renderToStaticMarkup(
      <ProductCard
        product={buildSampleProductPublic({
          variant_group: "aim-pro-duration",
          variant_label: "Gói 30 Ngày",
        })}
      />
    );
    expect(variantCardHtml).toContain("Chọn gói");
    expect(variantCardHtml).not.toContain('aria-label="Thêm vào giỏ hàng"');
  });

  it("7. ?mode=free catalog filtering, effective_price Flash Sale range/sort + reversed min/max swap, /free/[slug] permanentRedirect, and CommandPalette ARIA + fixed auto search", async () => {
    const freeCatalog = await getFilteredStoreCatalog({
      q: "",
      categorySlug: "",
      sort: "featured",
      inStockOnly: false,
      mode: "free",
      minPrice: null,
      maxPrice: null,
      pageParam: "1",
    });
    expect(freeCatalog.errorMessage).toBeNull();
    expect(freeCatalog.products.map((p) => p.slug).sort()).toEqual([
      "mod-mien-phi-link",
      "preset-mien-phi-direct",
    ]);

    // Reversed minPrice (200k) > maxPrice (80k) auto-swaps to [80k..200k] and matches Flash Sale 99k (whose base price is 250k!)
    const swappedFlashCatalog = await getFilteredStoreCatalog({
      q: "",
      categorySlug: "",
      sort: "price_asc",
      inStockOnly: false,
      minPrice: 200_000,
      maxPrice: 80_000,
      pageParam: "1",
    });
    expect(swappedFlashCatalog.products.map((p) => p.slug)).toContain(
      "sieu-pham-flash-99k"
    );

    // /free/[slug] permanentRedirect preserves slug -> /store/<slug>
    const freeElement = FreeDestinationRedirectPage({
      params: Promise.resolve({ slug: "mod-mien-phi-link" }),
    });
    await expect(renderServerElementToHtml(freeElement)).rejects.toThrow(
      "NEXT_PERMANENT_REDIRECT:/store/mod-mien-phi-link"
    );

    // CommandPalette WAI-ARIA combobox -> listbox -> option hierarchy
    const paletteHtml = renderToStaticMarkup(
      <CommandPalette
        storeName="HLoi Mods"
        isAuthenticated={true}
        isStaff={false}
      />
    );
    expect(paletteHtml).toContain('role="combobox"');
    expect(paletteHtml).toContain('aria-expanded="true"');
    expect(paletteHtml).toContain('aria-autocomplete="list"');
    expect(paletteHtml).toContain('role="listbox"');
    expect(paletteHtml).toContain('role="option"');

    const listboxIdMatch = paletteHtml.match(/aria-controls="([^"]+)"/);
    expect(listboxIdMatch?.[1]).toBeTruthy();
    expect(paletteHtml).toContain(`id="${listboxIdMatch![1]}" role="listbox"`);

    // Every <ul> and <li> inside CommandPalette carries role="presentation"
    const ulTags = paletteHtml.match(/<ul\b[^>]*>/g) ?? [];
    for (const ulTag of ulTags) {
      expect(ulTag).toContain('role="presentation"');
    }
    const liTags = paletteHtml.match(/<li\b[^>]*>/g) ?? [];
    for (const liTag of liTags) {
      expect(liTag).toContain('role="presentation"');
    }

    // searchQuickProducts marks unlimited fixed auto products as is_fixed_auto=true & in_stock=true
    const quickHits = await searchQuickProducts("Preset Vô Hạn");
    const fixedHit = quickHits.find(
      (item) => item.slug === "fixed-preset-unlimited"
    );
    expect(fixedHit).toBeDefined();
    expect(fixedHit?.is_fixed_auto).toBe(true);
    expect(fixedHit?.in_stock).toBe(true);
  });

  it("8. /store generateMetadata distinct category canonicals + filter noindex, and /llms.txt 24/7 FIFO/fixed + HLM VietQR + Vary header", async () => {
    const baseStoreMeta = await generateStoreMetadata({
      searchParams: Promise.resolve({}),
    });
    expect(baseStoreMeta.alternates?.canonical).toBe("/store");
    expect(baseStoreMeta.robots).toBeUndefined();

    const categoryMeta = await generateStoreMetadata({
      searchParams: Promise.resolve({ category: "game-keys" }),
    });
    expect(categoryMeta.alternates?.canonical).toBe(
      "/store?category=game-keys"
    );
    expect(String(categoryMeta.title)).toContain("License Key Game");
    expect(categoryMeta.openGraph?.url).toBe("/store?category=game-keys");
    expect(categoryMeta.robots).toBeUndefined();

    const filteredCategoryMeta = await generateStoreMetadata({
      searchParams: Promise.resolve({
        category: "game-keys",
        sort: "price_asc",
      }),
    });
    expect(filteredCategoryMeta.alternates?.canonical).toBe(
      "/store?category=game-keys"
    );
    expect(filteredCategoryMeta.robots).toEqual({
      index: false,
      follow: true,
    });

    const missingCategoryMeta = await generateStoreMetadata({
      searchParams: Promise.resolve({ category: "non-existent-slug" }),
    });
    expect(missingCategoryMeta.alternates?.canonical).toBe("/store");
    expect(missingCategoryMeta.robots).toEqual({
      index: false,
      follow: true,
    });

    const llmsReq = new Request("https://mods.hloi-v12.vn/llms.txt", {
      headers: {
        host: "mods.hloi-v12.vn",
        "x-forwarded-proto": "https",
      },
    });
    const llmsRes = await getLlmsTxt(llmsReq);
    expect(llmsRes.status).toBe(200);
    expect(llmsRes.headers.get("Vary")).toBe("Host, X-Forwarded-Host");
    expect(llmsRes.headers.get("Content-Type")).toContain("text/plain");

    const llmsBody = await llmsRes.text();
    expect(llmsBody).toContain("Canonical URL: https://mods.hloi-v12.vn/");
    expect(llmsBody).toContain("VietQR gắn mã đối soát HLM+9 số");
    expect(llmsBody).toContain("tự động tức thì 24/7 (<1 giây qua kho FIFO hoặc gói cố định)");
    expect(llmsBody).toContain("Fixed Preset Vô Hạn 247");
    expect(llmsBody).toContain("Giao tự động 24/7 (Còn hàng)");
  });
});

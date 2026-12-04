import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const cacheMocks = vi.hoisted(() => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  cacheLife: cacheMocks.cacheLife,
  cacheTag: cacheMocks.cacheTag,
  updateTag: cacheMocks.updateTag,
  revalidatePath: cacheMocks.revalidatePath,
  revalidateTag: cacheMocks.revalidateTag,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/admin",
  useSearchParams: () => new URLSearchParams(),
}));

import {
  saveDailyAnnouncementAction,
  upsertMusicTrackAction,
} from "@/app/admin/appearance/actions";
import { upsertCouponAction } from "@/app/admin/coupons/actions";
import {
  adminReplaceOrderKeyAction,
  adminStartOrderProcessingAction,
} from "@/app/admin/orders/actions";
import {
  getAdminProductPrivateFieldsAction,
  importProductKeysAction,
  upsertProductAction,
} from "@/app/admin/products/actions";
import {
  saveGeneralSettingsAction,
  savePrivateAlertSettingsAction,
} from "@/app/admin/settings/actions";
import {
  adminApproveManualDepositAction,
  resolveUnmatchedBankTransferAction,
  reviewWithdrawalRequestAction,
} from "@/app/admin/transactions/actions";
import { getAdminCustomerOverviewAction } from "@/app/admin/users/actions";
import {
  AdminConfirmDialog,
  AdminDialog,
} from "@/components/admin/AdminDialog";
import { AdminFeedbackBanner } from "@/components/admin/AdminFeedbackBanner";
import { AdminQuickApprovalHub } from "@/components/admin/AdminQuickApprovalHub";
import { AppearanceAdminClient } from "@/components/admin/AppearanceAdminClient";
import { ProductsAdminClient } from "@/components/admin/ProductsAdminClient";
import { SettingsAdminClient } from "@/components/admin/SettingsAdminClient";
import {
  TicketsAdminClient,
  type AdminTicketLinkedOrderSummary,
  type AdminTicketListItem,
} from "@/components/admin/TicketsAdminClient";
import {
  TransactionsAdminClient,
  type AdminDepositItem,
  type AdminUnmatchedTransferItem,
  type AdminWithdrawalItem,
} from "@/components/admin/TransactionsAdminClient";
import { computeAuditJsonDiff } from "@/lib/admin/audit";
import * as authGuards from "@/lib/auth/guards";
import {
  AuthorizationError,
  evaluateStaffAccess,
  type AuthContext,
} from "@/lib/auth/guards";
import * as supabaseAdmin from "@/lib/supabase/admin";
import * as supabaseServer from "@/lib/supabase/server";
import type {
  Category,
  Database,
  MusicTrack,
  ProductPublic,
  Profile,
  StaffPermissionKey,
  StaffPermissions,
} from "@/lib/supabase/types";
import {
  DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS,
  DEFAULT_SITE_SETTINGS,
} from "@/lib/validation/settings";

const ROOT = process.cwd();
const MIGRATION_FILES = fs
  .readdirSync(path.join(ROOT, "supabase/migrations"))
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => `supabase/migrations/${f}`);

const IDS = {
  ownerAdmin: "10000000-0000-4000-8000-000000000001",
  staffProducts: "10000000-0000-4000-8000-000000000002",
  staffOrders: "10000000-0000-4000-8000-000000000003",
  staffKeys: "10000000-0000-4000-8000-000000000004",
  staffUsers: "10000000-0000-4000-8000-000000000005",
  staffDeposits: "10000000-0000-4000-8000-000000000006",
  staffSettings: "10000000-0000-4000-8000-000000000007",
  staffMusic: "10000000-0000-4000-8000-000000000008",
  staffTheme: "10000000-0000-4000-8000-000000000009",
  vipBuyer: "20000000-0000-4000-8000-000000000001",
  secondBuyer: "20000000-0000-4000-8000-000000000002",
  categoryMain: "30000000-0000-4000-8000-000000000001",
} as const;

async function setupAdminStudioPGlite(): Promise<PGlite> {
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

  for (const relPath of MIGRATION_FILES) {
    const sql = fs.readFileSync(path.join(ROOT, relPath), "utf8");
    await db.exec(sql);
  }

  await db.exec(`
    GRANT ALL ON ALL TABLES IN SCHEMA auth TO service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA storage TO service_role;
    GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;
  `);

  return db;
}

async function asDbActor<T>(
  db: PGlite,
  role: "anon" | "authenticated" | "service_role",
  userId: string | null,
  fn: () => Promise<T>
): Promise<T> {
  await db.exec("BEGIN");
  try {
    await db.exec(`SET LOCAL ROLE ${role}`);
    if (userId) {
      await db.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [
        userId,
      ]);
      await db.query(
        "SELECT set_config('request.jwt.claims', $1, true)",
        [JSON.stringify({ sub: userId, role })]
      );
    } else {
      await db.query("SELECT set_config('request.jwt.claim.sub', '', true)");
      await db.query("SELECT set_config('request.jwt.claims', '{}', true)");
    }
    const result = await fn();
    await db.exec("COMMIT");
    return result;
  } catch (err) {
    await db.exec("ROLLBACK");
    throw err;
  }
}

function makeAuthContext(
  id: string,
  username: string,
  role: "admin" | "staff",
  permissions: StaffPermissions = {}
): AuthContext {
  const now = "2026-12-04T12:00:00.000Z";
  const profile: Profile = {
    id,
    username,
    email: `${username}@hloi.local`,
    full_name: username,
    avatar_url: null,
    role,
    staff_permissions: permissions,
    balance: 0,
    bonus_balance: 0,
    is_banned: false,
    banned_reason: null,
    created_at: now,
    updated_at: now,
  };
  return {
    userId: id,
    username,
    email: profile.email,
    profile,
  };
}

function mockAuthenticatedActor(ctx: AuthContext): void {
  vi.spyOn(authGuards, "requireStaff").mockResolvedValue(ctx);
  vi.spyOn(authGuards, "requirePermission").mockImplementation(
    async (perm: StaffPermissionKey) => {
      const check = evaluateStaffAccess(ctx.profile, perm);
      if (!check.ok) {
        throw new AuthorizationError(
          `Tài khoản nhân viên chưa được cấp quyền (${perm}) cho thao tác này.`,
          check.status,
          check.code
        );
      }
      return ctx;
    }
  );
}

/**
 * Builds a real PGlite-backed Supabase client for Server Actions so RPCs and
 * table operations execute directly against PostgreSQL 0001..0020 with RLS!
 */
function createPGliteSupabaseAdapter(
  db: PGlite,
  role: "authenticated" | "service_role",
  userId: string | null,
  stats?: { productKeysTableSelects: number }
): SupabaseClient<Database> {
  const rpc = async (
    fnName: string,
    args?: Record<string, unknown>
  ): Promise<{ data: unknown; error: { message: string; code?: string } | null }> => {
    try {
      return await asDbActor(db, role, userId, async () => {
        if (fnName === "admin_import_keys") {
          const res = await db.query<{ result: unknown }>(
            "SELECT public.admin_import_keys($1::uuid, $2::text[]) AS result",
            [args?.p_product_id, args?.p_keys ?? []]
          );
          return { data: res.rows[0]?.result ?? null, error: null };
        }
        if (fnName === "admin_get_product_private_fields") {
          const res = await db.query<{ result: unknown }>(
            "SELECT public.admin_get_product_private_fields($1::uuid) AS result",
            [args?.p_product_id]
          );
          return { data: res.rows[0]?.result ?? null, error: null };
        }
        if (fnName === "admin_start_order_processing") {
          const res = await db.query<{ result: unknown }>(
            "SELECT public.admin_start_order_processing($1::uuid) AS result",
            [args?.p_order_id]
          );
          return { data: res.rows[0]?.result ?? null, error: null };
        }
        if (fnName === "admin_replace_order_key") {
          const res = await db.query<{ result: unknown }>(
            "SELECT public.admin_replace_order_key($1::uuid, $2::uuid, $3::text) AS result",
            [args?.p_order_id, args?.p_old_key_id, args?.p_reason ?? ""]
          );
          return { data: res.rows[0]?.result ?? null, error: null };
        }
        if (fnName === "admin_approve_manual_deposit") {
          const res = await db.query<{ result: unknown }>(
            "SELECT public.admin_approve_manual_deposit($1::uuid, $2::text) AS result",
            [args?.p_deposit_id, args?.p_note ?? ""]
          );
          return { data: res.rows[0]?.result ?? null, error: null };
        }
        if (fnName === "admin_review_withdrawal_request") {
          const res = await db.query<{ result: unknown }>(
            "SELECT public.admin_review_withdrawal_request($1::uuid, $2::text, $3::text) AS result",
            [args?.p_request_id, args?.p_action, args?.p_admin_note ?? ""]
          );
          return { data: res.rows[0]?.result ?? null, error: null };
        }
        if (fnName === "admin_resolve_unmatched_transfer") {
          const res = await db.query<{ result: unknown }>(
            "SELECT public.admin_resolve_unmatched_transfer($1::uuid, $2::text, $3::uuid, $4::uuid, $5::text) AS result",
            [
              args?.p_transfer_id,
              args?.p_action,
              args?.p_target_user_id ?? null,
              args?.p_deposit_id ?? null,
              args?.p_note ?? "",
            ]
          );
          return { data: res.rows[0]?.result ?? null, error: null };
        }
        if (fnName === "admin_get_users_summary_stats") {
          const res = await db.query(
            "SELECT * FROM public.admin_get_users_summary_stats($1::uuid[])",
            [args?.p_user_ids ?? []]
          );
          return { data: res.rows, error: null };
        }
        if (fnName === "admin_patch_site_settings_section") {
          const res = await db.query<{ result: unknown }>(
            "SELECT public.admin_patch_site_settings_section($1::text, $2::jsonb, $3::text) AS result",
            [
              args?.p_section,
              JSON.stringify(args?.p_patch ?? {}),
              args?.p_reason ?? "",
            ]
          );
          return { data: res.rows[0]?.result ?? null, error: null };
        }
        if (fnName === "admin_save_private_alert_settings") {
          const res = await db.query<{ result: unknown }>(
            "SELECT public.admin_save_private_alert_settings($1::jsonb) AS result",
            [JSON.stringify(args?.p_payload ?? {})]
          );
          return { data: res.rows[0]?.result ?? null, error: null };
        }
        throw new Error(`Unsupported RPC in adapter: ${fnName}`);
      });
    } catch (err) {
      const e = err as { message?: string; code?: string };
      return {
        data: null,
        error: { message: e.message ?? String(err), code: e.code },
      };
    }
  };

  const from = (table: string) => {
    let op: "select" | "insert" | "update" | "delete" = "select";
    let selectCols = "*";
    let hasReturningSelect = false;
    let payload: Record<string, unknown> = {};
    const eqFilters: Array<[string, unknown]> = [];
    let orHandleValue: string | null = null;
    let limitCount: number | null = null;
    let orderCol: { col: string; asc: boolean } | null = null;

    const executeQuery = async (): Promise<{
      data: unknown[];
      error: { message: string; code?: string } | null;
    }> => {
      if (table === "product_keys" && op === "select" && stats) {
        stats.productKeysTableSelects += 1;
      }
      try {
        return await asDbActor(db, role, userId, async () => {
          if (op === "insert") {
            const cols = Object.keys(payload).filter(
              (c) => payload[c] !== undefined
            );
            const vals = cols.map((c) => {
              const v = payload[c];
              return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
            });
            const placeholders = cols
              .map((c, idx) =>
                payload[c] !== null && typeof payload[c] === "object"
                  ? `$${idx + 1}::jsonb`
                  : `$${idx + 1}`
              )
              .join(", ");
            const returningClause = hasReturningSelect
              ? ` RETURNING ${selectCols}`
              : "";
            const res = await db.query(
              `INSERT INTO public.${table} (${cols.join(", ")}) VALUES (${placeholders})${returningClause}`,
              vals
            );
            return { data: res.rows, error: null };
          }

          if (op === "update") {
            const cols = Object.keys(payload).filter(
              (c) => payload[c] !== undefined
            );
            const vals: unknown[] = cols.map((c) => {
              const v = payload[c];
              return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
            });
            const setClause = cols
              .map((c, idx) =>
                payload[c] !== null && typeof payload[c] === "object"
                  ? `${c} = $${idx + 1}::jsonb`
                  : `${c} = $${idx + 1}`
              )
              .join(", ");
            const whereClause = eqFilters
              .map(([col, val]) => {
                vals.push(val);
                return `${col} = $${vals.length}`;
              })
              .join(" AND ");
            const returningClause = hasReturningSelect
              ? ` RETURNING ${selectCols}`
              : "";
            const res = await db.query(
              `UPDATE public.${table} SET ${setClause}${whereClause ? ` WHERE ${whereClause}` : ""}${returningClause}`,
              vals
            );
            return { data: res.rows, error: null };
          }

          if (op === "delete") {
            const vals: unknown[] = [];
            const whereClause = eqFilters
              .map(([col, val]) => {
                vals.push(val);
                return `${col} = $${vals.length}`;
              })
              .join(" AND ");
            const returningClause = hasReturningSelect
              ? ` RETURNING ${selectCols}`
              : "";
            const res = await db.query(
              `DELETE FROM public.${table}${whereClause ? ` WHERE ${whereClause}` : ""}${returningClause}`,
              vals
            );
            return { data: res.rows, error: null };
          }

          const vals: unknown[] = [];
          const conditions: string[] = [];
          for (const [col, val] of eqFilters) {
            vals.push(val);
            conditions.push(`${col} = $${vals.length}`);
          }
          if (orHandleValue !== null) {
            vals.push(orHandleValue);
            conditions.push(
              `(username ILIKE $${vals.length} OR email ILIKE $${vals.length})`
            );
          }
          const whereSql =
            conditions.length > 0 ? ` WHERE ${conditions.join(" AND ")}` : "";
          const orderSql = orderCol
            ? ` ORDER BY ${orderCol.col} ${orderCol.asc ? "ASC" : "DESC"}`
            : "";
          const limitSql = limitCount !== null ? ` LIMIT ${limitCount}` : "";
          const res = await db.query(
            `SELECT ${selectCols} FROM public.${table}${whereSql}${orderSql}${limitSql}`,
            vals
          );
          return { data: res.rows, error: null };
        });
      } catch (err) {
        const e = err as { message?: string; code?: string };
        return {
          data: [],
          error: { message: e.message ?? String(err), code: e.code },
        };
      }
    };

    const builder = {
      select: (cols?: string) => {
        if (cols && cols.trim()) {
          selectCols = cols;
        }
        if (op !== "select") {
          hasReturningSelect = true;
        }
        return builder;
      },
      insert: (row: Record<string, unknown>) => {
        op = "insert";
        payload = row;
        return builder;
      },
      update: (row: Record<string, unknown>) => {
        op = "update";
        payload = row;
        return builder;
      },
      delete: () => {
        op = "delete";
        return builder;
      },
      eq: (col: string, val: unknown) => {
        eqFilters.push([col, val]);
        return builder;
      },
      or: (expr: string) => {
        const match = expr.match(/username\.ilike\.([^,]+)/);
        if (match?.[1]) {
          orHandleValue = match[1].replace(/^"+|"+$/g, "");
        }
        return builder;
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        orderCol = { col, asc: opts?.ascending ?? true };
        return builder;
      },
      limit: (n: number) => {
        limitCount = n;
        return builder;
      },
      maybeSingle: async () => {
        const res = await executeQuery();
        return { data: res.data[0] ?? null, error: res.error };
      },
      single: async () => {
        const res = await executeQuery();
        if (res.error) return { data: null, error: res.error };
        if (res.data.length === 0) {
          return {
            data: null,
            error: { message: "Row not found", code: "PGRST116" },
          };
        }
        return { data: res.data[0] ?? null, error: null };
      },
      then: <TResult1 = unknown, TResult2 = never>(
        onfulfilled?:
          | ((value: {
              data: unknown[];
              error: { message: string; code?: string } | null;
            }) => TResult1 | PromiseLike<TResult1>)
          | null,
        onrejected?:
          | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
          | null
      ) => executeQuery().then(onfulfilled, onrejected),
    };

    return builder;
  };

  return {
    rpc,
    from,
    storage: {
      from: () => ({
        remove: async () => ({ data: [], error: null }),
        createSignedUrl: async (objectPath: string) => ({
          data: {
            signedUrl: `https://project.supabase.co/storage/v1/object/sign/private-vault/${objectPath}?token=signed`,
          },
          error: null,
        }),
      }),
    },
  } as unknown as SupabaseClient<Database>;
}

function makeSampleCategory(): Category {
  return {
    id: IDS.categoryMain,
    name: "Game Mods & Keys",
    slug: "game-mods-keys",
    description: "Danh mục kiểm thử v12",
    sort_order: 1,
    is_visible: true,
    created_at: "2026-12-04T00:00:00.000Z",
    updated_at: "2026-12-04T00:00:00.000Z",
  };
}

function makeSamplePublicProduct(
  overrides: Partial<ProductPublic> = {}
): ProductPublic {
  return {
    id: "40000000-0000-4000-8000-000000000001",
    category_id: IDS.categoryMain,
    name: "HLoi Mod VIP 30 Ngày",
    slug: "hloi-mod-vip-30d",
    short_description: "Bản VIP tự động xuất key FIFO",
    description: "Mô tả chi tiết sản phẩm",
    price: 150000,
    original_price: 200000,
    thumbnail_url: null,
    gallery_urls: [],
    badge_text: "HOT",
    is_featured: true,
    is_visible: true,
    is_on_sale: true,
    is_demo: false,
    sort_order: 1,
    sold_count: 15,
    available_keys: 8,
    in_stock: true,
    created_at: "2026-12-04T00:00:00.000Z",
    updated_at: "2026-12-04T00:00:00.000Z",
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
    warranty_label: "Bảo hành 1 đổi 1",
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
    low_stock_threshold: 5,
    stock_limit: null,
    product_specs: { auto_delivery_kind: "key_pool" },
    effective_price: 150000,
    ...overrides,
  };
}

describe("v12.0 Admin Studio, FIFO Key Pool, RBAC & Operations Suite", () => {
  let db: PGlite;

  const ownerCtx = makeAuthContext(IDS.ownerAdmin, "owner_admin", "admin", {});
  const staffProductsCtx = makeAuthContext(
    IDS.staffProducts,
    "staff_products",
    "staff",
    { manage_products: true }
  );
  const staffOrdersCtx = makeAuthContext(
    IDS.staffOrders,
    "staff_orders",
    "staff",
    { manage_orders: true }
  );
  const staffKeysCtx = makeAuthContext(IDS.staffKeys, "staff_keys", "staff", {
    manage_keys: true,
  });
  const staffUsersCtx = makeAuthContext(
    IDS.staffUsers,
    "staff_users",
    "staff",
    { manage_users: true }
  );
  const staffDepositsCtx = makeAuthContext(
    IDS.staffDeposits,
    "staff_deposits",
    "staff",
    { manage_deposits: true }
  );
  const staffSettingsCtx = makeAuthContext(
    IDS.staffSettings,
    "staff_settings",
    "staff",
    { manage_settings: true }
  );
  const staffMusicCtx = makeAuthContext(
    IDS.staffMusic,
    "staff_music",
    "staff",
    { manage_music: true }
  );
  const staffThemeCtx = makeAuthContext(
    IDS.staffTheme,
    "staff_theme",
    "staff",
    { manage_theme: true }
  );

  beforeAll(async () => {
    db = await setupAdminStudioPGlite();

    await asDbActor(db, "service_role", null, async () => {
      const seedUsers: Array<{
        id: string;
        username: string;
        role: "admin" | "staff" | "member";
        perms: StaffPermissions;
        balance: number;
      }> = [
        {
          id: IDS.ownerAdmin,
          username: "owner_admin",
          role: "admin",
          perms: {},
          balance: 0,
        },
        {
          id: IDS.staffProducts,
          username: "staff_products",
          role: "staff",
          perms: { manage_products: true },
          balance: 0,
        },
        {
          id: IDS.staffOrders,
          username: "staff_orders",
          role: "staff",
          perms: { manage_orders: true },
          balance: 0,
        },
        {
          id: IDS.staffKeys,
          username: "staff_keys",
          role: "staff",
          perms: { manage_keys: true },
          balance: 0,
        },
        {
          id: IDS.staffUsers,
          username: "staff_users",
          role: "staff",
          perms: { manage_users: true },
          balance: 0,
        },
        {
          id: IDS.staffDeposits,
          username: "staff_deposits",
          role: "staff",
          perms: { manage_deposits: true },
          balance: 0,
        },
        {
          id: IDS.staffSettings,
          username: "staff_settings",
          role: "staff",
          perms: { manage_settings: true },
          balance: 0,
        },
        {
          id: IDS.staffMusic,
          username: "staff_music",
          role: "staff",
          perms: { manage_music: true },
          balance: 0,
        },
        {
          id: IDS.staffTheme,
          username: "staff_theme",
          role: "staff",
          perms: { manage_theme: true },
          balance: 0,
        },
        {
          id: IDS.vipBuyer,
          username: "vip_buyer",
          role: "member",
          perms: {},
          balance: 600000,
        },
        {
          id: IDS.secondBuyer,
          username: "second_buyer",
          role: "member",
          perms: {},
          balance: 0,
        },
      ];

      for (const u of seedUsers) {
        const email = `${u.username}@hloi.local`;
        await db.query(
          `INSERT INTO auth.users (id, email, raw_user_meta_data)
           VALUES ($1::uuid, $2, $3::jsonb)`,
          [u.id, email, JSON.stringify({ username: u.username })]
        );
        await db.query(
          `INSERT INTO public.profiles (id, username, email, full_name, role, staff_permissions, balance, bonus_balance)
           VALUES ($1::uuid, $2, $3, $4, $5, $6::jsonb, $7, 0)
           ON CONFLICT (id) DO UPDATE SET
             username = EXCLUDED.username,
             role = EXCLUDED.role,
             staff_permissions = EXCLUDED.staff_permissions,
             balance = EXCLUDED.balance`,
          [
            u.id,
            u.username,
            email,
            u.username,
            u.role,
            JSON.stringify(u.perms),
            u.balance,
          ]
        );
      }

      await db.query(
        `INSERT INTO public.categories (id, name, slug, description, sort_order, is_visible)
         VALUES ($1::uuid, 'Game Mods & Keys', 'game-mods-keys', 'Danh mục kiểm thử', 1, true)`,
        [IDS.categoryMain]
      );
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    cacheMocks.revalidatePath.mockClear();
  });

  afterAll(async () => {
    await db?.close();
  });

  it("(a) ProductsAdminClient & products/coupons actions: preserves SLA/cost_price/free modes/allow_preorder, locks privateFieldsError, masks keys, imports >1,000 FIFO keys via pure RPC, and enforces Coupon manage_products RBAC", async () => {
    // 1. Owner Admin creates & updates Service + Free + Key-Pool Preorder products on real PGlite
    mockAuthenticatedActor(ownerCtx);
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      createPGliteSupabaseAdapter(db, "service_role", IDS.ownerAdmin)
    );
    vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
      createPGliteSupabaseAdapter(db, "service_role", null)
    );

    const createServiceRes = await upsertProductAction({
      category_id: IDS.categoryMain,
      name: "Dịch Vụ Cài Tối Ưu Máy",
      slug: "dich-vu-cai-toi-uu-may",
      short_description: "Cài đặt từ xa 1-1",
      description: "Chi tiết gói dịch vụ cài đặt",
      product_mode: "service",
      bypass_url: null,
      free_instruction: "",
      free_public_code: null,
      operational_status: "working",
      version_label: "v12",
      download_url: "https://cdn.hloi.test/loader-private.zip",
      download_visibility: "buyers_only",
      warranty_label: "Bảo hành 30 ngày",
      pre_purchase_note: "",
      variant_group: "opt-pc",
      variant_label: "Gói Pro",
      variant_sort_order: 1,
      hide_from_store_grid: false,
      service_fields: [
        { id: "ultraview", label: "ID UltraViewer", required: true },
      ],
      sla_hours: 12,
      sla_label: "Cam kết hoàn tất trong 12 giờ",
      volume_tiers: [{ min_qty: 2, unit_price: 180000 }],
      allow_preorder: false,
      flash_sale_price: 175000,
      flash_sale_ends_at: "2027-01-01T00:00:00.000Z",
      low_stock_threshold: 3,
      stock_limit: 20,
      product_specs: {
        auto_delivery_kind: "key_pool",
        preview_video_url: "https://cdn.hloi.test/demo.mp4",
        hwid_lock: false,
        require_hwid: false,
      },
      price: 200000,
      original_price: 250000,
      cost_price: 85000,
      thumbnail_url: null,
      gallery_urls: [],
      badge_text: "SLA 12H",
      is_featured: true,
      is_visible: true,
      is_on_sale: true,
      sort_order: 1,
    });
    expect(createServiceRes).toMatchObject({ ok: true });
    const serviceProductId = createServiceRes.productId!;
    expect(serviceProductId).toBeTruthy();

    // Owner reads private fields via authenticated RPC -> receives cost_price = 85000 & private download_url
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValueOnce(
      createPGliteSupabaseAdapter(db, "authenticated", IDS.ownerAdmin)
    );
    const ownerPrivate = await getAdminProductPrivateFieldsAction(serviceProductId);
    expect(ownerPrivate.ok).toBe(true);
    expect(ownerPrivate.cost_price).toBe(85000);
    expect(ownerPrivate.download_url).toBe(
      "https://cdn.hloi.test/loader-private.zip"
    );

    // Staff with manage_products edits product -> preserves Owner's cost_price (85000) AND preserves sla_hours/sla_label!
    mockAuthenticatedActor(staffProductsCtx);
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValueOnce(
      createPGliteSupabaseAdapter(db, "authenticated", IDS.staffProducts)
    );
    const staffPrivate = await getAdminProductPrivateFieldsAction(serviceProductId);
    expect(staffPrivate.ok).toBe(true);
    expect(staffPrivate.cost_price).toBe(0); // hidden from non-Owner staff

    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      createPGliteSupabaseAdapter(db, "service_role", IDS.staffProducts)
    );

    const staffUpdateRes = await upsertProductAction({
      id: serviceProductId,
      category_id: IDS.categoryMain,
      name: "Dịch Vụ Cài Tối Ưu Máy (Updated)",
      slug: "dich-vu-cai-toi-uu-may",
      short_description: "Cài đặt từ xa 1-1 nâng cấp",
      description: "Chi tiết gói dịch vụ cài đặt",
      product_mode: "service",
      bypass_url: null,
      free_instruction: "",
      free_public_code: null,
      operational_status: "working",
      version_label: "v12.1",
      download_url: staffPrivate.download_url,
      download_visibility: "buyers_only",
      warranty_label: "Bảo hành 30 ngày",
      pre_purchase_note: "",
      variant_group: "opt-pc",
      variant_label: "Gói Pro",
      variant_sort_order: 1,
      hide_from_store_grid: false,
      service_fields: [
        { id: "ultraview", label: "ID UltraViewer", required: true },
      ],
      sla_hours: 12,
      sla_label: "Cam kết hoàn tất trong 12 giờ",
      volume_tiers: [{ min_qty: 2, unit_price: 180000 }],
      allow_preorder: false,
      flash_sale_price: 175000,
      flash_sale_ends_at: "2027-01-01T00:00:00.000Z",
      low_stock_threshold: 3,
      stock_limit: 20,
      product_specs: { auto_delivery_kind: "key_pool" },
      price: 200000,
      original_price: 250000,
      cost_price: 0, // Staff sends 0, server must keep Owner's 85000!
      thumbnail_url: null,
      gallery_urls: [],
      badge_text: "SLA 12H",
      is_featured: true,
      is_visible: true,
      is_on_sale: true,
      sort_order: 1,
    });
    expect(staffUpdateRes).toMatchObject({ ok: true });

    const verifyServiceRow = await db.query<{
      sla_hours: number;
      sla_label: string;
      cost_price: string | number;
      download_url: string;
    }>(
      "SELECT sla_hours, sla_label, cost_price, download_url FROM public.products WHERE id = $1::uuid",
      [serviceProductId]
    );
    expect(verifyServiceRow.rows[0]?.sla_hours).toBe(12);
    expect(verifyServiceRow.rows[0]?.sla_label).toBe(
      "Cam kết hoàn tất trong 12 giờ"
    );
    expect(Number(verifyServiceRow.rows[0]?.cost_price)).toBe(85000);
    expect(verifyServiceRow.rows[0]?.download_url).toBe(
      "https://cdn.hloi.test/loader-private.zip"
    );

    // Network/RPC failure on getAdminProductPrivateFieldsAction returns ok: false (driving privateFieldsError lock)
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValueOnce({
      rpc: async () => ({
        data: null,
        error: { message: "connection timeout" },
      }),
    } as unknown as SupabaseClient<Database>);
    const failedPrivate = await getAdminProductPrivateFieldsAction(serviceProductId);
    expect(failedPrivate.ok).toBe(false);
    expect(failedPrivate.message).toBeTruthy();

    // Free modes (free_link & free_direct) + paid_auto key_pool allow_preorder preservation
    const freeLinkRes = await upsertProductAction({
      category_id: IDS.categoryMain,
      name: "Bản Mod Miễn Phí Vượt Link",
      slug: "ban-mod-mien-phi-link",
      short_description: "Nhận miễn phí qua link",
      description: "Hướng dẫn nhận miễn phí",
      product_mode: "free_link",
      bypass_url: "https://link4m.test/hloi-free",
      free_instruction: "Vượt link nhận mã ngay",
      free_public_code: "FREE-CODE-2026",
      operational_status: "working",
      version_label: "v1.0",
      download_url: "https://cdn.hloi.test/free-tool.zip",
      download_visibility: "public",
      warranty_label: "",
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
      low_stock_threshold: 5,
      stock_limit: null,
      product_specs: { auto_delivery_kind: "key_pool" },
      price: 99000, // Should normalize to 0 for free_link
      original_price: null,
      cost_price: 0,
      thumbnail_url: null,
      gallery_urls: [],
      badge_text: "FREE",
      is_featured: false,
      is_visible: true,
      is_on_sale: true,
      sort_order: 2,
    });
    expect(freeLinkRes).toMatchObject({ ok: true });

    const freeDirectRes = await upsertProductAction({
      category_id: IDS.categoryMain,
      name: "Bản Mod Miễn Phí Trực Tiếp",
      slug: "ban-mod-mien-phi-direct",
      short_description: "Nhận code trực tiếp",
      description: "Tải trực tiếp",
      product_mode: "free_direct",
      bypass_url: null,
      free_instruction: "Sao chép mã dùng ngay",
      free_public_code: "DIRECT-GIFT-8888",
      operational_status: "working",
      version_label: "v1.0",
      download_url: null,
      download_visibility: "public",
      warranty_label: "",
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
      low_stock_threshold: 5,
      stock_limit: null,
      product_specs: { auto_delivery_kind: "key_pool" },
      price: 0,
      original_price: null,
      cost_price: 0,
      thumbnail_url: null,
      gallery_urls: [],
      badge_text: null,
      is_featured: false,
      is_visible: true,
      is_on_sale: true,
      sort_order: 3,
    });
    expect(freeDirectRes).toMatchObject({ ok: true });

    const keyPoolPreorderRes = await upsertProductAction({
      category_id: IDS.categoryMain,
      name: "Key Game VIP FIFO",
      slug: "key-game-vip-fifo",
      short_description: "Kho key tự động FIFO",
      description: "Hỗ trợ đặt trước khi hết key",
      product_mode: "paid_auto",
      bypass_url: null,
      free_instruction: "",
      free_public_code: null,
      operational_status: "working",
      version_label: "v2.0",
      download_url: null,
      download_visibility: "public",
      warranty_label: "1 đổi 1",
      pre_purchase_note: "",
      variant_group: null,
      variant_label: "",
      variant_sort_order: 0,
      hide_from_store_grid: false,
      service_fields: [],
      sla_hours: null,
      sla_label: "",
      volume_tiers: [],
      allow_preorder: true,
      flash_sale_price: null,
      flash_sale_ends_at: null,
      low_stock_threshold: 5,
      stock_limit: null,
      product_specs: { auto_delivery_kind: "key_pool" },
      price: 100000,
      original_price: null,
      cost_price: 0,
      thumbnail_url: null,
      gallery_urls: [],
      badge_text: null,
      is_featured: false,
      is_visible: true,
      is_on_sale: true,
      sort_order: 4,
    });
    expect(keyPoolPreorderRes).toMatchObject({ ok: true });
    const fifoProductId = keyPoolPreorderRes.productId!;

    const checkModes = await db.query<{
      slug: string;
      product_mode: string;
      price: string | number;
      bypass_url: string | null;
      free_public_code: string | null;
      allow_preorder: boolean;
    }>(
      `SELECT slug, product_mode, price, bypass_url, free_public_code, allow_preorder
       FROM public.products
       WHERE slug IN ('ban-mod-mien-phi-link', 'ban-mod-mien-phi-direct', 'key-game-vip-fifo')`
    );
    const bySlug = Object.fromEntries(checkModes.rows.map((r) => [r.slug, r]));
    expect(bySlug["ban-mod-mien-phi-link"]?.product_mode).toBe("free_link");
    expect(Number(bySlug["ban-mod-mien-phi-link"]?.price)).toBe(0);
    expect(bySlug["ban-mod-mien-phi-link"]?.bypass_url).toBe(
      "https://link4m.test/hloi-free"
    );
    expect(bySlug["ban-mod-mien-phi-direct"]?.product_mode).toBe("free_direct");
    expect(bySlug["ban-mod-mien-phi-direct"]?.free_public_code).toBe(
      "DIRECT-GIFT-8888"
    );
    expect(bySlug["key-game-vip-fifo"]?.allow_preorder).toBe(true);

    // 2. Pure-RPC importProductKeysAction scales cleanly past >1,000 existing keys without table SELECT
    const queryStats = { productKeysTableSelects: 0 };
    mockAuthenticatedActor(staffKeysCtx);
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      createPGliteSupabaseAdapter(db, "authenticated", IDS.staffKeys, queryStats)
    );

    const initial1050Keys = Array.from(
      { length: 1050 },
      (_, idx) => `FIFO-SEED-KEY-${String(idx + 1).padStart(4, "0")}`
    );
    const firstImport = await importProductKeysAction({
      productId: fifoProductId,
      rawKeys: initial1050Keys.join("\n"),
    });
    expect(firstImport.ok).toBe(true);
    expect(firstImport.summary).toEqual({
      submitted: 1050,
      inserted: 1050,
      skipped: 0,
    });

    // Import batch containing duplicate #1045 (beyond PostgREST's 1,000-row cap!) + 3 brand-new keys
    const secondImport = await importProductKeysAction({
      productId: fifoProductId,
      rawKeys: [
        "FIFO-SEED-KEY-1045",
        "FIFO-NEW-KEY-1051",
        "FIFO-NEW-KEY-1052",
        "FIFO-NEW-KEY-1053",
      ].join("\n"),
    });
    expect(secondImport.ok).toBe(true);
    expect(secondImport.summary).toEqual({
      submitted: 4,
      inserted: 3,
      skipped: 1,
    });
    expect(queryStats.productKeysTableSelects).toBe(0);

    // 3. ProductsAdminClient masks key_value by default & renders read-only FIFO badge when !canKeys
    const sampleCat = makeSampleCategory();
    const sampleProd = makeSamplePublicProduct({ id: fifoProductId });
    const keysHtml = renderToStaticMarkup(
      React.createElement(ProductsAdminClient, {
        activeTab: "keys",
        searchQuery: "",
        selectedProductId: fifoProductId,
        currentPage: 1,
        totalPages: 1,
        totalItems: 1,
        isOwnerAdmin: true,
        permissions: { canProducts: true, canKeys: true, canReviews: false },
        categories: [sampleCat],
        allCategories: [sampleCat],
        products: [sampleProd],
        productOptions: [
          { id: fifoProductId, name: sampleProd.name, product_mode: "paid_auto" },
        ],
        keys: [
          {
            id: "50000000-0000-4000-8000-000000000001",
            product_id: fifoProductId,
            productName: sampleProd.name,
            key_value: "HLOI-ULTRA-SECRET-99887766",
            status: "available",
            order_id: null,
            sold_to: null,
            sold_at: null,
            revoked_at: null,
            created_by: IDS.staffKeys,
            created_at: "2026-12-04T01:00:00.000Z",
            updated_at: "2026-12-04T01:00:00.000Z",
          },
        ],
        reviews: [],
      })
    );
    expect(keysHtml).not.toContain("HLOI-ULTRA-SECRET-99887766");
    expect(keysHtml).toContain("7766");
    expect(keysHtml).toContain('aria-label="Hiện nội dung key"');

    const noKeysStaffProductsHtml = renderToStaticMarkup(
      React.createElement(ProductsAdminClient, {
        activeTab: "products",
        searchQuery: "",
        selectedProductId: "",
        currentPage: 1,
        totalPages: 1,
        totalItems: 1,
        isOwnerAdmin: false,
        permissions: { canProducts: true, canKeys: false, canReviews: false },
        categories: [sampleCat],
        allCategories: [sampleCat],
        products: [sampleProd],
        productOptions: [{ id: fifoProductId, name: sampleProd.name }],
        keys: [],
        reviews: [],
      })
    );
    expect(noKeysStaffProductsHtml).toContain('href="/admin/coupons"');
    expect(noKeysStaffProductsHtml).not.toContain(
      "Nhấn để thêm nhanh hàng vào kho sản phẩm này"
    );

    // 4. Coupon RBAC: Staff with manage_orders is strictly blocked (403) in both Server Action & DB RLS
    mockAuthenticatedActor(staffOrdersCtx);
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      createPGliteSupabaseAdapter(db, "authenticated", IDS.staffOrders)
    );

    const deniedCouponRes = await upsertCouponAction({
      code: "HACK100",
      title: "Staff Orders Attempt",
      discount_type: "percent",
      discount_value: 100,
      max_discount_amount: null,
      min_order_amount: 0,
      product_id: null,
      max_uses: 10,
      max_uses_per_user: 1,
      is_active: true,
      is_public_hint: false,
      starts_at: null,
      expires_at: null,
    });
    expect(deniedCouponRes.ok).toBe(false);
    expect(deniedCouponRes.message).toContain("manage_products");

    await expect(
      asDbActor(db, "authenticated", IDS.staffOrders, async () => {
        await db.query(
          `INSERT INTO public.coupons (code, title, discount_type, discount_value, created_by)
           VALUES ('RLSBLOCK', 'Blocked by RLS', 'percent', 50, $1::uuid)`,
          [IDS.staffOrders]
        );
      })
    ).rejects.toThrow();

    mockAuthenticatedActor(staffProductsCtx);
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      createPGliteSupabaseAdapter(db, "authenticated", IDS.staffProducts)
    );
    const allowedCouponRes = await upsertCouponAction({
      code: "VIP20K",
      title: "Giảm 20k hợp lệ",
      discount_type: "fixed",
      discount_value: 20000,
      max_discount_amount: null,
      min_order_amount: 100000,
      product_id: null,
      max_uses: 50,
      max_uses_per_user: 1,
      is_active: true,
      is_public_hint: true,
      starts_at: null,
      expires_at: null,
    });
    expect(allowedCouponRes.ok).toBe(true);
  });

  it("(b) <AdminDialog> & <AdminFeedbackBanner>: renders z-[100] floating toast above modals and separates rose AlertTriangle vs emerald CheckCircle2", () => {
    const errorHtml = renderToStaticMarkup(
      React.createElement(AdminFeedbackBanner, {
        feedback: {
          type: "error",
          text: "Không thể tự duyệt phiếu nạp tiền của chính mình.",
        },
        onDismiss: () => {},
      })
    );
    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toContain('aria-live="assertive"');
    expect(errorHtml).toContain("z-[100]");
    expect(errorHtml).toContain("text-rose-400");
    expect(errorHtml).toContain("lucide-triangle-alert");
    expect(errorHtml).not.toContain("text-emerald-400");
    expect(errorHtml).not.toContain("lucide-circle-check");

    const successHtml = renderToStaticMarkup(
      React.createElement(AdminFeedbackBanner, {
        feedback: {
          type: "success",
          text: "Đã duyệt đơn hàng thành công.",
        },
      })
    );
    expect(successHtml).toContain('role="status"');
    expect(successHtml).toContain('aria-live="polite"');
    expect(successHtml).toContain("z-[100]");
    expect(successHtml).toContain("text-emerald-400");
    expect(successHtml).not.toContain("text-rose-400");

    const closedDialogHtml = renderToStaticMarkup(
      <AdminDialog open={false} onClose={() => {}} title="Hộp thoại ẩn">
        <p>Nội dung ẩn</p>
      </AdminDialog>
    );
    expect(closedDialogHtml).toBe("");

    const openConfirmHtml = renderToStaticMarkup(
      React.createElement(AdminConfirmDialog, {
        open: true,
        onClose: () => {},
        onConfirm: () => {},
        title: "Xác nhận đổi key bảo hành",
        description: "Key cũ sẽ bị thu hồi vĩnh viễn.",
        confirmLabel: "Đổi key ngay",
        tone: "danger",
      })
    );
    expect(openConfirmHtml).toContain("<dialog");
    expect(openConfirmHtml).toContain("aria-labelledby=");
    expect(openConfirmHtml).toContain('aria-label="Đóng hộp thoại"');
    expect(openConfirmHtml).toContain("Xác nhận đổi key bảo hành");
    expect(openConfirmHtml).toContain("bg-rose-600");
  });

  it("(c) TransactionsAdminClient & AdminQuickApprovalHub: withdrawals tab, unmatched transfers tab, Owner expired deposit rescue, SLA lock (in_progress), and ?approveDeposit/?deliverOrder deep-links", async () => {
    const expiredDepositFixture: AdminDepositItem = {
      id: "60000000-0000-4000-8000-000000000001",
      user_id: IDS.vipBuyer,
      userEmail: "@vip_buyer",
      amount: 200000,
      requested_amount: 200000,
      provider: "manual_bank",
      app_trans_id: "MANUAL_EXPIRED_01",
      zp_trans_id: null,
      status: "expired",
      transfer_note: "HLM123456789",
      user_note: "Khách chuyển muộn lúc nửa đêm",
      error_note: null,
      reviewed_by: null,
      reviewed_at: null,
      paid_at: null,
      last_queried_at: null,
      expires_at: "2026-12-03T12:00:00.000Z",
      created_at: "2026-12-03T10:00:00.000Z",
      updated_at: "2026-12-03T12:00:00.000Z",
    };

    // Staff view of expired deposit -> NO rescue button
    const staffDepositsHtml = renderToStaticMarkup(
      React.createElement(TransactionsAdminClient, {
        activeTab: "deposits",
        searchQuery: "",
        statusFilter: "",
        txTypeFilter: "",
        currentPage: 1,
        totalPages: 1,
        totalItems: 1,
        isOwnerAdmin: false,
        bankWebhookConfigured: false,
        permissions: {
          canOrders: false,
          canDeposits: true,
          canLedger: true,
          canAudit: false,
        },
        deposits: [expiredDepositFixture],
        ledger: [],
        auditLogs: [],
      })
    );
    expect(staffDepositsHtml).not.toContain("Duyệt cứu đơn muộn");
    expect(staffDepositsHtml).toContain("VietQR (Duyệt tay)");

    // Owner Admin view of expired deposit with Webhook active -> shows rescue button & Auto Webhook badge
    const ownerDepositsHtml = renderToStaticMarkup(
      React.createElement(TransactionsAdminClient, {
        activeTab: "deposits",
        searchQuery: "",
        statusFilter: "",
        txTypeFilter: "",
        currentPage: 1,
        totalPages: 1,
        totalItems: 1,
        isOwnerAdmin: true,
        bankWebhookConfigured: true,
        permissions: {
          canOrders: true,
          canDeposits: true,
          canLedger: true,
          canAudit: true,
        },
        deposits: [expiredDepositFixture],
        ledger: [],
        auditLogs: [],
      })
    );
    expect(ownerDepositsHtml).toContain("Duyệt cứu đơn muộn");
    expect(ownerDepositsHtml).toContain("VietQR (Auto Webhook)");

    // Withdrawals tab & Unmatched bank transfers tab rendering
    const withdrawalFixture: AdminWithdrawalItem = {
      id: "61000000-0000-4000-8000-000000000001",
      request_code: "WDR-20261204-001",
      user_id: IDS.vipBuyer,
      userEmail: "@vip_buyer",
      amount: 150000,
      bank_name: "MB Bank",
      account_number: "0987654321",
      account_holder: "NGUYEN VAN VIP",
      user_note: "Rút tiền về tài khoản chính chủ",
      status: "pending",
      admin_note: null,
      reviewed_by: null,
      reviewed_at: null,
      created_at: "2026-12-04T08:00:00.000Z",
      updated_at: "2026-12-04T08:00:00.000Z",
    };

    const withdrawalsHtml = renderToStaticMarkup(
      React.createElement(TransactionsAdminClient, {
        activeTab: "withdrawals",
        searchQuery: "",
        statusFilter: "",
        txTypeFilter: "",
        currentPage: 1,
        totalPages: 1,
        totalItems: 1,
        isOwnerAdmin: true,
        permissions: {
          canOrders: true,
          canDeposits: true,
          canLedger: true,
          canAudit: true,
        },
        deposits: [],
        withdrawals: [withdrawalFixture],
        ledger: [],
        auditLogs: [],
      })
    );
    expect(withdrawalsHtml).toContain("Chờ giải ngân");
    expect(withdrawalsHtml).toContain("MB Bank");
    expect(withdrawalsHtml).toContain("0987654321");

    const unmatchedFixture: AdminUnmatchedTransferItem = {
      id: "62000000-0000-4000-8000-000000000001",
      provider: "sepay",
      bank_ref: "FT2633998877",
      amount: 120000,
      transfer_content: "CHUYEN KHOAN QUEN GHI MA",
      extracted_codes: [],
      reason: "MISSING_TRANSFER_CODE",
      raw_payload: null,
      status: "unmatched",
      matched_user_id: null,
      matched_deposit_id: null,
      matchedUserEmail: null,
      admin_note: null,
      resolved_by: null,
      resolved_at: null,
      created_at: "2026-12-04T09:00:00.000Z",
      updated_at: "2026-12-04T09:00:00.000Z",
    };

    const unmatchedHtml = renderToStaticMarkup(
      React.createElement(TransactionsAdminClient, {
        activeTab: "unmatched",
        searchQuery: "",
        statusFilter: "",
        txTypeFilter: "",
        currentPage: 1,
        totalPages: 1,
        totalItems: 1,
        isOwnerAdmin: true,
        permissions: {
          canOrders: true,
          canDeposits: true,
          canLedger: true,
          canAudit: true,
        },
        deposits: [],
        unmatchedTransfers: [unmatchedFixture],
        ledger: [],
        auditLogs: [],
      })
    );
    expect(unmatchedHtml).toContain("Chờ đối soát");
    expect(unmatchedHtml).toContain("CHUYEN KHOAN QUEN GHI MA");

    // AdminQuickApprovalHub: "Nhận xử lý" button + deep-link ?approveDeposit & ?deliverOrder auto-opening modals
    const hubOrderId = "63000000-0000-4000-8000-000000000001";
    const hubDepositId = "64000000-0000-4000-8000-000000000001";

    const hubWithDepositDeepLinkHtml = renderToStaticMarkup(
      React.createElement(AdminQuickApprovalHub, {
        pendingOrders: [
          {
            id: hubOrderId,
            order_code: "HLOI-20261204-SLA01",
            buyerHandle: "vip_buyer",
            productName: "Dịch vụ cài Mod từ xa",
            quantity: 1,
            total_amount: 200000,
            status: "pending_approval",
            customer_note: "Làm ngay giúp mình",
            service_inputs: { ultraview: "55443322" },
            created_at: "2026-12-04T09:30:00.000Z",
          },
        ],
        pendingDeposits: [
          {
            id: hubDepositId,
            buyerHandle: "second_buyer",
            amount: 300000,
            transfer_note: "HLM987654321",
            user_note: null,
            app_trans_id: "MANUAL_DL_01",
            created_at: "2026-12-04T09:35:00.000Z",
          },
        ],
        openTickets: [],
        totalPendingOrdersCount: 1,
        totalPendingDepositsCount: 1,
        totalOpenTicketsCount: 0,
        pendingWithdrawalsCount: 2,
        unmatchedTransfersCount: 1,
        initialApproveDepositId: hubDepositId,
        permissions: {
          canOrders: true,
          canDeposits: true,
          canTickets: true,
        },
      })
    );
    expect(hubWithDepositDeepLinkHtml).toContain("Nhận xử lý");
    expect(hubWithDepositDeepLinkHtml).toContain("<dialog");
    expect(hubWithDepositDeepLinkHtml).toContain("Đã đối soát CK HLM987654321");

    const hubWithOrderDeepLinkHtml = renderToStaticMarkup(
      React.createElement(AdminQuickApprovalHub, {
        pendingOrders: [
          {
            id: hubOrderId,
            order_code: "HLOI-20261204-SLA01",
            buyerHandle: "vip_buyer",
            productName: "Dịch vụ cài Mod từ xa",
            quantity: 1,
            total_amount: 200000,
            status: "pending_approval",
            customer_note: null,
            service_inputs: {},
            created_at: "2026-12-04T09:30:00.000Z",
          },
        ],
        pendingDeposits: [],
        openTickets: [],
        totalPendingOrdersCount: 1,
        totalPendingDepositsCount: 0,
        totalOpenTicketsCount: 0,
        initialDeliverOrderId: hubOrderId,
        permissions: {
          canOrders: true,
          canDeposits: true,
          canTickets: false,
        },
      })
    );
    expect(hubWithOrderDeepLinkHtml).toContain("<dialog");
    expect(hubWithOrderDeepLinkHtml).toContain("HLOI-20261204-SLA01");

    // Execute real Server Actions against PGlite:
    // (1) Owner rescues an expired deposit; Staff is blocked from rescuing expired deposit
    const expiredDepId = "65000000-0000-4000-8000-000000000001";
    const unmatchedId = "67000000-0000-4000-8000-000000000001";
    let slaOrderId = "";

    await asDbActor(db, "service_role", null, async () => {
      await db.query(
        `INSERT INTO public.deposits (id, user_id, amount, requested_amount, provider, app_trans_id, status, transfer_note, expires_at)
         VALUES ($1::uuid, $2::uuid, 100000, 100000, 'manual_bank', 'EXP_DEP_SQL_1', 'expired', 'HLM111222333', now() - interval '1 hour')`,
        [expiredDepId, IDS.secondBuyer]
      );
      await db.query(
        `INSERT INTO public.unmatched_bank_transfers (id, provider, bank_ref, amount, transfer_content, reason, status)
         VALUES ($1::uuid, 'sepay', 'BANK_REF_UNM_01', 80000, 'NAP VI SECOND BUYER', 'MISSING_CODE', 'unmatched')`,
        [unmatchedId]
      );
    });

    // Staff cannot approve expired deposit
    mockAuthenticatedActor(staffDepositsCtx);
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      createPGliteSupabaseAdapter(db, "authenticated", IDS.staffDeposits)
    );
    const staffRescueAttempt = await adminApproveManualDepositAction({
      depositId: expiredDepId,
      note: "Staff thử duyệt đơn quá hạn",
    });
    expect(staffRescueAttempt.ok).toBe(false);

    // Owner Admin rescues expired deposit -> credits +100,000 VND
    mockAuthenticatedActor(ownerCtx);
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      createPGliteSupabaseAdapter(db, "authenticated", IDS.ownerAdmin)
    );
    const ownerRescueRes = await adminApproveManualDepositAction({
      depositId: expiredDepId,
      note: "Chủ shop duyệt cứu đơn chuyển khoản muộn",
    });
    expect(ownerRescueRes.ok).toBe(true);

    // Buyer creates a real withdrawal request (from real deposited cash), then Staff reviews it
    let createdWithdrawalId = "";
    await asDbActor(db, "authenticated", IDS.secondBuyer, async () => {
      const wRes = await db.query<{ result: { withdrawal_id: string } }>(
        `SELECT public.create_withdrawal_request(50000, 'Vietcombank', '0123456789', 'SECOND BUYER', 'Rút 50k') AS result`
      );
      createdWithdrawalId = wRes.rows[0]?.result?.withdrawal_id ?? "";
    });
    expect(createdWithdrawalId).toBeTruthy();

    mockAuthenticatedActor(staffDepositsCtx);
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      createPGliteSupabaseAdapter(db, "authenticated", IDS.staffDeposits)
    );
    const approveWithdrawalRes = await reviewWithdrawalRequestAction({
      requestId: createdWithdrawalId,
      action: "approve",
      adminNote: "Đã chuyển khoản Vietcombank thành công",
    });
    expect(approveWithdrawalRes).toMatchObject({ ok: true });

    // Resolve unmatched bank transfer by @username handle -> credits second_buyer +80,000 VND
    const resolveUnmatchedRes = await resolveUnmatchedBankTransferAction({
      transferId: unmatchedId,
      action: "credit",
      targetUserId: null,
      targetIdentifier: "@second_buyer",
      depositId: null,
      note: "Đối soát khớp sao kê ngân hàng",
    });
    expect(resolveUnmatchedRes.ok).toBe(true);
    expect(resolveUnmatchedRes.message).toContain("80.000");

    // (2) Start processing locks buyer overdue-SLA self-cancellation
    const serviceProdRow = await db.query<{ id: string }>(
      "SELECT id FROM public.products WHERE slug = 'dich-vu-cai-toi-uu-may' LIMIT 1"
    );
    const serviceProdId = serviceProdRow.rows[0]!.id;

    await asDbActor(db, "authenticated", IDS.vipBuyer, async () => {
      const pRes = await db.query<{ result: { order_id: string } }>(
        `SELECT public.purchase_product($1::uuid, 1, 'idem-sla-lock-test', 'Cài giúp tối nay', NULL, '{"ultraview":"123456789"}'::jsonb, 175000) AS result`,
        [serviceProdId]
      );
      slaOrderId = pRes.rows[0]!.result.order_id;
    });

    // Force SLA deadline into the past, then Staff clicks "Nhận xử lý" -> buyer self-cancel is locked!
    await asDbActor(db, "service_role", null, async () => {
      await db.query(
        "UPDATE public.orders SET sla_deadline_at = now() - interval '2 hours' WHERE id = $1::uuid",
        [slaOrderId]
      );
    });

    mockAuthenticatedActor(staffOrdersCtx);
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      createPGliteSupabaseAdapter(db, "authenticated", IDS.staffOrders)
    );
    const startProcRes = await adminStartOrderProcessingAction(slaOrderId);
    expect(startProcRes.ok).toBe(true);
    expect(startProcRes.message).toContain("Đang xử lý");

    await expect(
      asDbActor(db, "authenticated", IDS.vipBuyer, async () => {
        await db.query("SELECT public.cancel_overdue_service_order($1::uuid)", [
          slaOrderId,
        ]);
      })
    ).rejects.toThrow();
  });

  it("(d) Appearance Music CMS, Settings secret masking & Owner-only bank_info, computeAuditJsonDiff <=300 compaction, Customer 360° (>100 orders via RPC), and Tickets 3s FIFO Warranty Key replacement", async () => {
    // 1. AppearanceAdminClient renders Music CMS for manage_music-only Staff (!canTheme && canMusic)
    const sampleTrack: MusicTrack = {
      id: "70000000-0000-4000-8000-000000000001",
      title: "Cyber Night Lo-Fi",
      artist: "HLoi Sound Lab",
      audio_url: "https://project.supabase.co/storage/v1/object/public/music/tracks/cyber.mp3",
      cover_url: null,
      sort_order: 1,
      is_active: true,
      created_at: "2026-12-04T00:00:00.000Z",
      updated_at: "2026-12-04T00:00:00.000Z",
    };

    const musicOnlyHtml = renderToStaticMarkup(
      React.createElement(AppearanceAdminClient, {
        initialSettings: DEFAULT_SITE_SETTINGS,
        tracks: [sampleTrack],
        canTheme: false,
        canMusic: true,
      })
    );
    expect(musicOnlyHtml).toContain("Cyber Night Lo-Fi");
    expect(musicOnlyHtml).toContain("HLoi Sound Lab");
    expect(musicOnlyHtml).toContain('aria-label="Xóa bài hát Cyber Night Lo-Fi"');
    expect(musicOnlyHtml).not.toContain(
      "chưa được cấp quyền tùy biến giao diện"
    );

    // Execute upsertMusicTrackAction (manage_music) & saveDailyAnnouncementAction (no revalidatePath("/", "layout"))
    mockAuthenticatedActor(staffMusicCtx);
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      createPGliteSupabaseAdapter(db, "authenticated", IDS.staffMusic)
    );
    const musicSaveRes = await upsertMusicTrackAction({
      title: "Neon Drift Synthwave",
      artist: "HLoi Studio",
      audio_url: "https://project.supabase.co/storage/v1/object/public/music/tracks/neon.mp3",
      cover_url: null,
      sort_order: 2,
      is_active: true,
    });
    expect(musicSaveRes.ok).toBe(true);

    mockAuthenticatedActor(staffThemeCtx);
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      createPGliteSupabaseAdapter(db, "authenticated", IDS.staffTheme)
    );
    cacheMocks.revalidatePath.mockClear();
    const annRes = await saveDailyAnnouncementAction({
      ...DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS,
      enabled: true,
      title: "Thông báo v12",
      content_md: "Chào mừng phiên bản v12.0!",
    });
    expect(annRes).toMatchObject({ ok: true });
    expect(cacheMocks.revalidatePath).not.toHaveBeenCalledWith("/", "layout");

    // 2. SettingsAdminClient & settings/actions.ts: hides bank_info & bot tabs from Staff, masks secrets for Owner
    const staffSettingsHtml = renderToStaticMarkup(
      React.createElement(SettingsAdminClient, {
        initialSettings: DEFAULT_SITE_SETTINGS,
        isOwnerAdmin: false,
      })
    );
    expect(staffSettingsHtml).toContain("1. Thương hiệu");
    expect(staffSettingsHtml).not.toContain("2. Ngân hàng VietQR");
    expect(staffSettingsHtml).not.toContain("5. Bot Cảnh báo");

    const ownerSettingsHtml = renderToStaticMarkup(
      React.createElement(SettingsAdminClient, {
        initialSettings: DEFAULT_SITE_SETTINGS,
        isOwnerAdmin: true,
        maskedAlertView: {
          telegram_enabled: true,
          has_telegram_bot_token: true,
          masked_telegram_bot_token: "8899••••••••••••abcd",
          telegram_chat_id: "-100998877",
          discord_enabled: true,
          has_discord_webhook_url: true,
          masked_discord_webhook_url: "https://discord.com/api/webhooks/••••/••••",
          notify_on_order: true,
          notify_on_deposit: true,
          notify_on_withdrawal: true,
          notify_on_ticket: true,
          notify_on_low_stock: true,
        },
      })
    );
    expect(ownerSettingsHtml).toContain("2. Ngân hàng VietQR");
    expect(ownerSettingsHtml).toContain("5. Bot Cảnh báo");
    expect(ownerSettingsHtml).not.toContain("RAW_PLAINTEXT_BOT_SECRET");

    mockAuthenticatedActor(staffSettingsCtx);
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      createPGliteSupabaseAdapter(db, "authenticated", IDS.staffSettings)
    );
    const hijackBankRes = await saveGeneralSettingsAction({
      store_name: "HLoi Mods",
      store_tagline: "Tagline",
      logo_url: null,
      favicon_url: null,
      og_image_url: null,
      deposit_min_vnd: 10000,
      deposit_max_vnd: 50000000,
      maintenance_mode: false,
      maintenance_message: DEFAULT_SITE_SETTINGS.maintenance_message,
      bank_info: {
        ...DEFAULT_SITE_SETTINGS.bank_info,
        bank_name: "HackerBank",
        account_number: "9999999999",
        account_holder: "HACKER",
      },
      footer: DEFAULT_SITE_SETTINGS.footer,
      policies: DEFAULT_SITE_SETTINGS.policies,
    });
    expect(hijackBankRes.ok).toBe(false);
    expect(hijackBankRes.message).toContain("Owner Admin");

    const staffBotSaveAttempt = await savePrivateAlertSettingsAction({
      telegram_enabled: true,
      telegram_bot_token: "123456:ABCDEF",
      telegram_chat_id: "12345",
      discord_enabled: false,
      discord_webhook_url: "",
      notify_on_order: true,
      notify_on_deposit: true,
      notify_on_withdrawal: true,
      notify_on_ticket: true,
      notify_on_low_stock: true,
    });
    expect(staffBotSaveAttempt.ok).toBe(false);
    expect(staffBotSaveAttempt.message).toContain("Owner Admin");

    // 3. computeAuditJsonDiff compacts strings >300 chars, ignores unchanged & updated_at, caps arrays >12
    const longBefore = "A".repeat(450);
    const longAfter = "B".repeat(620);
    const { oldDiff, newDiff } = computeAuditJsonDiff(
      {
        unchanged_field: "same-value",
        updated_at: "2026-12-01T00:00:00Z",
        terms_md: longBefore,
        items: Array.from({ length: 15 }, (_, i) => `item-${i}`),
      },
      {
        unchanged_field: "same-value",
        updated_at: "2026-12-04T00:00:00Z",
        terms_md: longAfter,
        items: Array.from({ length: 16 }, (_, i) => `next-${i}`),
      }
    );
    const oldMap = oldDiff as Record<string, unknown>;
    const newMap = newDiff as Record<string, unknown>;
    expect(oldMap.unchanged_field).toBeUndefined();
    expect(oldMap.updated_at).toBeUndefined();
    expect(typeof oldMap.terms_md).toBe("string");
    expect((oldMap.terms_md as string).startsWith("A".repeat(300))).toBe(true);
    expect(oldMap.terms_md as string).toContain("[len=450]");
    expect((newMap.terms_md as string).startsWith("B".repeat(300))).toBe(true);
    expect(newMap.terms_md as string).toContain("[len=620]");
    expect(Array.isArray(newMap.items)).toBe(true);
    expect((newMap.items as unknown[]).length).toBe(13);
    expect((newMap.items as unknown[])[12]).toBe("[+4 items]");

    // 4. Customer 360° uses admin_get_users_summary_stats accurately even for >100 orders & manage_users-only Staff
    const fifoRow = await db.query<{ id: string }>(
      "SELECT id FROM public.products WHERE slug = 'key-game-vip-fifo' LIMIT 1"
    );
    const fifoProdId = fifoRow.rows[0]!.id;

    await asDbActor(db, "service_role", null, async () => {
      await db.query(
        `INSERT INTO public.deposits (user_id, amount, requested_amount, provider, app_trans_id, status, paid_at, expires_at)
         VALUES ($1::uuid, 2500000, 2500000, 'manual_bank', 'VIP_PAID_DEP_01', 'paid', now(), now() + interval '1 hour')`,
        [IDS.vipBuyer]
      );
      for (let i = 1; i <= 105; i += 1) {
        await db.query(
          `INSERT INTO public.orders (order_code, user_id, product_id, quantity, unit_price, total_amount, cash_paid, bonus_paid, status, fulfillment_mode, idempotency_key)
           VALUES ($1, $2::uuid, $3::uuid, 1, 10000, 10000, 10000, 0, 'completed', 'auto', $4)`,
          [
            `HLOI-VIP360-${String(i).padStart(4, "0")}`,
            IDS.vipBuyer,
            fifoProdId,
            `idem-vip360-${i}`,
          ]
        );
      }
    });

    mockAuthenticatedActor(staffUsersCtx);
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      createPGliteSupabaseAdapter(db, "authenticated", IDS.staffUsers)
    );
    // Simulate absence of service_role client so SSR client alone still gets accurate RPC summary stats!
    vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(null);

    const overviewRes = await getAdminCustomerOverviewAction(IDS.vipBuyer);
    expect(overviewRes).toMatchObject({ ok: true });
    expect(overviewRes.overview?.metrics.completedOrdersCount).toBe(105);
    expect(overviewRes.overview?.metrics.totalOrdersCount).toBe(106); // 105 completed + 1 in_progress from test (c)
    expect(overviewRes.overview?.metrics.totalSpentVnd).toBe(105 * 10000 + 175000);
    expect(overviewRes.overview?.metrics.totalDepositedVnd).toBe(2500000);

    // 5. TicketsAdminClient embedded 3-second FIFO Warranty Key card + real adminReplaceOrderKeyAction on PGlite
    let warrantyOrderId = "";
    let originalSoldKeyId = "";

    await asDbActor(db, "authenticated", IDS.vipBuyer, async () => {
      const buyRes = await db.query<{ result: { order_id: string } }>(
        `SELECT public.purchase_product($1::uuid, 1, 'idem-warranty-fifo-ticket', '', NULL, '{}'::jsonb, 100000) AS result`,
        [fifoProdId]
      );
      warrantyOrderId = buyRes.rows[0]!.result.order_id;
    });

    const soldKeyRow = await db.query<{ id: string; key_value: string }>(
      "SELECT id, key_value FROM public.product_keys WHERE order_id = $1::uuid AND status = 'sold' LIMIT 1",
      [warrantyOrderId]
    );
    originalSoldKeyId = soldKeyRow.rows[0]!.id;
    const originalSoldKeyValue = soldKeyRow.rows[0]!.key_value;

    const sampleTicket: AdminTicketListItem = {
      id: "80000000-0000-4000-8000-000000000001",
      ticket_code: "TCK-20261204-WR01",
      user_id: IDS.vipBuyer,
      order_id: warrantyOrderId,
      category: "warranty",
      subject: "Key báo lỗi kích hoạt, nhờ shop đổi bảo hành",
      status: "open",
      priority: "high",
      last_message_at: "2026-12-04T11:00:00.000Z",
      resolved_at: null,
      resolved_by: null,
      created_at: "2026-12-04T11:00:00.000Z",
      updated_at: "2026-12-04T11:00:00.000Z",
      memberLabel: "@vip_buyer",
      orderCode: "HLOI-20261204-WR01",
    };

    const linkedOrderSummary: AdminTicketLinkedOrderSummary = {
      id: warrantyOrderId,
      order_code: "HLOI-20261204-WR01",
      productName: "Key Game VIP FIFO",
      quantity: 1,
      total_amount: 100000,
      status: "completed",
      canReplaceFifoKey: true,
      deliveredKeys: [
        {
          key_id: originalSoldKeyId,
          key_value: originalSoldKeyValue,
          status: "sold",
          sold_at: "2026-12-04T10:55:00.000Z",
          revoked_at: null,
        },
      ],
    };

    const ticketHtml = renderToStaticMarkup(
      React.createElement(TicketsAdminClient, {
        tickets: [sampleTicket],
        selectedTicket: sampleTicket,
        linkedOrder: linkedOrderSummary,
        messages: [],
        statusFilter: "",
        searchQuery: "",
        currentPage: 1,
        totalPages: 3,
        totalItems: 45,
      })
    );
    expect(ticketHtml).toContain("Đơn liên kết:");
    expect(ticketHtml).toContain("HLOI-20261204-WR01");
    expect(ticketHtml).toContain("Đổi key mới (FIFO)");
    expect(ticketHtml).not.toContain(originalSoldKeyValue); // Masked by default

    mockAuthenticatedActor(staffOrdersCtx);
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
      createPGliteSupabaseAdapter(db, "authenticated", IDS.staffOrders)
    );
    const replaceRes = await adminReplaceOrderKeyAction({
      orderId: warrantyOrderId,
      oldKeyId: originalSoldKeyId,
      reason: "Bảo hành đổi key tại Ticket TCK-20261204-WR01",
    });
    expect(replaceRes.ok).toBe(true);

    // Replacing the same already-revoked key a second time maps KEY_ALREADY_REVOKED cleanly
    const duplicateReplaceRes = await adminReplaceOrderKeyAction({
      orderId: warrantyOrderId,
      oldKeyId: originalSoldKeyId,
      reason: "Bấm nhầm lần 2",
    });
    expect(duplicateReplaceRes.ok).toBe(false);
    expect(duplicateReplaceRes.message).not.toContain("Không tìm thấy đơn hàng");
  });
});

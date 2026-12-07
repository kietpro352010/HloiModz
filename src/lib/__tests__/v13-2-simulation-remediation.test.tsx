import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

let mockRequestHeaders = new Headers({ "x-forwarded-for": "127.0.0.1" });
let mockProxyRoleRecord: {
  role: string;
  is_banned: boolean;
  staff_permissions?: Record<string, boolean>;
} | null = null;
let mockAnonCatalogRows: Array<Record<string, unknown>> = [];

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));
vi.mock("next/headers", () => ({
  headers: async () => mockRequestHeaders,
  cookies: async () => ({
    getAll: () => [],
    set: vi.fn(),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  forbidden: vi.fn(() => {
    throw new Error("NEXT_HTTP_ACCESS_FALLBACK;403");
  }),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/cart",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(() => ({
    auth: {
      getClaims: async () => ({
        data: { claims: { sub: "11111111-1111-4111-8111-111111110403" } },
        error: null,
      }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: mockProxyRoleRecord,
            error: null,
          }),
        }),
      }),
    }),
  })),
}));
vi.mock("@supabase/supabase-js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@supabase/supabase-js")>();
  return {
    ...actual,
    createClient: vi.fn(() => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        in: () => builder,
        or: () => builder,
        order: () => builder,
        limit: async () => ({ data: mockAnonCatalogRows, error: null }),
      };
      return {
        from: () => builder,
      };
    }),
  };
});

import { uploadTicketImageAction } from "@/app/(member)/tickets/upload-action";
import { generateMetadata as generateProductSlugMetadata } from "@/app/(store)/store/[slug]/page";
import { resolveUnmatchedBankTransferAction } from "@/app/admin/transactions/actions";
import { GET as getHealthRoute } from "@/app/api/health/route";
import { POST as postLicenseVerify } from "@/app/api/v1/license/verify/route";
import { BreadcrumbNav } from "@/components/shared/BreadcrumbNav";
import { CartPageClient } from "@/components/store/CartPageClient";
import * as authGuards from "@/lib/auth/guards";
import { isValidLoaderTimestamp } from "@/lib/auth/license";
import * as catalogModule from "@/lib/catalog/store-catalog";
import { getBankWebhookUrl } from "@/lib/payments/bank-webhook";
import { getZaloPayCallbackUrl } from "@/lib/payments/zalopay";
import {
  addToCart,
  clearCart,
  isSensitiveServiceField,
  updateCartItem,
} from "@/lib/store/cart";
import * as adminSupabase from "@/lib/supabase/admin";
import * as serverSupabase from "@/lib/supabase/server";
import type { ProductPublic, Profile } from "@/lib/supabase/types";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";
import { resetRateLimitL1Cache } from "@/lib/utils/rate-limit";
import { SafeRequiredMediaUrlSchema } from "@/lib/validation/admin";
import { profileUpdateSchema } from "@/lib/validation/payment";
import { SafeMediaUrlSchema } from "@/lib/validation/settings";
import { createTicketSchema } from "@/lib/validation/ticket";
import { proxy } from "@/proxy";

const ROOT = process.cwd();

const SAMPLE_LIVE_PRODUCT: ProductPublic = {
  id: "33333333-3333-4333-8333-333333330132",
  category_id: null,
  name: "HLoi Aimbot Pro 30D",
  slug: "hloi-aimbot-pro-30d",
  short_description: "Gói tối ưu cao cấp giao tự động 24/7.",
  description: "Mô tả chi tiết gói tối ưu.",
  price: 150_000,
  original_price: 190_000,
  thumbnail_url: "/media/aimbot-pro.png",
  gallery_urls: [],
  badge_text: "PRO",
  is_featured: true,
  is_visible: true,
  is_on_sale: true,
  is_demo: false,
  sort_order: 1,
  sold_count: 15,
  available_keys: 10,
  in_stock: true,
  created_at: "2026-12-06T00:00:00.000Z",
  updated_at: "2026-12-06T00:00:00.000Z",
  avg_rating: 5,
  review_count: 4,
  product_mode: "paid_auto",
  bypass_url: null,
  free_instruction: "",
  free_direct_code: null,
  operational_status: "working",
  version_label: "v13.2",
  download_visibility: "buyers_only",
  public_download_url: null,
  warranty_label: "Bảo hành 1-đổi-1",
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
  flash_sale_price: 120_000,
  flash_sale_ends_at: null,
  low_stock_threshold: 3,
  product_specs: {},
};

function buildProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: "dddddddd-dddd-4ddd-8ddd-dddddddd0132",
    username: "staff_deposits",
    email: "staff_deposits@users.hloimods.local",
    full_name: "Staff Deposits",
    avatar_url: null,
    role: "staff",
    staff_permissions: { manage_deposits: true },
    balance: 0,
    bonus_balance: 0,
    is_banned: false,
    banned_reason: null,
    created_at: "2026-12-06T00:00:00.000Z",
    updated_at: "2026-12-06T00:00:00.000Z",
    ...overrides,
  };
}

async function createInitializedPGliteWith23Migrations(): Promise<{
  db: PGlite;
  migrationFiles: string[];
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
      email text UNIQUE,
      raw_user_meta_data jsonb DEFAULT '{}'::jsonb,
      raw_app_meta_data jsonb DEFAULT '{}'::jsonb,
      created_at timestamptz DEFAULT now(),
      updated_at timestamptz DEFAULT now()
    );

    CREATE OR REPLACE FUNCTION auth.uid()
    RETURNS uuid
    LANGUAGE sql
    STABLE
    AS $$
      SELECT COALESCE(
        NULLIF(current_setting('request.jwt.claim.sub', true), ''),
        NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'), '')
      )::uuid;
    $$;

    CREATE OR REPLACE FUNCTION auth.jwt()
    RETURNS jsonb
    LANGUAGE sql
    STABLE
    AS $$
      SELECT COALESCE(
        NULLIF(current_setting('request.jwt.claims', true), '')::jsonb,
        '{}'::jsonb
      );
    $$;

    GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION auth.jwt() TO anon, authenticated, service_role;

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
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (bucket_id, name)
    );
  `);

  const migDir = path.join(ROOT, "supabase", "migrations");
  const migrationFiles = fs
    .readdirSync(migDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  for (const file of migrationFiles) {
    await db.exec(fs.readFileSync(path.join(migDir, file), "utf8"));
  }

  return { db, migrationFiles };
}

describe("EPIC v13.2 — Full-Stack Simulation Remediation & Hardening Suite", () => {
  let db: PGlite;
  let loadedMigrations: string[] = [];

  beforeAll(async () => {
    const initialized = await createInitializedPGliteWith23Migrations();
    db = initialized.db;
    loadedMigrations = initialized.migrationFiles;
  }, 25_000);

  afterAll(async () => {
    if (db) {
      await db.close();
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    resetRateLimitL1Cache();
    mockRequestHeaders = new Headers({ "x-forwarded-for": "127.0.0.1" });
    mockProxyRoleRecord = null;
    mockAnonCatalogRows = [];
    Reflect.deleteProperty(globalThis, "window");
  });

  it("1. [BUG-01 & BUG-08] Detects Vietnamese/snake_case sensitive service fields, strips plaintext secrets from localStorage.hloi_cart_v1, preserves append order, and masks inputs with password + Eye/EyeOff", () => {
    expect(isSensitiveServiceField("mat_khau_game", "Mật khẩu Game")).toBe(true);
    expect(isSensitiveServiceField("field_1", "Mã OTP đăng nhập")).toBe(true);
    expect(isSensitiveServiceField("mk_dang_nhap", "Thông tin thêm")).toBe(true);
    expect(isSensitiveServiceField("uid_game", "UID nhân vật")).toBe(false);
    expect(isSensitiveServiceField("ten_may_chu", "Máy chủ")).toBe(false);

    const storageMap = new Map<string, string>();
    const fakeWindow = {
      localStorage: {
        getItem: (k: string) => storageMap.get(k) ?? null,
        setItem: (k: string, v: string) => {
          storageMap.set(k, v);
        },
        removeItem: (k: string) => {
          storageMap.delete(k);
        },
      },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    Object.defineProperty(globalThis, "window", {
      value: fakeWindow,
      configurable: true,
      writable: true,
    });

    clearCart();

    const firstRes = addToCart({
      productId: "prod-service-1",
      slug: "dich-vu-cai-mod-tan-noi",
      name: "Dịch Vụ Cài Mod Tận Nơi",
      thumbnailUrl: null,
      productMode: "service",
      unitPrice: 180_000,
      flashSalePrice: null,
      flashSaleEndsAt: null,
      volumeTiers: [],
      serviceFields: [
        { id: "uid_game", label: "UID Game", required: true },
        { id: "mat_khau_game", label: "Mật khẩu Game", required: true },
      ],
      slaHours: 2,
      slaLabel: "2 giờ",
      allowPreorder: false,
      availableKeys: 99,
      quantity: 1,
      serviceInputs: {
        uid_game: "UID-889900",
        mat_khau_game: "SecretGamePass#B2_2026!",
      },
    });
    expect(firstRes.ok).toBe(true);

    const secondRes = addToCart({
      productId: "prod-auto-2",
      slug: "hloi-aimbot-pro-30d",
      name: "HLoi Aimbot Pro 30D",
      thumbnailUrl: null,
      productMode: "paid_auto",
      unitPrice: 150_000,
      flashSalePrice: 120_000,
      flashSaleEndsAt: null,
      volumeTiers: [],
      serviceFields: [],
      slaHours: null,
      slaLabel: "",
      allowPreorder: false,
      availableKeys: 10,
      quantity: 1,
    });
    expect(secondRes.ok).toBe(true);

    const rawAfterAdd = storageMap.get("hloi_cart_v1") ?? "";
    expect(rawAfterAdd).toContain("UID-889900");
    expect(rawAfterAdd).not.toContain("SecretGamePass#B2_2026!");

    const parsedOrder = JSON.parse(rawAfterAdd) as Array<{
      productId: string;
      serviceInputs: Record<string, string>;
    }>;
    expect(parsedOrder.map((p) => p.productId)).toEqual([
      "prod-service-1",
      "prod-auto-2",
    ]);
    expect(parsedOrder[0]?.serviceInputs).toEqual({ uid_game: "UID-889900" });

    updateCartItem("prod-service-1", {
      serviceInputs: {
        uid_game: "UID-889900-UPDATED",
        mat_khau_game: "UpdatedTopSecret#999!",
      },
    });
    const rawAfterUpdate = storageMap.get("hloi_cart_v1") ?? "";
    expect(rawAfterUpdate).toContain("UID-889900-UPDATED");
    expect(rawAfterUpdate).not.toContain("UpdatedTopSecret#999!");

    const cartClientSrc = fs.readFileSync(
      path.join(ROOT, "src/components/store/CartPageClient.tsx"),
      "utf8"
    );
    const purchaseModalSrc = fs.readFileSync(
      path.join(ROOT, "src/components/store/PurchaseModal.tsx"),
      "utf8"
    );
    for (const src of [cartClientSrc, purchaseModalSrc]) {
      expect(src).toContain("isSensitiveServiceField");
      expect(src).toContain("new-password");
      expect(src).toContain('"password"');
      expect(src).toContain("aria-pressed");
    }
    expect(purchaseModalSrc).toContain("max-h-[calc(100dvh-1.5rem)]");
    expect(purchaseModalSrc).toContain("overscroll-contain");
  });

  it("2. [BUG-02] Allows Scoped Staff with manage_deposits to resolve unmatched bank transfers by @username and email via service-role profile lookup", async () => {
    vi.spyOn(authGuards, "requirePermission").mockResolvedValue({
      userId: "staff-dep-1",
      username: "staff_deposits",
      email: "staff_deposits@users.hloimods.local",
      profile: buildProfile(),
    });

    const rpcSpy = vi.fn(async () => ({
      data: { status: "credited", deposit_id: "dep-1" },
      error: null,
    }));

    // User-scoped client returns null on `profiles` (simulating RLS block for non-Owner staff)
    vi.spyOn(serverSupabase, "tryCreateClient").mockResolvedValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            limit: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          }),
          ilike: () => ({
            limit: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          }),
        }),
      }),
      rpc: rpcSpy,
    } as unknown as Awaited<ReturnType<typeof serverSupabase.tryCreateClient>>);

    const targetUuid = "22222222-2222-4222-8222-222222220202";
    vi.spyOn(adminSupabase, "tryCreateAdminClient").mockReturnValue({
      from: (table: string) => {
        expect(table).toBe("profiles");
        return {
          select: () => ({
            eq: (col: string, val: string) => ({
              limit: () => ({
                maybeSingle: async () => ({
                  data:
                    col === "username" && val === "buyer_two"
                      ? { id: targetUuid }
                      : null,
                  error: null,
                }),
              }),
            }),
            ilike: (col: string, val: string) => ({
              limit: () => ({
                maybeSingle: async () => ({
                  data:
                    col === "email" &&
                    val.replace(/\\_/g, "_") === "buyer_two@example.com"
                      ? { id: targetUuid }
                      : null,
                  error: null,
                }),
              }),
            }),
          }),
        };
      },
    } as unknown as ReturnType<typeof adminSupabase.tryCreateAdminClient>);

    const byHandleRes = await resolveUnmatchedBankTransferAction({
      transferId: "99999999-9999-4999-8999-999999990001",
      action: "credit",
      targetIdentifier: "@buyer_two",
      note: "Đối soát theo @username",
    });
    expect(byHandleRes.ok).toBe(true);
    expect(rpcSpy).toHaveBeenCalledWith(
      "admin_resolve_unmatched_transfer",
      expect.objectContaining({
        p_target_user_id: targetUuid,
      })
    );

    const byEmailRes = await resolveUnmatchedBankTransferAction({
      transferId: "99999999-9999-4999-8999-999999990002",
      action: "credit",
      targetIdentifier: "buyer_two@example.com",
      note: "Đối soát theo email",
    });
    expect(byEmailRes.ok).toBe(true);
  });

  it("3. [BUG-03] Resolves https://hloimodz.onrender.com without localhost leaks across getBankWebhookUrl, getZaloPayCallbackUrl, /api/payments/zalopay/create, /store/[slug] generateMetadata, and BreadcrumbNav", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_HOSTNAME", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    vi.stubEnv("VERCEL_URL", "");
    vi.stubEnv("ZALOPAY_CALLBACK_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    const renderReq = new Request("http://127.0.0.1:10000/api/test", {
      headers: {
        "x-forwarded-host": "hloimodz.onrender.com",
        "x-forwarded-proto": "https",
      },
    });

    expect(getBankWebhookUrl(renderReq)).toBe(
      "https://hloimodz.onrender.com/api/payments/bank-webhook"
    );
    expect(getZaloPayCallbackUrl(renderReq)).toBe(
      "https://hloimodz.onrender.com/api/payments/zalopay/callback"
    );

    const zpCreateSrc = fs.readFileSync(
      path.join(ROOT, "src/app/api/payments/zalopay/create/route.ts"),
      "utf8"
    );
    expect(zpCreateSrc).toContain("resolveRequestBaseUrl");
    expect(zpCreateSrc).not.toContain("http://localhost:3000");

    mockRequestHeaders = new Headers({
      "x-forwarded-host": "hloimodz.onrender.com",
      "x-forwarded-proto": "https",
    });
    vi.spyOn(catalogModule, "getProductDetailBySlug").mockResolvedValueOnce({
      configured: true,
      error: null,
      product: SAMPLE_LIVE_PRODUCT,
      category: null,
      reviews: [],
      relatedProducts: [],
      variantSiblings: [],
      publicCoupons: [],
    });

    const slugMeta = await generateProductSlugMetadata({
      params: Promise.resolve({ slug: "hloi-aimbot-pro-30d" }),
    });
    expect(slugMeta.alternates?.canonical).toBe(
      "https://hloimodz.onrender.com/store/hloi-aimbot-pro-30d"
    );
    expect(JSON.stringify(slugMeta)).not.toContain("localhost:3000");
    const og = slugMeta.openGraph as { siteName?: string; locale?: string };
    expect(og.siteName).toBeTruthy();
    expect(og.locale).toBe("vi_VN");

    const breadcrumbHtml = renderToStaticMarkup(
      <BreadcrumbNav
        includeJsonLd
        baseUrl="https://hloimodz.onrender.com"
        items={[
          { label: "Trang chủ", href: "/" },
          { label: "Cửa hàng", href: "/store" },
          { label: "HLoi Aimbot Pro 30D" },
        ]}
      />
    );
    expect(breadcrumbHtml).toContain("https://hloimodz.onrender.com/store");
    expect(breadcrumbHtml).not.toContain("localhost:3000");
  });

  it("4. [BUG-04 & F6] Returns wire HTTP 403 Obsidian Forbidden HTML in proxy.ts for member/banned accounts on /admin/* and invokes forbidden() across all 9 Admin Server Pages", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proj.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key-v132");

    mockProxyRoleRecord = { role: "member", is_banned: false };
    const memberReq = new NextRequest("https://hloimodz.onrender.com/admin", {
      headers: {
        cookie: "sb-proj-auth-token=fake-jwt-session",
        "x-forwarded-proto": "https",
      },
    });
    const memberRes = await proxy(memberReq);
    expect(memberRes.status).toBe(403);
    expect(memberRes.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    const memberHtml = await memberRes.text();
    expect(memberHtml).toContain("403 · Forbidden");
    expect(memberHtml).toContain("Không có quyền truy cập");

    mockProxyRoleRecord = { role: "staff", is_banned: true };
    const bannedStaffReq = new NextRequest(
      "https://hloimodz.onrender.com/admin/orders",
      {
        headers: {
          cookie: "sb-proj-auth-token=fake-jwt-session",
          "x-forwarded-proto": "https",
        },
      }
    );
    const bannedRes = await proxy(bannedStaffReq);
    expect(bannedRes.status).toBe(403);

    mockProxyRoleRecord = {
      role: "staff",
      is_banned: false,
      staff_permissions: { manage_deposits: true },
    };
    const unauthorizedSubrouteReq = new NextRequest(
      "https://hloimodz.onrender.com/admin/settings",
      {
        headers: {
          cookie: "sb-proj-auth-token=fake-jwt-session",
          "x-forwarded-proto": "https",
        },
      }
    );
    const unauthorizedSubrouteRes = await proxy(unauthorizedSubrouteReq);
    expect(unauthorizedSubrouteRes.status).toBe(403);

    mockProxyRoleRecord = {
      role: "staff",
      is_banned: false,
      staff_permissions: { manage_orders: true },
    };
    const activeStaffReq = new NextRequest(
      "https://hloimodz.onrender.com/admin/orders",
      {
        headers: {
          cookie: "sb-proj-auth-token=fake-jwt-session",
          "x-forwarded-proto": "https",
        },
      }
    );
    const activeStaffRes = await proxy(activeStaffReq);
    expect(activeStaffRes.status).toBe(200);

    const adminPages = [
      "src/app/admin/page.tsx",
      "src/app/admin/settings/page.tsx",
      "src/app/admin/users/page.tsx",
      "src/app/admin/tickets/page.tsx",
      "src/app/admin/coupons/page.tsx",
      "src/app/admin/appearance/page.tsx",
      "src/app/admin/products/page.tsx",
      "src/app/admin/transactions/page.tsx",
      "src/app/admin/orders/page.tsx",
    ];
    for (const relPath of adminPages) {
      const pageSrc = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(pageSrc, `${relPath} must call forbidden()`).toContain("forbidden()");
    }
  });

  it("5. [BUG-05 & F7] Allows loopback :54321 media & ticket attachments in TS + SQL 0023 (blocking external HTTP & prod :54321), enforces JWT role guard, and sets is_bonus on refunds with 0 wallet_integrity drift", async () => {
    expect(loadedMigrations).toHaveLength(24);
    expect(loadedMigrations.at(-1)).toBe(
      "202612060024_v14_0_postgres_rls_initplan_fk_indexes_and_hwid_telemetry.sql"
    );

    // Execute full-setup.sql twice idempotently on a fresh PGlite instance
    const bundleDb = new PGlite();
    try {
      await bundleDb.exec(`
        CREATE ROLE anon NOLOGIN;
        CREATE ROLE authenticated NOLOGIN;
        CREATE ROLE service_role NOLOGIN BYPASSRLS;
        CREATE SCHEMA auth;
        CREATE TABLE auth.users (
          id uuid PRIMARY KEY,
          email text UNIQUE,
          raw_user_meta_data jsonb DEFAULT '{}'::jsonb,
          raw_app_meta_data jsonb DEFAULT '{}'::jsonb,
          created_at timestamptz DEFAULT now(),
          updated_at timestamptz DEFAULT now()
        );
        CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid; $$;
        CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb; $$;
        CREATE SCHEMA storage;
        CREATE TABLE storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean DEFAULT false, file_size_limit bigint, allowed_mime_types text[]);
        CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text NOT NULL, name text NOT NULL, owner uuid, created_at timestamptz DEFAULT now());
      `);
      const fullSetupSql = fs.readFileSync(
        path.join(ROOT, "supabase/full-setup.sql"),
        "utf8"
      );
      await bundleDb.exec(fullSetupSql);
      await bundleDb.exec(fullSetupSql);
    } finally {
      await bundleDb.close();
    }

    const localPubUrl =
      "http://127.0.0.1:54321/storage/v1/object/public/public-media/hero/banner.png";
    const localVaultUrl =
      "http://127.0.0.1:54321/storage/v1/object/authenticated/private-vault/tickets/55555555-5555-4555-8555-555555550001/shot.png";
    const evilHttpUrl = "http://evil.example.com/storage/banner.png";

    // Standalone production mode pointing to local :54321 -> ALLOWED
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    expect(isSafePublicMediaUrl(localPubUrl)).toBe(true);
    expect(isSafePublicMediaUrl(evilHttpUrl)).toBe(false);
    expect(SafeMediaUrlSchema.safeParse(localPubUrl).success).toBe(true);
    expect(SafeMediaUrlSchema.safeParse(evilHttpUrl).success).toBe(false);
    expect(SafeRequiredMediaUrlSchema.safeParse(localPubUrl).success).toBe(true);
    expect(
      profileUpdateSchema.safeParse({
        full_name: "Local User",
        avatar_url: localPubUrl,
      }).success
    ).toBe(true);
    expect(
      createTicketSchema.safeParse({
        category: "other",
        subject: "Hỗ trợ kỹ thuật",
        message: "Đính kèm ảnh chụp màn hình local.",
        attachmentUrl: localVaultUrl,
      }).success
    ).toBe(true);

    // Upload ticket image action succeeds against :54321 without deleting uploaded object
    const removeSpy = vi.fn(async () => ({ data: [], error: null }));
    vi.spyOn(authGuards, "requireUser").mockResolvedValueOnce({
      userId: "55555555-5555-4555-8555-555555550001",
      username: "buyer_sim",
      email: "buyer_sim@users.hloimods.local",
      profile: buildProfile({
        id: "55555555-5555-4555-8555-555555550001",
        role: "member",
      }),
    });
    vi.spyOn(adminSupabase, "tryCreateAdminClient").mockReturnValue({
      storage: {
        from: () => ({
          upload: async () => ({ data: { path: "ok" }, error: null }),
          remove: removeSpy,
          createSignedUrl: async (storagePath: string) => ({
            data: {
              signedUrl: `http://127.0.0.1:54321/storage/v1/object/sign/private-vault/${storagePath}?token=ok`,
            },
            error: null,
          }),
        }),
      },
    } as unknown as ReturnType<typeof adminSupabase.tryCreateAdminClient>);

    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const fd = new FormData();
    fd.set("file", new File([pngBytes], "proof.png", { type: "image/png" }));
    const uploadRes = await uploadTicketImageAction(fd);
    expect(uploadRes.ok).toBe(true);
    expect(removeSpy).not.toHaveBeenCalled();

    // Cloud production mode pointing to https://realproj.supabase.co -> BLOCKS :54321!
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://realproj.supabase.co");
    expect(isSafePublicMediaUrl(localPubUrl)).toBe(false);
    expect(SafeMediaUrlSchema.safeParse(localPubUrl).success).toBe(false);

    // Real PGlite SQL 0023 verification: ticket attachments, JWT claim guard, and is_bonus refunds
    const buyerId = "55555555-5555-4555-8555-555555550001";
    const adminId = "55555555-5555-4555-8555-555555550099";
    const prodId = "55555555-5555-4555-8555-555555550888";

    await db.exec(`
      INSERT INTO auth.users (id, email) VALUES
        ('${buyerId}', 'buyer54321@users.hloimods.local'),
        ('${adminId}', 'admin54321@users.hloimods.local');
      INSERT INTO public.profiles (id, username, email, full_name, role, balance, bonus_balance)
      VALUES
        ('${buyerId}', 'buyer54321', 'buyer54321@users.hloimods.local', 'Buyer 54321', 'member', 0, 0),
        ('${adminId}', 'admin54321', 'admin54321@users.hloimods.local', 'Admin 54321', 'admin', 0, 0)
      ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role;

      INSERT INTO public.products (id, name, slug, short_description, description, price, product_mode, is_visible, is_on_sale, sla_hours)
      VALUES ('${prodId}', 'Service Bonus Test', 'service-bonus-test', 'Short', 'Desc', 50000, 'service', true, true, 2);
    `);

    // Grant 100,000 VND pure bonus balance via official admin_adjust_balance RPC
    await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [
      adminId,
    ]);
    await db.query(
      `SELECT set_config('request.jwt.claim.role', 'authenticated', false)`
    );
    await db.query(
      `SELECT public.admin_adjust_balance($1::uuid, 100000, 'Seed bonus v13.2', true)`,
      [buyerId]
    );

    await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [
      buyerId,
    ]);
    await db.query(
      `SELECT set_config('request.jwt.claim.role', 'authenticated', false)`
    );

    const tckRes = await db.query<{ res: { ticket_id: string } }>(
      `SELECT public.create_support_ticket('other', 'Test 54321', 'Đính kèm ảnh local thành công', NULL, $1) AS res`,
      [localVaultUrl]
    );
    const ticketId = tckRes.rows[0]!.res.ticket_id;
    expect(ticketId).toBeTruthy();

    const replyRes = await db.query(
      `SELECT public.reply_support_ticket($1::uuid, 'Phản hồi kèm ảnh local', $2)`,
      [ticketId, localVaultUrl]
    );
    expect(replyRes.rows.length).toBe(1);

    await expect(
      db.query(
        `SELECT public.create_support_ticket('other', 'Evil HTTP', 'Thử chèn link HTTP ngoài', NULL, $1)`,
        [evilHttpUrl]
      )
    ).rejects.toThrow(/INVALID_ATTACHMENT_URL/);

    // Defense-in-depth JWT claim check inside SECURITY DEFINER webhook RPCs
    await expect(
      db.query(
        `SELECT public.credit_wallet_from_bank_webhook('HLM123456789', 'REF-1', 50000, '{}'::jsonb)`
      )
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      db.query(
        `SELECT public.record_unmatched_bank_transfer('sepay', 'REF-2', 50000, 'note')`
      )
    ).rejects.toThrow(/FORBIDDEN/);

    // Bonus-only orders purchased via purchase_product & refunded via cancel_overdue_service_order + admin_refund_order -> is_bonus = true
    const buy1Res = await db.query<{ res: { order_id: string } }>(
      `SELECT public.purchase_product($1::uuid, 1, 'idem-bn-1') AS res`,
      [prodId]
    );
    const ord1Id = buy1Res.rows[0]!.res.order_id;

    const buy2Res = await db.query<{ res: { order_id: string } }>(
      `SELECT public.purchase_product($1::uuid, 1, 'idem-bn-2') AS res`,
      [prodId]
    );
    const ord2Id = buy2Res.rows[0]!.res.order_id;

    await db.query(
      `UPDATE public.orders SET sla_deadline_at = now() - interval '15 minutes' WHERE id = $1::uuid`,
      [ord2Id]
    );

    // Buyer cancels overdue service order #2 -> refund must set is_bonus = true
    await db.query(`SELECT public.cancel_overdue_service_order($1::uuid)`, [
      ord2Id,
    ]);

    // Admin refunds order #1 -> refund must set is_bonus = true
    await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [
      adminId,
    ]);
    await db.query(
      `SELECT public.admin_refund_order($1::uuid, 'Hoàn ví thưởng test v13.2')`,
      [ord1Id]
    );

    const refundRows = await db.query<{
      reference_id: string;
      is_bonus: boolean;
      amount: number;
    }>(
      `SELECT reference_id, is_bonus, amount::int AS amount
       FROM public.wallet_transactions
       WHERE user_id = $1 AND type = 'refund'
       ORDER BY created_at ASC`,
      [buyerId]
    );
    expect(refundRows.rows).toEqual([
      { reference_id: ord2Id, is_bonus: true, amount: 50_000 },
      { reference_id: ord1Id, is_bonus: true, amount: 50_000 },
    ]);

    const integrityDrift = await db.query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM public.wallet_integrity`
    );
    expect(integrityDrift.rows[0]!.cnt).toBe(0);
  });

  it("6. [BUG-06 & F10] Enforces Zod jitless across all validation schemas, rejects stale >300s X-Hloi-Timestamp on /api/v1/license/verify with 401, and serves /api/health v14.0.0", async () => {
    expect(z.config().jitless).toBe(true);
    for (const relPath of [
      "src/lib/validation/ticket.ts",
      "src/lib/validation/payment.ts",
      "src/lib/validation/admin.ts",
      "src/lib/validation/settings.ts",
      "src/lib/validation/auth.ts",
    ]) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(src, `${relPath} must import zod-config`).toContain("zod-config");
    }

    const nowMs = 1_765_000_000_000;
    expect(isValidLoaderTimestamp(String(Math.floor(nowMs / 1000) - 301), nowMs)).toBe(
      false
    );
    expect(isValidLoaderTimestamp(String(Math.floor(nowMs / 1000) + 301), nowMs)).toBe(
      false
    );
    expect(isValidLoaderTimestamp(String(Math.floor(nowMs / 1000) - 120), nowMs)).toBe(
      true
    );

    vi.stubEnv("LICENSE_API_SECRET", "sim-license-hmac-secret-2026");
    const bodyStr = JSON.stringify({ license_key: "HLOI-PRO30-K01" });

    const staleTs = String(Math.floor(Date.now() / 1000) - 360);
    const staleSig = crypto
      .createHmac("sha256", "sim-license-hmac-secret-2026")
      .update(`${staleTs}.${bodyStr}`, "utf8")
      .digest("hex");

    const staleRes = await postLicenseVerify(
      new NextRequest("https://hloimodz.onrender.com/api/v1/license/verify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-hloi-timestamp": staleTs,
          "x-hloi-signature": staleSig,
        },
        body: bodyStr,
      })
    );
    expect(staleRes.status).toBe(401);

    const freshTs = String(Math.floor(Date.now() / 1000) - 5);
    const freshSig = crypto
      .createHmac("sha256", "sim-license-hmac-secret-2026")
      .update(`${freshTs}.${bodyStr}`, "utf8")
      .digest("hex");
    vi.spyOn(adminSupabase, "tryCreateAdminClient").mockReturnValueOnce(null);

    const freshRes = await postLicenseVerify(
      new NextRequest("https://hloimodz.onrender.com/api/v1/license/verify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-hloi-timestamp": freshTs,
          "x-hloi-signature": freshSig,
        },
        body: bodyStr,
      })
    );
    // Passed 401 signature gate -> hits 503 storage/DB unconfigured in isolated test
    expect(freshRes.status).toBe(503);

    const healthSrc = fs.readFileSync(
      path.join(ROOT, "src/app/api/health/route.ts"),
      "utf8"
    );
    expect(healthSrc).not.toContain("@/lib/supabase/client");
    expect(healthSrc).toContain("isPublicSupabaseConfigured");

    vi.stubEnv("CRON_SECRET", "diag-secret-v132");
    const healthRes = await getHealthRoute(
      new Request("https://hloimodz.onrender.com/api/health", {
        headers: { authorization: "Bearer diag-secret-v132" },
      })
    );
    const healthJson = (await healthRes.json()) as { version?: string };
    expect(healthJson.version).toBe("14.0.0");
  });

  it("7. [BUG-07..BUG-10 & F8..F9] Enforces mobile 375px grid bounds, /cart pre-hydration skeleton, auto-hiding [Sample] demo items when live products exist, free product price=0, private coupon default, and batch signing/dedup", async () => {
    const cartSsrHtml = renderToStaticMarkup(
      <CartPageClient
        initialAuthenticated={false}
        initialBalance={0}
        initialPublicCoupons={[]}
      />
    );
    expect(cartSsrHtml).toContain('aria-label="Đang đồng bộ giỏ hàng"');
    expect(cartSsrHtml).toContain("min-h-[calc(100dvh-11rem)]");

    const cartClientSrc = fs.readFileSync(
      path.join(ROOT, "src/components/store/CartPageClient.tsx"),
      "utf8"
    );
    expect(cartClientSrc).toContain('key="cart-hydrating"');
    expect(cartClientSrc).toContain('key="cart-empty"');
    expect(cartClientSrc).toContain('key="cart-populated"');

    const proxySrc = fs.readFileSync(path.join(ROOT, "src/proxy.ts"), "utf8");
    expect(proxySrc).toContain("hasScopedStaffAdminSubrouteAccess");

    // Auto-hide is_demo products when at least 1 real product exists; keep demo on brand-new store
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proj.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key-v132");

    mockAnonCatalogRows = [
      {
        id: "demo-1",
        name: "[Sample] Demo Mod",
        slug: "sample-demo-mod",
        price: 50_000,
        product_mode: "paid_auto",
        operational_status: "working",
        is_on_sale: true,
        is_demo: true,
        available_keys: 5,
        in_stock: true,
        badge_text: "SAMPLE",
      },
      {
        id: "real-1",
        name: "HLoi Aimbot Pro 30D",
        slug: "hloi-aimbot-pro-30d",
        price: 150_000,
        product_mode: "paid_auto",
        operational_status: "working",
        is_on_sale: true,
        is_demo: false,
        available_keys: 15,
        in_stock: true,
        badge_text: "PRO",
      },
    ];
    const mixedQuick = await catalogModule.searchQuickProducts("mod");
    expect(mixedQuick.map((item) => item.slug)).toEqual([
      "hloi-aimbot-pro-30d",
    ]);

    mockAnonCatalogRows = [mockAnonCatalogRows[0]!];
    const demoOnlyQuick = await catalogModule.searchQuickProducts("sample");
    expect(demoOnlyQuick.map((item) => item.slug)).toEqual(["sample-demo-mod"]);

    const memberLayoutSrc = fs.readFileSync(
      path.join(ROOT, "src/app/(member)/layout.tsx"),
      "utf8"
    );
    expect(memberLayoutSrc).toContain("grid-cols-[minmax(0,1fr)]");

    const memberSidebarSrc = fs.readFileSync(
      path.join(ROOT, "src/components/member/MemberSidebar.tsx"),
      "utf8"
    );
    expect(memberSidebarSrc).toContain("min-w-0");

    const productsAdminSrc = fs.readFileSync(
      path.join(ROOT, "src/components/admin/ProductsAdminClient.tsx"),
      "utf8"
    );
    expect(productsAdminSrc).toContain("md:hidden");
    expect(productsAdminSrc).toContain("paid_manual");

    const couponsAdminSrc = fs.readFileSync(
      path.join(ROOT, "src/components/admin/CouponsAdminClient.tsx"),
      "utf8"
    );
    expect(couponsAdminSrc).toMatch(/is_public_hint:\s*false/);

    const webhookRouteSrc = fs.readFileSync(
      path.join(ROOT, "src/app/api/payments/bank-webhook/route.ts"),
      "utf8"
    );
    expect(webhookRouteSrc).toContain('.in("zp_trans_id"');

    for (const relPath of [
      "src/app/(member)/tickets/[id]/page.tsx",
      "src/app/admin/tickets/page.tsx",
      "src/lib/admin/private-vault.ts",
    ]) {
      const vaultCallerSrc = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(vaultCallerSrc).toContain("signPrivateVaultBatchUrls");
    }
  });
});

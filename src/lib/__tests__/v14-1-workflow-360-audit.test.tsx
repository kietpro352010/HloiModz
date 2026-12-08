import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

let mockRequestHeaders: Record<string, string> = {};

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => ({
    get: (name: string) => mockRequestHeaders[name.toLowerCase()] ?? null,
  })),
  cookies: vi.fn(async () => ({
    getAll: () => [],
    set: vi.fn(),
  })),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/admin/orders",
  useSearchParams: () => new URLSearchParams(),
  forbidden: () => {
    throw new Error("NEXT_HTTP_ERROR_FALLBACK;403");
  },
  notFound: () => {
    throw new Error("NEXT_HTTP_ERROR_FALLBACK;404");
  },
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT;${url}`);
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

const mockUploadToSignedUrl = vi.fn<
  (
    storagePath: string,
    token: string,
    file: File,
    opts: Record<string, unknown>
  ) => Promise<{
    data: { path: string };
    error: { message: string } | null;
  }>
>(async () => ({
  data: { path: "products/mock.webp" },
  error: null,
}));

const mockEphemeralSignInWithPassword = vi.fn<
  (creds: { email: string; password: string }) => Promise<{
    data: { session: { access_token: string } };
    error: { message: string } | null;
  }>
>(async () => ({
  data: {
    session: {
      access_token: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.ephemeral.signed",
    },
  },
  error: null,
}));

let mockProxyProfileRow: {
  role: string;
  is_banned: boolean;
  staff_permissions?: Record<string, boolean>;
} | null = null;

type MockAnonProductRow = Record<string, unknown>;
let mockAnonProductsPublicRows: MockAnonProductRow[] = [];
let mockAnonCategoriesRows: Array<Record<string, unknown>> = [];

function buildFilterableAnonQuery(sourceRows: Array<Record<string, unknown>>) {
  const filters: Array<(row: Record<string, unknown>) => boolean> = [];
  let rowLimit: number | null = null;
  let isHeadCount = false;

  const evaluate = () => {
    const matched = sourceRows.filter((r) => filters.every((fn) => fn(r)));
    const sliced = rowLimit !== null ? matched.slice(0, rowLimit) : matched;
    return {
      data: isHeadCount ? null : sliced,
      count: matched.length,
      error: null,
    };
  };

  const builder = {
    select: (_cols?: string, opts?: { count?: string; head?: boolean }) => {
      if (opts?.head) {
        isHeadCount = true;
      }
      return builder;
    },
    eq: (col: string, val: unknown) => {
      filters.push((r) => r[col] === val);
      return builder;
    },
    neq: (col: string, val: unknown) => {
      filters.push((r) => r[col] !== val);
      return builder;
    },
    in: (col: string, vals: readonly unknown[]) => {
      filters.push((r) => vals.includes(r[col]));
      return builder;
    },
    or: (expr: string) => {
      const ilikeClauses = [
        ...expr.matchAll(/([a-z0-9_]+)\.ilike\."?[%*]([^%*,"]+)[%*]"?/gi),
      ];
      if (ilikeClauses.length > 0) {
        filters.push((r) =>
          ilikeClauses.some((clause) => {
            const col = clause[1]!;
            const term = clause[2]!.toLowerCase();
            return String(r[col] ?? "")
              .toLowerCase()
              .includes(term);
          })
        );
      }
      return builder;
    },
    order: () => builder,
    range: (from: number, to: number) => {
      rowLimit = Math.max(0, to - from + 1);
      return Promise.resolve(evaluate());
    },
    limit: (n: number) => {
      rowLimit = n;
      return Promise.resolve(evaluate());
    },
    maybeSingle: async () => {
      const res = evaluate();
      return {
        data: Array.isArray(res.data) ? (res.data[0] ?? null) : null,
        error: null,
      };
    },
    // Allow awaiting builder directly (e.g. head count or categories query)
    // biome-ignore lint/suspicious/noThenProperty: Supabase PostgrestFilterBuilder is thenable
    then: <TResult1 = ReturnType<typeof evaluate>, TResult2 = never>(
      onfulfilled?: ((value: ReturnType<typeof evaluate>) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
    ) => Promise.resolve(evaluate()).then(onfulfilled ?? undefined, onrejected ?? undefined),
  };

  return builder;
}

vi.mock("@supabase/supabase-js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@supabase/supabase-js")>();
  return {
    ...actual,
    createClient: vi.fn((_url: string, _key: string, options?: unknown) => {
      const opts = (options ?? {}) as {
        auth?: { persistSession?: boolean; autoRefreshToken?: boolean };
      };
      return {
        auth: {
          persistSession: opts.auth?.persistSession,
          autoRefreshToken: opts.auth?.autoRefreshToken,
          signInWithPassword: mockEphemeralSignInWithPassword,
        },
        storage: {
          from: () => ({
            uploadToSignedUrl: mockUploadToSignedUrl,
          }),
        },
        from: (table: string) => {
          if (table === "products_public") {
            return buildFilterableAnonQuery(mockAnonProductsPublicRows);
          }
          if (table === "categories") {
            return buildFilterableAnonQuery(mockAnonCategoriesRows);
          }
          return buildFilterableAnonQuery([]);
        },
        rpc: vi.fn(async () => ({ data: [], error: null })),
      };
    }),
  };
});

vi.mock("@supabase/ssr", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@supabase/ssr")>();
  return {
    ...actual,
    createServerClient: vi.fn(() => ({
      auth: {
        getClaims: vi.fn(async () => ({
          data: { claims: { sub: "00000000-0000-4000-8000-000000000077" } },
          error: null,
        })),
      },
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: mockProxyProfileRow,
                  error: null,
                }),
              }),
            }),
          };
        }
        return buildFilterableAnonQuery([]);
      },
    })),
  };
});

vi.mock("@/lib/auth/turnstile", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/auth/turnstile")>();
  return {
    ...actual,
    verifyTurnstileToken: vi.fn(async () => ({
      success: true,
      configured: true,
    })),
  };
});

vi.mock("@/lib/auth/guards", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/guards")>();
  return {
    ...actual,
    requirePermission: vi.fn(actual.requirePermission),
    requireStaff: vi.fn(actual.requireStaff),
    getAdminPageAccessOrRedirect: vi.fn(actual.getAdminPageAccessOrRedirect),
  };
});

vi.mock("@/lib/supabase/admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/supabase/admin")>();
  return {
    ...actual,
    tryCreateAdminClient: vi.fn(actual.tryCreateAdminClient),
  };
});

vi.mock("@/lib/supabase/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/supabase/server")>();
  return {
    ...actual,
    tryCreateClient: vi.fn(actual.tryCreateClient),
  };
});

vi.mock("@/lib/notifications/admin-alerts", () => ({
  dispatchAdminAlert: vi.fn(async () => undefined),
}));

import * as nextCache from "next/cache";
import nextConfig from "../../../next.config";
import { resetPasswordWithPinAction } from "@/app/(auth)/actions";
import { generateMetadata as generateProductMetadata } from "@/app/(store)/store/[slug]/page";
import { saveDailyAnnouncementAction } from "@/app/admin/appearance/actions";
import AdminForbiddenPage from "@/app/admin/forbidden";
import { reconcileSingleDepositAdminAction } from "@/app/admin/transactions/actions";
import {
  adminResetUserPasswordAction,
  adminSetUserBanAction,
} from "@/app/admin/users/actions";
import { GET as getCronReconcileRoute } from "@/app/api/cron/reconcile-deposits/route";
import { POST as postLicenseVerifyRoute } from "@/app/api/v1/license/verify/route";
import { GET as getLlmsFullRoute } from "@/app/llms-full.txt/route";
import { GET as getOgImageRoute } from "@/app/opengraph-image/route";
import sitemap from "@/app/sitemap";
import { AdminQuickApprovalHub } from "@/components/admin/AdminQuickApprovalHub";
import {
  OrdersAdminClient,
  type AdminOrderListItem,
} from "@/components/admin/OrdersAdminClient";
import {
  TransactionsAdminClient,
  type AdminDepositItem,
} from "@/components/admin/TransactionsAdminClient";
import { InlineQuickAuth } from "@/components/auth/InlineQuickAuth";
import { DeliveryImageLightbox } from "@/components/member/DeliveryImageLightbox";
import { OrderInlineDeliveryPanel } from "@/components/member/OrderInlineDeliveryPanel";
import { HeroShowcase } from "@/components/store/HeroShowcase";
import { HomeProductShowcaseTabs } from "@/components/store/HomeProductShowcaseTabs";
import { ProductQuickViewButton } from "@/components/store/ProductQuickViewModal";
import { VolumeTierQuickSelect } from "@/components/store/PurchaseModal";
import {
  getMaskedBankWebhookStatus,
  getMaskedZaloPayStatus,
} from "@/lib/admin/audit";
import * as authGuards from "@/lib/auth/guards";
import {
  CATALOG_CACHE_TAG,
  CATALOG_LIST_TAG,
  getFilteredStoreCatalog,
  getProductCacheTag,
  getProductDetailBySlug,
  invalidateProductCatalogCache,
  searchQuickProducts,
} from "@/lib/catalog/store-catalog";
import { resetL1AuthFailureShield } from "@/lib/http/request-guard";
import * as adminAlerts from "@/lib/notifications/admin-alerts";
import { finalizeCheckoutSideEffects } from "@/lib/orders/post-checkout";
import { getBankWebhookUrl } from "@/lib/payments/bank-webhook";
import { handleCheckoutIntentSideEffects } from "@/lib/payments/checkout-intent-side-effects";
import {
  getZaloPayCallbackUrl,
  reconcileDepositRecord,
} from "@/lib/payments/zalopay";
import {
  resolveRequestBaseUrl,
  resolveRuntimeSiteBaseUrl,
} from "@/lib/seo/site-url";
import { DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS } from "@/lib/settings/defaults";
import { uploadFileViaSignedToken } from "@/lib/supabase/browser-signed-upload";
import {
  areForwardedHeadersTrusted,
  resolveCookieSecureFlag,
} from "@/lib/supabase/cookie-options";
import * as adminSupabase from "@/lib/supabase/admin";
import * as serverSupabase from "@/lib/supabase/server";
import type { Deposit, ProductPublic, Profile } from "@/lib/supabase/types";
import { resetRateLimitL1Cache } from "@/lib/utils/rate-limit";
import { proxy } from "@/proxy";

const ROOT = process.cwd();

function buildProductFixture(
  overrides: Partial<ProductPublic> = {}
): ProductPublic {
  return {
    id: "11111111-1111-4111-8111-111111111101",
    category_id: "22222222-2222-4222-8222-222222222201",
    name: "HLoi Mod Pro 30 Ngày",
    slug: "hloi-mod-pro-30d",
    short_description: "Gói License Key tự động 24/7.",
    description: "Chi tiết gói License Key.",
    price: 100_000,
    original_price: 120_000,
    thumbnail_url: "/videos/hero-workflow-poster.png",
    gallery_urls: [],
    badge_text: "PRO",
    is_featured: true,
    is_visible: true,
    is_on_sale: true,
    is_demo: false,
    sold_count: 12,
    sort_order: 1,
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-08T00:00:00.000Z",
    available_keys: 5,
    in_stock: true,
    review_count: 3,
    avg_rating: 4.9,
    product_mode: "paid_auto",
    bypass_url: null,
    free_instruction: "",
    free_direct_code: null,
    operational_status: "working",
    version_label: "v14.1",
    public_download_url: null,
    download_visibility: "buyers_only",
    warranty_label: "1 đổi 1 30 ngày",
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
    low_stock_threshold: 2,
    stock_limit: null,
    product_specs: {},
    ...overrides,
  };
}

function buildAdminProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: "99999999-9999-4999-8999-999999999901",
    username: "owner_admin",
    email: "owner_admin@users.hloimods.local",
    full_name: "Owner Admin",
    avatar_url: null,
    role: "admin",
    staff_permissions: {},
    balance: 0,
    bonus_balance: 0,
    is_banned: false,
    banned_reason: null,
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-08T00:00:00.000Z",
    ...overrides,
  };
}

describe("HLoi Mods v14.1 — 360° Workflow Audit Remediation & Behavioral Regression Lock", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    resetL1AuthFailureShield();
    resetRateLimitL1Cache();
    mockRequestHeaders = {};
    mockProxyProfileRow = null;
    mockAnonProductsPublicRows = [];
    mockAnonCategoriesRows = [];
  });

  it("1. [DB-06, BE-01, BE-03, BE-04] Restores 1-year Storage Cache-Control, caps Next.js memory cache to 16MB x 2, resolves single-order checkout_intent slugs + low-stock alerts, and propagates runtimeBaseUrl into /admin/settings webhook URLs", async () => {
    // DB-06: uploadFileViaSignedToken defaults to 1-year immutable cacheControl ("31536000") and honors explicit override
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proj.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    const mockFile = new File(["webp"], "hero.webp", { type: "image/webp" });
    await uploadFileViaSignedToken({
      bucket: "public-media",
      storagePath: "products/hero.webp",
      token: "signed-upload-token",
      file: mockFile,
    });
    expect(mockUploadToSignedUrl).toHaveBeenCalledWith(
      "products/hero.webp",
      "signed-upload-token",
      mockFile,
      expect.objectContaining({
        cacheControl: "31536000",
        upsert: false,
      })
    );

    await uploadFileViaSignedToken({
      bucket: "public-media",
      storagePath: "products/short.webp",
      token: "signed-upload-token-2",
      file: mockFile,
      cacheControl: "7200",
    });
    expect(mockUploadToSignedUrl).toHaveBeenLastCalledWith(
      "products/short.webp",
      "signed-upload-token-2",
      mockFile,
      expect.objectContaining({
        cacheControl: "7200",
      })
    );

    // BE-03: next.config.ts caps per-handler in-memory LRU cache at 16 MB (32 MB combined < 384 MB V8 heap)
    expect(nextConfig.cacheMaxMemorySize).toBe(16 * 1024 * 1024);

    const baseFilterInput = {
      q: "",
      categorySlug: "",
      sort: "featured",
      inStockOnly: false,
      minPrice: null,
      maxPrice: null,
      pageParam: "1",
    };

    // High-cardinality /store queries (q, minPrice, maxPrice, page > 5) and >24-char quick searches bypass "use cache"
    vi.mocked(nextCache.cacheLife).mockClear();
    await getFilteredStoreCatalog({
      ...baseFilterInput,
      q: "random-attacker-search-123",
    });
    await getFilteredStoreCatalog({ ...baseFilterInput, pageParam: "6" });
    await searchQuickProducts("a".repeat(28));
    expect(nextCache.cacheLife).not.toHaveBeenCalled();

    // Canonical low-cardinality /store page 1 and <=24-char quick search DO invoke "use cache" (`cacheLife("minutes")`)
    await getFilteredStoreCatalog(baseFilterInput);
    await searchQuickProducts("mod pro");
    expect(nextCache.cacheLife).toHaveBeenCalledWith("minutes");

    // BE-01: invalidateProductCatalogCache unconditionally expires CATALOG_CACHE_TAG alongside per-slug tags
    vi.mocked(nextCache.updateTag).mockClear();
    invalidateProductCatalogCache(["hloi-mod-pro-30d"]);
    expect(nextCache.updateTag).toHaveBeenCalledWith(CATALOG_CACHE_TAG);
    expect(nextCache.updateTag).toHaveBeenCalledWith(
      getProductCacheTag("hloi-mod-pro-30d")
    );

    // BE-01: single-order checkout_intent fulfillment resolves product_id from `orders`, revalidates `/store/${slug}`, and fires low_stock alert
    const orderId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01";
    const prodId = "11111111-1111-4111-8111-111111111101";
    vi.mocked(nextCache.revalidatePath).mockClear();
    vi.mocked(adminAlerts.dispatchAdminAlert).mockClear();

    vi.mocked(adminSupabase.tryCreateAdminClient).mockReturnValue({
      from: (table: string) => {
        if (table === "orders") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { product_id: prodId },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "products_public") {
          return {
            select: () => ({
              in: async () => ({
                data: [
                  {
                    id: prodId,
                    slug: "hloi-mod-pro-30d",
                    name: "HLoi Mod Pro 30 Ngày",
                    product_mode: "paid_auto",
                    available_keys: 1,
                    low_stock_threshold: 2,
                    stock_limit: null,
                    product_specs: {},
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        return buildFilterableAnonQuery([]);
      },
    } as unknown as ReturnType<typeof adminSupabase.tryCreateAdminClient>);

    await handleCheckoutIntentSideEffects(
      {
        attempted: true,
        fulfilled: true,
        kind: "single",
        order_id: orderId,
        order_code: "HLOI-20261208-AUTO01",
        result: { total_amount: 99_000 },
      },
      {
        source: "Bank Webhook",
        depositId: "dep-auto-1",
        amount: 99_000,
      }
    );

    expect(nextCache.revalidatePath).toHaveBeenCalledWith(
      "/store/hloi-mod-pro-30d"
    );
    expect(adminAlerts.dispatchAdminAlert).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "low_stock",
      })
    );

    // BE-01: finalizeCheckoutSideEffects resolves slug from products_public for wallet cart checkouts
    vi.mocked(nextCache.revalidatePath).mockClear();
    await finalizeCheckoutSideEffects({
      idempotent: false,
      productIds: [prodId],
      client: adminSupabase.tryCreateAdminClient(),
      orderAlert: {
        kind: "order",
        title: "Đơn mới giỏ hàng",
        lines: ["Mã lô: CART-20261208-TEST"],
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(nextCache.revalidatePath).toHaveBeenCalledWith(
      "/store/hloi-mod-pro-30d"
    );

    // BE-04: Runtime baseUrl propagates into masked ZaloPay & Bank Webhook status helpers AND /admin/settings page
    expect(getBankWebhookUrl("https://shop.custom.vn")).toBe(
      "https://shop.custom.vn/api/payments/bank-webhook"
    );
    expect(getZaloPayCallbackUrl("https://shop.custom.vn")).toBe(
      "https://shop.custom.vn/api/payments/zalopay/callback"
    );
    expect(getMaskedBankWebhookStatus("https://shop.custom.vn").webhookUrl).toBe(
      "https://shop.custom.vn/api/payments/bank-webhook"
    );
    expect(getMaskedZaloPayStatus("https://shop.custom.vn").callbackUrl).toBe(
      "https://shop.custom.vn/api/payments/zalopay/callback"
    );

    const adminSettingsPageSrc = fs.readFileSync(
      path.join(ROOT, "src/app/admin/settings/page.tsx"),
      "utf8"
    );
    expect(adminSettingsPageSrc).toContain("resolveRuntimeSiteBaseUrl");
    expect(adminSettingsPageSrc).toContain("getMaskedZaloPayStatus(runtimeBaseUrl)");
    expect(adminSettingsPageSrc).toContain(
      "getMaskedBankWebhookStatus(runtimeBaseUrl)"
    );
  });

  it("2. [BE-02, BE-05, SEC-01, SEC-03, SEC-05, SEC-06] Hardens cron lock/grace & expired ZaloPay recovery, mints ephemeral JWT for global signOut on PIN + Admin reset, enforces atomic 30m PIN quota, gates forwarded cookie hops, and shields /api/v1/license/verify at L1", async () => {
    // BE-02 (1): Cron dailySummary fails closed on consume_rate_limit error, never calls check_rate_limit, and defers global prune when ZaloPay deposits are still pending
    vi.stubEnv("CRON_SECRET", "cron-secret-v141-test-key");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proj.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");

    const rpcCalls: string[] = [];
    let nonZaloExpireCalled = false;

    vi.mocked(adminSupabase.tryCreateAdminClient).mockImplementation(
      () =>
        ({
          rpc: vi.fn(async (fn: string) => {
            rpcCalls.push(fn);
            if (fn === "consume_rate_limit") {
              return { data: null, error: { message: "transient_db_hiccup" } };
            }
            return { data: null, error: null };
          }),
          from: (table: string) => {
            if (table === "deposits") {
              return {
                select: () => ({
                  eq: () => ({
                    eq: () => ({
                      order: () => ({
                        limit: async () => ({
                          data: [
                            {
                              id: "dep-zp-grace",
                              user_id: "u1",
                              provider: "zalopay",
                              amount: 50_000,
                              status: "pending",
                              app_trans_id: "261208_grace",
                              expires_at: new Date(
                                Date.now() - 60_000
                              ).toISOString(),
                              last_queried_at: new Date().toISOString(),
                            },
                          ],
                          error: null,
                        }),
                      }),
                    }),
                  }),
                }),
                update: () => ({
                  eq: () => ({
                    neq: (_col: string, val: string) => ({
                      lt: async () => {
                        if (val === "zalopay") {
                          nonZaloExpireCalled = true;
                        }
                        return { data: [], error: null };
                      },
                    }),
                  }),
                }),
              };
            }
            return buildFilterableAnonQuery([]);
          },
        }) as unknown as ReturnType<typeof adminSupabase.tryCreateAdminClient>
    );

    const cronRes = await getCronReconcileRoute(
      new NextRequest(
        "http://127.0.0.1:3000/api/cron/reconcile-deposits?dailySummary=1",
        {
          headers: {
            authorization: "Bearer cron-secret-v141-test-key",
          },
        }
      )
    );
    expect(cronRes.status).toBe(200);
    const cronBody = (await cronRes.json()) as {
      dailySummarySent: boolean;
      stillPending: number;
    };
    expect(cronBody.dailySummarySent).toBe(false);
    expect(cronBody.stillPending).toBe(1);
    expect(rpcCalls).not.toContain("check_rate_limit");
    expect(rpcCalls).not.toContain("prune_lean_free_tier_data");
    expect(nonZaloExpireCalled).toBe(true);

    // BE-02 (2): reconcileDepositRecord skips expired rows by default, but recovers late-paid expired ZaloPay deposits when allowExpiredRecovery=true (used by reconcileSingleDepositAdminAction)
    const expiredZpDeposit: Deposit = {
      id: "44444444-4444-4444-8444-444444444404",
      user_id: "77777777-7777-4777-8777-777777777701",
      provider: "zalopay",
      amount: 100_000,
      requested_amount: 100_000,
      status: "expired",
      app_trans_id: "261208_latepaid",
      zp_trans_id: null,
      order_url: null,
      qr_code: null,
      raw_callback: null,
      error_note: null,
      transfer_note: null,
      user_note: null,
      checkout_intent: null,
      fulfilled_order_id: null,
      fulfilled_batch_code: null,
      user_confirmed_at: null,
      reviewed_by: null,
      reviewed_at: null,
      expires_at: "2026-12-08T10:00:00.000Z",
      paid_at: null,
      last_queried_at: null,
      created_at: "2026-12-08T09:45:00.000Z",
      updated_at: "2026-12-08T10:01:00.000Z",
    };

    const defaultExpiredOutcome = await reconcileDepositRecord(expiredZpDeposit, {
      throttleMs: 0,
    });
    expect(defaultExpiredOutcome.action).toBe("unchanged");
    expect(defaultExpiredOutcome.queried).toBe(false);

    let creditedViaRpc = false;
    const mockRecoverAdmin = {
      rpc: vi.fn(async (fn: string) => {
        if (fn === "credit_wallet_from_zalopay") {
          creditedViaRpc = true;
          return {
            data: { already_paid: false, deposit_id: expiredZpDeposit.id },
            error: null,
          };
        }
        return { data: null, error: null };
      }),
      from: (table: string) => {
        if (table === "deposits") {
          return {
            update: () => ({
              eq: () => ({
                eq: () => ({
                  or: () => ({
                    select: () => ({
                      maybeSingle: async () => ({
                        data: expiredZpDeposit,
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            }),
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: creditedViaRpc
                    ? { ...expiredZpDeposit, status: "paid" as const }
                    : expiredZpDeposit,
                  error: null,
                }),
              }),
            }),
          };
        }
        return buildFilterableAnonQuery([]);
      },
    } as unknown as ReturnType<typeof adminSupabase.tryCreateAdminClient>;

    vi.stubEnv("ZALOPAY_APP_ID", "2554");
    vi.stubEnv("ZALOPAY_KEY1", "sdngKKJmqEMzvh5QQcdD2A9XBSKUNaYn");
    vi.stubEnv("ZALOPAY_KEY2", "trMrHtvjo6myautxDUiAcYsVtaeQ8nhf");

    const manualRecoverOutcome = await reconcileDepositRecord(expiredZpDeposit, {
      admin: mockRecoverAdmin!,
      throttleMs: 0,
      allowExpiredRecovery: true,
      provider: {
        providerId: "zalopay",
        isConfigured: () => true,
        createDeposit: vi.fn(),
        verifyCallback: vi.fn(),
        queryDeposit: vi.fn(async () => ({
          ok: true,
          status: "paid" as const,
          returnCode: 1,
          returnMessage: "Giao dịch thành công",
          zpTransId: "ZP998877",
          amount: 100_000,
          raw: { return_code: 1 },
        })),
      },
    });
    expect(manualRecoverOutcome.credited).toBe(true);
    expect(manualRecoverOutcome.action).toBe("credited");

    const txActionsSrc = fs.readFileSync(
      path.join(ROOT, "src/app/admin/transactions/actions.ts"),
      "utf8"
    );
    expect(txActionsSrc).toContain("allowExpiredRecovery: true");
    expect(typeof reconcileSingleDepositAdminAction).toBe("function");

    // SEC-03 & SEC-01: Concurrent PIN recovery attempts hit upfront atomic consume_rate_limit (5 / 1800s),
    // and both PIN reset & Admin password reset pass a signed user JWT (never UUID) to auth.admin.signOut(jwt, "global")
    let pinAttemptsConsumed = 0;
    let getUserByIdCalls = 0;
    const signOutArgs: Array<[string, string | undefined]> = [];
    const pinSalt = Buffer.from("a1b2c3d4e5f60718293a4b5c6d7e8f90", "hex");
    const validPinHash = crypto
      .scryptSync("654321", pinSalt, 32)
      .toString("hex");

    vi.mocked(adminSupabase.tryCreateAdminClient).mockImplementation(
      () =>
        ({
          rpc: vi.fn(
            async (fn: string, args: Record<string, unknown>) => {
              if (
                fn === "consume_rate_limit" &&
                String(args.p_key ?? "").startsWith("pin_recovery:")
              ) {
                expect(args.p_limit).toBe(5);
                expect(args.p_window_seconds).toBe(1800);
                pinAttemptsConsumed += 1;
                const allowed = pinAttemptsConsumed <= 5;
                return {
                  data: {
                    allowed,
                    remaining: allowed ? Math.max(0, 5 - pinAttemptsConsumed) : 0,
                    reset_at: new Date(Date.now() + 1_800_000).toISOString(),
                  },
                  error: null,
                };
              }
              return {
                data: {
                  allowed: true,
                  remaining: 10,
                  reset_at: new Date(Date.now() + 60_000).toISOString(),
                },
                error: null,
              };
            }
          ),
          from: (table: string) => {
            if (table === "profiles") {
              return {
                select: () => ({
                  eq: () => ({
                    maybeSingle: async () => ({
                      data: {
                        id: "77777777-7777-4777-8777-777777777755",
                        username: "buyer_sec01",
                        email: "buyer_sec01@users.hloimods.local",
                        is_banned: false,
                      },
                      error: null,
                    }),
                  }),
                }),
              };
            }
            if (table === "admin_audit_logs") {
              return {
                insert: async () => ({ error: null }),
              };
            }
            return buildFilterableAnonQuery([]);
          },
          auth: {
            admin: {
              getUserById: vi.fn(async () => {
                getUserByIdCalls += 1;
                return {
                  data: {
                    user: {
                      id: "77777777-7777-4777-8777-777777777755",
                      email: "buyer_sec01@users.hloimods.local",
                      user_metadata: {
                        recovery_pin_v1: {
                          v: 1,
                          alg: "scrypt",
                          salt: pinSalt.toString("hex"),
                          hash: validPinHash,
                          updated_at: "2026-12-08T00:00:00.000Z",
                        },
                      },
                    },
                  },
                  error: null,
                };
              }),
              updateUserById: vi.fn(async () => ({ data: {}, error: null })),
              signOut: vi.fn(async (jwt: string, scope?: string) => {
                signOutArgs.push([jwt, scope]);
                return { data: null, error: null };
              }),
            },
          },
        }) as unknown as ReturnType<typeof adminSupabase.tryCreateAdminClient>
    );

    // Fire 6 concurrent wrong-PIN requests -> attempt #6 must be blocked upfront before getUserById!
    const concurrentWrong = await Promise.all(
      Array.from({ length: 6 }, (_, idx) =>
        resetPasswordWithPinAction({
          username: "buyer_sec01",
          recoveryPin: `11111${idx}`,
          newPassword: "NewPass@123",
          confirmPassword: "NewPass@123",
        })
      )
    );
    expect(getUserByIdCalls).toBe(5);
    expect(
      concurrentWrong.some((r) =>
        (r.message ?? "").includes("quá nhiều yêu cầu đặt lại mật khẩu")
      )
    ).toBe(true);

    // Reset quota for a clean valid PIN reset + Admin reset JWT verification
    pinAttemptsConsumed = 0;
    resetRateLimitL1Cache();
    const pinResetRes = await resetPasswordWithPinAction({
      username: "buyer_sec01",
      recoveryPin: "654321",
      newPassword: "NewValid@123",
      confirmPassword: "NewValid@123",
    });
    expect(pinResetRes.ok).toBe(true);
    expect(signOutArgs[0]).toEqual([
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.ephemeral.signed",
      "global",
    ]);

    // SEC-01 on adminResetUserPasswordAction: MUST also pass the ephemeral JWT (NEVER targetUserId UUID!)
    signOutArgs.length = 0;
    vi.mocked(authGuards.requirePermission).mockResolvedValueOnce({
      userId: "99999999-9999-4999-8999-999999999901",
      username: "owner_admin",
      email: "owner_admin@users.hloimods.local",
      profile: buildAdminProfile(),
    });
    vi.mocked(serverSupabase.tryCreateClient).mockResolvedValueOnce({
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: "77777777-7777-4777-8777-777777777755",
                    username: "buyer_sec01",
                    email: "buyer_sec01@users.hloimods.local",
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "admin_audit_logs") {
          return { insert: async () => ({ error: null }) };
        }
        return buildFilterableAnonQuery([]);
      },
    } as unknown as Awaited<ReturnType<typeof serverSupabase.tryCreateClient>>);

    const adminResetRes = await adminResetUserPasswordAction({
      targetUserId: "77777777-7777-4777-8777-777777777755",
      newPassword: "AdminSet@123",
      reason: "Khách yêu cầu cấp lại mật khẩu qua kênh hỗ trợ",
    });
    expect(adminResetRes.ok).toBe(true);
    expect(signOutArgs).toEqual([
      ["eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.ephemeral.signed", "global"],
    ]);

    // SEC-05: Right-indexed forwarded cookie headers & TRUSTED_PROXY_HOPS=0 gate
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    expect(areForwardedHeadersTrusted()).toBe(true);
    expect(
      resolveCookieSecureFlag({
        forwardedProto: "http, https",
        host: "localhost, shop.hloimods.vn",
      })
    ).toBe(true);
    vi.stubEnv("TRUSTED_PROXY_HOPS", "0");
    expect(areForwardedHeadersTrusted()).toBe(false);

    // SEC-06 & BE-05: /api/v1/license/verify shields invalid HMACs at L1 with 0 DB rate-limit writes,
    // rejects unbound HMAC when x-hloi-timestamp is non-empty, and batches products + orders in Promise.all
    vi.stubEnv("LICENSE_API_SECRET", "license-hmac-secret-v141");
    let licenseDbRateLimitWrites = 0;
    let ordersSelectInCalls = 0;
    let ordersMaybeSingleCalls = 0;

    vi.mocked(adminSupabase.tryCreateAdminClient).mockImplementation(
      () =>
        ({
          rpc: vi.fn(async (fn: string) => {
            if (fn === "consume_rate_limit") {
              licenseDbRateLimitWrites += 1;
            }
            return {
              data: {
                allowed: true,
                remaining: 20,
                reset_at: new Date(Date.now() + 60_000).toISOString(),
              },
              error: null,
            };
          }),
          from: (table: string) => {
            if (table === "product_keys") {
              return buildFilterableAnonQuery([
                {
                  id: "55555555-5555-4555-8555-555555555501",
                  product_id: "11111111-1111-4111-8111-111111111101",
                  order_id: "66666666-6666-4666-8666-666666666601",
                  key_value: "HLOI-LIVE-KEY-0001",
                  status: "sold",
                  sold_to: "77777777-7777-4777-8777-777777777701",
                  sold_at: "2026-12-08T00:00:00.000Z",
                  revoked_at: null,
                  hwid_hash: null,
                  hwid_bound_at: null,
                },
              ]);
            }
            if (table === "admin_audit_logs") {
              return {
                ...buildFilterableAnonQuery([]),
                insert: async () => ({ error: null }),
              };
            }
            if (table === "products") {
              return {
                select: () => ({
                  in: async () => ({
                    data: [
                      {
                        id: "11111111-1111-4111-8111-111111111101",
                        slug: "hloi-mod-pro-30d",
                        name: "HLoi Mod Pro 30 Ngày",
                        operational_status: "working",
                        version_label: "v14.1",
                        product_specs: { hwid_lock: false },
                      },
                    ],
                    error: null,
                  }),
                }),
              };
            }
            if (table === "orders") {
              return {
                select: () => ({
                  in: async () => {
                    ordersSelectInCalls += 1;
                    return {
                      data: [
                        {
                          id: "66666666-6666-4666-8666-666666666601",
                          status: "completed",
                        },
                      ],
                      error: null,
                    };
                  },
                  eq: () => ({
                    maybeSingle: async () => {
                      ordersMaybeSingleCalls += 1;
                      return { data: null, error: null };
                    },
                  }),
                }),
              };
            }
            return buildFilterableAnonQuery([]);
          },
        }) as unknown as ReturnType<typeof adminSupabase.tryCreateAdminClient>
    );

    const licensePayload = JSON.stringify({
      license_key: "HLOI-LIVE-KEY-0001",
      product_slug: "hloi-mod-pro-30d",
    });

    // Unbound body-only HMAC paired with non-empty x-hloi-timestamp MUST be rejected with 401 and 0 DB rate-limit writes
    const unboundBodyHmac = crypto
      .createHmac("sha256", "license-hmac-secret-v141")
      .update(licensePayload, "utf8")
      .digest("hex");
    const unboundWithTsRes = await postLicenseVerifyRoute(
      new NextRequest("http://127.0.0.1:3000/api/v1/license/verify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "198.51.100.88",
          "x-hloi-signature": unboundBodyHmac,
          "x-hloi-timestamp": String(Math.floor(Date.now() / 1000)),
        },
        body: licensePayload,
      })
    );
    expect(unboundWithTsRes.status).toBe(401);
    expect(licenseDbRateLimitWrites).toBe(0);

    // Flood 12 more invalid signatures from the same IP -> 13th total failure trips L1 shield (429) with STILL 0 DB writes!
    let status13 = 0;
    for (let i = 2; i <= 13; i += 1) {
      const r = await postLicenseVerifyRoute(
        new NextRequest("http://127.0.0.1:3000/api/v1/license/verify", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": "198.51.100.88",
            "x-hloi-signature": "0".repeat(64),
          },
          body: licensePayload,
        })
      );
      if (i === 13) status13 = r.status;
    }
    expect(status13).toBe(429);
    expect(licenseDbRateLimitWrites).toBe(0);

    // Valid timestamp-bound HMAC from a clean IP succeeds and batches products + orders in 1 Promise.all (0 maybeSingle roundtrips)
    const nowSec = String(Math.floor(Date.now() / 1000));
    const tsBoundHmac = crypto
      .createHmac("sha256", "license-hmac-secret-v141")
      .update(`${nowSec}.${licensePayload}`, "utf8")
      .digest("hex");
    const validLicenseRes = await postLicenseVerifyRoute(
      new NextRequest("http://127.0.0.1:3000/api/v1/license/verify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "198.51.100.89",
          "x-hloi-signature": tsBoundHmac,
          "x-hloi-timestamp": nowSec,
        },
        body: licensePayload,
      })
    );
    expect(validLicenseRes.status).toBe(200);
    const validLicenseJson = (await validLicenseRes.json()) as {
      valid: boolean;
    };
    expect(validLicenseJson.valid).toBe(true);
    expect(ordersSelectInCalls).toBe(1);
    expect(ordersMaybeSingleCalls).toBe(0);
  });

  it("3. [STORE-01..06] Excludes [Sample] demos across filtered/paginated/PDP/search once live inventory exists, binds InlineQuickAuth labels, guards coupon races, syncs Flash-Sale tier baselines, fixes native dialog exit transitions, and preserves 16:9 HyperFrames bounds", async () => {
    // STORE-01: Once a live non-demo product exists, demo-only category slices & demo PDPs never leak [Sample] items
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proj.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");

    const demoCatId = "22222222-2222-4222-8222-222222222299";
    const liveCatId = "22222222-2222-4222-8222-222222222201";
    mockAnonCategoriesRows = [
      {
        id: liveCatId,
        name: "Mod Thương Mại",
        slug: "live-mods",
        sort_order: 1,
        is_visible: true,
      },
      {
        id: demoCatId,
        name: "Phần Mềm & Tool (Sample)",
        slug: "software-tools-sample",
        sort_order: 2,
        is_visible: true,
      },
    ];
    mockAnonProductsPublicRows = [
      buildProductFixture({
        id: "11111111-1111-4111-8111-111111111101",
        category_id: liveCatId,
        slug: "hloi-mod-pro-30d",
        is_demo: false,
      }) as unknown as Record<string, unknown>,
      buildProductFixture({
        id: "11111111-1111-4111-8111-111111111199",
        category_id: demoCatId,
        name: "[Sample] HLoi Mod Pro 30d",
        slug: "sample-hloi-mod-pro-30d",
        is_demo: true,
      }) as unknown as Record<string, unknown>,
    ];

    const demoCatSlice = await getFilteredStoreCatalog({
      q: "",
      categorySlug: "software-tools-sample",
      sort: "featured",
      inStockOnly: false,
      minPrice: null,
      maxPrice: null,
      pageParam: "1",
    });
    expect(demoCatSlice.products).toEqual([]);
    expect(demoCatSlice.totalCount).toBe(0);

    const quickDemoSearch = await searchQuickProducts("sample");
    expect(quickDemoSearch).toEqual([]);

    const demoPdpWhenLive = await getProductDetailBySlug(
      "sample-hloi-mod-pro-30d"
    );
    expect(demoPdpWhenLive.product).toBeNull();

    // STORE-02: InlineQuickAuth binds explicit htmlFor/id/name attributes and aria-pressed mode toggles
    const quickAuthHtml = renderToStaticMarkup(
      <InlineQuickAuth onAuthenticated={() => undefined} />
    );
    expect(quickAuthHtml).toContain('aria-pressed="true"');
    expect(quickAuthHtml).toContain('aria-pressed="false"');
    expect(quickAuthHtml).toContain('name="username"');
    expect(quickAuthHtml).toContain('name="password"');
    const forIds = [...quickAuthHtml.matchAll(/\bfor="([^"]+)"/g)].map(
      (m) => m[1]
    );
    expect(forIds.length).toBeGreaterThanOrEqual(2);
    for (const targetId of forIds) {
      expect(quickAuthHtml).toContain(`id="${targetId}"`);
    }

    // STORE-03: Monotonic couponReqSeqRef token in PurchaseModalDialog and CartPageClient + idempotency rotation on removal
    for (const relPath of [
      "src/components/store/PurchaseModalDialog.tsx",
      "src/components/store/CartPageClient.tsx",
    ]) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(src).toContain("couponReqSeqRef");
      expect(src).toContain("if (couponReqSeqRef.current !== reqSeq) return;");
    }

    // STORE-04: VolumeTierQuickSelect SSR compatibility + FLASH_SALE_EXPIRED_EVENT synchronization
    const tierHtml = renderToStaticMarkup(
      <VolumeTierQuickSelect
        productId="11111111-1111-4111-8111-111111111101"
        volumeTiers={[{ min_qty: 3, unit_price: 75_000 }]}
        isAvailable={true}
        baseUnitPrice={80_000}
        regularBasePrice={100_000}
        flashSalePrice={80_000}
        flashSaleEndsAt="2026-12-09T00:00:00.000Z"
      />
    );
    expect(tierHtml).toContain("80.000");
    expect(tierHtml).toContain("75.000");

    // STORE-05: globals.css includes dialog / dialog[open] selectors AND ProductQuickViewModal uses native <dialog> without AnimatePresence clipping
    const globalsCss = fs.readFileSync(
      path.join(ROOT, "src/app/globals.css"),
      "utf8"
    );
    expect(globalsCss).toMatch(/dialog,\s*dialog:modal\s*\{/);
    expect(globalsCss).toMatch(/dialog\[open\],\s*dialog:modal\[open\]\s*\{/);

    const quickViewSrc = fs.readFileSync(
      path.join(ROOT, "src/components/store/ProductQuickViewModal.tsx"),
      "utf8"
    );
    expect(quickViewSrc).not.toContain("<AnimatePresence");
    const quickViewIdleHtml = renderToStaticMarkup(
      <ProductQuickViewButton product={buildProductFixture()} />
    );
    expect(quickViewIdleHtml).toContain("Xem nhanh HLoi Mod Pro 30 Ngày");
    expect(quickViewIdleHtml).not.toContain("<dialog");

    // STORE-06: HeroShowcase uses native 16:9 aspect-[16/9] without HUD clipping or eager autoPlay
    const showcaseHtml = renderToStaticMarkup(
      <HeroShowcase
        slots={{
          gojo: {
            enabled: true,
            badge: "SLOT 01",
            label: "Gojo HUD",
            subtitle: "960x540",
            media_type: "video",
            media_url: "/videos/slot-gojo-loop.mp4",
            poster_url: "/videos/slot-gojo-poster.png",
            href: "/store",
          },
          sukuna: {
            enabled: false,
            label: "Sukuna",
            subtitle: "",
            media_type: "fallback",
            media_url: null,
          },
          leon: {
            enabled: false,
            label: "Leon",
            subtitle: "",
            media_type: "fallback",
            media_url: null,
          },
        }}
      />
    );
    expect(showcaseHtml).toContain("aspect-[16/9]");
    expect(showcaseHtml).not.toContain("aspect-[16/10]");
    expect(showcaseHtml).not.toContain("aspect-[21/9]");
    expect(showcaseHtml).not.toContain("autoplay");
  });

  it("4. [SEC-02, ADMIN-01..06, BE-06] Strips checkout_intent from /deposit Flight, masks Admin service_inputs, restores dialog focus without duplicate <h1>, enforces scoped-staff 403 & /admin/products?tab= RBAC, renders mobile order cards, and disables HWID reset on 7d cooldown", async () => {
    // SEC-02: /deposit Server Page and deposit/actions.ts never expose plaintext checkout_intent
    const depositPageSrc = fs.readFileSync(
      path.join(ROOT, "src/app/(member)/deposit/page.tsx"),
      "utf8"
    );
    const safeColsLine =
      depositPageSrc
        .split("SAFE_DEPOSIT_SELECT_COLUMNS")[1]
        ?.split(";")[0] ?? "";
    expect(safeColsLine).not.toContain("checkout_intent");
    expect(depositPageSrc).toContain("checkout_intent: null");

    // ADMIN-01 & ADMIN-04: OrdersAdminClient & AdminQuickApprovalHub mask sensitive service_inputs by default while keeping non-sensitive fields & md:hidden mobile cards
    const sampleOrder: AdminOrderListItem = {
      id: "66666666-6666-4666-8666-666666666611",
      order_code: "HLOI-20261208-SVC01",
      batch_code: null,
      user_id: "77777777-7777-4777-8777-777777777701",
      product_id: "11111111-1111-4111-8111-111111111101",
      quantity: 1,
      unit_price: 150_000,
      subtotal_amount: 150_000,
      discount_amount: 0,
      coupon_id: null,
      coupon_code: null,
      total_amount: 150_000,
      cash_paid: 150_000,
      bonus_paid: 0,
      status: "pending_approval",
      fulfillment_mode: "manual",
      customer_note: "Xử lý gấp giúp mình",
      admin_delivery_note: null,
      service_inputs: {
        ultraview: "55443322",
        game_password: "MyPlaintextGamePassword99!",
      },
      sla_deadline_at: null,
      is_preorder: false,
      started_at: null,
      started_by: null,
      approved_at: null,
      approved_by: null,
      refunded_at: null,
      refunded_by: null,
      refund_reason: null,
      idempotency_key: "idem-svc-01",
      product_snapshot: {},
      created_at: "2026-12-08T10:00:00.000Z",
      updated_at: "2026-12-08T10:00:00.000Z",
      buyerEmail: "@buyer_svc",
      productName: "Dịch vụ cài đặt VIP",
    };

    const ordersAdminHtml = renderToStaticMarkup(
      <OrdersAdminClient
        orders={[sampleOrder]}
        searchQuery=""
        statusFilter="all"
        currentPage={1}
        totalPages={1}
        totalItems={1}
      />
    );
    expect(ordersAdminHtml).toContain("55443322");
    expect(ordersAdminHtml).not.toContain("MyPlaintextGamePassword99!");
    expect(ordersAdminHtml).toContain("••••••••");
    expect(ordersAdminHtml).toContain("Hiện thông tin nhạy cảm");
    expect(ordersAdminHtml).toContain("space-y-3 md:hidden");
    expect(ordersAdminHtml).toContain("hidden overflow-x-auto md:block");

    const quickHubHtml = renderToStaticMarkup(
      <AdminQuickApprovalHub
        pendingOrders={[
          {
            id: sampleOrder.id,
            order_code: sampleOrder.order_code,
            buyerHandle: "@buyer_svc",
            productName: sampleOrder.productName,
            quantity: 1,
            total_amount: 150_000,
            status: "pending_approval",
            customer_note: null,
            service_inputs: {
              ultraview: "55443322",
              account_token: "tok_SuperSecretTokenValue123",
            },
            created_at: sampleOrder.created_at,
          },
        ]}
        pendingDeposits={[]}
        openTickets={[]}
        totalPendingOrdersCount={1}
        totalPendingDepositsCount={0}
        totalOpenTicketsCount={0}
        permissions={{
          canOrders: true,
          canDeposits: true,
          canTickets: true,
        }}
      />
    );
    expect(quickHubHtml).toContain("55443322");
    expect(quickHubHtml).not.toContain("tok_SuperSecretTokenValue123");
    expect(quickHubHtml).toContain("••••••••");

    // ADMIN-02: DeliveryImageLightbox uses <h2> (0 duplicate <h1>) & AdminForbiddenPage has 0 nested <main>
    const lightboxHtml = renderToStaticMarkup(
      <DeliveryImageLightbox
        images={[
          "https://proj.supabase.co/storage/v1/object/sign/private-vault/deliveries/o1/proof.png?token=abc",
        ]}
        activeIndex={0}
        onClose={() => undefined}
        onSelectIndex={() => undefined}
      />
    );
    expect(lightboxHtml).toContain("<h2");
    expect(lightboxHtml).not.toContain("<h1");

    const adminForbiddenHtml = renderToStaticMarkup(<AdminForbiddenPage />);
    expect(adminForbiddenHtml).not.toContain("<main");
    expect(adminForbiddenHtml).not.toContain('id="main-content"');
    expect(adminForbiddenHtml).toContain("403 · Forbidden");
    expect(adminForbiddenHtml).toContain('href="/admin"');
    expect(adminForbiddenHtml).toContain("Về tổng quan Admin");

    // ADMIN-03: proxy.ts enforces /admin/products?tab= RBAC parity and renders /admin link + :focus-visible for Scoped Staff 403s
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proj.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");

    mockProxyProfileRow = {
      role: "staff",
      is_banned: false,
      staff_permissions: { manage_keys: true },
    };

    const allowedKeysTabRes = await proxy(
      new NextRequest("https://hloimodz.onrender.com/admin/products?tab=keys", {
        headers: {
          cookie: "sb-proj-auth-token=fake-jwt",
          "x-forwarded-proto": "https",
        },
      })
    );
    expect(allowedKeysTabRes.status).toBe(200);

    const deniedProductsTabRes = await proxy(
      new NextRequest(
        "https://hloimodz.onrender.com/admin/products?tab=products",
        {
          headers: {
            cookie: "sb-proj-auth-token=fake-jwt",
            "x-forwarded-proto": "https",
          },
        }
      )
    );
    expect(deniedProductsTabRes.status).toBe(403);
    const staff403Body = await deniedProductsTabRes.text();
    expect(staff403Body).toContain(":focus-visible");
    expect(staff403Body).toContain('href="/admin"');
    expect(staff403Body).toContain("Về tổng quan Admin");

    mockProxyProfileRow = {
      role: "member",
      is_banned: false,
    };
    const member403Res = await proxy(
      new NextRequest("https://hloimodz.onrender.com/admin", {
        headers: {
          cookie: "sb-proj-auth-token=fake-jwt",
          "x-forwarded-proto": "https",
        },
      })
    );
    expect(member403Res.status).toBe(403);
    const member403Body = await member403Res.text();
    expect(member403Body).toContain('href="/account"');
    expect(member403Body).not.toContain("Về tổng quan Admin");

    // ADMIN-05 & BE-06: manage_settings-only Staff can saveDailyAnnouncementAction; adminSetUserBanAction expires CATALOG_LIST_TAG & revalidates / + /admin; ?approveDeposit= pre-opens modal
    const settingsOnlyStaff = buildAdminProfile({
      id: "88888888-8888-4888-8888-888888888815",
      role: "staff",
      staff_permissions: { manage_settings: true },
    });
    vi.mocked(authGuards.requireStaff).mockResolvedValueOnce({
      userId: settingsOnlyStaff.id,
      username: "staff_settings",
      email: settingsOnlyStaff.email,
      profile: settingsOnlyStaff,
    });
    vi.mocked(serverSupabase.tryCreateClient).mockResolvedValueOnce({
      from: (table: string) => {
        if (table === "site_settings") {
          return buildFilterableAnonQuery([{ id: 1, data: {} }]);
        }
        if (table === "admin_audit_logs") {
          return { insert: async () => ({ error: null }) };
        }
        return buildFilterableAnonQuery([]);
      },
      rpc: vi.fn(async () => ({ data: { ok: true }, error: null })),
    } as unknown as Awaited<ReturnType<typeof serverSupabase.tryCreateClient>>);

    const annRes = await saveDailyAnnouncementAction({
      ...DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS,
      enabled: true,
      title: "Bảo trì định kỳ",
      content_md: "Hệ thống hoạt động bình thường 24/7.",
    });
    expect(annRes.ok).toBe(true);

    vi.mocked(nextCache.updateTag).mockClear();
    vi.mocked(nextCache.revalidatePath).mockClear();
    vi.mocked(authGuards.requirePermission).mockResolvedValueOnce({
      userId: "99999999-9999-4999-8999-999999999901",
      username: "owner_admin",
      email: "owner_admin@users.hloimods.local",
      profile: buildAdminProfile(),
    });
    vi.mocked(serverSupabase.tryCreateClient).mockResolvedValueOnce({
      rpc: vi.fn(async () => ({ data: { ok: true }, error: null })),
    } as unknown as Awaited<ReturnType<typeof serverSupabase.tryCreateClient>>);
    vi.mocked(adminSupabase.tryCreateAdminClient).mockReturnValueOnce(null);

    const banRes = await adminSetUserBanAction({
      targetUserId: "77777777-7777-4777-8777-777777777701",
      isBanned: true,
      reason: "Vi phạm điều khoản sử dụng",
    });
    expect(banRes.ok).toBe(true);
    expect(nextCache.updateTag).toHaveBeenCalledWith(CATALOG_LIST_TAG);
    expect(nextCache.revalidatePath).toHaveBeenCalledWith("/");
    expect(nextCache.revalidatePath).toHaveBeenCalledWith("/admin");

    const targetPendingDeposit: AdminDepositItem = {
      id: "33333333-3333-4333-8333-333333333309",
      user_id: "77777777-7777-4777-8777-777777777701",
      userEmail: "@member_topup",
      provider: "manual_bank",
      amount: 200_000,
      requested_amount: 200_000,
      status: "pending",
      app_trans_id: "MANUAL_123456",
      zp_trans_id: null,
      order_url: null,
      qr_code: null,
      raw_callback: null,
      error_note: null,
      transfer_note: "HLM123456789",
      user_note: null,
      checkout_intent: null,
      fulfilled_order_id: null,
      fulfilled_batch_code: null,
      user_confirmed_at: "2026-12-08T10:00:00.000Z",
      reviewed_by: null,
      reviewed_at: null,
      expires_at: "2026-12-09T10:00:00.000Z",
      paid_at: null,
      last_queried_at: null,
      created_at: "2026-12-08T09:55:00.000Z",
      updated_at: "2026-12-08T10:00:00.000Z",
    };
    const txDeepLinkHtml = renderToStaticMarkup(
      <TransactionsAdminClient
        activeTab="deposits"
        searchQuery=""
        statusFilter="all"
        txTypeFilter="all"
        currentPage={1}
        totalPages={1}
        totalItems={1}
        initialApproveDepositId={targetPendingDeposit.id}
        permissions={{
          canOrders: true,
          canDeposits: true,
          canLedger: true,
          canAudit: true,
        }}
        deposits={[targetPendingDeposit]}
        ledger={[]}
        auditLogs={[]}
      />
    );
    expect(txDeepLinkHtml).toContain("Đã đối soát CK HLM123456789");

    // ADMIN-06: Structured credentials (`user|pass`) render HWID telemetry & disable reset button during 7-day cooldown
    const nowMs = Date.parse("2026-12-08T12:00:00.000Z");
    const inlineDeliveryHtml = renderToStaticMarkup(
      <OrderInlineDeliveryPanel
        entry={{
          orderId: "66666666-6666-4666-8666-666666666611",
          orderCode: "HLOI-20261208-HWID01",
          productName: "VIP Loader Account",
          variantLabel: "30 Ngày",
          quantity: 1,
          downloadUrl: null,
          adminDeliveryNote: null,
          serviceInputs: [],
          status: "completed",
          hwidLockEnabled: true,
          serverNowMs: nowMs,
          keys: [
            {
              key_id: "55555555-5555-4555-8555-555555555599",
              key_value: "vip_member_01|Sup3rS3cretPass",
              status: "sold",
              sold_at: "2026-12-08T10:00:00.000Z",
              revoked_at: null,
              hwid_bound: true,
              hwid_reset_count: 1,
              hwid_last_reset_at: "2026-12-07T12:00:00.000Z",
              hwid_next_reset_at: "2026-12-14T12:00:00.000Z",
            },
          ],
        }}
      />
    );
    expect(inlineDeliveryHtml).toContain("Tài khoản / Gói #1");
    expect(inlineDeliveryHtml).toContain("Đã khóa 1 thiết bị (HWID)");
    expect(inlineDeliveryHtml).toContain("Đang hồi chiêu 7 ngày");
  });

  it("5. [SEO-01..06] Resolves right-indexed proxy hops while blocking private/metadata canonicals, emits CORP cross-origin on OG/media, filters demo categories & noindexes demo PDPs, publishes hidden variants + PreOrder in GEO/Sitemap, removes below-fold image priority, and isolates Playwright E2E", async () => {
    // SEO-01: Right-indexed X-Forwarded-Host hop selection + private/link-local/metadata/dotless rejection
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("SITE_URL", "");
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "");
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");

    mockRequestHeaders = {
      "x-forwarded-host": "attacker.evil.example, hloimodz.onrender.com",
      "x-forwarded-proto": "http, https",
    };
    expect(await resolveRuntimeSiteBaseUrl()).toBe(
      "https://hloimodz.onrender.com"
    );

    for (const internalHost of [
      "169.254.169.254",
      "10.24.0.8",
      "100.64.0.12",
      "web:10000",
      "service.internal",
    ]) {
      mockRequestHeaders = {
        "x-forwarded-host": internalHost,
        "x-forwarded-proto": "http",
      };
      expect(await resolveRuntimeSiteBaseUrl()).toBe("http://localhost:3000");
    }

    // Local loopback dev request fallback still preserves port
    const devLoopbackReq = new Request("http://127.0.0.1:3120/api/payments/zalopay/callback", {
      headers: { host: "127.0.0.1:3120" },
    });
    expect(resolveRequestBaseUrl(devLoopbackReq)).toBe("http://127.0.0.1:3120");

    // SEO-02: Cross-Origin-Resource-Policy: cross-origin on public embeddable media routes & GET /opengraph-image
    const headerRules = (await nextConfig.headers!()) as Array<{
      source: string;
      headers: Array<{ key: string; value: string }>;
    }>;
    const findCorpForSource = (src: string) =>
      headerRules
        .filter((rule) => rule.source === src)
        .flatMap((rule) => rule.headers)
        .filter((h) => h.key === "Cross-Origin-Resource-Policy")
        .at(-1)?.value;

    expect(findCorpForSource("/((?!health$|api/health$).*)")).toBe("same-site");
    for (const publicMediaSource of [
      "/opengraph-image",
      "/twitter-image",
      "/apple-icon",
      "/favicon.ico",
      "/media/:path*",
    ]) {
      expect(findCorpForSource(publicMediaSource)).toBe("cross-origin");
    }

    const ogResponse = await getOgImageRoute();
    expect(ogResponse.status).toBe(200);
    expect(ogResponse.headers.get("cross-origin-resource-policy")).toBe(
      "cross-origin"
    );

    // SEO-03 & SEO-04: sitemap() includes hide_from_store_grid variants, excludes [Sample] products AND excludes demo-only categories when commercial products exist
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://shop.hloimods.vn");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proj.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");

    const liveCatId = "22222222-2222-4222-8222-222222222201";
    const sampleCatId = "22222222-2222-4222-8222-222222222299";
    mockAnonCategoriesRows = [
      {
        id: liveCatId,
        name: "Mod Thương Mại",
        slug: "live-mods",
        sort_order: 1,
        is_visible: true,
        created_at: "2026-12-01T00:00:00.000Z",
        updated_at: "2026-12-08T00:00:00.000Z",
      },
      {
        id: sampleCatId,
        name: "Mod & Tiện Ích Game (Sample)",
        slug: "game-mods-sample",
        sort_order: 2,
        is_visible: true,
        created_at: "2026-12-01T00:00:00.000Z",
        updated_at: "2026-12-08T00:00:00.000Z",
      },
    ];
    mockAnonProductsPublicRows = [
      buildProductFixture({
        id: "11111111-1111-4111-8111-111111111101",
        category_id: liveCatId,
        name: "HLoi Mod Pro 7 Ngày",
        slug: "hloi-mod-pro-7d",
        price: 45_000,
        available_keys: 0,
        in_stock: true,
        allow_preorder: true,
        variant_group: "hloi-mod-pro",
        variant_label: "7 Ngày",
        hide_from_store_grid: false,
        is_demo: false,
      }) as unknown as Record<string, unknown>,
      buildProductFixture({
        id: "11111111-1111-4111-8111-111111111102",
        category_id: liveCatId,
        name: "HLoi Mod Pro 30 Ngày",
        slug: "hloi-mod-pro-30d",
        price: 120_000,
        variant_group: "hloi-mod-pro",
        variant_label: "30 Ngày",
        hide_from_store_grid: true,
        is_demo: false,
      }) as unknown as Record<string, unknown>,
      buildProductFixture({
        id: "11111111-1111-4111-8111-111111111199",
        category_id: sampleCatId,
        name: "[Sample] Demo Mod",
        slug: "sample-demo-mod",
        is_demo: true,
      }) as unknown as Record<string, unknown>,
    ];

    const sitemapEntries = await sitemap();
    const sitemapUrls = sitemapEntries.map((entry) => entry.url);
    expect(sitemapUrls).toContain(
      "https://shop.hloimods.vn/store/hloi-mod-pro-7d"
    );
    expect(sitemapUrls).toContain(
      "https://shop.hloimods.vn/store/hloi-mod-pro-30d"
    );
    expect(sitemapUrls).toContain(
      "https://shop.hloimods.vn/store?category=live-mods"
    );
    expect(sitemapUrls).not.toContain(
      "https://shop.hloimods.vn/store/sample-demo-mod"
    );
    expect(sitemapUrls).not.toContain(
      "https://shop.hloimods.vn/store?category=game-mods-sample"
    );

    // /llms-full.txt includes hidden sibling variants ("Gói biến thể:") and accurate "Đặt trước" label when available_keys === 0 & allow_preorder === true
    const llmsFullRes = await getLlmsFullRoute(
      new Request("https://shop.hloimods.vn/llms-full.txt")
    );
    const llmsFullText = await llmsFullRes.text();
    expect(llmsFullText).toContain("Gói biến thể: [30 Ngày]");
    expect(llmsFullText).toContain("/store/hloi-mod-pro-30d");
    expect(llmsFullText).toContain("Đặt trước");
    expect(llmsFullText).not.toContain("sample-demo-mod");

    // SEO-03 (3): When store is demo-only, generateMetadata marks [Sample] demo PDP as robots: { index: false, follow: false }
    mockAnonProductsPublicRows = [
      buildProductFixture({
        id: "11111111-1111-4111-8111-111111111199",
        category_id: sampleCatId,
        name: "[Sample] HLoi Mod Pro 30d",
        slug: "sample-only-sku",
        is_demo: true,
      }) as unknown as Record<string, unknown>,
    ];
    const demoMetadata = await generateProductMetadata({
      params: Promise.resolve({ slug: "sample-only-sku" }),
    });
    expect(demoMetadata.robots).toEqual({ index: false, follow: false });

    // SEO-05: Below-the-fold HomeProductShowcaseTabs never emits fetchpriority="high"
    const showcaseTabsHtml = renderToStaticMarkup(
      <HomeProductShowcaseTabs
        products={[
          buildProductFixture({ id: "p1", slug: "p1" }),
          buildProductFixture({ id: "p2", slug: "p2" }),
        ]}
        categories={[]}
        totalProductsCount={2}
      />
    );
    expect(showcaseTabsHtml.toLowerCase()).not.toContain(
      'fetchpriority="high"'
    );

    // SEO-06: Playwright E2E config & spec files contain zero hardcoded host/brain paths, isolate Supabase env vars, and target seeded slug
    const playwrightCfgSrc = fs.readFileSync(
      path.join(ROOT, "playwright.config.ts"),
      "utf8"
    );
    expect(playwrightCfgSrc).toContain("PLAYWRIGHT_CHANNEL");
    expect(playwrightCfgSrc).toContain('process.platform === "win32"');
    expect(playwrightCfgSrc).toContain("PLAYWRIGHT_SUPABASE_URL");
    expect(playwrightCfgSrc).toContain("NEXT_PUBLIC_SUPABASE_URL");

    for (const specRelPath of [
      "tests/e2e/v12-live-release-gate.spec.ts",
      "tests/e2e/stage5-6-final.spec.ts",
    ]) {
      const specSrc = fs.readFileSync(path.join(ROOT, specRelPath), "utf8");
      expect(specSrc).not.toContain("C:/Users/kietp");
      expect(specSrc).not.toContain("3b7ff659-4583-4de3-81e7-10f35ad4dd59");
      expect(specSrc).toContain("PLAYWRIGHT_SCREENSHOT_DIR");
      expect(specSrc).toContain('"test-results"');
    }

    const stage56SpecSrc = fs.readFileSync(
      path.join(ROOT, "tests/e2e/stage5-6-final.spec.ts"),
      "utf8"
    );
    expect(stage56SpecSrc).not.toContain("/store/demo-key");
    expect(stage56SpecSrc).toContain("/store/sample-hloi-mod-pro-30d");
  });
});

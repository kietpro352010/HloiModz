import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

let mockRequestHeaders = new Headers({ "x-forwarded-for": "127.0.0.1" });
const forbiddenMock = vi.fn(() => {
  throw new Error("NEXT_HTTP_ACCESS_FALLBACK;403");
});
const routerPushMock = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));
vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: vi.fn(async () => undefined),
  };
});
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
  forbidden: () => forbiddenMock(),
  useRouter: () => ({
    push: routerPushMock,
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/store",
  useSearchParams: () => new URLSearchParams(),
}));

import nextConfig from "../../../next.config";
import { ForgotPasswordForm } from "@/app/(auth)/_components/ForgotPasswordForm";
import {
  inlineLoginAction,
  inlineRegisterAction,
  resetPasswordWithPinAction,
} from "@/app/(auth)/actions";
import { generateMetadata as generatePrivacyMetadata } from "@/app/(store)/privacy/page";
import { generateMetadata as generateRefundMetadata } from "@/app/(store)/refund-policy/page";
import { generateMetadata as generateStoreMetadata } from "@/app/(store)/store/page";
import { generateMetadata as generateSupportMetadata } from "@/app/(store)/support/page";
import { generateMetadata as generateTermsMetadata } from "@/app/(store)/terms/page";
import AdminForbiddenPage from "@/app/admin/forbidden";
import AdminLayout from "@/app/admin/layout";
import { createAdminPublicMediaSignedUploadAction } from "@/app/admin/upload-public-media-action";
import AppleIcon, {
  contentType as appleIconContentType,
  size as appleIconSize,
} from "@/app/apple-icon";
import { GET as getLlmsFullRoute } from "@/app/llms-full.txt/route";
import { GET as getLlmsRoute } from "@/app/llms.txt/route";
import manifest from "@/app/manifest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { DepositClient } from "@/components/member/DepositClient";
import { RecoveryPinForm } from "@/components/member/RecoveryPinForm";
import { GlobalBroadcastModal } from "@/components/shared/GlobalBroadcastModal";
import { HeroWorkflowVideoPanel } from "@/components/store/HeroLivePreview";
import { HomeLoopMarquee } from "@/components/store/HomeMotionEffects";
import { StoreFilterBar } from "@/components/store/StoreFilterBar";
import * as authGuards from "@/lib/auth/guards";
import * as turnstile from "@/lib/auth/turnstile";
import { resolveRuntimeSiteBaseUrl } from "@/lib/seo/site-url";
import * as adminSupabase from "@/lib/supabase/admin";
import {
  hardenSupabaseCookieOptions,
  resolveCookieSecureFlag,
  type SupabaseCookieOptionShape,
} from "@/lib/supabase/cookie-options";
import * as serverSupabase from "@/lib/supabase/server";
import type { Profile } from "@/lib/supabase/types";
import { resetRateLimitL1Cache } from "@/lib/utils/rate-limit";
import "@/lib/validation/auth";
import {
  DEFAULT_BANK_INFO_SETTINGS,
  DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS,
  DEFAULT_SITE_SETTINGS,
  parseSiteSettingsWithFallback,
} from "@/lib/validation/settings";

const ROOT = process.cwd();

function buildSampleProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa131",
    username: "member_v131",
    email: "member_v131@users.hloimods.local",
    full_name: "Member v13.1",
    avatar_url: null,
    role: "member",
    staff_permissions: {},
    balance: 0,
    bonus_balance: 0,
    is_banned: false,
    banned_reason: null,
    created_at: "2026-12-05T00:00:00.000Z",
    updated_at: "2026-12-05T00:00:00.000Z",
    ...overrides,
  };
}

describe("EPIC v13.1 — Independent External Review Remediation Suite", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    resetRateLimitL1Cache();
    mockRequestHeaders = new Headers({ "x-forwarded-for": "127.0.0.1" });
    forbiddenMock.mockClear();
    routerPushMock.mockClear();
  });

  it("1. [P0-2 & P2-10] DepositClient hides disabled deposit form/chips when bankInfo.enabled === false and preserves full form when enabled === true", () => {
    const disabledHtml = renderToStaticMarkup(
      <DepositClient
        initialBalance={0}
        minAmount={10_000}
        maxAmount={10_000_000}
        bankInfo={{ ...DEFAULT_BANK_INFO_SETTINGS, enabled: false }}
        initialDeposits={[]}
        serverNowMs={1_733_356_800_000}
      />
    );

    expect(disabledHtml).not.toContain("<form");
    expect(disabledHtml).not.toContain("Lấy mã VietQR thanh toán");
    expect(disabledHtml).not.toContain("Bấm Lấy mã VietQR ở cột trái");
    expect(disabledHtml).toContain("Kênh chuyển khoản VietQR đang được cập nhật");
    expect(disabledHtml).toContain("Mở Chat hỗ trợ trực tiếp");
    expect(disabledHtml).toContain('href="/tickets"');
    expect(disabledHtml).toContain('href="/support"');

    const enabledHtml = renderToStaticMarkup(
      <DepositClient
        initialBalance={50_000}
        minAmount={10_000}
        maxAmount={10_000_000}
        bankInfo={{
          ...DEFAULT_BANK_INFO_SETTINGS,
          enabled: true,
          bank_code: "MB",
          bank_name: "MB Bank",
          account_number: "0123456789",
          account_holder: "HLOI MODS",
        }}
        initialDeposits={[]}
        serverNowMs={1_733_356_800_000}
      />
    );

    expect(enabledHtml).toContain("<form");
    expect(enabledHtml).toContain('step="10000"');
    expect(enabledHtml).toContain("Lấy mã VietQR thanh toán");
    expect(enabledHtml).toContain("10.000");
  });

  it("2. [P1-1] Enforces HttpOnly/SameSite/Secure session cookies, strips @/lib/supabase/client from Admin uploaders, and enforces granular RBAC on Signed Upload URLs", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const renderHttpsSecure = resolveCookieSecureFlag({
      forwardedProto: "https",
      host: "hloimodz.onrender.com",
    });
    expect(renderHttpsSecure).toBe(true);

    const hardenedProd = hardenSupabaseCookieOptions(
      { maxAge: 3600 },
      renderHttpsSecure
    );
    expect(hardenedProd).toEqual({
      maxAge: 3600,
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: true,
    });

    const logoutInput: SupabaseCookieOptionShape = {
      maxAge: 0,
      httpOnly: false,
    };
    const hardenedLogout = hardenSupabaseCookieOptions(
      logoutInput,
      renderHttpsSecure
    );
    expect(hardenedLogout.httpOnly).toBe(true);
    expect(hardenedLogout.maxAge).toBe(0);

    const loopbackE2eSecure = resolveCookieSecureFlag({
      protocol: "http:",
      host: "127.0.0.1:3138",
    });
    expect(loopbackE2eSecure).toBe(false);

    for (const relPath of [
      "src/components/admin/AppearanceAdminClient.tsx",
      "src/components/admin/ProductsAdminClient.tsx",
      "src/components/admin/SettingsAdminClient.tsx",
    ]) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(src, `${relPath} must not import @/lib/supabase/client`).not.toContain(
        "@/lib/supabase/client"
      );
      expect(src).toContain("createAdminPublicMediaSignedUploadAction");
      expect(src).toContain("uploadToSignedUrl");
    }

    // RBAC denial: orders-only staff cannot upload to products/*
    vi.spyOn(authGuards, "requireStaff").mockResolvedValueOnce({
      userId: "staff-orders-only",
      username: "staff_orders",
      email: "staff_orders@users.hloimods.local",
      profile: buildSampleProfile({
        id: "staff-orders-only",
        role: "staff",
        staff_permissions: { manage_orders: true },
      }),
    });
    const deniedProducts = await createAdminPublicMediaSignedUploadAction({
      prefix: "products",
      fileName: "cover.png",
      contentType: "image/png",
      fileSize: 64_000,
    });
    expect(deniedProducts.ok).toBe(false);

    // RBAC denial: non-Owner staff with manage_settings cannot upload bank-qr/*
    vi.spyOn(authGuards, "requireStaff").mockResolvedValueOnce({
      userId: "staff-settings",
      username: "staff_settings",
      email: "staff_settings@users.hloimods.local",
      profile: buildSampleProfile({
        id: "staff-settings",
        role: "staff",
        staff_permissions: { manage_settings: true },
      }),
    });
    const deniedQr = await createAdminPublicMediaSignedUploadAction({
      prefix: "bank-qr",
      fileName: "qr.png",
      contentType: "image/png",
      fileSize: 64_000,
    });
    expect(deniedQr.ok).toBe(false);

    // Owner Admin allowed: generates signed upload token & public URL
    vi.spyOn(authGuards, "requireStaff").mockResolvedValueOnce({
      userId: "owner-admin",
      username: "admin",
      email: "admin@users.hloimods.local",
      profile: buildSampleProfile({
        id: "owner-admin",
        role: "admin",
      }),
    });
    const createSignedUploadUrl = vi.fn(async (storagePath: string) => ({
      data: {
        path: storagePath,
        token: "signed-upload-token-v131",
        signedUrl: `https://storage.example.co/upload/${storagePath}?token=signed-upload-token-v131`,
      },
      error: null,
    }));
    const getPublicUrl = vi.fn((storagePath: string) => ({
      data: {
        publicUrl: `https://storage.example.co/object/public/public-media/${storagePath}`,
      },
    }));
    vi.spyOn(adminSupabase, "tryCreateAdminClient").mockReturnValue({
      storage: {
        from: () => ({
          createSignedUploadUrl,
          getPublicUrl,
        }),
      },
    } as unknown as ReturnType<typeof adminSupabase.tryCreateAdminClient>);

    const allowedUpload = await createAdminPublicMediaSignedUploadAction({
      prefix: "products",
      fileName: "box-art.png",
      contentType: "image/png",
      fileSize: 120_000,
    });
    expect(allowedUpload.ok).toBe(true);
    if (allowedUpload.ok) {
      expect(allowedUpload.bucket).toBe("public-media");
      expect(allowedUpload.token).toBe("signed-upload-token-v131");
      expect(allowedUpload.storagePath.startsWith("products/")).toBe(true);
    }
  });

  it("3. [P1-2] Hashes 6-digit recoveryPin with scrypt on registration, resets password on valid PIN, and enforces constant-time uniform rejection", async () => {
    const forgotHtml = renderToStaticMarkup(<ForgotPasswordForm />);
    expect(forgotHtml).toContain('id="forgot-username"');
    expect(forgotHtml).toContain('id="forgot-recovery-pin"');
    expect(forgotHtml).toContain('id="forgot-new-password"');
    expect(forgotHtml).toContain('id="forgot-confirm-password"');
    expect(forgotHtml).toContain("Đặt lại mật khẩu bằng Mã PIN");

    const pinFormHtml = renderToStaticMarkup(
      <RecoveryPinForm hasRecoveryPin={false} />
    );
    expect(pinFormHtml).toContain("Mã PIN");

    const forgotSrc = fs.readFileSync(
      path.join(ROOT, "src/app/(auth)/_components/ForgotPasswordForm.tsx"),
      "utf8"
    );
    expect(forgotSrc).not.toMatch(/#(?:09090b|121217|8b5cf6)\b/i);
    expect(forgotSrc).not.toContain("@/lib/supabase/client");

    vi.spyOn(turnstile, "verifyTurnstileToken").mockResolvedValue({
      success: true,
      configured: true,
    });

    const storedUsers = new Map<
      string,
      {
        id: string;
        username: string;
        password: string;
        user_metadata: Record<string, unknown>;
      }
    >();

    const mockSupabase = {
      auth: {
        signInWithPassword: vi.fn(async () => ({
          data: { user: { id: "u-pin-1" } },
          error: null,
        })),
      },
    };
    const mockAdmin = {
      from: vi.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: (_col: string, val: string) => ({
                maybeSingle: async () => {
                  const found = storedUsers.get(val);
                  return {
                    data: found ? { id: found.id, is_banned: false } : null,
                    error: null,
                  };
                },
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
        };
      }),
      auth: {
        admin: {
          createUser: vi.fn(
            async (payload: {
              email: string;
              password: string;
              user_metadata?: Record<string, unknown>;
            }) => {
              const uname = String(payload.user_metadata?.username ?? "");
              const record = {
                id: "11111111-1111-4111-8111-111111110606",
                username: uname,
                password: payload.password,
                user_metadata: payload.user_metadata ?? {},
              };
              storedUsers.set(uname, record);
              return { data: { user: { id: record.id } }, error: null };
            }
          ),
          getUserById: vi.fn(async (id: string) => {
            const match = [...storedUsers.values()].find((u) => u.id === id);
            return {
              data: {
                user: match
                  ? { id: match.id, user_metadata: match.user_metadata }
                  : null,
              },
              error: null,
            };
          }),
          updateUserById: vi.fn(
            async (id: string, attrs: { password?: string }) => {
              const match = [...storedUsers.values()].find((u) => u.id === id);
              if (match && attrs.password) {
                match.password = attrs.password;
              }
              return { data: { user: { id } }, error: null };
            }
          ),
        },
      },
    };

    vi.spyOn(serverSupabase, "tryCreateClient").mockResolvedValue(
      mockSupabase as unknown as Awaited<
        ReturnType<typeof serverSupabase.tryCreateClient>
      >
    );
    vi.spyOn(adminSupabase, "tryCreateAdminClient").mockReturnValue(
      mockAdmin as unknown as ReturnType<
        typeof adminSupabase.tryCreateAdminClient
      >
    );

    const regRes = await inlineRegisterAction({
      username: "pin_user_01",
      password: "OldPassword123",
      confirmPassword: "OldPassword123",
      recoveryPin: "482915",
      turnstileToken: "ok-token",
    });
    expect(regRes.ok).toBe(true);

    const saved = storedUsers.get("pin_user_01")!;
    expect(JSON.stringify(saved.user_metadata)).not.toContain("482915");
    const pinMeta = saved.user_metadata.recovery_pin_v1 as {
      salt: string;
      hash: string;
      updated_at: string;
    };
    expect(pinMeta.salt).toMatch(/^[0-9a-f]{32}$/);
    expect(pinMeta.hash).toMatch(/^[0-9a-f]{64}$/);

    const timingSpy = vi.spyOn(crypto, "timingSafeEqual");

    const wrongPinRes = await resetPasswordWithPinAction({
      username: "pin_user_01",
      recoveryPin: "000000",
      newPassword: "NewPassword789",
      confirmPassword: "NewPassword789",
      turnstileToken: "ok-token",
    });
    expect(wrongPinRes.ok).toBe(false);

    const unknownUserRes = await resetPasswordWithPinAction({
      username: "nonexistent_ghost",
      recoveryPin: "482915",
      newPassword: "NewPassword789",
      confirmPassword: "NewPassword789",
      turnstileToken: "ok-token",
    });
    expect(unknownUserRes.ok).toBe(false);
    expect(unknownUserRes.message).toBe(wrongPinRes.message);
    // Constant-time comparison executed for BOTH existing and missing user
    expect(timingSpy).toHaveBeenCalledTimes(2);

    const validResetRes = await resetPasswordWithPinAction({
      username: "pin_user_01",
      recoveryPin: "482915",
      newPassword: "NewPassword789",
      confirmPassword: "NewPassword789",
      turnstileToken: "ok-token",
    });
    expect(validResetRes.ok).toBe(true);
    expect(saved.password).toBe("NewPassword789");
  });

  it("4. [P1-3, P3-3, P3-6 & P1-4] Disables default hero-blocking popup, enforces dialog ARIA without duplicate 'Thông báo hệ thống' badge, and enables Zod jitless", () => {
    expect(z.config().jitless).toBe(true);
    expect(DEFAULT_SITE_SETTINGS.global_announcement.enabled).toBe(false);

    const upgradedDefaultPopup = parseSiteSettingsWithFallback({
      ...DEFAULT_SITE_SETTINGS,
      global_announcement: {
        ...DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS,
        enabled: true,
      },
    });
    expect(upgradedDefaultPopup.global_announcement.enabled).toBe(false);

    const preservedCustomPopup = parseSiteSettingsWithFallback({
      ...DEFAULT_SITE_SETTINGS,
      global_announcement: {
        ...DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS,
        enabled: true,
        title: "Sự kiện Mở Bán Tháng 12",
        content_md: "Nhập mã **VAULT10** giảm 10% cho mọi gói License Key!",
      },
    });
    expect(preservedCustomPopup.global_announcement.enabled).toBe(true);

    const modalHtml = renderToStaticMarkup(
      <GlobalBroadcastModal
        announcement={{
          ...DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS,
          enabled: true,
          level: "info",
          title: "Thông báo hằng ngày",
        }}
      />
    );
    expect(modalHtml).toContain('role="dialog"');
    expect(modalHtml).toContain('aria-modal="true"');
    expect(modalHtml).not.toContain("Thông báo hệ thống");
  });

  it("5. [P1-5, P1-6 & P3-5] Resolves https://hloimodz.onrender.com from forwarded headers when NEXT_PUBLIC_SITE_URL is unset across metadata, robots, and sitemap", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_HOSTNAME", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    vi.stubEnv("VERCEL_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    mockRequestHeaders = new Headers({
      "x-forwarded-host": "hloimodz.onrender.com",
      "x-forwarded-proto": "https",
    });

    const runtimeBase = await resolveRuntimeSiteBaseUrl();
    expect(runtimeBase).toBe("https://hloimodz.onrender.com");

    const metadataChecks = await Promise.all([
      generateSupportMetadata(),
      generateTermsMetadata(),
      generatePrivacyMetadata(),
      generateRefundMetadata(),
      generateStoreMetadata({ searchParams: Promise.resolve({}) }),
    ]);

    const expectedPaths = [
      "/support",
      "/terms",
      "/privacy",
      "/refund-policy",
      "/store",
    ];

    metadataChecks.forEach((meta, idx) => {
      const expectedCanonical = `https://hloimodz.onrender.com${expectedPaths[idx]}`;
      expect(meta.alternates?.canonical).toBe(expectedCanonical);
      expect(JSON.stringify(meta)).not.toContain("localhost:3000");

      const og = meta.openGraph as {
        type?: string;
        siteName?: string;
        url?: string;
        images?: Array<{ url: string; width?: number; height?: number }>;
      };
      expect(og?.type).toBe("website");
      expect(og?.siteName).toBeTruthy();
      expect(og?.url).toBe(expectedCanonical);
      expect(og?.images?.[0]?.url).toBe(
        "https://hloimodz.onrender.com/opengraph-image"
      );
      expect(og?.images?.[0]?.width).toBe(1200);
      expect(og?.images?.[0]?.height).toBe(630);
    });

    const robotsCfg = await Promise.resolve(robots());
    expect(robotsCfg.sitemap).toBe("https://hloimodz.onrender.com/sitemap.xml");
    expect(JSON.stringify(robotsCfg)).not.toContain("localhost:3000");

    const sitemapEntries = await sitemap();
    expect(sitemapEntries.length).toBeGreaterThanOrEqual(6);
    for (const entry of sitemapEntries) {
      expect(entry.url.startsWith("https://hloimodz.onrender.com/")).toBe(true);
      expect(entry.url).not.toContain("localhost:3000");
    }
  });

  it("6. [P2-1, P2-2, P2-4, P2-5, P2-6, P2-7, P2-8, P3-2 & P3-4] Verifies video player, StoreFilterBar reset, single-track marquee links, HTTP 403 AdminGate, consistent 5/6/7th lockout, neutral duplicate username, honest llms.txt, and PWA manifest + apple-icon", async () => {
    // P2-1: HeroWorkflowVideoPanel always renders real <video>
    const videoHtml = renderToStaticMarkup(<HeroWorkflowVideoPanel />);
    expect((videoHtml.match(/<video\b/g) ?? []).length).toBe(1);
    expect(videoHtml).not.toContain("<img");

    // P2-2: StoreFilterBar bidirectional mode=free <-> price reset contract
    const filterSrc = fs.readFileSync(
      path.join(ROOT, "src/components/store/StoreFilterBar.tsx"),
      "utf8"
    );
    expect(filterSrc).toContain('next.mode === "free" && hasPositivePrice ? "all"');
    expect(filterSrc).toContain('(nextMin || nextMax) && mode === "free" ? "all"');
    const filterHtml = renderToStaticMarkup(
      <StoreFilterBar
        categories={[]}
        initialQuery=""
        initialCategory=""
        initialSort="featured"
        initialInStock={false}
        initialMode="free"
      />
    );
    expect(filterHtml).toContain("Miễn phí (0 ₫)");
    expect(filterHtml).toContain("Dưới 100k");

    // P2-4 & P3-2: HomeLoopMarquee renders <a> links ONLY in Track A (0 duplicate <a> in Track B, 0 nameless <a>)
    const marqueeHtml = renderToStaticMarkup(
      <HomeLoopMarquee workingHoursStart="08:00" workingHoursEnd="23:00" />
    );
    const anchorMatches = [...marqueeHtml.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)];
    expect(anchorMatches).toHaveLength(3);
    for (const m of anchorMatches) {
      const plainText = m[1]!.replace(/<[^>]+>/g, "").trim();
      expect(plainText.length).toBeGreaterThan(5);
    }

    // P2-5: next.config.ts authInterrupts + AdminLayout calls forbidden() -> HTTP 403
    expect(nextConfig.experimental?.authInterrupts).toBe(true);
    const forbiddenHtml = renderToStaticMarkup(<AdminForbiddenPage />);
    expect(forbiddenHtml).toContain("403 · Forbidden");

    vi.spyOn(authGuards, "getAdminPageAccessOrRedirect").mockResolvedValueOnce({
      allowed: false,
      code: "FORBIDDEN",
      ctx: {
        userId: "member-1",
        username: "member_1",
        email: "member_1@users.hloimods.local",
        profile: buildSampleProfile({ id: "member-1", role: "member" }),
      },
    });
    const layoutTree = AdminLayout({
      children: null,
    }) as React.ReactElement<{ children: React.ReactElement }>;
    const adminGateComponent = layoutTree.props.children.type as (props: {
      children: React.ReactNode;
    }) => Promise<unknown>;
    await expect(adminGateComponent({ children: null })).rejects.toThrow(
      "NEXT_HTTP_ACCESS_FALLBACK;403"
    );
    expect(forbiddenMock).toHaveBeenCalledTimes(1);

    // P2-6: Consecutive wrong logins return consistent countdown lockout on attempts 5, 6, and 7
    resetRateLimitL1Cache();
    vi.spyOn(turnstile, "verifyTurnstileToken").mockResolvedValue({
      success: true,
      configured: true,
    });
    vi.spyOn(adminSupabase, "tryCreateAdminClient").mockReturnValue(null);
    vi.spyOn(serverSupabase, "tryCreateClient").mockResolvedValue({
      auth: {
        signInWithPassword: vi.fn(async () => ({
          data: { user: null },
          error: { message: "Invalid login credentials" },
        })),
      },
    } as unknown as Awaited<ReturnType<typeof serverSupabase.tryCreateClient>>);

    const attemptMessages: string[] = [];
    for (let i = 1; i <= 7; i += 1) {
      const res = await inlineLoginAction({
        username: "lockout_target",
        password: "WrongPassword123",
        turnstileToken: "ok-token",
      });
      expect(res.ok).toBe(false);
      attemptMessages.push(res.message ?? "");
    }
    for (let idx = 0; idx < 4; idx += 1) {
      expect(attemptMessages[idx]).toBe(
        "Tên đăng nhập hoặc mật khẩu không chính xác."
      );
    }
    for (let idx = 4; idx < 7; idx += 1) {
      expect(attemptMessages[idx]).toMatch(
        /^Tài khoản này đang có quá nhiều lần thử đăng nhập\. Vui lòng thử lại sau \d+ giây\.$/
      );
    }

    // P2-7: Duplicate username registration returns neutral anti-enumeration copy
    vi.spyOn(adminSupabase, "tryCreateAdminClient").mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: "existing-user-id" },
              error: null,
            }),
          }),
        }),
      }),
    } as unknown as ReturnType<typeof adminSupabase.tryCreateAdminClient>);

    const dupReg = await inlineRegisterAction({
      username: "taken_user",
      password: "SafePassword123",
      confirmPassword: "SafePassword123",
      turnstileToken: "ok-token",
    });
    expect(dupReg.ok).toBe(false);
    expect(dupReg.message).toBe(
      "Không thể tạo tài khoản với tên đăng nhập này. Vui lòng chọn tên khác."
    );
    expect(dupReg.fieldErrors?.username).toEqual([
      "Tên đăng nhập này không khả dụng.",
    ]);

    // P2-8: llms.txt & llms-full.txt omit ZaloPay when unconfigured
    vi.stubEnv("ZALOPAY_APP_ID", "");
    vi.stubEnv("ZALOPAY_KEY1", "");
    vi.stubEnv("ZALOPAY_KEY2", "");
    const llmsRes = await getLlmsRoute(
      new Request("https://hloimodz.onrender.com/llms.txt")
    );
    const llmsText = await llmsRes.text();
    expect(llmsText).toContain("HLM+9 số");
    expect(llmsText).not.toContain("ZaloPay");

    const llmsFullRes = await getLlmsFullRoute(
      new Request("https://hloimodz.onrender.com/llms-full.txt")
    );
    expect(await llmsFullRes.text()).not.toContain("ZaloPay");

    // P3-4: PWA manifest() & AppleIcon()
    const pwaManifest = await manifest();
    expect(pwaManifest.display).toBe("standalone");
    expect(pwaManifest.start_url).toBe("/");
    expect(pwaManifest.theme_color).toBe("#09090B");
    expect(pwaManifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          src: "/apple-icon",
          sizes: "180x180",
          type: "image/png",
        }),
      ])
    );

    expect(appleIconSize).toEqual({ width: 180, height: 180 });
    expect(appleIconContentType).toBe("image/png");
    const iconResponse = AppleIcon();
    expect(iconResponse.status).toBe(200);
    expect(iconResponse.headers.get("content-type")).toContain("image/png");
  });
});

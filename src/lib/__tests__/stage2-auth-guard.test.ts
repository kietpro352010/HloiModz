import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  AuthorizationError,
  evaluateStaffAccess,
  requirePermission,
  requireStaff,
} from "@/lib/auth/guards";
import {
  formatAccountHandle,
  usernameToInternalEmail,
} from "@/lib/auth/username";
import { isBypassedProxyPath, isProtectedProxyPath } from "@/lib/auth/routes";
import {
  isTurnstileConfigured,
  verifyTurnstileToken,
} from "@/lib/auth/turnstile";
import * as supabaseServer from "@/lib/supabase/server";
import type { Profile } from "@/lib/supabase/types";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { getPaginationRange } from "@/lib/utils/pagination";
import {
  RATE_LIMIT_PRESETS,
  checkPostgresRateLimit,
  type PostgresRateLimitAdapter,
} from "@/lib/utils/rate-limit";
import { sanitizeNextPath } from "@/lib/utils/redirect";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from "@/lib/validation/auth";
import {
  DEFAULT_SITE_SETTINGS,
  SiteSettingsSchema,
  parseSiteSettingsWithFallback,
} from "@/lib/validation/settings";
import { proxy } from "@/proxy";

function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    username: "test_user",
    email: "user@hloimods.test",
    full_name: "Test User",
    avatar_url: null,
    role: "member",
    staff_permissions: {},
    balance: 0,
    is_banned: false,
    banned_reason: null,
    created_at: "2026-11-28T00:00:00Z",
    updated_at: "2026-11-28T00:00:00Z",
    ...overrides,
  };
}

describe("Stage 2 — Validation, Security Guards, Proxy & Rate Limiter", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  describe("Zod Auth Schemas (Username Auth)", () => {
    it("trims and lowercases username on loginSchema and rejects invalid characters or blank password", () => {
      const valid = loginSchema.safeParse({
        username: "  HLoi_User01 ",
        password: "  Secret123! ",
      });
      expect(valid.success).toBe(true);
      if (valid.success) {
        expect(valid.data.username).toBe("hloi_user01");
        expect(valid.data.password).toBe("  Secret123! ");
        expect(usernameToInternalEmail(valid.data.username)).toBe(
          "hloi_user01@users.hloimods.local"
        );
      }

      const badChars = loginSchema.safeParse({
        username: "user@gmail.com",
        password: "Secret123!",
      });
      expect(badChars.success).toBe(false);

      const blankPw = loginSchema.safeParse({
        username: "valid_user",
        password: "   ",
      });
      expect(blankPw.success).toBe(false);
    });

    it("blocks reserved 'admin' username and common weak passwords on registerSchema, validates password confirmation, and formats handles", () => {
      const reservedAdmin = registerSchema.safeParse({
        username: "ADMIN",
        password: "ValidPass#2026",
        confirmPassword: "ValidPass#2026",
      });
      expect(reservedAdmin.success).toBe(false);

      const tooShortOrMissingClass = [
        "Abc123",
        "1234567",
        "abcdefg",
      ];
      for (const badPw of tooShortOrMissingClass) {
        const res = registerSchema.safeParse({
          username: "member_01",
          password: badPw,
          confirmPassword: badPw,
        });
        expect(res.success).toBe(false);
      }

      const mismatch = registerSchema.safeParse({
        username: "member_01",
        password: "ValidPass#2026",
        confirmPassword: "OtherPass#2026",
      });
      expect(mismatch.success).toBe(false);

      const validReg = registerSchema.safeParse({
        username: "Member_02",
        password: "hloi99!",
        confirmPassword: "hloi99!",
      });
      expect(validReg.success).toBe(true);

      const shortReset = resetPasswordSchema.safeParse({
        password: "123",
        confirmPassword: "123",
      });
      expect(shortReset.success).toBe(false);

      const validForgot = forgotPasswordSchema.safeParse({
        username: "  Member_03 ",
      });
      expect(validForgot.success).toBe(true);
      if (validForgot.success) {
        expect(validForgot.data.username).toBe("member_03");
      }

      expect(
        formatAccountHandle({ email: "admin@users.hloimods.local" })
      ).toBe("admin");
      expect(
        formatAccountHandle({
          username: "hloi_vip",
          email: "hloi_vip@users.hloimods.local",
        })
      ).toBe("hloi_vip");
    });
  });

  describe("SiteSettingsSchema & CSS Injection Protection", () => {
    it("accepts DEFAULT_SITE_SETTINGS and seeded site_settings JSON from supabase/seed.sql", () => {
      expect(SiteSettingsSchema.safeParse(DEFAULT_SITE_SETTINGS).success).toBe(
        true
      );

      const seedSql = fs.readFileSync(
        path.join(process.cwd(), "supabase/seed.sql"),
        "utf8"
      );
      const match = seedSql.match(
        /INSERT INTO public\.site_settings \(id, data\)\s*VALUES \(\s*1,\s*'([\s\S]*?)'::jsonb\s*\)/
      );
      expect(match?.[1]).toBeTruthy();
      const seedSettings = JSON.parse(match![1]!);
      const parsed = SiteSettingsSchema.safeParse(seedSettings);
      expect(parsed.success).toBe(true);
    });

    it("rejects CSS injection payloads and non-#RRGGBB theme colors", () => {
      const maliciousColors = [
        "#06060A; background: url(https://evil.test)",
        "red",
        "#fff",
        "expression(alert(1))",
        "#06060A</style><script>alert(1)</script>",
        "#GGGGGG",
      ];

      for (const badColor of maliciousColors) {
        const candidate = {
          ...DEFAULT_SITE_SETTINGS,
          theme: {
            ...DEFAULT_SITE_SETTINGS.theme,
            accent_primary: badColor,
          },
        };
        const res = SiteSettingsSchema.safeParse(candidate);
        expect(res.success).toBe(false);
        expect(parseSiteSettingsWithFallback(candidate)).toEqual(
          DEFAULT_SITE_SETTINGS
        );
      }
    });

    it("rejects javascript: URLs and inverted deposit limits", () => {
      const badLink = {
        ...DEFAULT_SITE_SETTINGS,
        hero: {
          ...DEFAULT_SITE_SETTINGS.hero,
          primary_cta_href: "javascript:alert(1)",
        },
      };
      expect(SiteSettingsSchema.safeParse(badLink).success).toBe(false);

      const badDepositBounds = {
        ...DEFAULT_SITE_SETTINGS,
        deposit_min_vnd: 500000,
        deposit_max_vnd: 100000,
      };
      expect(SiteSettingsSchema.safeParse(badDepositBounds).success).toBe(false);
    });
  });

  describe("sanitizeNextPath Open-Redirect Protection", () => {
    it("allows valid internal paths with query and hash", () => {
      expect(sanitizeNextPath("/account")).toBe("/account");
      expect(sanitizeNextPath("/orders/HLOI-20261128-ABC123?tab=keys#top")).toBe(
        "/orders/HLOI-20261128-ABC123?tab=keys#top"
      );
      expect(sanitizeNextPath("/admin/products?page=2")).toBe(
        "/admin/products?page=2"
      );
    });

    it("rejects external, protocol-relative, backslash, encoded-slash, and control-char inputs", () => {
      const attacks = [
        "https://evil.com",
        "http://evil.com/account",
        "//evil.com",
        "///evil.com",
        "/\\evil.com",
        "/%2fevil.com",
        "/%5cevil.com",
        "javascript:alert(1)",
        "/account\r\nLocation: https://evil.com",
        "account",
        "",
        null,
        undefined,
      ];

      for (const input of attacks) {
        expect(sanitizeNextPath(input, "/account")).toBe("/account");
      }
    });
  });

  describe("3-Layer RBAC Guards & Policy Evaluator", () => {
    it("enforces 401 unauthenticated, 403 banned, 403 member, and granular staff permissions", () => {
      expect(evaluateStaffAccess(null)).toEqual({
        ok: false,
        status: 401,
        code: "UNAUTHORIZED",
      });

      expect(
        evaluateStaffAccess(makeProfile({ role: "admin", is_banned: true }))
      ).toEqual({
        ok: false,
        status: 403,
        code: "ACCOUNT_BANNED",
      });

      expect(evaluateStaffAccess(makeProfile({ role: "member" }))).toEqual({
        ok: false,
        status: 403,
        code: "FORBIDDEN",
      });

      const staffOrders = makeProfile({
        role: "staff",
        staff_permissions: { manage_orders: true },
      });
      expect(evaluateStaffAccess(staffOrders)).toEqual({ ok: true });
      expect(evaluateStaffAccess(staffOrders, "manage_orders")).toEqual({
        ok: true,
      });
      expect(evaluateStaffAccess(staffOrders, "manage_users")).toEqual({
        ok: false,
        status: 403,
        code: "FORBIDDEN",
      });

      const admin = makeProfile({ role: "admin" });
      expect(evaluateStaffAccess(admin, "manage_settings")).toEqual({
        ok: true,
      });
    });

    it("throws AuthorizationError(403) from requireStaff() and requirePermission() when unauthorized", async () => {
      const staffProfile = makeProfile({
        role: "staff",
        staff_permissions: { manage_products: true },
      });

      const fakeSupabase = {
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: staffProfile.id, email: staffProfile.email } },
            error: null,
          }),
        },
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: staffProfile,
                error: null,
              }),
            }),
          }),
        }),
      };

      vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue(
        fakeSupabase as never
      );

      // Staff with manage_products passes requireStaff() and requirePermission("manage_products")
      await expect(requireStaff()).resolves.toMatchObject({
        userId: staffProfile.id,
      });
      await expect(requirePermission("manage_products")).resolves.toMatchObject(
        {
          userId: staffProfile.id,
        }
      );

      // Staff lacking manage_orders receives AuthorizationError with status 403
      await expect(requirePermission("manage_orders")).rejects.toMatchObject({
        name: "AuthorizationError",
        status: 403,
        code: "FORBIDDEN",
      });
      await expect(requirePermission("manage_orders")).rejects.toBeInstanceOf(
        AuthorizationError
      );
    });
  });

  describe("src/proxy.ts Route Protection & Payment/Cron Bypass", () => {
    it("identifies protected and bypassed route prefixes accurately", () => {
      expect(isProtectedProxyPath("/account")).toBe(true);
      expect(isProtectedProxyPath("/deposit")).toBe(true);
      expect(isProtectedProxyPath("/transactions")).toBe(true);
      expect(isProtectedProxyPath("/orders/HLOI-1")).toBe(true);
      expect(isProtectedProxyPath("/admin/users")).toBe(true);
      expect(isProtectedProxyPath("/store")).toBe(false);

      expect(isBypassedProxyPath("/api/payments/zalopay/callback")).toBe(true);
      expect(isBypassedProxyPath("/api/cron/reconcile-deposits")).toBe(true);
    });

    it("redirects unauthenticated protected paths to /login?next=... and bypasses callback/cron", async () => {
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

      const accountRes = await proxy(
        new NextRequest("http://localhost:3000/account?tab=profile")
      );
      expect(accountRes.status).toBe(307);
      expect(accountRes.headers.get("location")).toBe(
        "http://localhost:3000/login?next=%2Faccount%3Ftab%3Dprofile"
      );

      const adminRes = await proxy(
        new NextRequest("http://localhost:3000/admin/orders")
      );
      expect(adminRes.status).toBe(307);
      expect(adminRes.headers.get("location")).toBe(
        "http://localhost:3000/login?next=%2Fadmin%2Forders"
      );

      const callbackRes = await proxy(
        new NextRequest("http://localhost:3000/api/payments/zalopay/callback", {
          method: "POST",
        })
      );
      expect(callbackRes.status).toBe(200);
      expect(callbackRes.headers.get("location")).toBeNull();

      const cronRes = await proxy(
        new NextRequest("http://localhost:3000/api/cron/reconcile-deposits")
      );
      expect(cronRes.status).toBe(200);
      expect(cronRes.headers.get("location")).toBeNull();
    });
  });

  describe("Errors, Pagination & Turnstile", () => {
    it("maps RPC error codes to clear Vietnamese messages", () => {
      expect(mapRpcErrorToVietnamese({ message: "INSUFFICIENT_BALANCE" })).toContain(
        "Số dư ví không đủ"
      );
      expect(mapRpcErrorToVietnamese("OUT_OF_STOCK")).toContain("hết hàng");
      expect(mapRpcErrorToVietnamese("ACCOUNT_BANNED")).toContain("bị khóa");
      expect(mapRpcErrorToVietnamese("ALREADY_REFUNDED")).toContain("hoàn tiền");
      expect(mapRpcErrorToVietnamese("EMPTY_REASON")).toContain("lý do");
      expect(mapRpcErrorToVietnamese({ code: "42501" })).toContain("không có quyền");
      expect(mapRpcErrorToVietnamese("UNKNOWN_SQL_DETAIL")).toBe(
        "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau."
      );
    });

    it("computes 20 rows/page range and clamps bounds", () => {
      expect(getPaginationRange(1)).toEqual({
        page: 1,
        pageSize: 20,
        from: 0,
        to: 19,
        totalPages: null,
      });
      expect(getPaginationRange("2")).toEqual({
        page: 2,
        pageSize: 20,
        from: 20,
        to: 39,
        totalPages: null,
      });
      expect(getPaginationRange(-5, 20, 45)).toEqual({
        page: 1,
        pageSize: 20,
        from: 0,
        to: 19,
        totalPages: 3,
      });
      expect(getPaginationRange(99, 20, 45)).toEqual({
        page: 3,
        pageSize: 20,
        from: 40,
        to: 59,
        totalPages: 3,
      });
    });

    it("reports unconfigured Turnstile honestly and rejects empty tokens when configured", async () => {
      vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "");
      vi.stubEnv("TURNSTILE_SECRET_KEY", "");
      expect(isTurnstileConfigured()).toBe(false);
      await expect(verifyTurnstileToken("")).resolves.toEqual({
        success: true,
        configured: false,
      });

      vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "0x4AAAAAAA_test_site_key");
      vi.stubEnv("TURNSTILE_SECRET_KEY", "0x4AAAAAAA_test_secret_key");
      expect(isTurnstileConfigured()).toBe(true);
      const missingTokenRes = await verifyTurnstileToken("");
      expect(missingTokenRes.success).toBe(false);
      expect(missingTokenRes.configured).toBe(true);
    });
  });

  describe("Postgres public.rate_limits Window Enforcement (PGlite)", () => {
    it("enforces 5/min auth limit and resets after window expiration", async () => {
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
        CREATE TABLE auth.users (id uuid PRIMARY KEY);
        CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid; $$;
      `);

      const schemaSql = fs.readFileSync(
        path.join(process.cwd(), "supabase/migrations/202611280001_schema.sql"),
        "utf8"
      );
      await db.exec(schemaSql);

      const adapter: PostgresRateLimitAdapter = {
        async getRow(key) {
          const res = await db.query<{
            key: string;
            window_start: Date | string;
            count: number;
          }>(
            "SELECT key, window_start, count FROM public.rate_limits WHERE key = $1",
            [key]
          );
          const row = res.rows[0];
          if (!row) return null;
          return {
            key: row.key,
            window_start: new Date(row.window_start).toISOString(),
            count: row.count,
          };
        },
        async insertRow(key, windowStartIso, count) {
          try {
            await db.query(
              "INSERT INTO public.rate_limits (key, window_start, count) VALUES ($1, $2::timestamptz, $3)",
              [key, windowStartIso, count]
            );
            return true;
          } catch {
            return false;
          }
        },
        async resetWindow(key, previousWindowStartIso, newWindowStartIso) {
          const res = await db.query<{ key: string }>(
            "UPDATE public.rate_limits SET window_start = $3::timestamptz, count = 1 WHERE key = $1 AND window_start = $2::timestamptz RETURNING key",
            [key, previousWindowStartIso, newWindowStartIso]
          );
          return res.rows.length > 0;
        },
        async incrementCount(key, expectedWindowStartIso, expectedCount) {
          const res = await db.query<{ key: string }>(
            "UPDATE public.rate_limits SET count = $3 + 1 WHERE key = $1 AND window_start = $2::timestamptz AND count = $3 RETURNING key",
            [key, expectedWindowStartIso, expectedCount]
          );
          return res.rows.length > 0;
        },
      };

      const t0 = new Date("2026-11-28T10:00:00.000Z");
      for (let i = 0; i < 5; i += 1) {
        const res = await checkPostgresRateLimit(
          adapter,
          "auth:login:127.0.0.1",
          RATE_LIMIT_PRESETS.auth,
          new Date(t0.getTime() + i * 1000)
        );
        expect(res.allowed).toBe(true);
        expect(res.remaining).toBe(4 - i);
        expect(res.source).toBe("postgres");
      }

      const blocked = await checkPostgresRateLimit(
        adapter,
        "auth:login:127.0.0.1",
        RATE_LIMIT_PRESETS.auth,
        new Date(t0.getTime() + 10_000)
      );
      expect(blocked.allowed).toBe(false);
      expect(blocked.remaining).toBe(0);
      expect(blocked.source).toBe("postgres");

      // After 61 seconds, window resets cleanly
      const resetRes = await checkPostgresRateLimit(
        adapter,
        "auth:login:127.0.0.1",
        RATE_LIMIT_PRESETS.auth,
        new Date(t0.getTime() + 61_000)
      );
      expect(resetRes.allowed).toBe(true);
      expect(resetRes.remaining).toBe(4);
      expect(resetRes.source).toBe("postgres");

      await db.close();
    });
  });
});

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  GET as cronGet,
  POST as cronPost,
} from "@/app/api/cron/reconcile-deposits/route";
import { POST as callbackPost } from "@/app/api/payments/zalopay/callback/route";
import { POST as createDepositPost } from "@/app/api/payments/zalopay/create/route";
import { GET as statusGet } from "@/app/api/payments/zalopay/status/route";
import * as authGuards from "@/lib/auth/guards";
import {
  ZaloPayProvider,
  computeCreateMac,
  computeQueryMac,
  generateAppTransId,
  verifyCallbackMac,
} from "@/lib/payments/zalopay";
import * as siteSettings from "@/lib/settings/site-settings";
import * as supabaseAdmin from "@/lib/supabase/admin";
import type { Deposit, Profile } from "@/lib/supabase/types";
import * as rateLimit from "@/lib/utils/rate-limit";
import { DEFAULT_SITE_SETTINGS } from "@/lib/validation/settings";
import {
  createDepositAmountSchema,
  profileUpdateSchema,
} from "@/lib/validation/payment";

const TEST_USER_ID = "11111111-1111-4111-8111-111111111111";
const TEST_DEPOSIT_ID = "22222222-2222-4222-8222-222222222222";

function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: TEST_USER_ID,
    username: "test_member",
    email: "member@hloimods.test",
    full_name: "Test Member",
    avatar_url: null,
    role: "member",
    staff_permissions: {},
    balance: 0,
    is_banned: false,
    banned_reason: null,
    created_at: "2026-11-28T00:00:00.000Z",
    updated_at: "2026-11-28T00:00:00.000Z",
    ...overrides,
  };
}

function makeDeposit(overrides: Partial<Deposit> = {}): Deposit {
  return {
    id: TEST_DEPOSIT_ID,
    user_id: TEST_USER_ID,
    provider: "zalopay",
    amount: 50000,
    requested_amount: null,
    status: "pending",
    app_trans_id: "261128_0123456789abcdef0123",
    zp_trans_id: null,
    order_url: "https://sb-openapi.zalopay.vn/order/demo",
    qr_code: "000201010212...",
    raw_callback: null,
    error_note: null,
    transfer_note: null,
    user_note: null,
    reviewed_by: null,
    reviewed_at: null,
    expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    paid_at: null,
    last_queried_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

function stubZaloPayEnv() {
  vi.stubEnv("ZALOPAY_APP_ID", "2553");
  vi.stubEnv("ZALOPAY_KEY1", "PcY4iZIKFCIdgZvA6ueMcMHHUbRLYjPL");
  vi.stubEnv("ZALOPAY_KEY2", "kLtgPl8HHhfvMuDHPwKfgfsY4Ydm9eIz");
  vi.stubEnv("ZALOPAY_ENDPOINT", "https://sb-openapi.zalopay.vn/v2");
  vi.stubEnv(
    "ZALOPAY_CALLBACK_URL",
    "https://hloimods.test/api/payments/zalopay/callback"
  );
}

async function setupPGliteSchema(): Promise<PGlite> {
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
  `);

  for (const relPath of [
    "supabase/migrations/202611280001_schema.sql",
    "supabase/migrations/202611280002_helpers_and_rpcs.sql",
    "supabase/migrations/202611280003_rls_and_storage.sql",
    "supabase/migrations/202611280004_stage5_stage6_rpcs.sql",
    "supabase/migrations/202611290005_v3_optimizations.sql",
    "supabase/migrations/202611290006_v4_manual_and_free_modes.sql",
    "supabase/migrations/202611290007_v4_1_security_and_admin_ux.sql",
    "supabase/migrations/202611290008_v4_2_username_auth_and_default_admin.sql",
  ]) {
    const sql = fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
    await db.exec(sql);
  }

  await db.exec(`
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;
  `);

  return db;
}

describe("Stage 4 — PaymentProvider, ZaloPay v2, API Routes, Cron & Wallet Integrity", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  describe("Validation Schemas (payment.ts)", () => {
    it("enforces integer VND deposit bounds and safe profile updates", () => {
      const schema = createDepositAmountSchema(10_000, 10_000_000);
      expect(schema.safeParse(10_000).success).toBe(true);
      expect(schema.safeParse(10_000_000).success).toBe(true);
      expect(schema.safeParse(9_999).success).toBe(false);
      expect(schema.safeParse(10_000_001).success).toBe(false);
      expect(schema.safeParse(50_000.5).success).toBe(false);

      const okProfile = profileUpdateSchema.safeParse({
        full_name: "  Hoang Loi  ",
        avatar_url: "  ",
      });
      expect(okProfile.success).toBe(true);
      if (okProfile.success) {
        expect(okProfile.data.full_name).toBe("Hoang Loi");
        expect(okProfile.data.avatar_url).toBeNull();
      }

      expect(
        profileUpdateSchema.safeParse({
          full_name: "User",
          avatar_url: "https://cdn.example.com/a.png",
        }).success
      ).toBe(true);

      expect(
        profileUpdateSchema.safeParse({
          full_name: "User",
          avatar_url: "http://insecure.example.com/a.png",
        }).success
      ).toBe(false);

      expect(
        profileUpdateSchema.safeParse({
          full_name: "User",
          avatar_url: "javascript:alert(1)",
        }).success
      ).toBe(false);
    });
  });

  describe("ZaloPay Transaction ID & HMAC-SHA256 Fixed Vectors", () => {
    it("generates app_trans_id using Asia/Ho_Chi_Minh yymmdd_ prefix and length <= 40", () => {
      // 2026-11-28T17:30:00Z is 2026-11-29 00:30:00 in Asia/Ho_Chi_Minh (UTC+7)
      const vnMidnightPlus = new Date("2026-11-28T17:30:00.000Z");
      const id1 = generateAppTransId(vnMidnightPlus);
      const id2 = generateAppTransId(vnMidnightPlus);

      expect(id1).toMatch(/^261129_[0-9a-f]{20}$/);
      expect(id1.length).toBeLessThanOrEqual(40);
      expect(id1).not.toBe(id2);
    });

    it("computes deterministic create/query HMAC-SHA256 and verifies callback MAC with timingSafeEqual", () => {
      const key1 = "PcY4iZIKFCIdgZvA6ueMcMHHUbRLYjPL";
      const key2 = "kLtgPl8HHhfvMuDHPwKfgfsY4Ydm9eIz";

      // Fixed test vector for create MAC
      const createParams = {
        app_id: 2553,
        app_trans_id: "261128_00000000000000000001",
        app_user: "member@hloimods.test",
        amount: 50000,
        app_time: 1795860000000,
        embed_data: '{"redirecturl":"https://hloimods.test/deposit"}',
        item: '[{"itemid":"wallet_topup","itemprice":50000}]',
      };
      const expectedCreateInput =
        '2553|261128_00000000000000000001|member@hloimods.test|50000|1795860000000|{"redirecturl":"https://hloimods.test/deposit"}|[{"itemid":"wallet_topup","itemprice":50000}]';
      const expectedCreateMac = crypto
        .createHmac("sha256", key1)
        .update(expectedCreateInput, "utf8")
        .digest("hex");

      expect(computeCreateMac(key1, createParams)).toBe(expectedCreateMac);
      expect(computeCreateMac(key1, createParams)).toBe(
        "93ddb3bd24a8d1c116206fcd0927a512f40ce22d32405c9af0a7fed6cc0fa547"
      );

      // Fixed test vector for query MAC
      expect(computeQueryMac(key1, 2553, "261128_00000000000000000001")).toBe(
        "33916791fd7613dce8be04ed3ccac7af4d4ee7746a85f4873e1f31c74a5fa739"
      );

      // Fixed test vector for callback MAC verification
      const fixedData =
        '{"app_id":2553,"app_trans_id":"261128_00000000000000000001","zp_trans_id":261128000000001,"amount":50000}';
      const fixedMac =
        "e7a2eae3187e9c91e4813f2071a800f202b4b557932cafc17c4d5c38168112cc";

      expect(verifyCallbackMac(key2, fixedData, fixedMac)).toBe(true);
      expect(verifyCallbackMac(key2, fixedData, fixedMac.toUpperCase())).toBe(
        true
      );
      // Tampered MAC (same length) -> false
      const tamperedMac =
        (fixedMac[0] === "a" ? "b" : "a") + fixedMac.slice(1);
      expect(verifyCallbackMac(key2, fixedData, tamperedMac)).toBe(false);
      // Truncated / malformed MAC -> false
      expect(verifyCallbackMac(key2, fixedData, "short")).toBe(false);
      expect(verifyCallbackMac("", fixedData, fixedMac)).toBe(false);
    });

    it("signs exact serialized embed_data and item JSON sent in ZaloPay /v2/create request", async () => {
      stubZaloPayEnv();
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(
          JSON.stringify({
            return_code: 1,
            return_message: "Giao dịch thành công",
            order_url: "https://sb-openapi.zalopay.vn/order/abc",
            qr_code: "000201010212",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

      const res = await ZaloPayProvider.createDeposit({
        depositId: TEST_DEPOSIT_ID,
        userId: TEST_USER_ID,
        userEmail: "member@hloimods.test",
        appTransId: "261128_testexactjson01",
        amount: 100000,
        description: "Test topup",
        callbackUrl: "https://hloimods.test/api/payments/zalopay/callback",
        redirectUrl: "https://hloimods.test/deposit",
      });

      expect(res.ok).toBe(true);
      expect(res.orderUrl).toBe("https://sb-openapi.zalopay.vn/order/abc");
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      const [, init] = fetchSpy.mock.calls[0]!;
      const sentBody = JSON.parse(String(init?.body)) as {
        app_id: number;
        app_trans_id: string;
        app_user: string;
        amount: number;
        app_time: number;
        embed_data: string;
        item: string;
        mac: string;
      };

      const recomputedMac = computeCreateMac(
        "PcY4iZIKFCIdgZvA6ueMcMHHUbRLYjPL",
        {
          app_id: sentBody.app_id,
          app_trans_id: sentBody.app_trans_id,
          app_user: sentBody.app_user,
          amount: sentBody.amount,
          app_time: sentBody.app_time,
          embed_data: sentBody.embed_data,
          item: sentBody.item,
        }
      );
      expect(sentBody.mac).toBe(recomputedMac);
    });

    it("truncates app_user to <= 50 characters and signs the truncated value", async () => {
      stubZaloPayEnv();
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(
          JSON.stringify({
            return_code: 1,
            return_message: "OK",
            order_url: "https://sb-openapi.zalopay.vn/order/long",
            qr_code: "000201010212",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

      const longEmail =
        "very.long.enterprise.department.user.account@subdomain.example.com";
      expect(longEmail.length).toBeGreaterThan(50);

      const res = await ZaloPayProvider.createDeposit({
        depositId: TEST_DEPOSIT_ID,
        userId: TEST_USER_ID,
        userEmail: longEmail,
        appTransId: "261128_longappuser01",
        amount: 50000,
        description: "Test long email",
        callbackUrl: "https://hloimods.test/api/payments/zalopay/callback",
        redirectUrl: "https://hloimods.test/deposit",
      });

      expect(res.ok).toBe(true);
      const [, init] = fetchSpy.mock.calls[0]!;
      const sentBody = JSON.parse(String(init?.body)) as {
        app_id: number;
        app_trans_id: string;
        app_user: string;
        amount: number;
        app_time: number;
        embed_data: string;
        item: string;
        mac: string;
      };
      expect(sentBody.app_user.length).toBe(50);
      expect(sentBody.app_user).toBe(longEmail.slice(0, 50));
      expect(sentBody.mac).toBe(
        computeCreateMac("PcY4iZIKFCIdgZvA6ueMcMHHUbRLYjPL", {
          app_id: sentBody.app_id,
          app_trans_id: sentBody.app_trans_id,
          app_user: sentBody.app_user,
          amount: sentBody.amount,
          app_time: sentBody.app_time,
          embed_data: sentBody.embed_data,
          item: sentBody.item,
        })
      );
    });
  });

  describe("POST /api/payments/zalopay/callback (with PGlite idempotency)", () => {
    it("returns return_code -1 when MAC is wrong or ZaloPay is unconfigured", async () => {
      vi.stubEnv("ZALOPAY_KEY2", "");
      const unconfiguredRes = await callbackPost(
        new NextRequest("http://localhost:3000/api/payments/zalopay/callback", {
          method: "POST",
          body: JSON.stringify({ data: "{}", mac: "0".repeat(64), type: 1 }),
        })
      );
      expect(await unconfiguredRes.json()).toMatchObject({ return_code: -1 });

      stubZaloPayEnv();
      const adminSpy = vi.spyOn(supabaseAdmin, "tryCreateAdminClient");

      const badMacRes = await callbackPost(
        new NextRequest("http://localhost:3000/api/payments/zalopay/callback", {
          method: "POST",
          body: JSON.stringify({
            data: JSON.stringify({
              app_id: 2553,
              app_trans_id: "261128_badmac",
              zp_trans_id: "999",
              amount: 50000,
            }),
            mac: "f".repeat(64),
            type: 1,
          }),
        })
      );
      expect(await badMacRes.json()).toMatchObject({ return_code: -1 });
      expect(adminSpy).not.toHaveBeenCalled();
    });

    it("credits wallet exactly once across duplicate valid callbacks against PGlite credit_wallet_from_zalopay", async () => {
      stubZaloPayEnv();
      const db = await setupPGliteSchema();

      try {
        await db.query(
          `INSERT INTO auth.users (id, email) VALUES ($1, 'member@hloimods.test')`,
          [TEST_USER_ID]
        );
        const appTransId = "261128_pglitecallback01";
        await db.query(
          `INSERT INTO public.deposits (id, user_id, amount, status, app_trans_id, expires_at)
           VALUES ($1, $2, 150000, 'pending', $3, now() + interval '15 minutes')`,
          [TEST_DEPOSIT_ID, TEST_USER_ID, appTransId]
        );

        const pgliteAdminAdapter = {
          rpc: vi.fn(
            async (
              fnName: string,
              args: {
                p_app_trans_id: string;
                p_zp_trans_id: string;
                p_amount: number;
                p_raw_callback: unknown;
              }
            ) => {
              if (fnName !== "credit_wallet_from_zalopay") {
                throw new Error(`Unexpected rpc: ${fnName}`);
              }
              await db.exec("BEGIN");
              try {
                await db.exec("SET LOCAL ROLE service_role");
                const res = await db.query<{ result: unknown }>(
                  `SELECT public.credit_wallet_from_zalopay($1, $2, $3, $4::jsonb) AS result`,
                  [
                    args.p_app_trans_id,
                    args.p_zp_trans_id,
                    args.p_amount,
                    JSON.stringify(args.p_raw_callback ?? {}),
                  ]
                );
                await db.exec("COMMIT");
                return { data: res.rows[0]?.result, error: null };
              } catch (err) {
                await db.exec("ROLLBACK");
                return { data: null, error: err };
              }
            }
          ),
        };

        vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
          pgliteAdminAdapter as never
        );

        const dataStr = JSON.stringify({
          app_id: 2553,
          app_trans_id: appTransId,
          zp_trans_id: 26112888888,
          amount: 150000,
        });
        const validMac = crypto
          .createHmac("sha256", "kLtgPl8HHhfvMuDHPwKfgfsY4Ydm9eIz")
          .update(dataStr, "utf8")
          .digest("hex");

        const payloadBody = JSON.stringify({
          data: dataStr,
          mac: validMac,
          type: 1,
        });

        // 1st valid callback
        const res1 = await callbackPost(
          new NextRequest(
            "http://localhost:3000/api/payments/zalopay/callback",
            {
              method: "POST",
              body: payloadBody,
            }
          )
        );
        expect(await res1.json()).toEqual({
          return_code: 1,
          return_message: "success",
        });

        // 2nd duplicate valid callback
        const res2 = await callbackPost(
          new NextRequest(
            "http://localhost:3000/api/payments/zalopay/callback",
            {
              method: "POST",
              body: payloadBody,
            }
          )
        );
        expect(await res2.json()).toEqual({
          return_code: 1,
          return_message: "success",
        });

        expect(pgliteAdminAdapter.rpc).toHaveBeenCalledTimes(2);

        const profileRes = await db.query<{ balance: string }>(
          `SELECT balance::text FROM public.profiles WHERE id = $1`,
          [TEST_USER_ID]
        );
        expect(profileRes.rows[0]?.balance).toBe("150000");

        const txRes = await db.query<{ count: string }>(
          `SELECT COUNT(*)::text AS count FROM public.wallet_transactions WHERE user_id = $1 AND type = 'deposit'`,
          [TEST_USER_ID]
        );
        expect(txRes.rows[0]?.count).toBe("1");

        const integrityRes = await db.query(
          `SELECT * FROM public.wallet_integrity`
        );
        expect(integrityRes.rows).toHaveLength(0);
      } finally {
        await db.close();
      }
    });
  });

  describe("POST /api/payments/zalopay/create", () => {
    it("returns 503 when ZaloPay keys are unconfigured", async () => {
      vi.stubEnv("ZALOPAY_APP_ID", "");
      vi.stubEnv("ZALOPAY_KEY1", "");
      vi.stubEnv("ZALOPAY_KEY2", "");

      vi.spyOn(authGuards, "requireUser").mockResolvedValue({
        userId: TEST_USER_ID,
        username: "member_user",
        email: "member@hloimods.test",
        profile: makeProfile(),
      });
      vi.spyOn(rateLimit, "checkRateLimit").mockResolvedValue({
        allowed: true,
        remaining: 4,
        resetAt: new Date(),
        source: "unconfigured",
      });

      const res = await createDepositPost(
        new NextRequest("http://localhost:3000/api/payments/zalopay/create", {
          method: "POST",
          body: JSON.stringify({ amount: 50000 }),
        })
      );
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({
        error: "Chưa cấu hình khóa ZaloPay API",
        configured: false,
      });
    });

    it("enforces min/max bounds and max 3 pending deposits per user", async () => {
      stubZaloPayEnv();
      vi.spyOn(authGuards, "requireUser").mockResolvedValue({
        userId: TEST_USER_ID,
        username: "member_user",
        email: "member@hloimods.test",
        profile: makeProfile(),
      });
      vi.spyOn(rateLimit, "checkRateLimit").mockResolvedValue({
        allowed: true,
        remaining: 4,
        resetAt: new Date(),
        source: "unconfigured",
      });
      vi.spyOn(siteSettings, "getSiteSettings").mockResolvedValue({
        ...DEFAULT_SITE_SETTINGS,
        deposit_min_vnd: 10_000,
        deposit_max_vnd: 500_000,
      });

      const fakeAdmin = {
        from: vi.fn().mockReturnValue({
          update: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                lt: vi.fn().mockResolvedValue({ error: null }),
              }),
            }),
          }),
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                gte: vi.fn().mockResolvedValue({ count: 3, error: null }),
              }),
            }),
          }),
        }),
      };
      vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
        fakeAdmin as never
      );

      // Below min bound -> 400
      const lowRes = await createDepositPost(
        new NextRequest("http://localhost:3000/api/payments/zalopay/create", {
          method: "POST",
          body: JSON.stringify({ amount: 5000 }),
        })
      );
      expect(lowRes.status).toBe(400);

      // Above max bound -> 400
      const highRes = await createDepositPost(
        new NextRequest("http://localhost:3000/api/payments/zalopay/create", {
          method: "POST",
          body: JSON.stringify({ amount: 600_000 }),
        })
      );
      expect(highRes.status).toBe(400);

      // Valid amount but 3 pending deposits already -> 400
      const maxPendingRes = await createDepositPost(
        new NextRequest("http://localhost:3000/api/payments/zalopay/create", {
          method: "POST",
          body: JSON.stringify({ amount: 100_000 }),
        })
      );
      expect(maxPendingRes.status).toBe(400);
      const body = (await maxPendingRes.json()) as { error: string };
      expect(body.error).toContain("tối đa 3");
    });

    it("expires stale pending deposits past expires_at + 5m before enforcing the 3-pending limit", async () => {
      stubZaloPayEnv();
      vi.spyOn(authGuards, "requireUser").mockResolvedValue({
        userId: TEST_USER_ID,
        username: "member_user",
        email: "member@hloimods.test",
        profile: makeProfile(),
      });
      vi.spyOn(rateLimit, "checkRateLimit").mockResolvedValue({
        allowed: true,
        remaining: 4,
        resetAt: new Date(),
        source: "unconfigured",
      });
      vi.spyOn(siteSettings, "getSiteSettings").mockResolvedValue({
        ...DEFAULT_SITE_SETTINGS,
        deposit_min_vnd: 10_000,
        deposit_max_vnd: 500_000,
      });

      const nowMs = Date.now();
      const rows = [
        makeDeposit({
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
          expires_at: new Date(nowMs - 10 * 60 * 1000).toISOString(),
        }),
        makeDeposit({
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
          expires_at: new Date(nowMs - 8 * 60 * 1000).toISOString(),
        }),
        makeDeposit({
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3",
          expires_at: new Date(nowMs - 6 * 60 * 1000).toISOString(),
        }),
      ];

      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(
          JSON.stringify({
            return_code: 1,
            return_message: "OK",
            order_url: "https://sb-openapi.zalopay.vn/order/new",
            qr_code: "000201010212",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

      let insertedRow = makeDeposit({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" });
      const fakeAdmin = {
        from: vi.fn().mockImplementation(() => ({
          update: vi.fn((patch: Partial<Deposit>) => ({
            eq: vi.fn((col1: string, val1: string) => {
              if (col1 === "id") {
                insertedRow = { ...insertedRow, ...patch };
                return {
                  select: vi.fn().mockReturnValue({
                    single: vi.fn().mockResolvedValue({
                      data: insertedRow,
                      error: null,
                    }),
                  }),
                };
              }
              return {
                eq: vi.fn().mockReturnValue({
                  lt: vi.fn(async (_col3: string, cutoffIso: string) => {
                    for (const r of rows) {
                      if (
                        r.user_id === val1 &&
                        r.status === "pending" &&
                        r.expires_at < cutoffIso
                      ) {
                        r.status = "expired";
                      }
                    }
                    return { error: null };
                  }),
                }),
              };
            }),
          })),
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                gte: vi.fn(async (_col: string, cutoffIso: string) => ({
                  count: rows.filter(
                    (r) => r.status === "pending" && r.expires_at >= cutoffIso
                  ).length,
                  error: null,
                })),
              }),
            }),
          }),
          insert: vi.fn((payload: Partial<Deposit>) => {
            insertedRow = makeDeposit({ ...payload });
            return {
              select: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: insertedRow,
                  error: null,
                }),
              }),
            };
          }),
        })),
      };
      vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
        fakeAdmin as never
      );

      const res = await createDepositPost(
        new NextRequest("http://localhost:3000/api/payments/zalopay/create", {
          method: "POST",
          body: JSON.stringify({ amount: 50_000 }),
        })
      );
      expect(res.status).toBe(201);
      expect(rows.every((r) => r.status === "expired")).toBe(true);
    });
  });

  describe("GET /api/payments/zalopay/status", () => {
    it("throttles external /v2/query calls within 10s last_queried_at window", async () => {
      stubZaloPayEnv();
      vi.spyOn(authGuards, "requireUser").mockResolvedValue({
        userId: TEST_USER_ID,
        username: "member_user",
        email: "member@hloimods.test",
        profile: makeProfile({ balance: 0 }),
      });
      vi.spyOn(rateLimit, "checkRateLimit").mockResolvedValue({
        allowed: true,
        remaining: 29,
        resetAt: new Date(),
        source: "unconfigured",
      });

      const recentDeposit = makeDeposit({
        last_queried_at: new Date(Date.now() - 3_000).toISOString(),
        raw_callback: { mac: "sensitive-upstream-mac" },
        checkout_intent: {
          kind: "single",
          service_inputs: { game_password: "PlaintextPassword123!" },
        },
      });

      const fakeAdmin = {
        from: vi.fn((table: string) => {
          if (table === "deposits") {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: recentDeposit,
                      error: null,
                    }),
                  }),
                }),
              }),
            };
          }
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { balance: 0 },
                  error: null,
                }),
              }),
            }),
          };
        }),
      };

      vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
        fakeAdmin as never
      );
      const fetchSpy = vi.spyOn(globalThis, "fetch");

      const res = await statusGet(
        new NextRequest(
          `http://localhost:3000/api/payments/zalopay/status?depositId=${TEST_DEPOSIT_ID}`
        )
      );
      expect(res.status).toBe(200);
      const json = (await res.json()) as { queried: boolean; deposit: Deposit };
      expect(json.queried).toBe(false);
      expect(json.deposit.status).toBe("pending");
      expect(json.deposit.raw_callback).toBeNull();
      expect(json.deposit.checkout_intent).toBeNull();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("transitions pending -> expired when past expires_at + 5 minutes", async () => {
      stubZaloPayEnv();
      vi.spyOn(authGuards, "requireUser").mockResolvedValue({
        userId: TEST_USER_ID,
        username: "member_user",
        email: "member@hloimods.test",
        profile: makeProfile({ balance: 0 }),
      });
      vi.spyOn(rateLimit, "checkRateLimit").mockResolvedValue({
        allowed: true,
        remaining: 29,
        resetAt: new Date(),
        source: "unconfigured",
      });

      const staleDeposit = makeDeposit({
        expires_at: new Date(Date.now() - 6 * 60 * 1000).toISOString(),
        last_queried_at: null,
      });

      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(
          JSON.stringify({
            return_code: 3,
            return_message: "Giao dịch đang xử lý",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

      let storedDeposit = { ...staleDeposit };

      const fakeAdmin = {
        from: vi.fn((table: string) => {
          if (table === "deposits") {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockImplementation(async () => ({
                      data: storedDeposit,
                      error: null,
                    })),
                  }),
                }),
              }),
              update: vi.fn((patch: Partial<Deposit>) => {
                storedDeposit = { ...storedDeposit, ...patch };
                const selectChain = {
                  select: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockImplementation(async () => ({
                      data: storedDeposit,
                      error: null,
                    })),
                  }),
                };
                return {
                  eq: vi.fn().mockReturnValue({
                    eq: vi.fn().mockReturnValue({
                      or: vi.fn().mockReturnValue(selectChain),
                      ...selectChain,
                    }),
                  }),
                };
              }),
            };
          }
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { balance: 0 },
                  error: null,
                }),
              }),
            }),
          };
        }),
      };

      vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
        fakeAdmin as never
      );

      const res = await statusGet(
        new NextRequest(
          `http://localhost:3000/api/payments/zalopay/status?depositId=${TEST_DEPOSIT_ID}`
        )
      );
      expect(res.status).toBe(200);
      const json = (await res.json()) as { queried: boolean; deposit: Deposit };
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(json.queried).toBe(true);
      expect(json.deposit.status).toBe("expired");
    });

    it("skips duplicate /v2/query call when concurrent update misses the 10s cutoff guard", async () => {
      stubZaloPayEnv();
      vi.spyOn(authGuards, "requireUser").mockResolvedValue({
        userId: TEST_USER_ID,
        username: "member_user",
        email: "member@hloimods.test",
        profile: makeProfile({ balance: 0 }),
      });
      vi.spyOn(rateLimit, "checkRateLimit").mockResolvedValue({
        allowed: true,
        remaining: 29,
        resetAt: new Date(),
        source: "unconfigured",
      });

      const pendingDeposit = makeDeposit({ last_queried_at: null });
      const claimedDeposit = {
        ...pendingDeposit,
        last_queried_at: new Date().toISOString(),
      };
      const fetchSpy = vi.spyOn(globalThis, "fetch");

      let selectCallCount = 0;
      const fakeAdmin = {
        from: vi.fn((table: string) => {
          if (table === "deposits") {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockImplementation(() => {
                  selectCallCount += 1;
                  if (selectCallCount === 1) {
                    return {
                      eq: vi.fn().mockReturnValue({
                        maybeSingle: vi.fn().mockResolvedValue({
                          data: pendingDeposit,
                          error: null,
                        }),
                      }),
                    };
                  }
                  return {
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: claimedDeposit,
                      error: null,
                    }),
                  };
                }),
              }),
              update: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockReturnValue({
                    or: vi.fn().mockReturnValue({
                      select: vi.fn().mockReturnValue({
                        maybeSingle: vi.fn().mockResolvedValue({
                          data: null,
                          error: null,
                        }),
                      }),
                    }),
                  }),
                }),
              }),
            };
          }
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { balance: 0 },
                  error: null,
                }),
              }),
            }),
          };
        }),
      };

      vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
        fakeAdmin as never
      );

      const res = await statusGet(
        new NextRequest(
          `http://localhost:3000/api/payments/zalopay/status?depositId=${TEST_DEPOSIT_ID}`
        )
      );
      expect(res.status).toBe(200);
      const json = (await res.json()) as { queried: boolean; deposit: Deposit };
      expect(json.queried).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe("GET|POST /api/cron/reconcile-deposits", () => {
    it("fails closed when CRON_SECRET is unset or authorization header is missing/wrong", async () => {
      vi.stubEnv("CRON_SECRET", "");
      const unsetRes = await cronGet(
        new NextRequest("http://localhost:3000/api/cron/reconcile-deposits", {
          headers: { authorization: "Bearer anything" },
        })
      );
      expect(unsetRes.status).toBe(503);

      vi.stubEnv("CRON_SECRET", "super-secret-cron-token-123");
      const missingAuthRes = await cronPost(
        new NextRequest("http://localhost:3000/api/cron/reconcile-deposits", {
          method: "POST",
        })
      );
      expect(missingAuthRes.status).toBe(401);

      const wrongAuthRes = await cronPost(
        new NextRequest("http://localhost:3000/api/cron/reconcile-deposits", {
          method: "POST",
          headers: { authorization: "Bearer wrong-token" },
        })
      );
      expect(wrongAuthRes.status).toBe(401);
    });

    it("authorizes valid CRON_SECRET and reconciles pending deposits", async () => {
      vi.stubEnv("CRON_SECRET", "super-secret-cron-token-123");
      vi.stubEnv("ZALOPAY_APP_ID", "");
      vi.stubEnv("ZALOPAY_KEY1", "");
      vi.stubEnv("ZALOPAY_KEY2", "");

      const expiredPending = makeDeposit({
        expires_at: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
      });
      let currentRow = { ...expiredPending };

      const fakeAdmin = {
        from: vi.fn(() => ({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue({
                  data: [currentRow],
                  error: null,
                }),
              }),
            }),
          }),
          update: vi.fn((patch: Partial<Deposit>) => {
            currentRow = { ...currentRow, ...patch };
            return {
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  select: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: currentRow,
                      error: null,
                    }),
                  }),
                }),
              }),
            };
          }),
        })),
      };

      vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
        fakeAdmin as never
      );

      const okRes = await cronGet(
        new NextRequest("http://localhost:3000/api/cron/reconcile-deposits", {
          headers: { authorization: "Bearer super-secret-cron-token-123" },
        })
      );
      expect(okRes.status).toBe(200);
      expect(await okRes.json()).toEqual({
        ok: true,
        scanned: 1,
        credited: 0,
        expired: 1,
        failed: 0,
        stillPending: 0,
        errors: 0,
      });
    });
  });
});

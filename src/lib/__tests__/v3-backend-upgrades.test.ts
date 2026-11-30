import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
import { afterEach, beforeAll, afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  cacheTag: vi.fn(),
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

import { POST as callbackPost } from "@/app/api/payments/zalopay/callback/route";
import { updateSiteSettingsSection } from "@/lib/admin/audit";
import { getAuthContext } from "@/lib/auth/guards";
import { reconcileDepositRecord } from "@/lib/payments/zalopay";
import * as siteSettingsModule from "@/lib/settings/site-settings";
import * as supabaseAdmin from "@/lib/supabase/admin";
import * as supabaseServer from "@/lib/supabase/server";
import type { Deposit, Profile } from "@/lib/supabase/types";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import {
  appearanceSettingsSchema,
  generalSettingsSchema,
} from "@/lib/validation/admin";
import { DEFAULT_SITE_SETTINGS } from "@/lib/validation/settings";

const ROOT = process.cwd();
const MIGRATION_FILES = [
  "supabase/migrations/202611280001_schema.sql",
  "supabase/migrations/202611280002_helpers_and_rpcs.sql",
  "supabase/migrations/202611280003_rls_and_storage.sql",
  "supabase/migrations/202611280004_stage5_stage6_rpcs.sql",
  "supabase/migrations/202611290005_v3_optimizations.sql",
  "supabase/migrations/202611290006_v4_manual_and_free_modes.sql",
  "supabase/migrations/202611290007_v4_1_security_and_admin_ux.sql",
  "supabase/migrations/202611290008_v4_2_username_auth_and_default_admin.sql",
];

const USER_1_ID = "10000000-0000-4000-8000-000000000001";
const USER_2_ID = "10000000-0000-4000-8000-000000000002";
const USER_3_ID = "10000000-0000-4000-8000-000000000003";
const CATEGORY_ID = "20000000-0000-4000-8000-000000000001";
const PRODUCT_IN_STOCK_ID = "30000000-0000-4000-8000-000000000001";
const PRODUCT_OUT_OF_STOCK_ID = "30000000-0000-4000-8000-000000000002";

async function createPGliteWithMigrations(): Promise<PGlite> {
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

  for (const relPath of MIGRATION_FILES) {
    const sql = fs.readFileSync(path.join(ROOT, relPath), "utf8");
    await db.exec(sql);
  }

  await db.exec(`
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;
  `);

  return db;
}

async function asRole<T>(
  db: PGlite,
  role: "anon" | "authenticated" | "service_role",
  userId: string | null,
  fn: () => Promise<T>
): Promise<T> {
  await db.exec("BEGIN");
  try {
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [
      userId ?? "",
    ]);
    await db.query("SELECT set_config('request.jwt.claims', $1, true)", [
      JSON.stringify(userId ? { sub: userId, role } : { role }),
    ]);
    await db.exec(`SET LOCAL ROLE ${role}`);
    const result = await fn();
    await db.exec("COMMIT");
    return result;
  } catch (err) {
    await db.exec("ROLLBACK");
    throw err;
  }
}

function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: USER_1_ID,
    username: "owner",
    email: "owner@hloimods.vn",
    full_name: "Owner",
    avatar_url: null,
    role: "member",
    staff_permissions: {},
    balance: 0,
    is_banned: false,
    banned_reason: null,
    created_at: "2026-11-29T00:00:00.000Z",
    updated_at: "2026-11-29T00:00:00.000Z",
    ...overrides,
  };
}

describe("v3 Backend Upgrades — PGlite RPCs, Rate Limit, Admin Bootstrap, CMS Validation & ZaloPay Mismatch", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  describe("PGlite Migration 0005 RPCs & Views", () => {
    let db: PGlite;

    beforeAll(async () => {
      db = await createPGliteWithMigrations();
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
          ($1, 'founder@hloimods.vn', '{"full_name":"Founder"}'::jsonb),
          ($2, 'member.two@hloimods.vn', '{"full_name":"Member Two"}'::jsonb),
          ($3, 'member.three@hloimods.vn', '{"full_name":"Member Three"}'::jsonb)`,
        [USER_1_ID, USER_2_ID, USER_3_ID]
      );
    });

    afterAll(async () => {
      await db.close();
    });

    it("bootstrap_initial_admin promotes first matching user + logs audit, then rejects second attempt with ADMIN_ALREADY_EXISTS", async () => {
      const firstAttempt = await asRole(db, "service_role", null, () =>
        db.query<{ result: { promoted: boolean; user_id?: string; email?: string } }>(
          `SELECT public.bootstrap_initial_admin($1, $2) AS result`,
          [USER_1_ID, "  FOUNDER@HLOIMODS.VN "]
        )
      );

      expect(firstAttempt.rows[0]?.result).toEqual({
        promoted: true,
        user_id: USER_1_ID,
        email: "founder@hloimods.vn",
      });

      const profileRes = await db.query<{ role: string }>(
        `SELECT role FROM public.profiles WHERE id = $1`,
        [USER_1_ID]
      );
      expect(profileRes.rows[0]?.role).toBe("admin");

      const auditRes = await db.query<{ action: string; target_id: string }>(
        `SELECT action, target_id FROM public.admin_audit_logs WHERE action = 'initial_admin_bootstrap'`
      );
      expect(auditRes.rows).toEqual([
        { action: "initial_admin_bootstrap", target_id: USER_1_ID },
      ]);

      // Second call must reject even with a different valid member
      const secondAttempt = await asRole(db, "service_role", null, () =>
        db.query<{ result: { promoted: boolean; reason?: string } }>(
          `SELECT public.bootstrap_initial_admin($1, $2) AS result`,
          [USER_2_ID, "member.two@hloimods.vn"]
        )
      );
      expect(secondAttempt.rows[0]?.result).toEqual({
        promoted: false,
        reason: "ADMIN_ALREADY_EXISTS",
      });

      const user2Profile = await db.query<{ role: string }>(
        `SELECT role FROM public.profiles WHERE id = $1`,
        [USER_2_ID]
      );
      expect(user2Profile.rows[0]?.role).toBe("member");
    });

    it("consume_rate_limit blocks after p_limit hits and resets after the window expires", async () => {
      const key = "auth:v3test:127.0.0.1";
      for (let i = 1; i <= 3; i += 1) {
        const res = await asRole(db, "service_role", null, () =>
          db.query<{
            result: { allowed: boolean; remaining: number; reset_at: string };
          }>(`SELECT public.consume_rate_limit($1, 3, 60) AS result`, [key])
        );
        expect(res.rows[0]?.result.allowed).toBe(true);
        expect(res.rows[0]?.result.remaining).toBe(3 - i);
      }

      const blocked = await asRole(db, "service_role", null, () =>
        db.query<{ result: { allowed: boolean; remaining: number } }>(
          `SELECT public.consume_rate_limit($1, 3, 60) AS result`,
          [key]
        )
      );
      expect(blocked.rows[0]?.result.allowed).toBe(false);
      expect(blocked.rows[0]?.result.remaining).toBe(0);

      // Simulate expired window (> 60s ago)
      await db.query(
        `UPDATE public.rate_limits SET window_start = now() - interval '65 seconds' WHERE key = $1`,
        [key]
      );

      const resetRes = await asRole(db, "service_role", null, () =>
        db.query<{ result: { allowed: boolean; remaining: number } }>(
          `SELECT public.consume_rate_limit($1, 3, 60) AS result`,
          [key]
        )
      );
      expect(resetRes.rows[0]?.result.allowed).toBe(true);
      expect(resetRes.rows[0]?.result.remaining).toBe(2);
    });

    it("cancel_my_pending_deposit allows owner to cancel own pending deposit and blocks others or paid deposits", async () => {
      const ownPendingId = "40000000-0000-4000-8000-000000000001";
      const paidDepositId = "40000000-0000-4000-8000-000000000002";

      await db.query(
        `INSERT INTO public.deposits (id, user_id, amount, status, app_trans_id, expires_at) VALUES
          ($1, $2, 100000, 'pending', '261129_V3CANCEL01', now() + interval '15 minutes'),
          ($3, $2, 200000, 'pending', '261129_V3PAID02', now() + interval '15 minutes')`,
        [ownPendingId, USER_2_ID, paidDepositId]
      );

      await asRole(db, "service_role", null, () =>
        db.query(
          `SELECT public.credit_wallet_from_zalopay('261129_V3PAID02', 'zp_v3_002', 200000, '{}'::jsonb)`
        )
      );

      // User 3 cannot cancel User 2's pending deposit
      await expect(
        asRole(db, "authenticated", USER_3_ID, () =>
          db.query(`SELECT public.cancel_my_pending_deposit($1)`, [
            ownPendingId,
          ])
        )
      ).rejects.toThrow(/DEPOSIT_NOT_FOUND/);

      // User 2 cannot cancel already-paid deposit
      await expect(
        asRole(db, "authenticated", USER_2_ID, () =>
          db.query(`SELECT public.cancel_my_pending_deposit($1)`, [
            paidDepositId,
          ])
        )
      ).rejects.toThrow(/DEPOSIT_NOT_PAYABLE/);

      // User 2 cancels own pending deposit cleanly
      const cancelRes = await asRole(db, "authenticated", USER_2_ID, () =>
        db.query<{
          result: { id: string; app_trans_id: string; status: string };
        }>(`SELECT public.cancel_my_pending_deposit($1) AS result`, [
          ownPendingId,
        ])
      );
      expect(cancelRes.rows[0]?.result).toEqual({
        id: ownPendingId,
        app_trans_id: "261129_V3CANCEL01",
        status: "cancelled",
      });

      const rowAfter = await db.query<{ status: string; error_note: string }>(
        `SELECT status, error_note FROM public.deposits WHERE id = $1`,
        [ownPendingId]
      );
      expect(rowAfter.rows[0]?.status).toBe("cancelled");
      expect(rowAfter.rows[0]?.error_note).toContain("hủy");
    });

    it("get_admin_dashboard_metrics returns accurate SQL aggregates & 14-day series, and rejects members", async () => {
      // Create products (1 in-stock, 1 out-of-stock), purchase keys, and extra deposits
      await asRole(db, "authenticated", USER_1_ID, async () => {
        await db.query(
          `INSERT INTO public.categories (id, name, slug, sort_order, is_visible)
           VALUES ($1, 'V3 Category', 'v3-category', 1, true)`,
          [CATEGORY_ID]
        );
        await db.query(
          `INSERT INTO public.products (id, category_id, name, slug, short_description, price, is_visible, is_on_sale) VALUES
            ($1, $3, 'V3 In Stock', 'v3-in-stock', 'Has keys', 50000, true, true),
            ($2, $3, 'V3 Out Of Stock', 'v3-out-of-stock', 'No keys', 75000, true, true)`,
          [PRODUCT_IN_STOCK_ID, PRODUCT_OUT_OF_STOCK_ID, CATEGORY_ID]
        );
        await db.query(
          `SELECT public.admin_import_keys($1, ARRAY['V3-KEY-A', 'V3-KEY-B', 'V3-KEY-C'])`,
          [PRODUCT_IN_STOCK_ID]
        );
      });

      // User 2 (balance = 200,000 from previous test) buys 2 units of PRODUCT_IN_STOCK (100,000)
      await asRole(db, "authenticated", USER_2_ID, () =>
        db.query(
          `SELECT public.purchase_product($1, 2, 'v3-metrics-order-1')`,
          [PRODUCT_IN_STOCK_ID]
        )
      );

      // Member cannot call get_admin_dashboard_metrics
      await expect(
        asRole(db, "authenticated", USER_2_ID, () =>
          db.query(`SELECT public.get_admin_dashboard_metrics()`)
        )
      ).rejects.toThrow(/FORBIDDEN/);

      // Admin receives accurate metrics & 14 daily points
      const metricsRes = await asRole(db, "authenticated", USER_1_ID, () =>
        db.query<{
          result: {
            total_revenue: number;
            completed_orders_count: number;
            total_deposits_paid: number;
            active_products_count: number;
            out_of_stock_products_count: number;
            registered_users_count: number;
            daily_series: {
              dateKey: string;
              label: string;
              revenue: number;
              deposits: number;
            }[];
          };
        }>(`SELECT public.get_admin_dashboard_metrics() AS result`)
      );

      const m = metricsRes.rows[0]!.result;
      expect(m.total_revenue).toBe(100000);
      expect(m.completed_orders_count).toBe(1);
      expect(m.total_deposits_paid).toBe(200000);
      expect(m.active_products_count).toBe(2);
      expect(m.out_of_stock_products_count).toBe(1);
      expect(m.registered_users_count).toBe(3);
      expect(m.daily_series).toHaveLength(14);

      const latestDay = m.daily_series[m.daily_series.length - 1]!;
      expect(latestDay.revenue).toBe(100000);
      expect(latestDay.deposits).toBe(200000);
    });

    it("products_public computes avg_rating and review_count counting only is_visible = true reviews", async () => {
      // Seed 2 additional completed orders for USER_1 and USER_3 so we can attach 3 reviews to PRODUCT_IN_STOCK_ID
      const orderAId = "50000000-0000-4000-8000-000000000001";
      const orderBId = "50000000-0000-4000-8000-000000000002";
      const orderUser2Res = await db.query<{ id: string }>(
        `SELECT id FROM public.orders WHERE idempotency_key = 'v3-metrics-order-1'`
      );
      const orderUser2Id = orderUser2Res.rows[0]!.id;

      await db.query(
        `INSERT INTO public.orders (id, order_code, user_id, product_id, quantity, unit_price, total_amount, status, idempotency_key) VALUES
          ($1, 'HLOI-20261129-REV001', $3, $5, 1, 50000, 50000, 'completed', 'v3-rev-order-a'),
          ($2, 'HLOI-20261129-REV002', $4, $5, 1, 50000, 50000, 'completed', 'v3-rev-order-b')`,
        [orderAId, orderBId, USER_1_ID, USER_3_ID, PRODUCT_IN_STOCK_ID]
      );

      // Visible reviews: 5 and 4 -> avg 4.5, count 2. Hidden review: 1 -> must NOT be counted.
      await db.query(
        `INSERT INTO public.reviews (product_id, user_id, order_id, rating, comment, is_visible) VALUES
          ($1, $2, $5, 5, 'Tuyệt vời', true),
          ($1, $3, $6, 4, 'Ổn áp', true),
          ($1, $4, $7, 1, 'Spam bị ẩn', false)`,
        [
          PRODUCT_IN_STOCK_ID,
          USER_2_ID,
          USER_1_ID,
          USER_3_ID,
          orderUser2Id,
          orderAId,
          orderBId,
        ]
      );

      const pubRes = await asRole(db, "anon", null, () =>
        db.query<{
          id: string;
          avg_rating: number;
          review_count: number;
        }>(
          `SELECT id, avg_rating, review_count FROM public.products_public WHERE id IN ($1, $2) ORDER BY id ASC`,
          [PRODUCT_IN_STOCK_ID, PRODUCT_OUT_OF_STOCK_ID]
        )
      );

      expect(pubRes.rows).toEqual([
        { id: PRODUCT_IN_STOCK_ID, avg_rating: 4.5, review_count: 2 },
        { id: PRODUCT_OUT_OF_STOCK_ID, avg_rating: 0, review_count: 0 },
      ]);
    });
  });

  describe("Auth Guard INITIAL_ADMIN_EMAIL Auto-Bootstrap & Rate Limit Fallback", () => {
    it("promotes member in-memory when INITIAL_ADMIN_EMAIL matches and bootstrap_initial_admin returns promoted: true", async () => {
      vi.stubEnv("INITIAL_ADMIN_EMAIL", "Owner@HLoiMods.vn");

      const memberProfile = makeProfile({
        role: "member",
        email: "owner@hloimods.vn",
      });

      vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: USER_1_ID, email: "owner@hloimods.vn" } },
            error: null,
          }),
        },
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: memberProfile,
                error: null,
              }),
            }),
          }),
        }),
      } as never);

      const rpcMock = vi.fn().mockResolvedValue({
        data: { promoted: true, user_id: USER_1_ID, email: "owner@hloimods.vn" },
        error: null,
      });
      vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue({
        rpc: rpcMock,
      } as never);

      const ctx = await getAuthContext();
      expect(ctx).not.toBeNull();
      expect(ctx?.profile.role).toBe("admin");
      expect(rpcMock).toHaveBeenCalledWith("bootstrap_initial_admin", {
        p_user_id: USER_1_ID,
        p_expected_email: "owner@hloimods.vn",
      });
    });

    it("checkRateLimit uses consume_rate_limit RPC first and falls back cleanly when RPC errors", async () => {
      vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
      vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");

      const resetIso = new Date(Date.now() + 60_000).toISOString();
      const rpcMock = vi.fn().mockResolvedValue({
        data: { allowed: false, remaining: 0, reset_at: resetIso },
        error: null,
      });

      vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue({
        rpc: rpcMock,
      } as never);

      const blocked = await checkRateLimit("auth", "1.2.3.4");
      expect(blocked.allowed).toBe(false);
      expect(blocked.remaining).toBe(0);
      expect(blocked.source).toBe("postgres");
      expect(rpcMock).toHaveBeenCalledWith("consume_rate_limit", {
        p_key: "auth:1.2.3.4",
        p_limit: 5,
        p_window_seconds: 60,
      });

      // Fallback when admin.rpc throws (e.g. mock without .rpc)
      vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue({
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: null,
                error: null,
              }),
            }),
          }),
          insert: vi.fn().mockResolvedValue({ error: null }),
        }),
      } as never);

      const fallbackRes = await checkRateLimit("deposit", "1.2.3.4");
      expect(fallbackRes.allowed).toBe(true);
      expect(fallbackRes.remaining).toBe(4);
      expect(fallbackRes.source).toBe("postgres");
    });
  });

  describe("ZaloPay AMOUNT_MISMATCH Audit Trail", () => {
    it("records error_note and raw_callback when callback RPC fails with AMOUNT_MISMATCH", async () => {
      const key2 = "kLtgPl8HHhfvMuDHPwKfgfsY4Ydm9eIz";
      vi.stubEnv("ZALOPAY_APP_ID", "2553");
      vi.stubEnv("ZALOPAY_KEY1", "PcY4iZIKFCIdgZvA6ueMcMHHUbRLYjPL");
      vi.stubEnv("ZALOPAY_KEY2", key2);
      vi.stubEnv("ZALOPAY_ENDPOINT", "https://sb-openapi.zalopay.vn/v2");

      let updatedPayload: Record<string, unknown> | null = null;
      const fakeAdmin = {
        rpc: vi.fn().mockResolvedValue({
          data: null,
          error: { message: "AMOUNT_MISMATCH" },
        }),
        from: vi.fn().mockReturnValue({
          update: vi.fn((payload: Record<string, unknown>) => {
            updatedPayload = payload;
            return {
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ error: null }),
              }),
            };
          }),
        }),
      };

      vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
        fakeAdmin as never
      );

      const dataStr = JSON.stringify({
        app_id: 2553,
        app_trans_id: "261129_MISMATCH01",
        zp_trans_id: 999999,
        amount: 10000,
      });
      const mac = crypto
        .createHmac("sha256", key2)
        .update(dataStr, "utf8")
        .digest("hex");

      const res = await callbackPost(
        new NextRequest("http://localhost:3000/api/payments/zalopay/callback", {
          method: "POST",
          body: JSON.stringify({ data: dataStr, mac, type: 1 }),
        })
      );

      expect(await res.json()).toEqual({
        return_code: -1,
        return_message: "deposit validation failed",
      });
      expect(updatedPayload).toMatchObject({
        error_note: expect.stringContaining("AMOUNT_MISMATCH"),
        raw_callback: expect.objectContaining({
          app_trans_id: "261129_MISMATCH01",
          amount: 10000,
        }),
      });
    });

    it("records error_note and keeps deposit pending when reconcileDepositRecord hits AMOUNT_MISMATCH", async () => {
      const pendingDep: Deposit = {
        id: "60000000-0000-4000-8000-000000000001",
        user_id: USER_1_ID,
        provider: "zalopay",
        amount: 100000,
        requested_amount: null,
        status: "pending",
        app_trans_id: "261129_RECONCILE_MISMATCH",
        zp_trans_id: null,
        order_url: "https://sb-openapi.zalopay.vn/order/demo",
        qr_code: "000201010212",
        raw_callback: null,
        error_note: null,
        transfer_note: null,
        user_note: null,
        reviewed_by: null,
        reviewed_at: null,
        expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
        paid_at: null,
        last_queried_at: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      let currentRow = { ...pendingDep };
      const fakeAdmin = {
        rpc: vi.fn().mockResolvedValue({
          data: null,
          error: { message: "AMOUNT_MISMATCH" },
        }),
        from: vi.fn().mockReturnValue({
          update: vi.fn((patch: Partial<Deposit>) => {
            currentRow = { ...currentRow, ...patch };
            const selectChain = {
              select: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: currentRow,
                  error: null,
                }),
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
        }),
      };

      const fakeProvider = {
        providerId: "zalopay" as const,
        isConfigured: () => true,
        createDeposit: vi.fn(),
        verifyCallback: vi.fn(),
        queryDeposit: vi.fn().mockResolvedValue({
          ok: true,
          status: "paid",
          returnCode: 1,
          returnMessage: "OK",
          zpTransId: "8888",
          amount: 50000,
          raw: { return_code: 1, amount: 50000 },
        }),
      };

      const outcome = await reconcileDepositRecord(pendingDep, {
        admin: fakeAdmin as never,
        provider: fakeProvider,
      });

      expect(outcome.credited).toBe(false);
      expect(outcome.action).toBe("pending");
      expect(outcome.deposit.status).toBe("pending");
      expect(outcome.deposit.error_note).toContain("AMOUNT_MISMATCH");
    });
  });

  describe("v3 CMS Validation & Deep-Merge Audit", () => {
    it("validates appearanceSettingsSchema and generalSettingsSchema with both legacy and v3 fields", () => {
      // Legacy appearance payload (no announcement, no faq_items, no poster_url)
      const legacyAppearance = appearanceSettingsSchema.safeParse({
        theme: DEFAULT_SITE_SETTINGS.theme,
        hero: DEFAULT_SITE_SETTINGS.hero,
        character_slots: {
          gojo: { label: "Gojo", media_url: null, media_type: "fallback" },
          sukuna: { label: "Sukuna", media_url: null, media_type: "fallback" },
          leon: { label: "Leon", media_url: null, media_type: "fallback" },
        },
        homepage_sections: {
          show_hero: true,
          show_character_showcase: true,
          show_featured_products: true,
          show_how_it_works: true,
          show_trust_bar: true,
        },
        support: {
          discord_url: "",
          telegram_url: "",
          email: "support@hloimods.vn",
          content_md: "Help",
        },
        music_widget_enabled: false,
      });
      expect(legacyAppearance.success).toBe(true);

      // Full v3 appearance payload
      const fullAppearance = appearanceSettingsSchema.safeParse({
        theme: DEFAULT_SITE_SETTINGS.theme,
        announcement: {
          enabled: true,
          badge: "KM",
          text: "Giảm 10% hôm nay",
          href: "/store",
        },
        hero: DEFAULT_SITE_SETTINGS.hero,
        character_slots: {
          gojo: {
            label: "Gojo Video",
            media_url: "https://cdn.example.com/gojo.mp4",
            media_type: "video",
            poster_url: "https://cdn.example.com/gojo-poster.webp",
          },
          sukuna: DEFAULT_SITE_SETTINGS.character_slots.sukuna,
          leon: DEFAULT_SITE_SETTINGS.character_slots.leon,
        },
        homepage_sections: DEFAULT_SITE_SETTINGS.homepage_sections,
        support: {
          ...DEFAULT_SITE_SETTINGS.support,
          facebook_url: "https://facebook.com/hloimods",
          youtube_url: "https://youtube.com/@hloimods",
          zalo_url: "https://zalo.me/0909000111",
        },
        faq_items: [{ question: "Key dùng lâu dài?", answer: "Theo gói ngày." }],
        music_widget_enabled: true,
      });
      expect(fullAppearance.success).toBe(true);

      // Unsafe announcement href rejected
      expect(
        appearanceSettingsSchema.safeParse({
          theme: DEFAULT_SITE_SETTINGS.theme,
          announcement: {
            enabled: true,
            badge: "XSS",
            text: "Bad link",
            href: "javascript:alert(1)",
          },
          hero: DEFAULT_SITE_SETTINGS.hero,
          character_slots: DEFAULT_SITE_SETTINGS.character_slots,
          homepage_sections: DEFAULT_SITE_SETTINGS.homepage_sections,
          support: DEFAULT_SITE_SETTINGS.support,
          music_widget_enabled: false,
        }).success
      ).toBe(false);

      // Legacy general settings (no logo_url, no bank_info)
      expect(
        generalSettingsSchema.safeParse({
          store_name: "HLoi Mods",
          store_tagline: "Tagline",
          deposit_min_vnd: 10000,
          deposit_max_vnd: 5000000,
          maintenance_mode: false,
          maintenance_message: "Bảo trì",
          policies: DEFAULT_SITE_SETTINGS.policies,
        }).success
      ).toBe(true);

      // Full v3 general settings with logo_url & bank_info
      expect(
        generalSettingsSchema.safeParse({
          store_name: "HLoi Mods",
          store_tagline: "Tagline",
          logo_url: "https://cdn.example.com/logo.png",
          deposit_min_vnd: 10000,
          deposit_max_vnd: 5000000,
          maintenance_mode: false,
          maintenance_message: "Bảo trì",
          bank_info: {
            enabled: true,
            bank_name: "Vietcombank",
            account_number: "0123456789",
            account_holder: "HLOI MODS",
            note: "Tham khảo",
          },
          policies: DEFAULT_SITE_SETTINGS.policies,
        }).success
      ).toBe(true);

      // Unsafe http:// logo_url rejected
      expect(
        generalSettingsSchema.safeParse({
          store_name: "HLoi Mods",
          store_tagline: "Tagline",
          logo_url: "http://insecure.example.com/logo.png",
          deposit_min_vnd: 10000,
          deposit_max_vnd: 5000000,
          maintenance_mode: false,
          maintenance_message: "Bảo trì",
          policies: DEFAULT_SITE_SETTINGS.policies,
        }).success
      ).toBe(false);
    });

    it("deep-merges v3 site_settings sections without clobbering unrelated fields", async () => {
      vi.spyOn(siteSettingsModule, "invalidateSiteSettings").mockImplementation(
        () => {}
      );

      let storedSettings = {
        ...DEFAULT_SITE_SETTINGS,
        logo_url: "https://cdn.example.com/existing-logo.png",
        bank_info: {
          enabled: true,
          bank_name: "MB Bank",
          account_number: "99998888",
          account_holder: "HLOI",
          note: "Giữ nguyên khi cập nhật appearance",
        },
        faq_items: [{ question: "Q1", answer: "A1" }],
      };

      const fakeSupabase = {
        from: vi.fn((table: string) => {
          if (table === "site_settings") {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { data: storedSettings },
                    error: null,
                  }),
                }),
              }),
              upsert: vi.fn(async (row: { data: typeof storedSettings }) => {
                storedSettings = row.data;
                return { error: null };
              }),
            };
          }
          if (table === "admin_audit_logs") {
            return {
              insert: vi.fn().mockResolvedValue({ error: null }),
            };
          }
          throw new Error(`Unexpected table: ${table}`);
        }),
      };

      const res = await updateSiteSettingsSection(
        { userId: USER_1_ID },
        {
          action: "admin_update_appearance_settings",
          patch: {
            announcement: {
              enabled: true,
              badge: "MỚI",
              text: "Ra mắt bản v3",
              href: "/store",
            },
          },
          supabase: fakeSupabase as never,
        }
      );

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.settings.announcement.badge).toBe("MỚI");
        expect(res.settings.logo_url).toBe(
          "https://cdn.example.com/existing-logo.png"
        );
        expect(res.settings.bank_info.bank_name).toBe("MB Bank");
        expect(res.settings.faq_items).toEqual([{ question: "Q1", answer: "A1" }]);
      }
    });
  });
});

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { verifyCallbackPayload } from "@/lib/payments/zalopay";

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
  "supabase/migrations/202611300009_v5_2_auto_bank_webhook.sql",
  "supabase/migrations/202611300010_v6_0_coupons_tickets_variants_status.sql",
  "supabase/migrations/202611300011_v7_0_mini_store_commerce.sql",
  "supabase/migrations/202612010012_v7_3_audit_fixes.sql",
  "supabase/migrations/202612020013_v8_0_hardening.sql",
];

const BUYER_ID = "10101010-1010-4010-8010-101010101001";
const ADMIN_ID = "20202020-2020-4020-8020-202020202002";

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

describe("Full End-to-End Lifecycle Smoke (Signup -> ZaloPay Callback -> Admin Product/Key -> Purchase -> Keys -> Refund)", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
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
        SELECT COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
      $$;
      GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
      GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
      GRANT EXECUTE ON FUNCTION auth.jwt() TO anon, authenticated, service_role;
      GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
    `);

    for (const rel of MIGRATION_FILES) {
      await db.exec(fs.readFileSync(path.join(ROOT, rel), "utf8"));
    }

    await db.exec(`
      GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
      GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
      GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;
    `);
  });

  afterAll(async () => {
    await db.close();
  });

  it("completes the full business lifecycle cleanly with zero wallet discrepancy", async () => {
    // 1. Register buyer and admin (trigger creates profiles with role = 'member')
    await db.query(
      `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
        ($1, 'buyer.e2e@hloimods.vn', '{"full_name":"Buyer E2E"}'::jsonb),
        ($2, 'admin.e2e@hloimods.vn', '{"full_name":"Admin E2E"}'::jsonb)`,
      [BUYER_ID, ADMIN_ID]
    );
    await db.query(`UPDATE public.profiles SET role = 'admin' WHERE id = $1`, [
      ADMIN_ID,
    ]);

    // 2. Pending deposit created -> signed ZaloPay callback credits 150,000 VND
    const appTransId = "261129_E2ELIFECYCLE01";
    await db.query(
      `INSERT INTO public.deposits (user_id, amount, status, app_trans_id, expires_at)
       VALUES ($1, 150000, 'pending', $2, now() + interval '15 minutes')`,
      [BUYER_ID, appTransId]
    );

    const key2 = "kLtgPl8HHhfvMuDHPwKfgfsY4Ydm9eIz";
    const callbackDataStr = JSON.stringify({
      app_id: 2553,
      app_trans_id: appTransId,
      app_time: 1732800000000,
      app_user: "buyer.e2e@hloimods.vn",
      amount: 150000,
      zp_trans_id: 9988776655,
    });
    const mac = crypto
      .createHmac("sha256", key2)
      .update(callbackDataStr, "utf8")
      .digest("hex");

    const verified = verifyCallbackPayload({ data: callbackDataStr, mac }, key2);
    expect(verified.valid).toBe(true);
    if (!verified.valid || !verified.data) {
      throw new Error("Expected callback verification to succeed");
    }

    const creditRes = await asRole(db, "service_role", null, () =>
      db.query<{ result: { balance_after: number; already_paid: boolean } }>(
        `SELECT public.credit_wallet_from_zalopay($1, $2, $3, $4::jsonb) AS result`,
        [
          verified.data!.appTransId,
          verified.data!.zpTransId,
          verified.data!.amount,
          JSON.stringify(verified.data!.rawData),
        ]
      )
    );
    expect(creditRes.rows[0]?.result.balance_after).toBe(150000);
    expect(creditRes.rows[0]?.result.already_paid).toBe(false);

    // 3. Admin creates category, product & imports 2 keys via RLS + RPC
    const catId = "30303030-3030-4030-8030-303030303001";
    const productId = "40404040-4040-4040-8040-404040404001";
    await asRole(db, "authenticated", ADMIN_ID, async () => {
      await db.query(
        `INSERT INTO public.categories (id, name, slug, sort_order, is_visible)
         VALUES ($1, 'FPS Tools', 'fps-tools', 1, true)`,
        [catId]
      );
      await db.query(
        `INSERT INTO public.products (id, category_id, name, slug, short_description, price, is_visible, is_on_sale)
         VALUES ($1, $2, 'E2E Neon Key', 'e2e-neon-key', 'Smoke product', 100000, true, true)`,
        [productId, catId]
      );
      await db.query(
        `SELECT public.admin_import_keys($1, ARRAY['E2E-KEY-001', 'E2E-KEY-002'])`,
        [productId]
      );
    });

    const storeCatalog = await asRole(db, "anon", null, () =>
      db.query<{ available_keys: number; in_stock: boolean }>(
        `SELECT available_keys, in_stock FROM public.products_public WHERE slug = 'e2e-neon-key'`
      )
    );
    expect(storeCatalog.rows[0]?.available_keys).toBe(2);
    expect(storeCatalog.rows[0]?.in_stock).toBe(true);

    // 4. Buyer purchases 1 key -> receives key -> stock drops to 1, balance = 50,000
    const purchaseRes = await asRole(db, "authenticated", BUYER_ID, () =>
      db.query<{
        result: {
          order_id: string;
          order_code: string;
          balance_after: number;
        };
      }>(
        `SELECT public.purchase_product($1, 1, 'e2e-purchase-idem-001') AS result`,
        [productId]
      )
    );
    const orderId = purchaseRes.rows[0]!.result.order_id;
    expect(purchaseRes.rows[0]?.result.order_code).toMatch(
      /^HLOI-\d{8}-[A-F0-9]{6}$/
    );
    expect(purchaseRes.rows[0]?.result.balance_after).toBe(50000);

    const myKeys = await asRole(db, "authenticated", BUYER_ID, () =>
      db.query<{ key_value: string; status: string }>(
        `SELECT * FROM public.get_my_order_keys($1)`,
        [orderId]
      )
    );
    expect(myKeys.rows).toHaveLength(1);
    expect(["E2E-KEY-001", "E2E-KEY-002"]).toContain(
      myKeys.rows[0]?.key_value
    );
    expect(myKeys.rows[0]?.status).toBe("sold");

    const catalogAfterBuy = await asRole(db, "anon", null, () =>
      db.query<{ available_keys: number }>(
        `SELECT available_keys FROM public.products_public WHERE slug = 'e2e-neon-key'`
      )
    );
    expect(catalogAfterBuy.rows[0]?.available_keys).toBe(1);

    // 5. Admin refunds order -> balance restored to 150,000, key revoked, audit logged, wallet_integrity = 0
    const refundRes = await asRole(db, "authenticated", ADMIN_ID, () =>
      db.query<{ result: { balance_after: number; revoked_keys: number } }>(
        `SELECT public.admin_refund_order($1, 'Hoàn tiền theo yêu cầu smoke test', true) AS result`,
        [orderId]
      )
    );
    expect(refundRes.rows[0]?.result.balance_after).toBe(150000);
    expect(refundRes.rows[0]?.result.revoked_keys).toBe(1);

    await expect(
      asRole(db, "authenticated", BUYER_ID, () =>
        db.query(`SELECT * FROM public.get_my_order_keys($1)`, [orderId])
      )
    ).rejects.toThrow(/ALREADY_REFUNDED/);

    const integrity = await asRole(db, "authenticated", ADMIN_ID, () =>
      db.query(`SELECT * FROM public.wallet_integrity`)
    );
    expect(integrity.rows).toHaveLength(0);
  });
});

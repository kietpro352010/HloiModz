import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
  }),
  usePathname: () => "/cart",
  useSearchParams: () => new URLSearchParams(),
}));

import { LibraryClient } from "@/components/member/LibraryClient";
import { FloatingSocialDock } from "@/components/shared/FloatingSocialDock";
import { NotificationBell } from "@/components/shared/NotificationBell";
import { CartPageClient } from "@/components/store/CartPageClient";
import type { Order, UserNotification } from "@/lib/supabase/types";
import { parseStructuredCredential } from "@/lib/utils/credential-format";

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

const MEMBER_A_ID = "aaaa1111-1111-4111-8111-111111117001";
const MEMBER_B_ID = "bbbb2222-2222-4222-8222-222222227002";
const ADMIN_ID = "cccc3333-3333-4333-8333-333333337003";

const PROD_AUTO_FLASH_ID = "10000000-0000-4000-8000-000000007001";
const PROD_SERVICE_ID = "10000000-0000-4000-8000-000000007002";
const PROD_PREORDER_ID = "10000000-0000-4000-8000-000000007003";

async function setupV7PGlite(): Promise<PGlite> {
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
    GRANT ALL ON ALL TABLES IN SCHEMA auth TO service_role;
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

describe("v7.0 Mini-Store Suite — Privacy, Flash Sale/Tiers, Service/SLA, Pre-order, Cart, Withdrawals & UI", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await setupV7PGlite();

    await asRole(db, "service_role", null, async () => {
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
          ($1::uuid, 'membera7@users.hloimods.local', '{"full_name":"Member A7"}'::jsonb),
          ($2::uuid, 'memberb7@users.hloimods.local', '{"full_name":"Member B7"}'::jsonb),
          ($3::uuid, 'admin7@users.hloimods.local', '{"full_name":"Admin V7"}'::jsonb)`,
        [MEMBER_A_ID, MEMBER_B_ID, ADMIN_ID]
      );

      await db.query(
        `UPDATE public.profiles SET role = 'admin', username = 'adminv7' WHERE id = $1::uuid`,
        [ADMIN_ID]
      );

      await db.query(
        `UPDATE public.profiles SET balance = 1000000 WHERE id = ANY($1::uuid[])`,
        [[MEMBER_A_ID, MEMBER_B_ID]]
      );
      await db.query(
        `INSERT INTO public.wallet_transactions (user_id, type, amount, balance_before, balance_after, note, actor_id)
         VALUES
           ($1::uuid, 'deposit', 1000000, 0, 1000000, 'Seed v7 Member A', $3::uuid),
           ($2::uuid, 'deposit', 1000000, 0, 1000000, 'Seed v7 Member B', $3::uuid)`,
        [MEMBER_A_ID, MEMBER_B_ID, ADMIN_ID]
      );

      const futureIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      await db.query(
        `INSERT INTO public.products (
           id, name, slug, price, cost_price, product_mode, operational_status,
           version_label, download_url, download_visibility,
           flash_sale_price, flash_sale_ends_at, volume_tiers,
           service_fields, sla_hours, sla_label, allow_preorder, low_stock_threshold,
           is_visible, is_on_sale
         ) VALUES
           (
             $1::uuid, 'Acc Flash + Tiers', 'acc-flash-tiers', 100000, 40000, 'paid_auto', 'working',
             'v7.0', 'https://cdn.example.com/v7-loader.zip', 'buyers_only',
             80000, $4::timestamptz, '[{"min_qty":3,"unit_price":70000},{"min_qty":5,"unit_price":60000}]'::jsonb,
             '[]'::jsonb, NULL, '', false, 3, true, true
           ),
           (
             $2::uuid, 'Dịch vụ Nâng cấp VIP', 'dich-vu-nang-vip', 150000, 50000, 'service', 'working',
             'Pro', NULL, 'buyers_only',
             NULL, NULL, '[]'::jsonb,
             '[{"id":"uid","label":"UID Game","placeholder":"123456","required":true},{"id":"note_region","label":"Máy chủ","placeholder":"Asia","required":false}]'::jsonb,
             12, 'Xử lý trong 12 giờ', false, 3, true, true
           ),
           (
             $3::uuid, 'Gói Key Đặt Trước', 'goi-key-dat-truoc', 90000, 30000, 'paid_auto', 'working',
             'v7.1', NULL, 'buyers_only',
             NULL, NULL, '[]'::jsonb,
             '[]'::jsonb, 24, 'Giao hàng đặt trước trong 24h', true, 2, true, true
           )`,
        [PROD_AUTO_FLASH_ID, PROD_SERVICE_ID, PROD_PREORDER_ID, futureIso]
      );

      await db.query(
        `INSERT INTO public.product_keys (product_id, key_value, status) VALUES
          ($1::uuid, 'acc1@mail.com|pass111|2FA999|GhiChu1', 'available'),
          ($1::uuid, 'acc2@mail.com|pass222|2FA888|GhiChu2', 'available'),
          ($1::uuid, 'acc3@mail.com|pass333|2FA777|GhiChu3', 'available'),
          ($1::uuid, 'acc4@mail.com|pass444|2FA666|GhiChu4', 'available'),
          ($1::uuid, 'acc5@mail.com|pass555|2FA555|GhiChu5', 'available'),
          ($1::uuid, 'acc6@mail.com|pass666|2FA444|GhiChu6', 'available')`,
        [PROD_AUTO_FLASH_ID]
      );

      await db.query(
        `INSERT INTO public.coupons (
           code, title, discount_type, discount_value, max_discount_amount, min_order_amount, max_uses, max_uses_per_user, is_active
         ) VALUES (
           'V7CART10K', 'Giảm 10k cho giỏ hàng v7', 'fixed', 10000, NULL, 100000, 10, 2, true
         )`
      );
    });
  });

  afterAll(async () => {
    await db.close();
  });

  it("1. Enforces strict privacy for cost_price and admin_private_settings", async () => {
    await expect(
      asRole(db, "anon", null, () =>
        db.query(`SELECT cost_price FROM public.products LIMIT 1`)
      )
    ).rejects.toThrow();

    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(`SELECT cost_price FROM public.products LIMIT 1`)
      )
    ).rejects.toThrow();

    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(`SELECT * FROM public.admin_private_settings`)
      )
    ).rejects.toThrow();

    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(`SELECT public.admin_get_private_alert_settings()`)
      )
    ).rejects.toThrow(/FORBIDDEN/);

    const pubCols = await asRole(db, "anon", null, async () => {
      const res = await db.query(
        `SELECT * FROM public.products_public WHERE id = $1::uuid`,
        [PROD_AUTO_FLASH_ID]
      );
      return res.rows[0] as Record<string, unknown>;
    });
    expect("cost_price" in pubCols).toBe(false);
    expect("free_public_code" in pubCols).toBe(false);
    expect("download_url" in pubCols).toBe(false);
    expect(pubCols.flash_sale_price).toBe(80000);

    const adminPrivate = await asRole(db, "authenticated", ADMIN_ID, async () => {
      const res = await db.query<{ data: Record<string, unknown> }>(
        `SELECT public.admin_get_product_private_fields($1::uuid) AS data`,
        [PROD_AUTO_FLASH_ID]
      );
      return res.rows[0]!.data;
    });
    expect(Number(adminPrivate.cost_price)).toBe(40000);
    expect(adminPrivate.download_url).toBe("https://cdn.example.com/v7-loader.zip");

    const savedAlerts = await asRole(db, "authenticated", ADMIN_ID, async () => {
      await db.query(
        `SELECT public.admin_save_private_alert_settings($1::jsonb)`,
        [
          JSON.stringify({
            telegram_enabled: true,
            telegram_bot_token: "12345:SECRET_TOKEN",
            telegram_chat_id: "-100999",
            discord_enabled: false,
            discord_webhook_url: "",
            notify_on_order: true,
          }),
        ]
      );
      const getRes = await db.query<{ cfg: Record<string, unknown> }>(
        `SELECT public.admin_get_private_alert_settings() AS cfg`
      );
      return getRes.rows[0]!.cfg;
    });
    expect(savedAlerts.telegram_enabled).toBe(true);
    expect(savedAlerts.telegram_chat_id).toBe("-100999");
  });

  it("2. Computes Flash Sale & Volume Tier unit prices and tracks Profit/Cost KPIs", async () => {
    const qty1Price = await asRole(db, "anon", null, async () => {
      const res = await db.query<{ unit_price: string | number }>(
        `SELECT public.resolve_effective_unit_price(
           price, flash_sale_price, flash_sale_ends_at, volume_tiers, 1, now()
         ) AS unit_price
         FROM public.products WHERE id = $1::uuid`,
        [PROD_AUTO_FLASH_ID]
      );
      return Number(res.rows[0]!.unit_price);
    });
    expect(qty1Price).toBe(80000);

    const qty3Price = await asRole(db, "anon", null, async () => {
      const res = await db.query<{ unit_price: string | number }>(
        `SELECT public.resolve_effective_unit_price(
           price, flash_sale_price, flash_sale_ends_at, volume_tiers, 3, now()
         ) AS unit_price
         FROM public.products WHERE id = $1::uuid`,
        [PROD_AUTO_FLASH_ID]
      );
      return Number(res.rows[0]!.unit_price);
    });
    expect(qty3Price).toBe(70000);

    const purchaseRes = await asRole(db, "authenticated", MEMBER_A_ID, async () => {
      const res = await db.query<{ row: Record<string, unknown> }>(
        `SELECT public.purchase_product($1::uuid, 3, 'v7-idem-tier-001', '', NULL, '{}'::jsonb) AS row`,
        [PROD_AUTO_FLASH_ID]
      );
      return res.rows[0]!.row;
    });
    expect(Number(purchaseRes.unit_price)).toBe(70000);
    expect(Number(purchaseRes.total_amount)).toBe(210000);

    const costRow = await asRole(db, "service_role", null, async () => {
      const res = await db.query<{ unit_cost: string; total_cost: string }>(
        `SELECT unit_cost::text, total_cost::text FROM public.order_costs WHERE order_id = $1::uuid`,
        [purchaseRes.order_id]
      );
      return res.rows[0]!;
    });
    expect(Number(costRow.unit_cost)).toBe(40000);
    expect(Number(costRow.total_cost)).toBe(120000);

    const metrics = await asRole(db, "authenticated", ADMIN_ID, async () => {
      const res = await db.query<{ data: Record<string, unknown> }>(
        `SELECT public.get_admin_dashboard_metrics() AS data`
      );
      return res.rows[0]!.data;
    });
    expect(Number(metrics.total_revenue)).toBe(210000);
    expect(Number(metrics.total_cost)).toBe(120000);
    expect(Number(metrics.net_profit)).toBe(90000);
  });

  it("3. Handles service_fields validation, admin_start_order_processing lock & SLA overdue self-cancel", async () => {
    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(
          `SELECT public.purchase_product($1::uuid, 1, 'v7-idem-svc-miss', '', NULL, '{}'::jsonb)`,
          [PROD_SERVICE_ID]
        )
      )
    ).rejects.toThrow(/MISSING_SERVICE_INPUT/);

    const svcOrder1 = await asRole(db, "authenticated", MEMBER_A_ID, async () => {
      const res = await db.query<{ row: Record<string, unknown> }>(
        `SELECT public.purchase_product($1::uuid, 1, 'v7-idem-svc-ok1', 'Làm sớm giúp mình', NULL, '{"uid":"99887766","note_region":"VN"}'::jsonb) AS row`,
        [PROD_SERVICE_ID]
      );
      return res.rows[0]!.row;
    });
    expect(svcOrder1.status).toBe("pending_approval");
    expect(svcOrder1.sla_deadline_at).toBeTruthy();

    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(`SELECT public.cancel_overdue_service_order($1::uuid)`, [
          svcOrder1.order_id,
        ])
      )
    ).rejects.toThrow(/SLA_NOT_EXPIRED/);

    // Simulate Admin locking order into 'in_progress'
    await asRole(db, "authenticated", ADMIN_ID, async () => {
      await db.query(
        `SELECT public.admin_start_order_processing($1::uuid)`,
        [svcOrder1.order_id]
      );
    });

    // Even if SLA deadline expires while 'in_progress', user cannot self-cancel
    await asRole(db, "service_role", null, async () => {
      await db.query(
        `UPDATE public.orders SET sla_deadline_at = now() - interval '2 hours' WHERE id = $1::uuid`,
        [svcOrder1.order_id]
      );
    });
    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(`SELECT public.cancel_overdue_service_order($1::uuid)`, [
          svcOrder1.order_id,
        ])
      )
    ).rejects.toThrow(/ORDER_ALREADY_IN_PROGRESS/);

    // Complete order 1 by admin
    await asRole(db, "authenticated", ADMIN_ID, async () => {
      await db.query(
        `SELECT public.admin_approve_manual_order($1::uuid, ARRAY[]::text[], 'Đã nâng cấp VIP xong!')`,
        [svcOrder1.order_id]
      );
    });

    // Order 2: overdue while still 'pending_approval' -> self-cancel refunds wallet 100%
    const svcOrder2 = await asRole(db, "authenticated", MEMBER_B_ID, async () => {
      const res = await db.query<{ row: Record<string, unknown> }>(
        `SELECT public.purchase_product($1::uuid, 1, 'v7-idem-svc-ok2', '', NULL, '{"uid":"11223344"}'::jsonb) AS row`,
        [PROD_SERVICE_ID]
      );
      return res.rows[0]!.row;
    });

    await asRole(db, "service_role", null, async () => {
      await db.query(
        `UPDATE public.orders SET sla_deadline_at = now() - interval '3 hours' WHERE id = $1::uuid`,
        [svcOrder2.order_id]
      );
    });

    const cancelRes = await asRole(db, "authenticated", MEMBER_B_ID, async () => {
      const res = await db.query<{ row: Record<string, unknown> }>(
        `SELECT public.cancel_overdue_service_order($1::uuid) AS row`,
        [svcOrder2.order_id]
      );
      return res.rows[0]!.row;
    });
    expect(Number(cancelRes.refunded_amount)).toBe(150000);
    expect(Number(cancelRes.balance_after)).toBe(1000000);

    const notifs = await asRole(db, "authenticated", MEMBER_B_ID, async () => {
      const res = await db.query<{ kind: string; title: string }>(
        `SELECT kind, title FROM public.user_notifications ORDER BY created_at DESC LIMIT 1`
      );
      return res.rows[0]!;
    });
    expect(notifs.kind).toBe("service");
  });

  it("4. Supports Pre-order on zero-stock paid_auto products and atomic multi-item checkout_cart", async () => {
    // Pre-order with 0 keys in stock -> pending_approval + is_preorder = true
    const preorderRes = await asRole(db, "authenticated", MEMBER_A_ID, async () => {
      const res = await db.query<{ row: Record<string, unknown> }>(
        `SELECT public.purchase_product($1::uuid, 1, 'v7-idem-preorder-1', 'Đặt trước giúp em', NULL, '{}'::jsonb) AS row`,
        [PROD_PREORDER_ID]
      );
      return res.rows[0]!.row;
    });
    expect(preorderRes.status).toBe("pending_approval");
    expect(preorderRes.is_preorder).toBe(true);

    // Approve pre-order with key delivery
    await asRole(db, "authenticated", ADMIN_ID, async () => {
      await db.query(
        `SELECT public.admin_approve_manual_order($1::uuid, ARRAY['PREORDER-KEY-9999'], 'Đã về hàng & bàn giao')`,
        [preorderRes.order_id]
      );
    });

    // Atomic rollback if any item in checkout_cart fails validation
    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(
          `SELECT public.checkout_cart($1::jsonb, 'v7-cart-rollback-1', 'V7CART10K')`,
          [
            JSON.stringify([
              { product_id: PROD_AUTO_FLASH_ID, quantity: 1 },
              { product_id: PROD_SERVICE_ID, quantity: 1, service_inputs: {} },
            ]),
          ]
        )
      )
    ).rejects.toThrow(/MISSING_SERVICE_INPUT/);

    // Verify 0 new keys sold or deducted after rollback
    const remainBeforeCart = await asRole(db, "service_role", null, async () => {
      const res = await db.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM public.product_keys WHERE product_id = $1::uuid AND status = 'available'`,
        [PROD_AUTO_FLASH_ID]
      );
      return Number(res.rows[0]!.cnt);
    });
    expect(remainBeforeCart).toBe(3);

    // Valid multi-item cart checkout (qty 2 auto @ 80k + qty 1 service @ 150k - 10k coupon = 300k)
    const cartRes = await asRole(db, "authenticated", MEMBER_A_ID, async () => {
      const res = await db.query<{ row: Record<string, unknown> }>(
        `SELECT public.checkout_cart($1::jsonb, 'v7-cart-ok-001', 'V7CART10K') AS row`,
        [
          JSON.stringify([
            { product_id: PROD_AUTO_FLASH_ID, quantity: 2 },
            {
              product_id: PROD_SERVICE_ID,
              quantity: 1,
              service_inputs: { uid: "CART777" },
            },
          ]),
        ]
      );
      return res.rows[0]!.row;
    });
    expect(String(cartRes.batch_code)).toMatch(/^CART-/);
    expect(Number(cartRes.subtotal_amount)).toBe(310000);
    expect(Number(cartRes.discount_amount)).toBe(10000);
    expect(Number(cartRes.total_amount)).toBe(300000);
    expect((cartRes.orders as unknown[]).length).toBe(2);

    const couponUsed = await asRole(db, "service_role", null, async () => {
      const res = await db.query<{ used_count: string }>(
        `SELECT used_count::text FROM public.coupons WHERE code = 'V7CART10K'`
      );
      return Number(res.rows[0]!.used_count);
    });
    expect(couponUsed).toBe(1);
  });

  it("5. Credits exact bank webhook amount (Gamikey flow) & handles full Withdrawal lifecycle with 0 wallet discrepancies", async () => {
    // Member B creates 100k deposit then transfers 60k via auto bank webhook
    const dep = await asRole(db, "authenticated", MEMBER_B_ID, async () => {
      const res = await db.query<{ row: Record<string, unknown> }>(
        `SELECT public.create_manual_deposit_request(100000, 'Test Gamikey credit') AS row`
      );
      return res.rows[0]!.row;
    });

    await asRole(db, "service_role", null, async () => {
      await db.query(
        `SELECT public.credit_wallet_from_bank_webhook($1, 'FT_V7_PARTIAL_60K', 60000, '{}'::jsonb)`,
        [dep.app_trans_id]
      );
    });

    const depAfter = await asRole(db, "service_role", null, async () => {
      const res = await db.query<{ amount: string; requested_amount: string; status: string }>(
        `SELECT amount::text, requested_amount::text, status FROM public.deposits WHERE id = $1::uuid`,
        [dep.id]
      );
      return res.rows[0]!;
    });
    expect(Number(depAfter.amount)).toBe(60000);
    expect(Number(depAfter.requested_amount)).toBe(100000);
    expect(depAfter.status).toBe("paid");

    // Withdrawal lifecycle on Member B (current balance = 1,060,000)
    const wd1 = await asRole(db, "authenticated", MEMBER_B_ID, async () => {
      const res = await db.query<{ row: Record<string, unknown> }>(
        `SELECT public.create_withdrawal_request(200000, 'MB Bank', '999988887777', 'NGUYEN VAN B', 'Rút lần 1') AS row`
      );
      return res.rows[0]!.row;
    });
    expect(Number(wd1.balance_after)).toBe(860000);

    const wd2 = await asRole(db, "authenticated", MEMBER_B_ID, async () => {
      const res = await db.query<{ row: Record<string, unknown> }>(
        `SELECT public.create_withdrawal_request(100000, 'VCB', '111122223333', 'NGUYEN VAN B', 'Rút lần 2') AS row`
      );
      return res.rows[0]!.row;
    });
    expect(Number(wd2.balance_after)).toBe(760000);

    // 3rd simultaneous pending request blocked
    await expect(
      asRole(db, "authenticated", MEMBER_B_ID, () =>
        db.query(
          `SELECT public.create_withdrawal_request(50000, 'TCB', '44445555', 'NGUYEN VAN B', 'Spam')`
        )
      )
    ).rejects.toThrow(/TOO_MANY_PENDING_WITHDRAWALS/);

    // Member self-cancels wd1 -> refunds 200k; double-cancel blocked
    const cancelWd1 = await asRole(db, "authenticated", MEMBER_B_ID, async () => {
      const res = await db.query<{ row: Record<string, unknown> }>(
        `SELECT public.cancel_my_withdrawal_request($1::uuid) AS row`,
        [wd1.withdrawal_id]
      );
      return res.rows[0]!.row;
    });
    expect(Number(cancelWd1.balance_after)).toBe(960000);

    await expect(
      asRole(db, "authenticated", MEMBER_B_ID, () =>
        db.query(`SELECT public.cancel_my_withdrawal_request($1::uuid)`, [
          wd1.withdrawal_id,
        ])
      )
    ).rejects.toThrow(/WITHDRAWAL_NOT_PENDING/);

    // Admin approves wd2
    const approveWd2 = await asRole(db, "authenticated", ADMIN_ID, async () => {
      const res = await db.query<{ row: Record<string, unknown> }>(
        `SELECT public.admin_review_withdrawal_request($1::uuid, 'approve', 'Đã chuyển khoản VCB') AS row`,
        [wd2.withdrawal_id]
      );
      return res.rows[0]!.row;
    });
    expect(approveWd2.status).toBe("completed");

    // Admin creates & rejects wd3 -> refunds 50k back to wallet
    const wd3 = await asRole(db, "authenticated", MEMBER_B_ID, async () => {
      const res = await db.query<{ row: Record<string, unknown> }>(
        `SELECT public.create_withdrawal_request(50000, 'ACB', '66667777', 'NGUYEN VAN B', 'Test reject') AS row`
      );
      return res.rows[0]!.row;
    });
    const rejectWd3 = await asRole(db, "authenticated", ADMIN_ID, async () => {
      const res = await db.query<{ row: Record<string, unknown> }>(
        `SELECT public.admin_review_withdrawal_request($1::uuid, 'reject', 'Số tài khoản không khớp họ tên') AS row`,
        [wd3.withdrawal_id]
      );
      return res.rows[0]!.row;
    });
    expect(rejectWd3.status).toBe("rejected");
    expect(Number(rejectWd3.balance_after)).toBe(960000);

    // Verify 0 wallet discrepancies across the entire database
    const discrepancies = await asRole(db, "authenticated", ADMIN_ID, async () => {
      const res = await db.query(`SELECT * FROM public.wallet_integrity`);
      return res.rows;
    });
    expect(discrepancies).toHaveLength(0);
  });

  it("6. Parses multi-field credentials and SSR renders LibraryClient, CartPageClient, FloatingSocialDock & NotificationBell", () => {
    const parsedPipe = parseStructuredCredential(
      "user123@gmail.com|MatKhau@99|2FA_ABCD_1234|Mail khoi phuc ok"
    );
    expect(parsedPipe.isStructured).toBe(true);
    expect(parsedPipe.fields).toHaveLength(4);
    expect(parsedPipe.fields[0]?.value).toBe("user123@gmail.com");
    expect(parsedPipe.fields[1]?.isSecret).toBe(true);
    expect(parsedPipe.fields[2]?.isSecret).toBe(true);

    const parsedPlain = parseStructuredCredential("HLOI-KEY-9999-XXXX");
    expect(parsedPlain.isStructured).toBe(false);

    const sampleOrder: Order = {
      id: "99999999-9999-4999-8999-999999997001",
      order_code: "HLOI-20261201-V70001",
      user_id: MEMBER_A_ID,
      product_id: PROD_AUTO_FLASH_ID,
      quantity: 1,
      unit_price: 80000,
      subtotal_amount: 80000,
      discount_amount: 0,
      coupon_id: null,
      coupon_code: null,
      total_amount: 80000,
      status: "completed",
      fulfillment_mode: "auto",
      customer_note: "",
      admin_delivery_note: null,
      approved_at: null,
      approved_by: null,
      idempotency_key: "idem-v7-ssr",
      product_snapshot: {
        id: PROD_AUTO_FLASH_ID,
        name: "Acc Flash + Tiers",
        slug: "acc-flash-tiers",
        version_label: "v7.0",
        download_url: "https://cdn.example.com/v7-loader.zip",
      },
      refund_reason: null,
      refunded_at: null,
      refunded_by: null,
      batch_code: "CART-20261201-AAA111",
      service_inputs: {},
      sla_deadline_at: null,
      started_at: null,
      started_by: null,
      is_preorder: false,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    };

    const libHtml = renderToStaticMarkup(
      React.createElement(LibraryClient, {
        entries: [
          {
            order: sampleOrder,
            keys: [
              {
                id: "k-v7-1",
                key_value: "user123@gmail.com|MatKhau@99",
                status: "sold",
                sold_at: "2026-12-01T00:00:00Z",
              },
            ],
          },
        ],
      })
    );
    expect(libHtml).toContain("Kho sản phẩm đã mua");
    expect(libHtml).toContain("Acc Flash + Tiers");

    const cartHtml = renderToStaticMarkup(
      React.createElement(CartPageClient, {
        initialAuthenticated: true,
        initialBalance: 500000,
        initialPublicCoupons: [],
      })
    );
    expect(cartHtml).toContain("Giỏ hàng đang trống");

    const dockHtml = renderToStaticMarkup(
      React.createElement(FloatingSocialDock, {
        discordUrl: "https://discord.gg/hloimods",
        zaloUrl: "https://zalo.me/hloimods",
        tiktokUrl: "https://tiktok.com/@hloimods",
        telegramUrl: "https://t.me/hloimods",
        workingHoursStart: "08:00",
        workingHoursEnd: "23:00",
        antiPhishingNote: "Admin không bao giờ xin OTP hoặc mật khẩu.",
      })
    );
    expect(dockHtml).toContain("Hỗ trợ");

    const notifications: UserNotification[] = [
      {
        id: "notif-1",
        user_id: MEMBER_A_ID,
        kind: "order",
        title: "Đơn hàng đã hoàn tất",
        body: "Mã key đã sẵn sàng trong Kho nội dung.",
        href: "/orders/HLOI-20261201-V70001",
        is_read: false,
        created_at: "2026-12-01T00:00:00Z",
      },
    ];
    const bellHtml = renderToStaticMarkup(
      React.createElement(NotificationBell, {
        initialNotifications: notifications,
      })
    );
    expect(bellHtml).toContain("1");
  });
});

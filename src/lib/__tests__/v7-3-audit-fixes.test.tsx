import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
  }),
  usePathname: () => "/deposit",
  useSearchParams: () => new URLSearchParams(),
}));

import { DepositClient } from "@/components/member/DepositClient";
import { StoreFooter } from "@/components/shared/StoreFooter";
import { StatusBoardClient } from "@/components/store/StatusBoardClient";
import { StoreFilterBar } from "@/components/store/StoreFilterBar";
import {
  addToCart,
  clearCart,
  getCartItemMaxQuantity,
  syncCartCatalogProducts,
} from "@/lib/store/cart";
import type { Category, ProductPublic } from "@/lib/supabase/types";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { DEFAULT_BANK_INFO_SETTINGS } from "@/lib/validation/settings";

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

const MEMBER_ID = "aaaa7300-1111-4111-8111-111111117301";
const ADMIN_ID = "cccc7300-3333-4333-8333-333333337303";

const FREE_DIRECT_PROD_ID = "73000000-0000-4000-8000-000000000001";
const FREE_LINK_PROD_ID = "73000000-0000-4000-8000-000000000002";
const SERVICE_PROD_ID = "73000000-0000-4000-8000-000000000003";
const MANUAL_PROD_ID = "73000000-0000-4000-8000-000000000004";

async function setupAuditPGlite(): Promise<PGlite> {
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

describe("v7.3 Audit Fixes — RPC Security, Bonus Guard, Cart Stock & UI Consistency", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await setupAuditPGlite();

    await asRole(db, "service_role", null, async () => {
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
          ($1::uuid, 'member73@users.hloimods.local', '{"full_name":"Member 73"}'::jsonb),
          ($2::uuid, 'admin73@users.hloimods.local', '{"full_name":"Admin 73"}'::jsonb)`,
        [MEMBER_ID, ADMIN_ID]
      );

      await db.query(
        `UPDATE public.profiles SET role = 'admin', username = 'admin73' WHERE id = $1::uuid`,
        [ADMIN_ID]
      );

      // Seed 200,000 real deposit + 150,000 admin_credit bonus (total balance = 350,000)
      await db.query(
        `UPDATE public.profiles SET balance = 350000 WHERE id = $1::uuid`,
        [MEMBER_ID]
      );
      await db.query(
        `INSERT INTO public.wallet_transactions (user_id, type, amount, balance_before, balance_after, note, actor_id)
         VALUES
           ($1::uuid, 'deposit', 200000, 0, 200000, 'Real bank deposit', $2::uuid),
           ($1::uuid, 'admin_credit', 150000, 200000, 350000, 'Promo event bonus', $2::uuid)`,
        [MEMBER_ID, ADMIN_ID]
      );

      await db.query(
        `INSERT INTO public.products (
           id, name, slug, price, cost_price, product_mode, operational_status,
           free_public_code, bypass_url, service_fields, sla_hours, sla_label,
           is_visible, is_on_sale
         ) VALUES
           (
             $1::uuid, 'Free Direct Test', 'free-direct-test', 0, 0, 'free_direct', 'working',
             'FREE-DIRECT-OK', NULL, '[]'::jsonb, NULL, '', true, true
           ),
           (
             $2::uuid, 'Free Link Test', 'free-link-test', 0, 0, 'free_link', 'working',
             'FREE-LINK-OK', 'https://example.com/bypass', '[]'::jsonb, NULL, '', true, true
           ),
           (
             $3::uuid, 'Dịch vụ Test SLA', 'service-test-sla', 100000, 20000, 'service', 'working',
             NULL, NULL, '[{"id":"uid","label":"UID","required":true}]'::jsonb, 6, 'Xử lý 6h', true, true
           ),
           (
             $4::uuid, 'Manual Refund Test', 'manual-refund-test', 100000, 20000, 'paid_manual', 'working',
             NULL, NULL, '[]'::jsonb, NULL, '', true, true
           )`,
        [FREE_DIRECT_PROD_ID, FREE_LINK_PROD_ID, SERVICE_PROD_ID, MANUAL_PROD_ID]
      );

      await db.query(
        `INSERT INTO public.coupons (
           code, title, discount_type, discount_value, max_discount_amount, min_order_amount, max_uses, max_uses_per_user, is_active
         ) VALUES (
           'AUDIT10K', 'Giảm 10k audit test', 'fixed', 10000, NULL, 50000, 5, 5, true
         )`
      );
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    await db.close();
  });

  it("1. Enforces is_on_sale & non-maintenance checks in get_public_direct_code and get_free_destination_code", async () => {
    const activeDirect = await asRole(db, "anon", null, async () => {
      const res = await db.query<{ code: string | null }>(
        `SELECT public.get_public_direct_code($1::uuid) AS code`,
        [FREE_DIRECT_PROD_ID]
      );
      return res.rows[0]!.code;
    });
    expect(activeDirect).toBe("FREE-DIRECT-OK");

    const activeDest = await asRole(db, "anon", null, async () => {
      const res = await db.query<{ row: { found: boolean; code?: string } }>(
        `SELECT public.get_free_destination_code('free-link-test') AS row`
      );
      return res.rows[0]!.row;
    });
    expect(activeDest.found).toBe(true);
    expect(activeDest.code).toBe("FREE-LINK-OK");

    // Put both into maintenance / off-sale
    await asRole(db, "service_role", null, async () => {
      await db.query(
        `UPDATE public.products SET operational_status = 'maintenance' WHERE id = $1::uuid`,
        [FREE_DIRECT_PROD_ID]
      );
      await db.query(
        `UPDATE public.products SET is_on_sale = false WHERE id = $1::uuid`,
        [FREE_LINK_PROD_ID]
      );
    });

    const blockedDirect = await asRole(db, "anon", null, async () => {
      const res = await db.query<{ code: string | null }>(
        `SELECT public.get_public_direct_code($1::uuid) AS code`,
        [FREE_DIRECT_PROD_ID]
      );
      return res.rows[0]!.code;
    });
    expect(blockedDirect).toBeNull();

    const blockedDest = await asRole(db, "anon", null, async () => {
      const res = await db.query<{ row: { found: boolean } }>(
        `SELECT public.get_free_destination_code('free-link-test') AS row`
      );
      return res.rows[0]!.row;
    });
    expect(blockedDest.found).toBe(false);
  });

  it("2. Auto-expires stale manual_bank pending deposits past expires_at before enforcing cap of 3", async () => {
    await asRole(db, "service_role", null, async () => {
      for (let i = 1; i <= 3; i += 1) {
        await db.query(
          `INSERT INTO public.deposits (
             user_id, app_trans_id, provider, amount, requested_amount,
             status, transfer_note, expires_at
           ) VALUES (
             $1::uuid, $2, 'manual_bank', 50000, 50000,
             'pending', $3, now() - interval '2 hours'
           )`,
          [MEMBER_ID, `STALE-DEP-${i}`, `HLOI STALE${i}`]
        );
      }
    });

    const freshDeposit = await asRole(db, "authenticated", MEMBER_ID, async () => {
      const res = await db.query<{ row: Record<string, unknown> }>(
        `SELECT public.create_manual_deposit_request(50000, 'Fresh request') AS row`
      );
      return res.rows[0]!.row;
    });
    expect(freshDeposit.status).toBe("pending");

    const statuses = await asRole(db, "service_role", null, async () => {
      const res = await db.query<{ status: string; cnt: string }>(
        `SELECT status, COUNT(*)::text AS cnt
         FROM public.deposits
         WHERE user_id = $1::uuid AND provider = 'manual_bank'
         GROUP BY status`,
        [MEMBER_ID]
      );
      return Object.fromEntries(res.rows.map((r) => [r.status, Number(r.cnt)]));
    });
    expect(statuses.expired).toBe(3);
    expect(statuses.pending).toBe(1);
  });

  it("3. Blocks withdrawing unspent admin_credit bonus while allowing real deposit balance", async () => {
    expect(mapRpcErrorToVietnamese({ message: "BONUS_NOT_WITHDRAWABLE" })).toContain(
      "không thể rút về ngân hàng"
    );

    // Balance is 350,000 (200,000 deposit + 150,000 unspent bonus) -> withdrawing 250,000 must fail
    await expect(
      asRole(db, "authenticated", MEMBER_ID, () =>
        db.query(
          `SELECT public.create_withdrawal_request(250000, 'VCB', '123456789', 'MEMBER AUDIT', 'Cashout bonus')`
        )
      )
    ).rejects.toThrow(/BONUS_NOT_WITHDRAWABLE/);

    // Withdrawing 200,000 real deposited funds succeeds
    const validWd = await asRole(db, "authenticated", MEMBER_ID, async () => {
      const res = await db.query<{ row: Record<string, unknown> }>(
        `SELECT public.create_withdrawal_request(200000, 'VCB', '123456789', 'MEMBER AUDIT', 'Valid withdraw') AS row`
      );
      return res.rows[0]!.row;
    });
    expect(Number(validWd.balance_after)).toBe(150000);
  });

  it("4. Restores coupons.used_count and writes /orders/<code> href on SLA cancellation and admin refund", async () => {
    // 4a: Purchase service order with coupon AUDIT10K (100,000 - 10,000 = 90,000)
    const svcOrder = await asRole(db, "authenticated", MEMBER_ID, async () => {
      const res = await db.query<{ row: Record<string, unknown> }>(
        `SELECT public.purchase_product(
           $1::uuid, 1, 'v73-idem-svc-1', '', 'AUDIT10K', '{"uid":"UID-73"}'::jsonb
         ) AS row`,
        [SERVICE_PROD_ID]
      );
      return res.rows[0]!.row;
    });

    const usedAfterBuy1 = await asRole(db, "service_role", null, async () => {
      const res = await db.query<{ used_count: string }>(
        `SELECT used_count::text FROM public.coupons WHERE code = 'AUDIT10K'`
      );
      return Number(res.rows[0]!.used_count);
    });
    expect(usedAfterBuy1).toBe(1);

    await asRole(db, "service_role", null, async () => {
      await db.query(
        `UPDATE public.orders SET sla_deadline_at = now() - interval '1 hour' WHERE id = $1::uuid`,
        [svcOrder.order_id]
      );
    });

    await asRole(db, "authenticated", MEMBER_ID, async () => {
      await db.query(`SELECT public.cancel_overdue_service_order($1::uuid)`, [
        svcOrder.order_id,
      ]);
    });

    const [usedAfterSlaCancel, slaNotifHref] = await asRole(
      db,
      "service_role",
      null,
      async () => {
        const couponRes = await db.query<{ used_count: string }>(
          `SELECT used_count::text FROM public.coupons WHERE code = 'AUDIT10K'`
        );
        const notifRes = await db.query<{ href: string }>(
          `SELECT href FROM public.user_notifications
           WHERE user_id = $1::uuid
           ORDER BY created_at DESC LIMIT 1`,
          [MEMBER_ID]
        );
        return [
          Number(couponRes.rows[0]!.used_count),
          notifRes.rows[0]!.href,
        ] as const;
      }
    );
    expect(usedAfterSlaCancel).toBe(0);
    expect(slaNotifHref).toBe(`/orders/${String(svcOrder.order_code)}`);

    // 4b: Purchase manual order with coupon AUDIT10K, approve it, then refund it
    const manualOrder = await asRole(db, "authenticated", MEMBER_ID, async () => {
      const res = await db.query<{ row: Record<string, unknown> }>(
        `SELECT public.purchase_product(
           $1::uuid, 1, 'v73-idem-manual-1', 'Test refund coupon', 'AUDIT10K', '{}'::jsonb
         ) AS row`,
        [MANUAL_PROD_ID]
      );
      return res.rows[0]!.row;
    });

    await asRole(db, "authenticated", ADMIN_ID, async () => {
      await db.query(
        `SELECT public.admin_approve_manual_order($1::uuid, NULL, 'Đã giao kiểm thử')`,
        [manualOrder.order_id]
      );
      await db.query(
        `SELECT public.admin_refund_order($1::uuid, 'Khách yêu cầu hoàn thử nghiệm', false)`,
        [manualOrder.order_id]
      );
    });

    const [usedAfterAdminRefund, adminRefundHref] = await asRole(
      db,
      "service_role",
      null,
      async () => {
        const couponRes = await db.query<{ used_count: string }>(
          `SELECT used_count::text FROM public.coupons WHERE code = 'AUDIT10K'`
        );
        const notifRes = await db.query<{ href: string }>(
          `SELECT href FROM public.user_notifications
           WHERE user_id = $1::uuid
           ORDER BY created_at DESC LIMIT 1`,
          [MEMBER_ID]
        );
        return [
          Number(couponRes.rows[0]!.used_count),
          notifRes.rows[0]!.href,
        ] as const;
      }
    );
    expect(usedAfterAdminRefund).toBe(0);
    expect(adminRefundHref).toBe(`/orders/${String(manualOrder.order_code)}`);
  });

  it("5. Enforces cart stock limits, sync availability, and renders consistent v7.3 UI labels", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
      dispatchEvent: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });

    clearCart();

    const outOfStockRes = addToCart({
      productId: "10000000-0000-4000-8000-000000000100",
      slug: "zero-key-auto",
      name: "Zero Key Auto",
      thumbnailUrl: null,
      productMode: "paid_auto",
      unitPrice: 50_000,
      flashSalePrice: null,
      flashSaleEndsAt: null,
      volumeTiers: [],
      serviceFields: [],
      slaHours: null,
      slaLabel: "",
      allowPreorder: false,
      availableKeys: 0,
      quantity: 1,
    });
    expect(outOfStockRes.ok).toBe(false);
    expect(outOfStockRes.reason).toBe("out_of_stock");

    const ltdItem = {
      productId: "10000000-0000-4000-8000-000000000101",
      slug: "two-keys-auto",
      name: "Two Keys Auto",
      thumbnailUrl: null,
      productMode: "paid_auto" as const,
      unitPrice: 80_000,
      flashSalePrice: null,
      flashSaleEndsAt: null,
      volumeTiers: [],
      serviceFields: [],
      slaHours: null,
      slaLabel: "",
      allowPreorder: false,
      availableKeys: 2,
    };
    expect(getCartItemMaxQuantity(ltdItem)).toBe(2);
    expect(addToCart({ ...ltdItem, quantity: 2 }).ok).toBe(true);
    const overStockRes = addToCart({ ...ltdItem, quantity: 1 });
    expect(overStockRes.ok).toBe(false);
    expect(overStockRes.reason).toBe("out_of_stock");

    syncCartCatalogProducts(
      [],
      ["10000000-0000-4000-8000-000000000101"]
    );
    const syncedSnapshot = JSON.parse(
      store.get("hloi_cart_v1") ?? "[]"
    ) as { isAvailable?: boolean; unavailableReason?: string | null }[];
    expect(syncedSnapshot[0]?.isAvailable).toBe(false);
    expect(syncedSnapshot[0]?.unavailableReason).toContain("ngừng hiển thị");

    // StoreFilterBar mode="service"
    const filterHtml = renderToStaticMarkup(
      React.createElement(StoreFilterBar, {
        categories: [],
        initialQuery: "",
        initialCategory: "",
        initialSort: "featured",
        initialInStock: false,
        initialMode: "service",
      })
    );
    expect(filterHtml).toContain("Phân loại: Dịch vụ theo yêu cầu");

    // StatusBoardClient: service, preorder & Flash Sale effective price
    const categories: Category[] = [
      {
        id: "cat-73",
        name: "Tài khoản & Dịch vụ",
        slug: "tai-khoan-dich-vu",
        description: null,
        sort_order: 1,
        is_visible: true,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    ];
    const futureIso = new Date(Date.now() + 3600_000).toISOString();
    const statusProducts: ProductPublic[] = [
      {
        id: "73000000-0000-4000-8000-000000000201",
        category_id: "cat-73",
        name: "Dịch vụ VIP Pro",
        slug: "dich-vu-vip-pro",
        short_description: "",
        description: "",
        price: 120000,
        original_price: null,
        thumbnail_url: null,
        gallery_urls: [],
        badge_text: null,
        is_featured: false,
        is_visible: true,
        is_on_sale: true,
        is_demo: false,
        sort_order: 1,
        sold_count: 5,
        available_keys: 0,
        in_stock: false,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        avg_rating: 5,
        review_count: 1,
        product_mode: "service",
        bypass_url: null,
        free_instruction: "",
        free_direct_code: null,
        operational_status: "working",
        version_label: "",
        download_visibility: "buyers_only",
        public_download_url: null,
        warranty_label: "",
        pre_purchase_note: "",
        variant_group: null,
        variant_label: "",
        variant_sort_order: 0,
        hide_from_store_grid: false,
        service_fields: [],
        sla_hours: 12,
        sla_label: "Hoàn thành 12h",
        volume_tiers: [],
        allow_preorder: false,
        flash_sale_price: 65000,
        flash_sale_ends_at: futureIso,
        low_stock_threshold: 3,
      },
      {
        id: "73000000-0000-4000-8000-000000000202",
        category_id: "cat-73",
        name: "Key Preorder Auto",
        slug: "key-preorder-auto",
        short_description: "",
        description: "",
        price: 90000,
        original_price: null,
        thumbnail_url: null,
        gallery_urls: [],
        badge_text: null,
        is_featured: false,
        is_visible: true,
        is_on_sale: true,
        is_demo: false,
        sort_order: 2,
        sold_count: 1,
        available_keys: 0,
        in_stock: false,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        avg_rating: 0,
        review_count: 0,
        product_mode: "paid_auto",
        bypass_url: null,
        free_instruction: "",
        free_direct_code: null,
        operational_status: "working",
        version_label: "",
        download_visibility: "buyers_only",
        public_download_url: null,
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
        allow_preorder: true,
        flash_sale_price: null,
        flash_sale_ends_at: null,
        low_stock_threshold: 3,
      },
    ];
    const statusHtml = renderToStaticMarkup(
      React.createElement(StatusBoardClient, {
        products: statusProducts,
        categories,
      })
    );
    expect(statusHtml).toContain("Hoàn thành 12h");
    expect(statusHtml).toContain("65.000");
    expect(statusHtml).toContain("Đặt trước");

    // DepositClient removes ZaloPay completely & shows VietQR bank button labels
    const depositWebhookHtml = renderToStaticMarkup(
      React.createElement(DepositClient, {
        initialBalance: 0,
        minAmount: 10_000,
        maxAmount: 10_000_000,
        zalopayConfigured: false,
        bankWebhookConfigured: true,
        bankInfo: { ...DEFAULT_BANK_INFO_SETTINGS, enabled: true },
        initialDeposits: [],
      })
    );
    expect(depositWebhookHtml).not.toContain('id="tab-zalopay"');
    expect(depositWebhookHtml).not.toMatch(/zalopay/i);
    expect(depositWebhookHtml).toContain("Lấy mã VietQR thanh toán");

    const depositManualHtml = renderToStaticMarkup(
      React.createElement(DepositClient, {
        initialBalance: 0,
        minAmount: 10_000,
        maxAmount: 10_000_000,
        zalopayConfigured: true,
        bankWebhookConfigured: false,
        bankInfo: { ...DEFAULT_BANK_INFO_SETTINGS, enabled: true },
        initialDeposits: [],
      })
    );
    expect(depositManualHtml).not.toContain('id="tab-zalopay"');
    expect(depositManualHtml).not.toMatch(/zalopay/i);
    expect(depositManualHtml).toContain("Lấy mã VietQR thanh toán");
    expect(depositManualHtml).toContain("Tôi đã chuyển khoản — Gửi Admin duyệt");

    // StoreFooter shows merged /orders ("Đơn hàng & Key đã mua") instead of /login when authenticated
    const footerAuthHtml = renderToStaticMarkup(
      React.createElement(StoreFooter, {
        storeName: "HLoi Mods",
        storeTagline: "Test",
        supportEmail: "",
        discordUrl: "",
        telegramUrl: "",
        isAuthenticated: true,
      })
    );
    expect(footerAuthHtml).toContain("Đơn hàng &amp; Key đã mua");
    expect(footerAuthHtml).not.toContain("Đăng nhập / Đăng ký");
  });
});

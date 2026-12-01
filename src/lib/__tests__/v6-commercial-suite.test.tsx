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
  usePathname: () => "/status",
  useSearchParams: () => new URLSearchParams(),
}));

import { OrderInvoiceClient } from "@/components/member/OrderInvoiceClient";
import { StatusBoardClient } from "@/components/store/StatusBoardClient";
import type { Category, Order, ProductPublic } from "@/lib/supabase/types";
import { parseProductSnapshot } from "@/lib/validation/order";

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

const MEMBER_A_ID = "aaaa1111-1111-4111-8111-111111116001";
const MEMBER_B_ID = "bbbb2222-2222-4222-8222-222222226002";
const ADMIN_ID = "cccc3333-3333-4333-8333-333333336003";
const PRODUCT_BUYERS_ONLY_ID = "10000000-0000-4000-8000-000000006001";
const PRODUCT_PUBLIC_DL_ID = "10000000-0000-4000-8000-000000006002";
const PRODUCT_MAINTENANCE_ID = "10000000-0000-4000-8000-000000006003";
const PRODUCT_MANUAL_ID = "10000000-0000-4000-8000-000000006004";

async function setupV6PGlite(): Promise<PGlite> {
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

describe("v6.0 Commercial Suite — Status, Loader Privacy, Variants, Coupons & Support Tickets", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await setupV6PGlite();

    await asRole(db, "service_role", null, async () => {
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
          ($1::uuid, 'membera@users.hloimods.local', '{"full_name":"Member A"}'::jsonb),
          ($2::uuid, 'memberb@users.hloimods.local', '{"full_name":"Member B"}'::jsonb),
          ($3::uuid, 'admin@users.hloimods.local', '{"full_name":"Admin V6"}'::jsonb)`,
        [MEMBER_A_ID, MEMBER_B_ID, ADMIN_ID]
      );

      await db.query(
        `UPDATE public.profiles SET role = 'admin', username = 'adminv6' WHERE id = $1::uuid`,
        [ADMIN_ID]
      );

      // Seed starting balances cleanly via credit RPC or ledger rows
      await db.query(
        `UPDATE public.profiles SET balance = 500000 WHERE id = ANY($1::uuid[])`,
        [[MEMBER_A_ID, MEMBER_B_ID]]
      );
      await db.query(
        `INSERT INTO public.wallet_transactions (user_id, type, amount, balance_before, balance_after, note, actor_id)
         VALUES
           ($1::uuid, 'admin_credit', 500000, 0, 500000, 'Seed v6 Member A', $3::uuid),
           ($2::uuid, 'admin_credit', 500000, 0, 500000, 'Seed v6 Member B', $3::uuid)`,
        [MEMBER_A_ID, MEMBER_B_ID, ADMIN_ID]
      );

      await db.query(
        `INSERT INTO public.products (
           id, name, slug, price, product_mode, operational_status, version_label,
           download_url, download_visibility, warranty_label, pre_purchase_note,
           variant_group, variant_label, variant_sort_order, hide_from_store_grid,
           is_visible, is_on_sale
         ) VALUES
         ($1::uuid, 'V6 Mod Pro - 30 Ngày', 'v6-mod-pro-30d', 100000, 'paid_auto', 'working', 'v6.0',
          'https://cdn.example.com/private-loader-v6.zip', 'buyers_only', 'Bảo hành 30 ngày',
          'Tắt antivirus trước khi chạy', 'v6-mod-pro', '30 Ngày', 1, false, true, true),
         ($2::uuid, 'V6 Mod Pro - 7 Ngày', 'v6-mod-pro-7d', 40000, 'paid_auto', 'updating', 'v6.0-beta',
          'https://cdn.example.com/public-loader-7d.zip', 'public', 'Bảo hành 7 ngày',
          '', 'v6-mod-pro', '7 Ngày', 2, true, true, true),
         ($3::uuid, 'V6 Tool Bảo Trì', 'v6-tool-maint', 80000, 'paid_auto', 'maintenance', 'v5.9',
          NULL, 'buyers_only', '', '', NULL, '', 0, false, true, true),
         ($4::uuid, 'V6 Gói Duyệt Tay', 'v6-manual-pack', 60000, 'paid_manual', 'working', 'v2.1',
          'https://cdn.example.com/manual-loader.zip', 'buyers_only', 'Bảo hành full',
          '', NULL, 'VIP', 0, false, true, true)`,
        [
          PRODUCT_BUYERS_ONLY_ID,
          PRODUCT_PUBLIC_DL_ID,
          PRODUCT_MAINTENANCE_ID,
          PRODUCT_MANUAL_ID,
        ]
      );

      await db.query(
        `INSERT INTO public.product_keys (product_id, key_value, status) VALUES
          ($1::uuid, 'KEY-BUYER-V6-001', 'available'),
          ($1::uuid, 'KEY-BUYER-V6-002', 'available'),
          ($1::uuid, 'KEY-BUYER-V6-003', 'available'),
          ($2::uuid, 'KEY-7D-V6-001', 'available'),
          ($3::uuid, 'KEY-MAINT-001', 'available')`,
        [PRODUCT_BUYERS_ONLY_ID, PRODUCT_PUBLIC_DL_ID, PRODUCT_MAINTENANCE_ID]
      );

      await db.query(
        `INSERT INTO public.coupons (
           code, title, discount_type, discount_value, max_discount_amount,
           min_order_amount, product_id, max_uses, max_uses_per_user, is_active, is_public_hint
         ) VALUES
         ('SAVE20MAX30K', 'Giảm 20% tối đa 30k', 'percent', 20, 30000, 50000, NULL, 10, 1, true, true),
         ('SECRET10K', 'Mã ẩn nội bộ 10k', 'fixed', 10000, NULL, 0, $1::uuid, 1, 1, true, false)`,
        [PRODUCT_PUBLIC_DL_ID]
      );
    });
  });

  afterAll(async () => {
    await db.close();
  });

  it("enforces column-level privacy for download_url and public vs buyers_only exposure", async () => {
    // Direct table SELECT download_url fails for anon & authenticated
    await expect(
      asRole(db, "anon", null, () =>
        db.query(`SELECT download_url FROM public.products LIMIT 1`)
      )
    ).rejects.toThrow(/permission denied/i);

    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(`SELECT download_url FROM public.products LIMIT 1`)
      )
    ).rejects.toThrow(/permission denied/i);

    // products_public hides buyers_only download_url and exposes public download_url + blocks in_stock when maintenance
    const pubRows = await asRole(db, "anon", null, async () => {
      const res = await db.query<{
        id: string;
        public_download_url: string | null;
        in_stock: boolean;
        operational_status: string;
        hide_from_store_grid: boolean;
      }>(
        `SELECT id, public_download_url, in_stock, operational_status, hide_from_store_grid
         FROM public.products_public`
      );
      return res.rows;
    });

    const buyersOnlyRow = pubRows.find((r) => r.id === PRODUCT_BUYERS_ONLY_ID);
    const publicDlRow = pubRows.find((r) => r.id === PRODUCT_PUBLIC_DL_ID);
    const maintRow = pubRows.find((r) => r.id === PRODUCT_MAINTENANCE_ID);

    expect(buyersOnlyRow?.public_download_url).toBeNull();
    expect(publicDlRow?.public_download_url).toBe(
      "https://cdn.example.com/public-loader-7d.zip"
    );
    expect(publicDlRow?.hide_from_store_grid).toBe(true);
    expect(maintRow?.operational_status).toBe("maintenance");
    expect(maintRow?.in_stock).toBe(false);

    // admin_get_product_private_fields works for admin and rejects member
    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(`SELECT public.admin_get_product_private_fields($1::uuid)`, [
          PRODUCT_BUYERS_ONLY_ID,
        ])
      )
    ).rejects.toThrow(/FORBIDDEN/);

    const adminPrivate = await asRole(db, "authenticated", ADMIN_ID, async () => {
      const res = await db.query<{
        priv: { download_url: string | null; free_public_code: string | null };
      }>(`SELECT public.admin_get_product_private_fields($1::uuid) AS priv`, [
        PRODUCT_BUYERS_ONLY_ID,
      ]);
      return res.rows[0]?.priv;
    });
    expect(adminPrivate?.download_url).toBe(
      "https://cdn.example.com/private-loader-v6.zip"
    );
  });

  it("blocks checkout on maintenance products, validates & applies coupons atomically, and keeps wallet_integrity at 0 on refund", async () => {
    // 1. Maintenance product rejects purchase_product
    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(`SELECT public.purchase_product($1::uuid, 1, 'idem-maint-1001')`, [
          PRODUCT_MAINTENANCE_ID,
        ])
      )
    ).rejects.toThrow(/PRODUCT_MAINTENANCE/);

    // 2. Public hints exclude non-public SECRET10K
    const publicHints = await asRole(db, "anon", null, async () => {
      const res = await db.query<{ code: string }>(
        `SELECT code FROM public.get_public_hint_coupons($1::uuid)`,
        [PRODUCT_PUBLIC_DL_ID]
      );
      return res.rows.map((r) => r.code);
    });
    expect(publicHints).toContain("SAVE20MAX30K");
    expect(publicHints).not.toContain("SECRET10K");

    // Direct SELECT on public.coupons yields 0 rows for authenticated member, while admin sees coupons via RLS
    const directCoupons = await asRole(db, "authenticated", MEMBER_A_ID, async () => {
      const res = await db.query(`SELECT code FROM public.coupons`);
      return res.rows;
    });
    expect(directCoupons).toHaveLength(0);

    const adminCoupons = await asRole(db, "authenticated", ADMIN_ID, async () => {
      const res = await db.query(`SELECT code FROM public.coupons`);
      return res.rows;
    });
    expect(adminCoupons.length).toBeGreaterThanOrEqual(2);

    // 3. validate_coupon_preview checks product scope, min order & caps discount cleanly
    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(
          `SELECT public.validate_coupon_preview('SECRET10K', $1::uuid, 1)`,
          [PRODUCT_BUYERS_ONLY_ID]
        )
      )
    ).rejects.toThrow(/COUPON_WRONG_PRODUCT/);

    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(
          `SELECT public.validate_coupon_preview('SAVE20MAX30K', $1::uuid, 1)`,
          [PRODUCT_PUBLIC_DL_ID] // 40,000 < 50,000 min_order_amount
        )
      )
    ).rejects.toThrow(/COUPON_MIN_ORDER_NOT_MET/);

    const preview = await asRole(db, "authenticated", MEMBER_A_ID, async () => {
      const res = await db.query<{
        p: {
          subtotal_amount: number;
          discount_amount: number;
          final_amount: number;
        };
      }>(
        `SELECT public.validate_coupon_preview('SAVE20MAX30K', $1::uuid, 2) AS p`,
        [PRODUCT_BUYERS_ONLY_ID] // 200,000 * 20% = 40,000 -> capped at 30,000
      );
      return res.rows[0]?.p;
    });
    expect(preview).toMatchObject({
      subtotal_amount: 200000,
      discount_amount: 30000,
      final_amount: 170000,
    });

    // 4. Purchase with coupon deducts discounted 170,000, snapshots download_url & coupon metadata
    const purchase = await asRole(db, "authenticated", MEMBER_A_ID, async () => {
      const res = await db.query<{
        res: {
          order_id: string;
          order_code: string;
          subtotal_amount: number;
          discount_amount: number;
          coupon_code: string;
          total_amount: number;
          balance_after: number;
        };
      }>(
        `SELECT public.purchase_product($1::uuid, 2, 'idem-coupon-v6-01', '', 'SAVE20MAX30K') AS res`,
        [PRODUCT_BUYERS_ONLY_ID]
      );
      if (!res.rows[0]?.res) throw new Error("Missing purchase result");
      return res.rows[0].res;
    });

    expect(purchase.subtotal_amount).toBe(200000);
    expect(purchase.discount_amount).toBe(30000);
    expect(purchase.coupon_code).toBe("SAVE20MAX30K");
    expect(purchase.total_amount).toBe(170000);
    expect(purchase.balance_after).toBe(330000);

    // Check product_snapshot on the order contains private download_url & variant/warranty
    const orderSnapshot = await asRole(
      db,
      "authenticated",
      MEMBER_A_ID,
      async () => {
        const res = await db.query<{ product_snapshot: unknown }>(
          `SELECT product_snapshot FROM public.orders WHERE id = $1::uuid`,
          [purchase.order_id]
        );
        return parseProductSnapshot(res.rows[0]?.product_snapshot as never);
      }
    );
    expect(orderSnapshot.download_url).toBe(
      "https://cdn.example.com/private-loader-v6.zip"
    );
    expect(orderSnapshot.variant_label).toBe("30 Ngày");
    expect(orderSnapshot.warranty_label).toBe("Bảo hành 30 ngày");

    // 5. Same user cannot reuse max_uses_per_user=1 coupon on active order
    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(
          `SELECT public.purchase_product($1::uuid, 1, 'idem-coupon-v6-02', '', 'SAVE20MAX30K')`,
          [PRODUCT_BUYERS_ONLY_ID]
        )
      )
    ).rejects.toThrow(/COUPON_USER_LIMIT_REACHED/);

    // 6. Global max_uses=1 enforced for SECRET10K (Member B succeeds, second use fails)
    await asRole(db, "authenticated", MEMBER_B_ID, () =>
      db.query(
        `SELECT public.purchase_product($1::uuid, 1, 'idem-secret-b-01', '', 'SECRET10K')`,
        [PRODUCT_PUBLIC_DL_ID]
      )
    );
    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(
          `SELECT public.purchase_product($1::uuid, 1, 'idem-secret-a-02', '', 'SECRET10K')`,
          [PRODUCT_PUBLIC_DL_ID]
        )
      )
    ).rejects.toThrow(/COUPON_USAGE_LIMIT_REACHED/);

    // 7. Admin refunds discounted order -> refunds 170,000 back to 500,000, wallet_integrity remains 0 rows!
    const refundRes = await asRole(db, "authenticated", ADMIN_ID, async () => {
      const res = await db.query<{ r: { refunded_amount: number } }>(
        `SELECT public.admin_refund_order($1::uuid, 'Hoan tien don dung voucher', true) AS r`,
        [purchase.order_id]
      );
      return res.rows[0]?.r;
    });
    expect(refundRes?.refunded_amount).toBe(170000);

    // Also verify manual order approval merges download_url into product_snapshot
    const manualOrder = await asRole(db, "authenticated", MEMBER_A_ID, async () => {
      const res = await db.query<{ r: { order_id: string } }>(
        `SELECT public.purchase_product($1::uuid, 1, 'idem-manual-v6-01', 'UID: test01') AS r`,
        [PRODUCT_MANUAL_ID]
      );
      if (!res.rows[0]?.r) throw new Error("Missing manualOrder");
      return res.rows[0].r;
    });

    await asRole(db, "authenticated", ADMIN_ID, () =>
      db.query(
        `SELECT public.admin_approve_manual_order($1::uuid, ARRAY['MANUAL-KEY-1'], 'Đã bàn giao')`,
        [manualOrder.order_id]
      )
    );

    await asRole(db, "service_role", null, async () => {
      const snapRes = await db.query<{ download_url: string | null }>(
        `SELECT product_snapshot->>'download_url' AS download_url FROM public.orders WHERE id = $1::uuid`,
        [manualOrder.order_id]
      );
      expect(snapRes.rows[0]?.download_url).toBe(
        "https://cdn.example.com/manual-loader.zip"
      );

      const integrity = await db.query(`SELECT * FROM public.wallet_integrity`);
      expect(integrity.rows).toHaveLength(0);
    });
  });

  it("enforces support ticket ownership, anti-spam cap, HTTPS attachment rule, RLS isolation & 2-way replies", async () => {
    // Reject non-HTTPS attachment
    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(
          `SELECT public.create_support_ticket('warranty', 'Lỗi key bảo hành', 'Chi tiết lỗi >= 5 ký tự', NULL, 'http://insecure.example/img.png')`
        )
      )
    ).rejects.toThrow(/INVALID_ATTACHMENT_URL/);

    // Member A creates ticket #1
    const t1 = await asRole(db, "authenticated", MEMBER_A_ID, async () => {
      const res = await db.query<{
        t: { ticket_id: string; ticket_code: string; status: string };
      }>(
        `SELECT public.create_support_ticket('warranty', 'Cần hỗ trợ key VIP', 'Key kích hoạt báo sai HWID sau cài Win', NULL, 'https://imgur.com/abc.png') AS t`
      );
      if (!res.rows[0]?.t) throw new Error("Missing ticket result");
      return res.rows[0].t;
    });
    expect(t1.ticket_code).toMatch(/^TCK-\d{8}-[A-Z0-9]{6}$/);
    expect(t1.status).toBe("open");

    // Member B cannot read or reply to Member A's ticket
    const memberBSeeTickets = await asRole(
      db,
      "authenticated",
      MEMBER_B_ID,
      async () => {
        const res = await db.query(
          `SELECT id FROM public.support_tickets WHERE id = $1::uuid`,
          [t1.ticket_id]
        );
        return res.rows;
      }
    );
    expect(memberBSeeTickets).toHaveLength(0);

    await expect(
      asRole(db, "authenticated", MEMBER_B_ID, () =>
        db.query(
          `SELECT public.reply_support_ticket($1::uuid, 'Hack reply', NULL)`,
          [t1.ticket_id]
        )
      )
    ).rejects.toThrow(/FORBIDDEN/);

    // Member A opens 4 more tickets (total 5 open) -> 6th fails with TOO_MANY_OPEN_TICKETS
    for (let i = 2; i <= 5; i += 1) {
      await asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(
          `SELECT public.create_support_ticket('other', $1, 'Nội dung test giới hạn 5 ticket mở')`,
          [`Ticket mở số ${i}`]
        )
      );
    }
    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(
          `SELECT public.create_support_ticket('other', 'Ticket số 6', 'Vượt quá giới hạn mở cùng lúc')`
        )
      )
    ).rejects.toThrow(/TOO_MANY_OPEN_TICKETS/);

    // Admin replies -> status becomes staff_replied
    const staffReply = await asRole(db, "authenticated", ADMIN_ID, async () => {
      const res = await db.query<{
        r: { status: string; sender_role: string };
      }>(
        `SELECT public.reply_support_ticket($1::uuid, 'Admin đã reset HWID giúp bạn.', NULL) AS r`,
        [t1.ticket_id]
      );
      if (!res.rows[0]?.r) throw new Error("Missing staffReply");
      return res.rows[0].r;
    });
    expect(staffReply.status).toBe("staff_replied");
    expect(staffReply.sender_role).toBe("admin");

    // Admin closes ticket -> Member cannot reply anymore (TICKET_CLOSED)
    await asRole(db, "authenticated", ADMIN_ID, () =>
      db.query(`SELECT public.set_support_ticket_status($1::uuid, 'closed')`, [
        t1.ticket_id,
      ])
    );

    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(
          `SELECT public.reply_support_ticket($1::uuid, 'Tin nhắn sau khi đóng', NULL)`,
          [t1.ticket_id]
        )
      )
    ).rejects.toThrow(/TICKET_CLOSED/);
  });

  it("renders StatusBoardClient & OrderInvoiceClient v6 Loader/Warranty/Coupon/Ticket UI cleanly", () => {
    const categories: Category[] = [
      {
        id: "cat-1",
        name: "GTA V Mods",
        slug: "gta-v-mods",
        description: null,
        sort_order: 1,
        is_visible: true,
        created_at: "2026-11-30T00:00:00Z",
        updated_at: "2026-11-30T00:00:00Z",
      },
    ];

    const products: ProductPublic[] = [
      {
        id: PRODUCT_PUBLIC_DL_ID,
        category_id: "cat-1",
        name: "Mod Public Loader",
        slug: "mod-public-loader",
        short_description: "Mod test",
        description: "",
        price: 40000,
        original_price: null,
        thumbnail_url: null,
        gallery_urls: [],
        badge_text: null,
        is_featured: false,
        is_visible: true,
        is_on_sale: true,
        is_demo: false,
        sort_order: 1,
        sold_count: 10,
        available_keys: 4,
        in_stock: true,
        created_at: "2026-11-30T00:00:00Z",
        updated_at: "2026-11-30T00:00:00Z",
        avg_rating: 5,
        review_count: 2,
        product_mode: "paid_auto",
        bypass_url: null,
        free_instruction: "",
        free_direct_code: null,
        operational_status: "updating",
        version_label: "v6.0-beta",
        download_visibility: "public",
        public_download_url: "https://cdn.example.com/public-loader-7d.zip",
        warranty_label: "Bảo hành 7 ngày",
        pre_purchase_note: "",
        variant_group: "v6-mod",
        variant_label: "7 Ngày",
        variant_sort_order: 1,
        hide_from_store_grid: false,
        service_fields: [],
        sla_hours: null,
        sla_label: "",
        volume_tiers: [],
        allow_preorder: false,
        flash_sale_price: null,
        flash_sale_ends_at: null,
        low_stock_threshold: 3,
      },
      {
        id: PRODUCT_MAINTENANCE_ID,
        category_id: "cat-1",
        name: "Tool Private Maint",
        slug: "tool-private-maint",
        short_description: "",
        description: "",
        price: 80000,
        original_price: null,
        thumbnail_url: null,
        gallery_urls: [],
        badge_text: null,
        is_featured: false,
        is_visible: true,
        is_on_sale: true,
        is_demo: false,
        sort_order: 2,
        sold_count: 0,
        available_keys: 2,
        in_stock: false,
        created_at: "2026-11-30T00:00:00Z",
        updated_at: "2026-11-30T00:00:00Z",
        avg_rating: 0,
        review_count: 0,
        product_mode: "paid_auto",
        bypass_url: null,
        free_instruction: "",
        free_direct_code: null,
        operational_status: "maintenance",
        version_label: "v5.9",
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
        allow_preorder: false,
        flash_sale_price: null,
        flash_sale_ends_at: null,
        low_stock_threshold: 3,
      },
    ];

    const statusHtml = renderToStaticMarkup(
      React.createElement(StatusBoardClient, { products, categories })
    );
    expect(statusHtml).toContain("Mod Public Loader");
    expect(statusHtml).toContain("v6.0-beta");
    expect(statusHtml).toContain("Đang cập nhật");
    expect(statusHtml).toContain("Tải Loader");
    expect(statusHtml).toContain("Tool Private Maint");
    expect(statusHtml).toContain("Bảo trì");
    expect(statusHtml).toContain("Loader cấp trong hóa đơn");

    const order: Order = {
      id: "99999999-9999-4999-8999-999999996001",
      order_code: "HLOI-20261130-V60001",
      user_id: MEMBER_A_ID,
      product_id: PRODUCT_BUYERS_ONLY_ID,
      quantity: 2,
      unit_price: 100000,
      subtotal_amount: 200000,
      discount_amount: 30000,
      coupon_id: null,
      coupon_code: "SAVE20MAX30K",
      total_amount: 170000,
      status: "completed",
      fulfillment_mode: "auto",
      customer_note: "",
      admin_delivery_note: null,
      approved_at: null,
      approved_by: null,
      idempotency_key: "idem-ssr-1",
      product_snapshot: {
        id: PRODUCT_BUYERS_ONLY_ID,
        name: "V6 Mod Pro - 30 Ngày",
        slug: "v6-mod-pro-30d",
        variant_label: "30 Ngày",
        version_label: "v6.0",
        warranty_label: "Bảo hành 30 ngày",
        download_url: "https://cdn.example.com/private-loader-v6.zip",
        subtotal_amount: 200000,
        discount_amount: 30000,
        coupon_code: "SAVE20MAX30K",
      },
      refund_reason: null,
      refunded_at: null,
      refunded_by: null,
      batch_code: null,
      service_inputs: {},
      sla_deadline_at: null,
      started_at: null,
      started_by: null,
      is_preorder: false,
      created_at: "2026-11-30T00:00:00Z",
      updated_at: "2026-11-30T00:00:00Z",
    };

    const invoiceHtml = renderToStaticMarkup(
      React.createElement(OrderInvoiceClient, {
        order,
        buyerEmail: "@membera",
        keys: [
          {
            key_id: "k1",
            key_value: "V6KEY-1111-2222",
            status: "sold",
            sold_at: "2026-11-30T00:00:00Z",
            revoked_at: null,
          },
        ],
        keysError: null,
      })
    );
    expect(invoiceHtml).toContain("SAVE20MAX30K");
    expect(invoiceHtml).toContain("-30.000");
    expect(invoiceHtml).toContain("Bảo hành 30 ngày");
    expect(invoiceHtml).toContain(
      'href="https://cdn.example.com/private-loader-v6.zip"'
    );
    expect(invoiceHtml).toContain(
      "/tickets?orderId=99999999-9999-4999-8999-999999996001&amp;orderCode=HLOI-20261130-V60001"
    );
  });
});

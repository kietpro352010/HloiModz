import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
  }),
  usePathname: () => "/admin",
  useSearchParams: () => new URLSearchParams(),
}));

import { createManualDepositAction } from "@/app/(member)/deposit/actions";
import { AdminNav } from "@/components/admin/AdminNav";
import { AdminQuickApprovalHub } from "@/components/admin/AdminQuickApprovalHub";
import { OrdersAdminClient } from "@/components/admin/OrdersAdminClient";
import { ProductsAdminClient } from "@/components/admin/ProductsAdminClient";
import { SettingsAdminClient } from "@/components/admin/SettingsAdminClient";
import { TransactionsAdminClient } from "@/components/admin/TransactionsAdminClient";
import { HeroLivePreview } from "@/components/store/HeroLivePreview";
import * as authGuards from "@/lib/auth/guards";
import * as adminAlerts from "@/lib/notifications/admin-alerts";
import * as siteSettingsModule from "@/lib/settings/site-settings";
import * as supabaseServer from "@/lib/supabase/server";
import * as rateLimitModule from "@/lib/utils/rate-limit";
import {
  DEFAULT_SITE_SETTINGS,
  parseSiteSettingsWithFallback,
} from "@/lib/validation/settings";

describe("Manual approval workflow & simplified admin UI", () => {
  it("renders AdminNav with 7 streamlined links and live pending badges", () => {
    const html = renderToStaticMarkup(
      React.createElement(AdminNav, {
        role: "admin",
        email: "@kiet_admin",
        pendingCounts: { orders: 4, deposits: 2, tickets: 1 },
      })
    );

    expect(html).toContain("HLoi Admin");
    expect(html).toContain("Tổng quan");
    expect(html).toContain("Lịch sử");
    expect(html).toContain("Hỗ trợ");
    expect(html).toContain("Sản phẩm");
    expect(html).toContain("Khách hàng");
    expect(html).toContain("Giao diện");
    expect(html).toContain("Cài đặt");
    expect(html).toContain(">6<");
    expect(html).toContain(">1<");
    expect(html).not.toContain('href="/admin/coupons"');
  });

  it("renders AdminQuickApprovalHub with deposits, manual orders, service fields, and support tickets", () => {
    const html = renderToStaticMarkup(
      React.createElement(AdminQuickApprovalHub, {
        pendingOrders: [
          {
            id: "11111111-1111-4111-8111-111111111101",
            order_code: "HLOI-20261202-AAA111",
            buyerHandle: "khach_vip",
            productName: "Gói Cài Đặt Tối Ưu PC",
            quantity: 1,
            total_amount: 199000,
            status: "pending_approval",
            customer_note: "Cài giúp bản 64-bit vào tối nay",
            service_inputs: { uid: "987654321" },
            created_at: "2026-12-02T10:00:00Z",
          },
        ],
        pendingDeposits: [
          {
            id: "22222222-2222-4222-8222-222222222201",
            buyerHandle: "nap_tien_user",
            amount: 200000,
            transfer_note: "HLOI 556677",
            user_note: "Đã chuyển MB Bank",
            app_trans_id: "MANUAL_261202_556677",
            created_at: "2026-12-02T09:50:00Z",
          },
        ],
        openTickets: [
          {
            id: "33333333-3333-4333-8333-333333333301",
            ticket_code: "TCK-20261202-01",
            buyerHandle: "khach_vip",
            subject: "Hỗ trợ gia hạn thêm thiết bị",
            category: "warranty",
            status: "open",
            last_message_at: "2026-12-02T09:55:00Z",
          },
        ],
        totalPendingOrdersCount: 1,
        totalPendingDepositsCount: 1,
        totalOpenTicketsCount: 1,
        permissions: {
          canOrders: true,
          canDeposits: true,
          canTickets: true,
          canProducts: true,
        },
      })
    );

    expect(html).toContain("Cần duyệt &amp; xử lý tay");
    expect(html).toContain("3 mục chờ xử lý");
    expect(html).not.toContain("Chuyển toàn bộ sang Duyệt tay");
    expect(html).toContain("HLOI 556677");
    expect(html).toContain("+200.000");
    expect(html).toContain("Duyệt cộng tiền");
    expect(html).toContain("HLOI-20261202-AAA111");
    expect(html).toContain("uid:");
    expect(html).toContain("987654321");
    expect(html).toContain("Cài giúp bản 64-bit vào tối nay");
    expect(html).toContain("Giao đơn");
    expect(html).toContain("Hoàn tiền");
    expect(html).toContain('href="/admin/tickets?ticketId=33333333-3333-4333-8333-333333333301"');
  });

  it("renders OrdersAdminClient actionable filter and TransactionsAdminClient manual deposit pills", () => {
    const ordersHtml = renderToStaticMarkup(
      React.createElement(OrdersAdminClient, {
        orders: [],
        searchQuery: "",
        statusFilter: "actionable",
        currentPage: 1,
        totalPages: 1,
        totalItems: 0,
      })
    );
    expect(ordersHtml).toContain("Hàng thủ công");

    const txHtml = renderToStaticMarkup(
      React.createElement(TransactionsAdminClient, {
        activeTab: "deposits",
        searchQuery: "",
        statusFilter: "pending",
        txTypeFilter: "",
        currentPage: 1,
        totalPages: 1,
        totalItems: 1,
        permissions: { canOrders: true, canDeposits: true, canLedger: true, canAudit: true },
        bankWebhookConfigured: false,
        deposits: [
          {
            id: "22222222-2222-4222-8222-222222222201",
            user_id: "44444444-4444-4444-8444-444444444401",
            provider: "manual_bank",
            app_trans_id: "MANUAL_261202_889900",
            zp_trans_id: null,
            amount: 100000,
            requested_amount: 100000,
            status: "pending",
            order_url: null,
            qr_code: null,
            raw_callback: null,
            last_queried_at: null,
            transfer_note: "HLOI 889900",
            user_note: "CK lúc 14h",
            error_note: null,
            reviewed_by: null,
            reviewed_at: null,
            paid_at: null,
            expires_at: "2026-12-03T00:00:00Z",
            created_at: "2026-12-02T10:00:00Z",
            updated_at: "2026-12-02T10:00:00Z",
            userEmail: "@khach1",
          },
        ],
        ledger: [],
        auditLogs: [],
      })
    );
    expect(txHtml).toContain("Chờ Admin duyệt");
    expect(txHtml).toContain("Đã cộng tiền");
    expect(txHtml).toContain("Mã CK: HLOI 889900");
    expect(txHtml).not.toContain("Đối soát ngay");
  });

  it("streamlines ProductsAdminClient and SettingsAdminClient with auto key vault & manual operations", () => {
    const productsHtml = renderToStaticMarkup(
      React.createElement(ProductsAdminClient, {
        activeTab: "products",
        searchQuery: "",
        modeFilter: "",
        selectedProductId: "",
        currentPage: 1,
        totalPages: 1,
        totalItems: 0,
        permissions: { canProducts: true, canKeys: true, canReviews: true },
        categories: [],
        allCategories: [],
        products: [],
        productOptions: [],
        keys: [],
        reviews: [],
      })
    );
    expect(productsHtml).toContain("Sản phẩm &amp; Kho hàng");
    expect(productsHtml).toContain('href="/admin/coupons"');
    expect(productsHtml).toContain("Mã giảm giá");
    expect(productsHtml).toContain("Hàng tự động");
    expect(productsHtml).toContain("Hàng thủ công");
    expect(productsHtml).not.toContain("Dịch vụ theo yêu cầu");
    expect(productsHtml).not.toContain("Thời gian giao dự kiến");
    expect(productsHtml).toContain("Kho hàng tự động");

    const settingsHtml = renderToStaticMarkup(
      React.createElement(SettingsAdminClient, {
        initialSettings: DEFAULT_SITE_SETTINGS,
      })
    );
    expect(settingsHtml).toContain("1. Thương hiệu");
    expect(settingsHtml).toContain("2. Ngân hàng VietQR");
    expect(settingsHtml).not.toContain("SePay / Casso");
  });

  it("ensures storefront defaults, HeroLivePreview, and legacy upgrader reflect v12.1 24/7 auto-key + 08:00–23:00 service SLA copy", () => {
    const previewHtml = renderToStaticMarkup(
      React.createElement(HeroLivePreview)
    );
    expect(previewHtml).toContain("02 · Duyệt &amp; Giao Key");

    expect(DEFAULT_SITE_SETTINGS.hero.badge).toBe(
      "Giao Key Tự Động 24/7 (< 1 Giây) · Hỗ Trợ Dịch Vụ 08:00–23:00"
    );
    expect(DEFAULT_SITE_SETTINGS.announcement.text).toContain(
      "Giao Key Tự Động 24/7 (< 1 Giây)"
    );

    const upgraded = parseSiteSettingsWithFallback({
      ...DEFAULT_SITE_SETTINGS,
      hero: {
        ...DEFAULT_SITE_SETTINGS.hero,
        badge: "Duyệt Thủ Công · 08:00–23:00",
        subtitle:
          "Thanh toán an toàn bằng số dư ví; quản trị viên trực duyệt nạp ví VietQR và bàn giao từng đơn hàng khung 08:00–23:00 (GMT+7).",
      },
      announcement: {
        ...DEFAULT_SITE_SETTINGS.announcement,
        badge: "KHO KEY BẢN QUYỀN",
        text: "Thanh toán bằng số dư ví · Nạp ví VietQR kèm mã đơn · Admin trực duyệt & bàn giao 08:00–23:00",
      },
    });
    expect(upgraded.hero.badge).toBe(
      "Giao Key Tự Động 24/7 (< 1 Giây) · Hỗ Trợ Dịch Vụ 08:00–23:00"
    );
    expect(upgraded.hero.subtitle).toBe(DEFAULT_SITE_SETTINGS.hero.subtitle);
    expect(upgraded.announcement.text).toBe(
      DEFAULT_SITE_SETTINGS.announcement.text
    );
  });
});

describe("Security & persistence hardening (v8.1)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("removes hardcoded default admin credentials from runtime auth and bootstrap script", () => {
    const root = process.cwd();
    const authActionsSrc = fs.readFileSync(
      path.join(root, "src/app/(auth)/actions.ts"),
      "utf8"
    );
    const bootstrapScriptSrc = fs.readFileSync(
      path.join(root, "scripts/bootstrap-admin.mjs"),
      "utf8"
    );
    const forbiddenLiteral = `@${"Admin123"}`;
    expect(authActionsSrc).not.toContain(forbiddenLiteral);
    expect(bootstrapScriptSrc).not.toContain(forbiddenLiteral);
    expect(authActionsSrc).toContain("INITIAL_ADMIN_PASSWORD");
    expect(authActionsSrc).toContain("timingSafeEqual");
  });

  it("blocks bootstrapping another 'admin' once any admin already exists in PGlite (SQL 0014)", async () => {
    const db = new PGlite();
    try {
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

      const migrationFiles = [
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
        "supabase/migrations/202612020014_v8_1_security_and_manual_hardening.sql",
        "supabase/migrations/202612020015_v10_0_product_specs_and_ux.sql",
        "supabase/migrations/202612030016_v11_0_user_ux_leaderboard_and_wallet.sql",
      ];

      for (const rel of migrationFiles) {
        await db.exec(fs.readFileSync(path.join(process.cwd(), rel), "utf8"));
      }

      const FIRST_ADMIN_ID = "11111111-1111-4111-8111-111111110001";
      const SECOND_ADMIN_ID = "22222222-2222-4222-8222-222222220002";

      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data)
         VALUES ($1, 'admin@users.hloimods.local', '{"username":"admin"}'::jsonb)`,
        [FIRST_ADMIN_ID]
      );

      const firstRes = await db.query<{
        result: { promoted: boolean; already_admin: boolean };
      }>(`SELECT public.bootstrap_default_admin_account($1) AS result`, [
        FIRST_ADMIN_ID,
      ]);
      expect(firstRes.rows[0]?.result).toMatchObject({
        promoted: true,
        already_admin: false,
      });

      const idempotentRes = await db.query<{
        result: { promoted: boolean; already_admin: boolean };
      }>(`SELECT public.bootstrap_default_admin_account($1) AS result`, [
        FIRST_ADMIN_ID,
      ]);
      expect(idempotentRes.rows[0]?.result).toMatchObject({
        promoted: false,
        already_admin: true,
      });

      // Rename first admin username to simulate a later default-'admin' user created while an admin already exists
      await db.query(
        `UPDATE public.profiles SET username = 'owner_root' WHERE id = $1`,
        [FIRST_ADMIN_ID]
      );
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data)
         VALUES ($1, 'admin@users.hloimods.local', '{"username":"admin"}'::jsonb)`,
        [SECOND_ADMIN_ID]
      );

      await expect(
        db.query(`SELECT public.bootstrap_default_admin_account($1)`, [
          SECOND_ADMIN_ID,
        ])
      ).rejects.toThrow(/ADMIN_ALREADY_EXISTS/);
    } finally {
      await db.close();
    }
  });

  it("dispatches Telegram/Discord deposit alert with HLOI transfer code on createManualDepositAction", async () => {
    const userId = "99999999-9999-4999-8999-999999990001";
    const depositId = "88888888-8888-4888-8888-888888880001";

    vi.spyOn(authGuards, "requireUser").mockResolvedValue({
      userId,
      username: "khach_vietqr",
      email: "khach_vietqr@users.hloimods.local",
      profile: {
        id: userId,
        username: "khach_vietqr",
        email: "khach_vietqr@users.hloimods.local",
        full_name: "Khách VietQR",
        avatar_url: null,
        role: "member",
        staff_permissions: {},
        balance: 0,
        is_banned: false,
        banned_reason: null,
        created_at: "2026-12-02T00:00:00Z",
        updated_at: "2026-12-02T00:00:00Z",
      },
    });

    vi.spyOn(rateLimitModule, "checkRateLimit").mockResolvedValue({
      allowed: true,
      remaining: 4,
      resetAt: new Date(Date.now() + 60_000),
      source: "postgres",
    });

    vi.spyOn(siteSettingsModule, "getSiteSettings").mockResolvedValue({
      ...DEFAULT_SITE_SETTINGS,
      bank_info: {
        ...DEFAULT_SITE_SETTINGS.bank_info,
        enabled: true,
        bank_name: "MB Bank",
        account_number: "0123456789",
        account_holder: "HLOI MODS",
      },
    });

    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({
        data: {
          id: depositId,
          user_id: userId,
          provider: "manual_bank",
          amount: 100000,
          requested_amount: 100000,
          status: "pending",
          app_trans_id: "MANUAL_261202_A1B2C3D4",
          transfer_note: "HLOI A1B2C3",
          user_note: "CK MB Bank",
          expires_at: "2026-12-03T00:00:00Z",
          created_at: "2026-12-02T00:00:00Z",
          updated_at: "2026-12-02T00:00:00Z",
        },
        error: null,
      }),
    } as unknown as Awaited<ReturnType<typeof supabaseServer.tryCreateClient>>);

    const alertSpy = vi
      .spyOn(adminAlerts, "dispatchAdminAlert")
      .mockResolvedValue(undefined);

    const result = await createManualDepositAction({
      amount: 100000,
      userNote: "CK MB Bank",
    });

    expect(result.ok).toBe(true);
    expect(result.deposit?.transfer_note).toBe("HLOI A1B2C3");

    await new Promise((r) => setTimeout(r, 25));
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "deposit",
        title: expect.stringContaining("+100.000"),
        lines: expect.arrayContaining([
          expect.stringContaining("@khach_vietqr"),
          expect.stringContaining("HLOI A1B2C3"),
        ]),
      })
    );
  });
});

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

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

import { AdminNav } from "@/components/admin/AdminNav";
import { AdminQuickApprovalHub } from "@/components/admin/AdminQuickApprovalHub";
import { OrdersAdminClient } from "@/components/admin/OrdersAdminClient";
import { ProductsAdminClient } from "@/components/admin/ProductsAdminClient";
import { SettingsAdminClient } from "@/components/admin/SettingsAdminClient";
import { TransactionsAdminClient } from "@/components/admin/TransactionsAdminClient";
import { HeroLivePreview } from "@/components/store/HeroLivePreview";
import {
  DEFAULT_SITE_SETTINGS,
  parseSiteSettingsWithFallback,
} from "@/lib/validation/settings";

describe("Manual approval workflow & simplified admin UI", () => {
  it("renders AdminNav with live pending badges and streamlined sidebar without standalone coupons item", () => {
    const html = renderToStaticMarkup(
      React.createElement(AdminNav, {
        role: "admin",
        email: "@kiet_admin",
        pendingCounts: { orders: 4, deposits: 2, tickets: 1 },
      })
    );

    expect(html).toContain("HLoi Admin");
    expect(html).toContain("Vận hành");
    expect(html).toContain("Hàng hóa &amp; Khách");
    expect(html).toContain("Cấu hình cửa hàng");
    expect(html).toContain("Trung tâm duyệt");
    expect(html).toContain("Nạp ví &amp; Giao dịch");
    expect(html).toContain(">7<");
    expect(html).toContain(">4<");
    expect(html).toContain(">2<");
    expect(html).toContain(">1<");
    expect(html).not.toContain('href="/admin/coupons"');
  });

  it("renders AdminQuickApprovalHub with deposits, orders, service fields, tickets, and legacy conversion banner", () => {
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
        legacyAutoProductsCount: 2,
        permissions: {
          canOrders: true,
          canDeposits: true,
          canTickets: true,
          canProducts: true,
        },
      })
    );

    expect(html).toContain("Hàng đợi cần duyệt tay ngay");
    expect(html).toContain("3 mục chờ xử lý");
    expect(html).toContain("Chuyển toàn bộ sang Duyệt tay");
    expect(html).toContain("HLOI 556677");
    expect(html).toContain("+200.000");
    expect(html).toContain("Duyệt cộng tiền");
    expect(html).toContain("HLOI-20261202-AAA111");
    expect(html).toContain("uid:");
    expect(html).toContain("987654321");
    expect(html).toContain("Cài giúp bản 64-bit vào tối nay");
    expect(html).toContain("Nhận xử lý");
    expect(html).toContain("Duyệt &amp; Giao");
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
    expect(ordersHtml).toContain("Cần xử lý");

    const txHtml = renderToStaticMarkup(
      React.createElement(TransactionsAdminClient, {
        activeTab: "deposits",
        searchQuery: "",
        statusFilter: "pending",
        txTypeFilter: "",
        currentPage: 1,
        totalPages: 1,
        totalItems: 1,
        permissions: { canDeposits: true, canLedger: true, canAudit: true },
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

  it("streamlines ProductsAdminClient and SettingsAdminClient for manual operations", () => {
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
    expect(productsHtml).toContain("Quản lý Sản phẩm &amp; Danh mục");
    expect(productsHtml).toContain('href="/admin/coupons"');
    expect(productsHtml).toContain("Mã giảm giá");
    expect(productsHtml).toContain("Duyệt thủ công");
    expect(productsHtml).toContain("Dịch vụ theo yêu cầu");
    expect(productsHtml).not.toContain("Kho License Key");
    expect(productsHtml).not.toContain("Giao tự động (Kho Key)");

    const settingsHtml = renderToStaticMarkup(
      React.createElement(SettingsAdminClient, {
        initialSettings: DEFAULT_SITE_SETTINGS,
      })
    );
    expect(settingsHtml).toContain("1. Thương hiệu");
    expect(settingsHtml).toContain("2. Ngân hàng VietQR");
    expect(settingsHtml).not.toContain("SePay / Casso");
  });

  it("ensures storefront defaults, HeroLivePreview, and legacy upgrader reflect manual approval copy without 1-second claims", () => {
    const previewHtml = renderToStaticMarkup(
      React.createElement(HeroLivePreview)
    );
    expect(previewHtml).toContain("02 · Duyệt &amp; Giao Key");
    expect(previewHtml).not.toContain("1 giây");
    expect(previewHtml).not.toContain("24/7");

    expect(JSON.stringify(DEFAULT_SITE_SETTINGS)).not.toContain("1 giây");

    const upgraded = parseSiteSettingsWithFallback({
      ...DEFAULT_SITE_SETTINGS,
      hero: {
        ...DEFAULT_SITE_SETTINGS.hero,
        badge: "Giao Key Qua Ví · Hỗ Trợ 08:00–23:00",
        subtitle:
          "Thanh toán bằng số dư ví để nhận License Key tự động sau 1 giây (24/7). Nạp chuyển khoản ngân hàng & dịch vụ kỹ thuật được trực duyệt khung 08:00–23:00 (GMT+7).",
      },
      announcement: {
        ...DEFAULT_SITE_SETTINGS.announcement,
        badge: "KHO KEY BẢN QUYỀN",
        text: "Mua bằng số dư ví giao Key tự động 24/7 · Nạp ví qua VietQR ngân hàng kèm mã đơn (08:00–23:00)",
      },
    });
    expect(upgraded.hero.badge).toBe("Duyệt Thủ Công · 08:00–23:00");
    expect(upgraded.hero.subtitle).not.toContain("1 giây");
    expect(upgraded.announcement.text).not.toContain("24/7");
  });
});

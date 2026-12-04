import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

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
  usePathname: () => "/store",
  useSearchParams: () => new URLSearchParams(),
}));

const guardsMock = vi.hoisted(() => {
  class MockAuthorizationError extends Error {
    status: number;
    constructor(message: string, status = 403) {
      super(message);
      this.status = status;
    }
  }
  return {
    AuthorizationError: MockAuthorizationError,
    requirePermission: vi.fn(),
  };
});

vi.mock("@/lib/auth/guards", () => ({
  AuthorizationError: guardsMock.AuthorizationError,
  requirePermission: guardsMock.requirePermission,
  evaluateStaffAccess: vi.fn(() => ({ ok: true })),
}));

const supabaseServerMock = vi.hoisted(() => ({
  tryCreateClient: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  tryCreateClient: supabaseServerMock.tryCreateClient,
}));

import { getAdminOrderDetailAction } from "@/app/admin/orders/actions";
import { getAdminCustomerOverviewAction } from "@/app/admin/users/actions";
import { AppearanceAdminClient } from "@/components/admin/AppearanceAdminClient";
import { OrdersAdminClient } from "@/components/admin/OrdersAdminClient";
import { ProductsAdminClient } from "@/components/admin/ProductsAdminClient";
import { TransactionsAdminClient } from "@/components/admin/TransactionsAdminClient";
import { UsersAdminClient } from "@/components/admin/UsersAdminClient";
import { DepositClient } from "@/components/member/DepositClient";
import { MemberSidebar } from "@/components/member/MemberSidebar";
import { StoreFooter } from "@/components/shared/StoreFooter";
import { StoreHeader } from "@/components/shared/StoreHeader";
import { HomeProductShowcaseTabs } from "@/components/store/HomeProductShowcaseTabs";
import { ProductCard } from "@/components/store/ProductCard";
import { ProductGallery } from "@/components/store/ProductGallery";
import { StoreFilterBar } from "@/components/store/StoreFilterBar";
import type { Category, ProductPublic, Profile } from "@/lib/supabase/types";
import { parseProductGalleryUrls } from "@/lib/utils/product-media";
import {
  DEFAULT_BANK_INFO_SETTINGS,
  DEFAULT_SITE_SETTINGS,
} from "@/lib/validation/settings";

const SAMPLE_CATEGORIES: Category[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Mod Menu Cao Cấp",
    slug: "mod-menu-cao-cap",
    description: "Mod Menu",
    sort_order: 1,
    is_visible: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

const SAMPLE_PRODUCTS: ProductPublic[] = [
  {
    id: "22222222-2222-4222-8222-222222222201",
    category_id: "11111111-1111-4111-8111-111111111111",
    name: "HLoi Ultra Key 30 Ngày",
    slug: "hloi-ultra-key-30d",
    short_description: "Giao tự động 1s, hỗ trợ cập nhật liên tục.",
    description: "## Tính năng\n- Mở khóa nhanh",
    price: 150000,
    original_price: 200000,
    thumbnail_url: "https://cdn.example.com/ultra-1.png",
    gallery_urls: [
      "https://cdn.example.com/ultra-1.png",
      "https://cdn.example.com/ultra-2.png",
    ],
    badge_text: "BÁN CHẠY",
    is_featured: true,
    is_visible: true,
    is_on_sale: true,
    is_demo: false,
    sort_order: 1,
    sold_count: 42,
    available_keys: 12,
    in_stock: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    avg_rating: 4.9,
    review_count: 8,
    product_mode: "paid_auto",
    bypass_url: null,
    free_instruction: "",
    free_direct_code: null,
    operational_status: "working",
    version_label: "v5.0",
    download_visibility: "buyers_only",
    public_download_url: null,
    warranty_label: "Bảo hành trọn hạn",
    pre_purchase_note: "Hỗ trợ Windows 10/11",
    variant_group: "hloi-ultra",
    variant_label: "30 Ngày",
    variant_sort_order: 1,
    hide_from_store_grid: false,
    service_fields: [],
    sla_hours: null,
    sla_label: "",
    volume_tiers: [{ min_qty: 3, unit_price: 135000 }],
    allow_preorder: false,
    flash_sale_price: null,
    flash_sale_ends_at: null,
    low_stock_threshold: 3,
  },
  {
    id: "22222222-2222-4222-8222-222222222202",
    category_id: "11111111-1111-4111-8111-111111111111",
    name: "Gói Cài Đặt Theo Yêu Cầu",
    slug: "goi-cai-dat-theo-yeu-cau",
    short_description: "Hỗ trợ xử lý qua UltraView có cam kết SLA 2 giờ.",
    description: "",
    price: 90000,
    original_price: null,
    thumbnail_url: "https://cdn.example.com/service-1.png",
    gallery_urls: ["https://cdn.example.com/service-1.png"],
    badge_text: "SLA 2H",
    is_featured: true,
    is_visible: true,
    is_on_sale: true,
    is_demo: false,
    sort_order: 2,
    sold_count: 15,
    available_keys: 0,
    in_stock: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    avg_rating: 5,
    review_count: 3,
    product_mode: "service",
    bypass_url: null,
    free_instruction: "",
    free_direct_code: null,
    operational_status: "working",
    version_label: "",
    download_visibility: "buyers_only",
    public_download_url: null,
    warranty_label: "Hoàn tiền 100% nếu quá SLA",
    pre_purchase_note: "",
    variant_group: null,
    variant_label: "",
    variant_sort_order: 0,
    hide_from_store_grid: false,
    service_fields: [
      { id: "uid", label: "UID tài khoản", placeholder: "Nhập UID", required: true },
    ],
    sla_hours: 2,
    sla_label: "Hoàn thành trong 2 giờ",
    volume_tiers: [],
    allow_preorder: false,
    flash_sale_price: null,
    flash_sale_ends_at: null,
    low_stock_threshold: 3,
  },
];

describe("HLoi Mods v9.0 — Streamlined Commercial Storefront, Showcase & 360 Admin", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("A1: streamlines StoreHeader, StoreFooter, MemberSidebar, DepositClient, and StoreFilterBar without Key Free, Status, Withdrawals, or Music", () => {
    expect(DEFAULT_SITE_SETTINGS.homepage_sections.show_free_products).toBe(false);
    expect(DEFAULT_SITE_SETTINGS.character_slots.leon.href).toBe(
      "/store?mode=service"
    );

    const headerHtml = renderToStaticMarkup(
      React.createElement(StoreHeader, {
        storeName: "HLoi Mods",
        isAuthenticated: true,
        userEmail: "demo",
        balance: 250000,
      })
    );
    expect(headerHtml).toContain('href="/"');
    expect(headerHtml).toContain('href="/store"');
    expect(headerHtml).toContain('href="/deposit"');
    expect(headerHtml).not.toContain('href="/library"');
    expect(headerHtml).toContain('href="/orders"');
    expect(headerHtml).toContain('href="/support"');
    expect(headerHtml).toContain('href="/account"');
    expect(headerHtml).not.toContain("Key Free");
    expect(headerHtml).not.toContain('href="/status"');

    const footerHtml = renderToStaticMarkup(
      React.createElement(StoreFooter, {
        storeName: "HLoi Mods",
        storeTagline: "Cửa hàng số",
        supportEmail: "support@hloimods.example",
        discordUrl: "",
        telegramUrl: "",
        isAuthenticated: true,
      })
    );
    expect(footerHtml).toContain('href="/orders"');
    expect(footerHtml).not.toContain('href="/library"');
    expect(footerHtml).not.toContain('href="/status"');
    expect(footerHtml).not.toContain("Mở trình phát nhạc");

    const sidebarHtml = renderToStaticMarkup(
      React.createElement(MemberSidebar, {
        username: "kiettest",
        fullName: "Kiệt Test",
        role: "member",
        balance: 100000,
        isStaff: false,
      })
    );
    expect(sidebarHtml).toContain("Ví &amp; Nạp tiền");
    expect(sidebarHtml).toContain("Đơn hàng &amp; Key đã mua");
    expect(sidebarHtml).toContain("Chat hỗ trợ");
    expect(sidebarHtml).not.toContain("Rút tiền");

    const depositHtml = renderToStaticMarkup(
      React.createElement(DepositClient, {
        initialBalance: 100000,
        minAmount: 10000,
        maxAmount: 10000000,
        zalopayConfigured: true,
        bankWebhookConfigured: false,
        bankInfo: { ...DEFAULT_BANK_INFO_SETTINGS, enabled: true },
        initialDeposits: [],
      })
    );
    expect(depositHtml).toContain("Rút tiền về Ngân hàng");

    const filterHtml = renderToStaticMarkup(
      React.createElement(StoreFilterBar, {
        categories: SAMPLE_CATEGORIES,
        initialQuery: "",
        initialCategory: "",
        initialSort: "featured",
        initialInStock: false,
        initialMode: "all",
      })
    );
    expect(filterHtml).toContain("Tất cả sản phẩm");
    expect(filterHtml).toContain("Sản phẩm &amp; License Key");
    expect(filterHtml).toContain("Dịch vụ theo yêu cầu");
    expect(filterHtml).toContain("Miễn phí (0 ₫)");
    expect(filterHtml).not.toContain("Key Free");

    const safeGallery = parseProductGalleryUrls(
      [
        "https://cdn.example.com/ultra-1.png",
        "javascript:alert(1)",
        "http://insecure.example.com/a.png",
        "https://cdn.example.com/ultra-2.png",
      ],
      "https://cdn.example.com/ultra-1.png"
    );
    expect(safeGallery).toEqual([
      "https://cdn.example.com/ultra-1.png",
      "https://cdn.example.com/ultra-2.png",
    ]);
  });

  it("A2: renders enhanced ProductGallery lightbox controls, multi-image Quick View card trigger, and HomeProductShowcaseTabs cleanly", () => {
    const galleryHtml = renderToStaticMarkup(
      React.createElement(ProductGallery, {
        productName: SAMPLE_PRODUCTS[0]!.name,
        gallery: SAMPLE_PRODUCTS[0]!.gallery_urls as string[],
      })
    );
    expect(galleryHtml).toContain("Phóng to ảnh 1 của HLoi Ultra Key 30 Ngày");
    expect(galleryHtml).toContain("Mở chế độ xem ảnh lớn");
    expect(galleryHtml).toContain("Ảnh 1 / 2");
    expect(galleryHtml).toContain("Ảnh trước");
    expect(galleryHtml).toContain("Ảnh tiếp theo");

    const cardHtml = renderToStaticMarkup(
      React.createElement(ProductCard, {
        product: SAMPLE_PRODUCTS[0]!,
        categoryName: "Mod Menu Cao Cấp",
      })
    );
    expect(cardHtml).toContain("2 ảnh");
    expect(cardHtml).toContain('aria-label="Xem nhanh HLoi Ultra Key 30 Ngày"');

    const tabsHtml = renderToStaticMarkup(
      React.createElement(HomeProductShowcaseTabs, {
        products: SAMPLE_PRODUCTS,
        categories: SAMPLE_CATEGORIES,
        totalProductsCount: 2,
        eyebrow: "NỔI BẬT",
        title: "Sản phẩm nổi bật",
      })
    );
    expect(tabsHtml).toContain("Tất cả nổi bật");
    expect(tabsHtml).toContain("Giao ngay 1s");
    expect(tabsHtml).toContain("Dịch vụ theo yêu cầu");
    expect(tabsHtml).toContain("Mod Menu Cao Cấp");
    expect(tabsHtml).toContain("HLoi Ultra Key 30 Ngày");
  });

  it("A3 actions: enforces permissions & UUID checks on getAdminOrderDetailAction and getAdminCustomerOverviewAction and returns aggregated data", async () => {
    guardsMock.requirePermission.mockRejectedValueOnce(
      new guardsMock.AuthorizationError("Bạn không có quyền xem đơn hàng.", 403)
    );
    const forbiddenOrder = await getAdminOrderDetailAction(
      "33333333-3333-4333-8333-333333333301"
    );
    expect(forbiddenOrder).toEqual({
      ok: false,
      message: "Bạn không có quyền xem đơn hàng.",
    });

    guardsMock.requirePermission.mockResolvedValue({
      userId: "99999999-9999-4999-8999-999999999999",
      profile: { role: "admin" },
    });
    const invalidOrderUuid = await getAdminOrderDetailAction("not-a-uuid");
    expect(invalidOrderUuid).toEqual({
      ok: false,
      message: "Mã đơn hàng không hợp lệ.",
    });

    const mockOrderRow = {
      id: "33333333-3333-4333-8333-333333333301",
      order_code: "HLOI-20261201-AAA111",
      user_id: "44444444-4444-4444-8444-444444444401",
      product_id: SAMPLE_PRODUCTS[0]!.id,
      quantity: 1,
      unit_price: 150000,
      subtotal_amount: 150000,
      discount_amount: 0,
      coupon_id: null,
      coupon_code: null,
      total_amount: 150000,
      status: "completed" as const,
      fulfillment_mode: "auto" as const,
      customer_note: "Khách kiểm tra nhanh",
      admin_delivery_note: null,
      approved_at: null,
      approved_by: null,
      batch_code: null,
      service_inputs: {},
      sla_deadline_at: null,
      started_at: null,
      started_by: null,
      is_preorder: false,
      idempotency_key: "idem-1",
      product_snapshot: { name: "HLoi Ultra Key 30 Ngày" },
      refund_reason: null,
      refunded_at: null,
      refunded_by: null,
      created_at: "2026-12-01T10:00:00Z",
      updated_at: "2026-12-01T10:00:00Z",
    };

    const mockBuyer: Profile = {
      id: "44444444-4444-4444-8444-444444444401",
      username: "khachhang1",
      email: "khach1@example.com",
      full_name: "Nguyễn Văn A",
      avatar_url: null,
      role: "member",
      staff_permissions: {},
      balance: 200000,
      is_banned: false,
      banned_reason: null,
      created_at: "2026-11-28T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    };

    const makeBuilder = (table: string) => {
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        limit: async () => {
          if (table === "orders") {
            return { data: [mockOrderRow], count: 1, error: null };
          }
          if (table === "deposits") {
            return {
              data: [
                {
                  id: "dep-1",
                  user_id: mockBuyer.id,
                  provider: "manual_bank",
                  amount: 350000,
                  requested_amount: 350000,
                  status: "paid",
                  app_trans_id: "HLOI_DEP_1",
                  zp_trans_id: null,
                  order_url: null,
                  qr_code: null,
                  raw_callback: null,
                  error_note: null,
                  transfer_note: "NAP TEST",
                  user_note: null,
                  reviewed_by: null,
                  reviewed_at: null,
                  expires_at: "2026-12-02T00:00:00Z",
                  paid_at: "2026-12-01T08:00:00Z",
                  last_queried_at: null,
                  created_at: "2026-12-01T08:00:00Z",
                  updated_at: "2026-12-01T08:00:00Z",
                },
              ],
              error: null,
            };
          }
          if (table === "wallet_transactions") {
            return {
              data: [
                {
                  id: "tx-1",
                  seq: 1,
                  user_id: mockBuyer.id,
                  type: "purchase",
                  amount: -150000,
                  balance_before: 350000,
                  balance_after: 200000,
                  reference_id: mockOrderRow.id,
                  note: "Mua HLoi Ultra Key",
                  actor_id: mockBuyer.id,
                  created_at: "2026-12-01T10:00:00Z",
                },
              ],
              error: null,
            };
          }
          if (table === "support_tickets") {
            return {
              data: [
                {
                  id: "tk-1",
                  ticket_code: "TK-1001",
                  subject: "Hỗ trợ cài đặt",
                  status: "open",
                  priority: "normal",
                  created_at: "2026-12-01T11:00:00Z",
                },
              ],
              error: null,
            };
          }
          return { data: [], error: null };
        },
        maybeSingle: async () => {
          if (table === "orders") return { data: mockOrderRow, error: null };
          if (table === "profiles") return { data: mockBuyer, error: null };
          if (table === "products")
            return { data: { name: "HLoi Ultra Key 30 Ngày" }, error: null };
          return { data: null, error: null };
        },
      };
      return chain;
    };

    supabaseServerMock.tryCreateClient.mockResolvedValue({
      from: (table: string) => makeBuilder(table),
      rpc: vi.fn(async (fnName: string) => {
        if (fnName === "admin_get_users_summary_stats") {
          return {
            data: [
              {
                user_id: mockBuyer.id,
                total_orders_count: 1,
                completed_orders_count: 1,
                total_spent_vnd: 150000,
                total_deposited_vnd: 350000,
                open_tickets_count: 1,
              },
            ],
            error: null,
          };
        }
        return {
          data: [
            {
              key_id: "key-1",
              key_value: "HLOI-ULTRA-XXXX-YYYY",
              status: "sold",
              sold_at: "2026-12-01T10:00:00Z",
            },
          ],
          error: null,
        };
      }),
    });

    const orderDetail = await getAdminOrderDetailAction(mockOrderRow.id);
    expect(orderDetail.ok).toBe(true);
    expect(orderDetail.detail?.productName).toBe("HLoi Ultra Key 30 Ngày");
    expect(orderDetail.detail?.buyer?.username).toBe("khachhang1");
    expect(orderDetail.detail?.deliveredKeys).toHaveLength(1);
    expect(orderDetail.detail?.supportTickets[0]?.ticket_code).toBe("TK-1001");

    const invalidUserUuid = await getAdminCustomerOverviewAction("invalid");
    expect(invalidUserUuid).toEqual({
      ok: false,
      message: "Mã khách hàng không hợp lệ.",
    });

    const customerOverview = await getAdminCustomerOverviewAction(mockBuyer.id);
    expect(customerOverview.ok).toBe(true);
    expect(customerOverview.overview?.metrics).toEqual({
      totalOrdersCount: 1,
      completedOrdersCount: 1,
      totalSpentVnd: 150000,
      totalDepositedVnd: 350000,
      openTicketsCount: 1,
    });
    expect(customerOverview.overview?.recentOrders[0]?.order_code).toBe(
      "HLOI-20261201-AAA111"
    );
  });

  it("A3 UI: renders pure Vietnamese labels across Orders, Users, Products, Transactions, and Appearance Admin UIs", () => {
    const ordersHtml = renderToStaticMarkup(
      React.createElement(OrdersAdminClient, {
        orders: [
          {
            id: "33333333-3333-4333-8333-333333333301",
            order_code: "HLOI-20261201-AAA111",
            user_id: "44444444-4444-4444-8444-444444444401",
            product_id: SAMPLE_PRODUCTS[0]!.id,
            quantity: 1,
            unit_price: 150000,
            subtotal_amount: 150000,
            discount_amount: 0,
            coupon_id: null,
            coupon_code: null,
            total_amount: 150000,
            status: "pending_approval",
            fulfillment_mode: "manual",
            customer_note: "",
            admin_delivery_note: null,
            approved_at: null,
            approved_by: null,
            batch_code: null,
            service_inputs: {},
            sla_deadline_at: null,
            started_at: null,
            started_by: null,
            is_preorder: false,
            idempotency_key: "idem-2",
            product_snapshot: {},
            refund_reason: null,
            refunded_at: null,
            refunded_by: null,
            created_at: "2026-12-01T10:00:00Z",
            updated_at: "2026-12-01T10:00:00Z",
            buyerEmail: "@khach1",
            productName: "HLoi Ultra Key 30 Ngày",
          },
        ],
        searchQuery: "",
        statusFilter: "",
        currentPage: 1,
        totalPages: 1,
        totalItems: 1,
      })
    );
    expect(ordersHtml).toContain("Giao đơn");
    expect(ordersHtml).not.toContain("pending_approval (");
    expect(ordersHtml).not.toContain("in_progress (");

    const usersHtml = renderToStaticMarkup(
      React.createElement(UsersAdminClient, {
        users: [
          {
            id: "44444444-4444-4444-8444-444444444401",
            username: "khach1",
            email: "khach1@example.com",
            full_name: "Nguyễn Văn A",
            avatar_url: null,
            role: "member",
            staff_permissions: {},
            balance: 200000,
            is_banned: false,
            banned_reason: null,
            created_at: "2026-12-01T00:00:00Z",
            updated_at: "2026-12-01T00:00:00Z",
          },
        ],
        userStats: {
          "44444444-4444-4444-8444-444444444401": {
            totalDepositedVnd: 500000,
            totalSpentVnd: 300000,
            completedOrdersCount: 2,
            pendingOrdersCount: 1,
          },
        },
        currentUserId: "99999999-9999-4999-8999-999999999999",
        isAdmin: true,
        searchQuery: "",
        roleFilter: "",
        bannedFilter: "",
        currentPage: 1,
        totalPages: 1,
        totalItems: 1,
      })
    );
    expect(usersHtml).toContain("Khách hàng");
    expect(usersHtml).toContain("Chi tiết");
    expect(usersHtml).toContain("500.000");
    expect(usersHtml).toContain("300.000");
    expect(usersHtml).not.toContain(">member<");

    const txHtml = renderToStaticMarkup(
      React.createElement(TransactionsAdminClient, {
        activeTab: "deposits",
        searchQuery: "",
        statusFilter: "",
        txTypeFilter: "",
        currentPage: 1,
        totalPages: 1,
        totalItems: 0,
        permissions: { canOrders: true, canDeposits: true, canLedger: true, canAudit: true },
        deposits: [],
        ledger: [],
        auditLogs: [],
      })
    );
    expect(txHtml).toContain("Đơn hàng");
    expect(txHtml).toContain("Nạp ví");
    expect(txHtml).toContain("Rút ví");
    expect(txHtml).toContain("Sổ cái ví");
    expect(txHtml).toContain("Nhật ký");
    expect(txHtml).not.toContain("pending (");

    const productsAdminHtml = renderToStaticMarkup(
      React.createElement(ProductsAdminClient, {
        activeTab: "products",
        searchQuery: "",
        modeFilter: "",
        selectedProductId: "",
        currentPage: 1,
        totalPages: 1,
        totalItems: 2,
        permissions: { canProducts: true, canKeys: true, canReviews: true },
        categories: SAMPLE_CATEGORIES,
        allCategories: SAMPLE_CATEGORIES,
        products: SAMPLE_PRODUCTS,
        productOptions: [],
        keys: [],
        reviews: [],
      })
    );
    expect(productsAdminHtml).toContain("Hàng tự động");
    expect(productsAdminHtml).toContain("Hàng thủ công");
    expect(productsAdminHtml).toContain("+1 ô nhập");
    expect(productsAdminHtml).not.toContain("Dịch vụ theo yêu cầu");
    expect(productsAdminHtml).toContain("Nạp kho");
    expect(productsAdminHtml).not.toContain("Miễn phí · Vượt link");

    const appearanceHtml = renderToStaticMarkup(
      React.createElement(AppearanceAdminClient, {
        initialSettings: DEFAULT_SITE_SETTINGS,
        canTheme: true,
      })
    );
    expect(appearanceHtml).toContain("Tùy biến Giao diện &amp; Nội dung Cửa hàng");
    expect(appearanceHtml).not.toContain("5. Nhạc nền");
    expect(appearanceHtml).not.toContain("Kho Key Free");
  });
});

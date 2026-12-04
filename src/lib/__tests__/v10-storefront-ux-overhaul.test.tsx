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
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/store",
  useSearchParams: () => new URLSearchParams(),
}));

import { MemberTicketsClient } from "@/components/member/MemberTicketsClient";
import { OrderInvoiceClient } from "@/components/member/OrderInvoiceClient";
import { StoreFooter } from "@/components/shared/StoreFooter";
import { StoreHeader } from "@/components/shared/StoreHeader";
import { ProductGallery } from "@/components/store/ProductGallery";
import {
  ACTIVATION_REVIEW_CHIPS,
  ReviewSection,
} from "@/components/store/ReviewSection";
import type { Order, ProductPublic } from "@/lib/supabase/types";
import { resolveBuyerProductSpecs } from "@/lib/utils/product-media";
import { productUpsertSchema } from "@/lib/validation/admin";
import { ORDER_STATUS_LABELS } from "@/lib/validation/order";
import {
  DEFAULT_SITE_SETTINGS,
  parseSiteSettingsWithFallback,
} from "@/lib/validation/settings";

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
  "supabase/migrations/202612020014_v8_1_security_and_manual_hardening.sql",
  "supabase/migrations/202612020015_v10_0_product_specs_and_ux.sql",
  "supabase/migrations/202612030016_v11_0_user_ux_leaderboard_and_wallet.sql",
];

async function setupV10PGlite(): Promise<PGlite> {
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

const SAMPLE_PRODUCT_V10: ProductPublic = {
  id: "10101010-1010-4010-8010-101010100001",
  category_id: "10101010-1010-4010-8010-101010100099",
  name: "HLoi Mod Suite v10",
  slug: "hloi-mod-suite-v10",
  short_description: "Bộ công cụ Mod tối ưu kèm hướng dẫn kích hoạt chi tiết.",
  description: "## Chi tiết\n- Hỗ trợ Windows 10/11",
  price: 199000,
  original_price: 250000,
  thumbnail_url: "/media/demo-thumb.png",
  gallery_urls: ["/media/demo-1.png"],
  badge_text: "PRO",
  is_featured: true,
  is_visible: true,
  is_on_sale: true,
  is_demo: false,
  sort_order: 1,
  sold_count: 25,
  available_keys: 8,
  in_stock: true,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  avg_rating: 4.9,
  review_count: 5,
  product_mode: "paid_auto",
  bypass_url: null,
  free_instruction: "",
  free_direct_code: null,
  operational_status: "working",
  version_label: "v10.0.2",
  download_visibility: "buyers_only",
  public_download_url: null,
  warranty_label: "Bảo hành 30 ngày lỗi key",
  pre_purchase_note: "",
  variant_group: null,
  variant_label: "30 Ngày",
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
  product_specs: {
    preview_video_url: "https://cdn.example.com/preview-v10.mp4",
    key_type: "License Key đơn thiết bị",
    duration_label: "30 ngày kể từ lúc kích hoạt",
    device_limit: "1 PC / 1 HWID",
    compatibility: "Windows 10 / 11 (x64)",
    activation_method: "Tải Loader và nhập Key để tự kích hoạt",
    delivery_time: "Ngay lập tức sau duyệt đơn (08:00–23:00)",
    warranty_terms: "Đổi key mới nếu lỗi từ nhà phát hành trong 30 ngày",
  },
};

const SAMPLE_COMPLETED_ORDER: Order = {
  id: "99999999-9999-4999-8999-999999991001",
  order_code: "HLOI-20261202-V10001",
  user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  product_id: SAMPLE_PRODUCT_V10.id,
  quantity: 1,
  unit_price: 199000,
  subtotal_amount: 199000,
  discount_amount: 0,
  coupon_id: null,
  coupon_code: null,
  total_amount: 199000,
  status: "completed",
  fulfillment_mode: "auto",
  customer_note: "",
  admin_delivery_note: "Đã kiểm tra và cấp key sạch.",
  approved_at: "2026-12-02T01:00:00Z",
  approved_by: null,
  idempotency_key: "idem-v10-1",
  product_snapshot: {
    id: SAMPLE_PRODUCT_V10.id,
    name: SAMPLE_PRODUCT_V10.name,
    slug: SAMPLE_PRODUCT_V10.slug,
    variant_label: "30 Ngày",
    version_label: "v10.0.2",
    warranty_label: "Bảo hành 30 ngày lỗi key",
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
  created_at: "2026-12-02T00:00:00Z",
  updated_at: "2026-12-02T01:00:00Z",
};

describe("v10 Storefront UX Overhaul (Requirements 1-6 + Migration 0015)", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await setupV10PGlite();

    await asRole(db, "service_role", null, async () => {
      await db.query(
        `INSERT INTO public.products (
           id, name, slug, price, is_visible, is_on_sale, product_mode,
           download_url, cost_price, free_public_code, product_specs
         ) VALUES (
           $1::uuid, 'Test Product Specs', 'test-product-specs', 99000, true, true, 'paid_auto',
           'https://secret.example.com/private.zip', 50000, 'SECRET-FREE', $2::jsonb
         )`,
        [
          SAMPLE_PRODUCT_V10.id,
          JSON.stringify({
            preview_video_url: "https://cdn.example.com/demo.mp4",
            key_type: "License Key",
            duration_label: "30 ngày",
            device_limit: "1 PC",
            compatibility: "Windows 11",
            activation_method: "Nhập key vào Launcher",
            delivery_time: "5 phút sau khi chuyển khoản",
            warranty_terms: "1 đổi 1 lỗi NSX",
          }),
        ]
      );
    });
  });

  afterAll(async () => {
    await db.close();
  });

  it("Req 1 (DB & Specs): Migration 0015 exposes product_specs to anon on products_public while keeping sensitive columns restricted", async () => {
    await expect(
      asRole(db, "service_role", null, async () => {
        await db.query(
          `UPDATE public.products SET product_specs = '["not-an-object"]'::jsonb WHERE id = $1::uuid`,
          [SAMPLE_PRODUCT_V10.id]
        );
      })
    ).rejects.toThrow();

    const anonRow = await asRole(db, "anon", null, async () => {
      const res = await db.query<{ product_specs: Record<string, string> }>(
        `SELECT product_specs FROM public.products_public WHERE id = $1::uuid`,
        [SAMPLE_PRODUCT_V10.id]
      );
      return res.rows[0];
    });
    expect(anonRow?.product_specs?.compatibility).toBe("Windows 11");
    expect(anonRow?.product_specs?.preview_video_url).toBe(
      "https://cdn.example.com/demo.mp4"
    );

    await expect(
      asRole(db, "anon", null, async () => {
        await db.query(`SELECT cost_price FROM public.products`);
      })
    ).rejects.toThrow();

    const resolved = resolveBuyerProductSpecs(SAMPLE_PRODUCT_V10);
    expect(resolved.previewVideoUrl).toBe("https://cdn.example.com/preview-v10.mp4");
    expect(resolved.keyType).toBe("License Key đơn thiết bị");
    expect(resolved.durationLabel).toBe("30 ngày kể từ lúc kích hoạt");
    expect(resolved.deviceLimit).toBe("1 PC / 1 HWID");
    expect(resolved.compatibility).toBe("Windows 10 / 11 (x64)");
    expect(resolved.activationMethod).toContain("nhập Key");
    expect(resolved.deliveryTime).toContain("duyệt đơn");
    expect(resolved.warrantyTerms).toContain("30 ngày");

    const galleryHtml = renderToStaticMarkup(
      React.createElement(ProductGallery, {
        productName: SAMPLE_PRODUCT_V10.name,
        gallery: ["/media/demo-1.png"],
        previewVideoUrl: resolved.previewVideoUrl,
      })
    );
    expect(galleryHtml).toContain("<video");
    expect(galleryHtml).toContain("https://cdn.example.com/preview-v10.mp4");

    const parsedForm = productUpsertSchema.parse({
      name: "Test Spec Item",
      slug: "test-spec-item",
      short_description: "Mô tả ngắn test",
      description: "Chi tiết test",
      price: 120000,
      thumbnail_url: "/media/demo.png",
      gallery_urls: [],
      is_featured: false,
      is_visible: true,
      is_on_sale: true,
      sort_order: 1,
      product_specs: {
        preview_video_url: "https://cdn.example.com/clip.webm",
        key_type: "Key riêng",
        duration_label: "Vĩnh viễn",
        device_limit: "2 thiết bị",
        compatibility: "macOS / Windows",
        activation_method: "Kích hoạt online",
        delivery_time: "Trong 15 phút",
        warranty_terms: "Hỗ trợ trọn đời",
      },
    });
    expect(parsedForm.product_specs.preview_video_url).toBe(
      "https://cdn.example.com/clip.webm"
    );
  });

  it("Req 2 (Orders & Tracking): Order statuses, OrderInvoiceClient tracking/downloads/report+warranty actions, and Ticket intent prefill", () => {
    expect(ORDER_STATUS_LABELS.pending_approval).toContain("Đang xử lý");
    expect(ORDER_STATUS_LABELS.in_progress).toBe("Đang xử lý");
    expect(ORDER_STATUS_LABELS.completed).toBe("Đã giao key");

    const invoiceHtml = renderToStaticMarkup(
      React.createElement(OrderInvoiceClient, {
        order: SAMPLE_COMPLETED_ORDER,
        buyerEmail: "@buyer10",
        keys: [
          {
            key_id: "k10",
            key_value: "HLOI-V10-KEY-9999",
            status: "sold",
            sold_at: "2026-12-02T01:00:00Z",
            revoked_at: null,
          },
        ],
        keysError: null,
        productSlug: SAMPLE_PRODUCT_V10.slug,
      })
    );
    expect(invoiceHtml).toContain('data-testid="order-tracking-stepper"');
    expect(invoiceHtml).toContain("1. Đã thanh toán ví");
    expect(invoiceHtml).toContain("2. Đang xử lý");
    expect(invoiceHtml).toContain("3. Đã giao key");
    expect(invoiceHtml).toContain("Tải hóa đơn");
    expect(invoiceHtml).toContain("Tải file .TXT");
    expect(invoiceHtml).toContain("intent=report_issue");
    expect(invoiceHtml).toContain("Báo lỗi");
    expect(invoiceHtml).toContain("intent=support");
    expect(invoiceHtml).toContain("Chat hỗ trợ");
    expect(invoiceHtml).toContain("HLOI-V10-KEY-9999");

    const reportTicketHtml = renderToStaticMarkup(
      React.createElement(MemberTicketsClient, {
        tickets: [],
        orders: [
          {
            id: SAMPLE_COMPLETED_ORDER.id,
            order_code: SAMPLE_COMPLETED_ORDER.order_code,
            total_amount: SAMPLE_COMPLETED_ORDER.total_amount,
            created_at: SAMPLE_COMPLETED_ORDER.created_at,
            productName: SAMPLE_PRODUCT_V10.name,
          },
        ],
        initialOrderId: SAMPLE_COMPLETED_ORDER.id,
        initialOrderCode: SAMPLE_COMPLETED_ORDER.order_code,
        initialIntent: "report_issue",
      })
    );
    expect(reportTicketHtml).toContain(
      `Báo lỗi / Bảo hành đơn ${SAMPLE_COMPLETED_ORDER.order_code}`
    );

    const supportTicketHtml = renderToStaticMarkup(
      React.createElement(MemberTicketsClient, {
        tickets: [],
        orders: [
          {
            id: SAMPLE_COMPLETED_ORDER.id,
            order_code: SAMPLE_COMPLETED_ORDER.order_code,
            total_amount: SAMPLE_COMPLETED_ORDER.total_amount,
            created_at: SAMPLE_COMPLETED_ORDER.created_at,
            productName: SAMPLE_PRODUCT_V10.name,
          },
        ],
        initialOrderId: SAMPLE_COMPLETED_ORDER.id,
        initialOrderCode: SAMPLE_COMPLETED_ORDER.order_code,
        initialIntent: "support",
      })
    );
    expect(supportTicketHtml).toContain(
      `Hỗ trợ đơn ${SAMPLE_COMPLETED_ORDER.order_code}`
    );
  });

  it("Req 3 (Verified Post-Purchase Reviews): Verified 'Đã mua' badge, activation note chips, ownReview visibility, and OrderInvoice review form", () => {
    expect(ACTIVATION_REVIEW_CHIPS.length).toBeGreaterThanOrEqual(3);

    const reviewFormHtml = renderToStaticMarkup(
      React.createElement(ReviewSection, {
        productId: SAMPLE_PRODUCT_V10.id,
        productSlug: SAMPLE_PRODUCT_V10.slug,
        reviews: [
          {
            id: "rev-1",
            rating: 5,
            comment: "Key chuẩn, kích hoạt chạy mượt trên Win 11.",
            created_at: "2026-12-02T01:00:00Z",
            reviewerLabel: "@khach1",
          },
        ],
        eligibleOrderId: SAMPLE_COMPLETED_ORDER.id,
        hasAlreadyReviewed: false,
        isAuthenticated: true,
      })
    );
    expect(reviewFormHtml).toContain("Đã mua");
    expect(reviewFormHtml).toContain("Ghi chú trải nghiệm kích hoạt");
    expect(reviewFormHtml).toContain("Kích hoạt thành công ngay");

    const alreadyReviewedHtml = renderToStaticMarkup(
      React.createElement(ReviewSection, {
        productId: SAMPLE_PRODUCT_V10.id,
        productSlug: SAMPLE_PRODUCT_V10.slug,
        reviews: [],
        eligibleOrderId: SAMPLE_COMPLETED_ORDER.id,
        hasAlreadyReviewed: true,
        ownReview: {
          id: "rev-own",
          rating: 5,
          comment: "Kích hoạt ngay sau 30 giây.",
          is_visible: false,
          created_at: "2026-12-02T02:00:00Z",
        },
        isAuthenticated: true,
      })
    );
    expect(alreadyReviewedHtml).toContain("Đánh giá của bạn");
    expect(alreadyReviewedHtml).toContain("Đang chờ Admin duyệt hiển thị");
    expect(alreadyReviewedHtml).toContain("Kích hoạt ngay sau 30 giây.");
    expect(alreadyReviewedHtml).toContain("Đã mua");

    const orderWithReviewFormHtml = renderToStaticMarkup(
      React.createElement(OrderInvoiceClient, {
        order: SAMPLE_COMPLETED_ORDER,
        buyerEmail: "@buyer10",
        keys: [],
        keysError: null,
        productSlug: SAMPLE_PRODUCT_V10.slug,
      })
    );
    expect(orderWithReviewFormHtml).toContain(
      'data-testid="order-post-purchase-review"'
    );
    expect(orderWithReviewFormHtml).toContain("Gửi đánh giá đã mua");
  });

  it("Req 4 (Homepage Consolidation): Removes repetitive trust_bar, bottom_cta, HeroShowcase, and duplicate newest grid", () => {
    const homeSource = fs.readFileSync(
      path.join(ROOT, "src/app/(store)/page.tsx"),
      "utf8"
    );
    expect(homeSource).toContain("HomeProductShowcaseTabs");
    expect(homeSource).toContain("CommercialFaqSection");
    expect(homeSource).toContain("VerifiedBuyerBadge");
    expect(homeSource).toContain('id="how-it-works-heading"');
    expect(homeSource).not.toContain("show_trust_bar");
    expect(homeSource).toContain("HeroShowcase");
    expect(homeSource).not.toContain("bottom-cta-heading");
    expect(homeSource).not.toContain("newest-products-heading");
    expect(homeSource).not.toContain("settings.hero.highlights");
  });

  it("Req 5 (Header Navigation): Primary top nav includes all 6 unified links and AccountDropdownMenu hides legacy /library", () => {
    const guestHtml = renderToStaticMarkup(
      React.createElement(StoreHeader, { storeName: "HLoi Mods" })
    );
    expect(guestHtml).toContain('href="/"');
    expect(guestHtml).toContain('href="/store"');
    expect(guestHtml).toContain('href="/orders"');
    expect(guestHtml).toContain('href="/deposit"');
    expect(guestHtml).toContain('href="/support"');
    expect(guestHtml).toContain('href="/account"');
    expect(guestHtml).toContain('href="/cart"');
    expect(guestHtml).not.toContain('href="/library"');

    const memberHtml = renderToStaticMarkup(
      React.createElement(StoreHeader, {
        storeName: "HLoi Mods",
        isAuthenticated: true,
        userEmail: "@member10",
        balance: 500000,
        isStaff: false,
      })
    );
    const navMatch = memberHtml.match(
      /<nav aria-label="Điều hướng chính"[\s\S]*?<\/nav>/
    );
    expect(navMatch?.[0]).toBeTruthy();
    expect(navMatch?.[0]).toContain('href="/"');
    expect(navMatch?.[0]).toContain('href="/store"');
    expect(navMatch?.[0]).toContain('href="/orders"');
    expect(navMatch?.[0]).toContain('href="/deposit"');
    expect(navMatch?.[0]).toContain('href="/support"');
    expect(navMatch?.[0]).toContain('href="/account"');
    expect(navMatch?.[0]).not.toContain('href="/library"');

    expect(memberHtml).toContain('data-testid="account-menu-trigger"');
    expect(memberHtml).toContain('data-testid="account-dropdown-menu"');
    expect(memberHtml).toContain('href="/deposit"');
    expect(memberHtml).not.toContain('href="/library"');
    expect(memberHtml).toContain('href="/orders"');
  });

  it("Req 6 (Footer Technical Links Hidden): Strips llms.txt/llms-full.txt/sitemap/robots while preserving GET route handlers", () => {
    const parsedSettings = parseSiteSettingsWithFallback({
      ...DEFAULT_SITE_SETTINGS,
      footer: {
        ...DEFAULT_SITE_SETTINGS.footer,
        custom_links: [
          { label: "AI Summary", href: "/llms.txt" },
          { label: "AI Full Docs", href: "/llms-full.txt?raw=1" },
          { label: "Sitemap", href: "/sitemap.xml" },
          { label: "Guide", href: "/support" },
        ],
      },
    });
    expect(parsedSettings.footer.custom_links).toEqual([
      { label: "Guide", href: "/support" },
    ]);

    const guestFooterHtml = renderToStaticMarkup(
      React.createElement(StoreFooter, {
        storeName: "HLoi Mods",
        storeTagline: "Cửa hàng License Key",
        supportEmail: "support@hloimods.example",
        discordUrl: "",
        telegramUrl: "",
        isAuthenticated: false,
        footerSettings: {
          custom_links: [
            { label: "LLMs", href: "/llms.txt" },
            { label: "LLMs Full", href: "/llms-full.txt" },
            { label: "Robots", href: "/robots.txt" },
            { label: "API Health", href: "/api/health" },
            { label: "FAQ", href: "/support#faq" },
          ],
        },
      })
    );
    expect(guestFooterHtml).not.toContain("llms.txt");
    expect(guestFooterHtml).not.toContain("llms-full.txt");
    expect(guestFooterHtml).not.toContain("robots.txt");
    expect(guestFooterHtml).not.toContain("/api/health");
    expect(guestFooterHtml).toContain('href="/support#faq"');
    expect(guestFooterHtml).not.toContain('href="/deposit"');
    expect(guestFooterHtml).not.toContain('href="/orders"');

    const llmsRouteSrc = fs.readFileSync(
      path.join(ROOT, "src/app/llms.txt/route.ts"),
      "utf8"
    );
    const llmsFullRouteSrc = fs.readFileSync(
      path.join(ROOT, "src/app/llms-full.txt/route.ts"),
      "utf8"
    );
    expect(llmsRouteSrc).toContain("export async function GET");
    expect(llmsFullRouteSrc).toContain("export async function GET");
  });
});

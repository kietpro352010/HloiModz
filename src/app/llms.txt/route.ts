import { getStoreStatusSnapshot } from "@/lib/catalog/store-catalog";
import { isZaloPayConfigured } from "@/lib/payments/zalopay";
import {
  buildAbsoluteUrlForBase,
  resolveRequestBaseUrl,
} from "@/lib/seo/site-url";
import { getSiteSettings } from "@/lib/settings/site-settings";
import type { ProductPublic } from "@/lib/supabase/types";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";
import {
  getRemainingStockLimit,
  isFixedAutoProduct,
} from "@/lib/utils/product-media";

function describeProductAvailability(product: ProductPublic): string {
  const op = product.operational_status ?? "working";
  if (op === "maintenance") {
    return "Đang bảo trì";
  }
  const mode = product.product_mode ?? "paid_auto";
  if (mode === "free_link" || mode === "free_direct") {
    return product.is_on_sale ? "Miễn phí công khai" : "Tạm ngưng";
  }
  if (!product.is_on_sale) {
    return "Ngừng bán";
  }
  const finiteStock = getRemainingStockLimit(product);
  if (mode === "service") {
    if (finiteStock !== null && finiteStock < 1) return "Tạm hết suất";
    return `Dịch vụ${product.sla_hours ? ` (SLA ${product.sla_hours}h)` : ""}`;
  }
  if (mode === "paid_manual") {
    if (finiteStock !== null && finiteStock < 1) return "Tạm hết suất";
    return "Duyệt thủ công";
  }
  if (isFixedAutoProduct(product)) {
    if (finiteStock !== null) {
      return finiteStock > 0
        ? `Giao tự động 24/7 · Còn ${finiteStock} suất`
        : "Tạm hết suất";
    }
    return "Giao tự động 24/7 (Còn hàng)";
  }
  if (product.available_keys > 0) {
    return `Giao tự động 24/7 · Còn ${product.available_keys} key`;
  }
  if (product.in_stock) {
    return "Giao tự động 24/7 (Còn hàng)";
  }
  return product.allow_preorder ? "Nhận đặt trước" : "Tạm hết hàng";
}

function formatPriceText(
  product: ProductPublic,
  referenceNowMs: number
): string {
  const mode = product.product_mode ?? "paid_auto";
  if (mode === "free_link" || mode === "free_direct") {
    return "0 VND (Miễn phí)";
  }
  const effective = resolveEffectiveUnitPriceClient(product, 1, referenceNowMs);
  return `${effective.unitPrice.toLocaleString("vi-VN")} VND`;
}

function excludeDemoWhenCommercialExists<
  T extends { is_demo?: boolean | null },
>(rows: T[]): T[] {
  return rows.some((row) => !row.is_demo)
    ? rows.filter((row) => !row.is_demo)
    : rows;
}

export async function GET(request?: Request): Promise<Response> {
  const [settings, statusSnapshot] = await Promise.all([
    getSiteSettings(),
    getStoreStatusSnapshot(),
  ]);

  const referenceNowMs = Date.now();
  const baseUrl = resolveRequestBaseUrl(request);
  const abs = (pathname: string) => buildAbsoluteUrlForBase(baseUrl, pathname);
  const allVisibleProducts = excludeDemoWhenCommercialExists(
    statusSnapshot.products.filter((p) => !p.hide_from_store_grid)
  );
  const highlightedProducts = allVisibleProducts.slice(0, 24);
  const workingCount = allVisibleProducts.filter(
    (p) => (p.operational_status ?? "working") === "working"
  ).length;
  const updatingCount = allVisibleProducts.filter(
    (p) => p.operational_status === "updating"
  ).length;
  const maintenanceCount = allVisibleProducts.filter(
    (p) => p.operational_status === "maintenance"
  ).length;

  const zaloPaySuffix = isZaloPayConfigured() ? " và cổng ZaloPay" : "";

  const lines: string[] = [
    `# ${settings.store_name}`,
    "",
    `> ${settings.store_tagline}`,
    "",
    "## Store Overview",
    `- Canonical URL: ${baseUrl}/`,
    `- Currency: VND (Vietnamese Dong)`,
    `- Payment Methods: Ví thành viên — Nạp qua mã VietQR gắn mã đối soát HLM+9 số (tự động cộng ví & tự chốt đơn khi bật Webhook, hoặc Admin duyệt nhanh ${settings.support.working_hours_start}–${settings.support.working_hours_end} GMT+7)${zaloPaySuffix}`,
    `- Fulfillment Model: Đa mô hình — Giao License Key & tài nguyên tự động tức thì 24/7 (<1 giây qua kho FIFO hoặc gói cố định) + Dịch vụ kỹ thuật / Duyệt thủ công cam kết SLA hoàn ví 100%`,
    `- Working Hours: ${settings.support.working_hours_start}–${settings.support.working_hours_end} (Asia/Ho_Chi_Minh, GMT+7)`,
    ...(settings.support.email
      ? [`- Support Email: ${settings.support.email}`]
      : []),
    "",
    "## Key Public Pages",
    `- [Trang chủ](${abs("/")}): Giới thiệu, sản phẩm nổi bật & FAQ`,
    `- [Cửa hàng sản phẩm số](${abs("/store")}): Danh mục License Key giao tự động 24/7, phần mềm & gói dịch vụ SLA`,
    `- [Trung tâm hỗ trợ](${abs("/support")}): Kênh liên hệ chính thức & tra cứu đơn hàng`,
    `- [Chính sách hoàn tiền](${abs("/refund-policy")}): Quy định bảo hành & hoàn ví 100% khi lỗi kỹ thuật hoặc quá hạn SLA`,
    `- [Điều khoản sử dụng](${abs("/terms")}): Quy định tài khoản & giao dịch`,
    `- [Chính sách bảo mật](${abs("/privacy")}): Bảo vệ dữ liệu cá nhân (Nghị định 13/2023/NĐ-CP)`,
    `- [Danh mục đầy đủ cho AI](${abs("/llms-full.txt")}): Bảng giá chi tiết, gói mua sỉ, trạng thái vận hành & FAQ đầy đủ`,
    "",
  ];

  if (statusSnapshot.categories.length > 0) {
    lines.push("## Product Categories");
    for (const cat of statusSnapshot.categories) {
      lines.push(
        `- [${cat.name}](${abs(`/store?category=${encodeURIComponent(cat.slug)}`)})`
      );
    }
    lines.push("");
  }

  if (statusSnapshot.configured && allVisibleProducts.length > 0) {
    lines.push("## Live Service Status Summary");
    lines.push(
      `- Tổng sản phẩm công khai: ${allVisibleProducts.length} | Hoạt động: ${workingCount} | Đang cập nhật: ${updatingCount} | Bảo trì: ${maintenanceCount}`
    );
    lines.push("");
  }

  if (highlightedProducts.length > 0) {
    lines.push("## Public Catalog Highlights");
    for (const product of highlightedProducts) {
      const priceText = formatPriceText(product, referenceNowMs);
      const statusText = describeProductAvailability(product);
      const summary = product.short_description.trim();
      lines.push(
        `- [${product.name}](${abs(`/store/${encodeURIComponent(product.slug)}`)}) — ${priceText} (${statusText})${summary ? `: ${summary}` : ""}`
      );
    }
    lines.push("");
  }

  if (settings.faq_items.length > 0) {
    lines.push("## Frequently Asked Questions");
    for (const item of settings.faq_items.slice(0, 6)) {
      lines.push(`### ${item.question}`);
      lines.push(item.answer);
      lines.push("");
    }
  }

  lines.push("## Optional");
  lines.push(
    `- [Full AI Product & Pricing Index](${abs("/llms-full.txt")}): Toàn bộ sản phẩm công khai, bậc giá mua sỉ, Flash Sale & hướng dẫn kỹ thuật`
  );
  lines.push(
    `- [XML Sitemap](${abs("/sitemap.xml")}): Danh mục URL chuẩn lập chỉ mục tự động`
  );
  lines.push("");

  return new Response(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control":
        "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
      Vary: "Host, X-Forwarded-Host",
    },
  });
}

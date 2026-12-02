import {
  getHomeCatalogSnapshot,
  getStoreStatusSnapshot,
} from "@/lib/catalog/store-catalog";
import {
  buildAbsoluteUrlForBase,
  resolveRequestBaseUrl,
} from "@/lib/seo/site-url";
import { getSiteSettings } from "@/lib/settings/site-settings";
import type { ProductPublic } from "@/lib/supabase/types";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";

function describeProductAvailability(product: ProductPublic): string {
  const op = product.operational_status ?? "working";
  if (op === "maintenance") {
    return "Đang bảo trì";
  }
  const mode = product.product_mode ?? "paid_auto";
  if (mode === "free_link" || mode === "free_direct") {
    return product.is_on_sale ? "Miễn phí công khai" : "Tạm ngưng";
  }
  if (mode === "service") {
    return product.is_on_sale
      ? `Dịch vụ${product.sla_hours ? ` (SLA ${product.sla_hours}h)` : ""}`
      : "Tạm ngưng";
  }
  if (mode === "paid_manual") {
    return product.is_on_sale ? "Duyệt thủ công" : "Tạm ngưng";
  }
  if (!product.is_on_sale) {
    return "Ngừng bán";
  }
  if (product.available_keys > 0) {
    return `Còn ${product.available_keys} key`;
  }
  return product.allow_preorder ? "Nhận đặt trước" : "Tạm hết hàng";
}

function formatPriceText(product: ProductPublic, referenceNowMs: number): string {
  const mode = product.product_mode ?? "paid_auto";
  if (mode === "free_link" || mode === "free_direct") {
    return "0 VND (Miễn phí)";
  }
  const effective = resolveEffectiveUnitPriceClient(product, 1, referenceNowMs);
  return `${effective.unitPrice.toLocaleString("vi-VN")} VND`;
}

export async function GET(request?: Request): Promise<Response> {
  const [settings, homeCatalog, statusSnapshot] = await Promise.all([
    getSiteSettings(),
    getHomeCatalogSnapshot(),
    getStoreStatusSnapshot(),
  ]);

  const baseUrl = resolveRequestBaseUrl(request);
  const abs = (pathname: string) => buildAbsoluteUrlForBase(baseUrl, pathname);
  const visibleProducts = statusSnapshot.products
    .filter(
      (p) =>
        !p.hide_from_store_grid &&
        p.product_mode !== "free_link" &&
        p.product_mode !== "free_direct"
    )
    .slice(0, 24);

  const lines: string[] = [
    `# ${settings.store_name}`,
    "",
    `> ${settings.store_tagline}`,
    "",
    "## Store Overview",
    `- Canonical URL: ${baseUrl}/`,
    `- Currency: VND (Vietnamese Dong)`,
    `- Payment Methods: Ví thành viên — Nạp trong Ví qua mã QR ngân hàng VietQR gắn sẵn số tiền & mã đơn đối soát (Admin duyệt 08:00–23:00 GMT+7)`,
    `- Fulfillment Model: Duyệt đơn & bàn giao thủ công bởi quản trị viên vào Hóa đơn và Kho đã mua`,
    `- Working Hours: ${settings.support.working_hours_start}–${settings.support.working_hours_end} (Asia/Ho_Chi_Minh, GMT+7)`,
    ...(settings.support.email ? [`- Support Email: ${settings.support.email}`] : []),
    "",
    "## Key Public Pages",
    `- [Trang chủ](${abs("/")}): Giới thiệu, sản phẩm nổi bật & FAQ`,
    `- [Cửa hàng sản phẩm số](${abs("/store")}): Danh mục License Key, phần mềm & gói dịch vụ SLA`,
    `- [Trung tâm hỗ trợ](${abs("/support")}): Kênh liên hệ chính thức & tra cứu đơn hàng`,
    `- [Chính sách hoàn tiền](${abs("/refund-policy")}): Quy định bảo hành & hoàn ví 100% khi lỗi kỹ thuật hoặc quá hạn SLA`,
    `- [Điều khoản sử dụng](${abs("/terms")}): Quy định tài khoản & giao dịch`,
    `- [Chính sách bảo mật](${abs("/privacy")}): Bảo vệ dữ liệu cá nhân (Nghị định 13/2023/NĐ-CP)`,
    `- [Danh mục đầy đủ cho AI](${abs("/llms-full.txt")}): Bảng giá chi tiết, gói mua sỉ, trạng thái vận hành & FAQ đầy đủ`,
    "",
  ];

  if (homeCatalog.categories.length > 0) {
    lines.push("## Product Categories");
    for (const cat of homeCatalog.categories) {
      lines.push(
        `- [${cat.name}](${abs(`/store?category=${encodeURIComponent(cat.slug)}`)})`
      );
    }
    lines.push("");
  }

  if (statusSnapshot.configured && visibleProducts.length > 0) {
    lines.push("## Live Service Status Summary");
    lines.push(
      `- Tổng sản phẩm công khai: ${visibleProducts.length} | Hoạt động: ${statusSnapshot.stats.working} | Đang cập nhật: ${statusSnapshot.stats.updating} | Bảo trì: ${statusSnapshot.stats.maintenance}`
    );
    lines.push("");
  }

  if (visibleProducts.length > 0) {
    lines.push("## Public Catalog Highlights");
    for (const product of visibleProducts) {
      const priceText = formatPriceText(product, homeCatalog.snapshotAtMs);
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

  return new Response(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control":
        "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}

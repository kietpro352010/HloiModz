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
import {
  parseVolumeTiers,
  resolveEffectiveUnitPriceClient,
} from "@/lib/utils/credential-format";

function describeProductLine(
  product: ProductPublic,
  referenceNowMs: number,
  baseUrl: string
): string {
  const mode = product.product_mode ?? "paid_auto";
  const op = product.operational_status ?? "working";
  const isFree = mode === "free_link" || mode === "free_direct";
  const effective = resolveEffectiveUnitPriceClient(product, 1, referenceNowMs);
  const priceLabel = isFree
    ? "0 VND (Miễn phí)"
    : effective.isFlashSaleActive
      ? `${effective.unitPrice.toLocaleString("vi-VN")} VND (Flash Sale từ ${effective.basePrice.toLocaleString("vi-VN")} VND)`
      : `${effective.unitPrice.toLocaleString("vi-VN")} VND`;

  let statusLabel = op === "maintenance" ? "Bảo trì" : "Hoạt động";
  if (op !== "maintenance") {
    if (!product.is_on_sale) {
      statusLabel = "Tạm ngưng";
    } else if (isFree) {
      statusLabel = mode === "free_link" ? "Miễn phí vượt link" : "Miễn phí trực tiếp";
    } else if (mode === "service") {
      statusLabel = `Dịch vụ SLA ${product.sla_hours ?? 24}h`;
    } else if (mode === "paid_manual") {
      statusLabel = "Duyệt thủ công";
    } else if (product.available_keys > 0) {
      statusLabel = `Còn ${product.available_keys} key`;
    } else {
      statusLabel = product.allow_preorder ? "Đặt trước" : "Hết hàng";
    }
  }

  const tiers = parseVolumeTiers(product.volume_tiers ?? []);
  const tierText =
    tiers.length > 0
      ? ` | Giá sỉ: ${tiers
          .map((t) => `${t.min_qty}+ => ${t.unit_price.toLocaleString("vi-VN")} VND`)
          .join(", ")}`
      : "";
  const warrantyText = product.warranty_label?.trim()
    ? ` | Bảo hành: ${product.warranty_label.trim()}`
    : "";

  return `- [${product.name}](${buildAbsoluteUrlForBase(baseUrl, `/store/${encodeURIComponent(product.slug)}`)}) — ${priceLabel} | ${statusLabel}${tierText}${warrantyText}${product.short_description.trim() ? `\n  ${product.short_description.trim()}` : ""}`;
}

export async function GET(request?: Request): Promise<Response> {
  const [settings, homeCatalog, statusSnapshot] = await Promise.all([
    getSiteSettings(),
    getHomeCatalogSnapshot(),
    getStoreStatusSnapshot(),
  ]);

  const baseUrl = resolveRequestBaseUrl(request);
  const abs = (pathname: string) => buildAbsoluteUrlForBase(baseUrl, pathname);
  const categoriesMap = new Map(
    homeCatalog.categories.map((cat) => [cat.id, cat.name])
  );

  const visibleProducts = statusSnapshot.products.filter(
    (p) =>
      !p.hide_from_store_grid &&
      p.product_mode !== "free_link" &&
      p.product_mode !== "free_direct"
  );
  const grouped = new Map<string, ProductPublic[]>();
  for (const product of visibleProducts) {
    const groupName = product.category_id
      ? categoriesMap.get(product.category_id) || "Khác"
      : "Sản phẩm chung";
    const bucket = grouped.get(groupName) ?? [];
    bucket.push(product);
    grouped.set(groupName, bucket);
  }

  const lines: string[] = [
    `# ${settings.store_name} — Full AI Catalog & Documentation`,
    "",
    `> ${settings.store_tagline}`,
    "",
    "## Platform Overview",
    `- Canonical Base URL: ${baseUrl}/`,
    `- Compact Summary: ${abs("/llms.txt")}`,
    `- Currency: VND`,
    `- Settlement Methods: Ví thành viên — Nạp trong Ví qua mã QR ngân hàng VietQR gắn sẵn số tiền & mã đơn (Admin duyệt ${settings.support.working_hours_start}–${settings.support.working_hours_end} GMT+7)`,
    `- Fulfillment Policy: Kiểm duyệt thủ công 100% từng đơn hàng & yêu cầu dịch vụ trong giờ trực, hoàn ví 100% nếu chưa thể xử lý`,
    `- Support Window: ${settings.support.working_hours_start}–${settings.support.working_hours_end} (Asia/Ho_Chi_Minh, GMT+7)`,
    `- Anti-Phishing Notice: ${settings.support.anti_phishing_note}`,
    ...(settings.support.email ? [`- Contact Email: ${settings.support.email}`] : []),
    "",
    "## Public Service Status",
    statusSnapshot.configured
      ? `- Total Public Products: ${visibleProducts.length} | Working: ${statusSnapshot.stats.working} | Updating: ${statusSnapshot.stats.updating} | Maintenance: ${statusSnapshot.stats.maintenance}`
      : "- Catalog status: Default seed preview mode.",
    "",
  ];

  if (grouped.size > 0) {
    lines.push("## Full Catalog by Category");
    for (const [categoryName, items] of grouped.entries()) {
      lines.push(`### ${categoryName} (${items.length})`);
      for (const product of items) {
        lines.push(describeProductLine(product, homeCatalog.snapshotAtMs, baseUrl));
      }
      lines.push("");
    }
  }

  lines.push(
    "## Policies, SLA & Guarantees",
    `- [Chính sách hoàn tiền](${abs("/refund-policy")}): Hoàn ví 100% khi License Key lỗi từ nhà cung cấp chưa thể thay thế hoặc đơn dịch vụ quá hạn SLA.`,
    `- [Điều khoản sử dụng](${abs("/terms")}): Quy định cấp phép, giới hạn thiết bị và bảo mật hóa đơn.`,
    `- [Chính sách bảo mật](${abs("/privacy")}): Tuân thủ Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân.`,
    ""
  );

  if (settings.faq_items.length > 0) {
    lines.push("## Frequently Asked Questions");
    for (const faq of settings.faq_items) {
      lines.push(`### ${faq.question}`);
      lines.push(faq.answer);
      lines.push("");
    }
  }

  return new Response(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control":
        "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}

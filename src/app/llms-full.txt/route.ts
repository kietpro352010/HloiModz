import { getStoreStatusSnapshot } from "@/lib/catalog/store-catalog";
import { isZaloPayConfigured } from "@/lib/payments/zalopay";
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
import {
  getRemainingStockLimit,
  isFixedAutoProduct,
} from "@/lib/utils/product-media";

function resolveProductPricingSummary(
  product: ProductPublic,
  referenceNowMs: number
): {
  priceLabel: string;
  statusLabel: string;
  tierText: string;
  warrantyText: string;
} {
  const mode = product.product_mode ?? "paid_auto";
  const op = product.operational_status ?? "working";
  const isFree = mode === "free_link" || mode === "free_direct";
  const effective = resolveEffectiveUnitPriceClient(product, 1, referenceNowMs);
  const priceLabel = isFree
    ? "0 VND (Miễn phí)"
    : effective.isFlashSaleActive
      ? `${effective.unitPrice.toLocaleString("vi-VN")} VND (Flash Sale từ ${effective.basePrice.toLocaleString("vi-VN")} VND)`
      : `${effective.unitPrice.toLocaleString("vi-VN")} VND`;

  const finiteStock = getRemainingStockLimit(product);
  let statusLabel = op === "maintenance" ? "Bảo trì" : "Hoạt động";
  if (op !== "maintenance") {
    if (!product.is_on_sale) {
      statusLabel = "Tạm ngưng";
    } else if (isFree) {
      statusLabel =
        mode === "free_link" ? "Miễn phí vượt link" : "Miễn phí trực tiếp";
    } else if (mode === "service") {
      statusLabel =
        finiteStock !== null && finiteStock < 1
          ? "Tạm hết suất"
          : product.sla_hours
            ? `Dịch vụ SLA ${product.sla_hours}h`
            : "Dịch vụ theo yêu cầu";
    } else if (mode === "paid_manual") {
      statusLabel =
        finiteStock !== null && finiteStock < 1
          ? "Tạm hết suất"
          : "Duyệt thủ công";
    } else if (isFixedAutoProduct(product)) {
      statusLabel =
        finiteStock !== null
          ? finiteStock > 0
            ? `Giao tự động 24/7 · Còn ${finiteStock} suất`
            : "Tạm hết suất"
          : "Giao tự động 24/7 (Còn hàng)";
    } else if (product.available_keys > 0) {
      statusLabel = `Giao tự động 24/7 · Còn ${product.available_keys} key`;
    } else if (product.allow_preorder) {
      statusLabel = "Đặt trước";
    } else if (product.in_stock) {
      statusLabel = "Giao tự động 24/7 (Còn hàng)";
    } else {
      statusLabel = "Hết hàng";
    }
  }

  const tiers = parseVolumeTiers(product.volume_tiers ?? []);
  const tierText =
    tiers.length > 0
      ? ` | Giá sỉ: ${tiers
          .map(
            (t) => `${t.min_qty}+ => ${t.unit_price.toLocaleString("vi-VN")} VND`
          )
          .join(", ")}`
      : "";
  const warrantyText = product.warranty_label?.trim()
    ? ` | Bảo hành: ${product.warranty_label.trim()}`
    : "";

  return { priceLabel, statusLabel, tierText, warrantyText };
}

function describeProductLine(
  product: ProductPublic,
  referenceNowMs: number,
  baseUrl: string
): string {
  const { priceLabel, statusLabel, tierText, warrantyText } =
    resolveProductPricingSummary(product, referenceNowMs);

  return `- [${product.name}](${buildAbsoluteUrlForBase(baseUrl, `/store/${encodeURIComponent(product.slug)}`)}) — ${priceLabel} | ${statusLabel}${tierText}${warrantyText}${product.short_description.trim() ? `\n  ${product.short_description.trim()}` : ""}`;
}

function describeVariantSiblingLine(
  sibling: ProductPublic,
  referenceNowMs: number,
  baseUrl: string
): string {
  const { priceLabel, statusLabel, tierText } = resolveProductPricingSummary(
    sibling,
    referenceNowMs
  );
  const label = sibling.variant_label?.trim() || sibling.name;
  return `  - Gói biến thể: [${label}](${buildAbsoluteUrlForBase(baseUrl, `/store/${encodeURIComponent(sibling.slug)}`)}) — ${priceLabel} | ${statusLabel}${tierText}`;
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
  const categoriesMap = new Map(
    statusSnapshot.categories.map((cat) => [cat.id, cat.name])
  );

  const allPublicProducts = excludeDemoWhenCommercialExists(
    statusSnapshot.products
  );
  const primaryVariantGroups = new Set(
    allPublicProducts
      .filter((p) => !p.hide_from_store_grid && p.variant_group?.trim())
      .map((p) => p.variant_group!.trim())
  );
  const hiddenVariantsByGroup = new Map<string, ProductPublic[]>();
  const visibleProducts: ProductPublic[] = [];

  for (const product of allPublicProducts) {
    const groupKey = product.variant_group?.trim() || "";
    if (
      product.hide_from_store_grid &&
      groupKey &&
      primaryVariantGroups.has(groupKey)
    ) {
      const bucket = hiddenVariantsByGroup.get(groupKey) ?? [];
      bucket.push(product);
      hiddenVariantsByGroup.set(groupKey, bucket);
    } else {
      visibleProducts.push(product);
    }
  }

  for (const bucket of hiddenVariantsByGroup.values()) {
    bucket.sort(
      (a, b) =>
        (a.variant_sort_order ?? 0) - (b.variant_sort_order ?? 0) ||
        a.price - b.price
    );
  }

  const workingCount = allPublicProducts.filter(
    (p) => (p.operational_status ?? "working") === "working"
  ).length;
  const updatingCount = allPublicProducts.filter(
    (p) => p.operational_status === "updating"
  ).length;
  const maintenanceCount = allPublicProducts.filter(
    (p) => p.operational_status === "maintenance"
  ).length;

  const grouped = new Map<string, ProductPublic[]>();
  for (const product of visibleProducts) {
    const groupName = product.category_id
      ? categoriesMap.get(product.category_id) || "Khác"
      : "Sản phẩm chung";
    const bucket = grouped.get(groupName) ?? [];
    bucket.push(product);
    grouped.set(groupName, bucket);
  }

  const zaloPaySuffix = isZaloPayConfigured() ? " và cổng ZaloPay" : "";

  const lines: string[] = [
    `# ${settings.store_name} — Full AI Catalog & Documentation`,
    "",
    `> ${settings.store_tagline}`,
    "",
    "## Platform Overview",
    `- Canonical Base URL: ${baseUrl}/`,
    `- Compact Summary: ${abs("/llms.txt")}`,
    `- Currency: VND`,
    `- Settlement Methods: Ví thành viên — Nạp qua mã VietQR gắn mã đối soát HLM+9 số (tự động cộng ví & tự chốt đơn khi bật Webhook, hoặc Admin duyệt ${settings.support.working_hours_start}–${settings.support.working_hours_end} GMT+7)${zaloPaySuffix}`,
    `- Fulfillment Policy: Đa mô hình — Giao License Key & tài nguyên tự động tức thì 24/7 (<1 giây qua kho FIFO hoặc gói cố định) + Dịch vụ kỹ thuật / Duyệt thủ công cam kết SLA hoàn ví 100%`,
    `- Support Window: ${settings.support.working_hours_start}–${settings.support.working_hours_end} (Asia/Ho_Chi_Minh, GMT+7)`,
    `- Anti-Phishing Notice: ${settings.support.anti_phishing_note}`,
    ...(settings.support.email
      ? [`- Contact Email: ${settings.support.email}`]
      : []),
    "",
    "## Public Service Status",
    statusSnapshot.configured
      ? `- Total Public Products: ${allPublicProducts.length} | Working: ${workingCount} | Updating: ${updatingCount} | Maintenance: ${maintenanceCount}`
      : "- Catalog status: Default seed preview mode.",
    "",
  ];

  if (grouped.size > 0) {
    const emittedVariantGroups = new Set<string>();
    lines.push("## Full Catalog by Category");
    for (const [categoryName, items] of grouped.entries()) {
      lines.push(`### ${categoryName} (${items.length})`);
      for (const product of items) {
        lines.push(describeProductLine(product, referenceNowMs, baseUrl));
        const groupKey = product.variant_group?.trim() || "";
        if (groupKey && !emittedVariantGroups.has(groupKey)) {
          const hiddenSiblings = hiddenVariantsByGroup.get(groupKey);
          if (hiddenSiblings && hiddenSiblings.length > 0) {
            emittedVariantGroups.add(groupKey);
            for (const sib of hiddenSiblings) {
              lines.push(
                describeVariantSiblingLine(sib, referenceNowMs, baseUrl)
              );
            }
          }
        }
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
      Vary: "Host, X-Forwarded-Host",
    },
  });
}

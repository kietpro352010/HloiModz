import type { ProductPublic, ProductSpecsConfig } from "@/lib/supabase/types";

/**
 * Chuẩn hóa kiểm tra URL ảnh/video sản phẩm và trích xuất danh sách media + thông số mua hàng an toàn.
 */
export function isSafeProductImageUrl(
  url: string | null | undefined
): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed || /[\u0000-\u001F\u007F\\]/.test(trimmed)) {
    return false;
  }
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function isVideoMediaUrl(
  url: string | null | undefined
): url is string {
  if (!isSafeProductImageUrl(url)) return false;
  const trimmed = url.trim();
  try {
    const parsed = trimmed.startsWith("/")
      ? new URL(trimmed, "https://local.invalid")
      : new URL(trimmed);
    const lowerPath = parsed.pathname.toLowerCase();
    return lowerPath.endsWith(".mp4") || lowerPath.endsWith(".webm");
  } catch {
    return false;
  }
}

export interface ProductMediaItem {
  url: string;
  kind: "image" | "video";
}

export function parseProductGalleryUrls(
  raw: unknown,
  thumbnailUrl?: string | null,
  limit = 8
): string[] {
  const urls: string[] = [];
  if (isSafeProductImageUrl(thumbnailUrl)) {
    urls.push(thumbnailUrl.trim());
  }
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string" && isSafeProductImageUrl(item)) {
        const clean = item.trim();
        if (!urls.includes(clean)) {
          urls.push(clean);
        }
      }
      if (urls.length >= limit) {
        break;
      }
    }
  }
  return urls.slice(0, limit);
}

export function parseProductMediaItems(
  rawGallery: unknown,
  thumbnailUrl?: string | null,
  previewVideoUrl?: string | null,
  limit = 8
): ProductMediaItem[] {
  const items: ProductMediaItem[] = [];
  const seen = new Set<string>();

  const pushCandidate = (candidate: string | null | undefined) => {
    if (!isSafeProductImageUrl(candidate)) return;
    const clean = candidate.trim();
    if (seen.has(clean)) return;
    seen.add(clean);
    items.push({
      url: clean,
      kind: isVideoMediaUrl(clean) ? "video" : "image",
    });
  };

  if (isVideoMediaUrl(previewVideoUrl)) {
    pushCandidate(previewVideoUrl);
  }
  pushCandidate(thumbnailUrl);

  if (Array.isArray(rawGallery)) {
    for (const entry of rawGallery) {
      if (items.length >= limit) break;
      if (typeof entry === "string") {
        pushCandidate(entry);
      }
    }
  }

  return items.slice(0, limit);
}

export function parseProductSpecs(raw: unknown): ProductSpecsConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const obj = raw as Record<string, unknown>;
  const readStr = (key: string, maxLen: number): string => {
    const val = obj[key];
    return typeof val === "string" ? val.trim().slice(0, maxLen) : "";
  };
  const rawVideo = obj.preview_video_url;
  const previewVideoUrl =
    typeof rawVideo === "string" && isVideoMediaUrl(rawVideo)
      ? rawVideo.trim()
      : null;

  const rawStockLimit = obj.stock_limit;
  const stockLimit =
    typeof rawStockLimit === "number" &&
    Number.isInteger(rawStockLimit) &&
    rawStockLimit >= 0
      ? rawStockLimit
      : null;

  return {
    auto_delivery_kind: obj.auto_delivery_kind === "fixed" ? "fixed" : "key_pool",
    stock_limit: stockLimit,
    preview_video_url: previewVideoUrl,
    key_type: readStr("key_type", 120),
    duration_label: readStr("duration_label", 120),
    device_limit: readStr("device_limit", 120),
    compatibility: readStr("compatibility", 160),
    activation_method: readStr("activation_method", 240),
    delivery_time: readStr("delivery_time", 160),
    warranty_terms: readStr("warranty_terms", 240),
  };
}

export function isFixedAutoProduct(product: {
  product_mode?: string | null;
  product_specs?: unknown;
}): boolean {
  return (
    (product.product_mode ?? "paid_auto") === "paid_auto" &&
    parseProductSpecs(product.product_specs).auto_delivery_kind === "fixed"
  );
}

export function isProductFiniteStockMode(product: {
  product_mode?: string | null;
  product_specs?: unknown;
}): boolean {
  const mode = product.product_mode ?? "paid_auto";
  if (mode === "paid_manual" || mode === "service") return true;
  if (mode === "paid_auto") {
    return parseProductSpecs(product.product_specs).auto_delivery_kind === "fixed";
  }
  return false;
}

export function getRemainingStockLimit(product: {
  product_mode?: string | null;
  stock_limit?: number | null;
  product_specs?: unknown;
}): number | null {
  if (!isProductFiniteStockMode(product)) {
    return null;
  }
  if (typeof product.stock_limit === "number" && Number.isInteger(product.stock_limit)) {
    return Math.max(0, product.stock_limit);
  }
  return parseProductSpecs(product.product_specs).stock_limit ?? null;
}

export interface ResolvedBuyerProductSpecs {
  previewVideoUrl: string | null;
  keyType: string;
  durationLabel: string;
  deviceLimit: string;
  compatibility: string;
  activationMethod: string;
  deliveryTime: string;
  warrantyTerms: string;
}

export function resolveBuyerProductSpecs(
  product: Pick<
    ProductPublic,
    | "product_mode"
    | "version_label"
    | "warranty_label"
    | "variant_label"
    | "sla_hours"
    | "sla_label"
  > & { product_specs?: unknown }
): ResolvedBuyerProductSpecs {
  const parsed = parseProductSpecs(product.product_specs);
  const mode = product.product_mode ?? "paid_auto";

  const keyType =
    parsed.key_type ||
    (isFixedAutoProduct(product)
      ? "Tài nguyên / Liên kết bàn giao tự động"
      : mode === "service"
        ? "Gói dịch vụ kỹ thuật 1-1"
        : mode === "free_link" || mode === "free_direct"
          ? "Mã dùng thử miễn phí"
          : "License Key / Tài khoản cấp riêng");

  const durationLabel =
    parsed.duration_label ||
    product.variant_label?.trim() ||
    "Theo gói đăng ký";

  const deviceLimit =
    parsed.device_limit ||
    "1 thiết bị / 1 tài khoản (theo quy định nhà phát hành)";

  const compatibility =
    parsed.compatibility ||
    (product.version_label?.trim()
      ? `Phiên bản ${product.version_label.trim()} · Windows 10/11 (64-bit)`
      : "Windows 10 / Windows 11 (64-bit)");

  const activationMethod =
    parsed.activation_method ||
    (isFixedAutoProduct(product)
      ? "Mở trực tiếp Link / Nội dung bàn giao ngay trong Hóa đơn sau khi mua"
      : mode === "service"
        ? "Cung cấp thông tin yêu cầu khi đặt đơn, Admin thực hiện trực tiếp"
        : mode === "free_link" || mode === "free_direct"
          ? "Nhận mã và nhập trực tiếp theo hướng dẫn trên trang"
          : "Nhận Key & hướng dẫn kích hoạt chi tiết ngay trong Hóa đơn đơn hàng");

  const deliveryTime =
    parsed.delivery_time ||
    product.sla_label?.trim() ||
    (mode === "paid_auto"
      ? "Giao key tự động ngay sau khi thanh toán"
      : typeof product.sla_hours === "number" && product.sla_hours > 0
        ? `Trong vòng ${product.sla_hours} giờ (khung 08:00–23:00 GMT+7)`
        : "Duyệt & giao trong 15–60 phút (08:00–23:00 GMT+7)");

  const warrantyTerms =
    parsed.warranty_terms ||
    product.warranty_label?.trim() ||
    "Bảo hành 1 đổi 1 hoặc hoàn 100% vào Ví nếu key lỗi kỹ thuật";

  return {
    previewVideoUrl: parsed.preview_video_url ?? null,
    keyType,
    durationLabel,
    deviceLimit,
    compatibility,
    activationMethod,
    deliveryTime,
    warrantyTerms,
  };
}

import type {
  GameServiceType,
  ProductCustomSpecItem,
  ProductPublic,
  ProductSpecsConfig,
} from "@/lib/supabase/types";
import {
  isGameServiceType,
  normalizeAccountCode,
} from "@/lib/game/presets";
import { normalizeSupabaseUrl } from "@/lib/supabase/url";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";

export const LOCAL_CATALOG_ASSET_VERSION = "r17";

/**
 * Appends a version query token to local `/images/catalog/*` and `/images/brand/*`
 * paths at render time so returning browsers immediately bypass any legacy
 * 1-year `immutable` disk cache entries after real-image replacements.
 */
export function withLocalCatalogAssetVersion(url: string): string {
  const trimmed = url.trim();
  if (
    (trimmed.startsWith("/images/catalog/") ||
      trimmed.startsWith("/images/brand/")) &&
    !trimmed.includes("?")
  ) {
    return `${trimmed}?v=${LOCAL_CATALOG_ASSET_VERSION}`;
  }
  return trimmed;
}

/**
 * Chuẩn hóa kiểm tra URL ảnh/video sản phẩm và trích xuất danh sách media + thông số mua hàng an toàn.
 */
export function isSafeProductImageUrl(
  url: string | null | undefined
): url is string {
  return isSafePublicMediaUrl(url);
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

export function isSupabaseStorageUrl(
  url: string | null | undefined
): boolean {
  if (!isSafeProductImageUrl(url)) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith("/")) return false;
  try {
    const parsed = new URL(trimmed);
    if (!parsed.pathname.includes("/storage/")) {
      return false;
    }
    if (parsed.hostname.toLowerCase().endsWith(".supabase.co")) {
      return true;
    }
    const configuredOrigin = normalizeSupabaseUrl(
      process.env.NEXT_PUBLIC_SUPABASE_URL
    );
    if (
      configuredOrigin &&
      parsed.origin.toLowerCase() === configuredOrigin.toLowerCase()
    ) {
      return true;
    }
    return (
      process.env.NODE_ENV !== "production" &&
      (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") &&
      parsed.port === "54321"
    );
  } catch {
    return false;
  }
}

export function canOptimizeNextImageSrc(
  url: string | null | undefined
): boolean {
  if (!isSafeProductImageUrl(url)) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname.toLowerCase().endsWith(".supabase.co")) {
      return true;
    }
    const configuredOrigin = normalizeSupabaseUrl(
      process.env.NEXT_PUBLIC_SUPABASE_URL
    );
    return (
      Boolean(configuredOrigin) &&
      parsed.origin.toLowerCase() === configuredOrigin!.toLowerCase()
    );
  } catch {
    return false;
  }
}

/**
 * Tạo UUID v4 an toàn trên cả môi trường HTTPS và HTTP LAN (192.168.x.x)
 * nơi `crypto.randomUUID()` có thể không tồn tại.
 */
export function safeRandomUUID(): string {
  if (typeof crypto !== "undefined") {
    if (typeof crypto.randomUUID === "function") {
      try {
        return crypto.randomUUID();
      } catch {
        // Fallback sang getRandomValues khi chạy trên non-secure context
      }
    }
    if (typeof crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
      bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
      return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
    }
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = Math.floor(Math.random() * 16);
    const v = ch === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Làm tròn số tiền thiếu lên bội số mệnh giá nạp (mặc định 1.000 ₫)
 * để khớp quy tắc mệnh giá nạp tối thiểu / chẵn bước của hệ thống Ví.
 */
export function roundUpToDepositStep(
  shortfallAmount: number,
  minVnd = 1_000,
  step = 1_000
): number {
  const safeStep = Math.max(1, Math.floor(step));
  const safeMin = Math.max(safeStep, Math.ceil(minVnd / safeStep) * safeStep);
  const safeShortfall = Number.isFinite(shortfallAmount)
    ? Math.max(0, Math.ceil(shortfallAmount))
    : 0;
  if (safeShortfall <= safeMin) {
    return safeMin;
  }
  return Math.ceil(safeShortfall / safeStep) * safeStep;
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

  const customSpecs: ProductCustomSpecItem[] = [];
  if (Array.isArray(obj.custom_specs)) {
    for (const entry of obj.custom_specs) {
      if (customSpecs.length >= 20) break;
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const rec = entry as Record<string, unknown>;
      const label =
        typeof rec.label === "string" ? rec.label.trim().slice(0, 80) : "";
      const value =
        typeof rec.value === "string" ? rec.value.trim().slice(0, 240) : "";
      if (!label || !value) continue;
      customSpecs.push({ label, value });
    }
  }

  const rawGameServiceType = obj.game_service_type;
  const gameServiceType: GameServiceType | null = isGameServiceType(
    rawGameServiceType
  )
    ? rawGameServiceType
    : null;
  const rawAccountCode =
    typeof obj.account_code === "string"
      ? normalizeAccountCode(obj.account_code)
      : "";
  const rawServicePrerequisite = readStr("service_prerequisite", 240);
  const rawGroupTitle = readStr("group_title", 120);
  const rawGroupMinPrice = obj.group_min_price;
  const groupMinPrice =
    typeof rawGroupMinPrice === "number" &&
    Number.isInteger(rawGroupMinPrice) &&
    rawGroupMinPrice >= 0
      ? rawGroupMinPrice
      : null;
  const rawGroupPkgCount = obj.group_package_count;
  const groupPackageCount =
    typeof rawGroupPkgCount === "number" &&
    Number.isInteger(rawGroupPkgCount) &&
    rawGroupPkgCount >= 2
      ? rawGroupPkgCount
      : null;

  return {
    auto_delivery_kind: obj.auto_delivery_kind === "fixed" ? "fixed" : "key_pool",
    stock_limit: stockLimit,
    preview_video_url: previewVideoUrl,
    hwid_lock: typeof obj.hwid_lock === "boolean" ? obj.hwid_lock : undefined,
    require_hwid:
      typeof obj.require_hwid === "boolean" ? obj.require_hwid : undefined,
    game_service_type: gameServiceType,
    account_code: rawAccountCode || null,
    service_prerequisite: rawServicePrerequisite || null,
    group_title: rawGroupTitle || null,
    group_min_price: groupMinPrice,
    group_package_count: groupPackageCount,
    custom_specs: customSpecs,
    key_type: readStr("key_type", 120),
    duration_label: readStr("duration_label", 120),
    device_limit: readStr("device_limit", 120),
    compatibility: readStr("compatibility", 160),
    activation_method: readStr("activation_method", 240),
    delivery_time: readStr("delivery_time", 160),
    warranty_terms: readStr("warranty_terms", 240),
  };
}

/**
 * Returns up to `limit` explicitly configured spec items for compact card badges.
 * Never fabricates fallback rows when admin left specs empty.
 */
export function getProductCardHighlightSpecs(
  product: { product_specs?: unknown },
  limit = 4
): ProductCustomSpecItem[] {
  const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 4;
  return resolveConfiguredProductSpecs(product).slice(0, safeLimit);
}

/**
 * Resolve ONLY explicitly configured technical specs for storefront display.
 * Returns an empty list when the admin left technical specs unset (never fabricates fallback/sample rows).
 */
export function resolveConfiguredProductSpecs(product: {
  product_specs?: unknown;
}): ProductCustomSpecItem[] {
  const parsed = parseProductSpecs(product.product_specs);
  if (parsed.custom_specs && parsed.custom_specs.length > 0) {
    return parsed.custom_specs;
  }

  const legacyPairs: ProductCustomSpecItem[] = [];
  const pushIfSet = (label: string, value: string | undefined) => {
    const clean = value?.trim();
    if (clean) {
      legacyPairs.push({ label, value: clean });
    }
  };

  pushIfSet("Loại sản phẩm", parsed.key_type);
  pushIfSet("Thời hạn", parsed.duration_label);
  pushIfSet("Giới hạn thiết bị", parsed.device_limit);
  pushIfSet("Tương thích", parsed.compatibility);
  pushIfSet("Thời gian giao", parsed.delivery_time);
  pushIfSet("Bảo hành", parsed.warranty_terms);
  pushIfSet("Cách kích hoạt / sử dụng", parsed.activation_method);

  return legacyPairs;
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

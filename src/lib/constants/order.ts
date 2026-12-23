import {
  extractExplicitGameServiceType,
  normalizeAccountCode,
} from "@/lib/game/presets";
import type {
  GameServiceType,
  Json,
  OrderStatus,
  ProductMode,
} from "@/lib/supabase/types";

/**
 * Zero-Zod order constants & lightweight helpers safe for Client Components.
 * Keeps Zod (~380 KB raw) completely out of Storefront, Cart, Member & Admin bundles.
 */
export const ORDER_STATUS_VALUES = [
  "pending_approval",
  "in_progress",
  "completed",
  "refunded",
] as const satisfies readonly OrderStatus[];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending_approval: "Đang xử lý (Chờ duyệt)",
  in_progress: "Đang xử lý",
  completed: "Hoàn tất",
  refunded: "Đã hoàn tiền",
};

export const PRODUCT_MODE_LABELS: Record<
  "paid_manual" | "paid_auto" | "service" | "free_link" | "free_direct",
  string
> = {
  paid_manual: "Trả phí · Xử lý thủ công",
  paid_auto: "Trả phí · Giao tự động",
  service: "Dịch vụ game / Thủ công",
  free_link: "Miễn phí · Vượt link",
  free_direct: "Miễn phí · Nhận mã ngay",
};

export const MAX_PURCHASE_QUANTITY = 10_000;

export const MAX_SERVICE_INPUT_KEYS = 12;

export interface OrderProductSnapshot {
  id: string | null;
  name: string;
  slug: string | null;
  price: number | null;
  base_price: number | null;
  thumbnail_url: string | null;
  variant_label: string | null;
  warranty_label: string | null;
  version_label: string | null;
  download_url: string | null;
  sla_hours: number | null;
  sla_label: string | null;
  is_preorder: boolean;
  batch_code: string | null;
  service_inputs: Record<string, string>;
  subtotal_amount: number | null;
  discount_amount: number | null;
  coupon_code: string | null;
  product_mode: ProductMode | null;
  game_service_type: GameServiceType | null;
  account_code: string | null;
}

function normalizeSafeSnapshotUrl(raw: Json | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001F\u007F\\]/.test(trimmed)) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}

export function parseProductSnapshot(snapshot: Json): OrderProductSnapshot {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return {
      id: null,
      name: "Sản phẩm",
      slug: null,
      price: null,
      base_price: null,
      thumbnail_url: null,
      variant_label: null,
      warranty_label: null,
      version_label: null,
      download_url: null,
      sla_hours: null,
      sla_label: null,
      is_preorder: false,
      batch_code: null,
      service_inputs: {},
      subtotal_amount: null,
      discount_amount: null,
      coupon_code: null,
      product_mode: null,
      game_service_type: null,
      account_code: null,
    };
  }

  const record = snapshot as Record<string, Json | undefined>;
  const name =
    typeof record.name === "string" && record.name.trim().length > 0
      ? record.name.trim()
      : "Sản phẩm";
  const slug =
    typeof record.slug === "string" && record.slug.trim().length > 0
      ? record.slug.trim()
      : null;
  const id =
    typeof record.id === "string" && record.id.trim().length > 0
      ? record.id.trim()
      : null;
  const price =
    typeof record.price === "number" && Number.isFinite(record.price)
      ? record.price
      : null;
  const base_price =
    typeof record.base_price === "number" && Number.isFinite(record.base_price)
      ? record.base_price
      : null;
  const thumbnail_url =
    typeof record.thumbnail_url === "string" && record.thumbnail_url.trim().length > 0
      ? record.thumbnail_url.trim()
      : null;
  const variant_label =
    typeof record.variant_label === "string" && record.variant_label.trim().length > 0
      ? record.variant_label.trim()
      : null;
  const warranty_label =
    typeof record.warranty_label === "string" && record.warranty_label.trim().length > 0
      ? record.warranty_label.trim()
      : null;
  const version_label =
    typeof record.version_label === "string" && record.version_label.trim().length > 0
      ? record.version_label.trim()
      : null;
  const download_url = normalizeSafeSnapshotUrl(record.download_url);
  const sla_hours =
    typeof record.sla_hours === "number" && Number.isFinite(record.sla_hours)
      ? record.sla_hours
      : null;
  const sla_label =
    typeof record.sla_label === "string" && record.sla_label.trim().length > 0
      ? record.sla_label.trim()
      : null;
  const is_preorder = record.is_preorder === true;
  const batch_code =
    typeof record.batch_code === "string" && record.batch_code.trim().length > 0
      ? record.batch_code.trim()
      : null;
  const service_inputs: Record<string, string> = {};
  if (
    record.service_inputs &&
    typeof record.service_inputs === "object" &&
    !Array.isArray(record.service_inputs)
  ) {
    for (const [k, v] of Object.entries(record.service_inputs)) {
      if (typeof v === "string" && v.trim().length > 0) {
        service_inputs[k] = v.trim();
      }
    }
  }
  const subtotal_amount =
    typeof record.subtotal_amount === "number" && Number.isFinite(record.subtotal_amount)
      ? record.subtotal_amount
      : null;
  const discount_amount =
    typeof record.discount_amount === "number" && Number.isFinite(record.discount_amount)
      ? record.discount_amount
      : null;
  const coupon_code =
    typeof record.coupon_code === "string" && record.coupon_code.trim().length > 0
      ? record.coupon_code.trim()
      : null;
  const rawMode = record.product_mode;
  const product_mode: ProductMode | null =
    rawMode === "paid_manual" ||
    rawMode === "paid_auto" ||
    rawMode === "service" ||
    rawMode === "free_link" ||
    rawMode === "free_direct"
      ? rawMode
      : null;
  const nestedSpecs =
    record.product_specs &&
    typeof record.product_specs === "object" &&
    !Array.isArray(record.product_specs)
      ? (record.product_specs as Record<string, unknown>)
      : null;
  const game_service_type =
    extractExplicitGameServiceType({
      game_service_type: record.game_service_type,
    }) ?? extractExplicitGameServiceType(nestedSpecs);
  const rawAccountCode =
    typeof record.account_code === "string"
      ? record.account_code
      : typeof nestedSpecs?.account_code === "string"
        ? nestedSpecs.account_code
        : "";
  const account_code = normalizeAccountCode(rawAccountCode) || null;

  return {
    id,
    name,
    slug,
    price,
    base_price,
    thumbnail_url,
    variant_label,
    warranty_label,
    version_label,
    download_url,
    sla_hours,
    sla_label,
    is_preorder,
    batch_code,
    service_inputs,
    subtotal_amount,
    discount_amount,
    coupon_code,
    product_mode,
    game_service_type,
    account_code,
  };
}

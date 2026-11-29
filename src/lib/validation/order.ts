import { z } from "zod";
import type { Json, OrderStatus } from "@/lib/supabase/types";

export const ORDER_STATUS_VALUES = [
  "pending_approval",
  "completed",
  "refunded",
] as const satisfies readonly OrderStatus[];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending_approval: "Chờ Admin duyệt",
  completed: "Hoàn thành",
  refunded: "Đã hoàn tiền",
};

export const PRODUCT_MODE_LABELS: Record<
  "paid_manual" | "paid_auto" | "free_link" | "free_direct",
  string
> = {
  paid_manual: "Trả phí · Admin duyệt tay",
  paid_auto: "Trả phí · Giao key tự động",
  free_link: "Miễn phí · Vượt link",
  free_direct: "Miễn phí · Nhận mã ngay",
};

export const MAX_PURCHASE_QUANTITY = 10;

export const purchaseProductSchema = z.object({
  productId: z
    .string({ error: "Mã sản phẩm không hợp lệ." })
    .trim()
    .uuid("Mã sản phẩm không hợp lệ."),
  quantity: z
    .number({ error: "Số lượng mua phải là số nguyên." })
    .int("Số lượng mua phải là số nguyên.")
    .min(1, "Số lượng mua tối thiểu là 1.")
    .max(
      MAX_PURCHASE_QUANTITY,
      `Mỗi lần chỉ mua tối đa ${MAX_PURCHASE_QUANTITY} sản phẩm.`
    ),
  idempotencyKey: z
    .string({ error: "Mã giao dịch không hợp lệ." })
    .trim()
    .min(8, "Mã giao dịch không hợp lệ. Vui lòng thử lại.")
    .max(128, "Mã giao dịch không hợp lệ."),
  customerNote: z
    .string()
    .trim()
    .max(500, "Ghi chú đơn hàng tối đa 500 ký tự.")
    .optional()
    .default(""),
});

export type PurchaseProductInput = z.input<typeof purchaseProductSchema>;
export type PurchaseProductParsed = z.output<typeof purchaseProductSchema>;

export const purchaseRpcResultSchema = z.object({
  order_id: z.string().uuid(),
  order_code: z.string().min(1),
  status: z.enum(ORDER_STATUS_VALUES),
  quantity: z.number().int().min(1),
  unit_price: z.number().int().min(0),
  total_amount: z.number().int().min(0),
  balance_after: z.number().int().min(0),
  idempotent: z.boolean(),
});

export interface PurchaseActionSuccessData {
  orderId: string;
  orderCode: string;
  status: OrderStatus;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  balanceAfter: number;
  idempotent: boolean;
}

export type PurchaseActionResult =
  | { ok: true; data: PurchaseActionSuccessData }
  | { ok: false; error: string };

export interface OrderProductSnapshot {
  id: string | null;
  name: string;
  slug: string | null;
  price: number | null;
  thumbnail_url: string | null;
}

export function parseProductSnapshot(snapshot: Json): OrderProductSnapshot {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return {
      id: null,
      name: "Sản phẩm License Key",
      slug: null,
      price: null,
      thumbnail_url: null,
    };
  }

  const record = snapshot as Record<string, Json | undefined>;
  const name =
    typeof record.name === "string" && record.name.trim().length > 0
      ? record.name.trim()
      : "Sản phẩm License Key";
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
  const thumbnail_url =
    typeof record.thumbnail_url === "string" && record.thumbnail_url.trim().length > 0
      ? record.thumbnail_url.trim()
      : null;

  return { id, name, slug, price, thumbnail_url };
}

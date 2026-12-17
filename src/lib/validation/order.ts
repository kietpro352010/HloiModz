import type { OrderStatus } from "@/lib/supabase/types";
import { z } from "@/lib/validation/zod-config";
import {
  MAX_PURCHASE_QUANTITY,
  MAX_SERVICE_INPUT_KEYS,
  ORDER_STATUS_VALUES,
} from "@/lib/constants/order";

export {
  MAX_PURCHASE_QUANTITY,
  MAX_SERVICE_INPUT_KEYS,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_VALUES,
  PRODUCT_MODE_LABELS,
  parseProductSnapshot,
  type OrderProductSnapshot,
} from "@/lib/constants/order";

export const serviceInputsRecordSchema = z
  .record(
    z.string().trim().min(1).max(80),
    z.string().trim().max(500, "Giá trị thông tin tối đa 500 ký tự.")
  )
  .refine(
    (obj) => Object.keys(obj).length <= MAX_SERVICE_INPUT_KEYS,
    `Tối đa ${MAX_SERVICE_INPUT_KEYS} trường thông tin dịch vụ.`
  )
  .optional()
  .default({});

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
  couponCode: z
    .string()
    .trim()
    .max(40, "Mã giảm giá tối đa 40 ký tự.")
    .nullable()
    .optional()
    .transform((v) => (!v || v === "" ? null : v.toUpperCase())),
  serviceInputs: serviceInputsRecordSchema,
});

export const checkoutCartItemSchema = z.object({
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
      `Mỗi sản phẩm trong giỏ tối đa ${MAX_PURCHASE_QUANTITY} đơn vị.`
    ),
  customerNote: z
    .string()
    .trim()
    .max(500, "Ghi chú tối đa 500 ký tự.")
    .optional()
    .default(""),
  serviceInputs: serviceInputsRecordSchema,
});

export const checkoutCartSchema = z.object({
  items: z
    .array(checkoutCartItemSchema)
    .min(1, "Giỏ hàng đang trống.")
    .max(10, "Mỗi lần thanh toán tối đa 10 mặt hàng trong giỏ."),
  idempotencyKey: z
    .string({ error: "Mã giao dịch không hợp lệ." })
    .trim()
    .min(8, "Mã giao dịch không hợp lệ. Vui lòng thử lại.")
    .max(128, "Mã giao dịch không hợp lệ."),
  couponCode: z
    .string()
    .trim()
    .max(40, "Mã giảm giá tối đa 40 ký tự.")
    .nullable()
    .optional()
    .transform((v) => (!v || v === "" ? null : v.toUpperCase())),
});

export const withdrawalRequestSchema = z.object({
  amount: z
    .number({ error: "Số tiền rút phải là số nguyên VND." })
    .int("Số tiền rút phải là số nguyên VND.")
    .min(10_000, "Số tiền rút tối thiểu 10.000 ₫.")
    .max(100_000_000, "Số tiền rút tối đa 100.000.000 ₫.")
    .refine(
      (value) => value % 10_000 === 0,
      "Số tiền rút phải là bội số chẵn 10.000 ₫ (10k, 20k, 50k...)."
    ),
  bankName: z
    .string({ error: "Vui lòng nhập tên ngân hàng." })
    .trim()
    .min(2, "Tên ngân hàng tối thiểu 2 ký tự.")
    .max(80, "Tên ngân hàng tối đa 80 ký tự."),
  accountNumber: z
    .string({ error: "Vui lòng nhập số tài khoản." })
    .trim()
    .min(4, "Số tài khoản tối thiểu 4 ký tự.")
    .max(40, "Số tài khoản tối đa 40 ký tự.")
    .regex(/^[A-Za-z0-9.\-_ ]+$/, "Số tài khoản chứa ký tự không hợp lệ."),
  accountHolder: z
    .string({ error: "Vui lòng nhập tên chủ tài khoản." })
    .trim()
    .min(2, "Tên chủ tài khoản tối thiểu 2 ký tự.")
    .max(100, "Tên chủ tài khoản tối đa 100 ký tự."),
  userNote: z
    .string()
    .trim()
    .max(300, "Ghi chú rút tiền tối đa 300 ký tự.")
    .optional()
    .default(""),
  withdrawalPin: z
    .string()
    .trim()
    .max(6, "Mã PIN xác nhận gồm 6 chữ số.")
    .optional()
    .default(""),
});

export const couponPreviewInputSchema = z.object({
  couponCode: z
    .string({ error: "Mã giảm giá không hợp lệ." })
    .trim()
    .min(1, "Vui lòng nhập mã giảm giá.")
    .max(40, "Mã giảm giá tối đa 40 ký tự.")
    .transform((v) => v.toUpperCase()),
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
});

export type PurchaseProductInput = z.input<typeof purchaseProductSchema>;
export type PurchaseProductParsed = z.output<typeof purchaseProductSchema>;

export const purchaseRpcResultSchema = z.object({
  order_id: z.string().uuid(),
  order_code: z.string().min(1),
  status: z.enum(ORDER_STATUS_VALUES),
  quantity: z.number().int().min(1),
  unit_price: z.number().int().min(0),
  subtotal_amount: z.number().int().min(0).optional(),
  discount_amount: z.number().int().min(0).optional().default(0),
  coupon_code: z.string().nullable().optional().default(null),
  total_amount: z.number().int().min(0),
  balance_after: z.number().int().min(0),
  is_preorder: z.boolean().optional().default(false),
  sla_deadline_at: z.string().nullable().optional().default(null),
  idempotent: z.boolean(),
});

export const checkoutCartRpcResultSchema = z.object({
  batch_code: z.string().min(1),
  coupon_code: z.string().nullable().optional().default(null),
  orders: z.array(
    z.object({
      order_id: z.string().uuid(),
      order_code: z.string().min(1),
      product_id: z.string().uuid(),
      product_name: z.string().optional().default("Sản phẩm"),
      status: z.enum(ORDER_STATUS_VALUES),
      quantity: z.number().int().min(1),
      unit_price: z.number().int().min(0),
      subtotal_amount: z.number().int().min(0),
      discount_amount: z.number().int().min(0),
      total_amount: z.number().int().min(0),
      is_preorder: z.boolean().optional().default(false),
      sla_deadline_at: z.string().nullable().optional().default(null),
    })
  ),
  subtotal_amount: z.number().int().min(0),
  discount_amount: z.number().int().min(0),
  total_amount: z.number().int().min(0),
  balance_after: z.number().int().min(0),
  idempotent: z.boolean(),
});

export const couponPreviewRpcResultSchema = z.object({
  valid: z.boolean(),
  coupon_id: z.string().uuid(),
  code: z.string().min(1),
  title: z.string().default(""),
  discount_type: z.enum(["percent", "fixed"]),
  discount_value: z.number().int().min(1),
  max_discount_amount: z.number().int().positive().nullable().optional().default(null),
  subtotal_amount: z.number().int().min(0),
  discount_amount: z.number().int().min(0),
  final_amount: z.number().int().min(0),
});

export interface CouponPreviewSuccessData {
  couponId: string;
  code: string;
  title: string;
  discountType: "percent" | "fixed";
  discountValue: number;
  maxDiscountAmount: number | null;
  subtotalAmount: number;
  discountAmount: number;
  finalAmount: number;
}

export type CouponPreviewActionResult =
  | { ok: true; data: CouponPreviewSuccessData }
  | { ok: false; error: string };

export interface PurchaseActionSuccessData {
  orderId: string;
  orderCode: string;
  status: OrderStatus;
  quantity: number;
  unitPrice: number;
  subtotalAmount: number;
  discountAmount: number;
  couponCode: string | null;
  totalAmount: number;
  balanceAfter: number;
  isPreorder: boolean;
  slaDeadlineAt: string | null;
  idempotent: boolean;
}

export type PurchaseActionResult =
  | { ok: true; data: PurchaseActionSuccessData }
  | { ok: false; error: string };

export interface CartCheckoutOrderSummary {
  orderId: string;
  orderCode: string;
  productId: string;
  productName: string;
  status: OrderStatus;
  quantity: number;
  unitPrice: number;
  subtotalAmount: number;
  discountAmount: number;
  totalAmount: number;
  isPreorder: boolean;
  slaDeadlineAt: string | null;
}

export interface CheckoutCartActionSuccessData {
  batchCode: string;
  couponCode: string | null;
  orders: CartCheckoutOrderSummary[];
  subtotalAmount: number;
  discountAmount: number;
  totalAmount: number;
  balanceAfter: number;
  idempotent: boolean;
}

export type CheckoutCartActionResult =
  | { ok: true; data: CheckoutCartActionSuccessData }
  | { ok: false; error: string };

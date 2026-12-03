"use server";

import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { getOptionalAuthContextFast } from "@/lib/auth/optional-auth";
import {
  finalizeCheckoutSideEffects,
  promoteFixedAutoOrdersIfNeeded,
} from "@/lib/orders/post-checkout";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/types";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { checkRateLimit, getClientIp } from "@/lib/utils/rate-limit";
import {
  couponPreviewInputSchema,
  couponPreviewRpcResultSchema,
  purchaseProductSchema,
  purchaseRpcResultSchema,
  type CouponPreviewActionResult,
  type PurchaseActionResult,
  type PurchaseProductInput,
} from "@/lib/validation/order";
import type { BankInfoSettings } from "@/lib/validation/settings";

export type PurchaseProductActionInput = PurchaseProductInput & {
  productSlug?: string;
};

export async function validateCouponPreviewAction(input: {
  couponCode: string;
  productId: string;
  quantity: number;
}): Promise<CouponPreviewActionResult> {
  const parsed = couponPreviewInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Mã giảm giá không hợp lệ.",
    };
  }

  const ctx = await getOptionalAuthContextFast();
  const rlKey = ctx ? `uid:${ctx.userId}` : `ip:${await getClientIp()}`;
  const rateLimit = await checkRateLimit("coupon", rlKey);
  if (!rateLimit.allowed) {
    return {
      ok: false,
      error: "Bạn thử mã giảm giá quá nhanh. Vui lòng chờ 1 phút.",
    };
  }

  const supabase = await tryCreateClient();
  if (!supabase) {
    return {
      ok: false,
      error: "Chưa cấu hình Supabase. Không thể kiểm tra mã giảm giá lúc này.",
    };
  }

  const { data, error } = await supabase.rpc("validate_coupon_preview", {
    p_coupon_code: parsed.data.couponCode,
    p_product_id: parsed.data.productId,
    p_quantity: parsed.data.quantity,
  });

  if (error) {
    return {
      ok: false,
      error: mapRpcErrorToVietnamese(error),
    };
  }

  const parsedRpc = couponPreviewRpcResultSchema.safeParse(data);
  if (!parsedRpc.success || !parsedRpc.data.valid) {
    return {
      ok: false,
      error: "Không thể áp dụng mã giảm giá này.",
    };
  }

  return {
    ok: true,
    data: {
      couponId: parsedRpc.data.coupon_id,
      code: parsedRpc.data.code,
      title: parsedRpc.data.title,
      discountType: parsedRpc.data.discount_type,
      discountValue: parsedRpc.data.discount_value,
      maxDiscountAmount: parsedRpc.data.max_discount_amount,
      subtotalAmount: parsedRpc.data.subtotal_amount,
      discountAmount: parsedRpc.data.discount_amount,
      finalAmount: parsedRpc.data.final_amount,
    },
  };
}

export async function purchaseProductAction(
  input: PurchaseProductActionInput
): Promise<PurchaseActionResult> {
  let userId: string;
  try {
    const ctx = await requireUser();
    userId = ctx.userId;
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, error: err.message };
    }
    return { ok: false, error: "Vui lòng đăng nhập để mua sản phẩm." };
  }

  const rateLimit = await checkRateLimit("purchase", userId);
  if (!rateLimit.allowed) {
    return {
      ok: false,
      error: "Bạn thao tác mua hàng quá nhanh. Vui lòng thử lại sau ít phút.",
    };
  }

  const parsed = purchaseProductSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Dữ liệu đặt mua không hợp lệ.",
    };
  }

  const supabase = await tryCreateClient();
  if (!supabase) {
    return {
      ok: false,
      error: "Chưa cấu hình Supabase. Không thể thực hiện thanh toán lúc này.",
    };
  }

  const hasServiceInputs =
    parsed.data.serviceInputs &&
    Object.keys(parsed.data.serviceInputs).length > 0;

  const rpcArgs = hasServiceInputs
    ? {
        p_product_id: parsed.data.productId,
        p_quantity: parsed.data.quantity,
        p_idempotency_key: parsed.data.idempotencyKey,
        p_customer_note: parsed.data.customerNote ?? "",
        p_coupon_code: parsed.data.couponCode ?? null,
        p_service_inputs: parsed.data.serviceInputs as Json,
      }
    : parsed.data.couponCode
      ? {
          p_product_id: parsed.data.productId,
          p_quantity: parsed.data.quantity,
          p_idempotency_key: parsed.data.idempotencyKey,
          p_customer_note: parsed.data.customerNote ?? "",
          p_coupon_code: parsed.data.couponCode,
        }
      : parsed.data.customerNote
        ? {
            p_product_id: parsed.data.productId,
            p_quantity: parsed.data.quantity,
            p_idempotency_key: parsed.data.idempotencyKey,
            p_customer_note: parsed.data.customerNote,
          }
        : {
            p_product_id: parsed.data.productId,
            p_quantity: parsed.data.quantity,
            p_idempotency_key: parsed.data.idempotencyKey,
          };

  const { data, error } = await supabase.rpc("purchase_product", rpcArgs);

  if (error) {
    return {
      ok: false,
      error: mapRpcErrorToVietnamese(error),
    };
  }

  const parsedRpc = purchaseRpcResultSchema.safeParse(data);
  if (!parsedRpc.success) {
    return {
      ok: false,
      error:
        "Phản hồi giao dịch không hợp lệ. Vui lòng kiểm tra lịch sử đơn hàng.",
    };
  }

  const promotedIds = await promoteFixedAutoOrdersIfNeeded([
    {
      orderId: parsedRpc.data.order_id,
      productId: parsed.data.productId,
      status: parsedRpc.data.status,
      quantity: parsedRpc.data.quantity,
    },
  ]);
  const finalStatus = promotedIds.has(parsedRpc.data.order_id)
    ? "completed"
    : parsedRpc.data.status;
  const finalIsPreorder = promotedIds.has(parsedRpc.data.order_id)
    ? false
    : (parsedRpc.data.is_preorder ?? false);

  await finalizeCheckoutSideEffects({
    idempotent: parsedRpc.data.idempotent,
    client: supabase,
    orderAlert: {
      kind: "order",
      title: `Đơn hàng mới ${parsedRpc.data.order_code}`,
      lines: [
        `Số lượng: x${parsedRpc.data.quantity} • Tổng tiền: ${parsedRpc.data.total_amount.toLocaleString("vi-VN")} ₫`,
        `Trạng thái: ${finalStatus}${finalIsPreorder ? " (Đặt trước)" : ""}`,
      ],
    },
    productIds: [parsed.data.productId],
    productSlugs: input.productSlug ? [input.productSlug] : [],
  });

  return {
    ok: true,
    data: {
      orderId: parsedRpc.data.order_id,
      orderCode: parsedRpc.data.order_code,
      status: finalStatus,
      quantity: parsedRpc.data.quantity,
      unitPrice: parsedRpc.data.unit_price,
      subtotalAmount: parsedRpc.data.subtotal_amount ?? parsedRpc.data.total_amount,
      discountAmount: parsedRpc.data.discount_amount ?? 0,
      couponCode: parsedRpc.data.coupon_code ?? null,
      totalAmount: parsedRpc.data.total_amount,
      balanceAfter: parsedRpc.data.balance_after,
      isPreorder: finalIsPreorder,
      slaDeadlineAt: parsedRpc.data.sla_deadline_at ?? null,
      idempotent: parsedRpc.data.idempotent,
    },
  };
}

export interface CheckoutWalletPollResult {
  authenticated: boolean;
  balance: number;
  depositStatus: string | null;
  depositAmount: number | null;
  bankInfo: BankInfoSettings | null;
  depositMinVnd: number;
}

export async function pollCheckoutWalletStatusAction(
  depositId?: string
): Promise<CheckoutWalletPollResult> {
  const [ctx, settings] = await Promise.all([
    getOptionalAuthContextFast(),
    getSiteSettings(),
  ]);

  if (!ctx) {
    return {
      authenticated: false,
      balance: 0,
      depositStatus: null,
      depositAmount: null,
      bankInfo: settings.bank_info.enabled ? settings.bank_info : null,
      depositMinVnd: settings.deposit_min_vnd,
    };
  }

  let depositStatus: string | null = null;
  let depositAmount: number | null = null;
  if (depositId && /^[0-9a-f-]{36}$/i.test(depositId)) {
    const supabase = await tryCreateClient();
    if (supabase) {
      const { data: dep } = await supabase
        .from("deposits")
        .select("status, amount")
        .eq("id", depositId)
        .eq("user_id", ctx.userId)
        .maybeSingle();
      if (dep) {
        depositStatus = dep.status;
        depositAmount = dep.amount;
      }
    }
  }

  return {
    authenticated: true,
    balance: ctx.profile.balance,
    depositStatus,
    depositAmount,
    bankInfo: settings.bank_info.enabled ? settings.bank_info : null,
    depositMinVnd: settings.deposit_min_vnd,
  };
}

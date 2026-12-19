"use server";

import { z } from "zod";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { getOptionalAuthContextFast } from "@/lib/auth/optional-auth";
import { finalizeCheckoutSideEffects } from "@/lib/orders/post-checkout";
import { isBankWebhookConfigured } from "@/lib/payments/bank-webhook";
import { getLiveSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/types";
import { parseServiceFields } from "@/lib/utils/credential-format";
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
import { validateCheckoutIntentServiceInputs } from "@/lib/validation/checkout-intent-server";
import { validateServiceInputsForProduct } from "@/lib/validation/service-inputs";
import type { BankInfoSettings } from "@/lib/validation/settings";

const purchaseProductWithPriceLockSchema = purchaseProductSchema.extend({
  expectedTotalAmount: z
    .number()
    .int()
    .min(0)
    .max(10_000_000_000_000)
    .nullable()
    .optional(),
});

export type PurchaseProductActionInput = PurchaseProductInput & {
  productSlug?: string;
  expectedTotalAmount?: number | null;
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

  const parsed = purchaseProductWithPriceLockSchema.safeParse(input);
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

  const hasServiceInputs = Boolean(
    parsed.data.serviceInputs &&
      Object.keys(parsed.data.serviceInputs).length > 0
  );
  const hasExpectedAmount =
    typeof parsed.data.expectedTotalAmount === "number" &&
    Number.isFinite(parsed.data.expectedTotalAmount);

  const rpcArgs: {
    p_product_id: string;
    p_quantity: number;
    p_idempotency_key: string;
    p_customer_note?: string;
    p_coupon_code?: string | null;
    p_service_inputs?: Json;
    p_expected_total_amount?: number | null;
  } = {
    p_product_id: parsed.data.productId,
    p_quantity: parsed.data.quantity,
    p_idempotency_key: parsed.data.idempotencyKey,
  };

  if (parsed.data.customerNote) {
    rpcArgs.p_customer_note = parsed.data.customerNote;
  }
  if (parsed.data.couponCode) {
    rpcArgs.p_coupon_code = parsed.data.couponCode;
  }
  if (hasServiceInputs) {
    rpcArgs.p_service_inputs = parsed.data.serviceInputs as Json;
  }
  if (hasExpectedAmount) {
    rpcArgs.p_expected_total_amount = parsed.data.expectedTotalAmount;
  }

  if (typeof supabase.from === "function") {
    const { data: prodMeta } = await supabase
      .from("products_public")
      .select("id, product_mode, service_fields")
      .eq("id", parsed.data.productId)
      .maybeSingle();

    if (prodMeta?.product_mode === "service") {
      const fields = parseServiceFields(prodMeta.service_fields);
      if (fields.length > 0) {
        const validation = validateServiceInputsForProduct(
          fields,
          parsed.data.serviceInputs
        );
        if (!validation.ok) {
          return {
            ok: false,
            error:
              validation.firstError ??
              "Vui lòng kiểm tra lại thông tin dịch vụ bắt buộc.",
          };
        }
      }
    }
  }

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

  const finalStatus = parsedRpc.data.status;
  const finalIsPreorder = parsedRpc.data.is_preorder ?? false;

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
    orderIds: [parsedRpc.data.order_id],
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
  bonusBalance: number;
  depositStatus: string | null;
  depositAmount: number | null;
  userConfirmedAt: string | null;
  fulfilledOrderId: string | null;
  fulfilledOrderCode: string | null;
  fulfilledBatchCode: string | null;
  bankInfo: BankInfoSettings | null;
  depositMinVnd: number;
  bankWebhookConfigured: boolean;
}

export async function pollCheckoutWalletStatusAction(
  depositId?: string
): Promise<CheckoutWalletPollResult> {
  const [ctx, settings] = await Promise.all([
    getOptionalAuthContextFast(),
    getLiveSiteSettings(),
  ]);

  const rlKey = ctx
    ? `poll-wallet:uid:${ctx.userId}`
    : `poll-wallet:ip:${await getClientIp()}`;
  const rl = await checkRateLimit("status", rlKey);
  const bankWebhookOn = isBankWebhookConfigured();

  if (!ctx) {
    return {
      authenticated: false,
      balance: 0,
      bonusBalance: 0,
      depositStatus: null,
      depositAmount: null,
      userConfirmedAt: null,
      fulfilledOrderId: null,
      fulfilledOrderCode: null,
      fulfilledBatchCode: null,
      bankInfo: null,
      depositMinVnd: settings.deposit_min_vnd,
      bankWebhookConfigured: bankWebhookOn,
    };
  }

  let depositStatus: string | null = null;
  let depositAmount: number | null = null;
  let userConfirmedAt: string | null = null;
  let fulfilledOrderId: string | null = null;
  let fulfilledOrderCode: string | null = null;
  let fulfilledBatchCode: string | null = null;

  if (rl.allowed && depositId && /^[0-9a-f-]{36}$/i.test(depositId)) {
    const supabase = await tryCreateClient();
    if (supabase) {
      const { data: dep } = await supabase
        .from("deposits")
        .select(
          "status, amount, user_confirmed_at, fulfilled_order_id, fulfilled_batch_code"
        )
        .eq("id", depositId)
        .eq("user_id", ctx.userId)
        .maybeSingle();
      if (dep) {
        depositStatus = dep.status;
        depositAmount = dep.amount;
        userConfirmedAt = dep.user_confirmed_at ?? null;
        fulfilledOrderId = dep.fulfilled_order_id ?? null;
        fulfilledBatchCode = dep.fulfilled_batch_code ?? null;
        if (fulfilledOrderId) {
          const { data: ord } = await supabase
            .from("orders")
            .select("order_code")
            .eq("id", fulfilledOrderId)
            .eq("user_id", ctx.userId)
            .maybeSingle();
          fulfilledOrderCode = ord?.order_code ?? null;
        }
      }
    }
  }

  return {
    authenticated: true,
    balance: ctx.profile.balance,
    bonusBalance: ctx.profile.bonus_balance ?? 0,
    depositStatus,
    depositAmount,
    userConfirmedAt,
    fulfilledOrderId,
    fulfilledOrderCode,
    fulfilledBatchCode,
    bankInfo: settings.bank_info.enabled ? settings.bank_info : null,
    depositMinVnd: settings.deposit_min_vnd,
    bankWebhookConfigured: bankWebhookOn,
  };
}

export async function updatePendingDepositCheckoutIntentAction(
  depositId: string,
  checkoutIntent: Json | null
): Promise<{ ok: boolean; error?: string }> {
  const parsedId = z.string().uuid().safeParse(depositId);
  if (!parsedId.success) {
    return { ok: false, error: "Mã giao dịch nạp chờ không hợp lệ." };
  }

  if (checkoutIntent !== null) {
    if (typeof checkoutIntent !== "object" || Array.isArray(checkoutIntent)) {
      return { ok: false, error: "Dữ liệu đơn hàng đính kèm không hợp lệ." };
    }
    if (JSON.stringify(checkoutIntent).length > 8192) {
      return { ok: false, error: "Dữ liệu đơn hàng đính kèm vượt quá giới hạn." };
    }
  }

  let userId: string;
  try {
    const ctx = await requireUser();
    userId = ctx.userId;
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, error: err.message };
    }
    return { ok: false, error: "Vui lòng đăng nhập để đồng bộ đơn nạp." };
  }

  const rl = await checkRateLimit("status", `sync-intent:uid:${userId}`);
  if (!rl.allowed) {
    return {
      ok: false,
      error: "Bạn cập nhật thông tin quá nhanh. Vui lòng thử lại sau giây lát.",
    };
  }

  const supabase = await tryCreateClient();
  if (!supabase) {
    return { ok: false, error: "Chưa cấu hình máy chủ dữ liệu." };
  }

  if (checkoutIntent !== null) {
    const intentValidation = await validateCheckoutIntentServiceInputs(
      supabase,
      checkoutIntent
    );
    if (!intentValidation.ok) {
      return { ok: false, error: intentValidation.error };
    }
  }

  const { error } = await supabase.rpc(
    "update_pending_deposit_checkout_intent",
    {
      p_deposit_id: parsedId.data,
      p_checkout_intent: checkoutIntent,
    }
  );

  if (error) {
    return { ok: false, error: mapRpcErrorToVietnamese(error) };
  }

  return { ok: true };
}

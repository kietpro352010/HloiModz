"use server";

import { revalidatePath } from "next/cache";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { getOptionalAuthContextFast } from "@/lib/auth/optional-auth";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/types";
import { runAfterResponse } from "@/lib/utils/after-response";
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

function safeRevalidatePath(targetPath: string): void {
  try {
    revalidatePath(targetPath);
  } catch {
    // Ignore outside Next.js request context (e.g. unit test execution)
  }
}

async function safeInvalidateCatalogCache(): Promise<void> {
  try {
    const { invalidateCatalogCache } = await import("@/lib/catalog/store-catalog");
    invalidateCatalogCache();
  } catch {
    // Ignore outside Next.js cache context (e.g. unit test execution with partial next/cache mock)
  }
}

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

  if (!parsedRpc.data.idempotent) {
    runAfterResponse(async () => {
      await dispatchAdminAlert({
        kind: "order",
        title: `Đơn hàng mới ${parsedRpc.data.order_code}`,
        lines: [
          `Số lượng: x${parsedRpc.data.quantity} • Tổng tiền: ${parsedRpc.data.total_amount.toLocaleString("vi-VN")} ₫`,
          `Trạng thái: ${parsedRpc.data.status}${parsedRpc.data.is_preorder ? " (Đặt trước)" : ""}`,
        ],
      });

      if (typeof supabase.from === "function") {
        const { data: prod } = await supabase
          .from("products_public")
          .select("name, product_mode, available_keys, low_stock_threshold")
          .eq("id", parsed.data.productId)
          .maybeSingle();

        if (
          prod &&
          prod.product_mode === "paid_auto" &&
          prod.low_stock_threshold > 0 &&
          prod.available_keys <= prod.low_stock_threshold
        ) {
          await dispatchAdminAlert({
            kind: "low_stock",
            title: `Cảnh báo sắp hết hàng: ${prod.name}`,
            lines: [
              `Tồn kho còn: ${prod.available_keys} key (ngưỡng <= ${prod.low_stock_threshold}).`,
            ],
          });
        }
      }
    });
  }

  await safeInvalidateCatalogCache();
  safeRevalidatePath("/");
  safeRevalidatePath("/orders");
  safeRevalidatePath("/library");
  safeRevalidatePath("/store");
  safeRevalidatePath("/status");
  safeRevalidatePath("/transactions");

  const slug = input.productSlug?.trim();
  if (slug && /^[a-z0-9-]+$/i.test(slug)) {
    safeRevalidatePath(`/store/${slug}`);
  }

  return {
    ok: true,
    data: {
      orderId: parsedRpc.data.order_id,
      orderCode: parsedRpc.data.order_code,
      status: parsedRpc.data.status,
      quantity: parsedRpc.data.quantity,
      unitPrice: parsedRpc.data.unit_price,
      subtotalAmount: parsedRpc.data.subtotal_amount ?? parsedRpc.data.total_amount,
      discountAmount: parsedRpc.data.discount_amount ?? 0,
      couponCode: parsedRpc.data.coupon_code ?? null,
      totalAmount: parsedRpc.data.total_amount,
      balanceAfter: parsedRpc.data.balance_after,
      isPreorder: parsedRpc.data.is_preorder ?? false,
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

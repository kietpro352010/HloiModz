"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { getOptionalAuthContextFast } from "@/lib/auth/optional-auth";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Json, PublicHintCoupon } from "@/lib/supabase/types";
import { runAfterResponse } from "@/lib/utils/after-response";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { checkRateLimit, getClientIp } from "@/lib/utils/rate-limit";
import { escapeIlikePattern } from "@/lib/utils/store-search";
import {
  checkoutCartRpcResultSchema,
  checkoutCartSchema,
  type CheckoutCartActionResult,
  type CouponPreviewActionResult,
} from "@/lib/validation/order";

export interface CartViewerContext {
  authenticated: boolean;
  balance: number;
  username: string | null;
  publicCoupons: PublicHintCoupon[];
}

export async function getCartViewerContextAction(): Promise<CartViewerContext> {
  const admin = tryCreateAdminClient();

  const fetchPublicCoupons = async (): Promise<PublicHintCoupon[]> => {
    const client = admin ?? (await tryCreateClient());
    if (!client) return [];
    try {
      const { data } = await client.rpc("get_public_hint_coupons", {
        p_product_id: null,
      });
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  };

  const [ctx, publicCoupons] = await Promise.all([
    getOptionalAuthContextFast(),
    fetchPublicCoupons(),
  ]);

  return {
    authenticated: Boolean(ctx),
    balance: ctx?.profile.balance ?? 0,
    username: ctx?.username ?? null,
    publicCoupons,
  };
}

const previewCartCouponSchema = z.object({
  couponCode: z.string().trim().min(1, "Vui lòng nhập mã giảm giá.").max(40),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().min(1).max(10),
      })
    )
    .min(1, "Giỏ hàng trống.")
    .max(10),
});

export async function previewCartCouponAction(input: {
  couponCode: string;
  items: { productId: string; quantity: number }[];
}): Promise<CouponPreviewActionResult> {
  const parsed = previewCartCouponSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Mã giảm giá không hợp lệ.",
    };
  }

  const ctx = await getOptionalAuthContextFast();
  const rlKey = ctx
    ? `cart:uid:${ctx.userId}`
    : `cart:ip:${await getClientIp()}`;
  const rateLimit = await checkRateLimit("coupon", rlKey);
  if (!rateLimit.allowed) {
    return {
      ok: false,
      error: "Bạn thử mã giảm giá quá nhanh. Vui lòng chờ 1 phút.",
    };
  }

  const admin = tryCreateAdminClient();
  if (!admin) {
    return {
      ok: false,
      error: "Chưa cấu hình máy chủ dữ liệu để kiểm tra mã giảm giá.",
    };
  }

  const cleanCode = parsed.data.couponCode.toUpperCase();
  const escapedCode = escapeIlikePattern(cleanCode);
  const productIds = Array.from(new Set(parsed.data.items.map((i) => i.productId)));

  const [{ data: coupon }, { data: products }] = await Promise.all([
    admin
      .from("coupons")
      .select("*")
      .ilike("code", escapedCode)
      .maybeSingle(),
    admin
      .from("products_public")
      .select(
        "id, price, flash_sale_price, flash_sale_ends_at, volume_tiers, is_visible, is_on_sale, operational_status, product_mode"
      )
      .in("id", productIds),
  ]);

  if (!coupon || coupon.code.trim().toUpperCase() !== cleanCode || !coupon.is_active) {
    return { ok: false, error: mapRpcErrorToVietnamese("COUPON_INVALID") };
  }

  const nowMs = Date.now();
  if (coupon.starts_at && nowMs < Date.parse(coupon.starts_at)) {
    return { ok: false, error: mapRpcErrorToVietnamese("COUPON_NOT_STARTED") };
  }
  if (coupon.expires_at && nowMs > Date.parse(coupon.expires_at)) {
    return { ok: false, error: mapRpcErrorToVietnamese("COUPON_EXPIRED") };
  }
  if (coupon.max_uses !== null && coupon.used_count >= coupon.max_uses) {
    return {
      ok: false,
      error: mapRpcErrorToVietnamese("COUPON_USAGE_LIMIT_REACHED"),
    };
  }

  const productMap = new Map((products ?? []).map((p) => [p.id, p]));
  let totalSubtotal = 0;
  let eligibleSubtotal = 0;
  let matchingCount = 0;

  for (const item of parsed.data.items) {
    const prod = productMap.get(item.productId);
    if (
      !prod ||
      prod.is_visible === false ||
      prod.is_on_sale === false ||
      prod.operational_status === "maintenance" ||
      prod.product_mode === "free_link" ||
      prod.product_mode === "free_direct"
    ) {
      continue;
    }
    const resolved = resolveEffectiveUnitPriceClient(prod, item.quantity, nowMs);
    const sub = resolved.unitPrice * item.quantity;
    totalSubtotal += sub;
    if (coupon.product_id === null || coupon.product_id === item.productId) {
      eligibleSubtotal += sub;
      matchingCount += 1;
    }
  }

  if (coupon.product_id !== null && matchingCount === 0) {
    return {
      ok: false,
      error: mapRpcErrorToVietnamese("COUPON_WRONG_PRODUCT"),
    };
  }

  if (eligibleSubtotal < coupon.min_order_amount) {
    return {
      ok: false,
      error: mapRpcErrorToVietnamese("COUPON_MIN_ORDER_NOT_MET"),
    };
  }

  if (ctx) {
    const { count } = await admin
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("user_id", ctx.userId)
      .eq("coupon_id", coupon.id)
      .neq("status", "refunded");

    if ((count ?? 0) >= coupon.max_uses_per_user) {
      return {
        ok: false,
        error: mapRpcErrorToVietnamese("COUPON_USER_LIMIT_REACHED"),
      };
    }
  }

  let rawDiscount =
    coupon.discount_type === "percent"
      ? Math.floor((eligibleSubtotal * coupon.discount_value) / 100)
      : coupon.discount_value;

  if (
    coupon.discount_type === "percent" &&
    coupon.max_discount_amount !== null &&
    rawDiscount > coupon.max_discount_amount
  ) {
    rawDiscount = coupon.max_discount_amount;
  }

  const discountAmount = Math.min(eligibleSubtotal, Math.max(0, rawDiscount));

  return {
    ok: true,
    data: {
      couponId: coupon.id,
      code: coupon.code.trim().toUpperCase(),
      title: coupon.title,
      discountType: coupon.discount_type,
      discountValue: coupon.discount_value,
      maxDiscountAmount: coupon.max_discount_amount,
      subtotalAmount: totalSubtotal,
      discountAmount,
      finalAmount: Math.max(0, totalSubtotal - discountAmount),
    },
  };
}

export async function checkoutCartAction(
  input: z.input<typeof checkoutCartSchema>
): Promise<CheckoutCartActionResult> {
  let userId: string;
  try {
    const ctx = await requireUser();
    userId = ctx.userId;
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, error: err.message };
    }
    return { ok: false, error: "Vui lòng đăng nhập để thanh toán giỏ hàng." };
  }

  const rateLimit = await checkRateLimit("purchase", `cart:${userId}`);
  if (!rateLimit.allowed) {
    return {
      ok: false,
      error: "Bạn thao tác thanh toán quá nhanh. Vui lòng thử lại sau ít phút.",
    };
  }

  const parsed = checkoutCartSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Dữ liệu giỏ hàng không hợp lệ.",
    };
  }

  const supabase = await tryCreateClient();
  if (!supabase) {
    return {
      ok: false,
      error: "Chưa cấu hình Supabase. Không thể thực hiện thanh toán lúc này.",
    };
  }

  const payloadItems = parsed.data.items.map((item) => ({
    product_id: item.productId,
    quantity: item.quantity,
    customer_note: item.customerNote,
    service_inputs: item.serviceInputs,
  }));

  const { data, error } = await supabase.rpc("checkout_cart", {
    p_items: payloadItems as Json,
    p_idempotency_key: parsed.data.idempotencyKey,
    p_coupon_code: parsed.data.couponCode ?? null,
  });

  if (error) {
    return { ok: false, error: mapRpcErrorToVietnamese(error) };
  }

  const parsedRpc = checkoutCartRpcResultSchema.safeParse(data);
  if (!parsedRpc.success) {
    return {
      ok: false,
      error: "Phản hồi thanh toán giỏ hàng không hợp lệ. Vui lòng kiểm tra Đơn hàng.",
    };
  }

  if (!parsedRpc.data.idempotent) {
    runAfterResponse(() =>
      dispatchAdminAlert({
        kind: "order",
        title: `Đơn giỏ hàng mới ${parsedRpc.data.batch_code} (${parsedRpc.data.orders.length} món)`,
        lines: [
          `Tổng thanh toán: ${parsedRpc.data.total_amount.toLocaleString("vi-VN")} ₫`,
          ...parsedRpc.data.orders
            .slice(0, 5)
            .map(
              (o) =>
                `• ${o.order_code}: ${o.product_name} (x${o.quantity}) — ${o.status}`
            ),
        ],
      })
    );
  }

  try {
    const { invalidateCatalogCache } = await import("@/lib/catalog/store-catalog");
    invalidateCatalogCache();
    revalidatePath("/orders");
    revalidatePath("/library");
    revalidatePath("/store");
    revalidatePath("/status");
    revalidatePath("/transactions");
  } catch {
    // Ignore outside request context
  }

  return {
    ok: true,
    data: {
      batchCode: parsedRpc.data.batch_code,
      couponCode: parsedRpc.data.coupon_code ?? null,
      orders: parsedRpc.data.orders.map((o) => ({
        orderId: o.order_id,
        orderCode: o.order_code,
        productId: o.product_id,
        productName: o.product_name,
        status: o.status,
        quantity: o.quantity,
        unitPrice: o.unit_price,
        subtotalAmount: o.subtotal_amount,
        discountAmount: o.discount_amount,
        totalAmount: o.total_amount,
        isPreorder: o.is_preorder,
        slaDeadlineAt: o.sla_deadline_at ?? null,
      })),
      subtotalAmount: parsedRpc.data.subtotal_amount,
      discountAmount: parsedRpc.data.discount_amount,
      totalAmount: parsedRpc.data.total_amount,
      balanceAfter: parsedRpc.data.balance_after,
      idempotent: parsedRpc.data.idempotent,
    },
  };
}

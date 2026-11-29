"use server";

import { revalidatePath } from "next/cache";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import {
  purchaseProductSchema,
  purchaseRpcResultSchema,
  type PurchaseActionResult,
  type PurchaseProductInput,
} from "@/lib/validation/order";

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

  const rpcArgs = parsed.data.customerNote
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

  await safeInvalidateCatalogCache();
  safeRevalidatePath("/orders");
  safeRevalidatePath("/store");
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
      totalAmount: parsedRpc.data.total_amount,
      balanceAfter: parsedRpc.data.balance_after,
      idempotent: parsedRpc.data.idempotent,
    },
  };
}

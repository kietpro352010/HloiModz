"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import { tryCreateClient } from "@/lib/supabase/server";
import { runAfterResponse } from "@/lib/utils/after-response";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { checkRateLimit } from "@/lib/utils/rate-limit";

const uuidSchema = z.string().trim().uuid("Mã định danh không hợp lệ.");

export interface CancelOverdueOrderResult {
  ok: boolean;
  message: string;
  refundedAmount?: number;
  balanceAfter?: number;
}

export interface ResetOrderKeyHwidResult {
  ok: boolean;
  message: string;
  resetCount?: number;
  nextResetAvailableAt?: string | null;
}

async function safeInvalidateCatalogCache(): Promise<void> {
  try {
    const { invalidateCatalogCache } = await import("@/lib/catalog/store-catalog");
    invalidateCatalogCache();
  } catch {
    // Ignore outside Next.js cache context
  }
}

export async function cancelOverdueServiceOrderAction(
  orderId: string
): Promise<CancelOverdueOrderResult> {
  try {
    const ctx = await requireUser();

    const rl = await checkRateLimit("purchase", `cancel-overdue:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message:
          "Bạn thao tác hủy đơn quá hạn quá nhanh. Vui lòng thử lại sau ít phút.",
      };
    }

    const parsedId = uuidSchema.safeParse(orderId);
    if (!parsedId.success) {
      return {
        ok: false,
        message: "Mã đơn hàng không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return {
        ok: false,
        message: "Chưa cấu hình kết nối Supabase.",
      };
    }

    const { data, error } = await supabase.rpc(
      "cancel_overdue_service_order",
      {
        p_order_id: parsedId.data,
      }
    );

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    const rec =
      data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : {};
    const orderCode =
      typeof rec.order_code === "string" ? rec.order_code : parsedId.data;
    const refundedAmount =
      typeof rec.refunded_amount === "number" ? rec.refunded_amount : 0;
    const balanceAfter =
      typeof rec.balance_after === "number" ? rec.balance_after : undefined;

    runAfterResponse(() =>
      dispatchAdminAlert({
        kind: "order",
        title: `Khách tự hủy đơn quá hạn SLA: ${orderCode}`,
        lines: [
          `Hệ thống đã hoàn 100% (${refundedAmount.toLocaleString("vi-VN")} ₫) về Ví khách hàng.`,
        ],
      })
    );

    await safeInvalidateCatalogCache();

    try {
      revalidatePath("/orders");
      revalidatePath(`/orders/${orderCode}`);
      revalidatePath("/library");
      revalidatePath("/transactions");
      revalidatePath("/deposit");
      revalidatePath("/account");
      revalidatePath("/admin/orders");
      revalidatePath("/admin");
      revalidatePath("/admin/users");
      revalidatePath("/admin/transactions");
      revalidatePath("/store");
      revalidatePath("/");
    } catch {
      // Ignore outside request context
    }

    return {
      ok: true,
      message: `Đã hủy đơn ${orderCode} do quá hạn SLA và hoàn ${refundedAmount.toLocaleString("vi-VN")} ₫ về Ví.`,
      refundedAmount,
      balanceAfter,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Đã xảy ra lỗi hệ thống khi hủy đơn quá hạn SLA.",
    };
  }
}

export async function resetOrderKeyHwidAction(input: {
  orderId: string;
  keyId: string;
  orderCode?: string;
}): Promise<ResetOrderKeyHwidResult> {
  try {
    const ctx = await requireUser();

    const rl = await checkRateLimit("purchase", `hwid-reset:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Bạn thao tác đặt lại HWID quá nhanh. Vui lòng thử lại sau ít phút.",
      };
    }

    const parsedOrderId = uuidSchema.safeParse(input.orderId);
    const parsedKeyId = uuidSchema.safeParse(input.keyId);
    if (!parsedOrderId.success || !parsedKeyId.success) {
      return {
        ok: false,
        message: "Thông tin mã đơn hàng hoặc mã Key không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return {
        ok: false,
        message: "Chưa cấu hình kết nối Supabase.",
      };
    }

    const { data, error } = await supabase.rpc("member_reset_order_key_hwid", {
      p_order_id: parsedOrderId.data,
      p_key_id: parsedKeyId.data,
    });

    if (error) {
      const errText =
        typeof error.message === "string" ? error.message : String(error);
      if (errText.includes("HWID_RESET_COOLDOWN")) {
        return {
          ok: false,
          message:
            "Mỗi Key chỉ được tự đặt lại thiết bị (HWID) 1 lần mỗi 7 ngày. Nếu cần hỗ trợ khẩn cấp, hãy bấm Báo lỗi bảo hành cạnh Key này.",
        };
      }
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    const rec =
      data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : {};
    const resetCount =
      typeof rec.hwid_reset_count === "number"
        ? rec.hwid_reset_count
        : undefined;
    const nextResetAvailableAt =
      typeof rec.next_reset_available_at === "string"
        ? rec.next_reset_available_at
        : null;

    try {
      revalidatePath("/orders");
      if (input.orderCode) {
        revalidatePath(`/orders/${input.orderCode}`);
      }
    } catch {
      // Ignore outside Next.js request context
    }

    return {
      ok: true,
      resetCount,
      nextResetAvailableAt,
      message:
        "Đã gỡ khóa thiết bị (HWID) thành công! Bạn có thể đăng nhập Loader trên máy mới ngay bây giờ.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Đã xảy ra lỗi khi đặt lại khóa thiết bị (HWID).",
    };
  }
}

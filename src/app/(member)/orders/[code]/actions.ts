"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import { tryCreateClient } from "@/lib/supabase/server";
import { runAfterResponse } from "@/lib/utils/after-response";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";

const uuidSchema = z.string().trim().uuid("Mã đơn hàng không hợp lệ.");

export interface CancelOverdueOrderResult {
  ok: boolean;
  message: string;
  refundedAmount?: number;
  balanceAfter?: number;
}

export async function cancelOverdueServiceOrderAction(
  orderId: string
): Promise<CancelOverdueOrderResult> {
  try {
    await requireUser();

    const parsedId = uuidSchema.safeParse(orderId);
    if (!parsedId.success) {
      return {
        ok: false,
        message:
          parsedId.error.issues[0]?.message ?? "Mã đơn hàng không hợp lệ.",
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

    try {
      revalidatePath("/orders");
      revalidatePath(`/orders/${orderCode}`);
      revalidatePath("/library");
      revalidatePath("/transactions");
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

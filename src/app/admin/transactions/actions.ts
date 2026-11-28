"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAdminAuditLog } from "@/lib/admin/audit";
import { AuthorizationError, requirePermission } from "@/lib/auth/guards";
import { reconcileDepositRecord } from "@/lib/payments/zalopay";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";

export interface ReconcileDepositAdminResult {
  ok: boolean;
  message: string;
  outcomeAction?: string;
}

export async function reconcileSingleDepositAdminAction(
  depositId: string
): Promise<ReconcileDepositAdminResult> {
  try {
    const ctx = await requirePermission("manage_deposits");
    const validId = z.string().uuid("Mã giao dịch nạp tiền không hợp lệ.").safeParse(depositId);
    if (!validId.success) {
      return { ok: false, message: "Mã giao dịch nạp tiền không hợp lệ." };
    }

    const admin = tryCreateAdminClient();
    if (!admin) {
      return {
        ok: false,
        message: "Chưa cấu hình quyền dịch vụ máy chủ để thực hiện đối soát ZaloPay.",
      };
    }

    const { data: deposit, error: fetchError } = await admin
      .from("deposits")
      .select("*")
      .eq("id", validId.data)
      .maybeSingle();

    if (fetchError || !deposit) {
      return { ok: false, message: "Không tìm thấy giao dịch nạp tiền." };
    }

    const outcome = await reconcileDepositRecord(deposit, {
      admin,
      throttleMs: 0,
    });

    const supabase = await tryCreateClient();
    if (supabase) {
      await writeAdminAuditLog(supabase, {
        actorId: ctx.userId,
        action: "admin_reconcile_deposit",
        targetType: "deposit",
        targetId: deposit.id,
        oldData: {
          status: deposit.status,
          app_trans_id: deposit.app_trans_id,
        },
        newData: {
          status: outcome.deposit.status,
          outcome_action: outcome.action,
          queried: outcome.queried,
          credited: outcome.credited,
        },
        reason: "Đối soát thủ công từ trang quản trị",
      });
    }

    revalidatePath("/admin/transactions");
    revalidatePath("/admin");
    revalidatePath("/admin/users");
    revalidatePath("/deposit");
    revalidatePath("/transactions");

    const messageByAction: Record<typeof outcome.action, string> = {
      credited: `Đối soát thành công: đã cộng ${deposit.amount.toLocaleString("vi-VN")} ₫ vào ví.`,
      expired: "Giao dịch đã quá hạn và được chuyển sang trạng thái hết hạn (expired).",
      failed: "ZaloPay báo giao dịch thất bại (failed).",
      pending: outcome.queried
        ? "Đã truy vấn ZaloPay: giao dịch vẫn đang chờ thanh toán."
        : "ZaloPay chưa cấu hình khóa API; giao dịch giữ trạng thái chờ.",
      unchanged: "Giao dịch đã được xử lý trước đó.",
    };

    return {
      ok: true,
      outcomeAction: outcome.action,
      message: messageByAction[outcome.action],
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi đối soát giao dịch nạp tiền.",
    };
  }
}

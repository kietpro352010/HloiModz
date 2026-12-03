"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAdminAuditLog } from "@/lib/admin/audit";
import { AuthorizationError, requirePermission } from "@/lib/auth/guards";
import { reconcileDepositRecord } from "@/lib/payments/zalopay";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import {
  adminWithdrawalReviewSchema,
  approveManualDepositSchema,
  rejectManualDepositSchema,
  type AdminWithdrawalReviewInput,
  type ApproveManualDepositInput,
  type RejectManualDepositInput,
} from "@/lib/validation/admin";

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

    if (deposit.provider !== "zalopay") {
      return {
        ok: false,
        message:
          "Giao dịch chuyển khoản duyệt tay không sử dụng đối soát ZaloPay tự động.",
      };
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

export async function adminApproveManualDepositAction(
  input: ApproveManualDepositInput
): Promise<{ ok: boolean; message: string }> {
  try {
    await requirePermission("manage_deposits");
    const parsed = approveManualDepositSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ??
          "Dữ liệu duyệt nạp tiền không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { data, error } = await supabase.rpc(
      "admin_approve_manual_deposit",
      {
        p_deposit_id: parsed.data.depositId,
        p_note: parsed.data.note,
      }
    );

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    const payload = (data ?? {}) as {
      already_paid?: boolean;
      amount?: number;
    };
    const alreadyPaid = Boolean(payload.already_paid);
    const amount = Number(payload.amount ?? 0);

    revalidatePath("/admin/transactions");
    revalidatePath("/admin");
    revalidatePath("/admin/users");
    revalidatePath("/deposit");
    revalidatePath("/transactions");

    return {
      ok: true,
      message: alreadyPaid
        ? "Giao dịch nạp tiền này đã được xác nhận trước đó."
        : `Đã duyệt nạp tiền và cộng ${amount.toLocaleString("vi-VN")} ₫ vào ví thành viên.`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi duyệt yêu cầu nạp tiền.",
    };
  }
}

export async function adminRejectManualDepositAction(
  input: RejectManualDepositInput
): Promise<{ ok: boolean; message: string }> {
  try {
    await requirePermission("manage_deposits");
    const parsed = rejectManualDepositSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ??
          "Dữ liệu từ chối nạp tiền không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { error } = await supabase.rpc("admin_reject_manual_deposit", {
      p_deposit_id: parsed.data.depositId,
      p_reason: parsed.data.reason,
    });

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    // Fallback notification delivery when live DB hasn't yet run SQL migration 0018
    const adminClient = tryCreateAdminClient();
    if (adminClient) {
      const { data: depRow } = await adminClient
        .from("deposits")
        .select("user_id, amount, app_trans_id")
        .eq("id", parsed.data.depositId)
        .maybeSingle();

      if (depRow?.user_id) {
        const fiveSecondsAgo = new Date(Date.now() - 5_000).toISOString();
        const { count } = await adminClient
          .from("user_notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", depRow.user_id)
          .eq("kind", "deposit")
          .ilike("title", "%không được duyệt%")
          .gte("created_at", fiveSecondsAgo);

        if (!count || count === 0) {
          await adminClient.from("user_notifications").insert({
            user_id: depRow.user_id,
            kind: "deposit",
            title: `Yêu cầu nạp ${Number(depRow.amount ?? 0).toLocaleString("vi-VN")} ₫ không được duyệt`,
            body: `Lý do: ${parsed.data.reason.trim().slice(0, 180)}`,
            href: "/deposit",
          });
        }
      }
    }

    revalidatePath("/admin/transactions");
    revalidatePath("/admin");
    revalidatePath("/admin/users");
    revalidatePath("/deposit");
    revalidatePath("/transactions");

    return {
      ok: true,
      message: "Đã từ chối yêu cầu nạp tiền chuyển khoản.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi từ chối yêu cầu nạp tiền.",
    };
  }
}

export async function reviewWithdrawalRequestAction(
  input: AdminWithdrawalReviewInput
): Promise<{ ok: boolean; message: string }> {
  try {
    await requirePermission("manage_deposits");
    const parsed = adminWithdrawalReviewSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Dữ liệu xử lý rút tiền không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { error } = await supabase.rpc("admin_review_withdrawal_request", {
      p_request_id: parsed.data.requestId,
      p_action: parsed.data.action,
      p_admin_note: parsed.data.adminNote,
    });

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    revalidatePath("/admin/transactions");
    revalidatePath("/admin");
    revalidatePath("/admin/users");
    revalidatePath("/deposit");
    revalidatePath("/transactions");

    return {
      ok: true,
      message:
        parsed.data.action === "approve"
          ? "Đã xác nhận giải ngân yêu cầu rút tiền."
          : "Đã từ chối yêu cầu và hoàn trả số dư về ví thành viên.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi xử lý yêu cầu rút tiền.",
    };
  }
}

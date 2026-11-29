"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";

export interface CancelDepositActionResult {
  ok: boolean;
  message: string;
  deposit?: {
    id: string;
    app_trans_id: string;
    status: "cancelled";
  };
}

const depositIdSchema = z
  .string()
  .trim()
  .uuid("Mã giao dịch nạp tiền không hợp lệ.");

export async function cancelPendingDepositAction(
  depositId: string
): Promise<CancelDepositActionResult> {
  try {
    await requireUser();

    const parsedId = depositIdSchema.safeParse(depositId);
    if (!parsedId.success) {
      return {
        ok: false,
        message:
          parsedId.error.issues[0]?.message ?? "Mã giao dịch không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return {
        ok: false,
        message: "Chưa cấu hình kết nối Supabase.",
      };
    }

    const { data, error } = await supabase.rpc("cancel_my_pending_deposit", {
      p_deposit_id: parsedId.data,
    });

    if (error) {
      return {
        ok: false,
        message: mapRpcErrorToVietnamese(error),
      };
    }

    revalidatePath("/deposit");

    const record =
      data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : {};

    return {
      ok: true,
      message: "Đã hủy giao dịch nạp tiền đang chờ thanh toán.",
      deposit: {
        id: typeof record.id === "string" ? record.id : parsedId.data,
        app_trans_id:
          typeof record.app_trans_id === "string" ? record.app_trans_id : "",
        status: "cancelled",
      },
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return {
        ok: false,
        message: err.message,
      };
    }
    return {
      ok: false,
      message: "Đã xảy ra lỗi hệ thống khi hủy giao dịch chờ.",
    };
  }
}

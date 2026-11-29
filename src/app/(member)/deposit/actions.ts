"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Deposit, DepositStatus, Json } from "@/lib/supabase/types";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import { createDepositAmountSchema } from "@/lib/validation/payment";

export interface CancelDepositActionResult {
  ok: boolean;
  message: string;
  deposit?: {
    id: string;
    app_trans_id: string;
    status: "cancelled";
  };
}

export interface CreateManualDepositInput {
  amount: number;
  userNote?: string;
}

export interface CreateManualDepositActionResult {
  ok: boolean;
  message: string;
  deposit?: Deposit;
}

const VALID_DEPOSIT_STATUSES: readonly DepositStatus[] = [
  "pending",
  "paid",
  "expired",
  "failed",
  "cancelled",
];

function parseDepositFromRpc(raw: unknown): Deposit | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.user_id !== "string") {
    return null;
  }

  const rawStatus = typeof r.status === "string" ? r.status : "pending";
  const status: DepositStatus = (
    VALID_DEPOSIT_STATUSES as readonly string[]
  ).includes(rawStatus)
    ? (rawStatus as DepositStatus)
    : "pending";

  const strOrNull = (val: unknown): string | null =>
    typeof val === "string" ? val : null;

  return {
    id: r.id,
    user_id: r.user_id,
    provider: typeof r.provider === "string" ? r.provider : "manual_bank",
    amount: typeof r.amount === "number" ? r.amount : Number(r.amount ?? 0),
    status,
    app_trans_id: typeof r.app_trans_id === "string" ? r.app_trans_id : "",
    zp_trans_id: strOrNull(r.zp_trans_id),
    order_url: strOrNull(r.order_url),
    qr_code: strOrNull(r.qr_code),
    raw_callback: (r.raw_callback as Json | undefined) ?? null,
    error_note: strOrNull(r.error_note),
    transfer_note: strOrNull(r.transfer_note),
    user_note: strOrNull(r.user_note),
    reviewed_by: strOrNull(r.reviewed_by),
    reviewed_at: strOrNull(r.reviewed_at),
    expires_at:
      typeof r.expires_at === "string"
        ? r.expires_at
        : new Date().toISOString(),
    paid_at: strOrNull(r.paid_at),
    last_queried_at: strOrNull(r.last_queried_at),
    created_at:
      typeof r.created_at === "string"
        ? r.created_at
        : new Date().toISOString(),
    updated_at:
      typeof r.updated_at === "string"
        ? r.updated_at
        : new Date().toISOString(),
  };
}

const depositIdSchema = z
  .string()
  .trim()
  .uuid("Mã giao dịch nạp tiền không hợp lệ.");

export async function createManualDepositAction(
  input: CreateManualDepositInput
): Promise<CreateManualDepositActionResult> {
  try {
    const ctx = await requireUser();

    const rl = await checkRateLimit("deposit", ctx.userId);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Bạn thao tác nạp tiền quá nhanh. Vui lòng thử lại sau 1 phút.",
      };
    }

    const settings = await getSiteSettings();
    const requestSchema = z.object({
      amount: createDepositAmountSchema(
        settings.deposit_min_vnd,
        settings.deposit_max_vnd
      ),
      userNote: z
        .string()
        .trim()
        .max(300, "Ghi chú người chuyển tối đa 300 ký tự.")
        .optional()
        .default(""),
    });

    const parsed = requestSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ??
          "Thông tin yêu cầu nạp tiền không hợp lệ.",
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
      "create_manual_deposit_request",
      {
        p_amount: parsed.data.amount,
        p_user_note: parsed.data.userNote,
      }
    );

    if (error) {
      return {
        ok: false,
        message: mapRpcErrorToVietnamese(error),
      };
    }

    const deposit = parseDepositFromRpc(data);
    if (!deposit) {
      return {
        ok: false,
        message: "Không nhận được dữ liệu giao dịch hợp lệ từ máy chủ.",
      };
    }

    revalidatePath("/deposit");

    return {
      ok: true,
      message:
        "Đã tạo yêu cầu nạp tiền chuyển khoản. Vui lòng chuyển khoản đúng nội dung để Admin xác nhận cộng ví.",
      deposit,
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
      message: "Đã xảy ra lỗi hệ thống khi tạo yêu cầu nạp tiền.",
    };
  }
}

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

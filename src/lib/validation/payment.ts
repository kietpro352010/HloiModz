import { z } from "zod";
import type {
  DepositStatus,
  WalletTransactionType,
  WithdrawalStatus,
} from "@/lib/supabase/types";

export const DEPOSIT_TTL_MINUTES = 15;
export const DEPOSIT_EXPIRY_GRACE_MINUTES = 5;
export const MAX_PENDING_DEPOSITS_PER_USER = 3;

export const WALLET_TRANSACTION_TYPES = [
  "deposit",
  "purchase",
  "refund",
  "admin_credit",
  "admin_debit",
  "withdrawal",
  "withdrawal_refund",
] as const satisfies readonly WalletTransactionType[];

export const WALLET_TRANSACTION_TYPE_LABELS: Record<
  WalletTransactionType,
  string
> = {
  deposit: "Nạp tiền vào ví",
  purchase: "Mua sản phẩm",
  refund: "Hoàn tiền",
  admin_credit: "Admin cộng tiền",
  admin_debit: "Admin trừ tiền",
  withdrawal: "Rút tiền (Tạm giữ)",
  withdrawal_refund: "Hoàn tiền rút ví",
};

export const WITHDRAWAL_STATUS_LABELS: Record<WithdrawalStatus, string> = {
  pending: "Chờ chuyển khoản",
  completed: "Đã chuyển tiền",
  rejected: "Từ chối (Đã hoàn ví)",
  cancelled: "Đã hủy (Đã hoàn ví)",
};

export const DEPOSIT_STATUS_LABELS: Record<DepositStatus, string> = {
  pending: "Chờ thanh toán",
  paid: "Đã thanh toán",
  expired: "Đã hết hạn",
  failed: "Bị từ chối",
  cancelled: "Đã hủy",
};

export const DEPOSIT_STEP_VND = 10_000;

export function createDepositAmountSchema(minVnd: number, maxVnd: number) {
  const safeMin = Math.max(
    DEPOSIT_STEP_VND,
    Math.ceil(minVnd / DEPOSIT_STEP_VND) * DEPOSIT_STEP_VND
  );
  const safeMax = Math.max(safeMin, Math.floor(maxVnd));

  return z
    .number({
      error: "Vui lòng nhập số tiền hợp lệ.",
    })
    .int("Số tiền nạp phải là số nguyên VND.")
    .min(
      safeMin,
      `Số tiền nạp tối thiểu là ${safeMin.toLocaleString("vi-VN")} ₫.`
    )
    .max(
      safeMax,
      `Số tiền nạp tối đa là ${safeMax.toLocaleString("vi-VN")} ₫.`
    )
    .refine(
      (value) => value % DEPOSIT_STEP_VND === 0,
      "Mệnh giá nạp vào ví phải chẵn hàng chục nghìn (10k, 20k, 50k, 100k...)."
    );
}

export function createDepositRequestSchema(minVnd: number, maxVnd: number) {
  return z.object({
    amount: createDepositAmountSchema(minVnd, maxVnd),
  });
}

export const depositStatusQuerySchema = z.object({
  depositId: z.string().trim().uuid("Mã giao dịch nạp tiền không hợp lệ."),
});

function isSafeHttpsUrlOrNull(value: string | null): boolean {
  if (value === null || value === "") return true;
  if (/[\u0000-\u001F\u007F\\]/.test(value)) return false;

  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export const profileUpdateSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập họ và tên.")
    .max(100, "Họ và tên tối đa 100 ký tự."),
  avatar_url: z
    .string()
    .trim()
    .max(500, "URL ảnh đại diện tối đa 500 ký tự.")
    .nullable()
    .optional()
    .transform((val) => (!val || val.length === 0 ? null : val))
    .refine(
      isSafeHttpsUrlOrNull,
      "URL ảnh đại diện phải bắt đầu bằng https:// hợp lệ."
    ),
});

export type ProfileUpdateInput = z.input<typeof profileUpdateSchema>;
export type ProfileUpdateOutput = z.output<typeof profileUpdateSchema>;

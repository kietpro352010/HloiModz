import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";
import { z } from "@/lib/validation/zod-config";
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

export const SCRATCH_CARD_CREDIT_PERCENT = 75;

export const SCRATCH_CARD_TELCOS = [
  { value: "VIETTEL", label: "Viettel" },
  { value: "MOBIFONE", label: "Mobifone" },
  { value: "VINAPHONE", label: "Vinaphone" },
  { value: "VIETNAMOBILE", label: "Vietnamobile" },
  { value: "ZING", label: "Zing" },
  { value: "GARENA", label: "Garena" },
  { value: "GATE", label: "Gate" },
  { value: "VCOIN", label: "Vcoin" },
] as const;

export type ScratchCardTelco = (typeof SCRATCH_CARD_TELCOS)[number]["value"];

export const SCRATCH_CARD_TELCO_VALUES = SCRATCH_CARD_TELCOS.map(
  (t) => t.value
) as readonly ScratchCardTelco[];

export const SCRATCH_CARD_VALUES = [
  10_000,
  20_000,
  30_000,
  50_000,
  100_000,
  200_000,
  300_000,
  500_000,
  1_000_000,
] as const;

export function calculateScratchCardCreditVnd(cardValue: number): number {
  if (!Number.isFinite(cardValue) || cardValue <= 0) return 0;
  return Math.floor((cardValue * SCRATCH_CARD_CREDIT_PERCENT) / 100);
}

/**
 * Rounds a wallet shortfall `y` UP to the nearest multiple of 10,000 VND (min 10,000 VND).
 * Example: 1 -> 10,000; 10,000 -> 10,000; 12,500 -> 20,000; 25,000 -> 30,000.
 */
export function roundUpShortfallToTenThousand(shortfallVnd: number): number {
  if (!Number.isFinite(shortfallVnd) || shortfallVnd <= 0) {
    return DEPOSIT_STEP_VND;
  }
  return Math.max(
    DEPOSIT_STEP_VND,
    Math.ceil(shortfallVnd / DEPOSIT_STEP_VND) * DEPOSIT_STEP_VND
  );
}

export const scratchCardDepositSchema = z.object({
  telco: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine(
      (v) => (SCRATCH_CARD_TELCO_VALUES as readonly string[]).includes(v),
      "Vui lòng chọn loại thẻ cào hợp lệ."
    ),
  cardValue: z
    .number({ error: "Vui lòng chọn mệnh giá thẻ." })
    .int("Mệnh giá thẻ không hợp lệ.")
    .refine(
      (v) => (SCRATCH_CARD_VALUES as readonly number[]).includes(v),
      "Mệnh giá thẻ cào không được hỗ trợ."
    ),
  serialNumber: z
    .string()
    .trim()
    .transform((v) => v.replace(/[^A-Za-z0-9]/g, "").toUpperCase())
    .refine(
      (v) => v.length >= 8 && v.length <= 24,
      "Số Seri thẻ phải gồm 8 đến 24 ký tự chữ/số."
    ),
  cardPin: z
    .string()
    .trim()
    .transform((v) => v.replace(/[^A-Za-z0-9]/g, "").toUpperCase())
    .refine(
      (v) => v.length >= 8 && v.length <= 24,
      "Mã thẻ cào phải gồm 8 đến 24 ký tự chữ/số."
    ),
  userNote: z
    .string()
    .trim()
    .max(300, "Ghi chú tối đa 300 ký tự.")
    .optional()
    .default(""),
});

export type ScratchCardDepositInput = z.input<typeof scratchCardDepositSchema>;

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
  return isSafePublicMediaUrl(value, { allowRootRelative: false });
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

import type {
  DepositStatus,
  WalletTransactionType,
  WithdrawalStatus,
} from "@/lib/supabase/types";

/**
 * Zero-Zod payment & wallet constants/helpers safe for Client Components.
 * Keeps Zod (~380 KB raw) completely out of Deposit, Member, and Admin client bundles.
 */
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

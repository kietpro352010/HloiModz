import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";
import { z } from "@/lib/validation/zod-config";
import {
  DEPOSIT_STEP_VND,
  SCRATCH_CARD_TELCO_VALUES,
  SCRATCH_CARD_VALUES,
} from "@/lib/constants/payment";

export {
  DEPOSIT_EXPIRY_GRACE_MINUTES,
  DEPOSIT_STATUS_LABELS,
  DEPOSIT_STEP_VND,
  DEPOSIT_TTL_MINUTES,
  MAX_PENDING_DEPOSITS_PER_USER,
  SCRATCH_CARD_CREDIT_PERCENT,
  SCRATCH_CARD_TELCOS,
  SCRATCH_CARD_TELCO_VALUES,
  SCRATCH_CARD_VALUES,
  WALLET_TRANSACTION_TYPES,
  WALLET_TRANSACTION_TYPE_LABELS,
  WITHDRAWAL_STATUS_LABELS,
  calculateScratchCardCreditVnd,
  roundUpShortfallToDepositStep,
  roundUpShortfallToTenThousand,
  type ScratchCardTelco,
} from "@/lib/constants/payment";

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
      "Số tiền nạp vào ví phải là bội số của 1.000 ₫ (ví dụ: 10.000 ₫, 20.000 ₫, 25.000 ₫...)."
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

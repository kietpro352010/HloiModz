export interface VietQrBankOption {
  code: string;
  label: string;
}

export const VIETQR_SUPPORTED_BANKS: readonly VietQrBankOption[] = [
  { code: "VCB", label: "Vietcombank (VCB)" },
  { code: "MB", label: "MB Bank — Quân Đội (MB)" },
  { code: "TCB", label: "Techcombank (TCB)" },
  { code: "ACB", label: "Á Châu (ACB)" },
  { code: "BIDV", label: "BIDV" },
  { code: "ICB", label: "VietinBank (ICB)" },
  { code: "VPB", label: "VPBank (VPB)" },
  { code: "TPB", label: "TPBank (TPB)" },
  { code: "STB", label: "Sacombank (STB)" },
  { code: "VIB", label: "VIB Quốc Tế (VIB)" },
  { code: "HDB", label: "HDBank (HDB)" },
  { code: "SHB", label: "SHB" },
  { code: "MSB", label: "Hàng Hải (MSB)" },
  { code: "OCB", label: "Phương Đông (OCB)" },
  { code: "VBA", label: "Agribank (VBA)" },
  { code: "EIB", label: "Eximbank (EIB)" },
  { code: "LPB", label: "LPBank / LienVietPostBank (LPB)" },
  { code: "SEAB", label: "SeABank (SEAB)" },
  { code: "CAKE", label: "Cake by VPBank (CAKE)" },
  { code: "TIMO", label: "Timo by BVBank (TIMO)" },
  { code: "NAB", label: "Nam A Bank (NAB)" },
  { code: "BAB", label: "Bắc Á Bank (BAB)" },
  { code: "PVCB", label: "PVcomBank (PVCB)" },
  { code: "VCCB", label: "BVBank / Bản Việt (VCCB)" },
  { code: "NCB", label: "NCB Quốc Dân (NCB)" },
  { code: "KLB", label: "KienlongBank (KLB)" },
  { code: "WVN", label: "Woori Bank Việt Nam (WVN)" },
] as const;

/**
 * Banks that require an Official Virtual Account (VA) on SePay (personal/HKD or all).
 * Source: developer.sepay.vn/vi/tien-ich-khac/tao-qr-code#yeu-cau-tai-khoan-ao-va
 */
export const SEPAY_VA_REQUIRED_BANKS = new Set(["OCB", "KLB", "MSB", "BIDV"]);

/**
 * Banks whose personal / household accounts require `SEVQR` in transfer memo (`des`)
 * so the bank pushes real-time notifications to SePay.
 */
export const SEPAY_SEVQR_BANKS = new Set(["ICB"]);

const SEPAY_BANK_SHORT_NAME_BY_CODE: Record<string, string> = {
  VCB: "Vietcombank",
  MB: "MBBank",
  TCB: "Techcombank",
  ACB: "ACB",
  BIDV: "BIDV",
  ICB: "VietinBank",
  VPB: "VPBank",
  TPB: "TPBank",
  STB: "Sacombank",
  VIB: "VIB",
  HDB: "HDBank",
  SHB: "SHB",
  MSB: "MSB",
  OCB: "OCB",
  VBA: "Agribank",
  EIB: "Eximbank",
  LPB: "LPBank",
  SEAB: "SeABank",
  CAKE: "CAKE",
  TIMO: "Timo",
  NAB: "NamABank",
  BAB: "BacABank",
  PVCB: "PVcomBank",
  VCCB: "BVBank",
  NCB: "NCB",
  KLB: "KienlongBank",
  WVN: "Woori",
};

const BANK_ALIAS_MAP: Record<string, string> = {
  vcb: "VCB",
  vietcombank: "VCB",
  ngoaithuong: "VCB",
  mb: "MB",
  mbbank: "MB",
  quandoi: "MB",
  tcb: "TCB",
  techcombank: "TCB",
  kythuong: "TCB",
  acb: "ACB",
  achau: "ACB",
  bidv: "BIDV",
  dautuvaphattrien: "BIDV",
  icb: "ICB",
  vietinbank: "ICB",
  congthuong: "ICB",
  ctg: "ICB",
  vpb: "VPB",
  vpbank: "VPB",
  thinhvuong: "VPB",
  tpb: "TPB",
  tpbank: "TPB",
  tienphong: "TPB",
  stb: "STB",
  sacombank: "STB",
  vib: "VIB",
  quocte: "VIB",
  hdb: "HDB",
  hdbank: "HDB",
  shb: "SHB",
  saigonhanoi: "SHB",
  msb: "MSB",
  maritimebank: "MSB",
  hanghai: "MSB",
  ocb: "OCB",
  phuongdong: "OCB",
  vba: "VBA",
  agribank: "VBA",
  nongnghiep: "VBA",
  eib: "EIB",
  eximbank: "EIB",
  xuatnhapkhau: "EIB",
  lpb: "LPB",
  lpbank: "LPB",
  lienviet: "LPB",
  lienvietpostbank: "LPB",
  locphat: "LPB",
  seab: "SEAB",
  seabank: "SEAB",
  dongnamA: "SEAB",
  dongnama: "SEAB",
  cake: "CAKE",
  cakebyvpbank: "CAKE",
  timo: "TIMO",
  timodigital: "TIMO",
  nab: "NAB",
  namabank: "NAB",
  nama: "NAB",
  bab: "BAB",
  bacabank: "BAB",
  baca: "BAB",
  pvcb: "PVCB",
  pvcombank: "PVCB",
  daichung: "PVCB",
  vccb: "VCCB",
  bvbank: "VCCB",
  banviet: "VCCB",
  ncb: "NCB",
  quocdan: "NCB",
  klb: "KLB",
  kienlongbank: "KLB",
  kienlong: "KLB",
  wvn: "WVN",
  woori: "WVN",
  wooribank: "WVN",
};

function normalizeBankToken(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function toAsciiClean(raw: string, maxLen: number): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, (ch) => (ch === "đ" ? "d" : "D"))
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

/**
 * Resolves a VietQR bank code either from an explicit `bankCode`
 * or by matching aliases inside a free-text `bankName`.
 */
const SORTED_BANK_ALIAS_ENTRIES = Object.entries(BANK_ALIAS_MAP).sort(
  (a, b) => b[0].length - a[0].length
);

export function resolveVietQrBankId(
  bankCode?: string | null,
  bankName?: string | null
): string | null {
  const explicit = bankCode?.trim().toUpperCase() ?? "";
  if (explicit) {
    const normalizedExplicit = normalizeBankToken(explicit);
    if (normalizedExplicit && BANK_ALIAS_MAP[normalizedExplicit]) {
      return BANK_ALIAS_MAP[normalizedExplicit];
    }
    if (/^[A-Z0-9]{2,12}$/.test(explicit)) {
      return explicit;
    }
  }

  const normalizedName = normalizeBankToken(bankName ?? "");
  if (!normalizedName) return null;

  if (BANK_ALIAS_MAP[normalizedName]) {
    return BANK_ALIAS_MAP[normalizedName];
  }

  for (const [alias, resolved] of SORTED_BANK_ALIAS_ENTRIES) {
    if (alias.length >= 3 && normalizedName.includes(alias)) {
      return resolved;
    }
  }

  return null;
}

export function resolveSePayBankShortName(
  bankCode?: string | null,
  bankName?: string | null
): string | null {
  const code = resolveVietQrBankId(bankCode, bankName);
  if (!code) return null;
  return SEPAY_BANK_SHORT_NAME_BY_CODE[code] ?? code;
}

export interface SePayBankQrConfigLike {
  bank_code?: string | null;
  bank_name?: string | null;
  account_number: string;
  account_holder?: string | null;
  qr_provider?: "sepay" | "vietqr" | null;
  va_account_number?: string | null;
  content_va_code?: string | null;
  require_sevqr_prefix?: boolean | null;
}

/**
 * Returns the account number that buyers should scan/transfer into:
 * uses Official VA (`va_account_number`) when configured, otherwise the main `account_number`.
 */
export function resolveEffectiveBankAccount(
  bankInfo: Pick<SePayBankQrConfigLike, "account_number" | "va_account_number">
): string {
  const va =
    bankInfo.va_account_number?.replace(/[\s-]+/g, "").trim().toUpperCase() ??
    "";
  if (va) return va;
  return bankInfo.account_number.replace(/[\s-]+/g, "").trim().toUpperCase();
}

/**
 * Builds the exact transfer memo (`des`) for both QR generation and copyable text:
 * - Prepends `SEVQR ` when required (VietinBank personal/HKD accounts on SePay)
 * - Prepends `TKP<vaCode> ` when Content VA is configured (and no Official VA overrides `acc`)
 * - Keeps the unique payment code right at the start so banks never truncate it.
 */
export function buildEffectiveTransferMemo(
  baseCode: string | null | undefined,
  bankInfo?: Pick<
    SePayBankQrConfigLike,
    "va_account_number" | "content_va_code" | "require_sevqr_prefix"
  > | null
): string {
  const cleanCode = (baseCode ?? "").trim();
  if (!cleanCode) return "";

  const prefixes: string[] = [];

  if (
    bankInfo?.require_sevqr_prefix &&
    !/^SEVQR\b/i.test(cleanCode)
  ) {
    prefixes.push("SEVQR");
  }

  const hasOfficialVa = Boolean(bankInfo?.va_account_number?.trim());
  const rawContentVa =
    bankInfo?.content_va_code?.replace(/[^A-Za-z0-9]/g, "").trim() ?? "";
  if (!hasOfficialVa && rawContentVa) {
    const tkpToken = /^TKP/i.test(rawContentVa)
      ? rawContentVa.toUpperCase()
      : `TKP${rawContentVa.toUpperCase()}`;
    if (!cleanCode.toUpperCase().includes(tkpToken)) {
      prefixes.push(tkpToken);
    }
  }

  return prefixes.length > 0 ? `${prefixes.join(" ")} ${cleanCode}` : cleanCode;
}

export interface BuildVietQrInput {
  bankCode?: string | null;
  bankName?: string | null;
  accountNumber: string;
  accountHolder?: string | null;
  amount?: number | null;
  transferNote?: string | null;
  template?: "compact" | "qronly" | "standee" | "";
  storeName?: string | null;
}

/**
 * Builds a VietQR QuickLink PNG URL (`img.vietqr.io`) with pre-filled amount, transfer note, and account holder.
 * Returns null when the bank identifier or account number is missing/invalid.
 */
export function buildVietQrImageUrl(input: BuildVietQrInput): string | null {
  const bankId = resolveVietQrBankId(input.bankCode, input.bankName);
  if (!bankId) return null;

  const cleanAccount = input.accountNumber
    .replace(/[\s-]+/g, "")
    .trim()
    .toUpperCase();
  if (!/^[A-Za-z0-9]{4,30}$/.test(cleanAccount)) {
    return null;
  }

  const params = new URLSearchParams();

  if (
    typeof input.amount === "number" &&
    Number.isFinite(input.amount) &&
    Number.isInteger(input.amount) &&
    input.amount > 0
  ) {
    params.set("amount", String(input.amount));
  }

  const cleanNote = input.transferNote?.trim();
  if (cleanNote) {
    params.set("addInfo", cleanNote.slice(0, 80));
  }

  const cleanHolder = input.accountHolder?.trim();
  if (cleanHolder) {
    params.set("accountName", cleanHolder.slice(0, 100));
  }

  const query = params.toString();
  const baseUrl = `https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(cleanAccount)}-compact2.png`;
  return query ? `${baseUrl}?${query}` : baseUrl;
}

/**
 * Builds an official SePay dynamic VietQR image URL (`https://vietqr.app/img`).
 * Spec: https://developer.sepay.vn/vi/tien-ich-khac/tao-qr-code#cau-truc-link-nhung
 */
export function buildSePayQrImageUrl(input: BuildVietQrInput): string | null {
  const bankShortName = resolveSePayBankShortName(input.bankCode, input.bankName);
  if (!bankShortName) return null;

  const cleanAccount = input.accountNumber
    .replace(/[\s-]+/g, "")
    .trim()
    .toUpperCase();
  if (!/^[A-Za-z0-9]{4,30}$/.test(cleanAccount)) {
    return null;
  }

  const params = new URLSearchParams();
  params.set("acc", cleanAccount);
  params.set("bank", bankShortName);

  if (
    typeof input.amount === "number" &&
    Number.isFinite(input.amount) &&
    Number.isInteger(input.amount) &&
    input.amount > 0
  ) {
    params.set("amount", String(input.amount));
  }

  const cleanNote = input.transferNote?.trim();
  if (cleanNote) {
    params.set("des", toAsciiClean(cleanNote, 80));
  }

  const template = input.template ?? "compact";
  if (template) {
    params.set("template", template);
  }

  const cleanHolder = input.accountHolder ? toAsciiClean(input.accountHolder, 60) : "";
  if (cleanHolder) {
    params.set("holder", cleanHolder);
  }

  const cleanStore = input.storeName ? toAsciiClean(input.storeName, 40) : "";
  if (cleanStore) {
    params.set("store", cleanStore);
  }

  return `https://vietqr.app/img?${params.toString()}`;
}

export interface ShopQrResolution {
  primaryUrl: string | null;
  fallbackUrl: string | null;
  effectiveAccount: string;
  effectiveMemo: string;
  provider: "sepay" | "vietqr";
}

/**
 * Resolves primary + automatic fallback VietQR image URLs for KetStore checkout & deposit screens,
 * applying SePay bank rules (Official VA `acc`, `SEVQR` prefix, Content VA `TKP` prefix).
 */
export function buildShopQrImageUrls(options: {
  bankInfo: SePayBankQrConfigLike;
  amount?: number | null;
  transferCode?: string | null;
  storeName?: string | null;
  preferSePay?: boolean;
}): ShopQrResolution {
  const { bankInfo, amount, transferCode, storeName, preferSePay } = options;
  const effectiveAccount = resolveEffectiveBankAccount(bankInfo);
  const effectiveMemo = buildEffectiveTransferMemo(transferCode, bankInfo);
  const useSePayPrimary =
    bankInfo.qr_provider === "sepay"
      ? Boolean(
          preferSePay ||
            bankInfo.va_account_number?.trim() ||
            bankInfo.content_va_code?.trim() ||
            bankInfo.require_sevqr_prefix
        )
      : bankInfo.qr_provider !== "vietqr" && Boolean(preferSePay);

  const qrInput: BuildVietQrInput = {
    bankCode: bankInfo.bank_code,
    bankName: bankInfo.bank_name,
    accountNumber: effectiveAccount,
    accountHolder: bankInfo.account_holder,
    amount,
    transferNote: effectiveMemo,
    storeName,
    template: "compact",
  };

  const sepayUrl = buildSePayQrImageUrl(qrInput);
  const vietqrUrl = buildVietQrImageUrl(qrInput);

  if (useSePayPrimary) {
    return {
      primaryUrl: sepayUrl ?? vietqrUrl,
      fallbackUrl: sepayUrl && vietqrUrl ? vietqrUrl : null,
      effectiveAccount,
      effectiveMemo,
      provider: sepayUrl ? "sepay" : "vietqr",
    };
  }

  return {
    primaryUrl: vietqrUrl ?? sepayUrl,
    fallbackUrl: vietqrUrl && sepayUrl ? sepayUrl : null,
    effectiveAccount,
    effectiveMemo,
    provider: vietqrUrl ? "vietqr" : "sepay",
  };
}

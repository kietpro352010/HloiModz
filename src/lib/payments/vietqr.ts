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

/**
 * Resolves a VietQR bank code either from an explicit `bankCode`
 * or by matching aliases inside a free-text `bankName`.
 */
export function resolveVietQrBankId(
  bankCode?: string | null,
  bankName?: string | null
): string | null {
  const explicit = bankCode?.trim().toUpperCase() ?? "";
  if (explicit) {
    if (/^[A-Z0-9]{2,12}$/.test(explicit)) {
      return explicit;
    }
    const normalizedExplicit = normalizeBankToken(explicit);
    if (normalizedExplicit && BANK_ALIAS_MAP[normalizedExplicit]) {
      return BANK_ALIAS_MAP[normalizedExplicit];
    }
  }

  const normalizedName = normalizeBankToken(bankName ?? "");
  if (!normalizedName) return null;

  if (BANK_ALIAS_MAP[normalizedName]) {
    return BANK_ALIAS_MAP[normalizedName];
  }

  for (const [alias, resolved] of Object.entries(BANK_ALIAS_MAP)) {
    if (alias.length >= 3 && normalizedName.includes(alias)) {
      return resolved;
    }
  }

  return null;
}

export interface BuildVietQrInput {
  bankCode?: string | null;
  bankName?: string | null;
  accountNumber: string;
  accountHolder?: string | null;
  amount?: number | null;
  transferNote?: string | null;
}

/**
 * Builds a VietQR QuickLink PNG URL with pre-filled amount, transfer note, and account holder.
 * Returns null when the bank identifier or account number is missing/invalid.
 */
export function buildVietQrImageUrl(input: BuildVietQrInput): string | null {
  const bankId = resolveVietQrBankId(input.bankCode, input.bankName);
  if (!bankId) return null;

  const cleanAccount = input.accountNumber.replace(/[\s-]+/g, "").trim();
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

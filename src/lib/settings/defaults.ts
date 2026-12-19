/**
 * Zero-Zod shared settings defaults & lightweight helpers.
 * Safe to import inside Client Components without pulling Zod (~380 KB raw) into First-Load JS.
 */

export interface CharacterSlotLike {
  enabled?: boolean;
  label?: string;
  subtitle?: string;
  media_url?: string | null;
}

export function isCharacterSlotActive(slot: CharacterSlotLike): boolean {
  if (slot.enabled === false) return false;
  return Boolean(
    slot.label?.trim() || slot.media_url?.trim() || slot.subtitle?.trim()
  );
}

export function countActiveCharacterSlots(slots: {
  gojo: CharacterSlotLike;
  sukuna: CharacterSlotLike;
  leon: CharacterSlotLike;
}): number {
  return (["gojo", "sukuna", "leon"] as const).filter((k) =>
    isCharacterSlotActive(slots[k])
  ).length;
}

export const DEFAULT_HERO_HIGHLIGHTS: string[] = [
  "Giao sản phẩm tự động 24/7 (< 1 Giây)",
  "Nạp ví VietQR tự động kèm mã HLM đối soát",
  "Bảo hành 1-đổi-1 & hỗ trợ 08:00–23:00",
];

export const DEFAULT_ANNOUNCEMENT_SETTINGS = {
  enabled: true,
  badge: "TỰ ĐỘNG 24/7",
  text: "Giao sản phẩm Tự Động 24/7 (< 1 Giây) · Nạp ví VietQR tự động & xử lý đơn thủ công 08:00–23:00",
  href: "/store",
};

export const DEFAULT_BANK_INFO_SETTINGS = {
  enabled: false,
  bank_code: "",
  bank_name: "",
  account_number: "",
  account_holder: "",
  qr_image_url: null as string | null,
  note: "Chuyển khoản đúng nội dung để hệ thống xác nhận cộng tiền vào ví nhanh chóng.",
  qr_provider: "sepay" as "sepay" | "vietqr",
  va_account_number: "",
  content_va_code: "",
  require_sevqr_prefix: false,
};

export const DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS = {
  enabled: false,
  title: "Thông báo hằng ngày",
  content_md:
    "- Khung giờ trực duyệt đơn & nạp ví VietQR: **08:00 – 23:00 (GMT+7)** hằng ngày.\n- Nạp ví bội số **1.000 ₫** (gợi ý **20.000 ₫, 50.000 ₫, 100.000 ₫...**) kèm mã đối soát tự động.\n- Cần hỗ trợ đơn hàng, mở **Chat hỗ trợ trực tiếp** gửi kèm chữ, mã đơn và hình ảnh.",
  level: "info" as const,
  frequency: "daily" as const,
  show_date_badge: true,
  cta_label: "Khám phá Cửa hàng",
  cta_href: "/store",
};

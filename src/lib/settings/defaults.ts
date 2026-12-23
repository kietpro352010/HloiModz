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
  "Cày Thuê Blox Fruits từ 2K",
  "Combo 70K · Tộc V4 · Draco",
  "Nạp ví VietQR · Thẻ cào 75%",
];

export const DEFAULT_ANNOUNCEMENT_SETTINGS = {
  enabled: true,
  badge: "CÀY THUÊ BLOX FRUITS",
  text: "Chuyên Cày Thuê Blox Fruits từ 2K (Level, Mastery, CDK, Tộc V4, Draco, Combo 70K) · Nạp ví VietQR tự động 24/7",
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
    "- Acc tự động giao **TK | MK ngay 24/7** trong mục Đơn hàng; đơn Vật phẩm & Cày thuê xử lý **08:00 – 23:00 (GMT+7)**.\n- Nạp ví bội số **1.000 ₫** (gợi ý **20.000 ₫, 50.000 ₫, 100.000 ₫...**) bằng VietQR tự động hoặc thẻ cào.\n- Khi đặt Cày thuê, vui lòng chuẩn bị **Mã dự phòng (Backup Code)** nếu bật 2FA và không vào game lúc đang cày.",
  level: "info" as const,
  frequency: "daily" as const,
  show_date_badge: true,
  cta_label: "Vào Shop Game",
  cta_href: "/store",
};

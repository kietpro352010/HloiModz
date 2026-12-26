/**
 * Zero-Zod shared settings defaults & lightweight helpers.
 * Safe to import inside Client Components without pulling Zod (~380 KB raw) into First-Load JS.
 */

export const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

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
  "Cày Thuê Blox Fruits từ 15K",
  "Trái Rương · Gamepass · Perm",
  "Robux 120h · 25K → 20K/100R$",
];

export const DEFAULT_ANNOUNCEMENT_SETTINGS = {
  enabled: true,
  badge: "BLOX FRUITS",
  text: "Cày Thuê Blox Fruits từ 15K (Beli 3K/1M · Frag 3K/1K) · Trái Rương (16 trái) · Robux 120h (25K → 22.5K → 20K/100R$) · 36 Trái Perm · Acc Random 9K / 29K / 49K",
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

export type StaffApprovalMode = "manual" | "auto";

export interface StaffApprovalPolicy {
  /** Kho Key & Nhập Acc Random */
  key_pool_mode: StaffApprovalMode;
  /** Tạo / Sửa Sản phẩm & Giá */
  product_mode: StaffApprovalMode;
  /** Bàn giao đơn thủ công / Cày thuê */
  order_delivery_mode: StaffApprovalMode;
}

export const DEFAULT_STAFF_APPROVAL_POLICY: StaffApprovalPolicy = {
  key_pool_mode: "manual",
  product_mode: "manual",
  order_delivery_mode: "manual",
};

export const DEFAULT_SCRATCH_CARD_RATES_SETTINGS = {
  VIETTEL: 75,
  MOBIFONE: 75,
  VINAPHONE: 75,
  GARENA: 75,
};

export const DEFAULT_SCRATCH_CARD_PENALTY_PERCENT = 50;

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

export interface NavLinkItem {
  label: string;
  href: string;
}

export interface TrustItemDefault {
  title: string;
  description: string;
}

export interface HowItWorksStepDefault {
  title: string;
  description: string;
}

export interface BottomCtaDefault {
  eyebrow: string;
  title: string;
  description: string;
  primary_cta_label: string;
  primary_cta_href: string;
  secondary_cta_label: string;
  secondary_cta_href: string;
}

export const DEFAULT_TRUST_ITEMS: TrustItemDefault[] = [
  {
    title: "Bán Acc Tự Động 24/7",
    description:
      "Acc tự chọn theo mã #MS và Acc Random trả TK | MK tức thì sau khi thanh toán; vật phẩm & cày thuê xử lý 08:00–23:00.",
  },
  {
    title: "Nạp Ví VietQR & Thẻ Cào",
    description:
      "Nạp ví VietQR tự động cộng số dư hoặc nạp thẻ cào duyệt nhanh khung 08:00–23:00 (GMT+7).",
  },
  {
    title: "An Toàn Tài Khoản Game",
    description:
      "Gift vật phẩm chỉ cần Username/UID (không cần mật khẩu); thông tin cày thuê được che kín và bảo mật.",
  },
  {
    title: "Theo Dõi Tiến Độ Trực Tiếp",
    description:
      "Xem trạng thái đơn hàng, nhận ảnh bàn giao cày thuê và nhắn hỗ trợ ngay trên web mỗi ngày.",
  },
];

export const DEFAULT_HOW_IT_WORKS_STEPS: HowItWorksStepDefault[] = [
  {
    title: "Đăng ký & Nạp số dư ví",
    description:
      "Tạo tài khoản nhanh, nạp ví bằng VietQR ngân hàng tự động hoặc thẻ cào điện thoại.",
  },
  {
    title: "Chọn Tựa Game & Loại dịch vụ",
    description:
      "Chọn Roblox / Blox Fruits, Free Fire, Liên Quân rồi lọc theo Bán Acc, Vật phẩm Ingame hoặc Cày thuê.",
  },
  {
    title: "Nhận Acc TK|MK hoặc Tiến độ cày",
    description:
      "Đơn Acc tự động trả TK | MK ngay (< 1s); đơn Vật phẩm & Cày thuê cập nhật tiến độ và ảnh bàn giao ngay tại Đơn hàng.",
  },
];

export const DEFAULT_BOTTOM_CTA: BottomCtaDefault = {
  eyebrow: "Sẵn sàng vào trận",
  title: "Chọn Acc Ưng Ý, Vật Phẩm Hoặc Gói Cày Thuê Ngay Hôm Nay",
  description:
    "Nạp số dư ví nhanh qua VietQR hoặc thẻ cào, thanh toán an toàn và theo dõi bàn giao rõ ràng tại Đơn hàng.",
  primary_cta_label: "Xem cửa hàng",
  primary_cta_href: "/store",
  secondary_cta_label: "Nạp ví",
  secondary_cta_href: "/deposit",
};

export const DEFAULT_STOREFRONT_CONTENT = {
  trust_items: DEFAULT_TRUST_ITEMS,
  showcase_eyebrow: "Dịch vụ trọng tâm",
  showcase_title: "Bán Acc, Vật Phẩm Ingame & Cày Thuê",
  showcase_description:
    "Chọn nhanh tựa game Roblox / Blox Fruits, Free Fire, Liên Quân với kho Acc giao tự động 24/7 và dịch vụ cày thuê uy tín.",
  featured_eyebrow: "Sản phẩm nổi bật",
  featured_title: "Acc & Dịch Vụ Game Được Quan Tâm Nhất",
  free_eyebrow: "Miễn phí · Không cần đăng nhập",
  free_title: "Kho Quà Tặng Miễn Phí",
  free_subtitle: "Nhận mã nhanh · Không cần đăng nhập",
  newest_eyebrow: "Mới cập nhật",
  newest_title: "Acc & Gói Dịch Vụ Mới Lên Kệ",
  reviews_eyebrow: "Phản hồi thực tế",
  reviews_title: "Đánh Giá Từ Khách Hàng Đã Mua",
  how_it_works_eyebrow: "Quy trình 3 bước",
  how_it_works_title: "Mua Acc, Vật Phẩm & Đặt Cày Thuê Trong 3 Bước",
  how_it_works_steps: DEFAULT_HOW_IT_WORKS_STEPS,
  faq_eyebrow: "Hỏi đáp nhanh",
  faq_title: "Câu Hỏi Thường Gặp",
  faq_description:
    "Giải đáp nhanh về cách mua Acc, nhận vật phẩm Gift, đặt cày thuê an toàn và nạp ví.",
  store_title: "Cửa hàng dịch vụ Game",
  store_subtitle:
    "Lọc theo tựa game, Bán Acc / Vật phẩm / Cày thuê, tìm theo mã #MS và khoảng giá.",
  custom_nav_links: [] as NavLinkItem[],
  bottom_cta: DEFAULT_BOTTOM_CTA,
};

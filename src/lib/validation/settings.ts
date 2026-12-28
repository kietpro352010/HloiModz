import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";
import { z } from "@/lib/validation/zod-config";
import {
  type CharacterSlotLike,
  countActiveCharacterSlots,
  DEFAULT_ANNOUNCEMENT_SETTINGS,
  DEFAULT_BANK_INFO_SETTINGS,
  DEFAULT_BOTTOM_CTA,
  DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS,
  DEFAULT_HERO_HIGHLIGHTS,
  DEFAULT_HOW_IT_WORKS_STEPS,
  DEFAULT_SCRATCH_CARD_PENALTY_PERCENT,
  DEFAULT_SCRATCH_CARD_RATES_SETTINGS,
  DEFAULT_STAFF_APPROVAL_POLICY,
  DEFAULT_STOREFRONT_CONTENT,
  DEFAULT_TRUST_ITEMS,
  HEX_COLOR_REGEX,
  isCharacterSlotActive,
  type StaffApprovalMode,
  type StaffApprovalPolicy,
} from "@/lib/settings/defaults";

export {
  type CharacterSlotLike,
  countActiveCharacterSlots,
  DEFAULT_ANNOUNCEMENT_SETTINGS,
  DEFAULT_BANK_INFO_SETTINGS,
  DEFAULT_BOTTOM_CTA,
  DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS,
  DEFAULT_HERO_HIGHLIGHTS,
  DEFAULT_HOW_IT_WORKS_STEPS,
  DEFAULT_SCRATCH_CARD_PENALTY_PERCENT,
  DEFAULT_SCRATCH_CARD_RATES_SETTINGS,
  DEFAULT_STAFF_APPROVAL_POLICY,
  DEFAULT_STOREFRONT_CONTENT,
  DEFAULT_TRUST_ITEMS,
  HEX_COLOR_REGEX,
  isCharacterSlotActive,
  type StaffApprovalMode,
  type StaffApprovalPolicy,
};

export const HexColorSchema = z
  .string()
  .trim()
  .regex(HEX_COLOR_REGEX, "Mã màu phải theo định dạng #RRGGBB.");

const BARE_EXTERNAL_DOMAIN_REGEX =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?:[/?#].*)?$/i;

export function normalizeSafeLinkOrEmpty(value: string): string {
  const trimmed = value.trim();
  if (trimmed === "") return "";
  if (/[\u0000-\u001F\u007F\\\s]/.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/")) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.includes(":")) return trimmed;
  if (BARE_EXTERNAL_DOMAIN_REGEX.test(trimmed) && !trimmed.split(/[/?#]/, 1)[0]?.includes("@")) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

function isSafeLinkOrEmpty(value: string): boolean {
  if (value === "") return true;
  if (/[\u0000-\u001F\u007F\\]/.test(value)) return false;
  if (value.startsWith("/")) {
    return !value.startsWith("//");
  }
  try {
    const parsed = new URL(value);
    if (parsed.username || parsed.password) return false;
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function isSafeMediaUrlOrNull(value: string | null): boolean {
  if (value === null || value === "") return true;
  return isSafePublicMediaUrl(value);
}

export const SafeHrefSchema = z
  .string()
  .trim()
  .transform(normalizeSafeLinkOrEmpty)
  .pipe(
    z
      .string()
      .max(500, "Đường dẫn tối đa 500 ký tự.")
      .refine(isSafeLinkOrEmpty, "Đường dẫn không hợp lệ hoặc không an toàn.")
  );

export const SafeMediaUrlSchema = z
  .string()
  .trim()
  .max(1000, "URL media tối đa 1000 ký tự.")
  .nullable()
  .transform((v) => (v === "" ? null : v))
  .refine(isSafeMediaUrlOrNull, "URL media phải dùng HTTPS hoặc đường dẫn nội bộ.");

export const NavLinkItemSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, "Nhãn liên kết không được trống.")
    .max(40, "Nhãn liên kết tối đa 40 ký tự."),
  href: SafeHrefSchema.refine(
    (v) => v.length > 0,
    "Đường dẫn liên kết không được trống."
  ),
});

export const CharacterSlotSchema = z.object({
  enabled: z.boolean().optional().default(true),
  badge: z.string().trim().max(40).optional().default(""),
  label: z.string().trim().max(80).optional().default(""),
  cta_label: z.string().trim().max(40).optional().default(""),
  subtitle: z.string().trim().max(160).optional().default(""),
  href: SafeHrefSchema.optional().default(""),
  media_url: SafeMediaUrlSchema.optional().default(null),
  media_type: z
    .enum(["fallback", "image", "video", "lottie", "audio"])
    .optional()
    .default("fallback"),
  poster_url: SafeMediaUrlSchema.optional().default(null),
});

export const ThemeSettingsSchema = z.object({
  bg_primary: HexColorSchema,
  bg_secondary: HexColorSchema,
  accent_primary: HexColorSchema,
  accent_secondary: HexColorSchema,
  text_primary: HexColorSchema,
});

export const HeroSettingsSchema = z.object({
  badge: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(160),
  subtitle: z.string().trim().min(1).max(400),
  primary_cta_label: z.string().trim().min(1).max(60),
  primary_cta_href: SafeHrefSchema,
  secondary_cta_label: z.string().trim().min(1).max(60),
  secondary_cta_href: SafeHrefSchema,
  highlights: z
    .array(z.string().trim().min(1, "Chip nổi bật không được trống.").max(60))
    .max(4)
    .optional()
    .default(DEFAULT_HERO_HIGHLIGHTS),
  right_panel_mode: z
    .enum(["live_preview", "video_loop", "custom_banner", "hidden"])
    .optional()
    .default("live_preview"),
  banner_image_url: SafeMediaUrlSchema.optional().default(null),
  banner_caption: z.string().trim().max(120).optional().default(""),
  banner_href: SafeHrefSchema.optional().default(""),
  video_url: SafeMediaUrlSchema.optional().default(
    "/videos/hero-workflow-loop.mp4"
  ),
  video_poster_url: SafeMediaUrlSchema.optional().default(
    "/videos/hero-workflow-poster.png"
  ),
});

export const HomepageSectionsSchema = z.object({
  show_hero: z.boolean(),
  show_character_showcase: z.boolean(),
  show_featured_products: z.boolean(),
  show_free_products: z.boolean().optional().default(false),
  show_how_it_works: z.boolean(),
  show_trust_bar: z.boolean(),
  show_newest_products: z.boolean().default(true),
  show_recent_reviews: z.boolean().default(true),
  show_faq: z.boolean().default(true),
  show_bottom_cta: z.boolean().optional().default(true),
  show_neon_particles: z.boolean().optional().default(true),
  show_floating_social_dock: z.boolean().optional().default(true),
  show_recent_sales_toast: z.boolean().optional().default(false),
});

export const TrustItemSchema = z.object({
  title: z.string().trim().min(1, "Tiêu đề ưu điểm không được trống.").max(80),
  description: z
    .string()
    .trim()
    .min(1, "Mô tả ưu điểm không được trống.")
    .max(220),
});

export const HowItWorksStepSchema = z.object({
  title: z.string().trim().min(1, "Tiêu đề bước không được trống.").max(100),
  description: z
    .string()
    .trim()
    .min(1, "Mô tả bước không được trống.")
    .max(260),
});

export const BottomCtaSchema = z.object({
  eyebrow: z.string().trim().max(60).default("Sẵn sàng vào trận"),
  title: z
    .string()
    .trim()
    .min(1, "Tiêu đề CTA cuối trang không được trống.")
    .max(160)
    .default("Chọn Acc Ưng Ý, Vật Phẩm Hoặc Gói Cày Thuê Ngay Hôm Nay"),
  description: z
    .string()
    .trim()
    .max(320)
    .default(
      "Nạp số dư ví nhanh qua VietQR hoặc thẻ cào, thanh toán an toàn và theo dõi bàn giao rõ ràng tại Đơn hàng."
    ),
  primary_cta_label: z.string().trim().min(1).max(60).default("Xem cửa hàng"),
  primary_cta_href: SafeHrefSchema.default("/store"),
  secondary_cta_label: z.string().trim().min(1).max(60).default("Nạp ví"),
  secondary_cta_href: SafeHrefSchema.default("/deposit"),
});

export const StorefrontContentSchema = z.object({
  trust_items: z
    .array(TrustItemSchema)
    .min(1, "Cần ít nhất 1 mục ưu điểm.")
    .max(4, "Tối đa 4 mục ưu điểm.")
    .default(DEFAULT_TRUST_ITEMS),
  showcase_eyebrow: z
    .string()
    .trim()
    .max(60)
    .default(DEFAULT_STOREFRONT_CONTENT.showcase_eyebrow),
  showcase_title: z
    .string()
    .trim()
    .max(120)
    .default(DEFAULT_STOREFRONT_CONTENT.showcase_title),
  showcase_description: z
    .string()
    .trim()
    .max(240)
    .default(DEFAULT_STOREFRONT_CONTENT.showcase_description),
  featured_eyebrow: z
    .string()
    .trim()
    .max(60)
    .default(DEFAULT_STOREFRONT_CONTENT.featured_eyebrow),
  featured_title: z
    .string()
    .trim()
    .min(1, "Tiêu đề Sản phẩm nổi bật không được trống.")
    .max(120)
    .default(DEFAULT_STOREFRONT_CONTENT.featured_title),
  free_eyebrow: z
    .string()
    .trim()
    .max(60)
    .default(DEFAULT_STOREFRONT_CONTENT.free_eyebrow),
  free_title: z
    .string()
    .trim()
    .min(1, "Tiêu đề Kho Miễn phí không được trống.")
    .max(120)
    .default(DEFAULT_STOREFRONT_CONTENT.free_title),
  free_subtitle: z
    .string()
    .trim()
    .max(160)
    .default(DEFAULT_STOREFRONT_CONTENT.free_subtitle),
  newest_eyebrow: z
    .string()
    .trim()
    .max(60)
    .default(DEFAULT_STOREFRONT_CONTENT.newest_eyebrow),
  newest_title: z
    .string()
    .trim()
    .min(1, "Tiêu đề Sản phẩm mới không được trống.")
    .max(120)
    .default(DEFAULT_STOREFRONT_CONTENT.newest_title),
  reviews_eyebrow: z
    .string()
    .trim()
    .max(60)
    .default(DEFAULT_STOREFRONT_CONTENT.reviews_eyebrow),
  reviews_title: z
    .string()
    .trim()
    .min(1, "Tiêu đề Đánh giá không được trống.")
    .max(120)
    .default(DEFAULT_STOREFRONT_CONTENT.reviews_title),
  how_it_works_eyebrow: z
    .string()
    .trim()
    .max(60)
    .default(DEFAULT_STOREFRONT_CONTENT.how_it_works_eyebrow),
  how_it_works_title: z
    .string()
    .trim()
    .min(1, "Tiêu đề Quy trình không được trống.")
    .max(120)
    .default(DEFAULT_STOREFRONT_CONTENT.how_it_works_title),
  how_it_works_steps: z
    .array(HowItWorksStepSchema)
    .min(1, "Cần ít nhất 1 bước quy trình.")
    .max(4, "Tối đa 4 bước quy trình.")
    .default(DEFAULT_HOW_IT_WORKS_STEPS),
  faq_eyebrow: z
    .string()
    .trim()
    .max(60)
    .default(DEFAULT_STOREFRONT_CONTENT.faq_eyebrow),
  faq_title: z
    .string()
    .trim()
    .min(1, "Tiêu đề FAQ không được trống.")
    .max(120)
    .default(DEFAULT_STOREFRONT_CONTENT.faq_title),
  faq_description: z
    .string()
    .trim()
    .max(260)
    .default(DEFAULT_STOREFRONT_CONTENT.faq_description),
  store_title: z
    .string()
    .trim()
    .min(1, "Tiêu đề trang Cửa hàng không được trống.")
    .max(100)
    .default(DEFAULT_STOREFRONT_CONTENT.store_title),
  store_subtitle: z
    .string()
    .trim()
    .max(240)
    .default(DEFAULT_STOREFRONT_CONTENT.store_subtitle),
  custom_nav_links: z
    .array(NavLinkItemSchema)
    .max(4, "Tối đa 4 liên kết menu tùy chỉnh.")
    .default([]),
  bottom_cta: BottomCtaSchema.default(DEFAULT_BOTTOM_CTA),
});

export const DEFAULT_FOOTER_SETTINGS = {
  copyright_text:
    "Giao tự động 24/7 · Hỗ trợ 08:00–23:00 (GMT+7).",
  compliance_note:
    "Tuân thủ bảo vệ dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP.",
  custom_links: [] as z.infer<typeof NavLinkItemSchema>[],
};

export const FooterSettingsSchema = z.object({
  copyright_text: z
    .string()
    .trim()
    .max(160)
    .default(
      "Giao tự động 24/7 · Hỗ trợ 08:00–23:00 (GMT+7)."
    ),
  compliance_note: z
    .string()
    .trim()
    .max(200)
    .default(
      "Tuân thủ bảo vệ dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP."
    ),
  custom_links: z
    .array(NavLinkItemSchema)
    .max(6, "Tối đa 6 liên kết chân trang tùy chỉnh.")
    .default([]),
});

export const AnnouncementSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  badge: z.string().trim().max(40).default(DEFAULT_ANNOUNCEMENT_SETTINGS.badge),
  text: z
    .string()
    .trim()
    .max(240)
    .default(DEFAULT_ANNOUNCEMENT_SETTINGS.text),
  href: SafeHrefSchema.default("/store"),
});

export const BankInfoSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  bank_code: z.string().trim().max(30).optional().default(""),
  bank_name: z.string().trim().max(80).default(""),
  account_number: z.string().trim().max(50).default(""),
  account_holder: z.string().trim().max(100).default(""),
  qr_image_url: SafeMediaUrlSchema.optional().default(null),
  note: z
    .string()
    .trim()
    .max(300)
    .default(
      "Chuyển khoản đúng nội dung để hệ thống xác nhận cộng tiền vào ví nhanh chóng."
    ),
  qr_provider: z.enum(["sepay", "vietqr"]).optional().default("sepay"),
  va_account_number: z.string().trim().max(50).optional().default(""),
  content_va_code: z
    .string()
    .trim()
    .max(24)
    .regex(/^[A-Za-z0-9]*$/, "Mã VA theo nội dung chỉ gồm chữ và số.")
    .optional()
    .default(""),
  require_sevqr_prefix: z.boolean().optional().default(false),
});

export const GlobalAnnouncementSchema = z.object({
  enabled: z.boolean().default(false),
  title: z.string().trim().max(120).default("Thông báo hằng ngày"),
  content_md: z
    .string()
    .max(5000)
    .default(
      "- Khung giờ trực duyệt đơn & nạp ví VietQR: **08:00 – 23:00 (GMT+7)** hằng ngày.\n- Nạp ví bội số **1.000 ₫** (gợi ý **20.000 ₫, 50.000 ₫, 100.000 ₫...**) kèm mã đối soát tự động.\n- Cần hỗ trợ đơn hàng, mở **Chat hỗ trợ trực tiếp** gửi kèm chữ, mã đơn và hình ảnh."
    ),
  level: z.enum(["info", "promo", "warning"]).default("info"),
  frequency: z.enum(["daily", "once", "every_visit"]).default("daily"),
  show_date_badge: z.boolean().default(true),
  cta_label: z.string().trim().max(60).default("Khám phá Cửa hàng"),
  cta_href: SafeHrefSchema.default("/store"),
});

export const FaqItemSchema = z.object({
  question: z
    .string()
    .trim()
    .min(1, "Câu hỏi FAQ không được trống.")
    .max(200, "Câu hỏi FAQ tối đa 200 ký tự."),
  answer: z
    .string()
    .trim()
    .min(1, "Câu trả lời FAQ không được trống.")
    .max(1500, "Câu trả lời FAQ tối đa 1500 ký tự."),
});

export const FloatingDockButtonIconSchema = z.enum([
  "telegram",
  "zalo",
  "tiktok",
  "discord",
  "facebook",
  "youtube",
  "community",
]);

export const FloatingDockButtonSchema = z.object({
  id: z.string().trim().min(1).max(40),
  enabled: z.boolean().default(true),
  icon: FloatingDockButtonIconSchema.default("community"),
  label: z.string().trim().max(60, "Tên nút tối đa 60 ký tự.").default(""),
  description: z
    .string()
    .trim()
    .max(120, "Nội dung mô tả nút tối đa 120 ký tự.")
    .default(""),
  url: SafeHrefSchema.default(""),
});

export const SupportSettingsSchema = z.object({
  discord_url: SafeHrefSchema,
  telegram_url: SafeHrefSchema,
  facebook_url: SafeHrefSchema.default(""),
  youtube_url: SafeHrefSchema.default(""),
  zalo_url: SafeHrefSchema.default(""),
  tiktok_url: SafeHrefSchema.default(""),
  floating_dock_buttons: z
    .array(FloatingDockButtonSchema)
    .max(8, "Tối đa 8 nút cộng đồng trong popup hỗ trợ.")
    .optional()
    .default([]),
  email: z.string().trim().email("Email hỗ trợ không hợp lệ.").or(z.literal("")),
  content_md: z.string().max(15000),
  working_hours_start: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Giờ bắt đầu phải ở dạng HH:MM.")
    .optional()
    .default("08:00"),
  working_hours_end: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Giờ kết thúc phải ở dạng HH:MM.")
    .optional()
    .default("23:00"),
  anti_phishing_note: z
    .string()
    .trim()
    .max(240, "Cảnh báo chống giả mạo tối đa 240 ký tự.")
    .optional()
    .default("Shop không bao giờ chủ động nhắn tin đòi mật khẩu hoặc mã OTP."),
});

export const PoliciesSettingsSchema = z.object({
  terms_md: z.string().max(30000),
  privacy_md: z.string().max(30000),
  refund_md: z.string().max(30000),
});

export const DEFAULT_FAQ_ITEMS: z.infer<typeof FaqItemSchema>[] = [
  {
    question: "Mua Acc xong bao lâu thì nhận được tài khoản & cần làm gì?",
    answer:
      "Acc tự chọn theo mã #MS và Acc Random giao tự động ngay sau khi thanh toán (< 1 giây) trong mục Đơn hàng. Sau khi đăng nhập thành công, bạn hãy đổi mật khẩu, gắn Email/SĐT chính chủ và bật 2FA ngay để bảo vệ tài khoản.",
  },
  {
    question: "Mua Vật phẩm Ingame / Gamepass có cần đưa mật khẩu không?",
    answer:
      "Không. Các gói Gift Vật phẩm Ingame / Gamepass chỉ yêu cầu đúng Tên nhân vật (Username) hoặc Game ID (UID). Tuyệt đối không gửi mật khẩu khi mua vật phẩm dạng Gift.",
  },
  {
    question: "Đặt Cày thuê cần chuẩn bị gì để an toàn & nhanh xong?",
    answer:
      "Hãy kiểm tra kỹ điều kiện tiên quyết ghi trên trang gói cày (VD: Sea 2/3, cấp độ tối thiểu). Nếu tài khoản bật 2FA, hãy điền thêm Mã dự phòng (Backup Code) — ô nhập được che bảo mật và không lưu trên trình duyệt. Trong lúc đơn đang ở trạng thái Đang cày, vui lòng không đăng nhập game để tránh văng phiên.",
  },
  {
    question: "Nạp tiền vào ví bằng VietQR hoặc thẻ cào bao lâu thì có?",
    answer:
      "Nạp bằng VietQR: quét đúng mã QR và giữ nguyên nội dung chuyển khoản là hệ thống tự cộng tiền vào ví sau vài giây. Nạp thẻ cào điện thoại nhận 75% mệnh giá và được shop duyệt trong khung giờ 08:00–23:00 (GMT+7).",
  },
  {
    question: "Nếu Acc lỗi hoặc đơn cày thuê gặp vấn đề thì xử lý thế nào?",
    answer:
      "Bạn mở mục Chat hỗ trợ gửi kèm mã đơn hàng và ảnh/video chụp lỗi để shop kiểm tra trong khung giờ 08:00–23:00 (GMT+7). Toàn bộ hóa đơn, lịch sử TK | MK và ảnh bàn giao cày thuê đều lưu sẵn trong mục Đơn hàng.",
  },
];

export const TopupBonusTierSchema = z.object({
  min_amount: z
    .number({ error: "Mức nạp tối thiểu phải là số nguyên VND." })
    .int("Mức nạp tối thiểu phải là số nguyên VND.")
    .min(1_000, "Mức nạp tối thiểu từ 1.000 ₫.")
    .max(100_000_000, "Mức nạp tối đa 100.000.000 ₫."),
  bonus_percent: z
    .number({ error: "Phần trăm thưởng nạp phải là số nguyên." })
    .int("Phần trăm thưởng nạp phải là số nguyên.")
    .min(1, "Phần trăm thưởng nạp từ 1%.")
    .max(100, "Phần trăm thưởng nạp tối đa 100%."),
});

export const StaffApprovalPolicySchema = z.object({
  key_pool_mode: z.enum(["manual", "auto"]).default("manual"),
  product_mode: z.enum(["manual", "auto"]).default("manual"),
  order_delivery_mode: z.enum(["manual", "auto"]).default("manual"),
});

const ScratchCardRatePercentSchema = z
  .number({ error: "Tỷ lệ thực nhận phải là số nguyên (%)." })
  .int("Tỷ lệ thực nhận phải là số nguyên (%).")
  .min(50, "Tỷ lệ thực nhận tối thiểu 50%.")
  .max(98, "Tỷ lệ thực nhận tối đa 98%.");

export const ScratchCardRatesSchema = z.object({
  VIETTEL: ScratchCardRatePercentSchema.default(75),
  MOBIFONE: ScratchCardRatePercentSchema.default(75),
  VINAPHONE: ScratchCardRatePercentSchema.default(75),
  GARENA: ScratchCardRatePercentSchema.default(75),
});

export const SiteSettingsSchema = z
  .object({
    store_name: z.string().trim().min(1, "Tên cửa hàng không được trống.").max(80),
    store_tagline: z.string().trim().min(1).max(200),
    logo_url: SafeMediaUrlSchema.default(null),
    favicon_url: SafeMediaUrlSchema.default(null),
    og_image_url: SafeMediaUrlSchema.default(null),
    maintenance_mode: z.boolean(),
    maintenance_message: z.string().trim().min(1).max(500),
    deposit_min_vnd: z.number().int().min(1000).max(50_000_000),
    deposit_max_vnd: z.number().int().min(1000).max(100_000_000),
    topup_bonus_tiers: z.array(TopupBonusTierSchema).max(6).optional().default([]),
    vip_tiers_enabled: z.boolean().optional().default(false),
    scratch_card_rates: ScratchCardRatesSchema.optional().default(
      DEFAULT_SCRATCH_CARD_RATES_SETTINGS
    ),
    scratch_card_wrong_denom_penalty_percent: z
      .number()
      .int()
      .min(0)
      .max(90)
      .optional()
      .default(DEFAULT_SCRATCH_CARD_PENALTY_PERCENT),
    staff_approval_policy: StaffApprovalPolicySchema.optional().default(
      DEFAULT_STAFF_APPROVAL_POLICY
    ),
    theme: ThemeSettingsSchema,
    announcement: AnnouncementSettingsSchema.default(DEFAULT_ANNOUNCEMENT_SETTINGS),
    global_announcement: GlobalAnnouncementSchema.default(
      DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS
    ),
    hero: HeroSettingsSchema,
    character_slots: z.object({
      gojo: CharacterSlotSchema,
      sukuna: CharacterSlotSchema,
      leon: CharacterSlotSchema,
    }),
    homepage_sections: HomepageSectionsSchema,
    storefront_content: StorefrontContentSchema.default(
      DEFAULT_STOREFRONT_CONTENT
    ),
    footer: FooterSettingsSchema.default(DEFAULT_FOOTER_SETTINGS),
    music_widget_enabled: z.boolean(),
    support: SupportSettingsSchema,
    bank_info: BankInfoSettingsSchema.default(DEFAULT_BANK_INFO_SETTINGS),
    faq_items: z.array(FaqItemSchema).max(20).default(DEFAULT_FAQ_ITEMS),
    policies: PoliciesSettingsSchema,
  })
  .refine((data) => data.deposit_max_vnd >= data.deposit_min_vnd, {
    message: "Hạn mức nạp tối đa phải lớn hơn hoặc bằng hạn mức tối thiểu.",
    path: ["deposit_max_vnd"],
  });

export type SiteSettings = z.infer<typeof SiteSettingsSchema>;
export type ThemeSettings = z.infer<typeof ThemeSettingsSchema>;
export type CharacterSlot = z.infer<typeof CharacterSlotSchema>;
export type AnnouncementSettings = z.infer<typeof AnnouncementSettingsSchema>;
export type BankInfoSettings = z.infer<typeof BankInfoSettingsSchema>;
export type GlobalAnnouncementSettings = z.infer<typeof GlobalAnnouncementSchema>;
export type FaqItem = z.infer<typeof FaqItemSchema>;
export type NavLinkItem = z.infer<typeof NavLinkItemSchema>;
export type TrustItem = z.infer<typeof TrustItemSchema>;
export type HowItWorksStep = z.infer<typeof HowItWorksStepSchema>;
export type StorefrontContent = z.infer<typeof StorefrontContentSchema>;
export type FooterSettings = z.infer<typeof FooterSettingsSchema>;
export type TopupBonusTier = z.infer<typeof TopupBonusTierSchema>;
export type FloatingDockButtonIcon = z.infer<typeof FloatingDockButtonIconSchema>;
export type FloatingDockButton = z.infer<typeof FloatingDockButtonSchema>;

export const DEFAULT_TERMS_MD = `## 1. Phạm vi áp dụng & Phân loại dịch vụ Game
Trang web **Shop ZeroxHL** cung cấp nền tảng dịch vụ game bao gồm **Robux 120h, Gamepass & Vật phẩm Ingame**, **Dịch vụ Cày thuê Blox Fruits** và **Bán Acc Random / Tự chọn (#MS)**. Khi đăng ký tài khoản hoặc tạo đơn hàng, khách hàng xác nhận đã đọc, hiểu và đồng ý tuân thủ toàn bộ điều khoản dưới đây.

Các mặt hàng trên cửa hàng được chia thành **2 hình thức xử lý minh bạch**:
- **Bán Acc giao tự động (24/7):** Thanh toán bằng số dư ví để hệ thống tự động bàn giao thông tin **TK | MK** ngay lập tức (< 1 giây) vào Hóa đơn & mục Đơn hàng.
- **Vật phẩm Ingame & Cày thuê (Xử lý thủ công):** Đơn hàng được đội ngũ shop / thợ cày kiểm tra, cập nhật tiến độ và gửi ảnh bàn giao trực tiếp trong khung giờ **08:00–23:00 (GMT+7)**.

## 2. Tài khoản & Ví điện tử thành viên
- Khách hàng tự chịu trách nhiệm bảo mật tên đăng nhập, mật khẩu và phiên đăng nhập cá nhân trên web để tránh tranh chấp quyền sở hữu đơn hàng.
- Số dư ví trên hệ thống chỉ được dùng để thanh toán dịch vụ niêm yết tại Shop ZeroxHL và không quy đổi ngược thành tiền mặt, trừ trường hợp hoàn tiền về ví theo chính sách hợp lệ.
- Khi nạp tiền vào Ví qua mã QR ngân hàng (VietQR), khách hàng cần quét đúng mã QR của đơn nạp hoặc nhập **chính xác số tiền và mã nội dung chuyển khoản** hệ thống cấp. Nạp thẻ cào điện thoại nhận 75% mệnh giá và được kiểm duyệt trong khung giờ **08:00–23:00 (GMT+7)**.

## 3. Quy tắc nhận Acc, Gift Vật phẩm & Cày thuê an toàn
- **Mua Acc Game:** Nên quay video từ lúc nhận TK | MK đến lúc đăng nhập game. Ngay sau khi kiểm tra đúng mô tả, hãy đổi mật khẩu, gắn Email/SĐT chính chủ và bật 2FA.
- **Mua Vật phẩm / Gamepass (Gift):** Chỉ nhập đúng **Username / UID** trong game — tuyệt đối không cần cung cấp mật khẩu tài khoản. Nhập sai UID có thể gửi nhầm sang người khác.
- **Đặt Cày thuê:** Kiểm tra kỹ điều kiện tiên quyết ghi trên trang gói cày (Sea/Level tối thiểu). Không đăng nhập game trong lúc đơn đang ở trạng thái **Đang xử lý** để tránh văng phiên cày; đổi mật khẩu lại sau khi nhận bàn giao hoàn tất.

## 4. Hành vi bị nghiêm cấm
- Giả mạo biên lai chuyển khoản, gửi thẻ cào đã qua sử dụng nhiều lần, spam đơn hoặc khiếu nại gian lận sau khi Acc / dịch vụ đã được bàn giao đúng mô tả.
- Lợi dụng lỗi hệ thống hoặc chia sẻ dữ liệu đơn hàng của người khác. Tài khoản vi phạm có thể bị tạm khóa để đảm bảo an toàn cho cộng đồng.

## 5. Hỗ trợ & Giải quyết khiếu nại
- Mọi thắc mắc về Acc lỗi, tiến độ cày thuê hoặc giao dịch nạp ví vui lòng gửi qua **Chat hỗ trợ** tại [/tickets](/tickets) kèm mã đơn hàng và ảnh/video bằng chứng để shop kiểm tra trong khung giờ **08:00–23:00 (GMT+7)** hàng ngày.`;

export const DEFAULT_PRIVACY_MD = `## 1. Cam kết tuân thủ Nghị định 13/2023/NĐ-CP
**Shop ZeroxHL** tôn trọng và cam kết bảo vệ dữ liệu cá nhân của khách hàng theo đúng tinh thần **Nghị định 13/2023/NĐ-CP** của Chính phủ về bảo vệ dữ liệu cá nhân. Chính sách này giải thích rõ dữ liệu nào được thu thập, mục đích sử dụng và quyền kiểm soát của bạn.

## 2. Dữ liệu chúng tôi thu thập
Chúng tôi áp dụng nguyên tắc **thu thập tối thiểu** — chỉ lưu trữ những thông tin thực sự cần thiết để vận hành mua bán và bảo hành đơn hàng:
- **Thông tin tài khoản:** Tên đăng nhập (username), tên hiển thị tùy chọn và mật khẩu được mã hóa một chiều (hashing), không bao giờ lưu dưới dạng văn bản thuần.
- **Dữ liệu giao dịch & Ví:** Lịch sử nạp tiền, mã đối soát chuyển khoản, sổ cái biến động số dư, danh sách đơn hàng và sản phẩm đã mua.
- **Thông tin kỹ thuật & Bảo hành:** Dữ liệu ghi chú bạn tự nguyện gửi kèm đơn hàng thủ công hoặc ảnh/mô tả trong Ticket hỗ trợ nhằm mục đích xác minh lỗi và bảo hành.
- **Nhật ký bảo mật tối thiểu:** Thông số phục vụ chống tấn công dò mật khẩu (rate-limit) và giữ trạng thái phiên đăng nhập an toàn qua cookie HttpOnly.

## 3. Mục đích sử dụng & Nguyên tắc không chia sẻ
Dữ liệu của bạn chỉ phục vụ 3 mục đích cốt lõi:
1. Cấp phát chính xác sản phẩm, hóa đơn điện tử và lưu trữ lịch sử mua hàng trọn đời theo tài khoản.
2. Đối soát nạp tiền ngân hàng VietQR theo mã đơn, xử lý Ticket bảo hành và phòng chống gian lận tài khoản.
3. Nâng cao độ ổn định kỹ thuật và gửi thông báo quan trọng liên quan trực tiếp đến đơn hàng của bạn.

Shop ZeroxHL **không bán, cho thuê hoặc chia sẻ** thông tin tài khoản, lịch sử mua hàng hay dữ liệu cá nhân của khách hàng cho bên thứ ba phục vụ mục đích quảng cáo.

## 4. Lưu trữ & Bảo vệ an toàn thông tin
- Toàn bộ kết nối giữa trình duyệt và máy chủ được mã hóa qua HTTPS kèm các lớp phòng vệ tiêu chuẩn (CSP, HSTS, X-Frame-Options).
- Dữ liệu đơn hàng và sản phẩm đã mua được phân quyền truy cập nghiêm ngặt theo đúng chủ sở hữu tài khoản; thành viên khác không thể xem lịch sử hay đơn hàng của bạn.
- Sổ cái ví và chứng từ đơn hàng được lưu trữ nhằm đảm bảo khả năng tra cứu hóa đơn và đối soát khiếu nại lâu dài.

## 5. Quyền của chủ thể dữ liệu & Thời gian phản hồi
Bạn có toàn quyền:
- Kiểm tra, cập nhật tên hiển thị hoặc thay đổi mật khẩu bất cứ lúc nào tại trang [Tài khoản](/account).
- Yêu cầu giải thích, trích xuất lịch sử giao dịch cá nhân hoặc đề nghị khóa tài khoản ngừng sử dụng dịch vụ thông qua [Trung tâm hỗ trợ](/support) trong giờ trực **08:00–23:00 (GMT+7)**.
- Mọi yêu cầu hợp lệ về dữ liệu cá nhân được tiếp nhận và phản hồi chậm nhất trong vòng **72 giờ làm việc** kể từ khi gửi yêu cầu xác thực.`;

export const DEFAULT_REFUND_MD = `## 1. Quy định chung đối với sản phẩm số
Vì sản phẩm số được giao ngay nội dung sau khi thanh toán, đơn hàng đã giao thành công mặc định **không hoàn tiền nếu bạn đổi ý hoặc mua nhầm**. Chính sách bảo hành (nếu có) sẽ được ghi rõ trực tiếp trên từng trang sản phẩm — không phải sản phẩm nào cũng áp dụng bảo hành giống nhau.

## 2. Các trường hợp được hỗ trợ đổi hoặc hoàn tiền về ví
- **Sản phẩm có ghi chính sách bảo hành** và phát sinh lỗi đúng trong phạm vi bảo hành đã ghi trên trang sản phẩm.
- **Đơn thủ công không thể thực hiện được** do hết hàng hoặc shop không nhận xử lý tiếp.
- **Lỗi hệ thống trừ tiền trùng** cho cùng một lần bấm mua.

## 3. Các trường hợp không hỗ trợ hoàn tiền
- Sản phẩm không ghi bảo hành hoặc đã hết thời gian bảo hành ghi trên trang sản phẩm.
- Sản phẩm đã nhận và sử dụng bình thường tại thời điểm giao.
- Khách tự chia sẻ cho người khác, làm lộ thông tin hoặc vi phạm quy định của bên thứ ba.
- Khách mua nhầm món hoặc thiết bị không tương thích với mô tả đã ghi trước khi mua.

## 4. Cách gửi yêu cầu hỗ trợ
1. Mở mục [Chat hỗ trợ](/tickets) hoặc [Trung tâm hỗ trợ](/support).
2. Gửi kèm **Mã đơn hàng**, mô tả ngắn gọn vấn đề và ảnh chụp màn hình lỗi (nếu có).
3. Shop kiểm tra và phản hồi trong giờ làm việc **08:00–23:00 (GMT+7)** hằng ngày.

## 5. Hoàn tiền & chuyển khoản nhầm
- Khoản hoàn tiền hợp lệ (nếu được duyệt) sẽ được cộng trực tiếp vào **Số dư ví** trên web.
- Nếu chuyển khoản nạp ví sai nội dung hoặc nhầm số tiền, giữ lại biên lai chuyển khoản và nhắn qua mục [Chat hỗ trợ](/tickets) để shop kiểm tra giúp bạn.`;

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  store_name: "Shop ZeroxHL",
  store_tagline:
    "Cày Thuê Blox Fruits (10 Chủ Đề), Robux 120h chưa thuế (22K/100R$), Gamepass, 35 Trái Perm & 21 Trái Rương",
  logo_url: "/images/brand/zeroxhl-logo.webp",
  favicon_url: "/images/brand/zeroxhl-icon-192.png",
  og_image_url: "/images/brand/zeroxhl-logo.webp",
  maintenance_mode: false,
  maintenance_message:
    "Hệ thống đang bảo trì định kỳ. Vui lòng quay lại sau ít phút.",
  deposit_min_vnd: 1000,
  deposit_max_vnd: 10000000,
  topup_bonus_tiers: [],
  vip_tiers_enabled: false,
  scratch_card_rates: DEFAULT_SCRATCH_CARD_RATES_SETTINGS,
  scratch_card_wrong_denom_penalty_percent: DEFAULT_SCRATCH_CARD_PENALTY_PERCENT,
  staff_approval_policy: DEFAULT_STAFF_APPROVAL_POLICY,
  theme: {
    bg_primary: "#EAEFF5",
    bg_secondary: "#FFFFFF",
    accent_primary: "#1447E6",
    accent_secondary: "#0284C7",
    text_primary: "#09090B",
  },
  announcement: DEFAULT_ANNOUNCEMENT_SETTINGS,
  global_announcement: DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS,
  hero: {
    badge: "Blox Fruits · Robux 120h & Cày Thuê",
    title: "Cày Thuê Blox Fruits, Acc Random & Robux 120h",
    subtitle:
      "3 mục rõ ràng (185 gói): Robux 120h chưa thuế (22K → 20K), 18 Gamepass/Bundle, 35 Trái Perm & 21 Trái Rương; 10 chủ đề Cày Thuê từ 15K (có Bộ chọn trực quan) và 3 hạng Random Acc 9K–49K.",
    primary_cta_label: "Xem cửa hàng",
    primary_cta_href: "/store",
    secondary_cta_label: "Nạp ví",
    secondary_cta_href: "/deposit",
    highlights: DEFAULT_HERO_HIGHLIGHTS,
    right_panel_mode: "live_preview",
    banner_image_url: null,
    banner_caption: "",
    banner_href: "",
    video_url: "/videos/hero-workflow-loop.mp4",
    video_poster_url: "/videos/hero-workflow-poster.png",
  },
  character_slots: {
    gojo: {
      enabled: true,
      badge: "",
      label: "Bán Acc Tự Chọn & Random",
      cta_label: "",
      subtitle: "Giao TK | MK tự động 24/7 · Lưu sẵn tại Đơn hàng",
      href: "/store?service=acc",
      media_url: null,
      media_type: "fallback",
      poster_url: null,
    },
    sukuna: {
      enabled: true,
      badge: "",
      label: "Vật Phẩm Ingame & Gamepass",
      cta_label: "",
      subtitle: "Gift qua Username / UID · Không cần mật khẩu",
      href: "/store?service=item",
      media_url: null,
      media_type: "fallback",
      poster_url: null,
    },
    leon: {
      enabled: true,
      badge: "",
      label: "Dịch Vụ Cày Thuê Game",
      cta_label: "",
      subtitle: "Cập nhật tiến độ trực tiếp · Hỗ trợ 08:00–23:00",
      href: "/store?service=boosting",
      media_url: null,
      media_type: "fallback",
      poster_url: null,
    },
  },
  homepage_sections: {
    show_hero: true,
    show_character_showcase: false,
    show_featured_products: true,
    show_free_products: false,
    show_how_it_works: true,
    show_trust_bar: true,
    show_newest_products: true,
    show_recent_reviews: true,
    show_faq: true,
    show_bottom_cta: true,
    show_neon_particles: false,
    show_floating_social_dock: true,
    show_recent_sales_toast: false,
  },
  storefront_content: DEFAULT_STOREFRONT_CONTENT,
  footer: DEFAULT_FOOTER_SETTINGS,
  music_widget_enabled: false,
  support: {
    discord_url: "",
    telegram_url: "",
    facebook_url: "",
    youtube_url: "",
    zalo_url: "https://zalo.me/0338847237",
    tiktok_url: "https://www.tiktok.com/@zeroxhl?_r=1&_t=ZS-9CXzxDjWy6p",
    floating_dock_buttons: [
      {
        id: "zalo-chat-support",
        enabled: true,
        icon: "zalo",
        label: "Box Zalo Chat Hỗ Trợ",
        description: "Hỏi đáp, kiểm tra đơn & hỗ trợ khách trực tiếp",
        url: "https://zalo.me/g/cv4lrfoqqkpcmusrg0pk",
      },
      {
        id: "zalo-announcements",
        enabled: true,
        icon: "zalo",
        label: "Box Zalo Thông Báo",
        description: "Cập nhật bảng giá, restock Acc & thông báo shop",
        url: "https://zalo.me/g/kwmabcy5l7bqiiflpby1",
      },
      {
        id: "zalo-phone-hotline",
        enabled: true,
        icon: "zalo",
        label: "Zalo SĐT · 0338.847.237",
        description: "Nhắn tin trực tiếp Admin qua SĐT Zalo 0338847237",
        url: "https://zalo.me/0338847237",
      },
    ],
    email: "",
    content_md:
      "## Hỗ trợ khách hàng Shop ZeroxHL\n\nNếu gặp sự cố khi nạp ví, cần kiểm tra tiến độ cày thuê hoặc hỗ trợ đơn hàng, vui lòng cung cấp mã đơn hàng qua các kênh chính thức:\n\n- **Box Zalo Chat Hỗ Trợ:** https://zalo.me/g/cv4lrfoqqkpcmusrg0pk\n- **Box Zalo Thông Báo:** https://zalo.me/g/kwmabcy5l7bqiiflpby1\n- **SĐT Zalo Hỗ Trợ:** `0338847237` (https://zalo.me/0338847237)\n- **TikTok Thông Báo & Hỗ Trợ:** https://www.tiktok.com/@zeroxhl?_r=1&_t=ZS-9CXzxDjWy6p\n\n*(Hiện tại Shop ZeroxHL chỉ hỗ trợ qua web, Zalo và TikTok — chưa sử dụng Telegram hoặc Discord.)*",
    working_hours_start: "08:00",
    working_hours_end: "23:00",
    anti_phishing_note:
      "Shop không bao giờ chủ động nhắn tin đòi mật khẩu hoặc mã OTP. Chỉ liên hệ qua Zalo 0338847237, 2 Box Zalo & TikTok @zeroxhl chính thức.",
  },
  bank_info: DEFAULT_BANK_INFO_SETTINGS,
  faq_items: DEFAULT_FAQ_ITEMS,
  policies: {
    terms_md: DEFAULT_TERMS_MD,
    privacy_md: DEFAULT_PRIVACY_MD,
    refund_md: DEFAULT_REFUND_MD,
  },
};

const LEGACY_SEED_VALUES = {
  storeTagline: new Set([
    "License Key & Sản phẩm số tự động 24/7",
    "License Key, Công Cụ Số & Dịch Vụ Kỹ Thuật",
    "Sản Phẩm Số Chính Hãng · Giao Tự Động 24/7",
    "Sản phẩm số giao tự động 24/7 & xử lý thủ công",
    "Shop Acc Game, Vật Phẩm Ingame & Cày Thuê — Roblox, Blox Fruits, Free Fire, Liên Quân",
    "Chuyên Cày Thuê Blox Fruits Uy Tín — Level, Mastery, Vũ Khí, Tộc V4, Draco & Combo 70K",
    "Cày Thuê Blox Fruits — Level, Mastery, Vũ Khí, Tộc V4, Draco & Combo 70K",
    "Cày Thuê Blox Fruits, Robux 120h (20K/100R$), Gamepass & Trái Vĩnh Viễn",
    "Cày Thuê Blox Fruits (9 Chủ Đề), Robux 120h (23K/100R$), Gamepass, 35 Trái Perm & 21 Trái Rương",
  ]),
  announcementBadge: new Set([
    "TỰ ĐỘNG 24/7 · DỊCH VỤ 08:00–23:00",
    "KHO KEY BẢN QUYỀN",
    "DUYỆT ĐƠN 08:00–23:00",
    "TỰ ĐỘNG 24/7",
    "SHOP GAME 24/7",
    "CÀY THUÊ BLOX FRUITS",
  ]),
  globalAnnouncementContentMd: new Set([
    DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS.content_md.trim(),
    "- Giờ hỗ trợ & duyệt đơn thủ công: **08:00 – 23:00 (GMT+7)** hằng ngày.\n- Nạp ví bội số **1.000 ₫** (gợi ý **20.000 ₫, 50.000 ₫, 100.000 ₫...**) bằng VietQR hoặc thẻ cào.\n- Cần hỏi về đơn hàng, mở **Chat hỗ trợ** gửi kèm mã đơn và hình ảnh.",
  ]),
  announcementText: new Set([
    "Nạp ví nhanh qua VietQR / ZaloPay — Mua & nhận License Key tự động ngay trong hóa đơn",
    "Thanh toán bằng số dư ví nhận License Key ngay · Khám phá danh mục & bảng giá tại Cửa hàng",
    "Mua bằng ví giao Key tự động 24/7 · ZaloPay tự động & VietQR duyệt trong giờ trực 08:00–23:00",
    "Mua bằng số dư ví giao Key tự động 24/7 · Nạp ví qua VietQR ngân hàng kèm mã đơn (08:00–23:00)",
    "Thanh toán bằng số dư ví · Nạp ví VietQR kèm mã đơn · Admin trực duyệt & bàn giao 08:00–23:00",
    "Giao Key Tự Động 24/7 (< 1 Giây) · Nạp ví VietQR tự động & hỗ trợ dịch vụ kỹ thuật 08:00–23:00",
    "Giao sản phẩm Tự Động 24/7 (< 1 Giây) · Nạp ví VietQR tự động & xử lý đơn thủ công 08:00–23:00",
    "Hàng tự động giao ngay 24/7 · Nạp ví VietQR tự động · Hỗ trợ 08:00–23:00",
    "Bán Acc tự động 24/7 · Vật phẩm Ingame & Cày thuê Roblox, Free Fire, Liên Quân · Hỗ trợ 08:00–23:00",
    "Chuyên Cày Thuê Blox Fruits từ 2K (Level, Mastery, CDK, Tộc V4, Draco, Combo 70K) · Nạp ví VietQR tự động 24/7",
    "Cày Thuê Blox Fruits từ 2K (Level, Mastery, CDK, Tộc V4, Draco, Combo 70K) · Nạp ví VietQR tự động 24/7",
    "Cày Thuê Blox Fruits từ 3K (Combo 105K) · Robux 120h (20K/100R$ giảm mua nhiều) · Gamepass & Trái Vĩnh Viễn",
    "Cày Thuê Blox Fruits từ 5K (Combo 160K) · Robux 120h (25K/100R$ giảm nhẹ mua nhiều) · Gamepass & Trái Vĩnh Viễn",
    "Cày Thuê Blox Fruits từ 5K (Combo 160K) · Acc Random 9K / 29K / 49K · Robux 120h (25K/100R$) · Gamepass & Trái Vĩnh Viễn",
    "Cày Thuê Blox Fruits từ 5K · Acc Random 9K / 29K / 49K (24/7) · Robux 120h (25K → 22.5K → 20K/100R$) · Gamepass & Trái Vĩnh Viễn",
    "Cày Thuê Blox Fruits từ 8K · Trái Rương (16 trái) · Robux 120h (25K → 22.5K → 20K/100R$) · Gamepass & Vật Phẩm · Acc Random 9K / 29K / 49K",
    "Cày Thuê Blox Fruits, Robux 120h (25K/100R$), Gamepass & Trái Vĩnh Viễn",
    "Cày Thuê Blox Fruits · Robux 23K→19.5K · 185 gói · Kiểm tra nick Roblox",
  ]),
  trust1Title: new Set(["Giao Key Trong 1 Giây", "Giao Key Tự Động 24/7", "Kiểm Duyệt & Bàn Giao Kỹ", "Giao Tự Động 24/7"]),
  trust1Desc: new Set([
    "Với sản phẩm giao tự động, thanh toán bằng số dư ví sẽ cấp mã ngay trong hóa đơn 24/7.",
    "Sản phẩm giao tự động cấp License Key tức thì ngay sau khi thanh toán; đơn dịch vụ được kiểm duyệt kỹ 08:00–23:00.",
    "Mỗi đơn hàng đều được quản trị viên kiểm tra và gửi License Key hoặc dịch vụ trực tiếp vào hóa đơn.",
    "Sản phẩm tự động bàn giao tức thì ngay sau khi thanh toán; đơn thủ công được kiểm duyệt kỹ 08:00–23:00.",
  ]),
  trust2Desc: new Set([
    "Chuyển khoản VietQR đối soát trong khung 08:00–23:00 (GMT+7) hoặc ZaloPay tự động khi mở.",
    "Vào Ví tạo đơn nạp, quét mã QR ngân hàng VietQR gắn sẵn số tiền & mã đơn khung 08:00–23:00 (GMT+7).",
  ]),
  howStep1Desc: new Set([
    "Tạo tài khoản nhanh chỉ với tên đăng nhập, nạp tiền qua QR Ngân hàng (duyệt khung 08:00–23:00) hoặc ZaloPay (khi bật).",
    "Tạo tài khoản nhanh chỉ với tên đăng nhập, vào Ví nhận mã QR ngân hàng VietQR kèm mã đơn nạp.",
  ]),
  howStep3Title: new Set([
    "Nhận key tức thì tại hóa đơn",
    "Admin duyệt & Bàn giao tại hóa đơn",
    "Nhận sản phẩm & Hóa đơn tức thì",
  ]),
  howStep3Desc: new Set([
    "Đơn hàng giao tự động cấp mã sau 1 giây bằng số dư ví; sao chép hoặc tải tệp .txt bất cứ lúc nào.",
    "Quản trị viên kiểm duyệt đơn trong khung 08:00–23:00 (GMT+7) và gửi Key/kết quả vào Hóa đơn & Kho đã mua.",
    "Đơn tự động giao ngay sau thanh toán (< 1s); đơn thủ công được Admin duyệt và gửi vào Hóa đơn & Kho đã mua.",
  ]),
  faq1Answer: new Set([
    "Ngay lập tức (1 giây, 24/7) đối với sản phẩm giao tự động khi bạn đã có số dư ví. Với đơn duyệt thủ công hoặc gói dịch vụ kỹ thuật, quản trị viên sẽ xử lý trong khung giờ trực 08:00–23:00 (GMT+7).",
    "Với sản phẩm giao tự động, hệ thống cấp License Key tức thì 24/7 (< 1 Giây) ngay trong Hóa đơn & Kho đã mua. Với đơn duyệt thủ công hoặc gói dịch vụ kỹ thuật theo SLA, quản trị viên trực xử lý trong khung 08:00–23:00 (GMT+7).",
    "Mọi đơn hàng và yêu cầu dịch vụ đều được Admin kiểm duyệt trực tiếp trong khung giờ 08:00–23:00 (GMT+7) để đảm bảo giao đúng Key/tài khoản chuẩn và kèm hướng dẫn cụ thể vào Hóa đơn & Kho đã mua.",
    "Với sản phẩm tự động, hệ thống bàn giao tức thì 24/7 (< 1 Giây) ngay trong Hóa đơn & Kho đã mua. Với sản phẩm thủ công, quản trị viên trực xử lý trong khung 08:00–23:00 (GMT+7).",
    "Hàng giao tự động sẽ có ngay trong mục Đơn hàng sau khi thanh toán. Hàng thủ công sẽ được shop kiểm tra và giao trong giờ làm việc 08:00–23:00 (GMT+7).",
  ]),
  faq2Answer: new Set([
    "Giao dịch qua cổng ZaloPay QR (khi kích hoạt) được cộng tự động sau vài giây. Với chuyển khoản ngân hàng VietQR duyệt tay, giao dịch sẽ được đối soát và cộng số dư trong khung giờ trực 08:00–23:00 hàng ngày.",
    "Khi bạn vào trang Ví trên web và tạo đơn nạp tiền, hệ thống tự sinh mã QR ngân hàng (VietQR) gắn sẵn số tiền và mã đơn đối soát. Giao dịch được kiểm tra và cộng số dư trong khung giờ trực 08:00–23:00 (GMT+7) hàng ngày (hoặc tự động sau vài giây khi bật Webhook ngân hàng).",
    "Khi bạn vào trang Ví trên web và tạo đơn nạp tiền, hệ thống tự sinh mã QR ngân hàng (VietQR) gắn sẵn số tiền và mã đơn đối soát. Giao dịch được kiểm tra và cộng số dư trong khung giờ trực 08:00–23:00 (GMT+7) hàng ngày.",
    "Khi tạo lệnh nạp bằng VietQR, bạn quét đúng mã QR và giữ nguyên nội dung chuyển khoản là tiền tự cộng vào ví. Nếu nạp thẻ cào, shop sẽ duyệt trong khung giờ 08:00–23:00 (GMT+7).",
  ]),
  faq3Answer: new Set([
    "Bạn chỉ cần gửi Ticket bảo hành kèm mã đơn hàng (HLOI-YYYYMMDD-XXXXXX) và ảnh/video chứng minh lỗi. Đội ngũ kỹ thuật sẽ cấp sản phẩm mới thay thế hoặc hoàn 100% tiền về số dư ví theo Chính sách hoàn tiền.",
    "Bạn nhắn qua mục Hỗ trợ kèm mã đơn hàng và ảnh chụp lỗi để shop kiểm tra. Tùy từng sản phẩm có ghi rõ điều kiện bảo hành trên trang sản phẩm hay không, shop sẽ hỗ trợ xử lý phù hợp.",
  ]),
  heroBadge: new Set([
    "Giao Key Tự Động 24/7",
    "Giao Key Tự Động 24/7 (< 1 Giây) · Hỗ Trợ Dịch Vụ 08:00–23:00",
    "Giao Key Qua Ví · Hỗ Trợ 08:00–23:00",
    "Duyệt Thủ Công · 08:00–23:00",
    "Giao Tự Động 24/7 · Hỗ Trợ 08:00–23:00",
    "Giao tự động 24/7 · Hỗ trợ 08:00–23:00",
    "Acc tự động 24/7 · Cày thuê & Vật phẩm 08:00–23:00",
    "Chuyên Cày Thuê Blox Fruits · Hỗ Trợ 08:00–23:00",
    "Cày Thuê Blox Fruits · Hỗ trợ 08:00–23:00",
  ]),
  heroTitle: new Set([
    "Nền Tảng License Key & Công Cụ Số Cao Cấp",
    "Sản Phẩm Số Chính Hãng, Giao Nhanh Tự Động",
    "Mua Nhanh, Nhận Hàng Tự Động 24/7",
    "Shop Acc Game, Vật Phẩm & Cày Thuê Uy Tín",
    "Cày Thuê Blox Fruits Uy Tín, Giá Tốt & An Toàn",
    "Cày Thuê Blox Fruits & Dịch Vụ Game",
    "Cày Thuê Blox Fruits, Robux 120h & Gamepass",
  ]),
  heroSubtitle: new Set([
    "Nạp ví nhanh chóng qua QR Ngân hàng hoặc ZaloPay, thanh toán bằng số dư ví và nhận key ngay sau 1 giây.",
    "Thanh toán bằng số dư ví để nhận License Key tự động sau 1 giây (24/7). Nạp chuyển khoản ngân hàng & dịch vụ kỹ thuật được trực duyệt khung 08:00–23:00 (GMT+7).",
    "Thanh toán bằng số dư ví hoặc quét VietQR tự động nhận License Key tức thì 24/7; gói dịch vụ kỹ thuật & bảo hành trực tiếp 08:00–23:00 (GMT+7).",
    "Thanh toán an toàn bằng số dư ví; quản trị viên trực duyệt nạp ví VietQR và bàn giao từng đơn hàng khung 08:00–23:00 (GMT+7).",
    "Thanh toán nhanh bằng số dư ví hoặc VietQR, nhận sản phẩm tức thì 24/7 và bảo hành rõ ràng ngay tại hóa đơn.",
    "Nạp ví bằng VietQR hoặc thẻ cào, thanh toán gọn nhẹ và nhận hàng ngay trong mục Đơn hàng.",
    "Acc giao tự động 24/7, nạp ví VietQR / thẻ cào nhanh gọn — Blox Fruits, Roblox, Free Fire, Liên Quân.",
    "Đủ gói từ 2K: Cày Level 1→Max, Mastery, CDK, Tộc V4, Draco & Combo 70K — nạp ví VietQR / thẻ cào và theo dõi tiến độ trực tiếp.",
    "Đủ gói từ 2K: Level, Mastery, CDK, Tộc V4, Draco và Combo 70K. Nạp ví VietQR hoặc thẻ cào, theo dõi tiến độ và ảnh bàn giao trực tiếp tại Đơn hàng.",
    "Cày thuê từ 3K (Combo 105K, Level, CDK, V4, Draco), Robux 120h rate 20K/100R$ giảm khi mua nhiều, đủ 7 Gamepass & 33 Trái Vĩnh Viễn.",
    "Cày thuê từ 5K (Combo 160K, Level, CDK, V4, Draco), Robux 120h rate 25K/100R$ giảm nhẹ gói lớn, đủ 7 Gamepass & 33 Trái Vĩnh Viễn.",
    "Gọn 6 nhóm: Cày thuê từ 5K (Combo 160K), Acc Random Mini 9K / Pro 29K / Ultra 49K (tự động 24/7), Robux 120h rate 25K/100R$, Gamepass & Trái Vĩnh Viễn.",
    "Gọn 6 nhóm: Cày thuê từ 5K, Acc Random Mini 9K / Pro 29K / Ultra 49K (tự động 24/7), Robux 120h rate 25K → 22.5K → 20K/100R$, Gamepass & Trái Vĩnh Viễn.",
    "Đủ 9 chủ đề: Cày thuê từ 5K (Level, Beli/Frag, Mastery/Raid, Vũ Khí/Quest, Tộc Race, Draco), Acc Random 9K/29K/49K (24/7), Robux 120h (25K → 22.5K → 20K) & Gamepass/Perm.",
    "3 mục rõ ràng: Robux 120h (25K → 22.5K → 20K) & Gamepass/Perm, 6 chủ đề Cày Thuê Blox Fruits từ 5K và 3 hạng Random Acc Mini 9K / Pro 29K / Ultra 49K (24/7).",
    "3 mục rõ ràng: Robux 120h (25K → 22.5K → 20K), Gamepass/Vật phẩm, Trái Perm & Trái Rương; 6 chủ đề Cày Thuê chất lượng từ 8K và 3 hạng Random Acc Mini 9K / Pro 29K / Ultra 49K (24/7).",
    "3 mục rõ ràng: Robux 120h (25K → 22.5K → 20K), Gamepass/Vật phẩm, Trái Perm & Trái Rương; 6 chủ đề Cày Thuê chất lượng từ 15K và 3 hạng Random Acc Mini 9K / Pro 29K / Ultra 49K (24/7).",
    "3 mục rõ ràng (185 gói): Robux 120h (23K → 19.5K), 18 Gamepass/Bundle, 35 Trái Perm & 21 Trái Rương; 9 chủ đề Cày Thuê từ 15K (có Kiểm tra nick Roblox) và 3 hạng Random Acc 9K–49K.",
  ]),
  heroPrimaryCta: new Set(["Khám phá cửa hàng"]),
  heroSecondaryCta: new Set(["Nạp ví ngay", "Nạp số dư ví"]),
  slotGojoLabel: new Set([
    "Bộ sưu tập nổi bật 01",
    "License Key & Bản Quyền Số",
    "Sản Phẩm Số & Bản Quyền",
  ]),
  slotGojoSubtitle: new Set([
    "Tối ưu hiệu năng & Trải nghiệm",
    "Từ 29.000 ₫ · Cấp mã tức thì qua ví 24/7",
    "Từ 29.000 ₫ · Cấp mã tức thì qua ví thành viên",
    "Từ 29.000 ₫ · Kiểm duyệt & giao qua hóa đơn",
    "Từ 29.000 ₫ · Giao tự động & Lưu hóa đơn",
    "",
  ]),
  slotSukunaLabel: new Set(["Bộ sưu tập nổi bật 02", "Sản Phẩm Giao Tự Động 24/7"]),
  slotSukunaSubtitle: new Set([
    "Công cụ hỗ trợ & Tiện ích",
    "Từ 49.000 ₫ · Nhận ngay sau khi thanh toán",
    "",
  ]),
  slotLeonLabel: new Set([
    "Dịch vụ theo yêu cầu",
    "Sản Phẩm Thủ Công & Theo Yêu Cầu",
  ]),
  slotLeonSubtitle: new Set([
    "Xử lý đơn SLA · Bảo hành minh bạch",
    "Từ 99.000 ₫ · Hỗ trợ khung 08:00–23:00",
    "",
  ]),
  showcaseEyebrow: new Set(["Bộ sưu tập nổi bật", "Danh mục trọng tâm"]),
  showcaseTitle: new Set([
    "Danh Mục Chủ Đề Chuyên Dụng",
    "Nhóm Sản Phẩm & Dịch Vụ Chính",
    "Nhóm Sản Phẩm Tự Động & Thủ Công",
  ]),
  showcaseDesc: new Set([
    "Khám phá các dòng License Key, công cụ tối ưu PC và gói cài đặt kỹ thuật.",
    "Khám phá đa dạng sản phẩm số giao tự động 24/7 và các gói xử lý thủ công uy tín.",
    "Cày thuê 9 chủ đề · Robux 120h (23K→19.5K) · 35 Trái Perm · 21 Trái Rương · Random Acc 24/7.",
  ]),
  featuredTitle: new Set([
    "License Key Được Quan Tâm Nhất",
    "Sản Phẩm Được Quan Tâm Nhất",
  ]),
  newestTitle: new Set(["Sản Phẩm Mới Cập Nhật"]),
  freeTitle: new Set(["Kho Sản Phẩm Miễn Phí", "Kho License Key Miễn Phí"]),
  howTitle: new Set([
    "Mua & Nhận License Key Trong 3 Bước",
    "Mua & Nhận Sản Phẩm Trong 3 Bước",
  ]),
  bottomCtaEyebrow: new Set(["Sẵn sàng kích hoạt"]),
  bottomCtaTitle: new Set([
    "Chọn Gói Sản Phẩm Phù Hợp & Nhận Bàn Giao Qua Hóa Đơn",
  ]),
  bottomCtaDesc: new Set([
    "Nạp số dư ví qua VietQR kèm mã đơn, thanh toán an toàn và được Admin kiểm duyệt bàn giao rõ ràng.",
  ]),
  faqEyebrow: new Set(["Giải đáp & Cam kết"]),
  faqTitle: new Set([
    "Câu Hỏi Thường Gặp Về Giao Key & Bảo Hành",
    "Câu Hỏi Thường Gặp Về Mua Hàng & Bảo Hành",
  ]),
  faqDescription: new Set([
    "Thông tin minh bạch về tốc độ xử lý giao dịch, nạp ví và quyền lợi bảo hành hoàn tiền.",
    "Giải đáp nhanh về cách nạp ví, mua hàng và liên hệ hỗ trợ khi cần.",
  ]),
  storeTitle: new Set(["Cửa hàng License Key", "Cửa hàng sản phẩm"]),
  storeSubtitle: new Set([
    "Lọc theo danh mục, Tự động / Thủ công, khoảng giá và trạng thái tồn kho theo nhu cầu.",
    "Lọc theo danh mục, hàng tự động / thủ công, mức giá và tình trạng còn hàng.",
  ]),
  bottomSecondaryCta: new Set(["Nạp ví ZaloPay"]),
  footerCopyright: new Set([
    "Giao License Key tự động 24/7.",
    "Giao Key tự động qua số dư ví 24/7 · Trực duyệt chuyển khoản & hỗ trợ 08:00–23:00 (GMT+7).",
    "Duyệt đơn & bàn giao trực tiếp qua ví · Hỗ trợ 08:00–23:00 (GMT+7).",
  ]),
  termsMd: new Set([
    "## Điều khoản sử dụng\n\nKhách hàng vui lòng tuân thủ quy định sử dụng License Key hợp lệ trên đúng thiết bị/tài khoản được cấp phép.",
    "",
  ]),
  privacyMd: new Set([
    "## Chính sách bảo mật (Nghị định 13/2023/NĐ-CP)\n\nHLoi Mods chỉ lưu trữ tên đăng nhập, lịch sử giao dịch ví và đơn hàng để cung cấp dịch vụ và đối soát thanh toán.",
    "",
  ]),
  refundMd: new Set([
    "## Chính sách hoàn tiền\n\nHỗ trợ hoàn tiền vào số dư ví trong trường hợp License Key phát sinh lỗi kỹ thuật từ nhà cung cấp và chưa thể thay thế.",
    "",
  ]),
};

/**
 * Upgrade untouched v5–v9 placeholder/seed strings stored in existing Supabase site_settings rows
 * while preserving any field customized by an administrator.
 */
export function upgradeLegacyDefaultSettings(
  settings: SiteSettings
): SiteSettings {
  const next: SiteSettings = {
    ...settings,
    theme: { ...DEFAULT_SITE_SETTINGS.theme },
    homepage_sections: { ...settings.homepage_sections },
    announcement: { ...settings.announcement },
    global_announcement: { ...settings.global_announcement },
    hero: { ...settings.hero },
    character_slots: {
      gojo: { ...settings.character_slots.gojo },
      sukuna: { ...settings.character_slots.sukuna },
      leon: { ...settings.character_slots.leon },
    },
    storefront_content: {
      ...settings.storefront_content,
      bottom_cta: { ...settings.storefront_content.bottom_cta },
    },
    footer: { ...settings.footer },
    policies: { ...settings.policies },
    support: { ...settings.support },
  };

  if (/^hloi\s*mod[sz]?$/i.test(next.store_name.trim())) {
    next.store_name = DEFAULT_SITE_SETTINGS.store_name;
    // Hide legacy dark fallback showcase cards ONLY when migrating old HLoi Mods seeds
    const allSlotsDefaultFallback = (["gojo", "sukuna", "leon"] as const).every(
      (key) =>
        next.character_slots[key].media_type === "fallback" &&
        !next.character_slots[key].media_url
    );
    if (allSlotsDefaultFallback) {
      next.homepage_sections.show_character_showcase = false;
    }
  }

  if (next.support.content_md.includes("HLoi Mods")) {
    next.support.content_md = next.support.content_md.replaceAll(
      "HLoi Mods",
      next.store_name
    );
  }

  if (LEGACY_SEED_VALUES.storeTagline.has(next.store_tagline.trim())) {
    next.store_tagline = DEFAULT_SITE_SETTINGS.store_tagline;
  }
  if (LEGACY_SEED_VALUES.announcementBadge.has(next.announcement.badge.trim())) {
    next.announcement.badge = DEFAULT_ANNOUNCEMENT_SETTINGS.badge;
  }
  if (LEGACY_SEED_VALUES.announcementText.has(next.announcement.text.trim())) {
    next.announcement.text = DEFAULT_ANNOUNCEMENT_SETTINGS.text;
  }
  if (
    next.global_announcement.enabled &&
    next.global_announcement.title.trim() === "Thông báo hằng ngày" &&
    LEGACY_SEED_VALUES.globalAnnouncementContentMd.has(
      next.global_announcement.content_md.trim()
    )
  ) {
    next.global_announcement.enabled = false;
  }
  if (LEGACY_SEED_VALUES.heroBadge.has(next.hero.badge.trim())) {
    next.hero.badge = DEFAULT_SITE_SETTINGS.hero.badge;
  }
  if (LEGACY_SEED_VALUES.heroTitle.has(next.hero.title.trim())) {
    next.hero.title = DEFAULT_SITE_SETTINGS.hero.title;
  }
  if (
    LEGACY_SEED_VALUES.heroSubtitle.has(next.hero.subtitle.trim()) ||
    /Robux 120h \((?:23K\s*→\s*19\.5K|25K\s*→\s*22\.5K\s*→\s*20K)\)/i.test(
      next.hero.subtitle
    )
  ) {
    next.hero.subtitle = DEFAULT_SITE_SETTINGS.hero.subtitle;
  }
  if (
    LEGACY_SEED_VALUES.heroPrimaryCta.has(next.hero.primary_cta_label.trim())
  ) {
    next.hero.primary_cta_label =
      DEFAULT_SITE_SETTINGS.hero.primary_cta_label;
  }
  if (
    LEGACY_SEED_VALUES.heroSecondaryCta.has(next.hero.secondary_cta_label.trim())
  ) {
    next.hero.secondary_cta_label =
      DEFAULT_SITE_SETTINGS.hero.secondary_cta_label;
  }
  if (
    LEGACY_SEED_VALUES.slotGojoLabel.has(next.character_slots.gojo.label.trim())
  ) {
    next.character_slots.gojo.label = DEFAULT_SITE_SETTINGS.character_slots.gojo.label;
    if (
      LEGACY_SEED_VALUES.slotGojoSubtitle.has(
        (next.character_slots.gojo.subtitle ?? "").trim()
      )
    ) {
      next.character_slots.gojo.subtitle =
        DEFAULT_SITE_SETTINGS.character_slots.gojo.subtitle;
    }
  }
  if (
    LEGACY_SEED_VALUES.slotSukunaLabel.has(
      next.character_slots.sukuna.label.trim()
    )
  ) {
    next.character_slots.sukuna.label =
      DEFAULT_SITE_SETTINGS.character_slots.sukuna.label;
    if (
      LEGACY_SEED_VALUES.slotSukunaSubtitle.has(
        (next.character_slots.sukuna.subtitle ?? "").trim()
      )
    ) {
      next.character_slots.sukuna.subtitle =
        DEFAULT_SITE_SETTINGS.character_slots.sukuna.subtitle;
    }
  }
  if (
    LEGACY_SEED_VALUES.slotLeonLabel.has(next.character_slots.leon.label.trim())
  ) {
    next.character_slots.leon.label = DEFAULT_SITE_SETTINGS.character_slots.leon.label;
    if (
      LEGACY_SEED_VALUES.slotLeonSubtitle.has(
        (next.character_slots.leon.subtitle ?? "").trim()
      )
    ) {
      next.character_slots.leon.subtitle =
        DEFAULT_SITE_SETTINGS.character_slots.leon.subtitle;
    }
  }
  if (
    LEGACY_SEED_VALUES.showcaseEyebrow.has(
      next.storefront_content.showcase_eyebrow.trim()
    )
  ) {
    next.storefront_content.showcase_eyebrow =
      DEFAULT_STOREFRONT_CONTENT.showcase_eyebrow;
  }
  if (
    LEGACY_SEED_VALUES.showcaseTitle.has(
      next.storefront_content.showcase_title.trim()
    )
  ) {
    next.storefront_content.showcase_title =
      DEFAULT_STOREFRONT_CONTENT.showcase_title;
  }
  if (
    LEGACY_SEED_VALUES.showcaseDesc.has(
      next.storefront_content.showcase_description.trim()
    )
  ) {
    next.storefront_content.showcase_description =
      DEFAULT_STOREFRONT_CONTENT.showcase_description;
  }
  if (
    LEGACY_SEED_VALUES.featuredTitle.has(
      next.storefront_content.featured_title.trim()
    )
  ) {
    next.storefront_content.featured_title =
      DEFAULT_STOREFRONT_CONTENT.featured_title;
  }
  if (
    LEGACY_SEED_VALUES.newestTitle.has(
      next.storefront_content.newest_title.trim()
    )
  ) {
    next.storefront_content.newest_title =
      DEFAULT_STOREFRONT_CONTENT.newest_title;
  }
  if (
    LEGACY_SEED_VALUES.freeTitle.has(next.storefront_content.free_title.trim())
  ) {
    next.storefront_content.free_title = DEFAULT_STOREFRONT_CONTENT.free_title;
  }
  if (
    LEGACY_SEED_VALUES.howTitle.has(
      next.storefront_content.how_it_works_title.trim()
    )
  ) {
    next.storefront_content.how_it_works_title =
      DEFAULT_STOREFRONT_CONTENT.how_it_works_title;
  }
  if (
    LEGACY_SEED_VALUES.bottomCtaEyebrow.has(
      next.storefront_content.bottom_cta.eyebrow.trim()
    )
  ) {
    next.storefront_content.bottom_cta.eyebrow = DEFAULT_BOTTOM_CTA.eyebrow;
  }
  if (
    LEGACY_SEED_VALUES.bottomCtaTitle.has(
      next.storefront_content.bottom_cta.title.trim()
    )
  ) {
    next.storefront_content.bottom_cta.title = DEFAULT_BOTTOM_CTA.title;
  }
  if (
    LEGACY_SEED_VALUES.bottomCtaDesc.has(
      next.storefront_content.bottom_cta.description.trim()
    )
  ) {
    next.storefront_content.bottom_cta.description =
      DEFAULT_BOTTOM_CTA.description;
  }
  if (
    LEGACY_SEED_VALUES.faqEyebrow.has(next.storefront_content.faq_eyebrow.trim())
  ) {
    next.storefront_content.faq_eyebrow = DEFAULT_STOREFRONT_CONTENT.faq_eyebrow;
  }
  if (
    LEGACY_SEED_VALUES.faqTitle.has(next.storefront_content.faq_title.trim())
  ) {
    next.storefront_content.faq_title = DEFAULT_STOREFRONT_CONTENT.faq_title;
  }
  if (
    LEGACY_SEED_VALUES.faqDescription.has(
      next.storefront_content.faq_description.trim()
    )
  ) {
    next.storefront_content.faq_description =
      DEFAULT_STOREFRONT_CONTENT.faq_description;
  }
  if (
    LEGACY_SEED_VALUES.storeTitle.has(
      next.storefront_content.store_title.trim()
    )
  ) {
    next.storefront_content.store_title = DEFAULT_STOREFRONT_CONTENT.store_title;
  }
  if (
    LEGACY_SEED_VALUES.storeSubtitle.has(
      next.storefront_content.store_subtitle.trim()
    )
  ) {
    next.storefront_content.store_subtitle =
      DEFAULT_STOREFRONT_CONTENT.store_subtitle;
  }
  if (
    LEGACY_SEED_VALUES.bottomSecondaryCta.has(
      next.storefront_content.bottom_cta.secondary_cta_label.trim()
    )
  ) {
    next.storefront_content.bottom_cta.secondary_cta_label =
      DEFAULT_BOTTOM_CTA.secondary_cta_label;
  }
  if (LEGACY_SEED_VALUES.footerCopyright.has(next.footer.copyright_text.trim())) {
    next.footer.copyright_text = DEFAULT_FOOTER_SETTINGS.copyright_text;
  }
  if (Array.isArray(next.footer.custom_links) && next.footer.custom_links.length > 0) {
    next.footer.custom_links = next.footer.custom_links.filter((link) => {
      const normalized = link.href.trim().toLowerCase().split("#")[0]?.split("?")[0] ?? "";
      return !(
        normalized === "llms.txt" ||
        normalized === "llms-full.txt" ||
        normalized.endsWith("/llms.txt") ||
        normalized.endsWith("/llms-full.txt") ||
        normalized.endsWith("/sitemap.xml") ||
        normalized.endsWith("/robots.txt") ||
        normalized.startsWith("/api/")
      );
    });
  }
  if (LEGACY_SEED_VALUES.termsMd.has(next.policies.terms_md.trim())) {
    next.policies.terms_md = DEFAULT_TERMS_MD;
  } else if (
    next.policies.terms_md.includes("riêng cổng ZaloPay QR tự động 24/7 khi mở")
  ) {
    next.policies.terms_md = next.policies.terms_md.replace(
      " (riêng cổng ZaloPay QR tự động 24/7 khi mở)",
      ""
    );
  }
  if (LEGACY_SEED_VALUES.privacyMd.has(next.policies.privacy_md.trim())) {
    next.policies.privacy_md = DEFAULT_PRIVACY_MD;
  } else if (
    next.policies.privacy_md.includes("Đối soát nạp tiền ngân hàng/ZaloPay")
  ) {
    next.policies.privacy_md = next.policies.privacy_md.replace(
      "Đối soát nạp tiền ngân hàng/ZaloPay",
      "Đối soát nạp tiền ngân hàng VietQR theo mã đơn"
    );
  }
  if (LEGACY_SEED_VALUES.refundMd.has(next.policies.refund_md.trim())) {
    next.policies.refund_md = DEFAULT_REFUND_MD;
  }
  if (next.policies.privacy_md.includes("HLoi Mods")) {
    next.policies.privacy_md = next.policies.privacy_md.replaceAll(
      "HLoi Mods",
      next.store_name
    );
  }
  if (next.policies.terms_md.includes("HLoi Mods")) {
    next.policies.terms_md = next.policies.terms_md.replaceAll(
      "HLoi Mods",
      next.store_name
    );
  }
  if (next.policies.refund_md.includes("HLoi Mods")) {
    next.policies.refund_md = next.policies.refund_md.replaceAll(
      "HLoi Mods",
      next.store_name
    );
  }
  if (
    next.storefront_content.trust_items[0] &&
    (LEGACY_SEED_VALUES.trust1Title.has(
      next.storefront_content.trust_items[0].title.trim()
    ) ||
      LEGACY_SEED_VALUES.trust1Desc.has(
        next.storefront_content.trust_items[0].description.trim()
      ))
  ) {
    next.storefront_content.trust_items = next.storefront_content.trust_items.map(
      (item, idx) =>
        idx === 0
          ? {
              ...item,
              title: DEFAULT_TRUST_ITEMS[0]!.title,
              description: DEFAULT_TRUST_ITEMS[0]!.description,
            }
          : item
    );
  }
  if (
    next.storefront_content.trust_items[1] &&
    LEGACY_SEED_VALUES.trust2Desc.has(
      next.storefront_content.trust_items[1].description.trim()
    )
  ) {
    next.storefront_content.trust_items = next.storefront_content.trust_items.map(
      (item, idx) =>
        idx === 1
          ? { ...item, description: DEFAULT_TRUST_ITEMS[1]!.description }
          : item
    );
  }
  if (
    next.storefront_content.how_it_works_steps[0] &&
    LEGACY_SEED_VALUES.howStep1Desc.has(
      next.storefront_content.how_it_works_steps[0].description.trim()
    )
  ) {
    next.storefront_content.how_it_works_steps =
      next.storefront_content.how_it_works_steps.map((step, idx) =>
        idx === 0
          ? { ...step, description: DEFAULT_HOW_IT_WORKS_STEPS[0]!.description }
          : step
      );
  }
  if (
    next.storefront_content.how_it_works_steps[2] &&
    (LEGACY_SEED_VALUES.howStep3Title.has(
      next.storefront_content.how_it_works_steps[2].title.trim()
    ) ||
      LEGACY_SEED_VALUES.howStep3Desc.has(
        next.storefront_content.how_it_works_steps[2].description.trim()
      ))
  ) {
    next.storefront_content.how_it_works_steps =
      next.storefront_content.how_it_works_steps.map((step, idx) =>
        idx === 2
          ? {
              ...step,
              title: DEFAULT_HOW_IT_WORKS_STEPS[2]!.title,
              description: DEFAULT_HOW_IT_WORKS_STEPS[2]!.description,
            }
          : step
      );
  }
  if (
    next.faq_items[0] &&
    LEGACY_SEED_VALUES.faq1Answer.has(next.faq_items[0].answer.trim())
  ) {
    next.faq_items = next.faq_items.map((item, idx) =>
      idx === 0
        ? {
            ...item,
            question: DEFAULT_FAQ_ITEMS[0]!.question,
            answer: DEFAULT_FAQ_ITEMS[0]!.answer,
          }
        : item
    );
  }
  if (
    next.faq_items[1] &&
    LEGACY_SEED_VALUES.faq2Answer.has(next.faq_items[1].answer.trim())
  ) {
    next.faq_items = next.faq_items.map((item, idx) =>
      idx === 1
        ? {
            ...item,
            question: DEFAULT_FAQ_ITEMS[1]!.question,
            answer: DEFAULT_FAQ_ITEMS[1]!.answer,
          }
        : item
    );
  }
  if (
    next.faq_items[2] &&
    LEGACY_SEED_VALUES.faq3Answer.has(next.faq_items[2].answer.trim())
  ) {
    next.faq_items = next.faq_items.map((item, idx) =>
      idx === 2
        ? {
            ...item,
            question: DEFAULT_FAQ_ITEMS[2]!.question,
            answer: DEFAULT_FAQ_ITEMS[2]!.answer,
          }
        : item
    );
  }

  return next;
}

function isPlainSettingsObject(
  value: unknown
): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export function deepMergePlainObjects(
  base: Record<string, unknown>,
  override: Record<string, unknown>,
  maxDepth = 3,
  currentDepth = 0
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...base };

  for (const [key, value] of Object.entries(override)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") {
      continue;
    }
    if (value === undefined) {
      continue;
    }
    const baseVal = result[key];
    if (
      currentDepth < maxDepth &&
      isPlainSettingsObject(baseVal) &&
      isPlainSettingsObject(value)
    ) {
      result[key] = deepMergePlainObjects(
        baseVal,
        value,
        maxDepth,
        currentDepth + 1
      );
    } else {
      result[key] = value;
    }
  }

  return result;
}

export function parseSiteSettingsWithFallback(raw: unknown): SiteSettings {
  if (!isPlainSettingsObject(raw)) {
    return DEFAULT_SITE_SETTINGS;
  }

  const parsed = SiteSettingsSchema.safeParse(raw);
  if (parsed.success) {
    return upgradeLegacyDefaultSettings(parsed.data);
  }

  const mergedCandidate = deepMergePlainObjects(
    DEFAULT_SITE_SETTINGS as unknown as Record<string, unknown>,
    raw,
    3
  );

  const mergedParsed = SiteSettingsSchema.safeParse(mergedCandidate);
  if (mergedParsed.success) {
    return upgradeLegacyDefaultSettings(mergedParsed.data);
  }

  return DEFAULT_SITE_SETTINGS;
}

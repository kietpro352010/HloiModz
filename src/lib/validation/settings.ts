import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";
import { z } from "@/lib/validation/zod-config";

export const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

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

import {
  type CharacterSlotLike,
  countActiveCharacterSlots,
  DEFAULT_ANNOUNCEMENT_SETTINGS,
  DEFAULT_BANK_INFO_SETTINGS,
  DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS,
  DEFAULT_HERO_HIGHLIGHTS,
  isCharacterSlotActive,
} from "@/lib/settings/defaults";

export {
  type CharacterSlotLike,
  countActiveCharacterSlots,
  DEFAULT_ANNOUNCEMENT_SETTINGS,
  DEFAULT_BANK_INFO_SETTINGS,
  DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS,
  DEFAULT_HERO_HIGHLIGHTS,
  isCharacterSlotActive,
};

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
  eyebrow: z.string().trim().max(60).default("Sẵn sàng kích hoạt"),
  title: z
    .string()
    .trim()
    .min(1, "Tiêu đề CTA cuối trang không được trống.")
    .max(160)
    .default("Chọn Gói Sản Phẩm Phù Hợp & Nhận Bàn Giao Qua Hóa Đơn"),
  description: z
    .string()
    .trim()
    .max(320)
    .default(
      "Nạp số dư ví qua VietQR kèm mã đơn, thanh toán an toàn và được Admin kiểm duyệt bàn giao rõ ràng."
    ),
  primary_cta_label: z.string().trim().min(1).max(60).default("Xem cửa hàng"),
  primary_cta_href: SafeHrefSchema.default("/store"),
  secondary_cta_label: z.string().trim().min(1).max(60).default("Nạp ví"),
  secondary_cta_href: SafeHrefSchema.default("/deposit"),
});

export const DEFAULT_TRUST_ITEMS: z.infer<typeof TrustItemSchema>[] = [
  {
    title: "Giao Tự Động 24/7",
    description:
      "Sản phẩm tự động bàn giao tức thì ngay sau khi thanh toán; đơn thủ công được kiểm duyệt kỹ 08:00–23:00.",
  },
  {
    title: "Nạp Ví VietQR Minh Bạch",
    description:
      "Vào Ví tạo đơn nạp, quét mã QR ngân hàng VietQR gắn sẵn số tiền & mã đơn khung 08:00–23:00 (GMT+7).",
  },
  {
    title: "Bảo Mật Tài Khoản",
    description:
      "Đăng nhập bằng tên tài khoản riêng, ghi nhận lịch sử chi tiêu và biến động ví rõ ràng.",
  },
  {
    title: "Hỗ Trợ 08:00–23:00",
    description:
      "Quản lý hóa đơn tập trung, tải lại sản phẩm dễ dàng và xử lý Ticket bảo hành mỗi ngày.",
  },
];

export const DEFAULT_HOW_IT_WORKS_STEPS: z.infer<typeof HowItWorksStepSchema>[] = [
  {
    title: "Đăng ký & Nạp số dư ví",
    description:
      "Tạo tài khoản nhanh chỉ với tên đăng nhập, vào Ví nhận mã QR ngân hàng VietQR kèm mã đơn nạp.",
  },
  {
    title: "Chọn gói sản phẩm phù hợp",
    description:
      "Lọc theo Sản phẩm tự động hoặc Thủ công, xem chi tiết gói và đặt mua chỉ với 1 chạm.",
  },
  {
    title: "Nhận sản phẩm & Hóa đơn tức thì",
    description:
      "Đơn tự động giao ngay sau thanh toán (< 1s); đơn thủ công được Admin duyệt và gửi vào Hóa đơn & Kho đã mua.",
  },
];

export const DEFAULT_BOTTOM_CTA: z.infer<typeof BottomCtaSchema> = {
  eyebrow: "Sẵn sàng đặt hàng",
  title: "Chọn Gói Sản Phẩm Phù Hợp & Theo Dõi Tiến Độ Tại Hóa Đơn",
  description:
    "Nạp số dư ví qua VietQR kèm mã đơn, thanh toán an toàn và nhận sản phẩm ngay tại hóa đơn.",
  primary_cta_label: "Xem cửa hàng",
  primary_cta_href: "/store",
  secondary_cta_label: "Nạp ví",
  secondary_cta_href: "/deposit",
};

export const DEFAULT_STOREFRONT_CONTENT = {
  trust_items: DEFAULT_TRUST_ITEMS,
  showcase_eyebrow: "Danh mục trọng tâm",
  showcase_title: "Nhóm Sản Phẩm Tự Động & Thủ Công",
  showcase_description:
    "Khám phá đa dạng sản phẩm số giao tự động 24/7 và các gói xử lý thủ công uy tín.",
  featured_eyebrow: "Sản phẩm nổi bật",
  featured_title: "Sản Phẩm Được Quan Tâm Nhất",
  free_eyebrow: "Miễn phí · Không cần đăng nhập",
  free_title: "Kho Sản Phẩm Miễn Phí",
  free_subtitle: "Nhận mã nhanh · Không cần đăng nhập",
  newest_eyebrow: "Mới cập nhật",
  newest_title: "Sản Phẩm Mới Cập Nhật",
  reviews_eyebrow: "Phản hồi thực tế",
  reviews_title: "Đánh Giá Từ Khách Hàng Đã Mua",
  how_it_works_eyebrow: "Quy trình 3 bước",
  how_it_works_title: "Mua & Nhận Sản Phẩm Trong 3 Bước",
  how_it_works_steps: DEFAULT_HOW_IT_WORKS_STEPS,
  faq_eyebrow: "Giải đáp & Cam kết",
  faq_title: "Câu Hỏi Thường Gặp Về Mua Hàng & Bảo Hành",
  faq_description:
    "Thông tin minh bạch về tốc độ xử lý giao dịch, nạp ví và quyền lợi bảo hành hoàn tiền.",
  store_title: "Cửa hàng sản phẩm",
  store_subtitle:
    "Lọc theo danh mục, Tự động / Thủ công, khoảng giá và trạng thái tồn kho theo nhu cầu.",
  custom_nav_links: [] as z.infer<typeof NavLinkItemSchema>[],
  bottom_cta: DEFAULT_BOTTOM_CTA,
};

export const StorefrontContentSchema = z.object({
  trust_items: z
    .array(TrustItemSchema)
    .min(1, "Cần ít nhất 1 mục ưu điểm.")
    .max(4, "Tối đa 4 mục ưu điểm.")
    .default(DEFAULT_TRUST_ITEMS),
  showcase_eyebrow: z.string().trim().max(60).default("Bộ sưu tập nổi bật"),
  showcase_title: z
    .string()
    .trim()
    .max(120)
    .default("Nhóm Sản Phẩm Tự Động & Thủ Công"),
  showcase_description: z
    .string()
    .trim()
    .max(240)
    .default(
      "Khám phá đa dạng sản phẩm số giao tự động 24/7 và các gói xử lý thủ công uy tín."
    ),
  featured_eyebrow: z.string().trim().max(60).default("Sản phẩm nổi bật"),
  featured_title: z
    .string()
    .trim()
    .min(1, "Tiêu đề Sản phẩm nổi bật không được trống.")
    .max(120)
    .default("Sản Phẩm Được Quan Tâm Nhất"),
  free_eyebrow: z
    .string()
    .trim()
    .max(60)
    .default("Miễn phí · Không cần đăng nhập"),
  free_title: z
    .string()
    .trim()
    .min(1, "Tiêu đề Kho Miễn phí không được trống.")
    .max(120)
    .default("Kho Sản Phẩm Miễn Phí"),
  free_subtitle: z
    .string()
    .trim()
    .max(160)
    .default("Nhận nhanh · Không cần đăng nhập"),
  newest_eyebrow: z.string().trim().max(60).default("Mới cập nhật"),
  newest_title: z
    .string()
    .trim()
    .min(1, "Tiêu đề Sản phẩm mới không được trống.")
    .max(120)
    .default("Sản Phẩm Mới Cập Nhật"),
  reviews_eyebrow: z.string().trim().max(60).default("Phản hồi thực tế"),
  reviews_title: z
    .string()
    .trim()
    .min(1, "Tiêu đề Đánh giá không được trống.")
    .max(120)
    .default("Đánh Giá Từ Khách Hàng Đã Mua"),
  how_it_works_eyebrow: z.string().trim().max(60).default("Quy trình 3 bước"),
  how_it_works_title: z
    .string()
    .trim()
    .min(1, "Tiêu đề Quy trình không được trống.")
    .max(120)
    .default("Mua & Nhận Sản Phẩm Trong 3 Bước"),
  how_it_works_steps: z
    .array(HowItWorksStepSchema)
    .min(1, "Cần ít nhất 1 bước quy trình.")
    .max(4, "Tối đa 4 bước quy trình.")
    .default(DEFAULT_HOW_IT_WORKS_STEPS),
  faq_eyebrow: z.string().trim().max(60).default("Giải đáp & Cam kết"),
  faq_title: z
    .string()
    .trim()
    .min(1, "Tiêu đề FAQ không được trống.")
    .max(120)
    .default("Câu Hỏi Thường Gặp Về Mua Hàng & Bảo Hành"),
  faq_description: z
    .string()
    .trim()
    .max(260)
    .default(
      "Thông tin minh bạch về tốc độ xử lý giao dịch, nạp ví và quyền lợi bảo hành hoàn tiền."
    ),
  store_title: z
    .string()
    .trim()
    .min(1, "Tiêu đề trang Cửa hàng không được trống.")
    .max(100)
    .default("Cửa hàng sản phẩm"),
  store_subtitle: z
    .string()
    .trim()
    .max(240)
    .default(
      "Lọc theo danh mục, Tự động / Thủ công, khoảng giá và trạng thái tồn kho theo nhu cầu."
    ),
  custom_nav_links: z
    .array(NavLinkItemSchema)
    .max(4, "Tối đa 4 liên kết menu tùy chỉnh.")
    .default([]),
  bottom_cta: BottomCtaSchema.default(DEFAULT_BOTTOM_CTA),
});

export const DEFAULT_FOOTER_SETTINGS = {
  copyright_text:
    "Duyệt đơn & bàn giao trực tiếp qua ví · Hỗ trợ 08:00–23:00 (GMT+7).",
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
      "Duyệt đơn & bàn giao trực tiếp qua ví · Hỗ trợ 08:00–23:00 (GMT+7)."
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
  badge: z.string().trim().max(40).default("TỰ ĐỘNG 24/7"),
  text: z
    .string()
    .trim()
    .max(240)
    .default(
      "Giao sản phẩm Tự Động 24/7 (< 1 Giây) · Nạp ví VietQR tự động & xử lý đơn thủ công 08:00–23:00"
    ),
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
    question: "Sau khi thanh toán bằng ví, bao lâu tôi nhận được đơn hàng?",
    answer:
      "Với sản phẩm tự động, hệ thống bàn giao tức thì 24/7 (< 1 Giây) ngay trong Hóa đơn & Kho đã mua. Với sản phẩm thủ công, quản trị viên trực xử lý trong khung 08:00–23:00 (GMT+7).",
  },
  {
    question: "Nạp ví mất bao lâu để số dư được cộng?",
    answer:
      "Khi bạn vào trang Ví trên web và tạo đơn nạp tiền, hệ thống tự sinh mã QR ngân hàng (VietQR) gắn sẵn số tiền và mã đơn đối soát. Giao dịch được kiểm tra và cộng số dư trong khung giờ trực 08:00–23:00 (GMT+7) hàng ngày.",
  },
  {
    question: "Nếu sản phẩm gặp lỗi kỹ thuật thì chính sách bảo hành thế nào?",
    answer:
      "Bạn chỉ cần gửi Ticket bảo hành kèm mã đơn hàng (HLOI-YYYYMMDD-XXXXXX) và ảnh/video chứng minh lỗi. Đội ngũ kỹ thuật sẽ cấp sản phẩm mới thay thế hoặc hoàn 100% tiền về số dư ví theo Chính sách hoàn tiền.",
  },
  {
    question: "Tôi có thể xem lại hoặc tải xuống sản phẩm đã mua trước đó không?",
    answer:
      "Có. Toàn bộ sản phẩm và hóa đơn đã mua được lưu trữ an toàn theo tài khoản của bạn trong mục Đơn hàng và Kho sản phẩm đã mua. Bạn có thể xem lại, sao chép hoặc tải xuống tệp đính kèm bất cứ lúc nào.",
  },
  {
    question: "Dữ liệu tài khoản và giao dịch của tôi được bảo mật ra sao?",
    answer:
      "Tài khoản được bảo vệ chặt chẽ theo quyền riêng tư từng người dùng theo Nghị định 13/2023/NĐ-CP, kèm sổ cái biến động số dư minh bạch cho mọi giao dịch nạp tiền, mua hàng và hoàn ví.",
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

export const DEFAULT_TERMS_MD = `## 1. Phạm vi áp dụng & Phân loại sản phẩm
Trang web **KetStore** cung cấp nền tảng phân phối sản phẩm kỹ thuật số, tài khoản, công cụ tối ưu máy tính và các gói xử lý theo yêu cầu. Khi đăng ký tài khoản hoặc tạo đơn hàng, khách hàng xác nhận đã đọc, hiểu và đồng ý tuân thủ toàn bộ điều khoản dưới đây.

Các sản phẩm trên cửa hàng được chia thành **2 hình thức minh bạch**:
- **Sản phẩm Tự động:** Thanh toán bằng số dư ví để hệ thống tự động bàn giao nội dung/tài nguyên ngay lập tức (< 1 giây, 24/7) vào Hóa đơn & Kho sản phẩm đã mua.
- **Sản phẩm Thủ công:** Các gói dịch vụ kỹ thuật, cấu hình hoặc đơn hàng duyệt tay do quản trị viên kiểm tra và bàn giao trực tiếp vào Hóa đơn trong khung giờ trực **08:00–23:00 (GMT+7)**.

## 2. Tài khoản & Ví điện tử thành viên
- Khách hàng tự chịu trách nhiệm bảo mật tên đăng nhập, mật khẩu và phiên đăng nhập cá nhân để tránh tranh chấp quyền sở hữu đơn hàng.
- Số dư ví trên hệ thống chỉ được dùng để thanh toán sản phẩm niêm yết tại KetStore và không hỗ trợ quy đổi ngược thành tiền mặt, trừ trường hợp hoàn tiền theo chính sách bảo hành hợp lệ.
- Khi nạp tiền vào Ví trên web qua mã QR ngân hàng (VietQR), khách hàng cần quét đúng mã QR của đơn nạp hoặc nhập **chính xác số tiền và mã đơn chuyển khoản** hệ thống cấp. Giao dịch chuyển khoản được đối soát và cộng số dư nhanh chóng hoặc trong khung giờ trực **08:00–23:00 (GMT+7)**.

## 3. Quy tắc sử dụng sản phẩm & Giới hạn thiết bị
- Mỗi sản phẩm bàn giao chỉ phục vụ cho **một đơn hàng duy nhất** sau khi thanh toán thành công.
- Một số phần mềm áp dụng cơ chế khóa thiết bị hoặc giới hạn số máy sử dụng cùng lúc theo quy định riêng. Vui lòng đọc kỹ phần **Thông số & Hướng dẫn** trước khi sử dụng.
- Khách hàng có trách nhiệm lưu giữ hoặc sao lưu tệp cấu hình cá nhân trước khi cài lại hệ điều hành hay thay đổi phần cứng.

## 4. Hành vi bị nghiêm cấm
- Chia sẻ, rò rỉ hoặc bán lại trái phép sản phẩm, liên kết tải nội bộ hay tài liệu hướng dẫn thuộc đơn hàng cá nhân.
- Lợi dụng lỗi kỹ thuật, thực hiện thao tác spam đăng ký/đăng nhập, giả mạo biên lai chuyển khoản hoặc cố tình khiếu nại gian lận sau khi đơn hàng đã được bàn giao thành công.
- Tài khoản vi phạm có thể bị tạm khóa quyền truy cập hoặc từ chối bảo hành để bảo vệ an toàn chung cho cộng đồng.

## 5. Giới hạn trách nhiệm & Hỗ trợ khiếu nại
- KetStore không chịu trách nhiệm đối với rủi ro phát sinh do khách hàng tải tệp từ nguồn không chính thống ngoài hệ thống hoặc sử dụng trái với điều khoản của bên thứ ba.
- Mọi thắc mắc, khiếu nại về đơn hàng hoặc giao dịch ví vui lòng gửi **Ticket bảo hành** tại [/tickets](/tickets) kèm mã đơn hàng để đội ngũ trực xử lý trong khung **08:00–23:00 (GMT+7)** hàng ngày.`;

export const DEFAULT_PRIVACY_MD = `## 1. Cam kết tuân thủ Nghị định 13/2023/NĐ-CP
**KetStore** tôn trọng và cam kết bảo vệ dữ liệu cá nhân của khách hàng theo đúng tinh thần **Nghị định 13/2023/NĐ-CP** của Chính phủ về bảo vệ dữ liệu cá nhân. Chính sách này giải thích rõ dữ liệu nào được thu thập, mục đích sử dụng và quyền kiểm soát của bạn.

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

KetStore **không bán, cho thuê hoặc chia sẻ** thông tin tài khoản, lịch sử mua hàng hay dữ liệu cá nhân của khách hàng cho bên thứ ba phục vụ mục đích quảng cáo.

## 4. Lưu trữ & Bảo vệ an toàn thông tin
- Toàn bộ kết nối giữa trình duyệt và máy chủ được mã hóa qua HTTPS kèm các lớp phòng vệ tiêu chuẩn (CSP, HSTS, X-Frame-Options).
- Dữ liệu đơn hàng và sản phẩm đã mua được phân quyền truy cập nghiêm ngặt theo đúng chủ sở hữu tài khoản; thành viên khác không thể xem lịch sử hay đơn hàng của bạn.
- Sổ cái ví và chứng từ đơn hàng được lưu trữ nhằm đảm bảo khả năng tra cứu hóa đơn và đối soát khiếu nại lâu dài.

## 5. Quyền của chủ thể dữ liệu & Thời gian phản hồi
Bạn có toàn quyền:
- Kiểm tra, cập nhật tên hiển thị hoặc thay đổi mật khẩu bất cứ lúc nào tại trang [Tài khoản](/account).
- Yêu cầu giải thích, trích xuất lịch sử giao dịch cá nhân hoặc đề nghị khóa tài khoản ngừng sử dụng dịch vụ thông qua [Trung tâm hỗ trợ](/support) trong giờ trực **08:00–23:00 (GMT+7)**.
- Mọi yêu cầu hợp lệ về dữ liệu cá nhân được tiếp nhận và phản hồi chậm nhất trong vòng **72 giờ làm việc** kể từ khi gửi yêu cầu xác thực.`;

export const DEFAULT_REFUND_MD = `## 1. Nguyên tắc chung đối với sản phẩm số & dịch vụ
Vì **sản phẩm kỹ thuật số** mang tính định danh duy nhất ngay tại thời điểm bàn giao nội dung, đơn hàng đã bàn giao thành công mặc định **không hoàn tiền vì lý do thay đổi ý định cá nhân**. Tuy nhiên, KetStore cam kết **bảo hành 1-đổi-1 hoặc hoàn 100% giá trị vào số dư ví** nếu lỗi xuất phát từ sản phẩm hoặc hệ thống.

## 2. Các trường hợp được bảo hành đổi mới hoặc hoàn ví 100%
Khách hàng được quyền yêu cầu cấp lại sản phẩm mới miễn phí hoặc hoàn đủ số tiền đã thanh toán vào **Số dư ví KetStore** trong các trường hợp sau:
- **Sản phẩm lỗi kỹ thuật:** Mã/tài nguyên bàn giao không hợp lệ, đã bị vô hiệu hóa trước thời điểm giao hoặc không hoạt động trên đúng điều kiện mà trang sản phẩm đã cam kết.
- **Hết tồn kho đối với đơn thủ công / đặt trước:** Nếu đơn hàng chờ duyệt chưa thể bàn giao trong thời hạn cam kết và khách hàng không muốn chờ bổ sung kho.
- **Quá hạn cam kết SLA:** Đơn hàng thủ công có cam kết thời gian xử lý không được bàn giao đúng hạn do nguyên nhân từ phía cửa hàng.
- **Trừ tiền trùng lặp do lỗi kỹ thuật:** Hệ thống phát sinh hai giao dịch trừ ví giống nhau cho cùng một thao tác mua hàng.

## 3. Các trường hợp từ chối hoàn tiền & bảo hành
- Sản phẩm đã được kích hoạt và xác nhận hoạt động thành công tại thời điểm bàn giao.
- Khách hàng tự chia sẻ tài nguyên cho người khác, vi phạm giới hạn thiết bị hoặc làm lộ thông tin công khai dẫn đến bị khóa.
- Khách hàng mua nhầm sản phẩm khác nhu cầu hoặc thiết bị không đáp ứng điều kiện tối thiểu đã ghi chú rõ trước khi mua.
- Tài khoản bên thứ ba bị xử phạt do vi phạm quy tắc sử dụng của nhà phát hành.

## 4. Quy trình gửi yêu cầu bảo hành & Cam kết thời gian xử lý (SLA)
1. Truy cập mục [Hỗ trợ đơn hàng](/tickets) hoặc [Trung tâm hỗ trợ](/support).
2. Cung cấp **Mã đơn hàng ("HLOI-YYYYMMDD-XXXXXX")**, mô tả lỗi và đính kèm ảnh chụp/video màn hình lúc sử dụng hoặc thông báo lỗi.
3. Đội ngũ kỹ thuật tiếp nhận và phản hồi lần đầu trong **15 – 60 phút** thuộc khung giờ trực **08:00–23:00 (GMT+7)** mỗi ngày (các yêu cầu gửi ngoài giờ sẽ được ưu tiên xử lý ngay từ **08:00** sáng hôm sau).
4. Sau khi xác minh lỗi hợp lệ, chúng tôi đổi mới hoặc thực hiện hoàn tiền trong vòng **tối đa 2 giờ làm việc**.

## 5. Phương thức hoàn tiền & Xử lý nạp chuyển khoản nhầm
- Mọi khoản hoàn tiền hợp lệ được cộng trực tiếp **ngay lập tức** vào **Số dư ví thành viên** sau khi duyệt hoàn và ghi nhận minh bạch trong Sổ cái ví để bạn đối chiếu hoặc chọn mua gói sản phẩm thay thế.
- Trường hợp chuyển khoản ngân hàng sai nội dung đối soát hoặc dư tiền, vui lòng giữ lại biên lai chuyển khoản và gửi qua [Ticket hỗ trợ](/tickets); giao dịch đối soát bù được xử lý trong **15 – 60 phút** khung giờ trực **08:00–23:00 (GMT+7)**.`;

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  store_name: "KetStore",
  store_tagline: "Sản Phẩm Số Chính Hãng · Giao Tự Động 24/7",
  logo_url: null,
  favicon_url: null,
  og_image_url: null,
  maintenance_mode: false,
  maintenance_message:
    "Hệ thống đang bảo trì định kỳ. Vui lòng quay lại sau ít phút.",
  deposit_min_vnd: 1000,
  deposit_max_vnd: 10000000,
  topup_bonus_tiers: [],
  vip_tiers_enabled: false,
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
    badge: "Giao Tự Động 24/7 · Hỗ Trợ 08:00–23:00",
    title: "Sản Phẩm Số Chính Hãng, Giao Nhanh Tự Động",
    subtitle:
      "Thanh toán nhanh bằng số dư ví hoặc VietQR, nhận sản phẩm tức thì 24/7 và bảo hành rõ ràng ngay tại hóa đơn.",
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
      label: "Sản Phẩm Số & Bản Quyền",
      cta_label: "",
      subtitle: "Từ 29.000 ₫ · Giao tự động & Lưu hóa đơn",
      href: "/store",
      media_url: null,
      media_type: "fallback",
      poster_url: null,
    },
    sukuna: {
      enabled: true,
      badge: "",
      label: "Sản Phẩm Giao Tự Động 24/7",
      cta_label: "",
      subtitle: "Từ 49.000 ₫ · Nhận ngay sau khi thanh toán",
      href: "/store?mode=auto",
      media_url: null,
      media_type: "fallback",
      poster_url: null,
    },
    leon: {
      enabled: true,
      badge: "",
      label: "Sản Phẩm Thủ Công & Theo Yêu Cầu",
      cta_label: "",
      subtitle: "Từ 99.000 ₫ · Hỗ trợ khung 08:00–23:00",
      href: "/store?mode=manual",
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
    zalo_url: "",
    tiktok_url: "",
    floating_dock_buttons: [],
    email: "",
    content_md:
      "## Hỗ trợ khách hàng KetStore\n\nNếu gặp sự cố khi nạp ví hoặc sử dụng sản phẩm đã mua, vui lòng cung cấp mã đơn hàng qua kênh hỗ trợ.",
    working_hours_start: "08:00",
    working_hours_end: "23:00",
    anti_phishing_note:
      "Shop không bao giờ chủ động nhắn tin đòi mật khẩu hoặc mã OTP.",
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
  ]),
  announcementBadge: new Set([
    "TỰ ĐỘNG 24/7 · DỊCH VỤ 08:00–23:00",
    "KHO KEY BẢN QUYỀN",
    "DUYỆT ĐƠN 08:00–23:00",
  ]),
  globalAnnouncementContentMd: new Set([
    DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS.content_md.trim(),
  ]),
  announcementText: new Set([
    "Nạp ví nhanh qua VietQR / ZaloPay — Mua & nhận License Key tự động ngay trong hóa đơn",
    "Thanh toán bằng số dư ví nhận License Key ngay · Khám phá danh mục & bảng giá tại Cửa hàng",
    "Mua bằng ví giao Key tự động 24/7 · ZaloPay tự động & VietQR duyệt trong giờ trực 08:00–23:00",
    "Mua bằng số dư ví giao Key tự động 24/7 · Nạp ví qua VietQR ngân hàng kèm mã đơn (08:00–23:00)",
    "Thanh toán bằng số dư ví · Nạp ví VietQR kèm mã đơn · Admin trực duyệt & bàn giao 08:00–23:00",
    "Giao Key Tự Động 24/7 (< 1 Giây) · Nạp ví VietQR tự động & hỗ trợ dịch vụ kỹ thuật 08:00–23:00",
  ]),
  trust1Title: new Set(["Giao Key Trong 1 Giây", "Giao Key Tự Động 24/7", "Kiểm Duyệt & Bàn Giao Kỹ"]),
  trust1Desc: new Set([
    "Với sản phẩm giao tự động, thanh toán bằng số dư ví sẽ cấp mã ngay trong hóa đơn 24/7.",
    "Sản phẩm giao tự động cấp License Key tức thì ngay sau khi thanh toán; đơn dịch vụ được kiểm duyệt kỹ 08:00–23:00.",
    "Mỗi đơn hàng đều được quản trị viên kiểm tra và gửi License Key hoặc dịch vụ trực tiếp vào hóa đơn.",
  ]),
  trust2Desc: new Set([
    "Chuyển khoản VietQR đối soát trong khung 08:00–23:00 (GMT+7) hoặc ZaloPay tự động khi mở.",
  ]),
  howStep1Desc: new Set([
    "Tạo tài khoản nhanh chỉ với tên đăng nhập, nạp tiền qua QR Ngân hàng (duyệt khung 08:00–23:00) hoặc ZaloPay (khi bật).",
  ]),
  howStep3Title: new Set(["Nhận key tức thì tại hóa đơn", "Admin duyệt & Bàn giao tại hóa đơn"]),
  howStep3Desc: new Set([
    "Đơn hàng giao tự động cấp mã sau 1 giây bằng số dư ví; sao chép hoặc tải tệp .txt bất cứ lúc nào.",
    "Quản trị viên kiểm duyệt đơn trong khung 08:00–23:00 (GMT+7) và gửi Key/kết quả vào Hóa đơn & Kho đã mua.",
  ]),
  faq1Answer: new Set([
    "Ngay lập tức (1 giây, 24/7) đối với sản phẩm giao tự động khi bạn đã có số dư ví. Với đơn duyệt thủ công hoặc gói dịch vụ kỹ thuật, quản trị viên sẽ xử lý trong khung giờ trực 08:00–23:00 (GMT+7).",
    "Với sản phẩm giao tự động, hệ thống cấp License Key tức thì 24/7 (< 1 Giây) ngay trong Hóa đơn & Kho đã mua. Với đơn duyệt thủ công hoặc gói dịch vụ kỹ thuật theo SLA, quản trị viên trực xử lý trong khung 08:00–23:00 (GMT+7).",
    "Mọi đơn hàng và yêu cầu dịch vụ đều được Admin kiểm duyệt trực tiếp trong khung giờ 08:00–23:00 (GMT+7) để đảm bảo giao đúng Key/tài khoản chuẩn và kèm hướng dẫn cụ thể vào Hóa đơn & Kho đã mua.",
  ]),
  faq2Answer: new Set([
    "Giao dịch qua cổng ZaloPay QR (khi kích hoạt) được cộng tự động sau vài giây. Với chuyển khoản ngân hàng VietQR duyệt tay, giao dịch sẽ được đối soát và cộng số dư trong khung giờ trực 08:00–23:00 hàng ngày.",
    "Khi bạn vào trang Ví trên web và tạo đơn nạp tiền, hệ thống tự sinh mã QR ngân hàng (VietQR) gắn sẵn số tiền và mã đơn đối soát. Giao dịch được kiểm tra và cộng số dư trong khung giờ trực 08:00–23:00 (GMT+7) hàng ngày (hoặc tự động sau vài giây khi bật Webhook ngân hàng).",
  ]),
  heroBadge: new Set([
    "Giao Key Tự Động 24/7",
    "Giao Key Tự Động 24/7 (< 1 Giây) · Hỗ Trợ Dịch Vụ 08:00–23:00",
    "Giao Key Qua Ví · Hỗ Trợ 08:00–23:00",
    "Duyệt Thủ Công · 08:00–23:00",
  ]),
  heroTitle: new Set(["Nền Tảng License Key & Công Cụ Số Cao Cấp"]),
  heroSubtitle: new Set([
    "Nạp ví nhanh chóng qua QR Ngân hàng hoặc ZaloPay, thanh toán bằng số dư ví và nhận key ngay sau 1 giây.",
    "Thanh toán bằng số dư ví để nhận License Key tự động sau 1 giây (24/7). Nạp chuyển khoản ngân hàng & dịch vụ kỹ thuật được trực duyệt khung 08:00–23:00 (GMT+7).",
    "Thanh toán bằng số dư ví hoặc quét VietQR tự động nhận License Key tức thì 24/7; gói dịch vụ kỹ thuật & bảo hành trực tiếp 08:00–23:00 (GMT+7).",
    "Thanh toán an toàn bằng số dư ví; quản trị viên trực duyệt nạp ví VietQR và bàn giao từng đơn hàng khung 08:00–23:00 (GMT+7).",
  ]),
  heroPrimaryCta: new Set(["Khám phá cửa hàng"]),
  heroSecondaryCta: new Set(["Nạp ví ngay", "Nạp số dư ví"]),
  slotGojoLabel: new Set(["Bộ sưu tập nổi bật 01", "License Key & Bản Quyền Số"]),
  slotGojoSubtitle: new Set([
    "Tối ưu hiệu năng & Trải nghiệm",
    "Từ 29.000 ₫ · Cấp mã tức thì qua ví 24/7",
    "Từ 29.000 ₫ · Cấp mã tức thì qua ví thành viên",
    "Từ 29.000 ₫ · Kiểm duyệt & giao qua hóa đơn",
    "",
  ]),
  slotSukunaLabel: new Set(["Bộ sưu tập nổi bật 02"]),
  slotSukunaSubtitle: new Set(["Công cụ hỗ trợ & Tiện ích", ""]),
  slotLeonLabel: new Set(["Dịch vụ theo yêu cầu"]),
  slotLeonSubtitle: new Set(["Xử lý đơn SLA · Bảo hành minh bạch", ""]),
  showcaseEyebrow: new Set(["Bộ sưu tập nổi bật"]),
  showcaseTitle: new Set(["Danh Mục Chủ Đề Chuyên Dụng", "Nhóm Sản Phẩm & Dịch Vụ Chính"]),
  showcaseDesc: new Set(["Khám phá các dòng License Key, công cụ tối ưu PC và gói cài đặt kỹ thuật."]),
  featuredTitle: new Set(["License Key Được Quan Tâm Nhất"]),
  howTitle: new Set(["Mua & Nhận License Key Trong 3 Bước"]),
  faqTitle: new Set(["Câu Hỏi Thường Gặp Về Giao Key & Bảo Hành"]),
  storeTitle: new Set(["Cửa hàng License Key"]),
  bottomSecondaryCta: new Set(["Nạp ví ZaloPay"]),
  footerCopyright: new Set([
    "Giao License Key tự động 24/7.",
    "Giao Key tự động qua số dư ví 24/7 · Trực duyệt chuyển khoản & hỗ trợ 08:00–23:00 (GMT+7).",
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
  }

  // Hide legacy dark fallback showcase cards unless admin uploaded custom media
  const allSlotsDefaultFallback = (["gojo", "sukuna", "leon"] as const).every(
    (key) =>
      next.character_slots[key].media_type === "fallback" &&
      !next.character_slots[key].media_url
  );
  if (allSlotsDefaultFallback) {
    next.homepage_sections.show_character_showcase = false;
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
  if (LEGACY_SEED_VALUES.heroSubtitle.has(next.hero.subtitle.trim())) {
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
    LEGACY_SEED_VALUES.howTitle.has(
      next.storefront_content.how_it_works_title.trim()
    )
  ) {
    next.storefront_content.how_it_works_title =
      DEFAULT_STOREFRONT_CONTENT.how_it_works_title;
  }
  if (
    LEGACY_SEED_VALUES.faqTitle.has(next.storefront_content.faq_title.trim())
  ) {
    next.storefront_content.faq_title = DEFAULT_STOREFRONT_CONTENT.faq_title;
  }
  if (
    LEGACY_SEED_VALUES.storeTitle.has(
      next.storefront_content.store_title.trim()
    )
  ) {
    next.storefront_content.store_title = DEFAULT_STOREFRONT_CONTENT.store_title;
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
      idx === 1 ? { ...item, answer: DEFAULT_FAQ_ITEMS[1]!.answer } : item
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

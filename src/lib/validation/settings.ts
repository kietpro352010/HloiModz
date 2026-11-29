import { z } from "zod";

export const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

export const HexColorSchema = z
  .string()
  .trim()
  .regex(HEX_COLOR_REGEX, "Mã màu phải theo định dạng #RRGGBB.");

function isSafeLinkOrEmpty(value: string): boolean {
  if (value === "") return true;
  if (/[\u0000-\u001F\u007F\\]/.test(value)) return false;
  if (value.startsWith("/")) {
    return !value.startsWith("//");
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function isSafeMediaUrlOrNull(value: string | null): boolean {
  if (value === null || value === "") return true;
  if (/[\u0000-\u001F\u007F\\]/.test(value)) return false;
  if (value.startsWith("/")) {
    return !value.startsWith("//");
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export const SafeHrefSchema = z
  .string()
  .trim()
  .max(500, "Đường dẫn tối đa 500 ký tự.")
  .refine(isSafeLinkOrEmpty, "Đường dẫn không hợp lệ hoặc không an toàn.");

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
  label: z.string().trim().min(1, "Nhãn nhân vật không được trống.").max(80),
  subtitle: z.string().trim().max(120).optional().default(""),
  href: SafeHrefSchema.optional().default(""),
  media_url: SafeMediaUrlSchema,
  media_type: z.enum(["fallback", "image", "video", "lottie"]),
  poster_url: SafeMediaUrlSchema.optional().default(null),
});

export const ThemeSettingsSchema = z.object({
  bg_primary: HexColorSchema,
  bg_secondary: HexColorSchema,
  accent_primary: HexColorSchema,
  accent_secondary: HexColorSchema,
  text_primary: HexColorSchema,
});

export const DEFAULT_HERO_HIGHLIGHTS: string[] = [
  "Trả phí tự động & Duyệt tay",
  "Kho Key Free vượt link",
  "Ví ZaloPay & Sổ cái minh bạch",
];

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
    .enum(["live_preview", "custom_banner", "hidden"])
    .optional()
    .default("live_preview"),
  banner_image_url: SafeMediaUrlSchema.optional().default(null),
  banner_caption: z.string().trim().max(120).optional().default(""),
  banner_href: SafeHrefSchema.optional().default(""),
});

export const HomepageSectionsSchema = z.object({
  show_hero: z.boolean(),
  show_character_showcase: z.boolean(),
  show_featured_products: z.boolean(),
  show_free_products: z.boolean().optional().default(true),
  show_how_it_works: z.boolean(),
  show_trust_bar: z.boolean(),
  show_newest_products: z.boolean().default(true),
  show_recent_reviews: z.boolean().default(true),
  show_faq: z.boolean().default(true),
  show_bottom_cta: z.boolean().optional().default(true),
  show_neon_particles: z.boolean().optional().default(true),
  show_floating_social_dock: z.boolean().optional().default(true),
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
    .default("Chọn Gói License Key Phù Hợp & Nhận Mã Ngay Trong Hóa Đơn"),
  description: z
    .string()
    .trim()
    .max(320)
    .default(
      "Kiểm tra tồn kho key theo thời gian thực, thanh toán bằng số dư ví an toàn và quản lý toàn bộ hóa đơn tập trung."
    ),
  primary_cta_label: z.string().trim().min(1).max(60).default("Khám phá cửa hàng"),
  primary_cta_href: SafeHrefSchema.default("/store"),
  secondary_cta_label: z.string().trim().min(1).max(60).default("Nạp ví ZaloPay"),
  secondary_cta_href: SafeHrefSchema.default("/deposit"),
});

export const DEFAULT_TRUST_ITEMS: z.infer<typeof TrustItemSchema>[] = [
  {
    title: "Giao Key Trong 1 Giây",
    description:
      "Hệ thống RPC nguyên tử cấp phát key ngay khi thanh toán ví thành công.",
  },
  {
    title: "Nạp Ví ZaloPay 24/7",
    description:
      "Xác thực chữ ký HMAC-SHA256 và đối soát chủ động chống cộng tiền trùng.",
  },
  {
    title: "Bảo Mật 3 Lớp",
    description:
      "Proxy session, Server Guard theo quyền chi tiết và Row-Level Security.",
  },
  {
    title: "Hỗ Trợ Nhanh Chóng",
    description:
      "Theo dõi hóa đơn, nhật ký giao dịch minh bạch và hỗ trợ kỹ thuật trực tiếp.",
  },
];

export const DEFAULT_HOW_IT_WORKS_STEPS: z.infer<typeof HowItWorksStepSchema>[] = [
  {
    title: "Đăng ký & Nạp ví ZaloPay",
    description:
      "Tạo tài khoản và quét mã QR ZaloPay để nạp số dư ví nhanh chóng, cập nhật tự động.",
  },
  {
    title: "Chọn gói License Key",
    description:
      "Tìm kiếm theo danh mục, kiểm tra tồn kho key thực tế và thông số chi tiết trước khi mua.",
  },
  {
    title: "Nhận key tức thì tại hóa đơn",
    description:
      "Sao chép key, xem hướng dẫn kích hoạt hoặc tải tệp .txt bất cứ lúc nào trong lịch sử đơn hàng.",
  },
];

export const DEFAULT_BOTTOM_CTA: z.infer<typeof BottomCtaSchema> = {
  eyebrow: "Sẵn sàng kích hoạt",
  title: "Chọn Gói License Key Phù Hợp & Nhận Mã Ngay Trong Hóa Đơn",
  description:
    "Kiểm tra tồn kho key theo thời gian thực, thanh toán bằng số dư ví an toàn và quản lý toàn bộ hóa đơn tập trung.",
  primary_cta_label: "Khám phá cửa hàng",
  primary_cta_href: "/store",
  secondary_cta_label: "Nạp ví ZaloPay",
  secondary_cta_href: "/deposit",
};

export const DEFAULT_STOREFRONT_CONTENT = {
  trust_items: DEFAULT_TRUST_ITEMS,
  showcase_eyebrow: "Showcase Slots",
  showcase_title: "Không Gian Trưng Bày Chủ Đề",
  showcase_description:
    "Tùy chỉnh trực tiếp hình ảnh/video hoặc giữ nguyên đồ họa vector mặc định từ trang quản trị.",
  featured_eyebrow: "Sản phẩm nổi bật",
  featured_title: "License Key Được Quan Tâm Nhất",
  free_eyebrow: "Miễn phí · Không cần đăng nhập",
  free_title: "Kho Key Miễn Phí & Vượt Link",
  free_subtitle: "Không cần đăng nhập · Không lưu lịch sử",
  newest_eyebrow: "Mới cập nhật",
  newest_title: "Sản Phẩm Mới Cập Nhật",
  reviews_eyebrow: "Phản hồi thực tế",
  reviews_title: "Đánh Giá Từ Người Mua Đã Xác Thực",
  how_it_works_eyebrow: "Quy trình tự động",
  how_it_works_title: "Mua & Nhận License Key Trong 3 Bước",
  how_it_works_steps: DEFAULT_HOW_IT_WORKS_STEPS,
  faq_eyebrow: "Giải đáp & Cam kết",
  faq_title: "Câu Hỏi Thường Gặp Về Giao Key & Bảo Hành",
  faq_description:
    "Thông tin minh bạch về tốc độ xử lý giao dịch, đối soát ZaloPay và quyền lợi hoàn tiền vào số dư ví.",
  store_title: "Cửa hàng License Key",
  store_subtitle:
    "Lọc theo danh mục, khoảng giá, trạng thái tồn kho và sắp xếp theo nhu cầu.",
  custom_nav_links: [] as z.infer<typeof NavLinkItemSchema>[],
  bottom_cta: DEFAULT_BOTTOM_CTA,
};

export const StorefrontContentSchema = z.object({
  trust_items: z
    .array(TrustItemSchema)
    .min(1, "Cần ít nhất 1 mục ưu điểm.")
    .max(4, "Tối đa 4 mục ưu điểm.")
    .default(DEFAULT_TRUST_ITEMS),
  showcase_eyebrow: z.string().trim().max(60).default("Showcase Slots"),
  showcase_title: z
    .string()
    .trim()
    .min(1, "Tiêu đề Showcase không được trống.")
    .max(120)
    .default("Không Gian Trưng Bày Chủ Đề"),
  showcase_description: z
    .string()
    .trim()
    .max(240)
    .default(
      "Tùy chỉnh trực tiếp hình ảnh/video hoặc giữ nguyên đồ họa vector mặc định từ trang quản trị."
    ),
  featured_eyebrow: z.string().trim().max(60).default("Sản phẩm nổi bật"),
  featured_title: z
    .string()
    .trim()
    .min(1, "Tiêu đề Sản phẩm nổi bật không được trống.")
    .max(120)
    .default("License Key Được Quan Tâm Nhất"),
  free_eyebrow: z
    .string()
    .trim()
    .max(60)
    .default("Miễn phí · Không cần đăng nhập"),
  free_title: z
    .string()
    .trim()
    .min(1, "Tiêu đề Kho Key Free không được trống.")
    .max(120)
    .default("Kho Key Miễn Phí & Vượt Link"),
  free_subtitle: z
    .string()
    .trim()
    .max(160)
    .default("Không cần đăng nhập · Không lưu lịch sử"),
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
    .default("Đánh Giá Từ Người Mua Đã Xác Thực"),
  how_it_works_eyebrow: z.string().trim().max(60).default("Quy trình tự động"),
  how_it_works_title: z
    .string()
    .trim()
    .min(1, "Tiêu đề Quy trình không được trống.")
    .max(120)
    .default("Mua & Nhận License Key Trong 3 Bước"),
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
    .default("Câu Hỏi Thường Gặp Về Giao Key & Bảo Hành"),
  faq_description: z
    .string()
    .trim()
    .max(260)
    .default(
      "Thông tin minh bạch về tốc độ xử lý giao dịch, đối soát ZaloPay và quyền lợi hoàn tiền vào số dư ví."
    ),
  store_title: z
    .string()
    .trim()
    .min(1, "Tiêu đề trang Cửa hàng không được trống.")
    .max(100)
    .default("Cửa hàng License Key"),
  store_subtitle: z
    .string()
    .trim()
    .max(240)
    .default(
      "Lọc theo danh mục, khoảng giá, trạng thái tồn kho và sắp xếp theo nhu cầu."
    ),
  custom_nav_links: z
    .array(NavLinkItemSchema)
    .max(4, "Tối đa 4 liên kết menu tùy chỉnh.")
    .default([]),
  bottom_cta: BottomCtaSchema.default(DEFAULT_BOTTOM_CTA),
});

export const DEFAULT_FOOTER_SETTINGS = {
  copyright_text: "Giao License Key tự động 24/7.",
  compliance_note:
    "Tuân thủ bảo vệ dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP.",
  custom_links: [] as z.infer<typeof NavLinkItemSchema>[],
};

export const FooterSettingsSchema = z.object({
  copyright_text: z
    .string()
    .trim()
    .max(160)
    .default("Giao License Key tự động 24/7."),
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
      "Nạp ví ZaloPay xác thực HMAC tức thì — Mua & nhận License Key tự động ngay trong hóa đơn"
    ),
  href: SafeHrefSchema.default("/store"),
});

export const BankInfoSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  bank_name: z.string().trim().max(80).default(""),
  account_number: z.string().trim().max(50).default(""),
  account_holder: z.string().trim().max(100).default(""),
  qr_image_url: SafeMediaUrlSchema.optional().default(null),
  note: z
    .string()
    .trim()
    .max(300)
    .default(
      "Chuyển khoản đúng nội dung để Admin xác nhận cộng tiền vào ví nhanh chóng."
    ),
});

export const GlobalAnnouncementSchema = z.object({
  enabled: z.boolean().default(false),
  title: z.string().trim().max(120).default("Thông báo từ Ban Quản Trị"),
  content_md: z.string().max(5000).default(""),
  level: z.enum(["info", "promo", "warning"]).default("info"),
  cta_label: z.string().trim().max(60).default(""),
  cta_href: SafeHrefSchema.default(""),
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

export const SupportSettingsSchema = z.object({
  discord_url: SafeHrefSchema,
  telegram_url: SafeHrefSchema,
  facebook_url: SafeHrefSchema.default(""),
  youtube_url: SafeHrefSchema.default(""),
  zalo_url: SafeHrefSchema.default(""),
  tiktok_url: SafeHrefSchema.default(""),
  email: z.string().trim().email("Email hỗ trợ không hợp lệ.").or(z.literal("")),
  content_md: z.string().max(15000),
});

export const PoliciesSettingsSchema = z.object({
  terms_md: z.string().max(30000),
  privacy_md: z.string().max(30000),
  refund_md: z.string().max(30000),
});

export const DEFAULT_ANNOUNCEMENT_SETTINGS = {
  enabled: true,
  badge: "TỰ ĐỘNG 24/7",
  text: "Nạp ví ZaloPay xác thực HMAC tức thì — Mua & nhận License Key tự động ngay trong hóa đơn",
  href: "/store",
};

export const DEFAULT_BANK_INFO_SETTINGS = {
  enabled: false,
  bank_name: "",
  account_number: "",
  account_holder: "",
  qr_image_url: null,
  note: "Chuyển khoản đúng nội dung để Admin xác nhận cộng tiền vào ví nhanh chóng.",
};

export const DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS = {
  enabled: false,
  title: "Thông báo từ Ban Quản Trị",
  content_md: "",
  level: "info" as const,
  cta_label: "",
  cta_href: "",
};

export const DEFAULT_FAQ_ITEMS: z.infer<typeof FaqItemSchema>[] = [
  {
    question: "Sau khi thanh toán bằng ví, bao lâu tôi nhận được License Key?",
    answer:
      "Ngay lập tức. Giao dịch mua chạy nguyên tử trong PostgreSQL (khóa kho key SKIP LOCKED), hoàn tất trong tích tắc và hiển thị thẳng danh sách key trên trang Hóa đơn đơn hàng.",
  },
  {
    question: "Nạp ví qua ZaloPay mất bao lâu để số dư được cộng?",
    answer:
      "Thường từ 1 đến 5 giây sau khi xác nhận thanh toán trên ứng dụng ZaloPay nhờ cơ chế callback xác thực HMAC-SHA256 kèm tác vụ đối soát chủ động /v2/query.",
  },
  {
    question: "Nếu gặp key lỗi kỹ thuật thì chính sách bảo hành thế nào?",
    answer:
      "Bạn chỉ cần gửi mã đơn hàng (HLOI-YYYYMMDD-XXXXXX) qua trang Hỗ trợ. Quản trị viên kiểm tra và hoàn tiền trực tiếp vào số dư ví theo đúng chính sách công khai.",
  },
  {
    question: "Tôi có thể xem lại hoặc tải xuống key đã mua trước đó không?",
    answer:
      "Có. Toàn bộ key đã mua được lưu trữ an toàn theo tài khoản của bạn trong mục Đơn hàng. Bạn có thể bật/tắt chế độ che key, sao chép hoặc tải xuống tệp .txt bất cứ lúc nào.",
  },
  {
    question: "Dữ liệu tài khoản và giao dịch của tôi được bảo mật ra sao?",
    answer:
      "Mọi truy cập được kiểm soát qua Supabase Auth kết hợp Row-Level Security ở tầng cơ sở dữ liệu và sổ cái ví chỉ thêm (append-only ledger) đối chiếu toàn vẹn 100%.",
  },
];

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

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  store_name: "HLoi Mods",
  store_tagline: "License Key & Sản phẩm số tự động 24/7",
  logo_url: null,
  favicon_url: null,
  og_image_url: null,
  maintenance_mode: false,
  maintenance_message:
    "Hệ thống đang bảo trì định kỳ. Vui lòng quay lại sau ít phút.",
  deposit_min_vnd: 10000,
  deposit_max_vnd: 10000000,
  theme: {
    bg_primary: "#06060A",
    bg_secondary: "#0F0B1A",
    accent_primary: "#A855F7",
    accent_secondary: "#3B82F6",
    text_primary: "#F8FAFC",
  },
  announcement: DEFAULT_ANNOUNCEMENT_SETTINGS,
  global_announcement: DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS,
  hero: {
    badge: "Giao Key Tự Động 24/7",
    title: "Nền Tảng License Key & Công Cụ Số Cao Cấp",
    subtitle:
      "Nạp ví ZaloPay tức thì, thanh toán an toàn bằng số dư ví, nhận key ngay sau 1 giây.",
    primary_cta_label: "Khám phá cửa hàng",
    primary_cta_href: "/store",
    secondary_cta_label: "Nạp ví ZaloPay",
    secondary_cta_href: "/deposit",
    highlights: DEFAULT_HERO_HIGHLIGHTS,
    right_panel_mode: "live_preview",
    banner_image_url: null,
    banner_caption: "",
    banner_href: "",
  },
  character_slots: {
    gojo: {
      label: "Gojo Slot (Fallback)",
      subtitle: "Vô Hạn · Aura Lam Tím",
      href: "",
      media_url: null,
      media_type: "fallback",
      poster_url: null,
    },
    sukuna: {
      label: "Sukuna Slot (Fallback)",
      subtitle: "Huyết Ấn · Aura Đỏ Tím",
      href: "",
      media_url: null,
      media_type: "fallback",
      poster_url: null,
    },
    leon: {
      label: "Leon Slot (Fallback)",
      subtitle: "Chiến Thuật · Aura Bạc Lam",
      href: "",
      media_url: null,
      media_type: "fallback",
      poster_url: null,
    },
  },
  homepage_sections: {
    show_hero: true,
    show_character_showcase: true,
    show_featured_products: true,
    show_free_products: true,
    show_how_it_works: true,
    show_trust_bar: true,
    show_newest_products: true,
    show_recent_reviews: true,
    show_faq: true,
    show_bottom_cta: true,
    show_neon_particles: true,
    show_floating_social_dock: true,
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
    email: "support@hloimods.example",
    content_md:
      "## Hỗ trợ khách hàng HLoi Mods\n\nNếu gặp sự cố khi nạp ví hoặc kích hoạt License Key, vui lòng cung cấp mã đơn hàng (`HLOI-YYYYMMDD-XXXXXX`) qua kênh hỗ trợ.",
  },
  bank_info: DEFAULT_BANK_INFO_SETTINGS,
  faq_items: DEFAULT_FAQ_ITEMS,
  policies: {
    terms_md:
      "## Điều khoản sử dụng\n\nKhách hàng vui lòng tuân thủ quy định sử dụng License Key hợp lệ trên đúng thiết bị/tài khoản được cấp phép.",
    privacy_md:
      "## Chính sách bảo mật (Nghị định 13/2023/NĐ-CP)\n\nHLoi Mods chỉ thu thập email, lịch sử giao dịch ví và đơn hàng để cung cấp dịch vụ và đối soát thanh toán.",
    refund_md:
      "## Chính sách hoàn tiền\n\nHỗ trợ hoàn tiền vào số dư ví trong trường hợp License Key phát sinh lỗi kỹ thuật từ nhà cung cấp và chưa thể thay thế.",
  },
};

export function parseSiteSettingsWithFallback(raw: unknown): SiteSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return DEFAULT_SITE_SETTINGS;
  }

  const parsed = SiteSettingsSchema.safeParse(raw);
  if (parsed.success) {
    return parsed.data;
  }

  return DEFAULT_SITE_SETTINGS;
}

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

export const CharacterSlotSchema = z.object({
  label: z.string().trim().min(1, "Nhãn nhân vật không được trống.").max(80),
  media_url: SafeMediaUrlSchema,
  media_type: z.enum(["fallback", "image", "video", "lottie"]),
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
});

export const HomepageSectionsSchema = z.object({
  show_hero: z.boolean(),
  show_character_showcase: z.boolean(),
  show_featured_products: z.boolean(),
  show_how_it_works: z.boolean(),
  show_trust_bar: z.boolean(),
});

export const SupportSettingsSchema = z.object({
  discord_url: SafeHrefSchema,
  telegram_url: SafeHrefSchema,
  email: z.string().trim().email("Email hỗ trợ không hợp lệ.").or(z.literal("")),
  content_md: z.string().max(15000),
});

export const PoliciesSettingsSchema = z.object({
  terms_md: z.string().max(30000),
  privacy_md: z.string().max(30000),
  refund_md: z.string().max(30000),
});

export const SiteSettingsSchema = z
  .object({
    store_name: z.string().trim().min(1, "Tên cửa hàng không được trống.").max(80),
    store_tagline: z.string().trim().min(1).max(200),
    maintenance_mode: z.boolean(),
    maintenance_message: z.string().trim().min(1).max(500),
    deposit_min_vnd: z.number().int().min(1000).max(50_000_000),
    deposit_max_vnd: z.number().int().min(1000).max(100_000_000),
    theme: ThemeSettingsSchema,
    hero: HeroSettingsSchema,
    character_slots: z.object({
      gojo: CharacterSlotSchema,
      sukuna: CharacterSlotSchema,
      leon: CharacterSlotSchema,
    }),
    homepage_sections: HomepageSectionsSchema,
    music_widget_enabled: z.boolean(),
    support: SupportSettingsSchema,
    policies: PoliciesSettingsSchema,
  })
  .refine((data) => data.deposit_max_vnd >= data.deposit_min_vnd, {
    message: "Hạn mức nạp tối đa phải lớn hơn hoặc bằng hạn mức tối thiểu.",
    path: ["deposit_max_vnd"],
  });

export type SiteSettings = z.infer<typeof SiteSettingsSchema>;
export type ThemeSettings = z.infer<typeof ThemeSettingsSchema>;
export type CharacterSlot = z.infer<typeof CharacterSlotSchema>;

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  store_name: "HLoi Mods",
  store_tagline: "License Key & Sản phẩm số tự động 24/7",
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
  hero: {
    badge: "Giao Key Tự Động 24/7",
    title: "Nền Tảng License Key & Công Cụ Số Cao Cấp",
    subtitle:
      "Nạp ví ZaloPay tức thì, thanh toán an toàn bằng số dư ví, nhận key ngay sau 1 giây.",
    primary_cta_label: "Khám phá cửa hàng",
    primary_cta_href: "/store",
    secondary_cta_label: "Nạp ví ZaloPay",
    secondary_cta_href: "/deposit",
  },
  character_slots: {
    gojo: {
      label: "Gojo Slot (Fallback)",
      media_url: null,
      media_type: "fallback",
    },
    sukuna: {
      label: "Sukuna Slot (Fallback)",
      media_url: null,
      media_type: "fallback",
    },
    leon: {
      label: "Leon Slot (Fallback)",
      media_url: null,
      media_type: "fallback",
    },
  },
  homepage_sections: {
    show_hero: true,
    show_character_showcase: true,
    show_featured_products: true,
    show_how_it_works: true,
    show_trust_bar: true,
  },
  music_widget_enabled: false,
  support: {
    discord_url: "",
    telegram_url: "",
    email: "support@hloimods.example",
    content_md:
      "## Hỗ trợ khách hàng HLoi Mods\n\nNếu gặp sự cố khi nạp ví hoặc kích hoạt License Key, vui lòng cung cấp mã đơn hàng (`HLOI-YYYYMMDD-XXXXXX`) qua kênh hỗ trợ.",
  },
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

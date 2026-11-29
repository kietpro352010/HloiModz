import { z } from "zod";
import {
  STAFF_PERMISSION_KEYS,
  type StaffPermissionKey,
} from "@/lib/supabase/types";
import {
  AnnouncementSettingsSchema,
  BankInfoSettingsSchema,
  CharacterSlotSchema,
  FaqItemSchema,
  FooterSettingsSchema,
  GlobalAnnouncementSchema,
  HeroSettingsSchema,
  HomepageSectionsSchema,
  PoliciesSettingsSchema,
  SafeHrefSchema,
  SafeMediaUrlSchema,
  StorefrontContentSchema,
  SupportSettingsSchema,
  ThemeSettingsSchema,
} from "@/lib/validation/settings";

export const KEBAB_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_HERO_MEDIA_BYTES = 15 * 1024 * 1024;
export const MAX_MUSIC_AUDIO_BYTES = 20 * 1024 * 1024;

export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;

export const ALLOWED_HERO_VIDEO_OR_LOTTIE_MIME_TYPES = [
  "video/mp4",
  "video/webm",
  "application/json",
] as const;

export const ALLOWED_MUSIC_AUDIO_MIME_TYPES = [
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/ogg",
  "audio/aac",
  "audio/mp4",
  "audio/webm",
] as const;

export const STAFF_PERMISSION_LABELS: Record<StaffPermissionKey, string> = {
  manage_products: "Quản lý sản phẩm & danh mục",
  manage_keys: "Quản lý kho License Key",
  manage_orders: "Quản lý & hoàn tiền đơn hàng",
  manage_users: "Quản lý thành viên & khóa tài khoản",
  manage_deposits: "Quản lý nạp ví & đối soát ZaloPay",
  manage_reviews: "Kiểm duyệt đánh giá",
  manage_theme: "Tùy biến giao diện & Hero",
  manage_music: "Quản lý danh sách nhạc nền",
  manage_settings: "Cài đặt hệ thống & chính sách",
};

function isSafeNonEmptyMediaUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/[\u0000-\u001F\u007F\\]/.test(trimmed)) return false;
  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//");
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export const SafeRequiredMediaUrlSchema = z
  .string()
  .trim()
  .min(1, "URL media không được để trống.")
  .max(1000, "URL media tối đa 1000 ký tự.")
  .refine(
    isSafeNonEmptyMediaUrl,
    "URL media phải dùng HTTPS hoặc đường dẫn nội bộ hợp lệ."
  );

export const categoryUpsertSchema = z.object({
  id: z.string().uuid("Mã danh mục không hợp lệ.").optional(),
  name: z
    .string()
    .trim()
    .min(1, "Tên danh mục không được để trống.")
    .max(100, "Tên danh mục tối đa 100 ký tự."),
  slug: z
    .string()
    .trim()
    .min(1, "Slug danh mục không được để trống.")
    .max(120, "Slug tối đa 120 ký tự.")
    .regex(
      KEBAB_SLUG_REGEX,
      "Slug phải theo định dạng kebab-case (chữ thường, số, dấu gạch ngang)."
    ),
  description: z
    .string()
    .trim()
    .max(500, "Mô tả danh mục tối đa 500 ký tự.")
    .nullable()
    .optional()
    .transform((v) => (!v || v.length === 0 ? null : v)),
  sort_order: z
    .number({ error: "Thứ tự sắp xếp phải là số nguyên." })
    .int("Thứ tự sắp xếp phải là số nguyên.")
    .min(0, "Thứ tự tối thiểu là 0.")
    .max(100_000, "Thứ tự tối đa 100.000."),
  is_visible: z.boolean(),
});

export const PRODUCT_MODE_VALUES = [
  "paid_manual",
  "paid_auto",
  "free_link",
  "free_direct",
] as const;

export const productUpsertSchema = z
  .object({
    id: z.string().uuid("Mã sản phẩm không hợp lệ.").optional(),
    category_id: z
      .union([z.string().uuid("Danh mục không hợp lệ."), z.literal(""), z.null()])
      .optional()
      .transform((v) => (!v || v === "" ? null : v)),
    name: z
      .string()
      .trim()
      .min(1, "Tên sản phẩm không được để trống.")
      .max(160, "Tên sản phẩm tối đa 160 ký tự."),
    slug: z
      .string()
      .trim()
      .min(1, "Slug sản phẩm không được để trống.")
      .max(160, "Slug tối đa 160 ký tự.")
      .regex(
        KEBAB_SLUG_REGEX,
        "Slug phải theo định dạng kebab-case (chữ thường, số, dấu gạch ngang)."
      ),
    short_description: z
      .string()
      .trim()
      .max(300, "Mô tả ngắn tối đa 300 ký tự."),
    description: z
      .string()
      .trim()
      .max(20_000, "Mô tả chi tiết tối đa 20.000 ký tự."),
    product_mode: z
      .enum(PRODUCT_MODE_VALUES, {
        error: "Loại mặt hàng không hợp lệ.",
      })
      .optional()
      .default("paid_auto"),
    bypass_url: SafeHrefSchema.nullable()
      .optional()
      .transform((v) => (!v || v === "" ? null : v)),
    free_instruction: z
      .string()
      .trim()
      .max(2000, "Hướng dẫn nhận miễn phí tối đa 2000 ký tự.")
      .optional()
      .default(""),
    free_public_code: z
      .string()
      .trim()
      .max(500, "Mã code miễn phí tối đa 500 ký tự.")
      .nullable()
      .optional()
      .transform((v) => (!v || v === "" ? null : v)),
    price: z
      .number({ error: "Giá bán phải là số nguyên VND." })
      .int("Giá bán phải là số nguyên VND.")
      .min(0, "Giá bán không được âm.")
      .max(1_000_000_000, "Giá bán vượt quá giới hạn."),
    original_price: z
      .number({ error: "Giá gốc phải là số nguyên VND." })
      .int("Giá gốc phải là số nguyên VND.")
      .min(0, "Giá gốc không được âm.")
      .max(1_000_000_000, "Giá gốc vượt quá giới hạn.")
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? null : v)),
    thumbnail_url: SafeMediaUrlSchema,
    gallery_urls: z
      .array(SafeRequiredMediaUrlSchema)
      .max(12, "Tối đa 12 ảnh trong thư viện."),
    badge_text: z
      .string()
      .trim()
      .max(40, "Nhãn badge tối đa 40 ký tự.")
      .nullable()
      .optional()
      .transform((v) => (!v || v.length === 0 ? null : v)),
    is_featured: z.boolean(),
    is_visible: z.boolean(),
    is_on_sale: z.boolean(),
    sort_order: z
      .number({ error: "Thứ tự sắp xếp phải là số nguyên." })
      .int("Thứ tự sắp xếp phải là số nguyên.")
      .min(0, "Thứ tự tối thiểu là 0.")
      .max(100_000, "Thứ tự tối đa 100.000."),
  })
  .superRefine((data, ctx) => {
    if (data.product_mode === "free_link" && !data.bypass_url) {
      ctx.addIssue({
        code: "custom",
        path: ["bypass_url"],
        message:
          "Vui lòng nhập đường dẫn vượt link cho sản phẩm Miễn phí Vượt link.",
      });
    }
    if (data.product_mode === "free_direct" && !data.free_public_code) {
      ctx.addIssue({
        code: "custom",
        path: ["free_public_code"],
        message: "Vui lòng nhập mã code miễn phí hiển thị cho khách.",
      });
    }
  });

export const importKeysSchema = z.object({
  productId: z.string().uuid("Mã sản phẩm không hợp lệ."),
  rawKeys: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập danh sách license key (mỗi dòng 1 key).")
    .max(200_000, "Nội dung key quá lớn."),
});

export function parseRawKeysList(rawKeys: string): string[] {
  return rawKeys
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export const refundOrderSchema = z.object({
  orderId: z.string().uuid("Mã đơn hàng không hợp lệ."),
  reason: z
    .string()
    .trim()
    .min(5, "Lý do hoàn tiền tối thiểu 5 ký tự.")
    .max(500, "Lý do hoàn tiền tối đa 500 ký tự."),
  revokeKeys: z.boolean(),
});

export const approveManualOrderSchema = z.object({
  orderId: z.string().uuid("Mã đơn hàng không hợp lệ."),
  rawKeys: z
    .string()
    .trim()
    .max(100_000, "Danh sách key quá lớn.")
    .optional()
    .default(""),
  deliveryNote: z
    .string()
    .trim()
    .max(1000, "Ghi chú bàn giao tối đa 1000 ký tự.")
    .optional()
    .default(""),
});

export const approveManualDepositSchema = z.object({
  depositId: z.string().uuid("Mã giao dịch nạp tiền không hợp lệ."),
  note: z
    .string()
    .trim()
    .max(500, "Ghi chú duyệt tối đa 500 ký tự.")
    .optional()
    .default(""),
});

export const rejectManualDepositSchema = z.object({
  depositId: z.string().uuid("Mã giao dịch nạp tiền không hợp lệ."),
  reason: z
    .string()
    .trim()
    .min(5, "Lý do từ chối tối thiểu 5 ký tự.")
    .max(500, "Lý do từ chối tối đa 500 ký tự."),
});

export const adjustBalanceSchema = z.object({
  targetUserId: z.string().uuid("Mã người dùng không hợp lệ."),
  amount: z
    .number({ error: "Số tiền điều chỉnh phải là số nguyên VND." })
    .int("Số tiền điều chỉnh phải là số nguyên VND.")
    .refine((val) => val !== 0, "Số tiền điều chỉnh phải khác 0.")
    .refine(
      (val) => Math.abs(val) <= 500_000_000,
      "Số tiền điều chỉnh tối đa ±500.000.000 ₫."
    ),
  reason: z
    .string()
    .trim()
    .min(5, "Lý do điều chỉnh số dư tối thiểu 5 ký tự.")
    .max(500, "Lý do điều chỉnh tối đa 500 ký tự."),
});

export const setUserBanSchema = z.object({
  targetUserId: z.string().uuid("Mã người dùng không hợp lệ."),
  isBanned: z.boolean(),
  reason: z
    .string()
    .trim()
    .min(5, "Lý do khóa/mở khóa tài khoản tối thiểu 5 ký tự.")
    .max(500, "Lý do tối đa 500 ký tự."),
});

const staffPermissionsShape = Object.fromEntries(
  STAFF_PERMISSION_KEYS.map((key) => [key, z.boolean().optional().default(false)])
) as Record<
  StaffPermissionKey,
  z.ZodDefault<z.ZodOptional<z.ZodBoolean>>
>;

export const staffPermissionsRecordSchema = z.object(staffPermissionsShape);

export const updateUserRoleSchema = z.object({
  targetUserId: z.string().uuid("Mã người dùng không hợp lệ."),
  role: z.enum(["member", "staff", "admin"], {
    error: "Vai trò tài khoản không hợp lệ.",
  }),
  staffPermissions: staffPermissionsRecordSchema,
  reason: z
    .string()
    .trim()
    .min(5, "Lý do thay đổi phân quyền tối thiểu 5 ký tự.")
    .max(500, "Lý do tối đa 500 ký tự."),
});

export const resetUserPasswordSchema = z.object({
  targetUserId: z.string().uuid("Mã người dùng không hợp lệ."),
  newPassword: z
    .string()
    .trim()
    .min(8, "Mật khẩu mới tối thiểu 8 ký tự.")
    .max(128, "Mật khẩu mới tối đa 128 ký tự."),
  reason: z
    .string()
    .trim()
    .min(5, "Lý do đặt lại mật khẩu tối thiểu 5 ký tự.")
    .max(500, "Lý do tối đa 500 ký tự."),
});

export const musicTrackUpsertSchema = z.object({
  id: z.string().uuid("Mã bài hát không hợp lệ.").optional(),
  title: z
    .string()
    .trim()
    .min(1, "Tên bài hát không được để trống.")
    .max(120, "Tên bài hát tối đa 120 ký tự."),
  artist: z.string().trim().max(120, "Tên nghệ sĩ tối đa 120 ký tự."),
  audio_url: SafeRequiredMediaUrlSchema,
  cover_url: SafeMediaUrlSchema,
  sort_order: z
    .number({ error: "Thứ tự sắp xếp phải là số nguyên." })
    .int("Thứ tự sắp xếp phải là số nguyên.")
    .min(0, "Thứ tự tối thiểu là 0.")
    .max(100_000, "Thứ tự tối đa 100.000."),
  is_active: z.boolean(),
});

export const appearanceSettingsSchema = z.object({
  theme: ThemeSettingsSchema,
  announcement: AnnouncementSettingsSchema.optional(),
  global_announcement: GlobalAnnouncementSchema.optional(),
  hero: HeroSettingsSchema,
  character_slots: z.object({
    gojo: CharacterSlotSchema,
    sukuna: CharacterSlotSchema,
    leon: CharacterSlotSchema,
  }),
  homepage_sections: HomepageSectionsSchema,
  storefront_content: StorefrontContentSchema.optional(),
  support: SupportSettingsSchema,
  faq_items: z
    .array(FaqItemSchema)
    .max(20, "Tối đa 20 câu hỏi FAQ.")
    .optional(),
  music_widget_enabled: z.boolean(),
});

export const generalSettingsSchema = z
  .object({
    store_name: z
      .string()
      .trim()
      .min(1, "Tên cửa hàng không được để trống.")
      .max(80, "Tên cửa hàng tối đa 80 ký tự."),
    store_tagline: z
      .string()
      .trim()
      .min(1, "Khẩu hiệu cửa hàng không được để trống.")
      .max(200, "Khẩu hiệu tối đa 200 ký tự."),
    logo_url: SafeMediaUrlSchema.optional(),
    favicon_url: SafeMediaUrlSchema.optional(),
    og_image_url: SafeMediaUrlSchema.optional(),
    deposit_min_vnd: z
      .number({ error: "Hạn mức nạp tối thiểu phải là số nguyên VND." })
      .int("Hạn mức nạp tối thiểu phải là số nguyên VND.")
      .min(1000, "Hạn mức nạp tối thiểu từ 1.000 ₫.")
      .max(50_000_000, "Hạn mức tối thiểu không vượt quá 50.000.000 ₫."),
    deposit_max_vnd: z
      .number({ error: "Hạn mức nạp tối đa phải là số nguyên VND." })
      .int("Hạn mức nạp tối đa phải là số nguyên VND.")
      .min(1000, "Hạn mức nạp tối đa từ 1.000 ₫.")
      .max(100_000_000, "Hạn mức tối đa không vượt quá 100.000.000 ₫."),
    maintenance_mode: z.boolean(),
    maintenance_message: z
      .string()
      .trim()
      .min(1, "Thông báo bảo trì không được để trống.")
      .max(500, "Thông báo bảo trì tối đa 500 ký tự."),
    bank_info: BankInfoSettingsSchema.optional(),
    footer: FooterSettingsSchema.optional(),
    policies: PoliciesSettingsSchema,
  })
  .refine((data) => data.deposit_max_vnd >= data.deposit_min_vnd, {
    message: "Hạn mức nạp tối đa phải lớn hơn hoặc bằng hạn mức tối thiểu.",
    path: ["deposit_max_vnd"],
  });

export interface UploadValidationFile {
  name: string;
  type: string;
  size: number;
}

export type UploadValidationResult =
  | {
      ok: true;
      contentType: string;
      detectedKind: "image" | "video" | "lottie" | "audio";
    }
  | { ok: false; error: string };

export function validateProductImageFile(
  file: UploadValidationFile
): UploadValidationResult {
  const mime = file.type.trim().toLowerCase();
  if (
    !(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mime)
  ) {
    return {
      ok: false,
      error: "Chỉ chấp nhận ảnh định dạng JPEG, PNG, WebP hoặc GIF.",
    };
  }
  if (file.size <= 0 || file.size > MAX_PRODUCT_IMAGE_BYTES) {
    return {
      ok: false,
      error: "Dung lượng ảnh sản phẩm tối đa 5 MB.",
    };
  }
  return { ok: true, contentType: mime, detectedKind: "image" };
}

export function validateHeroMediaFile(
  file: UploadValidationFile
): UploadValidationResult {
  let mime = file.type.trim().toLowerCase();
  if (!mime && file.name.trim().toLowerCase().endsWith(".json")) {
    mime = "application/json";
  }

  if ((ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mime)) {
    if (file.size <= 0 || file.size > MAX_PRODUCT_IMAGE_BYTES) {
      return {
        ok: false,
        error: "Dung lượng ảnh Hero slot tối đa 5 MB.",
      };
    }
    return { ok: true, contentType: mime, detectedKind: "image" };
  }

  if (
    (ALLOWED_HERO_VIDEO_OR_LOTTIE_MIME_TYPES as readonly string[]).includes(
      mime
    )
  ) {
    if (file.size <= 0 || file.size > MAX_HERO_MEDIA_BYTES) {
      return {
        ok: false,
        error: "Dung lượng video MP4/WebM hoặc Lottie JSON tối đa 15 MB.",
      };
    }
    return {
      ok: true,
      contentType: mime,
      detectedKind: mime === "application/json" ? "lottie" : "video",
    };
  }

  return {
    ok: false,
    error:
      "Định dạng không hỗ trợ. Chấp nhận ảnh (JPEG/PNG/WebP/GIF <= 5MB), video (MP4/WebM <= 15MB) hoặc Lottie JSON (<= 15MB).",
  };
}

export function validateMusicAudioFile(
  file: UploadValidationFile
): UploadValidationResult {
  const mime = file.type.trim().toLowerCase();
  if (
    !(ALLOWED_MUSIC_AUDIO_MIME_TYPES as readonly string[]).includes(mime)
  ) {
    return {
      ok: false,
      error:
        "Chỉ chấp nhận tệp âm thanh MP3, WAV, OGG, AAC, MP4 hoặc WebM.",
    };
  }
  if (file.size <= 0 || file.size > MAX_MUSIC_AUDIO_BYTES) {
    return {
      ok: false,
      error: "Dung lượng tệp nhạc tối đa 20 MB.",
    };
  }
  return { ok: true, contentType: mime, detectedKind: "audio" };
}

export function buildSafeStoragePath(prefix: string, fileName: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9/_-]/g, "").replace(/^\/+|\/+$/g, "");
  const dotIdx = fileName.lastIndexOf(".");
  const rawExt = dotIdx >= 0 ? fileName.slice(dotIdx + 1) : "";
  const safeExt = rawExt.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10);
  const rawBase = (dotIdx >= 0 ? fileName.slice(0, dotIdx) : fileName)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const baseName = rawBase || "asset";
  const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${cleanPrefix}/${uniqueSuffix}-${baseName}${safeExt ? `.${safeExt}` : ""}`;
}

export type CategoryUpsertInput = z.input<typeof categoryUpsertSchema>;
export type ProductUpsertInput = z.input<typeof productUpsertSchema>;
export type ImportKeysInput = z.input<typeof importKeysSchema>;
export type RefundOrderInput = z.input<typeof refundOrderSchema>;
export type ApproveManualOrderInput = z.input<typeof approveManualOrderSchema>;
export type ApproveManualDepositInput = z.input<typeof approveManualDepositSchema>;
export type RejectManualDepositInput = z.input<typeof rejectManualDepositSchema>;
export type AdjustBalanceInput = z.input<typeof adjustBalanceSchema>;
export type SetUserBanInput = z.input<typeof setUserBanSchema>;
export type UpdateUserRoleInput = z.input<typeof updateUserRoleSchema>;
export type ResetUserPasswordInput = z.input<typeof resetUserPasswordSchema>;
export type MusicTrackUpsertInput = z.input<typeof musicTrackUpsertSchema>;
export type AppearanceSettingsInput = z.input<typeof appearanceSettingsSchema>;
export type GeneralSettingsInput = z.input<typeof generalSettingsSchema>;

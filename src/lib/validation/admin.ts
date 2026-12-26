import {
  ALLOWED_HERO_VIDEO_OR_LOTTIE_MIME_TYPES,
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_MUSIC_AUDIO_MIME_TYPES,
  MAX_HERO_MEDIA_BYTES,
  MAX_LOTTIE_JSON_BYTES,
  MAX_MUSIC_AUDIO_BYTES,
  MAX_PRODUCT_IMAGE_BYTES,
  measureStructuredDeliveryBudget,
  validateHeroMediaFile,
  validateMusicAudioFile,
  validateProductImageFile,
  type UploadValidationFile,
  type UploadValidationResult,
} from "@/lib/constants/admin-upload";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";
import { MAX_PURCHASE_QUANTITY } from "@/lib/constants/order";
import { normalizeAccountCode } from "@/lib/game/presets";
import { isSensitiveServiceField } from "@/lib/validation/service-inputs";
import { z } from "@/lib/validation/zod-config";
import {
  STAFF_PERMISSION_KEYS,
  type StaffPermissionKey,
} from "@/lib/supabase/types";
import { strongPasswordSchema } from "@/lib/validation/auth";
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
  ScratchCardRatesSchema,
  StaffApprovalPolicySchema,
  StorefrontContentSchema,
  SupportSettingsSchema,
  ThemeSettingsSchema,
  TopupBonusTierSchema,
} from "@/lib/validation/settings";

export {
  ALLOWED_HERO_VIDEO_OR_LOTTIE_MIME_TYPES,
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_MUSIC_AUDIO_MIME_TYPES,
  MAX_HERO_MEDIA_BYTES,
  MAX_LOTTIE_JSON_BYTES,
  MAX_MUSIC_AUDIO_BYTES,
  MAX_PRODUCT_IMAGE_BYTES,
  measureStructuredDeliveryBudget,
  validateHeroMediaFile,
  validateMusicAudioFile,
  validateProductImageFile,
  type UploadValidationFile,
  type UploadValidationResult,
};

export const KEBAB_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const STAFF_PERMISSION_LABELS: Record<StaffPermissionKey, string> = {
  manage_products: "Quản lý sản phẩm & Mã giảm giá",
  manage_keys: "Quản lý kho License Key",
  manage_orders: "Quản lý đơn hàng & Ticket hỗ trợ",
  manage_users: "Quản lý thành viên & khóa tài khoản",
  manage_deposits: "Quản lý nạp ví & đối soát VietQR",
  manage_reviews: "Kiểm duyệt đánh giá",
  manage_theme: "Tùy biến giao diện & Hero",
  manage_music: "Quản lý danh sách nhạc nền",
  manage_settings: "Cài đặt hệ thống & chính sách",
};

function isSafeNonEmptyMediaUrl(value: string): boolean {
  return isSafePublicMediaUrl(value);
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
  "service",
  "free_link",
  "free_direct",
] as const;

export const serviceFieldSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1, "Mã trường dịch vụ không được trống.")
    .max(40, "Mã trường tối đa 40 ký tự.")
    .regex(/^[a-z0-9_]+$/i, "Mã trường chỉ gồm chữ, số và dấu gạch dưới."),
  label: z
    .string()
    .trim()
    .min(1, "Nhãn trường dịch vụ không được trống.")
    .max(80, "Nhãn trường tối đa 80 ký tự."),
  placeholder: z
    .string()
    .trim()
    .max(120, "Gợi ý tối đa 120 ký tự.")
    .optional()
    .default(""),
  required: z.boolean().optional().default(true),
});

export const volumeTierSchema = z.object({
  min_qty: z
    .number({ error: "Số lượng tối thiểu phải là số nguyên." })
    .int("Số lượng tối thiểu phải là số nguyên.")
    .min(2, "Mức giá sỉ áp dụng từ 2 sản phẩm trở lên.")
    .max(
      MAX_PURCHASE_QUANTITY,
      `Mức số lượng giá sỉ tối đa ${MAX_PURCHASE_QUANTITY.toLocaleString("vi-VN")} sản phẩm.`
    ),
  unit_price: z
    .number({ error: "Đơn giá sỉ phải là số nguyên VND." })
    .int("Đơn giá sỉ phải là số nguyên VND.")
    .min(0, "Đơn giá sỉ không được âm.")
    .max(1_000_000_000, "Đơn giá sỉ vượt quá giới hạn."),
});

export const OPERATIONAL_STATUS_VALUES = [
  "working",
  "updating",
  "maintenance",
] as const;

export const DOWNLOAD_VISIBILITY_VALUES = ["public", "buyers_only"] as const;

export const customSpecItemSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, "Tên thông số không được trống.")
    .max(80, "Tên thông số tối đa 80 ký tự."),
  value: z
    .string()
    .trim()
    .min(1, "Chi tiết thông số không được trống.")
    .max(240, "Chi tiết thông số tối đa 240 ký tự."),
});

export const productSpecsSchema = z
  .object({
    auto_delivery_kind: z.enum(["key_pool", "fixed"]).optional().default("key_pool"),
    stock_limit: z
      .number({ error: "Số lượng giới hạn phải là số nguyên." })
      .int("Số lượng giới hạn phải là số nguyên.")
      .min(0, "Số lượng không được âm.")
      .max(1_000_000, "Số lượng tối đa 1.000.000.")
      .nullable()
      .optional()
      .default(null),
    preview_video_url: SafeMediaUrlSchema.nullable()
      .optional()
      .transform((v) => (!v || v === "" ? null : v)),
    hwid_lock: z.boolean().optional().default(false),
    require_hwid: z.boolean().optional().default(false),
    game_service_type: z
      .enum(["account", "account_random", "item", "boosting", "other"])
      .nullable()
      .optional()
      .default(null),
    account_code: z
      .string()
      .trim()
      .max(36, "Mã số acc tối đa 36 ký tự.")
      .nullable()
      .optional()
      .transform((v) => (v ? normalizeAccountCode(v) : null))
      .default(null),
    service_prerequisite: z
      .string()
      .trim()
      .max(240, "Điều kiện đặt dịch vụ tối đa 240 ký tự.")
      .nullable()
      .optional()
      .transform((v) => (!v || v.length === 0 ? null : v))
      .default(null),
    group_title: z
      .string()
      .trim()
      .max(120, "Tiêu đề nhóm tối đa 120 ký tự.")
      .nullable()
      .optional()
      .transform((v) => (!v || v.length === 0 ? null : v))
      .default(null),
    group_min_price: z
      .number()
      .int()
      .min(0)
      .max(1_000_000_000)
      .nullable()
      .optional()
      .default(null),
    group_package_count: z
      .number()
      .int()
      .min(2)
      .max(200)
      .nullable()
      .optional()
      .default(null),
    custom_specs: z
      .array(customSpecItemSchema)
      .max(20, "Tối đa 20 thông số kỹ thuật tùy chỉnh.")
      .optional()
      .default([]),
    admin_hidden: z.boolean().optional(),
    key_type: z
      .string()
      .trim()
      .max(120, "Loại sản phẩm tối đa 120 ký tự.")
      .optional()
      .default(""),
    duration_label: z
      .string()
      .trim()
      .max(120, "Thời hạn tối đa 120 ký tự.")
      .optional()
      .default(""),
    device_limit: z
      .string()
      .trim()
      .max(120, "Giới hạn thiết bị tối đa 120 ký tự.")
      .optional()
      .default(""),
    compatibility: z
      .string()
      .trim()
      .max(160, "Hệ điều hành / phiên bản tương thích tối đa 160 ký tự.")
      .optional()
      .default(""),
    activation_method: z
      .string()
      .trim()
      .max(240, "Cách kích hoạt tối đa 240 ký tự.")
      .optional()
      .default(""),
    delivery_time: z
      .string()
      .trim()
      .max(160, "Thời gian giao tối đa 160 ký tự.")
      .optional()
      .default(""),
    warranty_terms: z
      .string()
      .trim()
      .max(240, "Điều kiện bảo hành tối đa 240 ký tự.")
      .optional()
      .default(""),
  })
  .optional()
  .default({
    auto_delivery_kind: "key_pool",
    stock_limit: null,
    preview_video_url: null,
    hwid_lock: false,
    require_hwid: false,
    game_service_type: null,
    account_code: null,
    service_prerequisite: null,
    group_title: null,
    group_min_price: null,
    group_package_count: null,
    custom_specs: [],
    key_type: "",
    duration_label: "",
    device_limit: "",
    compatibility: "",
    activation_method: "",
    delivery_time: "",
    warranty_terms: "",
  });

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
      .max(4000, "Nội dung bàn giao cố định tối đa 4.000 ký tự.")
      .nullable()
      .optional()
      .transform((v) => (!v || v === "" ? null : v)),
    operational_status: z
      .enum(OPERATIONAL_STATUS_VALUES, {
        error: "Trạng thái vận hành không hợp lệ.",
      })
      .optional()
      .default("working"),
    version_label: z
      .string()
      .trim()
      .max(40, "Nhãn phiên bản tối đa 40 ký tự.")
      .optional()
      .default(""),
    download_url: SafeHrefSchema.nullable()
      .optional()
      .transform((v) => (!v || v === "" ? null : v)),
    download_visibility: z
      .enum(DOWNLOAD_VISIBILITY_VALUES, {
        error: "Quyền xem link tải Loader không hợp lệ.",
      })
      .optional()
      .default("buyers_only"),
    warranty_label: z
      .string()
      .trim()
      .max(80, "Nhãn bảo hành tối đa 80 ký tự.")
      .optional()
      .default(""),
    pre_purchase_note: z
      .string()
      .trim()
      .max(600, "Lưu ý trước khi mua tối đa 600 ký tự.")
      .optional()
      .default(""),
    variant_group: z
      .union([
        z
          .string()
          .trim()
          .toLowerCase()
          .max(80, "Mã nhóm gói tối đa 80 ký tự.")
          .regex(
            KEBAB_SLUG_REGEX,
            "Mã nhóm gói phải ở dạng kebab-case (vd: gta-vip-menu)."
          ),
        z.literal(""),
        z.null(),
      ])
      .optional()
      .transform((v) => (!v || v === "" ? null : v)),
    variant_label: z
      .string()
      .trim()
      .max(40, "Nhãn gói/thời hạn tối đa 40 ký tự.")
      .optional()
      .default(""),
    variant_sort_order: z
      .number({ error: "Thứ tự gói phải là số nguyên." })
      .int("Thứ tự gói phải là số nguyên.")
      .min(0, "Thứ tự gói tối thiểu là 0.")
      .max(1000, "Thứ tự gói tối đa 1.000.")
      .optional()
      .default(0),
    hide_from_store_grid: z.boolean().optional().default(false),
    service_fields: z
      .array(serviceFieldSchema)
      .max(6, "Tối đa 6 trường thông tin dịch vụ.")
      .optional()
      .default([]),
    sla_hours: z
      .number({ error: "Cam kết SLA phải là số nguyên giờ." })
      .int("Cam kết SLA phải là số nguyên giờ.")
      .min(1, "Thời gian cam kết SLA tối thiểu 1 giờ.")
      .max(720, "Thời gian cam kết SLA tối đa 720 giờ (30 ngày).")
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? null : v)),
    sla_label: z
      .string()
      .trim()
      .max(100, "Nhãn cam kết SLA tối đa 100 ký tự.")
      .optional()
      .default(""),
    volume_tiers: z
      .array(volumeTierSchema)
      .max(5, "Tối đa 5 mức giá sỉ theo số lượng.")
      .optional()
      .default([]),
    allow_preorder: z.boolean().optional().default(false),
    flash_sale_price: z
      .number({ error: "Giá Flash Sale phải là số nguyên VND." })
      .int("Giá Flash Sale phải là số nguyên VND.")
      .min(0, "Giá Flash Sale không được âm.")
      .max(1_000_000_000, "Giá Flash Sale vượt quá giới hạn.")
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? null : v)),
    flash_sale_ends_at: z
      .string()
      .trim()
      .nullable()
      .optional()
      .transform((v) => (!v || v === "" ? null : v)),
    low_stock_threshold: z
      .number({ error: "Ngưỡng sắp hết hàng phải là số nguyên." })
      .int("Ngưỡng sắp hết hàng phải là số nguyên.")
      .min(0, "Ngưỡng sắp hết hàng tối thiểu 0.")
      .max(1000, "Ngưỡng sắp hết hàng tối đa 1.000.")
      .optional()
      .default(3),
    cost_price: z
      .number({ error: "Giá vốn phải là số nguyên VND." })
      .int("Giá vốn phải là số nguyên VND.")
      .min(0, "Giá vốn không được âm.")
      .max(1_000_000_000, "Giá vốn vượt quá giới hạn.")
      .optional()
      .default(0),
    stock_limit: z
      .number({ error: "Số lượng tồn kho phải là số nguyên." })
      .int("Số lượng tồn kho phải là số nguyên.")
      .min(0, "Số lượng tồn kho không được âm.")
      .max(1_000_000, "Số lượng tồn kho tối đa 1.000.000.")
      .nullable()
      .optional()
      .default(null),
    key_pool_id: z
      .union([z.string().uuid("Mã kho key không hợp lệ."), z.literal(""), z.null()])
      .optional()
      .transform((v) => (!v || v === "" ? null : v)),
    product_specs: productSpecsSchema,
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
      .max(8, "Tối đa 8 ảnh sản phẩm."),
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
    if (
      data.product_mode !== "free_link" &&
      data.product_mode !== "free_direct" &&
      data.price <= 0
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["price"],
        message: "Sản phẩm thương mại phải có giá bán lớn hơn 0 ₫.",
      });
    }
    if (
      data.product_mode === "paid_auto" &&
      data.product_specs?.auto_delivery_kind === "fixed" &&
      !data.download_url &&
      !data.free_public_code
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["download_url"],
        message:
          "Vui lòng nhập Link bàn giao cố định hoặc Nội dung bàn giao cố định cho Hàng tự động.",
      });
    }
    if (
      data.flash_sale_price !== null &&
      data.flash_sale_price !== undefined &&
      data.price > 0 &&
      data.flash_sale_price >= data.price
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["flash_sale_price"],
        message: "Giá Flash Sale phải nhỏ hơn giá bán thông thường.",
      });
    }
    if (
      data.product_specs?.game_service_type === "item" &&
      data.service_fields.some((f) => isSensitiveServiceField(f.id, f.label))
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["service_fields"],
        message:
          "Gói Vật phẩm Ingame / Gamepass chỉ nên yêu cầu Username hoặc UID, không được yêu cầu mật khẩu hay mã bảo mật.",
      });
    }
    if (
      data.flash_sale_ends_at &&
      Number.isNaN(Date.parse(data.flash_sale_ends_at))
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["flash_sale_ends_at"],
        message: "Thời điểm kết thúc Flash Sale không hợp lệ.",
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

export const keyPoolUpsertSchema = z.object({
  id: z.string().uuid("Mã kho key không hợp lệ.").optional(),
  name: z
    .string()
    .trim()
    .min(1, "Tên kho key không được để trống.")
    .max(120, "Tên kho key tối đa 120 ký tự."),
  description: z
    .string()
    .trim()
    .max(500, "Ghi chú kho key tối đa 500 ký tự.")
    .optional()
    .default(""),
  is_active: z.boolean().optional().default(true),
});

export const importPoolKeysSchema = z.object({
  poolId: z.string().uuid("Mã kho key không hợp lệ."),
  rawKeys: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập danh sách key / tài khoản (mỗi dòng 1 mục).")
    .max(200_000, "Nội dung key quá lớn."),
});

export const linkProductKeyPoolSchema = z.object({
  productId: z.string().uuid("Mã sản phẩm không hợp lệ."),
  keyPoolId: z
    .union([z.string().uuid("Mã kho key không hợp lệ."), z.literal(""), z.null()])
    .transform((v) => (!v || v === "" ? null : v)),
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
    .max(4000, "Nội dung bàn giao tối đa 4000 ký tự.")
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
  actualCardValue: z
    .number({ error: "Mệnh giá thực tế phải là số nguyên VND." })
    .int("Mệnh giá thực tế phải là số nguyên VND.")
    .refine(
      (v) =>
        [10000, 20000, 30000, 50000, 100000, 200000, 300000, 500000, 1000000].includes(
          v
        ),
      "Mệnh giá thực tế của thẻ cào không hợp lệ."
    )
    .nullable()
    .optional()
    .default(null),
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
  isBonus: z.boolean().optional().default(true),
});

export const replaceOrderKeySchema = z.object({
  orderId: z.string().uuid("Mã đơn hàng không hợp lệ."),
  oldKeyId: z.string().uuid("Mã key cần đổi không hợp lệ."),
  reason: z
    .string()
    .trim()
    .min(3, "Vui lòng nhập lý do đổi bảo hành tối thiểu 3 ký tự.")
    .max(500, "Lý do đổi bảo hành tối đa 500 ký tự."),
});

export const resolveUnmatchedTransferSchema = z
  .object({
    transferId: z.string().uuid("Mã giao dịch treo không hợp lệ."),
    action: z.enum(["credit", "ignore"], {
      error: "Thao tác xử lý không hợp lệ.",
    }),
    targetUserId: z
      .union([z.string().uuid("Mã người dùng không hợp lệ."), z.literal(""), z.null()])
      .optional()
      .transform((v) => (!v || v === "" ? null : v)),
    depositId: z
      .union([z.string().uuid("Mã đơn nạp không hợp lệ."), z.literal(""), z.null()])
      .optional()
      .transform((v) => (!v || v === "" ? null : v)),
    note: z
      .string()
      .trim()
      .max(500, "Ghi chú xử lý tối đa 500 ký tự.")
      .optional()
      .default(""),
  })
  .superRefine((data, ctx) => {
    if (data.action === "ignore" && data.note.length < 5) {
      ctx.addIssue({
        code: "custom",
        path: ["note"],
        message: "Vui lòng nhập lý do bỏ qua tối thiểu 5 ký tự.",
      });
    }
  });

export const setUserBanSchema = z.object({
  targetUserId: z.string().uuid("Mã người dùng không hợp lệ."),
  isBanned: z.boolean(),
  reason: z
    .string()
    .trim()
    .max(500, "Lý do tối đa 500 ký tự.")
    .optional()
    .default(""),
});

const staffPermissionsShape = Object.fromEntries(
  STAFF_PERMISSION_KEYS.map((key) => [key, z.boolean().optional().default(false)])
) as Record<
  StaffPermissionKey,
  z.ZodDefault<z.ZodOptional<z.ZodBoolean>>
>;

const DEFAULT_FALSE_STAFF_PERMISSIONS = Object.fromEntries(
  STAFF_PERMISSION_KEYS.map((key) => [key, false])
) as Record<StaffPermissionKey, boolean>;

export const staffPermissionsRecordSchema = z.object(staffPermissionsShape);

export const updateUserRoleSchema = z.object({
  targetUserId: z.string().uuid("Mã người dùng không hợp lệ."),
  role: z.enum(["member", "staff", "admin"], {
    error: "Vai trò tài khoản không hợp lệ (chỉ gồm Khách hàng, Quản trị viên hoặc Admin).",
  }),
  staffPermissions: staffPermissionsRecordSchema
    .optional()
    .default(DEFAULT_FALSE_STAFF_PERMISSIONS),
  reason: z
    .string()
    .trim()
    .min(5, "Lý do thay đổi phân quyền tối thiểu 5 ký tự.")
    .max(500, "Lý do tối đa 500 ký tự."),
});

export const deleteUserAccountSchema = z.object({
  targetUserId: z.string().uuid("Mã người dùng không hợp lệ."),
  confirmHandle: z
    .string()
    .trim()
    .max(80, "Tên tài khoản xác nhận không hợp lệ.")
    .optional()
    .default(""),
  reason: z
    .string()
    .trim()
    .max(500, "Lý do tối đa 500 ký tự.")
    .optional()
    .default(""),
});

export const resetUserPasswordSchema = z.object({
  targetUserId: z.string().uuid("Mã người dùng không hợp lệ."),
  newPassword: strongPasswordSchema,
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
    topup_bonus_tiers: z.array(TopupBonusTierSchema).max(6).optional(),
    vip_tiers_enabled: z.boolean().optional(),
    scratch_card_rates: ScratchCardRatesSchema.optional(),
    scratch_card_wrong_denom_penalty_percent: z
      .number()
      .int("Tỷ lệ phạt sai mệnh giá phải là số nguyên (%).")
      .min(0, "Tỷ lệ phạt tối thiểu 0%.")
      .max(90, "Tỷ lệ phạt tối đa 90%.")
      .optional(),
    staff_approval_policy: StaffApprovalPolicySchema.optional(),
    bank_info: BankInfoSettingsSchema.optional(),
    footer: FooterSettingsSchema.optional(),
    policies: PoliciesSettingsSchema,
  })
  .refine((data) => data.deposit_max_vnd >= data.deposit_min_vnd, {
    message: "Hạn mức nạp tối đa phải lớn hơn hoặc bằng hạn mức tối thiểu.",
    path: ["deposit_max_vnd"],
  });

const BLOCKED_STORAGE_EXTENSIONS = new Set([
  "html",
  "htm",
  "xhtml",
  "svg",
  "xml",
  "js",
  "mjs",
  "cjs",
  "ts",
  "jsx",
  "tsx",
  "php",
  "phtml",
  "jsp",
  "asp",
  "aspx",
  "swf",
  "wasm",
  "sh",
  "bat",
  "cmd",
  "ps1",
]);

export function buildSafeStoragePath(
  prefix: string,
  fileName: string,
  forcedExtension?: string
): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9/_-]/g, "").replace(/^\/+|\/+$/g, "");
  const dotIdx = fileName.lastIndexOf(".");
  const rawExt =
    forcedExtension !== undefined
      ? forcedExtension
      : dotIdx >= 0
        ? fileName.slice(dotIdx + 1)
        : "";
  const candidateExt = rawExt.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10);
  const safeExt = BLOCKED_STORAGE_EXTENSIONS.has(candidateExt) ? "bin" : candidateExt;
  const rawBase = (dotIdx >= 0 ? fileName.slice(0, dotIdx) : fileName)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const baseName = rawBase || "asset";
  const randomToken =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}`;
  const uniqueSuffix = `${Date.now()}-${randomToken}`;
  return `${cleanPrefix}/${uniqueSuffix}-${baseName}${safeExt ? `.${safeExt}` : ""}`;
}

export const couponUpsertSchema = z
  .object({
    id: z.string().uuid("Mã coupon không hợp lệ.").optional(),
    code: z
      .string({ error: "Mã giảm giá không được để trống." })
      .trim()
      .toUpperCase()
      .min(3, "Mã giảm giá tối thiểu 3 ký tự.")
      .max(40, "Mã giảm giá tối đa 40 ký tự.")
      .regex(
        /^[A-Z0-9_-]{3,40}$/,
        "Mã chỉ gồm chữ IN HOA, số, gạch ngang (-) hoặc gạch dưới (_)."
      ),
    title: z
      .string()
      .trim()
      .max(120, "Mô tả ngắn tối đa 120 ký tự.")
      .optional()
      .default(""),
    discount_type: z.enum(["percent", "fixed"], {
      error: "Loại giảm giá phải là percent hoặc fixed.",
    }),
    discount_value: z
      .number({ error: "Giá trị giảm phải là số nguyên dương." })
      .int("Giá trị giảm phải là số nguyên.")
      .min(1, "Giá trị giảm tối thiểu là 1.")
      .max(1_000_000_000, "Giá trị giảm vượt quá giới hạn."),
    max_discount_amount: z
      .number({ error: "Mức giảm tối đa phải là số nguyên dương." })
      .int("Mức giảm tối đa phải là số nguyên.")
      .min(1, "Mức giảm tối đa phải lớn hơn 0.")
      .max(1_000_000_000, "Mức giảm tối đa vượt giới hạn.")
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? null : v)),
    min_order_amount: z
      .number({ error: "Đơn tối thiểu phải là số nguyên VND." })
      .int("Đơn tối thiểu phải là số nguyên.")
      .min(0, "Đơn tối thiểu không được âm.")
      .max(1_000_000_000, "Đơn tối thiểu vượt giới hạn.")
      .optional()
      .default(0),
    product_id: z
      .union([z.string().uuid("Sản phẩm áp dụng không hợp lệ."), z.literal(""), z.null()])
      .optional()
      .transform((v) => (!v || v === "" ? null : v)),
    max_uses: z
      .number({ error: "Tổng lượt dùng tối đa phải là số nguyên dương." })
      .int("Tổng lượt dùng tối đa phải là số nguyên.")
      .min(1, "Tổng lượt dùng tối thiểu là 1.")
      .max(1_000_000, "Tổng lượt dùng tối đa 1.000.000.")
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? null : v)),
    max_uses_per_user: z
      .number({ error: "Giới hạn mỗi người phải là số nguyên." })
      .int("Giới hạn mỗi người phải là số nguyên.")
      .min(1, "Giới hạn mỗi người tối thiểu là 1.")
      .max(100, "Giới hạn mỗi người tối đa 100.")
      .optional()
      .default(1),
    is_active: z.boolean().optional().default(true),
    is_public_hint: z.boolean().optional().default(false),
    starts_at: z
      .string()
      .trim()
      .nullable()
      .optional()
      .transform((v) => (!v || v === "" ? null : v)),
    expires_at: z
      .string()
      .trim()
      .nullable()
      .optional()
      .transform((v) => (!v || v === "" ? null : v)),
  })
  .superRefine((data, ctx) => {
    if (data.discount_type === "percent" && data.discount_value > 100) {
      ctx.addIssue({
        code: "custom",
        path: ["discount_value"],
        message: "Mã giảm theo % chỉ từ 1 đến 100%.",
      });
    }
    if (data.starts_at && Number.isNaN(Date.parse(data.starts_at))) {
      ctx.addIssue({
        code: "custom",
        path: ["starts_at"],
        message: "Thời gian bắt đầu không hợp lệ.",
      });
    }
    if (data.expires_at && Number.isNaN(Date.parse(data.expires_at))) {
      ctx.addIssue({
        code: "custom",
        path: ["expires_at"],
        message: "Thời gian hết hạn không hợp lệ.",
      });
    }
    if (data.starts_at && data.expires_at) {
      if (Date.parse(data.expires_at) <= Date.parse(data.starts_at)) {
        ctx.addIssue({
          code: "custom",
          path: ["expires_at"],
          message: "Thời gian hết hạn phải sau thời gian bắt đầu.",
        });
      }
    }
  });

const DISCORD_WEBHOOK_HOSTS = new Set([
  "discord.com",
  "discordapp.com",
  "ptb.discord.com",
  "canary.discord.com",
]);

function isSafeDiscordWebhookUrlOrEmpty(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === "https:" &&
      DISCORD_WEBHOOK_HOSTS.has(parsed.hostname.toLowerCase()) &&
      parsed.pathname.startsWith("/api/webhooks/")
    );
  } catch {
    return false;
  }
}

export const privateAlertSettingsSchema = z
  .object({
    telegram_enabled: z.boolean().default(false),
    telegram_bot_token: z
      .string()
      .trim()
      .max(200, "Bot Token tối đa 200 ký tự.")
      .refine(
        (v) => v === "" || !/[\s/?#\\]/.test(v),
        "Định dạng Bot Token Telegram không hợp lệ."
      )
      .default(""),
    has_existing_telegram_token: z.boolean().optional().default(false),
    clear_telegram_bot_token: z.boolean().optional().default(false),
    telegram_chat_id: z
      .string()
      .trim()
      .max(80, "Chat ID tối đa 80 ký tự.")
      .default(""),
    discord_enabled: z.boolean().default(false),
    discord_webhook_url: z
      .string()
      .trim()
      .max(500, "Discord Webhook URL tối đa 500 ký tự.")
      .refine(
        isSafeDiscordWebhookUrlOrEmpty,
        "Discord Webhook URL phải là HTTPS thuộc domain discord.com/api/webhooks/..."
      )
      .default(""),
    has_existing_discord_webhook: z.boolean().optional().default(false),
    clear_discord_webhook_url: z.boolean().optional().default(false),
    notify_on_order: z.boolean().default(true),
    notify_on_deposit: z.boolean().default(true),
    notify_on_withdrawal: z.boolean().default(true),
    notify_on_ticket: z.boolean().default(true),
    notify_on_low_stock: z.boolean().default(true),
  })
  .superRefine((data, ctx) => {
    const hasEffectiveTelegramToken =
      Boolean(data.telegram_bot_token) ||
      (data.has_existing_telegram_token && !data.clear_telegram_bot_token);
    if (
      data.telegram_enabled &&
      (!hasEffectiveTelegramToken || !data.telegram_chat_id)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["telegram_chat_id"],
        message:
          "Vui lòng nhập đầy đủ Bot Token và Chat ID khi bật cảnh báo Telegram.",
      });
    }
    const hasEffectiveDiscordWebhook =
      Boolean(data.discord_webhook_url) ||
      (data.has_existing_discord_webhook && !data.clear_discord_webhook_url);
    if (data.discord_enabled && !hasEffectiveDiscordWebhook) {
      ctx.addIssue({
        code: "custom",
        path: ["discord_webhook_url"],
        message:
          "Vui lòng nhập Discord Webhook URL khi bật cảnh báo Discord.",
      });
    }
  });

function isSafeCardGatewayUrlOrEmpty(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) ||
      host === "::1" ||
      host.startsWith("[")
    ) {
      return false;
    }
    return host.includes(".");
  } catch {
    return false;
  }
}

export const cardGatewaySettingsSchema = z
  .object({
    card_gateway_enabled: z.boolean().default(false),
    card_gateway_url: z
      .string()
      .trim()
      .max(300, "URL cổng gạch thẻ tối đa 300 ký tự.")
      .refine(
        isSafeCardGatewayUrlOrEmpty,
        "URL cổng gạch thẻ phải là HTTPS công khai hợp lệ (VD: https://thesieure.com/chargingws/v2)."
      )
      .default(""),
    card_gateway_partner_id: z
      .string()
      .trim()
      .max(120, "Partner ID tối đa 120 ký tự.")
      .default(""),
    card_gateway_partner_key: z
      .string()
      .trim()
      .max(200, "Partner Key tối đa 200 ký tự.")
      .default(""),
    has_existing_partner_key: z.boolean().optional().default(false),
    clear_card_gateway_partner_key: z.boolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    const hasEffectiveKey =
      Boolean(data.card_gateway_partner_key) ||
      (data.has_existing_partner_key && !data.clear_card_gateway_partner_key);
    if (data.card_gateway_enabled) {
      if (!data.card_gateway_url) {
        ctx.addIssue({
          code: "custom",
          path: ["card_gateway_url"],
          message: "Vui lòng nhập URL API cổng gạch thẻ khi bật chế độ tự động 24/7.",
        });
      }
      if (!data.card_gateway_partner_id) {
        ctx.addIssue({
          code: "custom",
          path: ["card_gateway_partner_id"],
          message: "Vui lòng nhập Partner ID của cổng gạch thẻ.",
        });
      }
      if (!hasEffectiveKey) {
        ctx.addIssue({
          code: "custom",
          path: ["card_gateway_partner_key"],
          message: "Vui lòng nhập Partner Key của cổng gạch thẻ.",
        });
      }
    }
  });

export const adminWithdrawalReviewSchema = z
  .object({
    requestId: z.string().uuid("Mã yêu cầu rút tiền không hợp lệ."),
    action: z.enum(["approve", "reject"]),
    adminNote: z
      .string()
      .trim()
      .max(500, "Ghi chú xử lý tối đa 500 ký tự.")
      .optional()
      .default(""),
  })
  .superRefine((data, ctx) => {
    if (data.action === "reject" && data.adminNote.length < 5) {
      ctx.addIssue({
        code: "custom",
        path: ["adminNote"],
        message: "Vui lòng nhập lý do từ chối tối thiểu 5 ký tự.",
      });
    }
  });

export type CategoryUpsertInput = z.input<typeof categoryUpsertSchema>;
export type ProductUpsertInput = z.input<typeof productUpsertSchema>;
export type CouponUpsertInput = z.input<typeof couponUpsertSchema>;
export type ImportKeysInput = z.input<typeof importKeysSchema>;
export type KeyPoolUpsertInput = z.input<typeof keyPoolUpsertSchema>;
export type ImportPoolKeysInput = z.input<typeof importPoolKeysSchema>;
export type LinkProductKeyPoolInput = z.input<typeof linkProductKeyPoolSchema>;
export type RefundOrderInput = z.input<typeof refundOrderSchema>;
export type ApproveManualOrderInput = z.input<typeof approveManualOrderSchema>;
export type ApproveManualDepositInput = z.input<typeof approveManualDepositSchema>;
export type RejectManualDepositInput = z.input<typeof rejectManualDepositSchema>;
export type AdjustBalanceInput = z.input<typeof adjustBalanceSchema>;
export type SetUserBanInput = z.input<typeof setUserBanSchema>;
export type UpdateUserRoleInput = z.input<typeof updateUserRoleSchema>;
export type DeleteUserAccountInput = z.input<typeof deleteUserAccountSchema>;
export type ResetUserPasswordInput = z.input<typeof resetUserPasswordSchema>;
export type MusicTrackUpsertInput = z.input<typeof musicTrackUpsertSchema>;
export type AppearanceSettingsInput = z.input<typeof appearanceSettingsSchema>;
export type GeneralSettingsInput = z.input<typeof generalSettingsSchema>;
export type PrivateAlertSettingsInput = z.input<typeof privateAlertSettingsSchema>;
export type CardGatewaySettingsInput = z.input<typeof cardGatewaySettingsSchema>;
export type AdminWithdrawalReviewInput = z.input<typeof adminWithdrawalReviewSchema>;
export type ReplaceOrderKeyInput = z.input<typeof replaceOrderKeySchema>;
export type ResolveUnmatchedTransferInput = z.input<
  typeof resolveUnmatchedTransferSchema
>;

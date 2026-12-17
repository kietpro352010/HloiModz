"use server";

import {
  AuthorizationError,
  evaluateStaffAccess,
  requireStaff,
} from "@/lib/auth/guards";
import { isSellerProfile } from "@/lib/auth/roles";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { buildSafeStoragePath } from "@/lib/validation/admin";
import { checkRateLimit } from "@/lib/utils/rate-limit";

export type AdminPublicUploadBucket = "public-media" | "music";

export interface CreateAdminPublicMediaSignedUploadInput {
  bucket?: AdminPublicUploadBucket;
  prefix: string;
  fileName: string;
  contentType: string;
  fileSize: number;
}

export type CreateAdminPublicMediaSignedUploadResult =
  | {
      ok: true;
      bucket: AdminPublicUploadBucket;
      storagePath: string;
      token: string;
      signedUrl: string;
      publicUrl: string;
    }
  | {
      ok: false;
      error: string;
    };

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_VIDEO_AUDIO_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_LOTTIE_JSON_BYTES = 2 * 1024 * 1024; // 2 MB

const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const ALLOWED_VIDEO_MIMES = new Set(["video/mp4", "video/webm"]);

const ALLOWED_AUDIO_MIMES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/ogg",
  "audio/wav",
  "audio/x-wav",
  "audio/mp4",
  "audio/x-m4a",
  "audio/aac",
  "audio/webm",
]);

const CANONICAL_EXT_BY_CONTENT_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/webm": "webm",
  "application/json": "json",
};

function normalizeSafePrefix(rawPrefix: string): string | null {
  const cleaned = rawPrefix.trim().replace(/^\/+|\/+$/g, "");
  if (
    !cleaned ||
    cleaned.length > 80 ||
    cleaned.includes("..") ||
    cleaned.includes("\\") ||
    cleaned.includes("//") ||
    !/^[a-z0-9/_-]+$/i.test(cleaned)
  ) {
    return null;
  }
  return cleaned.toLowerCase();
}

export async function createAdminPublicMediaSignedUploadAction(
  input: CreateAdminPublicMediaSignedUploadInput
): Promise<CreateAdminPublicMediaSignedUploadResult> {
  try {
    const ctx = await requireStaff();

    const rl = await checkRateLimit(
      "purchase",
      `admin-pub-upload:${ctx.userId}`
    );
    if (!rl.allowed) {
      return {
        ok: false,
        error: "Bạn tải tệp quá nhanh. Vui lòng thử lại sau ít giây.",
      };
    }

    const bucket: AdminPublicUploadBucket =
      input.bucket === "music" ? "music" : "public-media";
    const prefix = normalizeSafePrefix(input.prefix ?? "");
    if (!prefix) {
      return {
        ok: false,
        error: "Thư mục lưu trữ không hợp lệ.",
      };
    }

    // Enforce granular RBAC per storage namespace
    if (bucket === "music") {
      if (prefix !== "tracks" && !prefix.startsWith("tracks/")) {
        return {
          ok: false,
          error: "Đường dẫn tải nhạc nền không hợp lệ.",
        };
      }
      const canUploadMusic =
        evaluateStaffAccess(ctx.profile, "manage_music").ok ||
        evaluateStaffAccess(ctx.profile, "manage_settings").ok;
      if (!canUploadMusic) {
        return {
          ok: false,
          error: "Bạn không có quyền quản lý nhạc nền cửa hàng.",
        };
      }
    } else if (prefix === "products" || prefix.startsWith("products/")) {
      if (!evaluateStaffAccess(ctx.profile, "manage_products").ok) {
        return {
          ok: false,
          error: "Bạn không có quyền tải ảnh sản phẩm (manage_products).",
        };
      }
    } else if (
      prefix === "bank-qr" ||
      prefix.startsWith("bank-qr/") ||
      prefix === "qr" ||
      prefix.startsWith("qr/")
    ) {
      if (ctx.profile.role !== "admin") {
        return {
          ok: false,
          error:
            "Chỉ Chủ cửa hàng (Owner Admin) mới được phép tải ảnh QR ngân hàng.",
        };
      }
    } else if (
      prefix === "hero" ||
      prefix.startsWith("hero/") ||
      prefix === "slots" ||
      prefix.startsWith("slots/")
    ) {
      const canThemeOrSettings =
        evaluateStaffAccess(ctx.profile, "manage_theme").ok ||
        evaluateStaffAccess(ctx.profile, "manage_settings").ok;
      if (!canThemeOrSettings) {
        return {
          ok: false,
          error: "Bạn không có quyền cập nhật giao diện cửa hàng.",
        };
      }
    } else if (
      prefix === "music" ||
      prefix.startsWith("music/") ||
      prefix === "appearance" ||
      prefix.startsWith("appearance/")
    ) {
      const canMedia =
        evaluateStaffAccess(ctx.profile, "manage_music").ok ||
        evaluateStaffAccess(ctx.profile, "manage_theme").ok ||
        evaluateStaffAccess(ctx.profile, "manage_settings").ok;
      if (!canMedia) {
        return {
          ok: false,
          error: "Bạn không có quyền tải tài nguyên giao diện / nhạc nền.",
        };
      }
    } else if (
      prefix === "brand" ||
      prefix.startsWith("brand/") ||
      prefix === "branding" ||
      prefix.startsWith("branding/")
    ) {
      if (!evaluateStaffAccess(ctx.profile, "manage_settings").ok) {
        return {
          ok: false,
          error: "Bạn không có quyền cập nhật cài đặt thương hiệu (manage_settings).",
        };
      }
    } else {
      return {
        ok: false,
        error: "Phân vùng thư mục lưu trữ không được phép.",
      };
    }

    const contentType = (input.contentType ?? "").trim().toLowerCase();
    const fileSize =
      typeof input.fileSize === "number" && Number.isFinite(input.fileSize)
        ? Math.floor(input.fileSize)
        : 0;

    if (fileSize <= 0) {
      return {
        ok: false,
        error: "Tệp tải lên đang trống hoặc không hợp lệ.",
      };
    }

    if (bucket === "music") {
      if (!ALLOWED_AUDIO_MIMES.has(contentType)) {
        return {
          ok: false,
          error: "Chỉ hỗ trợ định dạng âm thanh MP3, OGG, WAV, M4A, AAC hoặc WebM.",
        };
      }
      if (fileSize > MAX_VIDEO_AUDIO_BYTES) {
        return {
          ok: false,
          error: "Tệp nhạc nền tối đa 15 MB.",
        };
      }
    } else if (ALLOWED_IMAGE_MIMES.has(contentType)) {
      if (fileSize > MAX_IMAGE_BYTES) {
        return {
          ok: false,
          error: "Ảnh tải lên tối đa 5 MB.",
        };
      }
    } else if (
      ALLOWED_VIDEO_MIMES.has(contentType) ||
      ALLOWED_AUDIO_MIMES.has(contentType)
    ) {
      if (
        prefix !== "hero" &&
        !prefix.startsWith("hero/") &&
        prefix !== "slots" &&
        !prefix.startsWith("slots/") &&
        prefix !== "music" &&
        !prefix.startsWith("music/")
      ) {
        return {
          ok: false,
          error: "Thư mục này chỉ cho phép tải lên tệp hình ảnh.",
        };
      }
      if (fileSize > MAX_VIDEO_AUDIO_BYTES) {
        return {
          ok: false,
          error: "Tệp video / âm thanh tối đa 15 MB.",
        };
      }
    } else if (
      contentType === "application/json" &&
      (prefix === "hero" ||
        prefix.startsWith("hero/") ||
        prefix === "slots" ||
        prefix.startsWith("slots/"))
    ) {
      if (fileSize > MAX_LOTTIE_JSON_BYTES) {
        return {
          ok: false,
          error: "Tệp hoạt ảnh Lottie (.json) tối đa 2 MB.",
        };
      }
    } else {
      return {
        ok: false,
        error:
          "Định dạng tệp không được phép (chỉ nhận JPEG, PNG, WebP, GIF; hoặc MP4, WebM, MP3, Lottie JSON cho khối Showcase).",
      };
    }

    const adminClient = tryCreateAdminClient();
    if (!adminClient) {
      return {
        ok: false,
        error:
          "Máy chủ chưa cấu hình khóa SUPABASE_SERVICE_ROLE_KEY để cấp quyền tải tệp.",
      };
    }

    const canonicalExt = CANONICAL_EXT_BY_CONTENT_TYPE[contentType];
    if (!canonicalExt) {
      return {
        ok: false,
        error: "Định dạng tệp không được hỗ trợ lưu trữ công khai.",
      };
    }

    const safeFileName = (input.fileName ?? "").trim() || `asset.${canonicalExt}`;
    const effectivePrefix =
      bucket === "public-media" &&
      (prefix === "products" || prefix.startsWith("products/")) &&
      isSellerProfile(ctx.profile)
        ? `products/seller-${ctx.userId}`
        : prefix;
    const storagePath = buildSafeStoragePath(
      effectivePrefix,
      safeFileName,
      canonicalExt
    );

    const { data: signedData, error: signErr } = await adminClient.storage
      .from(bucket)
      .createSignedUploadUrl(storagePath);

    if (signErr || !signedData?.token) {
      return {
        ok: false,
        error: `Không thể khởi tạo phiên tải tệp bảo mật: ${signErr?.message ?? "Lỗi Storage"}`,
      };
    }

    const {
      data: { publicUrl },
    } = adminClient.storage.from(bucket).getPublicUrl(storagePath);

    return {
      ok: true,
      bucket,
      storagePath,
      token: signedData.token,
      signedUrl: signedData.signedUrl,
      publicUrl,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return {
        ok: false,
        error: err.message,
      };
    }
    return {
      ok: false,
      error: "Không thể cấp liên kết tải tệp lên kho lưu trữ.",
    };
  }
}

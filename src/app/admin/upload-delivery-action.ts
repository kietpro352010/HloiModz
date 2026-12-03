"use server";

import { randomUUID } from "node:crypto";
import {
  AuthorizationError,
  evaluateStaffAccess,
  requireUser,
} from "@/lib/auth/guards";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import { detectTicketImageMagic } from "@/lib/utils/ticket-image";

const MAX_DELIVERY_FILE_BYTES = 4 * 1024 * 1024; // 4 MB cap for Supabase Free storage

const DELIVERY_BUCKET_ALLOWED_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
  "application/json",
  "text/plain",
  "text/csv",
  "application/pdf",
  "application/zip",
  "application/x-zip-compressed",
  "application/vnd.rar",
  "application/x-rar-compressed",
  "application/x-7z-compressed",
  "application/octet-stream",
];

const BLOCKED_EXTENSIONS = new Set([
  "html",
  "htm",
  "svg",
  "xml",
  "xhtml",
  "js",
  "mjs",
  "cjs",
  "php",
  "phtml",
  "swf",
  "jsp",
  "asp",
  "aspx",
  "sh",
  "bat",
  "cmd",
  "ps1",
]);

const SAFE_FILE_EXT_TO_MIME: Record<string, string> = {
  zip: "application/zip",
  rar: "application/x-rar-compressed",
  "7z": "application/x-7z-compressed",
  pdf: "application/pdf",
  txt: "text/plain",
  csv: "text/csv",
  json: "application/json",
  cfg: "text/plain",
  ini: "text/plain",
  lua: "text/plain",
  apk: "application/octet-stream",
  ipa: "application/octet-stream",
  exe: "application/octet-stream",
  dll: "application/octet-stream",
  bin: "application/octet-stream",
};

export type UploadDeliveryAssetResult =
  | { ok: true; url: string; kind: "image" | "file"; name: string }
  | { ok: false; error: string };

function sanitizeFileName(rawName: string): string {
  const cleaned = rawName
    .trim()
    .replace(/[^\w.\-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned.slice(0, 64) || "tep-ban-giao";
}

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf(".");
  if (idx < 0) return "";
  return name.slice(idx + 1).toLowerCase().trim();
}

function looksLikeActiveMarkup(bytes: Uint8Array): boolean {
  const head = Buffer.from(bytes.slice(0, 256))
    .toString("utf8")
    .trimStart()
    .toLowerCase();
  return (
    head.startsWith("<!doctype") ||
    head.startsWith("<html") ||
    head.startsWith("<svg") ||
    head.startsWith("<script") ||
    head.startsWith("<?xml")
  );
}

/**
 * Staff upload helper for delivery images and compact files (<= 4 MB) into `public-media`.
 * Uses immutable Cache-Control (1 year) to conserve Supabase Free egress.
 */
export async function uploadAdminDeliveryAssetAction(
  formData: FormData
): Promise<UploadDeliveryAssetResult> {
  let userId: string;
  try {
    const ctx = await requireUser();
    const allowed =
      evaluateStaffAccess(ctx.profile, "manage_orders").ok ||
      evaluateStaffAccess(ctx.profile, "manage_products").ok ||
      evaluateStaffAccess(ctx.profile, "manage_keys").ok;
    if (!allowed) {
      return {
        ok: false,
        error: "Bạn không có quyền tải tệp bàn giao.",
      };
    }
    userId = ctx.userId;
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, error: err.message };
    }
    return { ok: false, error: "Vui lòng đăng nhập bằng tài khoản quản trị." };
  }

  const rl = await checkRateLimit("purchase", `admin-delivery-upload:${userId}`);
  if (!rl.allowed) {
    return {
      ok: false,
      error: "Tải tệp quá nhanh, vui lòng đợi một lát.",
    };
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { ok: false, error: "Vui lòng chọn tệp hoặc ảnh hợp lệ." };
  }

  if (file.size <= 0 || file.size > MAX_DELIVERY_FILE_BYTES) {
    return {
      ok: false,
      error:
        "Tệp vượt quá 4MB. Để tiết kiệm dung lượng Supabase Free, vui lòng tải lên Google Drive / Mega và dán link vào ô Link tệp.",
    };
  }

  const ext = getFileExtension(file.name);
  if (BLOCKED_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: "Định dạng tệp này bị chặn vì lý do bảo mật.",
    };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const detectedImage = detectTicketImageMagic(bytes);
  let assetKind: "image" | "file";
  let contentType: string;
  let finalExt: string;

  if (detectedImage) {
    assetKind = "image";
    contentType = detectedImage.mime;
    finalExt = detectedImage.ext;
  } else {
    const safeMime = SAFE_FILE_EXT_TO_MIME[ext];
    if (!safeMime) {
      return {
        ok: false,
        error:
          "Chỉ hỗ trợ ảnh (PNG/JPG/WEBP/GIF) hoặc tệp (.zip, .rar, .7z, .pdf, .txt, .json, .cfg, .lua, .apk, .ipa, .exe, .dll).",
      };
    }
    if (looksLikeActiveMarkup(bytes)) {
      return {
        ok: false,
        error: "Nội dung tệp không hợp lệ.",
      };
    }
    assetKind = "file";
    contentType = safeMime;
    finalExt = ext;
  }

  const admin = tryCreateAdminClient();
  if (!admin) {
    return {
      ok: false,
      error: "Hệ thống lưu trữ chưa cấu hình quyền service_role.",
    };
  }

  const safeDisplayName = sanitizeFileName(file.name);
  const storagePath = `deliveries/${Date.now()}-${randomUUID().slice(0, 8)}.${finalExt}`;

  const tryUpload = () =>
    admin.storage.from("public-media").upload(storagePath, Buffer.from(bytes), {
      contentType,
      cacheControl: "31536000",
      upsert: false,
    });

  let { error: uploadError } = await tryUpload();

  if (uploadError && /mime|not allowed|format/i.test(uploadError.message ?? "")) {
    await admin.storage.updateBucket("public-media", {
      public: true,
      fileSizeLimit: 15_728_640,
      allowedMimeTypes: DELIVERY_BUCKET_ALLOWED_MIMES,
    });
    const retry = await tryUpload();
    uploadError = retry.error;
  }

  if (uploadError) {
    return {
      ok: false,
      error: "Không thể tải tệp lên kho lưu trữ. Hãy kiểm tra lại kích thước hoặc dùng link Drive.",
    };
  }

  const {
    data: { publicUrl },
  } = admin.storage.from("public-media").getPublicUrl(storagePath);

  if (!publicUrl || !publicUrl.startsWith("https://")) {
    return {
      ok: false,
      error: "Không lấy được đường dẫn tệp công khai hợp lệ.",
    };
  }

  return {
    ok: true,
    url: publicUrl,
    kind: assetKind,
    name: safeDisplayName,
  };
}

"use server";

import { randomUUID } from "node:crypto";
import {
  buildCanonicalPrivateVaultUrl,
  extractPrivateVaultObjectPath,
} from "@/lib/admin/private-vault";
import {
  AuthorizationError,
  evaluateStaffAccess,
  requireUser,
} from "@/lib/auth/guards";
import { isSellerProfile } from "@/lib/auth/roles";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import { detectTicketImageMagic } from "@/lib/utils/ticket-image";

const MAX_DELIVERY_FILE_BYTES = 4 * 1024 * 1024; // 4 MB cap for Supabase Free storage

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

const SELLER_BLOCKED_BINARY_EXTENSIONS = new Set([
  "exe",
  "dll",
  "apk",
  "ipa",
  "bin",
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
  | {
      ok: true;
      url: string;
      previewUrl: string;
      kind: "image" | "file";
      name: string;
    }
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

function skipLeadingBomAndAsciiWhitespace(bytes: Uint8Array): number {
  let offset = 0;
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf
  ) {
    offset = 3;
  }
  while (offset < bytes.length) {
    const b = bytes[offset];
    if (b === 0x09 || b === 0x0a || b === 0x0d || b === 0x20 || b === 0x00) {
      offset += 1;
    } else {
      break;
    }
  }
  return offset;
}

function looksLikeActiveMarkup(bytes: Uint8Array): boolean {
  const start = skipLeadingBomAndAsciiWhitespace(bytes);
  if (start >= bytes.length) return false;
  const head = Buffer.from(bytes.subarray(start, Math.min(bytes.length, start + 256)))
    .toString("utf8")
    .trimStart()
    .toLowerCase();
  return (
    head.startsWith("<!doctype") ||
    head.startsWith("<html") ||
    head.startsWith("<svg") ||
    head.startsWith("<script") ||
    head.startsWith("<?xml") ||
    head.startsWith("<iframe") ||
    head.startsWith("<object") ||
    head.startsWith("<embed") ||
    head.startsWith("<body")
  );
}

function hasValidPdfMagic(bytes: Uint8Array): boolean {
  const start = skipLeadingBomAndAsciiWhitespace(bytes);
  if (start + 5 > bytes.length) return false;
  return (
    bytes[start] === 0x25 && // %
    bytes[start + 1] === 0x50 && // P
    bytes[start + 2] === 0x44 && // D
    bytes[start + 3] === 0x46 && // F
    bytes[start + 4] === 0x2d // -
  );
}

async function requireDeliveryUploadStaff(): Promise<
  | { ok: true; userId: string; isSeller: boolean; isOwnerAdmin: boolean }
  | { ok: false; error: string }
> {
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
    return {
      ok: true,
      userId: ctx.userId,
      isSeller: isSellerProfile(ctx.profile),
      isOwnerAdmin: ctx.profile.role === "admin",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, error: err.message };
    }
    return { ok: false, error: "Vui lòng đăng nhập bằng tài khoản quản trị." };
  }
}

/**
 * Staff upload helper for private delivery images and compact files (<= 4 MB) into `private-vault`.
 */
export async function uploadAdminDeliveryAssetAction(
  formData: FormData
): Promise<UploadDeliveryAssetResult> {
  const auth = await requireDeliveryUploadStaff();
  if (!auth.ok) {
    return auth;
  }

  const rl = await checkRateLimit(
    "purchase",
    `admin-delivery-upload:${auth.userId}`
  );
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
  if (
    BLOCKED_EXTENSIONS.has(ext) ||
    (auth.isSeller && SELLER_BLOCKED_BINARY_EXTENSIONS.has(ext))
  ) {
    return {
      ok: false,
      error: auth.isSeller && SELLER_BLOCKED_BINARY_EXTENSIONS.has(ext)
        ? "Đối tác (Seller) không được phép tải tệp thực thi (.exe, .dll, .apk, .ipa, .bin). Vui lòng dùng ảnh minh họa, file văn bản hoặc nén lưu trữ hợp lệ."
        : "Định dạng tệp này bị chặn vì lý do bảo mật.",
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
        error: "Nội dung tệp chứa mã kịch bản/markup không hợp lệ.",
      };
    }
    if (ext === "pdf" && !hasValidPdfMagic(bytes)) {
      return {
        ok: false,
        error: "Tệp .pdf không đúng cấu trúc định dạng PDF hợp lệ (%PDF-).",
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
  const storagePath = auth.isSeller
    ? `deliveries/seller-${auth.userId}/${Date.now()}-${randomUUID()}.${finalExt}`
    : `deliveries/${Date.now()}-${randomUUID()}.${finalExt}`;
  const canonicalUrl = buildCanonicalPrivateVaultUrl(storagePath);

  if (!canonicalUrl) {
    return {
      ok: false,
      error: "Chưa cấu hình địa chỉ máy chủ lưu trữ hợp lệ.",
    };
  }

  const { error: uploadError } = await admin.storage
    .from("private-vault")
    .upload(storagePath, Buffer.from(bytes), {
      contentType,
      cacheControl: "3600",
      upsert: false,
    });

  if (uploadError) {
    return {
      ok: false,
      error:
        "Không thể tải tệp lên kho lưu trữ bảo mật (private-vault). Hãy kiểm tra lại kích thước hoặc dùng link Drive.",
    };
  }

  const { data: signedData } = await admin.storage
    .from("private-vault")
    .createSignedUrl(
      storagePath,
      3600,
      assetKind === "file" ? { download: safeDisplayName } : undefined
    );

  return {
    ok: true,
    url: canonicalUrl,
    previewUrl: signedData?.signedUrl ?? canonicalUrl,
    kind: assetKind,
    name: safeDisplayName,
  };
}

/**
 * Deletes unreferenced draft uploads in `private-vault/deliveries/*` when Staff removes an
 * attachment or cancels a delivery modal before submitting.
 */
export async function deleteAdminDraftDeliveryAssetsAction(
  rawUrls: string[]
): Promise<{ ok: boolean }> {
  const auth = await requireDeliveryUploadStaff();
  if (!auth.ok) return { ok: false };

  const rl = await checkRateLimit(
    "status",
    `admin-delivery-draft-del:${auth.userId}`
  );
  if (!rl.allowed) return { ok: false };

  const admin = tryCreateAdminClient();
  if (!admin) return { ok: false };

  const requiredPrefix = auth.isSeller
    ? `deliveries/seller-${auth.userId}/`
    : "deliveries/";
  const candidatePaths = Array.from(
    new Set(
      rawUrls
        .slice(0, 12)
        .map((u) => extractPrivateVaultObjectPath(u))
        .filter((p): p is string => Boolean(p && p.startsWith(requiredPrefix)))
    )
  );

  if (candidatePaths.length === 0) {
    return { ok: true };
  }

  const checkResults = await Promise.all(
    candidatePaths.map(async (objectPath) => {
      const escapedPath = objectPath.replace(/[%_\\]/g, "\\$&");
      const [orderRef, prodFreeRef, prodDownloadRef, keyRef] =
        await Promise.all([
          admin
            .from("orders")
            .select("id")
            .ilike("admin_delivery_note", `%${escapedPath}%`)
            .limit(1),
          admin
            .from("products")
            .select("id")
            .ilike("free_public_code", `%${escapedPath}%`)
            .limit(1),
          admin
            .from("products")
            .select("id")
            .ilike("download_url", `%${escapedPath}%`)
            .limit(1),
          admin
            .from("product_keys")
            .select("id")
            .ilike("key_value", `%${escapedPath}%`)
            .limit(1),
        ]);

      // Fail-closed: never delete an asset if any reference query failed
      if (
        orderRef.error ||
        prodFreeRef.error ||
        prodDownloadRef.error ||
        keyRef.error
      ) {
        return null;
      }

      if (
        (orderRef.data?.length ?? 0) === 0 &&
        (prodFreeRef.data?.length ?? 0) === 0 &&
        (prodDownloadRef.data?.length ?? 0) === 0 &&
        (keyRef.data?.length ?? 0) === 0
      ) {
        return objectPath;
      }

      return null;
    })
  );

  const safeToRemove = checkResults.filter((p): p is string => p !== null);

  if (safeToRemove.length > 0) {
    const { error: removeErr } = await admin.storage
      .from("private-vault")
      .remove(safeToRemove);
    if (removeErr) {
      return { ok: false };
    }
  }

  return { ok: true };
}

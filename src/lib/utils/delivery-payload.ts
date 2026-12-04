export interface DeliveredFileItem {
  url: string;
  name: string;
}

export interface StructuredDeliveryPayload {
  text: string;
  images: string[];
  files: DeliveredFileItem[];
}

export type SingleDeliveredItem =
  | { kind: "image"; value: string }
  | { kind: "file"; value: string; fileName: string }
  | { kind: "text"; value: string };

export const MAX_DELIVERY_IMAGES = 8;
export const MAX_DELIVERY_FILES = 4;
export const MAX_DELIVERY_STORAGE_CHARS = 4000;
export const MAX_DELIVERY_TEXT_CHARS = 3000;

const MARKER_PREFIX = "[[HLOI_ATTACHMENTS_V1:";
const MARKER_SUFFIX = "]]";
const MARKER_REGEX = /\n?\[\[HLOI_ATTACHMENTS_V1:(\{[\s\S]*?\})\]\]\s*$/;
const FILE_LINE_REGEX = /^\[FILE:([^\]]+)\]\((https:\/\/[^\s)]+|http:\/\/(?:127\.0\.0\.1|localhost):54321\/[^\s)]+|\/[^\s)]+)\)$/i;
const IMAGE_URL_EXT_REGEX = /\.(png|jpe?g|webp|gif)(?:[?#].*)?$/i;
const FILE_URL_EXT_REGEX = /\.(zip|rar|7z|pdf|txt|csv|json|cfg|ini|lua|apk|ipa|exe|dll|bin)(?:[?#].*)?$/i;

/**
 * Validates that a delivery asset URL uses HTTPS or a safe root-relative path
 * (blocks external `http://` Mixed Content; allows local Supabase `:54321` only in non-production).
 */
export function isSafeDeliveryAssetUrl(
  raw: string | null | undefined
): raw is string {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001F\u007F\\]/.test(trimmed)) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return false;
    if (parsed.protocol === "https:") return true;
    if (
      process.env.NODE_ENV !== "production" &&
      parsed.protocol === "http:" &&
      (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") &&
      parsed.port === "54321"
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function extractFileNameFromUrl(url: string): string {
  try {
    const clean = url.startsWith("/")
      ? new URL(url, "https://local.invalid")
      : new URL(url);
    const downloadParam = clean.searchParams.get("download")?.trim();
    if (downloadParam) {
      return downloadParam.slice(0, 80) || "tep-dinh-kem";
    }
    const segment = clean.pathname.split("/").filter(Boolean).pop() ?? "tep-dinh-kem";
    const decoded = decodeURIComponent(segment).trim();
    return decoded.slice(0, 80) || "tep-dinh-kem";
  } catch {
    return "tep-dinh-kem";
  }
}

export function formatFileLineToken(url: string, name?: string): string {
  const safeName = (name?.trim() || extractFileNameFromUrl(url))
    .replace(/[\[\]()\r\n]/g, "")
    .slice(0, 80) || "tep-dinh-kem";
  return `[FILE:${safeName}](${url.trim()})`;
}

function sanitizeImagesAndFiles(input: {
  images?: string[];
  files?: Array<{ url: string; name?: string }>;
}): { cleanImages: string[]; cleanFiles: DeliveredFileItem[] } {
  const cleanImages = Array.from(
    new Set((input.images ?? []).map((u) => u.trim()).filter(isSafeDeliveryAssetUrl))
  ).slice(0, MAX_DELIVERY_IMAGES);

  const cleanFiles: DeliveredFileItem[] = [];
  const seenFileUrls = new Set<string>();
  for (const item of input.files ?? []) {
    const url = (item?.url ?? "").trim();
    if (!isSafeDeliveryAssetUrl(url) || seenFileUrls.has(url)) continue;
    seenFileUrls.add(url);
    const name = (item.name?.trim() || extractFileNameFromUrl(url)).slice(0, 80);
    cleanFiles.push({ url, name });
    if (cleanFiles.length >= MAX_DELIVERY_FILES) break;
  }

  return { cleanImages, cleanFiles };
}

export function validateStructuredDeliveryPayload(input: {
  text?: string | null;
  images?: string[];
  files?: Array<{ url: string; name?: string }>;
}): { ok: true; maxTextBudget: number } | { ok: false; error: string; maxTextBudget: number } {
  const rawText = (input.text ?? "").trim();
  const { cleanImages, cleanFiles } = sanitizeImagesAndFiles(input);

  if (cleanImages.length === 0 && cleanFiles.length === 0) {
    if (rawText.length > MAX_DELIVERY_TEXT_CHARS) {
      return {
        ok: false,
        maxTextBudget: MAX_DELIVERY_TEXT_CHARS,
        error: `Nội dung chữ bàn giao tối đa ${MAX_DELIVERY_TEXT_CHARS.toLocaleString("vi-VN")} ký tự (hiện tại ${rawText.length.toLocaleString("vi-VN")}). Vui lòng rút gọn hoặc đính kèm tệp .TXT.`,
      };
    }
    return { ok: true, maxTextBudget: MAX_DELIVERY_TEXT_CHARS };
  }

  const metaJson = JSON.stringify({
    images: cleanImages,
    files: cleanFiles,
  });
  const marker = `${MARKER_PREFIX}${metaJson}${MARKER_SUFFIX}`;
  const maxTextBudget = Math.min(
    MAX_DELIVERY_TEXT_CHARS,
    Math.max(0, MAX_DELIVERY_STORAGE_CHARS - marker.length - 1)
  );

  if (rawText.length > maxTextBudget) {
    return {
      ok: false,
      maxTextBudget,
      error: `Nội dung chữ bàn giao vượt hạn mức lưu trữ khi đính kèm ${cleanImages.length} ảnh / ${cleanFiles.length} tệp (${rawText.length}/${maxTextBudget} ký tự). Vui lòng rút gọn hoặc tải lên thành tệp .TXT.`,
    };
  }

  return { ok: true, maxTextBudget };
}

/**
 * Serialize plain text + optional images (<= 8) / files (<= 4) into storage text
 * compatible with `orders.admin_delivery_note` and `products.free_public_code`.
 * Throws a clear Vietnamese Error instead of silently truncating delivered credentials.
 */
export function encodeStructuredDeliveryPayload(input: {
  text?: string | null;
  images?: string[];
  files?: Array<{ url: string; name?: string }>;
  allowSignedUrlOverflow?: boolean;
}): string {
  const rawText = (input.text ?? "").trim();
  const { cleanImages, cleanFiles } = sanitizeImagesAndFiles(input);

  if (cleanImages.length === 0 && cleanFiles.length === 0) {
    if (!input.allowSignedUrlOverflow && rawText.length > MAX_DELIVERY_TEXT_CHARS) {
      throw new Error(
        `Nội dung chữ bàn giao tối đa ${MAX_DELIVERY_TEXT_CHARS.toLocaleString("vi-VN")} ký tự. Vui lòng rút gọn hoặc đính kèm tệp .TXT.`
      );
    }
    return input.allowSignedUrlOverflow
      ? rawText
      : rawText.slice(0, MAX_DELIVERY_TEXT_CHARS);
  }

  const metaJson = JSON.stringify({
    images: cleanImages,
    files: cleanFiles,
  });
  const marker = `${MARKER_PREFIX}${metaJson}${MARKER_SUFFIX}`;

  if (input.allowSignedUrlOverflow) {
    return rawText ? `${rawText}\n${marker}` : marker;
  }

  const maxTextBudget = Math.min(
    MAX_DELIVERY_TEXT_CHARS,
    Math.max(0, MAX_DELIVERY_STORAGE_CHARS - marker.length - 1)
  );
  if (rawText.length > maxTextBudget) {
    throw new Error(
      `Nội dung chữ bàn giao vượt quá giới hạn (${rawText.length}/${maxTextBudget} ký tự khi đính kèm ảnh/tệp). Vui lòng rút gọn hoặc đính kèm thành tệp .TXT.`
    );
  }

  return rawText ? `${rawText}\n${marker}` : marker;
}

/**
 * Strip structural attachment markers to produce clean preview copy for notifications & SMS.
 */
export function summarizeDeliveryNoteForPreview(
  raw: string | null | undefined,
  maxLength = 160
): string {
  const parsed = parseStructuredDeliveryPayload(raw);
  const parts: string[] = [];
  if (parsed.text) parts.push(parsed.text);
  if (parsed.images.length > 0) parts.push(`[${parsed.images.length} ảnh]`);
  if (parsed.files.length > 0) parts.push(`[${parsed.files.length} tệp]`);
  const summary = parts.join(" · ").trim();
  return summary.length > maxLength
    ? `${summary.slice(0, maxLength - 3)}...`
    : summary;
}

/**
 * Parse text + image URLs (up to 8) + file attachments (up to 4) from `admin_delivery_note` / `free_public_code`.
 */
export function parseStructuredDeliveryPayload(
  raw: string | null | undefined
): StructuredDeliveryPayload {
  const value = (raw ?? "").trim();
  if (!value) {
    return { text: "", images: [], files: [] };
  }

  const match = value.match(MARKER_REGEX);
  if (!match) {
    return { text: value, images: [], files: [] };
  }

  const text = value.slice(0, match.index).trim();
  const images: string[] = [];
  const files: DeliveredFileItem[] = [];

  try {
    const parsed = JSON.parse(match[1] ?? "{}") as {
      images?: unknown;
      files?: unknown;
    };
    if (Array.isArray(parsed.images)) {
      for (const img of parsed.images) {
        if (typeof img === "string" && isSafeDeliveryAssetUrl(img) && !images.includes(img.trim())) {
          images.push(img.trim());
        }
        if (images.length >= MAX_DELIVERY_IMAGES) break;
      }
    }
    if (Array.isArray(parsed.files)) {
      for (const f of parsed.files) {
        if (f && typeof f === "object" && !Array.isArray(f)) {
          const obj = f as Record<string, unknown>;
          const url = typeof obj.url === "string" ? obj.url.trim() : "";
          const name = typeof obj.name === "string" ? obj.name.trim() : "";
          if (isSafeDeliveryAssetUrl(url)) {
            files.push({
              url,
              name: (name || extractFileNameFromUrl(url)).slice(0, 80),
            });
          }
        }
        if (files.length >= MAX_DELIVERY_FILES) break;
      }
    }
  } catch {
    return { text: value, images: [], files: [] };
  }

  return { text, images, files };
}

/**
 * Detect whether a single `key_pool` line represents an image URL, a downloadable file token/URL,
 * or regular text/number/credential string.
 */
export function classifySingleDeliveredItem(rawLine: string): SingleDeliveredItem {
  const trimmed = rawLine.trim();
  if (!trimmed) return { kind: "text", value: "" };

  const fileTokenMatch = trimmed.match(FILE_LINE_REGEX);
  if (
    fileTokenMatch &&
    fileTokenMatch[1] &&
    isSafeDeliveryAssetUrl(fileTokenMatch[2])
  ) {
    return {
      kind: "file",
      value: fileTokenMatch[2].trim(),
      fileName: fileTokenMatch[1].trim(),
    };
  }

  if (!/\s/.test(trimmed) && isSafeDeliveryAssetUrl(trimmed)) {
    if (IMAGE_URL_EXT_REGEX.test(trimmed)) {
      return { kind: "image", value: trimmed };
    }
    if (FILE_URL_EXT_REGEX.test(trimmed)) {
      return {
        kind: "file",
        value: trimmed,
        fileName: extractFileNameFromUrl(trimmed),
      };
    }
  }

  return { kind: "text", value: trimmed };
}

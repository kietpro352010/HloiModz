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

const MARKER_PREFIX = "[[HLOI_ATTACHMENTS_V1:";
const MARKER_SUFFIX = "]]";
const MARKER_REGEX = /\n?\[\[HLOI_ATTACHMENTS_V1:(\{[\s\S]*?\})\]\]\s*$/;
const FILE_LINE_REGEX = /^\[FILE:([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)$/i;
const IMAGE_URL_EXT_REGEX = /\.(png|jpe?g|webp|gif)(?:\?.*)?$/i;
const FILE_URL_EXT_REGEX = /\.(zip|rar|7z|pdf|txt|csv|json|cfg|ini|lua|apk|ipa|exe|dll|bin)(?:\?.*)?$/i;

export function isSafeDeliveryAssetUrl(
  raw: string | null | undefined
): raw is string {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001F\u007F\\]/.test(trimmed)) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function extractFileNameFromUrl(url: string): string {
  try {
    const clean = url.startsWith("/")
      ? new URL(url, "https://local.invalid")
      : new URL(url);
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

/**
 * Serialize plain text + optional images/files into <= 4000 char storage text
 * compatible with `orders.admin_delivery_note` and `products.free_public_code`.
 */
export function encodeStructuredDeliveryPayload(input: {
  text?: string | null;
  images?: string[];
  files?: Array<{ url: string; name?: string }>;
}): string {
  const cleanText = (input.text ?? "").trim().slice(0, 3000);
  const cleanImages = Array.from(
    new Set((input.images ?? []).map((u) => u.trim()).filter(isSafeDeliveryAssetUrl))
  ).slice(0, 6);

  const cleanFiles: DeliveredFileItem[] = [];
  const seenFileUrls = new Set<string>();
  for (const item of input.files ?? []) {
    const url = (item?.url ?? "").trim();
    if (!isSafeDeliveryAssetUrl(url) || seenFileUrls.has(url)) continue;
    seenFileUrls.add(url);
    const name = (item.name?.trim() || extractFileNameFromUrl(url)).slice(0, 80);
    cleanFiles.push({ url, name });
    if (cleanFiles.length >= 4) break;
  }

  if (cleanImages.length === 0 && cleanFiles.length === 0) {
    return cleanText;
  }

  const metaJson = JSON.stringify({
    images: cleanImages,
    files: cleanFiles,
  });
  const marker = `${MARKER_PREFIX}${metaJson}${MARKER_SUFFIX}`;
  const maxTextBudget = Math.max(0, 4000 - marker.length - 1);
  const trimmedText = cleanText.slice(0, maxTextBudget);
  return trimmedText ? `${trimmedText}\n${marker}` : marker;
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
 * Parse text + image URLs + file attachments from `admin_delivery_note` / `free_public_code`.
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
        if (images.length >= 6) break;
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
        if (files.length >= 4) break;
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

  if (
    (trimmed.startsWith("https://") || trimmed.startsWith("http://")) &&
    !/\s/.test(trimmed) &&
    isSafeDeliveryAssetUrl(trimmed)
  ) {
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

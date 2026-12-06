import { normalizeSupabaseUrl } from "@/lib/supabase/url";

export const MAX_TICKET_IMAGE_BYTES = 5 * 1024 * 1024;

export interface DetectedImageMagic {
  ext: "png" | "jpg" | "webp" | "gif";
  mime: "image/png" | "image/jpeg" | "image/webp" | "image/gif";
}

const TRUSTED_TICKET_STORAGE_PATH_PREFIXES = [
  "/storage/v1/object/public/public-media/tickets/",
  "/storage/v1/object/sign/private-vault/tickets/",
  "/storage/v1/object/authenticated/private-vault/tickets/",
  "/storage/v1/render/image/public/public-media/tickets/",
  "/storage/v1/render/image/sign/private-vault/tickets/",
] as const;

/**
 * Validate binary magic headers instead of trusting client MIME or filename.
 * Rejects SVG, HTML, executables, and spoofed extensions.
 */
export function detectTicketImageMagic(
  bytes: Uint8Array
): DetectedImageMagic | null {
  if (bytes.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }

  // GIF: GIF87a or GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return { ext: "gif", mime: "image/gif" };
  }

  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: "webp", mime: "image/webp" };
  }

  return null;
}

function hasSafeTicketStoragePath(pathname: string): boolean {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return false;
  }

  if (
    decoded.includes("%") ||
    decoded.includes("//") ||
    decoded.includes("\\") ||
    decoded.includes("..") ||
    /[\u0000-\u001F\u007F]/.test(decoded)
  ) {
    return false;
  }

  return TRUSTED_TICKET_STORAGE_PATH_PREFIXES.some(
    (prefix) =>
      decoded.startsWith(prefix) && decoded.length > prefix.length
  );
}

/**
 * Returns true ONLY when an attachment URL points to THIS shop's configured
 * `NEXT_PUBLIC_SUPABASE_URL` origin under `public-media/tickets/*` (legacy)
 * or `private-vault/tickets/*` (signed URLs), or local dev Supabase `:54321`.
 * Rejects foreign `*.supabase.co` projects (prevents Admin IP/Referer leaks),
 * external cleartext `http://`, and root-relative `/...` paths.
 */
export function isTrustedTicketStorageUrl(
  rawUrl: string | null | undefined,
  configuredSupabaseUrl: string | null | undefined = process.env
    .NEXT_PUBLIC_SUPABASE_URL
): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith("/")) return false;
  if (/[\u0000-\u001F\u007F\\]/.test(trimmed)) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.username || parsed.password) {
    return false;
  }

  const host = parsed.hostname.toLowerCase();
  const isLoopback = host === "127.0.0.1" || host === "localhost";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLoopback)) {
    return false;
  }

  if (!hasSafeTicketStoragePath(parsed.pathname)) {
    return false;
  }

  const normalizedOwnOrigin = normalizeSupabaseUrl(configuredSupabaseUrl);
  if (normalizedOwnOrigin) {
    if (parsed.origin.toLowerCase() === normalizedOwnOrigin.toLowerCase()) {
      return true;
    }
  }

  if (
    process.env.NODE_ENV !== "production" &&
    isLoopback &&
    parsed.port === "54321"
  ) {
    return true;
  }

  return false;
}

import "server-only";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import type { OrderKeyRow } from "@/lib/supabase/types";
import { normalizeSupabaseUrl } from "@/lib/supabase/url";
import {
  classifySingleDeliveredItem,
  encodeStructuredDeliveryPayload,
  formatFileLineToken,
  parseStructuredDeliveryPayload,
} from "@/lib/utils/delivery-payload";

export const PRIVATE_VAULT_BUCKET = "private-vault";
export const PUBLIC_MEDIA_BUCKET = "public-media";
export const DEFAULT_SIGNED_URL_TTL_SECONDS = 3600;

const PRIVATE_VAULT_PATH_PREFIXES = [
  "/storage/v1/object/authenticated/private-vault/",
  "/storage/v1/object/sign/private-vault/",
  "/storage/v1/render/image/authenticated/private-vault/",
  "/storage/v1/render/image/sign/private-vault/",
] as const;

const PUBLIC_MEDIA_PATH_PREFIX = "/storage/v1/object/public/public-media/";

function sanitizeVaultObjectPath(rawPath: string): string | null {
  const trimmed = rawPath.trim().replace(/^\/+/, "");
  if (
    !trimmed ||
    trimmed.includes("\\") ||
    trimmed.includes("..") ||
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

export function buildPrivateVaultReferenceUrl(
  objectPath: string,
  configuredSupabaseUrl: string | null | undefined = process.env
    .NEXT_PUBLIC_SUPABASE_URL
): string | null {
  const safePath = sanitizeVaultObjectPath(objectPath);
  const origin = normalizeSupabaseUrl(configuredSupabaseUrl);
  if (!safePath || !origin) return null;
  const encodedSegments = safePath
    .split("/")
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  return `${origin}/storage/v1/object/authenticated/${PRIVATE_VAULT_BUCKET}/${encodedSegments}`;
}

export function extractPrivateVaultObjectPath(
  rawUrl: string | null | undefined,
  configuredSupabaseUrl: string | null | undefined = process.env
    .NEXT_PUBLIC_SUPABASE_URL
): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith("/")) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const normalizedOwnOrigin = normalizeSupabaseUrl(configuredSupabaseUrl);
  const isLocalDev =
    process.env.NODE_ENV !== "production" &&
    (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") &&
    parsed.port === "54321";

  if (
    normalizedOwnOrigin &&
    parsed.origin.toLowerCase() !== normalizedOwnOrigin.toLowerCase() &&
    !isLocalDev
  ) {
    return null;
  }

  let decodedPath = parsed.pathname;
  try {
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }

  for (const prefix of PRIVATE_VAULT_PATH_PREFIXES) {
    if (decodedPath.startsWith(prefix) && decodedPath.length > prefix.length) {
      return sanitizeVaultObjectPath(decodedPath.slice(prefix.length));
    }
  }

  return null;
}

export function extractOwnedTicketVaultPath(
  rawUrl: string | null | undefined,
  userId: string,
  configuredSupabaseUrl: string | null | undefined = process.env
    .NEXT_PUBLIC_SUPABASE_URL
): string | null {
  const cleanUserId = userId.trim();
  if (!/^[0-9a-f-]{36}$/i.test(cleanUserId)) return null;
  const objectPath = extractPrivateVaultObjectPath(
    rawUrl,
    configuredSupabaseUrl
  );
  if (!objectPath) return null;
  const expectedPrefix = `tickets/${cleanUserId}/`;
  if (
    !objectPath.startsWith(expectedPrefix) ||
    objectPath.length <= expectedPrefix.length
  ) {
    return null;
  }
  return objectPath;
}

function appendPublicMediaDownloadQuery(
  rawUrl: string,
  downloadFileName?: string,
  configuredSupabaseUrl: string | null | undefined = process.env
    .NEXT_PUBLIC_SUPABASE_URL
): string {
  if (!downloadFileName) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    const normalizedOwnOrigin = normalizeSupabaseUrl(configuredSupabaseUrl);
    const isOwnOrigin =
      Boolean(normalizedOwnOrigin) &&
      parsed.origin.toLowerCase() === normalizedOwnOrigin!.toLowerCase();
    const isLocalDev =
      process.env.NODE_ENV !== "production" &&
      (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") &&
      parsed.port === "54321";

    if (
      (isOwnOrigin || isLocalDev) &&
      parsed.pathname.startsWith(PUBLIC_MEDIA_PATH_PREFIX) &&
      !parsed.searchParams.has("download")
    ) {
      parsed.searchParams.set("download", downloadFileName);
      return parsed.toString();
    }
  } catch {
    // Keep original URL on parse failure
  }
  return rawUrl;
}

export async function signPrivateVaultAssetUrl(
  rawUrl: string,
  options?: {
    downloadFileName?: string;
    expiresInSec?: number;
  }
): Promise<string> {
  const trimmed = rawUrl.trim();
  if (!trimmed) return trimmed;

  const objectPath = extractPrivateVaultObjectPath(trimmed);
  if (!objectPath) {
    return appendPublicMediaDownloadQuery(trimmed, options?.downloadFileName);
  }

  const admin = tryCreateAdminClient();
  if (!admin) return trimmed;

  const expiresIn = options?.expiresInSec ?? DEFAULT_SIGNED_URL_TTL_SECONDS;
  const signOpts = options?.downloadFileName
    ? { download: options.downloadFileName }
    : undefined;

  try {
    const { data, error } = await admin.storage
      .from(PRIVATE_VAULT_BUCKET)
      .createSignedUrl(objectPath, expiresIn, signOpts);
    if (!error && data?.signedUrl) {
      return data.signedUrl;
    }
  } catch {
    // Fall back safely if storage service is unreachable in unit tests
  }
  return trimmed;
}

export async function signStructuredDeliveryNoteAssets(
  rawNote: string | null | undefined
): Promise<string | null> {
  if (!rawNote || !rawNote.trim()) return null;
  const parsed = parseStructuredDeliveryPayload(rawNote);
  if (parsed.images.length === 0 && parsed.files.length === 0) {
    return rawNote;
  }

  const [signedImages, signedFiles] = await Promise.all([
    Promise.all(parsed.images.map((imgUrl) => signPrivateVaultAssetUrl(imgUrl))),
    Promise.all(
      parsed.files.map(async (f) => ({
        name: f.name,
        url: await signPrivateVaultAssetUrl(f.url, {
          downloadFileName: f.name,
        }),
      }))
    ),
  ]);

  try {
    return encodeStructuredDeliveryPayload({
      text: parsed.text,
      images: signedImages,
      files: signedFiles,
      allowSignedUrlOverflow: true,
    });
  } catch {
    return rawNote;
  }
}

export async function signOrderKeysAssets(
  keys: OrderKeyRow[]
): Promise<OrderKeyRow[]> {
  if (keys.length === 0) return keys;
  const needsSigning = keys.some((k) => {
    const item = classifySingleDeliveredItem(k.key_value);
    return item.kind === "image" || item.kind === "file";
  });
  if (!needsSigning) return keys;

  return Promise.all(
    keys.map(async (k) => {
      const single = classifySingleDeliveredItem(k.key_value);
      if (single.kind === "image") {
        const signed = await signPrivateVaultAssetUrl(single.value);
        return signed === single.value ? k : { ...k, key_value: signed };
      }
      if (single.kind === "file") {
        const signed = await signPrivateVaultAssetUrl(single.value, {
          downloadFileName: single.fileName,
        });
        return signed === single.value
          ? k
          : { ...k, key_value: formatFileLineToken(signed, single.fileName) };
      }
      return k;
    })
  );
}

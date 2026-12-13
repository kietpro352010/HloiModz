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
    trimmed.endsWith("/") ||
    trimmed.includes("%") ||
    trimmed.includes("\\") ||
    trimmed.includes("..") ||
    trimmed.includes("//") ||
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return null;
  }

  const segments = trimmed.split("/");
  if (segments.some((seg) => !seg || seg === "." || seg === "..")) {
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
  if (/[\u0000-\u001F\u007F\\]/.test(rawUrl)) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith("/")) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.username || parsed.password) {
    return null;
  }

  const normalizedOwnOrigin = normalizeSupabaseUrl(configuredSupabaseUrl);
  const hostLower = parsed.hostname.toLowerCase();
  const isLoopback = hostLower === "127.0.0.1" || hostLower === "localhost";
  const isLocalDev =
    process.env.NODE_ENV !== "production" &&
    isLoopback &&
    parsed.port === "54321";

  if (parsed.protocol === "http:" && !isLoopback) {
    return null;
  }

  if (normalizedOwnOrigin) {
    if (
      parsed.origin.toLowerCase() !== normalizedOwnOrigin.toLowerCase() &&
      !isLocalDev
    ) {
      return null;
    }
  } else if (parsed.protocol !== "https:" && !isLocalDev) {
    return null;
  }

  let decodedPath = parsed.pathname;
  try {
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }

  // Block double-URL-encoding (`%252e%252e%252f` -> `%2e%2e%2f`) immediately after single decode
  if (decodedPath.includes("%")) {
    return null;
  }

  const lowerDecodedPath = decodedPath.toLowerCase();
  for (const prefix of PRIVATE_VAULT_PATH_PREFIXES) {
    if (
      lowerDecodedPath.startsWith(prefix) &&
      decodedPath.length > prefix.length
    ) {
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
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      cleanUserId
    )
  ) {
    return null;
  }

  const objectPath = extractPrivateVaultObjectPath(
    rawUrl,
    configuredSupabaseUrl
  );
  if (!objectPath) return null;

  if (
    !/^tickets\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9._-]+$/i.test(
      objectPath
    )
  ) {
    return null;
  }

  const ownerUuid = objectPath.slice(
    "tickets/".length,
    "tickets/".length + 36
  );
  if (ownerUuid.toLowerCase() !== cleanUserId.toLowerCase()) {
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
    const hostLower = parsed.hostname.toLowerCase();
    const isLoopback = hostLower === "127.0.0.1" || hostLower === "localhost";
    const isOwnOrigin =
      Boolean(normalizedOwnOrigin) &&
      parsed.origin.toLowerCase() === normalizedOwnOrigin!.toLowerCase() &&
      (parsed.protocol === "https:" || isLoopback);
    const isLocalDev =
      process.env.NODE_ENV !== "production" &&
      isLoopback &&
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

export async function signPrivateVaultBatchUrls(
  rawUrls: readonly (string | null | undefined)[],
  expiresInSeconds = DEFAULT_SIGNED_URL_TTL_SECONDS
): Promise<Map<string, string>> {
  const signedMap = new Map<string, string>();
  if (!rawUrls || rawUrls.length === 0) {
    return signedMap;
  }

  const urlToPath = new Map<string, string>();
  const uniquePaths: string[] = [];
  const seenPaths = new Set<string>();

  for (const raw of rawUrls) {
    if (!raw) continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const objectPath = extractPrivateVaultObjectPath(trimmed);
    if (!objectPath) continue;
    urlToPath.set(trimmed, objectPath);
    if (!seenPaths.has(objectPath)) {
      seenPaths.add(objectPath);
      uniquePaths.push(objectPath);
    }
  }

  if (uniquePaths.length === 0) {
    return signedMap;
  }

  const admin = tryCreateAdminClient();
  if (!admin) {
    return signedMap;
  }

  const pathToSignedUrl = new Map<string, string>();
  try {
    const bucket = admin.storage.from(PRIVATE_VAULT_BUCKET) as {
      createSignedUrls?: (
        paths: string[],
        expiresIn: number
      ) => Promise<{
        data: Array<{
          error?: string | null;
          path?: string | null;
          signedUrl?: string | null;
        }> | null;
        error: unknown;
      }>;
      createSignedUrl?: (
        path: string,
        expiresIn: number
      ) => Promise<{
        data: { signedUrl?: string | null } | null;
        error: unknown;
      }>;
    };

    if (typeof bucket.createSignedUrls === "function") {
      const { data, error } = await bucket.createSignedUrls(
        uniquePaths,
        expiresInSeconds
      );
      if (!error && Array.isArray(data)) {
        data.forEach((entry, idx) => {
          const signed =
            typeof entry?.signedUrl === "string" && entry.signedUrl.trim()
              ? entry.signedUrl
              : null;
          const resolvedPath =
            (typeof entry?.path === "string" && entry.path) ||
            uniquePaths[idx] ||
            null;
          if (!entry?.error && signed && resolvedPath) {
            pathToSignedUrl.set(resolvedPath, signed);
          }
        });
      }
    } else if (typeof bucket.createSignedUrl === "function") {
      await Promise.all(
        uniquePaths.map(async (objectPath) => {
          const { data, error } = await bucket.createSignedUrl!(
            objectPath,
            expiresInSeconds
          );
          if (!error && data?.signedUrl) {
            pathToSignedUrl.set(objectPath, data.signedUrl);
          }
        })
      );
    }
  } catch {
    // Fall back safely when storage service is unreachable in unit tests
  }

  for (const [objectPath, signedUrl] of pathToSignedUrl.entries()) {
    signedMap.set(objectPath, signedUrl);
  }
  for (const [trimmedUrl, objectPath] of urlToPath.entries()) {
    const signedUrl = pathToSignedUrl.get(objectPath);
    if (signedUrl) {
      signedMap.set(trimmedUrl, signedUrl);
    }
  }

  return signedMap;
}

export async function signStructuredDeliveryNoteAssets(
  rawNote: string | null | undefined
): Promise<string | null> {
  if (!rawNote || !rawNote.trim()) return null;
  const parsed = parseStructuredDeliveryPayload(rawNote);
  if (parsed.images.length === 0 && parsed.files.length === 0) {
    return rawNote;
  }

  const [batchImageMap, signedFiles] = await Promise.all([
    parsed.images.length > 0
      ? signPrivateVaultBatchUrls(parsed.images)
      : Promise.resolve(new Map<string, string>()),
    Promise.all(
      parsed.files.map(async (f) => ({
        name: f.name,
        url: await signPrivateVaultAssetUrl(f.url, {
          downloadFileName: f.name,
        }),
      }))
    ),
  ]);

  const signedImages = await Promise.all(
    parsed.images.map(async (imgUrl) => {
      const fromBatch = batchImageMap.get(imgUrl.trim());
      if (fromBatch) return fromBatch;
      return signPrivateVaultAssetUrl(imgUrl);
    })
  );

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
  const classified = keys.map((k) => ({
    key: k,
    single: classifySingleDeliveredItem(k.key_value),
  }));
  const needsSigning = classified.some(
    ({ single }) => single.kind === "image" || single.kind === "file"
  );
  if (!needsSigning) return keys;

  const imageCandidates = classified
    .filter(({ single }) => single.kind === "image")
    .map(({ single }) => single.value);
  const batchImageMap =
    imageCandidates.length > 0
      ? await signPrivateVaultBatchUrls(imageCandidates)
      : new Map<string, string>();

  const SIGN_CONCURRENCY_CHUNK = 10;
  const results: OrderKeyRow[] = new Array(classified.length);
  for (let i = 0; i < classified.length; i += SIGN_CONCURRENCY_CHUNK) {
    const chunk = classified.slice(i, i + SIGN_CONCURRENCY_CHUNK);
    const chunkSigned = await Promise.all(
      chunk.map(async ({ key: k, single }) => {
        if (single.kind === "image") {
          const signed =
            batchImageMap.get(single.value.trim()) ??
            (await signPrivateVaultAssetUrl(single.value));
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
    for (let j = 0; j < chunkSigned.length; j += 1) {
      results[i + j] = chunkSigned[j]!;
    }
  }
  return results;
}

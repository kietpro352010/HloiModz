import "server-only";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { getPublicSupabaseEnv, normalizeSupabaseUrl } from "@/lib/supabase/url";
import {
  classifySingleDeliveredItem,
  encodeStructuredDeliveryPayload,
  formatFileLineToken,
  parseStructuredDeliveryPayload,
} from "@/lib/utils/delivery-payload";

const PRIVATE_VAULT_MARKER = "/private-vault/";
const PUBLIC_MEDIA_MARKER = "/storage/v1/object/public/public-media/";
const MUSIC_BUCKET_MARKER = "/storage/v1/object/public/music/";

export function buildCanonicalPrivateVaultUrl(objectPath: string): string | null {
  const cleanPath = objectPath.replace(/^\/+/, "").trim();
  if (!cleanPath || cleanPath.includes("..")) return null;
  const env = getPublicSupabaseEnv();
  if (!env) return null;
  try {
    const origin = new URL(env.url).origin;
    return `${origin}/storage/v1/object/authenticated/private-vault/${cleanPath}`;
  } catch {
    return null;
  }
}

export function extractPrivateVaultObjectPath(
  rawUrl: string | null | undefined
): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let pathname = trimmed;
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const parsed = new URL(trimmed);
      const normalizedOwnOrigin = normalizeSupabaseUrl(
        process.env.NEXT_PUBLIC_SUPABASE_URL
      );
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
      pathname = parsed.pathname;
    } catch {
      return null;
    }
  } else {
    pathname = trimmed.split("?")[0]?.split("#")[0] ?? "";
  }

  let rawSegment = "";
  const idx = pathname.indexOf(PRIVATE_VAULT_MARKER);
  if (idx >= 0) {
    rawSegment = pathname.slice(idx + PRIVATE_VAULT_MARKER.length);
  } else if (pathname.startsWith("private-vault/")) {
    rawSegment = pathname.slice("private-vault/".length);
  } else {
    return null;
  }

  try {
    const decoded = decodeURIComponent(rawSegment).replace(/^\/+/, "").trim();
    if (!decoded || decoded.includes("..") || decoded.includes("\\")) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export async function signPrivateVaultUrl(
  rawUrl: string | null | undefined,
  options?: { expiresInSeconds?: number; downloadFileName?: string }
): Promise<string | null> {
  if (!rawUrl) return null;
  const objectPath = extractPrivateVaultObjectPath(rawUrl);
  if (!objectPath) {
    return rawUrl;
  }

  const admin = tryCreateAdminClient();
  if (!admin) {
    return rawUrl;
  }

  const expiresIn = options?.expiresInSeconds ?? 3600;
  const { data, error } = await admin.storage
    .from("private-vault")
    .createSignedUrl(
      objectPath,
      expiresIn,
      options?.downloadFileName
        ? { download: options.downloadFileName }
        : undefined
    );

  if (error || !data?.signedUrl) {
    return rawUrl;
  }
  return data.signedUrl;
}

export async function signAdminDeliveryNoteForView(
  rawNote: string | null | undefined
): Promise<string | null> {
  if (!rawNote) return null;
  const parsed = parseStructuredDeliveryPayload(rawNote);
  if (parsed.images.length === 0 && parsed.files.length === 0) {
    return rawNote;
  }

  const [signedImages, signedFiles] = await Promise.all([
    Promise.all(
      parsed.images.map(async (img) => (await signPrivateVaultUrl(img)) ?? img)
    ),
    Promise.all(
      parsed.files.map(async (file) => ({
        name: file.name,
        url:
          (await signPrivateVaultUrl(file.url, {
            downloadFileName: file.name,
          })) ?? file.url,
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

export async function buildSignedPreviewMapForDeliveryNote(
  rawNote: string | null | undefined
): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  if (!rawNote) return map;
  const parsed = parseStructuredDeliveryPayload(rawNote);
  const candidates = [
    ...parsed.images.map((url) => ({ url, downloadFileName: undefined })),
    ...parsed.files.map((f) => ({ url: f.url, downloadFileName: f.name })),
  ];

  await Promise.all(
    candidates.map(async (item) => {
      if (!extractPrivateVaultObjectPath(item.url)) return;
      const signed = await signPrivateVaultUrl(item.url, {
        downloadFileName: item.downloadFileName,
      });
      if (signed && signed !== item.url) {
        map[item.url] = signed;
      }
    })
  );
  return map;
}

export async function signDeliveredKeyLineForView(
  rawKeyLine: string
): Promise<string> {
  const item = classifySingleDeliveredItem(rawKeyLine);
  if (item.kind === "image" && extractPrivateVaultObjectPath(item.value)) {
    return (await signPrivateVaultUrl(item.value)) ?? rawKeyLine;
  }
  if (item.kind === "file" && extractPrivateVaultObjectPath(item.value)) {
    const signed = await signPrivateVaultUrl(item.value, {
      downloadFileName: item.fileName,
    });
    if (signed) {
      return rawKeyLine.startsWith("[FILE:")
        ? formatFileLineToken(signed, item.fileName)
        : signed;
    }
  }
  return rawKeyLine;
}

function extractBucketObjectPath(
  rawUrl: string | null | undefined,
  marker: string
): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = trimmed.startsWith("/")
      ? new URL(trimmed, "https://local.invalid")
      : new URL(trimmed);
    const idx = parsed.pathname.indexOf(marker);
    if (idx < 0) return null;
    const objectPath = decodeURIComponent(
      parsed.pathname.slice(idx + marker.length)
    )
      .replace(/^\/+/, "")
      .trim();
    if (!objectPath || objectPath.includes("..") || objectPath.includes("\\")) {
      return null;
    }
    return objectPath;
  } catch {
    return null;
  }
}

export async function removeReplacedPublicMediaUrls(
  oldUrls: Array<string | null | undefined>,
  newUrls: Array<string | null | undefined>,
  allowedPrefixes: readonly string[]
): Promise<void> {
  try {
    const admin = tryCreateAdminClient();
    if (!admin) return;

    const allowedSet = new Set(allowedPrefixes.map((p) => p.toLowerCase()));
    const nextPaths = new Set(
      newUrls
        .map((u) => extractBucketObjectPath(u, PUBLIC_MEDIA_MARKER))
        .filter((p): p is string => Boolean(p))
    );

    const toDelete = Array.from(
      new Set(
        oldUrls
          .map((u) => extractBucketObjectPath(u, PUBLIC_MEDIA_MARKER))
          .filter((p): p is string => {
            if (!p || nextPaths.has(p)) return false;
            const firstSeg = p.split("/")[0]?.toLowerCase() ?? "";
            return allowedSet.has(firstSeg);
          })
      )
    );

    if (toDelete.length > 0) {
      await admin.storage.from("public-media").remove(toDelete);
    }
  } catch {
    // Non-blocking storage GC so user mutations never fail if storage cleanup encounters an error
  }
}

export async function removeMusicBucketUrls(
  urls: Array<string | null | undefined>
): Promise<void> {
  try {
    const admin = tryCreateAdminClient();
    if (!admin) return;

    const toDelete = Array.from(
      new Set(
        urls
          .map((u) => extractBucketObjectPath(u, MUSIC_BUCKET_MARKER))
          .filter((p): p is string => Boolean(p))
      )
    );

    if (toDelete.length > 0) {
      await admin.storage.from("music").remove(toDelete);
    }
  } catch {
    // Non-blocking storage GC
  }
}

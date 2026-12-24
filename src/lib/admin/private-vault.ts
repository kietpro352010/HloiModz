import "server-only";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { normalizeSupabaseUrl } from "@/lib/supabase/url";
import {
  classifySingleDeliveredItem,
  encodeStructuredDeliveryPayload,
  formatFileLineToken,
  parseStructuredDeliveryPayload,
} from "@/lib/utils/delivery-payload";
import {
  buildPrivateVaultReferenceUrl,
  extractPrivateVaultObjectPath as extractUnifiedPrivateVaultObjectPath,
  signPrivateVaultAssetUrl,
  signPrivateVaultBatchUrls,
} from "@/lib/utils/private-vault";

const PUBLIC_MEDIA_MARKER = "/storage/v1/object/public/public-media/";
const MUSIC_BUCKET_MARKER = "/storage/v1/object/public/music/";

export function buildCanonicalPrivateVaultUrl(
  objectPath: string,
  configuredSupabaseUrl: string | null | undefined = process.env
    .NEXT_PUBLIC_SUPABASE_URL
): string | null {
  return buildPrivateVaultReferenceUrl(objectPath, configuredSupabaseUrl);
}

export function extractPrivateVaultObjectPath(
  rawUrl: string | null | undefined,
  configuredSupabaseUrl: string | null | undefined = process.env
    .NEXT_PUBLIC_SUPABASE_URL
): string | null {
  return extractUnifiedPrivateVaultObjectPath(rawUrl, configuredSupabaseUrl);
}

function mentionsPrivateVaultPath(rawValue: string): boolean {
  if (/private-vault/i.test(rawValue)) return true;
  try {
    return /private-vault/i.test(decodeURIComponent(rawValue));
  } catch {
    return true;
  }
}

/**
 * Enforces cross-tenant `private-vault` isolation on product/order delivery fields:
 * - Blocks ALL `tickets/*` vault paths from being re-signed via product or order delivery flows.
 * - For Sellers (`isSeller = true`), permits ONLY `deliveries/seller-<userId>/*` vault paths.
 */
export function validatePrivateVaultUrlsForActor(
  rawValues: ReadonlyArray<string | null | undefined>,
  actor: { isSeller: boolean; userId: string }
): { ok: true } | { ok: false; error: string } {
  const sellerPrefix = `deliveries/seller-${actor.userId.trim().toLowerCase()}/`;

  for (const raw of rawValues) {
    if (!raw) continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const vaultPath = extractPrivateVaultObjectPath(trimmed);
    const hasVaultMarker = mentionsPrivateVaultPath(trimmed);

    if (!vaultPath && !hasVaultMarker) {
      continue;
    }

    if (!vaultPath) {
      return {
        ok: false,
        error:
          "Đường dẫn tệp két bảo mật (private-vault) không hợp lệ hoặc không thuộc quyền sở hữu của bạn.",
      };
    }

    const lowerPath = vaultPath.toLowerCase();
    if (lowerPath.startsWith("tickets/")) {
      return {
        ok: false,
        error:
          "Không được phép đính kèm tệp từ thư mục hỗ trợ (tickets) vào sản phẩm hoặc bàn giao đơn hàng.",
      };
    }

    if (actor.isSeller && !lowerPath.startsWith(sellerPrefix)) {
      return {
        ok: false,
        error:
          "Đối tác (Seller) chỉ được đính kèm tệp két bảo mật do chính mình tải lên.",
      };
    }
  }

  return { ok: true };
}

export function validateDeliveryNoteVaultOwnership(
  rawNote: string | null | undefined,
  actor: { isSeller: boolean; userId: string }
): { ok: true } | { ok: false; error: string } {
  if (!rawNote || !rawNote.trim()) return { ok: true };
  const parsed = parseStructuredDeliveryPayload(rawNote);
  const candidates: string[] = [
    ...parsed.images,
    ...parsed.files.map((f) => f.url),
  ];
  return validatePrivateVaultUrlsForActor(candidates, actor);
}

export function validateKeyLinesVaultOwnership(
  keyLines: readonly string[],
  actor: { isSeller: boolean; userId: string }
): { ok: true } | { ok: false; error: string } {
  if (!keyLines || keyLines.length === 0) return { ok: true };
  const candidates: string[] = [];
  for (const line of keyLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const classified = classifySingleDeliveredItem(trimmed);
    if (classified.kind === "image" || classified.kind === "file") {
      candidates.push(classified.value);
    } else if (mentionsPrivateVaultPath(trimmed)) {
      candidates.push(trimmed);
    }
  }
  return validatePrivateVaultUrlsForActor(candidates, actor);
}

export async function signPrivateVaultUrl(
  rawUrl: string | null | undefined,
  options?: { expiresInSeconds?: number; downloadFileName?: string }
): Promise<string | null> {
  if (!rawUrl) return null;
  return signPrivateVaultAssetUrl(rawUrl, {
    expiresInSec: options?.expiresInSeconds,
    downloadFileName: options?.downloadFileName,
  });
}

export async function signAdminDeliveryNoteForView(
  rawNote: string | null | undefined
): Promise<string | null> {
  if (!rawNote) return null;
  const parsed = parseStructuredDeliveryPayload(rawNote);
  if (parsed.images.length === 0 && parsed.files.length === 0) {
    return rawNote;
  }

  const [batchImageMap, signedFiles] = await Promise.all([
    parsed.images.length > 0
      ? signPrivateVaultBatchUrls(parsed.images)
      : Promise.resolve(new Map<string, string>()),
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

  const signedImages = await Promise.all(
    parsed.images.map(async (img) => {
      const fromBatch = batchImageMap.get(img.trim());
      if (fromBatch) return fromBatch;
      return (await signPrivateVaultUrl(img)) ?? img;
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

export async function buildSignedPreviewMapForDeliveryNote(
  rawNote: string | null | undefined
): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  if (!rawNote) return map;
  const parsed = parseStructuredDeliveryPayload(rawNote);
  const vaultImages = parsed.images.filter((url) =>
    Boolean(extractPrivateVaultObjectPath(url))
  );

  const [batchImageMap] = await Promise.all([
    vaultImages.length > 0
      ? signPrivateVaultBatchUrls(vaultImages)
      : Promise.resolve(new Map<string, string>()),
    Promise.all(
      parsed.files.map(async (f) => {
        if (!extractPrivateVaultObjectPath(f.url)) return;
        const signed = await signPrivateVaultUrl(f.url, {
          downloadFileName: f.name,
        });
        if (signed && signed !== f.url) {
          map[f.url] = signed;
        }
      })
    ),
  ]);

  for (const imgUrl of vaultImages) {
    const signed = batchImageMap.get(imgUrl.trim());
    if (signed && signed !== imgUrl) {
      map[imgUrl] = signed;
    }
  }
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
    if (!trimmed.startsWith("/")) {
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
    }
    const decodedPathname = decodeURIComponent(parsed.pathname);
    if (decodedPathname.includes("%")) {
      return null;
    }
    const idx = decodedPathname.toLowerCase().indexOf(marker.toLowerCase());
    if (idx < 0) return null;
    const objectPath = decodedPathname
      .slice(idx + marker.length)
      .replace(/^\/+/, "")
      .trim();
    if (
      !objectPath ||
      objectPath.includes("%") ||
      objectPath.includes("..") ||
      objectPath.includes("\\") ||
      objectPath.includes("//") ||
      /[\u0000-\u001F\u007F]/.test(objectPath)
    ) {
      return null;
    }
    return objectPath;
  } catch {
    return null;
  }
}

function matchesAllowedPublicMediaPrefix(
  objectPath: string,
  normalizedPrefixes: readonly string[]
): boolean {
  const lowerPath = objectPath.toLowerCase();
  return normalizedPrefixes.some((prefix) => {
    if (!prefix) return false;
    return lowerPath.startsWith(`${prefix}/`);
  });
}

export async function removeReplacedPublicMediaUrls(
  oldUrls: Array<string | null | undefined>,
  newUrls: Array<string | null | undefined>,
  allowedPrefixes: readonly string[]
): Promise<void> {
  try {
    const admin = tryCreateAdminClient();
    if (!admin) return;

    const normalizedPrefixes = allowedPrefixes
      .map((p) => p.trim().replace(/^\/+|\/+$/g, "").toLowerCase())
      .filter(Boolean);
    if (normalizedPrefixes.length === 0) return;

    const nextPaths = new Set(
      newUrls
        .map((u) => extractBucketObjectPath(u, PUBLIC_MEDIA_MARKER))
        .filter((p): p is string => Boolean(p))
    );

    let toDelete = Array.from(
      new Set(
        oldUrls
          .map((u) => extractBucketObjectPath(u, PUBLIC_MEDIA_MARKER))
          .filter((p): p is string => {
            if (!p || nextPaths.has(p)) return false;
            return matchesAllowedPublicMediaPrefix(p, normalizedPrefixes);
          })
      )
    );

    if (toDelete.length === 0) return;

    // Cross-tenant reference guard: never delete a `products/*` object still referenced by any product
    const hasProductMediaCandidate = toDelete.some((p) =>
      p.toLowerCase().startsWith("products/")
    );
    if (hasProductMediaCandidate && typeof admin.from === "function") {
      const { data: prodMediaRows, error: refErr } = await admin
        .from("products")
        .select("thumbnail_url, gallery_urls");
      if (refErr) {
        // Fail-closed: if we cannot verify product references, skip deletion
        return;
      }
      const referencedPaths = new Set<string>();
      for (const row of prodMediaRows ?? []) {
        const thumbPath = extractBucketObjectPath(
          row.thumbnail_url,
          PUBLIC_MEDIA_MARKER
        );
        if (thumbPath) referencedPaths.add(thumbPath);
        if (Array.isArray(row.gallery_urls)) {
          for (const g of row.gallery_urls) {
            if (typeof g !== "string") continue;
            const gp = extractBucketObjectPath(g, PUBLIC_MEDIA_MARKER);
            if (gp) referencedPaths.add(gp);
          }
        }
      }
      toDelete = toDelete.filter((p) => !referencedPaths.has(p));
    }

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

/**
 * Zero-Zod admin upload & delivery budget helpers safe for Client Components.
 * Keeps Zod (~380 KB raw) completely out of Admin/Seller client bundles.
 */
export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_HERO_MEDIA_BYTES = 15 * 1024 * 1024;
export const MAX_MUSIC_AUDIO_BYTES = 15 * 1024 * 1024;

export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;

export const ALLOWED_HERO_VIDEO_OR_LOTTIE_MIME_TYPES = [
  "video/mp4",
  "video/webm",
  "application/json",
] as const;

export interface UploadValidationFile {
  name: string;
  type: string;
  size: number;
}

export type UploadValidationResult =
  | {
      ok: true;
      contentType: string;
      detectedKind: "image" | "video" | "lottie" | "audio";
    }
  | { ok: false; error: string };

export function validateProductImageFile(
  file: UploadValidationFile
): UploadValidationResult {
  const mime = file.type.trim().toLowerCase();
  if (!(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mime)) {
    return {
      ok: false,
      error: "Chỉ chấp nhận ảnh định dạng JPEG, PNG, WebP hoặc GIF.",
    };
  }
  if (file.size <= 0 || file.size > MAX_PRODUCT_IMAGE_BYTES) {
    return {
      ok: false,
      error: "Dung lượng ảnh sản phẩm tối đa 5 MB.",
    };
  }
  return { ok: true, contentType: mime, detectedKind: "image" };
}

export function measureStructuredDeliveryBudget(input: {
  text?: string | null;
  images?: string[];
  files?: Array<{ url: string; name?: string }>;
}): {
  usedChars: number;
  maxTextChars: number;
  textChars: number;
  overBy: number;
  ok: boolean;
} {
  const cleanText = (input.text ?? "").trim();
  const cleanImages = (input.images ?? [])
    .map((u) => u.trim())
    .filter(Boolean)
    .slice(0, 6);
  const cleanFiles = (input.files ?? [])
    .filter((f) => Boolean(f?.url?.trim()))
    .slice(0, 4)
    .map((f) => ({
      url: f.url.trim(),
      name: (f.name ?? "").trim().slice(0, 80) || "tep-dinh-kem",
    }));

  if (cleanImages.length === 0 && cleanFiles.length === 0) {
    const maxTextChars = 3000;
    const overBy = Math.max(0, cleanText.length - maxTextChars);
    return {
      usedChars: cleanText.length,
      maxTextChars,
      textChars: cleanText.length,
      overBy,
      ok: overBy === 0,
    };
  }

  const marker = `[[HLOI_ATTACHMENTS_V1:${JSON.stringify({
    images: cleanImages,
    files: cleanFiles,
  })}]]`;
  const maxTextChars = Math.min(3000, Math.max(0, 4000 - marker.length - 1));
  const overBy = Math.max(0, cleanText.length - maxTextChars);
  const usedChars =
    cleanText.length > 0 ? cleanText.length + 1 + marker.length : marker.length;

  return {
    usedChars,
    maxTextChars,
    textChars: cleanText.length,
    overBy,
    ok: overBy === 0 && usedChars <= 4000,
  };
}

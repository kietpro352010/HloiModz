import { detectTicketImageMagic } from "@/lib/utils/ticket-image";
import { validateProductImageFile } from "@/lib/validation/admin";

export type ImageUploadPreset = "banner" | "card" | "icon";

const PRESET_CONFIG: Record<
  ImageUploadPreset,
  { maxWidth: number; maxHeight: number; quality: number }
> = {
  banner: { maxWidth: 1280, maxHeight: 800, quality: 0.8 },
  card: { maxWidth: 720, maxHeight: 720, quality: 0.8 },
  icon: { maxWidth: 256, maxHeight: 256, quality: 0.85 },
};

const MIN_BYTES_TO_COMPRESS = 30 * 1024;

function replaceFileExtensionWithWebp(name: string): string {
  const trimmed = name.trim() || "asset";
  const dotIdx = trimmed.lastIndexOf(".");
  const base = dotIdx > 0 ? trimmed.slice(0, dotIdx) : trimmed;
  return `${base}.webp`;
}

/**
 * Validates MIME, file size, and binary magic bytes BEFORE compressing static admin
 * uploads (JPEG/PNG/WebP) to WebP on the client so <=30KB non-image files (SVG/HTML/JSON)
 * can never bypass validation and slip directly into Supabase Storage.
 */
export async function optimizeImageForUpload(
  file: File,
  preset: ImageUploadPreset
): Promise<{ file: File; contentType: string }> {
  const validation = validateProductImageFile(file);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  let verifiedMime = validation.contentType;
  if (typeof file.slice === "function") {
    const headerSlice = file.slice(0, 12);
    if (typeof headerSlice.arrayBuffer === "function") {
      const headerBytes = new Uint8Array(await headerSlice.arrayBuffer());
      const detected = detectTicketImageMagic(headerBytes);
      if (!detected) {
        throw new Error(
          "Nội dung tệp không phải hình ảnh PNG, JPG, WEBP hoặc GIF hợp lệ."
        );
      }
      verifiedMime = detected.mime;
    }
  }

  if (
    verifiedMime === "image/gif" ||
    file.size <= MIN_BYTES_TO_COMPRESS ||
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    typeof createImageBitmap !== "function"
  ) {
    return { file, contentType: verifiedMime };
  }

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const { maxWidth, maxHeight, quality } = PRESET_CONFIG[preset];
    const scale = Math.min(
      1,
      maxWidth / Math.max(1, bitmap.width),
      maxHeight / Math.max(1, bitmap.height)
    );
    const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
    const targetHeight = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { file, contentType: verifiedMime };
    }

    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);

    const webpBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), "image/webp", quality);
    });

    if (!webpBlob || webpBlob.size <= 0 || webpBlob.size >= file.size) {
      return { file, contentType: verifiedMime };
    }

    const optimizedFile = new File(
      [webpBlob],
      replaceFileExtensionWithWebp(file.name),
      { type: "image/webp" }
    );
    return { file: optimizedFile, contentType: "image/webp" };
  } catch {
    throw new Error(
      "Không thể giải mã tệp hình ảnh. Vui lòng chọn ảnh JPEG, PNG hoặc WebP hợp lệ."
    );
  } finally {
    if (bitmap && typeof bitmap.close === "function") {
      bitmap.close();
    }
  }
}

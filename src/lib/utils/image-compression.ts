"use client";

export interface CompressImageOptions {
  maxDimension?: number;
  quality?: number;
  skipBelowBytes?: number;
}

function replaceExtWithWebp(name: string): string {
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  return `${base}.webp`;
}

async function loadImageSource(
  file: File
): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => {
          bitmap.close?.();
        },
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  return await new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("IMAGE_DECODE_FAILED"));
    };
    img.src = objectUrl;
  });
}

/**
 * Resize and convert uploaded raster images to compact WebP in the browser
 * before hitting Supabase Storage, saving both Storage space and monthly egress.
 * Preserves GIF animations and returns original file if compression isn't smaller.
 */
export async function compressImageForUpload(
  file: File,
  opts: CompressImageOptions = {}
): Promise<File> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return file;
  }

  const maxDimension = opts.maxDimension ?? 1280;
  const quality = opts.quality ?? 0.78;
  const skipBelowBytes = opts.skipBelowBytes ?? 60 * 1024;
  const mime = (file.type || "").toLowerCase();

  if (!mime.startsWith("image/") || mime === "image/gif" || mime === "image/svg+xml") {
    return file;
  }

  if (mime === "image/webp" && file.size <= skipBelowBytes) {
    return file;
  }

  try {
    const source = await loadImageSource(file);
    try {
      const { width, height } = source;
      if (!width || !height) return file;

      const scale = Math.min(1, maxDimension / Math.max(width, height));
      const targetWidth = Math.max(1, Math.round(width * scale));
      const targetHeight = Math.max(1, Math.round(height * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;

      source.draw(ctx, targetWidth, targetHeight);

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, "image/webp", quality);
      });

      if (!blob || blob.size <= 0) {
        return file;
      }

      if (blob.size >= file.size && mime === "image/webp" && scale === 1) {
        return file;
      }

      if (blob.size >= file.size && scale === 1) {
        return file;
      }

      return new File([blob], replaceExtWithWebp(file.name), {
        type: "image/webp",
        lastModified: file.lastModified,
      });
    } finally {
      source.cleanup();
    }
  } catch {
    return file;
  }
}

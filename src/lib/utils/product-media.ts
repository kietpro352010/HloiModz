/**
 * Chuẩn hóa kiểm tra URL ảnh sản phẩm và trích xuất danh sách ảnh trưng bày an toàn.
 */
export function isSafeProductImageUrl(
  url: string | null | undefined
): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed || /[\u0000-\u001F\u007F\\]/.test(trimmed)) {
    return false;
  }
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function parseProductGalleryUrls(
  raw: unknown,
  thumbnailUrl?: string | null,
  limit = 12
): string[] {
  const urls: string[] = [];
  if (isSafeProductImageUrl(thumbnailUrl)) {
    urls.push(thumbnailUrl.trim());
  }
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string" && isSafeProductImageUrl(item)) {
        const clean = item.trim();
        if (!urls.includes(clean)) {
          urls.push(clean);
        }
      }
      if (urls.length >= limit) {
        break;
      }
    }
  }
  return urls.slice(0, limit);
}

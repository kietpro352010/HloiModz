import type { MetadataRoute } from "next";

/**
 * Chuẩn hóa URL gốc công khai của website mà không phụ thuộc API runtime
 * (tương thích hoàn toàn với cacheComponents: true của Next.js 16).
 */
function getSiteBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.APP_URL?.trim() ||
    "http://localhost:3000";

  try {
    return new URL(raw).toString().replace(/\/+$/, "");
  } catch {
    return "http://localhost:3000";
  }
}

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getSiteBaseUrl();

  return {
    rules: {
      userAgent: "*",
      allow: [
        "/",
        "/store",
        "/support",
        "/terms",
        "/privacy",
        "/refund-policy",
      ],
      disallow: [
        "/admin",
        "/account",
        "/deposit",
        "/orders",
        "/transactions",
        "/free",
        "/api",
        "/auth",
      ],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}

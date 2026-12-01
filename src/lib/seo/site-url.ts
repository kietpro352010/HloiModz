const DEFAULT_SITE_URL = "http://localhost:3000";

/**
 * Resolve the canonical public base URL without touching runtime request headers/cookies
 * so Metadata, robots.txt, sitemap.xml, and cached llms.txt remain cacheComponents-safe.
 */
export function getSiteBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.APP_URL?.trim() ||
    DEFAULT_SITE_URL;

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return DEFAULT_SITE_URL;
    }
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export function buildAbsoluteUrl(pathname: string): string {
  const baseUrl = getSiteBaseUrl();
  if (!pathname || pathname === "/") {
    return `${baseUrl}/`;
  }
  const normalized = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${baseUrl}${normalized}`;
}

export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

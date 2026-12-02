const DEFAULT_SITE_URL = "http://localhost:3000";

function normalizeEnvBaseUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;

  const isLocalHost =
    trimmed.startsWith("localhost") || trimmed.startsWith("127.0.0.1");
  const withScheme =
    /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `${isLocalHost ? "http" : "https"}://${trimmed}`;

  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/**
 * Resolve the canonical public base URL without touching runtime request headers/cookies
 * so Metadata, robots.txt, sitemap.xml, and cached llms.txt remain cacheComponents-safe.
 */
export function getSiteBaseUrl(): string {
  const candidates = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.APP_URL,
    process.env.RENDER_EXTERNAL_URL,
    process.env.RENDER_EXTERNAL_HOSTNAME,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
  ];

  for (const candidate of candidates) {
    const resolved = normalizeEnvBaseUrl(candidate);
    if (resolved) return resolved;
  }

  return DEFAULT_SITE_URL;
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

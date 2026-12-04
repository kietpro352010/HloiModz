const DEFAULT_SITE_URL = "http://localhost:3000";
const LOCAL_HOSTNAMES = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "[::1]",
]);

function isLocalHostname(hostname: string): boolean {
  return LOCAL_HOSTNAMES.has(hostname.toLowerCase());
}

function normalizeEnvBaseUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  const isLocalHost =
    lower.startsWith("localhost") ||
    lower.startsWith("127.0.0.1") ||
    lower.startsWith("0.0.0.0");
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
 * so Metadata, robots.txt, and sitemap.xml remain cacheComponents-safe.
 * Prefers non-local origins so an accidental localhost env var (e.g. NEXT_PUBLIC_SITE_URL)
 * does not shadow platform URLs like RENDER_EXTERNAL_URL.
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

  let firstLocalFallback: string | null = null;

  for (const candidate of candidates) {
    const resolved = normalizeEnvBaseUrl(candidate);
    if (!resolved) continue;

    try {
      const parsed = new URL(resolved);
      if (!isLocalHostname(parsed.hostname)) {
        return resolved;
      }
      if (!firstLocalFallback) {
        firstLocalFallback = resolved;
      }
    } catch {
      // Ignore malformed candidate
    }
  }

  return firstLocalFallback ?? DEFAULT_SITE_URL;
}

export function buildAbsoluteUrlForBase(
  baseUrl: string,
  pathname: string
): string {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  if (!pathname || pathname === "/") {
    return `${normalizedBase}/`;
  }
  const normalized = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${normalizedBase}${normalized}`;
}

export function resolveRequestBaseUrl(request?: Request): string {
  const envBase = getSiteBaseUrl();
  try {
    if (!isLocalHostname(new URL(envBase).hostname)) {
      return envBase;
    }
  } catch {
    // Fall through to request inspection
  }

  if (request) {
    const trustForwarded =
      process.env.TRUST_CLOUDFLARE_HEADERS === "true" ||
      Number.parseInt(process.env.TRUSTED_PROXY_HOPS ?? "1", 10) > 0;
    const rawForwardedHost = trustForwarded
      ? request.headers.get("x-forwarded-host")?.split(",")[0]?.trim()
      : undefined;
    const rawHost =
      rawForwardedHost || request.headers.get("host")?.split(",")[0]?.trim();
    const fwdProto = trustForwarded
      ? request.headers
          .get("x-forwarded-proto")
          ?.split(",")[0]
          ?.trim()
          .toLowerCase()
      : undefined;

    if (rawHost && /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(rawHost)) {
      const headerCandidate = normalizeEnvBaseUrl(
        fwdProto === "http" || fwdProto === "https"
          ? `${fwdProto}://${rawHost}`
          : rawHost
      );
      if (headerCandidate) {
        try {
          const parsedCandidate = new URL(headerCandidate);
          if (
            parsedCandidate.pathname === "/" &&
            !parsedCandidate.username &&
            !parsedCandidate.password &&
            !isLocalHostname(parsedCandidate.hostname)
          ) {
            return headerCandidate;
          }
        } catch {
          // Ignore malformed host header
        }
      }
    }

    try {
      const parsed = new URL(request.url);
      if (
        (parsed.protocol === "https:" || parsed.protocol === "http:") &&
        !isLocalHostname(parsed.hostname)
      ) {
        return parsed.origin.replace(/\/+$/, "");
      }
    } catch {
      // Ignore malformed request URL
    }
  }

  return envBase;
}

export function buildAbsoluteUrl(pathname: string): string {
  return buildAbsoluteUrlForBase(getSiteBaseUrl(), pathname);
}

export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

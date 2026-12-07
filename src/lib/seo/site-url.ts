import type { Metadata } from "next";
import { headers } from "next/headers";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";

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

export function isLocalSiteBaseUrl(baseUrl: string): boolean {
  try {
    return isLocalHostname(new URL(baseUrl).hostname);
  } catch {
    return true;
  }
}

function normalizeEnvBaseUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  const isLocalHost =
    lower.startsWith("localhost") ||
    lower.startsWith("127.0.0.1") ||
    lower.startsWith("0.0.0.0") ||
    lower.startsWith("[::1]");
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `${isLocalHost ? "http" : "https"}://${trimmed}`;

  try {
    const parsed = new URL(withScheme);
    if (
      (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
      parsed.username ||
      parsed.password
    ) {
      return null;
    }
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

function resolveBaseUrlFromHeaderLookup(
  getHeader: (name: string) => string | null,
  allowLocal = false
): string | null {
  const rawHops = process.env.TRUSTED_PROXY_HOPS?.trim();
  const trustedHops =
    rawHops !== undefined && rawHops !== ""
      ? Number.parseInt(rawHops, 10)
      : 1;
  const trustForwarded =
    process.env.TRUST_CLOUDFLARE_HEADERS === "true" ||
    (Number.isFinite(trustedHops) && trustedHops > 0);
  const rawForwardedHost = trustForwarded
    ? getHeader("x-forwarded-host")?.split(",")[0]?.trim()
    : undefined;
  const rawHost = rawForwardedHost || getHeader("host")?.split(",")[0]?.trim();
  const fwdProto = trustForwarded
    ? getHeader("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase()
    : undefined;

  if (
    !rawHost ||
    !/^(?:[a-zA-Z0-9.-]+|\[::1\])(?::\d{1,5})?$/.test(rawHost)
  ) {
    return null;
  }

  const headerCandidate = normalizeEnvBaseUrl(
    fwdProto === "http" || fwdProto === "https"
      ? `${fwdProto}://${rawHost}`
      : rawHost
  );
  if (!headerCandidate) {
    return null;
  }

  try {
    const parsedCandidate = new URL(headerCandidate);
    if (
      parsedCandidate.pathname === "/" &&
      !parsedCandidate.username &&
      !parsedCandidate.password &&
      (allowLocal || !isLocalHostname(parsedCandidate.hostname))
    ) {
      return headerCandidate;
    }
  } catch {
    // Ignore malformed host header
  }

  return null;
}

/**
 * Resolve the canonical public base URL without touching runtime request headers/cookies
 * so static callers remain cacheComponents-safe when env URLs are configured.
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
  if (!isLocalSiteBaseUrl(envBase)) {
    return envBase;
  }

  if (request) {
    const publicHeaderResolved = resolveBaseUrlFromHeaderLookup(
      (name) => request.headers.get(name),
      false
    );
    if (publicHeaderResolved) {
      return publicHeaderResolved;
    }

    try {
      const parsed = new URL(request.url);
      if (
        (parsed.protocol === "https:" || parsed.protocol === "http:") &&
        !parsed.username &&
        !parsed.password &&
        !isLocalHostname(parsed.hostname)
      ) {
        return parsed.origin.replace(/\/+$/, "");
      }
    } catch {
      // Ignore malformed request URL
    }

    const localHeaderResolved = resolveBaseUrlFromHeaderLookup(
      (name) => request.headers.get(name),
      true
    );
    if (localHeaderResolved) {
      return localHeaderResolved;
    }

    try {
      const parsed = new URL(request.url);
      if (
        (parsed.protocol === "https:" || parsed.protocol === "http:") &&
        !parsed.username &&
        !parsed.password &&
        isLocalHostname(parsed.hostname)
      ) {
        return parsed.origin.replace(/\/+$/, "");
      }
    } catch {
      // Ignore malformed request URL
    }
  }

  return envBase;
}

/**
 * Resolves the canonical public base URL for Server Components, generateMetadata,
 * robots.txt, and sitemap.xml. Returns immediately without calling `headers()` when
 * a non-local env URL is configured (preserving static caching), and gracefully
 * inspects forwarded/request Host headers when env falls back to localhost.
 */
export async function resolveRuntimeSiteBaseUrl(): Promise<string> {
  const envBase = getSiteBaseUrl();
  if (!isLocalSiteBaseUrl(envBase)) {
    return envBase;
  }

  try {
    const hdrs = await headers();
    const publicHeaderResolved = resolveBaseUrlFromHeaderLookup(
      (name) => hdrs.get(name),
      false
    );
    if (publicHeaderResolved) {
      return publicHeaderResolved;
    }

    const localHeaderResolved = resolveBaseUrlFromHeaderLookup(
      (name) => hdrs.get(name),
      true
    );
    if (localHeaderResolved) {
      return localHeaderResolved;
    }
  } catch {
    // Safe fallback outside Next.js request scope (e.g. build time or unit tests)
  }

  return envBase;
}

export interface PublicSubpageMetadataOptions {
  baseUrl: string;
  storeName: string;
  ogImageUrl?: string | null;
  title: string;
  description: string;
  pathname: string;
  noIndex?: boolean;
}

export function buildPublicSubpageMetadata(
  opts: PublicSubpageMetadataOptions
): Metadata {
  const normalizedPathname =
    !opts.pathname || opts.pathname === "/"
      ? "/"
      : opts.pathname.startsWith("/")
        ? opts.pathname
        : `/${opts.pathname}`;

  const canonicalUrl = isLocalSiteBaseUrl(opts.baseUrl)
    ? normalizedPathname
    : buildAbsoluteUrlForBase(opts.baseUrl, normalizedPathname);

  const fallbackOgUrl = buildAbsoluteUrlForBase(
    opts.baseUrl,
    "/opengraph-image"
  );
  const trimmedCustomOg = opts.ogImageUrl?.trim() || "";
  const safeCustomOg =
    trimmedCustomOg && isSafePublicMediaUrl(trimmedCustomOg)
      ? trimmedCustomOg
      : "";
  const resolvedCustomOg = safeCustomOg
    ? safeCustomOg.startsWith("/")
      ? buildAbsoluteUrlForBase(opts.baseUrl, safeCustomOg)
      : safeCustomOg
    : "";
  const primaryOgImage = resolvedCustomOg || fallbackOgUrl;

  return {
    title: opts.title,
    description: opts.description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: "website",
      locale: "vi_VN",
      siteName: opts.storeName,
      title: opts.title,
      description: opts.description,
      url: canonicalUrl,
      images: resolvedCustomOg
        ? [
            {
              url: resolvedCustomOg,
              alt: opts.storeName,
            },
          ]
        : [
            {
              url: fallbackOgUrl,
              width: 1200,
              height: 630,
              alt: opts.storeName,
            },
          ],
    },
    twitter: {
      card: "summary_large_image",
      title: opts.title,
      description: opts.description,
      images: [primaryOgImage],
    },
    ...(opts.noIndex
      ? {
          robots: {
            index: false,
            follow: true,
          },
        }
      : {}),
  };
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

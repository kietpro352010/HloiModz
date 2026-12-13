import type { Metadata } from "next";
import { headers } from "next/headers";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";

const DEFAULT_SITE_URL = "http://localhost:3000";
const LOOPBACK_DEV_HOSTNAMES = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "[::1]",
]);

function unwrapBareHostname(rawHostname: string): string {
  const trimmed = rawHostname.trim().toLowerCase();
  if (!trimmed) return "";
  const unbracketed =
    trimmed.startsWith("[") && trimmed.endsWith("]")
      ? trimmed.slice(1, -1)
      : trimmed;
  const zoneIdx = unbracketed.indexOf("%");
  const withoutZone =
    zoneIdx > 0 ? unbracketed.slice(0, zoneIdx) : unbracketed;
  return withoutZone.endsWith(".") ? withoutZone.slice(0, -1) : withoutZone;
}

function isLocalLoopbackHostname(hostname: string): boolean {
  const bare = unwrapBareHostname(hostname);
  if (!bare) return true;
  return (
    LOOPBACK_DEV_HOSTNAMES.has(bare) ||
    bare.endsWith(".localhost") ||
    /^(?:0+:){7}0*[01]$/.test(bare)
  );
}

function isNonPublicIpv4Octets(a: number, b: number, c: number): boolean {
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // RFC 6598 CGNAT
  if (a === 169 && b === 254) return true; // RFC 3927 link-local / metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC 1918
  if (a === 192 && b === 168) return true; // RFC 1918
  if (a === 192 && b === 0 && c === 0) return true; // IETF Protocol Assignments
  if (a === 198 && (b === 18 || b === 19)) return true; // RFC 2544
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function checkIpv4NonPublic(host: string): boolean | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return null;
  const a = Number.parseInt(match[1]!, 10);
  const b = Number.parseInt(match[2]!, 10);
  const c = Number.parseInt(match[3]!, 10);
  const d = Number.parseInt(match[4]!, 10);
  if (a > 255 || b > 255 || c > 255 || d > 255) {
    return true;
  }
  return isNonPublicIpv4Octets(a, b, c);
}

function isLocalHostname(hostname: string): boolean {
  const bare = unwrapBareHostname(hostname);
  if (!bare) return true;

  if (
    isLocalLoopbackHostname(bare) ||
    bare.endsWith(".local") ||
    bare.endsWith(".internal")
  ) {
    return true;
  }

  const ipv4Check = checkIpv4NonPublic(bare);
  if (ipv4Check !== null) {
    return ipv4Check;
  }

  if (bare.includes(":")) {
    if (bare === "::" || bare === "::1") return true;
    if (bare.startsWith("::ffff:")) {
      const mapped = bare.slice(7);
      const mappedV4 = checkIpv4NonPublic(mapped);
      if (mappedV4 !== null) return mappedV4;
      const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(mapped);
      if (hexMatch) {
        const hi = Number.parseInt(hexMatch[1]!, 16);
        const lo = Number.parseInt(hexMatch[2]!, 16);
        return isNonPublicIpv4Octets(
          (hi >> 8) & 0xff,
          hi & 0xff,
          (lo >> 8) & 0xff
        );
      }
      return true;
    }
    if (/^f[cd][0-9a-f]{0,2}:/.test(bare)) return true; // fc00::/7 ULA
    if (/^fe[89ab][0-9a-f]?:/.test(bare)) return true; // fe80::/10 link-local
    if (bare.startsWith("ff")) return true; // ff00::/8 multicast
    return false;
  }

  // Reject dotless single-label container/service names (e.g. `web`, `app`)
  return !bare.includes(".");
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

function pickRightIndexedHeaderHop(
  rawHeader: string | null | undefined,
  hops: number
): string | undefined {
  if (!rawHeader) return undefined;
  const entries = rawHeader
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (entries.length === 0) return undefined;
  return entries[Math.max(0, entries.length - hops)];
}

function tryParseResolvedHostCandidate(
  rawHost: string | undefined,
  fwdProto: string | undefined,
  allowLocal: boolean
): string | null {
  if (
    !rawHost ||
    !/^(?:[a-zA-Z0-9.-]+|\[[a-fA-F0-9:]+\])(?::\d{1,5})?$/.test(rawHost)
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
      (allowLocal
        ? isLocalLoopbackHostname(parsedCandidate.hostname) ||
          !isLocalHostname(parsedCandidate.hostname)
        : !isLocalHostname(parsedCandidate.hostname))
    ) {
      return headerCandidate;
    }
  } catch {
    // Ignore malformed host header
  }

  return null;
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
  const trustCloudflare = process.env.TRUST_CLOUDFLARE_HEADERS === "true";
  const trustForwarded =
    trustCloudflare || (Number.isFinite(trustedHops) && trustedHops > 0);
  const clampedHops =
    Number.isFinite(trustedHops) && trustedHops >= 1
      ? Math.min(16, Math.floor(trustedHops))
      : 1;

  if (trustForwarded) {
    const rawForwardedHost = pickRightIndexedHeaderHop(
      getHeader("x-forwarded-host"),
      clampedHops
    );
    const fwdProto = pickRightIndexedHeaderHop(
      getHeader("x-forwarded-proto"),
      clampedHops
    )?.toLowerCase();
    if (rawForwardedHost) {
      const resolvedForwarded = tryParseResolvedHostCandidate(
        rawForwardedHost,
        fwdProto,
        allowLocal
      );
      if (resolvedForwarded) {
        return resolvedForwarded;
      }
    }

    const directHostWithProto = tryParseResolvedHostCandidate(
      getHeader("host")?.split(",")[0]?.trim(),
      rawForwardedHost ? undefined : fwdProto,
      allowLocal
    );
    if (directHostWithProto) {
      return directHostWithProto;
    }
    return null;
  }

  return tryParseResolvedHostCandidate(
    getHeader("host")?.split(",")[0]?.trim(),
    undefined,
    allowLocal
  );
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
        isLocalLoopbackHostname(parsed.hostname)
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
      types: {
        "text/plain": "/llms.txt",
      },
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

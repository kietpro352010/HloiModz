export interface CookieSecurityContext {
  protocol?: string | null;
  forwardedProto?: string | null;
  host?: string | null;
}

export interface SupabaseCookieOptionShape {
  domain?: string;
  expires?: Date | number;
  httpOnly?: boolean;
  maxAge?: number;
  path?: string;
  sameSite?: boolean | "lax" | "strict" | "none";
  secure?: boolean;
  priority?: "low" | "medium" | "high";
  partitioned?: boolean;
}

function extractBareHostname(rawHost: string | null | undefined): string {
  const trimmed = (rawHost ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
  if (!trimmed) return "";

  if (trimmed.startsWith("[")) {
    const closeIdx = trimmed.indexOf("]");
    return closeIdx > 1 ? trimmed.slice(1, closeIdx) : trimmed;
  }

  const colonIdx = trimmed.indexOf(":");
  return colonIdx >= 0 ? trimmed.slice(0, colonIdx) : trimmed;
}

export function isLocalLoopbackHostname(
  rawHost: string | null | undefined
): boolean {
  const host = extractBareHostname(rawHost);
  if (!host) return false;
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "0.0.0.0"
  );
}

/**
 * Resolves the `Secure` attribute for Supabase session cookies:
 * - Always `true` on HTTPS requests (`x-forwarded-proto: https` or `https:` protocol).
 * - Always `true` in production (`NODE_ENV === "production"`) when the request host is
 *   NOT a local loopback host (`localhost`, `127.0.0.1`, `[::1]`, `0.0.0.0`), while
 *   keeping local HTTP Playwright E2E (`http://127.0.0.1`) working smoothly.
 */
export function resolveCookieSecureFlag(
  ctx: CookieSecurityContext = {}
): boolean {
  const forwardedProto =
    ctx.forwardedProto?.split(",")[0]?.trim().toLowerCase() ?? "";
  const protocol = ctx.protocol?.trim().toLowerCase() ?? "";

  if (
    forwardedProto === "https" ||
    protocol === "https:" ||
    protocol === "https"
  ) {
    return true;
  }

  if (process.env.NODE_ENV === "production") {
    const bareHost = extractBareHostname(ctx.host);
    if (bareHost) {
      return !isLocalLoopbackHostname(bareHost);
    }
    const configuredSite = process.env.NEXT_PUBLIC_SITE_URL?.trim() ?? "";
    if (configuredSite) {
      try {
        const parsed = new URL(configuredSite);
        if (parsed.protocol === "https:") return true;
        return !isLocalLoopbackHostname(parsed.hostname);
      } catch {
        // Fall through
      }
    }
    return process.env.RENDER === "true" || process.env.VERCEL === "1";
  }

  return false;
}

export const MAX_SUPABASE_COOKIE_AGE_SECONDS = 30 * 24 * 60 * 60;

/**
 * Enforces `HttpOnly: true`, `SameSite=Lax` (unless explicitly overridden), `Path=/`,
 * bounded positive `maxAge <= 30 days` (OWASP ASVS V3.3), and context-aware `Secure`
 * while preserving `maxAge: 0` / `expires` during logout.
 */
export function hardenSupabaseCookieOptions<
  T extends SupabaseCookieOptionShape,
>(
  options: T | undefined,
  isSecure: boolean
): T & {
  httpOnly: true;
  sameSite: boolean | "lax" | "strict" | "none";
  path: string;
  secure: boolean;
} {
  const rawMaxAge = options?.maxAge;
  const boundedMaxAge =
    typeof rawMaxAge === "number" &&
    Number.isFinite(rawMaxAge) &&
    rawMaxAge > MAX_SUPABASE_COOKIE_AGE_SECONDS
      ? MAX_SUPABASE_COOKIE_AGE_SECONDS
      : rawMaxAge;

  return {
    ...(options ?? ({} as T)),
    ...(boundedMaxAge !== undefined ? { maxAge: boundedMaxAge } : {}),
    httpOnly: true,
    sameSite: options?.sameSite ?? "lax",
    path: options?.path ?? "/",
    secure: isSecure,
  };
}

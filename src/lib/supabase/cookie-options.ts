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

export function areForwardedHeadersTrusted(): boolean {
  if (process.env.TRUST_CLOUDFLARE_HEADERS === "true") {
    return true;
  }
  const rawHops = process.env.TRUSTED_PROXY_HOPS?.trim();
  const hops =
    rawHops !== undefined && rawHops !== ""
      ? Number.parseInt(rawHops, 10)
      : 1;
  return Number.isFinite(hops) && hops > 0;
}

function resolveTrustedHopCount(): number {
  const rawHops = process.env.TRUSTED_PROXY_HOPS?.trim();
  if (rawHops !== undefined && rawHops !== "") {
    const parsed = Number.parseInt(rawHops, 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      return Math.min(16, Math.floor(parsed));
    }
  }
  return 1;
}

function pickTrustedHeaderHop(rawValue: string | null | undefined): string {
  if (!rawValue) return "";
  const parts = rawValue
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (parts.length === 0) return "";
  const hops = resolveTrustedHopCount();
  return parts[Math.max(0, parts.length - hops)] ?? "";
}

function extractBareHostname(rawHost: string | null | undefined): string {
  const trimmed = pickTrustedHeaderHop(rawHost).toLowerCase();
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
  const forwardedProto = pickTrustedHeaderHop(ctx.forwardedProto).toLowerCase();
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

export type AuthSessionMode = "persistent" | "session";

export const SESSION_MODE_COOKIE_NAME = "ket_session_mode";

export function resolveAuthSessionMode(
  cookiesList: readonly { name: string; value?: string }[]
): AuthSessionMode {
  const marker = cookiesList.find(
    (cookie) => cookie.name === SESSION_MODE_COOKIE_NAME
  );
  return marker?.value?.trim().toLowerCase() === "session"
    ? "session"
    : "persistent";
}

export function buildSessionModeCookieOptions(
  isSecure: boolean,
  sessionMode: AuthSessionMode
): {
  httpOnly: true;
  sameSite: "lax";
  path: "/";
  secure: boolean;
  maxAge?: number;
  expires?: Date;
} {
  if (sessionMode === "session") {
    return {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: isSecure,
    };
  }
  return {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isSecure,
    maxAge: 0,
    expires: new Date(0),
  };
}

/**
 * Enforces `HttpOnly: true`, `SameSite=Lax` (unless explicitly overridden), `Path=/`,
 * bounded persistent `maxAge <= 30 days` (defaulting to 30 days when omitted in persistent
 * mode, or browser-session only when `sessionMode === "session"`), and context-aware
 * `Secure` while preserving `maxAge: 0` / epoch `expires` during logout.
 */
export function hardenSupabaseCookieOptions<
  T extends SupabaseCookieOptionShape,
>(
  options: T | undefined,
  isSecure: boolean,
  sessionMode: AuthSessionMode = "persistent"
): T & {
  httpOnly: true;
  sameSite: boolean | "lax" | "strict" | "none";
  path: string;
  secure: boolean;
} {
  const rawMaxAge = options?.maxAge;
  const rawExpires = options?.expires;
  const isExpiring =
    (typeof rawMaxAge === "number" && rawMaxAge <= 0) ||
    (rawExpires instanceof Date && rawExpires.getTime() <= 0) ||
    (typeof rawExpires === "number" && rawExpires <= 0);

  const base: Record<string, unknown> = { ...(options ?? {}) };

  if (isExpiring) {
    return {
      ...(base as T),
      httpOnly: true,
      sameSite: options?.sameSite ?? "lax",
      path: options?.path ?? "/",
      secure: isSecure,
    };
  }

  if (sessionMode === "session") {
    delete base.maxAge;
    delete base.expires;
    return {
      ...(base as T),
      httpOnly: true,
      sameSite: options?.sameSite ?? "lax",
      path: options?.path ?? "/",
      secure: isSecure,
    };
  }

  const maxExpiryMs = Date.now() + MAX_SUPABASE_COOKIE_AGE_SECONDS * 1000;
  if (rawExpires instanceof Date && rawExpires.getTime() > maxExpiryMs) {
    base.expires = new Date(maxExpiryMs);
  } else if (typeof rawExpires === "number" && rawExpires > maxExpiryMs) {
    base.expires = maxExpiryMs;
  }

  const boundedMaxAge =
    typeof rawMaxAge === "number" && Number.isFinite(rawMaxAge)
      ? Math.min(rawMaxAge, MAX_SUPABASE_COOKIE_AGE_SECONDS)
      : rawExpires === undefined
        ? MAX_SUPABASE_COOKIE_AGE_SECONDS
        : undefined;

  return {
    ...(base as T),
    ...(boundedMaxAge !== undefined ? { maxAge: boundedMaxAge } : {}),
    httpOnly: true,
    sameSite: options?.sameSite ?? "lax",
    path: options?.path ?? "/",
    secure: isSecure,
  };
}

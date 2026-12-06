import { normalizeSupabaseUrl } from "@/lib/supabase/url";

export interface SafePublicMediaUrlOptions {
  allowRootRelative?: boolean;
  configuredSupabaseUrl?: string | null;
}

function isLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === "127.0.0.1" || lower === "localhost";
}

/**
 * Validates media/asset URLs across Client Components, Server Components, and Zod schemas:
 * - Allows safe root-relative paths (`/media/...`) unless `allowRootRelative === false`.
 * - Allows `https://` URLs without embedded credentials.
 * - Allows loopback HTTP Supabase Storage (`http://127.0.0.1:54321` / `http://localhost:54321`)
 *   ONLY in non-production environments OR when `NEXT_PUBLIC_SUPABASE_URL` explicitly targets
 *   that exact loopback origin (e.g. local full-stack standalone simulation).
 * - Blocks all external `http://`, `javascript:`, `data:`, protocol-relative `//`, and control chars.
 */
export function isSafePublicMediaUrl(
  raw: string | null | undefined,
  options?: SafePublicMediaUrlOptions
): boolean {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001F\u007F\\]/.test(trimmed)) return false;

  const allowRootRelative = options?.allowRootRelative !== false;
  if (trimmed.startsWith("/")) {
    return allowRootRelative && !trimmed.startsWith("//") && !/\s/.test(trimmed);
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.username || parsed.password) {
    return false;
  }

  if (parsed.protocol === "https:") {
    return true;
  }

  if (parsed.protocol === "http:" && isLoopbackHost(parsed.hostname)) {
    const configuredOrigin = normalizeSupabaseUrl(
      options?.configuredSupabaseUrl ?? process.env.NEXT_PUBLIC_SUPABASE_URL
    );
    if (configuredOrigin) {
      try {
        const cfgUrl = new URL(configuredOrigin);
        if (
          isLoopbackHost(cfgUrl.hostname) &&
          parsed.origin.toLowerCase() === cfgUrl.origin.toLowerCase()
        ) {
          return true;
        }
      } catch {
        // Ignore invalid configured URL
      }
    }

    if (process.env.NODE_ENV !== "production" && parsed.port === "54321") {
      return true;
    }
  }

  return false;
}

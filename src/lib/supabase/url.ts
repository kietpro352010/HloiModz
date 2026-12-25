export interface PublicSupabaseEnv {
  url: string;
  anonKey: string;
}

const INVISIBLE_FORMAT_CHARS_RE = /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g;

function stripOuterQuotes(value: string): string {
  const trimmed = value.replace(INVISIBLE_FORMAT_CHARS_RE, "").trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
      (trimmed.startsWith("\u201C") && trimmed.endsWith("\u201D")) ||
      (trimmed.startsWith("\u2018") && trimmed.endsWith("\u2019")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Safely normalizes NEXT_PUBLIC_SUPABASE_URL so malformed/placeholder values or
 * pasted keys return `null` instead of crashing `next build` or SSR.
 */
export function normalizeSupabaseUrl(
  raw: string | undefined | null
): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = stripOuterQuotes(raw);
  if (!cleaned || /\s/.test(cleaned)) return null;

  const lower = cleaned.toLowerCase();
  if (
    lower.startsWith("eyj") ||
    lower.startsWith("sb_publishable_") ||
    lower.startsWith("sb_secret_")
  ) {
    return null;
  }

  let candidate = cleaned;
  if (/^[a-z0-9-]+\.supabase\.(co|in)(\/.*)?$/i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (hostname !== "localhost" && !hostname.includes(".")) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function normalizeSupabaseKey(
  raw: string | undefined | null
): string | null {
  if (typeof raw !== "string") return null;
  let cleaned = stripOuterQuotes(raw);
  if (/^bearer\s+/i.test(cleaned)) {
    cleaned = stripOuterQuotes(cleaned.replace(/^bearer\s+/i, ""));
  }
  if (!cleaned || /\s/.test(cleaned)) return null;
  return cleaned;
}

export function getPublicSupabaseEnv(): PublicSupabaseEnv | null {
  const url = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const anonKey = normalizeSupabaseKey(
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function isPublicSupabaseConfigured(): boolean {
  return getPublicSupabaseEnv() !== null;
}

export function hasSupabaseAuthCookie(
  cookies: readonly { name: string; value?: string }[]
): boolean {
  return cookies.some((c) => {
    if (c.value !== undefined && c.value.trim() === "") {
      return false;
    }
    return c.name.startsWith("sb-") || c.name.includes("-auth-token");
  });
}

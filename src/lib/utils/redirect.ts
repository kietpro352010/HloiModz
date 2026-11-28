const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;

/**
 * Sanitizes redirect `next` parameters to prevent Open Redirect attacks.
 * Only permits safe relative internal paths beginning with a single `/`.
 */
export function sanitizeNextPath(
  next: string | null | undefined,
  fallback = "/account"
): string {
  if (typeof next !== "string") {
    return fallback;
  }

  const trimmed = next.trim();
  if (!trimmed) {
    return fallback;
  }

  if (CONTROL_CHAR_REGEX.test(trimmed) || trimmed.includes("\\")) {
    return fallback;
  }

  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return fallback;
  }

  if (/^\/(?:%2f|%5c)/i.test(trimmed) || /%5c/i.test(trimmed)) {
    return fallback;
  }

  try {
    const base = "https://internal.hloimods.invalid";
    const resolved = new URL(trimmed, base);
    if (resolved.origin !== base) {
      return fallback;
    }
    if (!resolved.pathname.startsWith("/") || resolved.pathname.startsWith("//")) {
      return fallback;
    }
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback;
  }
}

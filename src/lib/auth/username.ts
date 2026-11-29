export const INTERNAL_AUTH_EMAIL_DOMAIN = "users.hloimods.local";

export const USERNAME_REGEX = /^[a-z0-9_]{3,32}$/;

export const RESERVED_ADMIN_USERNAME = "admin";

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function usernameToInternalEmail(username: string): string {
  return `${normalizeUsername(username)}@${INTERNAL_AUTH_EMAIL_DOMAIN}`;
}

export function formatAccountHandle(
  input:
    | {
        username?: string | null;
        email?: string | null;
      }
    | string
    | null
    | undefined
): string {
  if (!input) return "";

  if (typeof input === "string") {
    const trimmed = input.trim();
    const internalSuffix = `@${INTERNAL_AUTH_EMAIL_DOMAIN}`;
    if (trimmed.toLowerCase().endsWith(internalSuffix)) {
      return trimmed.slice(0, -internalSuffix.length);
    }
    return trimmed;
  }

  const cleanUsername = input.username?.trim();
  if (cleanUsername) {
    return cleanUsername;
  }

  const rawEmail = input.email?.trim() ?? "";
  const internalSuffix = `@${INTERNAL_AUTH_EMAIL_DOMAIN}`;
  if (rawEmail.toLowerCase().endsWith(internalSuffix)) {
    return rawEmail.slice(0, -internalSuffix.length);
  }
  return rawEmail;
}

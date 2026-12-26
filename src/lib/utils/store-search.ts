import { stripAccountCodePrefix } from "@/lib/game/presets";

/**
 * Strips Vietnamese diacritics (`đ/Đ -> d`, NFD combining marks) and lowercases text
 * so unaccented queries ("cay thue", "trai rong", "kiem oden") match accented Vietnamese titles.
 */
export function normalizeVietnameseText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenizeVietnameseQuery(rawQuery: string): string[] {
  const normalized = normalizeVietnameseText(rawQuery.slice(0, 120));
  if (!normalized) return [];
  return normalized
    .split(/[\s,;|]+/)
    .map((tok) => tok.trim())
    .filter((tok) => tok.length > 0)
    .slice(0, 8);
}

export function matchesVietnameseSearch(
  haystack: string,
  rawQuery: string
): boolean {
  const tokens = tokenizeVietnameseQuery(rawQuery);
  if (tokens.length === 0) return true;
  const normalizedHaystack = normalizeVietnameseText(haystack);
  if (!normalizedHaystack) return false;
  return tokens.every((tok) => normalizedHaystack.includes(tok));
}

/**
 * Escapes SQL ILIKE wildcards (`\`, `%`, `_`) and double quotes for direct `.ilike()` column filters.
 */
export function escapeIlikePattern(input: string): string {
  return input.replace(/[\\%_"]/g, (ch) => `\\${ch}`);
}

/**
 * Escapes an ILIKE value placed inside PostgREST double quotes (`"..."`) inside `.or(...)`.
 * PostgREST `pQuotedValue` consumes one layer of `\` before passing the value to Postgres ILIKE,
 * so SQL ILIKE backslashes must be escaped a second time for PostgREST (`\` -> `\\\\`, `%` -> `\\%`, `_` -> `\\_`, `"` -> `\"`).
 */
export function escapePostgrestQuotedIlikePattern(input: string): string {
  const sqlEscaped = input
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_");
  return sqlEscaped.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export interface BuildStoreSearchFilterOptions {
  includeAccountCode?: boolean;
  includeVariantGroup?: boolean;
  includeVariantLabel?: boolean;
}

/**
 * Builds a PostgREST `.or()` filter expression for storefront search.
 * Wraps the escaped ILIKE pattern in PostgREST double quotes so commas,
 * parentheses, quotes, backslashes, and SQL wildcards never break PGRST100 parsing
 * or double-unescape inside PostgREST `pQuotedValue`.
 */
export function buildStoreSearchOrFilter(
  rawQuery: string,
  options?: BuildStoreSearchFilterOptions
): string | null {
  const trimmed = rawQuery.trim().slice(0, 100);
  if (!trimmed) {
    return null;
  }

  const escaped = escapePostgrestQuotedIlikePattern(trimmed);
  const quotedPattern = `"%${escaped}%"`;
  const clauses = [
    `name.ilike.${quotedPattern}`,
    `slug.ilike.${quotedPattern}`,
    `short_description.ilike.${quotedPattern}`,
  ];

  if (options?.includeAccountCode) {
    const strippedCode = stripAccountCodePrefix(trimmed);
    const codePattern = `"%${escapePostgrestQuotedIlikePattern(strippedCode || trimmed)}%"`;
    clauses.push(`product_specs->>account_code.ilike.${codePattern}`);
  }

  if (options?.includeVariantGroup) {
    clauses.push(`variant_group.ilike.${quotedPattern}`);
  }

  if (options?.includeVariantLabel) {
    clauses.push(`variant_label.ilike.${quotedPattern}`);
  }

  return clauses.join(",");
}

export function escapeIlikePattern(input: string): string {
  return input.replace(/[\\%_"]/g, (ch) => `\\${ch}`);
}

/**
 * Builds a PostgREST `.or()` filter expression for storefront search.
 * Wraps the escaped ILIKE pattern in PostgREST double quotes so commas,
 * parentheses, quotes, backslashes, and SQL wildcards never break PGRST100 parsing.
 */
export function buildStoreSearchOrFilter(rawQuery: string): string | null {
  const trimmed = rawQuery.trim().slice(0, 100);
  if (!trimmed) {
    return null;
  }

  const escaped = escapeIlikePattern(trimmed);
  const quotedPattern = `"%${escaped}%"`;
  return `name.ilike.${quotedPattern},slug.ilike.${quotedPattern},short_description.ilike.${quotedPattern}`;
}

export const DEFAULT_PAGE_SIZE = 20;

export interface PaginationResult {
  page: number;
  pageSize: number;
  from: number;
  to: number;
  totalPages: number | null;
}

export function parsePageParam(
  pageInput: number | string | null | undefined
): number {
  if (typeof pageInput === "number") {
    if (!Number.isFinite(pageInput) || pageInput < 1) return 1;
    return Math.floor(pageInput);
  }

  if (typeof pageInput === "string") {
    const parsed = Number.parseInt(pageInput.trim(), 10);
    if (!Number.isFinite(parsed) || parsed < 1) return 1;
    return parsed;
  }

  return 1;
}

export function getPaginationRange(
  pageInput: number | string | null | undefined,
  pageSize = DEFAULT_PAGE_SIZE,
  totalCount?: number
): PaginationResult {
  const safePageSize =
    Number.isFinite(pageSize) && pageSize >= 1
      ? Math.floor(pageSize)
      : DEFAULT_PAGE_SIZE;

  const requestedPage = parsePageParam(pageInput);

  let totalPages: number | null = null;
  let clampedPage = requestedPage;

  if (typeof totalCount === "number" && Number.isFinite(totalCount) && totalCount >= 0) {
    totalPages = Math.max(1, Math.ceil(totalCount / safePageSize));
    clampedPage = Math.min(requestedPage, totalPages);
  }

  const from = (clampedPage - 1) * safePageSize;
  const to = from + safePageSize - 1;

  return {
    page: clampedPage,
    pageSize: safePageSize,
    from,
    to,
    totalPages,
  };
}

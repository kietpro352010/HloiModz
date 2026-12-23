import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils/cn";

interface PaginationBarProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize?: number;
  basePath: string;
  queryParams?: Record<string, string | undefined>;
  hash?: string;
}

function buildHref(
  basePath: string,
  page: number,
  queryParams?: Record<string, string | undefined>,
  hash?: string
): string {
  const params = new URLSearchParams();
  if (queryParams) {
    for (const [key, val] of Object.entries(queryParams)) {
      if (val && val.trim().length > 0 && key !== "page") {
        params.set(key, val);
      }
    }
  }
  if (page > 1) {
    params.set("page", String(page));
  }
  const qs = params.toString();
  const cleanHash = hash ? `#${hash.replace(/^#/, "")}` : "";
  return qs ? `${basePath}?${qs}${cleanHash}` : `${basePath}${cleanHash}`;
}

function getVisiblePages(currentPage: number, totalPages: number): (number | "ellipsis")[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const pages: (number | "ellipsis")[] = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);

  if (start > 2) {
    pages.push("ellipsis");
  }

  for (let p = start; p <= end; p += 1) {
    pages.push(p);
  }

  if (end < totalPages - 1) {
    pages.push("ellipsis");
  }

  pages.push(totalPages);
  return pages;
}

export function PaginationBar({
  currentPage,
  totalPages,
  totalItems,
  pageSize = 20,
  basePath,
  queryParams,
  hash,
}: PaginationBarProps) {
  if (totalItems === 0 || totalPages <= 1) {
    return null;
  }

  const startItem = (currentPage - 1) * pageSize + 1;
  const endItem = Math.min(currentPage * pageSize, totalItems);
  const pages = getVisiblePages(currentPage, totalPages);

  return (
    <div className="flex flex-col items-center justify-between gap-4 border-t border-slate-200 pt-6 sm:flex-row">
      <p className="text-xs text-slate-500 tabular-nums">
        Hiển thị <span className="font-medium text-slate-800">{startItem}</span>–
        <span className="font-medium text-slate-800">{endItem}</span> trên{" "}
        <span className="font-medium text-slate-800">{totalItems}</span> kết quả
      </p>

      <nav aria-label="Phân trang" className="flex flex-wrap items-center gap-1.5">
        {currentPage > 1 ? (
          <Link
            href={buildHref(basePath, currentPage - 1, queryParams, hash)}
            aria-label="Trang trước"
            className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-2.5 text-xs font-medium text-slate-800 transition-colors hover:border-[var(--accent-primary)]/50 hover:text-slate-900"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only sm:ml-1">Trước</span>
          </Link>
        ) : (
          <span
            aria-disabled="true"
            className="inline-flex min-h-9 min-w-9 cursor-not-allowed items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-500 opacity-60"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only sm:ml-1">Trước</span>
          </span>
        )}

        {pages.map((entry, idx) =>
          entry === "ellipsis" ? (
            <span
              key={`ellipsis-${idx}`}
              aria-hidden="true"
              className="px-2 text-xs text-slate-500"
            >
              …
            </span>
          ) : (
            <Link
              key={entry}
              href={buildHref(basePath, entry, queryParams, hash)}
              aria-current={entry === currentPage ? "page" : undefined}
              className={cn(
                "inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl border px-3 text-xs font-medium tabular-nums transition-colors",
                entry === currentPage
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-slate-900"
                  : "border-slate-200 bg-[var(--bg-secondary)] text-slate-600 hover:border-slate-200 hover:text-slate-900"
              )}
            >
              {entry}
            </Link>
          )
        )}

        {currentPage < totalPages ? (
          <Link
            href={buildHref(basePath, currentPage + 1, queryParams, hash)}
            aria-label="Trang sau"
            className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-2.5 text-xs font-medium text-slate-800 transition-colors hover:border-[var(--accent-primary)]/50 hover:text-slate-900"
          >
            <span className="sr-only sm:not-sr-only sm:mr-1">Sau</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        ) : (
          <span
            aria-disabled="true"
            className="inline-flex min-h-9 min-w-9 cursor-not-allowed items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-500 opacity-60"
          >
            <span className="sr-only sm:not-sr-only sm:mr-1">Sau</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </span>
        )}
      </nav>
    </div>
  );
}

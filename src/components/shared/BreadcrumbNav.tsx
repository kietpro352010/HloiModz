import { ChevronRight, Home } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";
import {
  buildAbsoluteUrlForBase,
  getSiteBaseUrl,
  serializeJsonLd,
} from "@/lib/seo/site-url";

export interface BreadcrumbItem {
  label: string;
  displayLabel?: React.ReactNode;
  href?: string;
  hideOnMobile?: boolean;
}

export interface BreadcrumbNavProps {
  items: BreadcrumbItem[];
  includeJsonLd?: boolean;
  baseUrl?: string;
  className?: string;
}

export function BreadcrumbNav({
  items,
  includeJsonLd = false,
  baseUrl,
  className = "",
}: BreadcrumbNavProps) {
  if (items.length === 0) return null;

  const resolvedBaseUrl = baseUrl || getSiteBaseUrl();
  const jsonLd = includeJsonLd
    ? {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: items.map((item, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: item.label,
          ...(item.href
            ? {
                item: buildAbsoluteUrlForBase(resolvedBaseUrl, item.href),
              }
            : {}),
        })),
      }
    : null;

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: serializeJsonLd(jsonLd),
          }}
        />
      )}
      <nav
        aria-label="Đường dẫn trang"
        className={`flex min-w-0 flex-wrap items-center gap-1 text-xs text-slate-500 ${className}`.trim()}
      >
        <ol className="flex min-w-0 flex-wrap items-center gap-0.5 sm:gap-1">
          {items.map((item, index) => {
            const isLast = index === items.length - 1;
            const isFirst = index === 0;
            const hasVisiblePrevOnMobile = items
              .slice(0, index)
              .some((prev) => !prev.hideOnMobile);
            const hideChevronOnMobile =
              Boolean(item.hideOnMobile) || !hasVisiblePrevOnMobile;
            return (
              <Fragment key={`${item.label}-${index}`}>
                {index > 0 && (
                  <li
                    aria-hidden="true"
                    className={`shrink-0 text-slate-400 dark:text-slate-500 select-none${hideChevronOnMobile ? " max-sm:hidden" : ""}`}
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </li>
                )}
                <li
                  className={`${isLast ? "min-w-0" : "shrink-0"}${item.hideOnMobile ? " max-sm:hidden" : ""}`}
                >
                  {item.href && !isLast ? (
                    <Link
                      href={item.href}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg px-1.5 py-1 font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 sm:min-h-9 sm:gap-1.5 sm:px-2"
                    >
                      {isFirst && (
                        <Home className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
                      )}
                      <span className="max-w-[140px] truncate sm:max-w-xs">{item.label}</span>
                    </Link>
                  ) : (
                    <span
                      aria-current={isLast ? "page" : undefined}
                      className="inline-flex min-h-8 max-w-full items-center px-1.5 py-1 font-medium text-slate-900 sm:min-h-9 sm:px-2"
                    >
                      <span className="max-w-[180px] truncate sm:max-w-sm">
                        {item.displayLabel ?? item.label}
                      </span>
                    </span>
                  )}
                </li>
              </Fragment>
            );
          })}
        </ol>
      </nav>
    </>
  );
}

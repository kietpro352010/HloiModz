import { ChevronRight, Home } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";
import {
  buildAbsoluteUrl,
  buildAbsoluteUrlForBase,
  serializeJsonLd,
} from "@/lib/seo/site-url";

export interface BreadcrumbItem {
  label: string;
  href?: string;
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
                item: baseUrl
                  ? buildAbsoluteUrlForBase(baseUrl, item.href)
                  : buildAbsoluteUrl(item.href),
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
        className={`flex min-w-0 flex-wrap items-center gap-1 text-xs text-zinc-400 ${className}`.trim()}
      >
        <ol className="flex min-w-0 flex-wrap items-center gap-1">
          {items.map((item, index) => {
            const isLast = index === items.length - 1;
            const isFirst = index === 0;
            return (
              <Fragment key={`${item.label}-${index}`}>
                {index > 0 && (
                  <li aria-hidden="true" className="text-zinc-600 select-none">
                    <ChevronRight className="h-3.5 w-3.5" />
                  </li>
                )}
                <li className="min-w-0">
                  {item.href && !isLast ? (
                    <Link
                      href={item.href}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 py-1 font-medium text-zinc-300 transition-colors hover:bg-white/[0.04] hover:text-white"
                    >
                      {isFirst && (
                        <Home className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
                      )}
                      <span className="truncate max-w-[180px] sm:max-w-xs">{item.label}</span>
                    </Link>
                  ) : (
                    <span
                      aria-current={isLast ? "page" : undefined}
                      className="inline-flex min-h-9 items-center px-2 py-1 font-medium text-zinc-100"
                    >
                      <span className="truncate max-w-[200px] sm:max-w-sm">{item.label}</span>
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

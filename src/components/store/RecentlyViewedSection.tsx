"use client";

import { ArrowUpRight, Clock, Gift, KeyRound, Trash2, Wrench } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import {
  clearRecentlyViewed,
  recordRecentlyViewed,
  useRecentlyViewed,
  type RecentlyViewedItem,
} from "@/lib/store/recently-viewed";
import { cn } from "@/lib/utils/cn";

export function TrackRecentlyViewed({
  product,
}: {
  product: Omit<RecentlyViewedItem, "viewedAt">;
}) {
  const { id, slug, name, price, product_mode, badge_text } = product;

  useEffect(() => {
    recordRecentlyViewed({
      id,
      slug,
      name,
      price,
      product_mode,
      badge_text,
    });
  }, [id, slug, name, price, product_mode, badge_text]);

  return null;
}

export function RecentlyViewedSection({
  excludeSlug,
  className,
}: {
  excludeSlug?: string;
  className?: string;
}) {
  const items = useRecentlyViewed();
  const visibleItems = excludeSlug
    ? items.filter((entry) => entry.slug !== excludeSlug)
    : items;

  if (visibleItems.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="recently-viewed-heading"
      className={cn("space-y-4 border-t border-white/10 pt-8", className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Clock
            className="h-4 w-4 text-[var(--accent-primary)]"
            aria-hidden="true"
          />
          <div>
            <h2
              id="recently-viewed-heading"
              className="text-base font-bold text-[var(--text-primary)] sm:text-lg"
            >
              Sản phẩm vừa xem gần đây
            </h2>
            <p className="text-xs text-zinc-400">
              Lưu cục bộ trên trình duyệt để bạn quay lại chọn nhanh.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => clearRecentlyViewed()}
          className="inline-flex h-8 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-3 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
        >
          <Trash2 className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
          <span>Xóa lịch sử xem</span>
        </button>
      </div>

      <div className="flex snap-x snap-proximity gap-3 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:overflow-visible sm:pb-0 lg:grid-cols-4">
        {visibleItems.slice(0, 4).map((item) => {
          const isFree =
            item.product_mode === "free_link" ||
            item.product_mode === "free_direct";
          const isService = item.product_mode === "service";

          return (
            <Link
              key={item.slug}
              href={`/store/${encodeURIComponent(item.slug)}`}
              className="group commercial-card-glow flex w-[74%] shrink-0 snap-start flex-col justify-between gap-3 rounded-xl border border-white/[0.08] bg-[var(--bg-secondary)] p-4 sm:w-auto"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400">
                    {isFree ? (
                      <Gift
                        className="h-3.5 w-3.5 text-emerald-400"
                        aria-hidden="true"
                      />
                    ) : isService ? (
                      <Wrench
                        className="h-3.5 w-3.5 text-cyan-300"
                        aria-hidden="true"
                      />
                    ) : (
                      <KeyRound
                        className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {isFree ? "Miễn phí" : isService ? "Dịch vụ" : "License Key"}
                    </span>
                  </span>

                  <ArrowUpRight
                    className="h-3.5 w-3.5 text-zinc-500 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white"
                    aria-hidden="true"
                  />
                </div>

                <p className="line-clamp-2 text-xs font-semibold leading-snug text-[var(--text-primary)] transition-colors group-hover:text-[var(--accent-primary)]">
                  {item.name}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
                <span
                  className={`font-mono text-xs font-bold tabular-nums ${
                    isFree ? "text-emerald-400" : "text-[var(--text-primary)]"
                  }`}
                >
                  {isFree ? "MIỄN PHÍ" : `${item.price.toLocaleString("vi-VN")} ₫`}
                </span>
                {item.badge_text && (
                  <span className="truncate rounded border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/10 px-1.5 py-0.5 text-[10px] font-semibold text-violet-200">
                    {item.badge_text}
                  </span>
                )}
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

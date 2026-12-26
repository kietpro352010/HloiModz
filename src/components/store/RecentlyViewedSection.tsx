"use client";

import { ArrowUpRight, Clock, Gift, KeyRound, Trash2, Wrench } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { useOptionalPdpVariant } from "@/components/store/PdpVariantContext";
import {
  clearRecentlyViewed,
  recordRecentlyViewed,
  syncRecentlyViewedCatalogBatch,
  useRecentlyViewed,
  type LiveCatalogBatchItem,
  type RecentlyViewedItem,
} from "@/lib/store/recently-viewed";
import { cn } from "@/lib/utils/cn";

export function TrackRecentlyViewed({
  product,
}: {
  product: Omit<RecentlyViewedItem, "viewedAt">;
}) {
  const pdpCtx = useOptionalPdpVariant();
  const activeV = pdpCtx?.activeVariant ?? null;
  const id = activeV ? activeV.id : product.id;
  const slug = activeV ? activeV.slug : product.slug;
  const name = activeV ? activeV.name : product.name;
  const price = activeV
    ? activeV.isFree
      ? 0
      : activeV.effectiveBasePrice
    : product.price;
  const product_mode = activeV ? activeV.productMode : product.product_mode;
  const badge_text = activeV ? activeV.badgeText : product.badge_text;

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
  const pdpCtx = useOptionalPdpVariant();
  const effectiveExcludeSlug = pdpCtx?.activeVariant.slug ?? excludeSlug;
  const items = useRecentlyViewed();
  const lastSyncedSignatureRef = useRef<string>("");

  useEffect(() => {
    if (items.length === 0) return;
    const slugs = items.map((entry) => entry.slug.toLowerCase()).slice(0, 12);
    const signature = slugs.slice().sort().join(",");
    if (!signature || lastSyncedSignatureRef.current === signature) {
      return;
    }
    lastSyncedSignatureRef.current = signature;

    const controller = new AbortController();
    void fetch(
      `/api/catalog/batch?slugs=${encodeURIComponent(slugs.join(","))}`,
      { signal: controller.signal }
    )
      .then(async (res) => {
        if (!res.ok) return null;
        const data = (await res.json()) as {
          items?: LiveCatalogBatchItem[];
          degraded?: boolean;
        };
        if (data?.degraded) return null;
        return data;
      })
      .then((payload) => {
        if (!payload || payload.degraded || !Array.isArray(payload.items)) {
          return;
        }
        const map = new Map<string, LiveCatalogBatchItem>();
        for (const entry of payload.items) {
          if (entry && typeof entry.slug === "string") {
            map.set(entry.slug.toLowerCase(), entry);
          }
        }
        syncRecentlyViewedCatalogBatch(map, slugs);
      })
      .catch(() => {
        // Ignore network/abort errors cleanly
      });

    return () => {
      controller.abort();
    };
  }, [items]);

  const visibleItems = effectiveExcludeSlug
    ? items.filter((entry) => entry.slug !== effectiveExcludeSlug)
    : items;

  if (visibleItems.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="recently-viewed-heading"
      className={cn("space-y-4 border-t border-slate-200 pt-8", className)}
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
            <p className="text-xs text-slate-500">
              Lưu cục bộ trên trình duyệt để bạn quay lại chọn nhanh.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => clearRecentlyViewed()}
          className="inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 text-[11px] font-medium text-slate-600 transition-colors hover:border-slate-200 hover:text-slate-900 sm:min-h-8"
        >
          <Trash2 className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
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
              prefetch={false}
              className="group commercial-card-glow flex w-[74%] shrink-0 snap-start flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-[var(--bg-secondary)] p-4 sm:w-auto"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                    {isFree ? (
                      <Gift
                        className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                    ) : isService ? (
                      <Wrench
                        className="h-3.5 w-3.5 text-sky-700"
                        aria-hidden="true"
                      />
                    ) : (
                      <KeyRound
                        className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {isFree ? "Miễn phí" : isService ? "Thủ công" : "Sản phẩm"}
                    </span>
                  </span>

                  <ArrowUpRight
                    className="h-3.5 w-3.5 text-zinc-500 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-slate-900"
                    aria-hidden="true"
                  />
                </div>

                <p className="line-clamp-2 text-xs font-semibold leading-snug text-[var(--text-primary)] transition-colors group-hover:text-[var(--accent-primary)]">
                  {item.name}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-2.5">
                <span
                  className={`font-mono text-xs font-bold tabular-nums ${
                    isFree ? "text-emerald-700 dark:text-emerald-400" : "text-[var(--text-primary)]"
                  }`}
                >
                  {isFree ? "MIỄN PHÍ" : `${item.price.toLocaleString("vi-VN")} ₫`}
                </span>
                {item.badge_text && (
                  <span className="truncate rounded border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-text)]">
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

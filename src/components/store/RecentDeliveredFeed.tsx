"use client";

import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Gift,
  KeyRound,
  Radio,
  Swords,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { RecentAnonymizedSale } from "@/lib/supabase/types";

export type LiveFeedFilterTab = "all" | "boosting" | "robux_gift" | "acc";

export function classifyLiveSaleCategory(
  sale: Pick<RecentAnonymizedSale, "product_slug" | "product_name">
): Exclude<LiveFeedFilterTab, "all"> {
  const blob = `${sale.product_slug} ${sale.product_name}`.toLowerCase();
  if (
    blob.includes("random") ||
    blob.includes("acc-") ||
    blob.includes("acc ") ||
    blob.includes("túi mù")
  ) {
    return "acc";
  }
  if (
    blob.includes("robux") ||
    blob.includes("gamepass") ||
    blob.includes("bf-gp-") ||
    blob.includes("perm") ||
    blob.includes("vĩnh viễn") ||
    blob.includes("ruong") ||
    blob.includes("rương") ||
    blob.includes("scroll") ||
    blob.includes("bundle") ||
    blob.includes("chromatic")
  ) {
    return "robux_gift";
  }
  return "boosting";
}

export function formatRelativeDeliveredTime(
  iso: string,
  referenceNowMs?: number
): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "Vừa xong";
  const now = typeof referenceNowMs === "number" ? referenceNowMs : Date.now();
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  if (diffSec < 60) return "Vừa xong";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay} ngày trước`;
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(ts));
}

interface RecentDeliveredFeedProps {
  sales: readonly RecentAnonymizedSale[];
  referenceNowMs?: number;
  variant?: "panel" | "compact_strip";
  showProofsLink?: boolean;
}

const FILTER_TABS: readonly { id: LiveFeedFilterTab; label: string }[] = [
  { id: "all", label: "Tất cả" },
  { id: "robux_gift", label: "Robux & Gift" },
  { id: "boosting", label: "Cày thuê" },
  { id: "acc", label: "Random Acc" },
] as const;

export function RecentDeliveredFeed({
  sales,
  referenceNowMs,
  variant = "panel",
  showProofsLink = true,
}: RecentDeliveredFeedProps) {
  const [polledSales, setPolledSales] = useState<
    readonly RecentAnonymizedSale[] | null
  >(null);
  const liveSales = polledSales ?? sales;
  const [nowMs, setNowMs] = useState<number | undefined>(referenceNowMs);
  const [activeTab, setActiveTab] = useState<LiveFeedFilterTab>("all");
  const [expandedMobile, setExpandedMobile] = useState(false);
  const [stripIndex, setStripIndex] = useState(0);
  const [stripPaused, setStripPaused] = useState(false);
  const sectionRef = useRef<HTMLElement | null>(null);
  const inViewRef = useRef(true);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]) inViewRef.current = entries[0].isIntersecting;
      },
      { rootMargin: "120px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Gentle realtime polling every 45s while visible & tab active
  useEffect(() => {
    const poll = async () => {
      if (document.hidden || !inViewRef.current) return;
      try {
        const res = await fetch("/api/store/live-feed?limit=12", {
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          ok?: boolean;
          items?: RecentAnonymizedSale[];
          updatedAtMs?: number;
        };
        if (json.ok && Array.isArray(json.items) && json.items.length > 0) {
          setPolledSales(json.items);
          setNowMs(json.updatedAtMs ?? Date.now());
        }
      } catch {
        // Silent fallback to existing snapshot
      }
    };

    const pollTimer = window.setInterval(() => {
      void poll();
    }, 45_000);
    const clockTimer = window.setInterval(() => {
      if (!document.hidden && inViewRef.current) {
        setNowMs(Date.now());
      }
    }, 30_000);

    return () => {
      window.clearInterval(pollTimer);
      window.clearInterval(clockTimer);
    };
  }, []);

  const validSales = useMemo(
    () => liveSales.filter((sale) => Boolean(sale.product_slug?.trim())),
    [liveSales]
  );

  // Compact rotating strip timer
  useEffect(() => {
    if (variant !== "compact_strip" || stripPaused || validSales.length <= 1) {
      return;
    }
    const timer = window.setInterval(() => {
      if (document.hidden || !inViewRef.current) return;
      setStripIndex((prev) => (prev + 1) % validSales.length);
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [variant, stripPaused, validSales.length]);

  const tabCounts = useMemo(() => {
    const counts: Record<LiveFeedFilterTab, number> = {
      all: validSales.length,
      robux_gift: 0,
      boosting: 0,
      acc: 0,
    };
    for (const item of validSales) {
      counts[classifyLiveSaleCategory(item)] += 1;
    }
    return counts;
  }, [validSales]);

  const filteredSales = useMemo(() => {
    if (activeTab === "all") return validSales;
    return validSales.filter(
      (sale) => classifyLiveSaleCategory(sale) === activeTab
    );
  }, [validSales, activeTab]);

  if (validSales.length === 0) {
    return null;
  }

  if (variant === "compact_strip") {
    const activeSale = validSales[stripIndex % validSales.length];
    if (!activeSale) return null;
    const cat = classifyLiveSaleCategory(activeSale);
    return (
      <section
        ref={sectionRef}
        aria-label="Hoạt động mua hàng trực tiếp"
        data-testid="store-livefeed-strip"
        onMouseEnter={() => setStripPaused(true)}
        onMouseLeave={() => setStripPaused(false)}
        onFocus={() => setStripPaused(true)}
        onBlur={() => setStripPaused(false)}
        className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/55 px-3 py-2 text-xs dark:border-emerald-500/30 dark:bg-emerald-500/10"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
            <Radio className="h-2.5 w-2.5" aria-hidden="true" />
            <span>LIVE</span>
          </span>
          <Link
            href={`/store/${encodeURIComponent(activeSale.product_slug.trim())}`}
            prefetch={false}
            className="flex min-w-0 items-center gap-1.5 truncate text-slate-800 hover:text-[var(--accent-primary)] dark:text-slate-100"
          >
            <strong className="shrink-0 font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
              {activeSale.masked_buyer}
            </strong>
            <span className="shrink-0 text-slate-500 dark:text-slate-400">
              vừa đặt{activeSale.quantity > 1 ? ` ×${activeSale.quantity}` : ""}
            </span>
            <span className="truncate font-semibold">
              {activeSale.product_name}
            </span>
          </Link>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden items-center gap-1 font-mono text-[10.5px] text-slate-500 tabular-nums sm:inline-flex dark:text-slate-400">
            <Clock className="h-3 w-3" aria-hidden="true" />
            <span>{formatRelativeDeliveredTime(activeSale.created_at, nowMs)}</span>
          </span>
          {cat === "robux_gift" ? (
            <Gift className="hidden h-3.5 w-3.5 text-sky-600 sm:block" aria-hidden="true" />
          ) : cat === "acc" ? (
            <KeyRound className="hidden h-3.5 w-3.5 text-amber-600 sm:block" aria-hidden="true" />
          ) : (
            <Swords className="hidden h-3.5 w-3.5 text-[var(--accent-primary)] sm:block" aria-hidden="true" />
          )}
          {showProofsLink && (
            <Link
              href="/proofs"
              className="hidden shrink-0 items-center gap-0.5 text-[11px] font-semibold text-[var(--accent-primary)] hover:underline md:inline-flex"
            >
              <span>Bằng chứng</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          )}
        </div>
      </section>
    );
  }

  const displayedItems = filteredSales.slice(0, expandedMobile ? 9 : 6);

  return (
    <section
      ref={sectionRef}
      aria-labelledby="recent-delivered-heading"
      data-testid="home-recent-sales-section"
      className="mx-auto max-w-7xl px-3 py-4 sm:px-6 sm:py-7"
    >
      <div className="vault-card relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-6">
        <span
          aria-hidden="true"
          className="home-shimmer-line pointer-events-none absolute inset-x-0 top-0 h-[2.5px]"
        />
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2.5 sm:mb-4">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 sm:text-xs">
              <span className="relative flex h-2 w-2 shrink-0">
                <span
                  aria-hidden="true"
                  className="home-beacon-ring absolute inset-0 rounded-full bg-emerald-400"
                />
                <span
                  aria-hidden="true"
                  className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500"
                />
              </span>
              <span>LiveFeed · Cập nhật trực tiếp</span>
            </p>
            <h2
              id="recent-delivered-heading"
              className="mt-0.5 text-sm font-bold tracking-tight text-slate-900 sm:text-xl"
            >
              Khách mua &amp; đơn vừa giao gần đây
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Lọc hoạt động theo loại dịch vụ"
              className="no-scrollbar flex items-center gap-1 overflow-x-auto"
            >
              {FILTER_TABS.map((tab) => {
                const count = tabCounts[tab.id];
                if (tab.id !== "all" && count === 0) return null;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex h-7.5 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition active:scale-[0.98] ${
                      active
                        ? "border-[var(--accent-primary)] bg-blue-50 text-[var(--accent-primary)] dark:bg-blue-500/20 dark:text-sky-200"
                        : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-300"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-[10px] opacity-75 tabular-nums">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {showProofsLink && (
              <Link
                href="/proofs"
                className="inline-flex h-7.5 shrink-0 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300"
              >
                <span>Xem bằng chứng</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>

        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 sm:gap-3">
          {displayedItems.map((sale, idx) => {
            const cat = classifyLiveSaleCategory(sale);
            const hideOnCollapsedMobile = !expandedMobile && idx >= 3;
            return (
              <li
                key={sale.order_id}
                className={hideOnCollapsedMobile ? "hidden sm:block" : undefined}
              >
                <Link
                  href={`/store/${encodeURIComponent(sale.product_slug.trim())}`}
                  prefetch={false}
                  className="home-card-lift group flex items-center justify-between gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 transition-colors hover:border-[var(--accent-primary)]/40 hover:bg-blue-50/40 dark:border-[#272D3D] dark:bg-[#111622] dark:hover:border-[#3B82F6]/50"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                        cat === "robux_gift"
                          ? "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300"
                          : cat === "acc"
                            ? "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                            : "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                      }`}
                    >
                      {cat === "robux_gift" ? (
                        <Gift className="h-4 w-4" aria-hidden="true" />
                      ) : cat === "acc" ? (
                        <KeyRound className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-mono text-[11px] font-bold text-slate-900 sm:text-xs">
                          {sale.masked_buyer}
                        </span>
                        {sale.quantity > 1 && (
                          <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-[var(--accent-primary)] tabular-nums">
                            ×{sale.quantity}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11px] font-medium text-slate-600 group-hover:text-[var(--accent-primary)] sm:text-xs">
                        {sale.product_name}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-0.5">
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-500 tabular-nums">
                      <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>
                        {formatRelativeDeliveredTime(sale.created_at, nowMs)}
                      </span>
                    </span>
                    <ArrowUpRight
                      className="h-3 w-3 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--accent-primary)]"
                      aria-hidden="true"
                    />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>

        {filteredSales.length > 3 && (
          <div className="mt-2.5 flex justify-center sm:hidden">
            <button
              type="button"
              onClick={() => setExpandedMobile((prev) => !prev)}
              className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3.5 text-[11px] font-semibold text-slate-700 hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-200"
            >
              {expandedMobile
                ? "Thu gọn"
                : `Xem thêm (${Math.min(filteredSales.length, 9) - 3} đơn gần đây)`}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

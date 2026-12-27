"use client";

import { CheckCircle2, Clock, ShoppingBag, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { formatRelativeDeliveredTime } from "@/components/store/RecentDeliveredFeed";
import type { RecentAnonymizedSale } from "@/lib/supabase/types";

export interface RecentSalesToastProps {
  sales: RecentAnonymizedSale[];
  enabled: boolean;
  offsetForAdminBar?: boolean;
}

const DISMISS_KEY = "hloi_recent_sales_dismissed_v1";

function hasOpenModalDialog(): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(
    document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]')
  );
}

export function RecentSalesToast({
  sales,
  enabled,
  offsetForAdminBar = false,
}: RecentSalesToastProps) {
  const [polledSales, setPolledSales] = useState<RecentAnonymizedSale[] | null>(
    null
  );
  const liveSales = polledSales ?? sales;
  const [dismissed, setDismissed] = useState(false);
  const [paused, setPaused] = useState(false);
  const [visibleIndex, setVisibleIndex] = useState<number | null>(null);
  const [suppressedByModal, setSuppressedByModal] = useState(false);

  useEffect(() => {
    if (!enabled || dismissed || liveSales.length === 0) return;

    // Skip background interval on <640px mobile viewports where toast is hidden via `hidden sm:flex`
    if (
      typeof window.matchMedia === "function" &&
      !window.matchMedia("(min-width: 640px)").matches
    ) {
      return;
    }

    try {
      if (window.sessionStorage.getItem(DISMISS_KEY) === "1") {
        return;
      }
    } catch {
      // Ignore storage access errors
    }

    const startTimer = window.setTimeout(() => {
      setSuppressedByModal(hasOpenModalDialog());
      setVisibleIndex(0);
    }, 2200);

    const cycleTimer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      if (paused) return;
      const modalOpen = hasOpenModalDialog();
      setSuppressedByModal(modalOpen);
      if (modalOpen) return;
      setVisibleIndex((prev) => {
        if (prev === null) return 0;
        return (prev + 1) % liveSales.length;
      });
    }, 11_000);

    const refreshTimer = window.setInterval(async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      try {
        const res = await fetch("/api/store/live-feed?limit=10", {
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          ok?: boolean;
          items?: RecentAnonymizedSale[];
        };
        if (json.ok && Array.isArray(json.items) && json.items.length > 0) {
          setPolledSales(json.items);
        }
      } catch {
        // Keep current feed
      }
    }, 60_000);

    return () => {
      window.clearTimeout(startTimer);
      window.clearInterval(cycleTimer);
      window.clearInterval(refreshTimer);
    };
  }, [enabled, dismissed, paused, liveSales.length]);

  const current =
    enabled &&
    !dismissed &&
    !suppressedByModal &&
    visibleIndex !== null &&
    liveSales.length > 0
      ? (liveSales[visibleIndex % liveSales.length] ?? null)
      : null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Ignore storage failures
    }
  };

  if (!current || visibleIndex === null) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Thông báo đơn hàng mới"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`fixed left-4 z-30 hidden sm:block print:hidden ${
        offsetForAdminBar
          ? "bottom-[7.5rem] lg:bottom-16"
          : "bottom-[4.35rem] lg:bottom-4"
      }`}
    >
      <aside
        key={`recent-sale-${visibleIndex}-${current.product_slug ?? current.product_name}`}
        aria-live="polite"
        data-testid="live-sales-toast"
        className="flex max-w-xs items-center gap-3 rounded-2xl border border-slate-200/95 bg-[var(--bg-secondary)]/95 px-3.5 py-2.5 text-xs shadow-lg backdrop-blur-md transition-[opacity,transform] duration-200 dark:border-[#2A364F] dark:bg-[#141B2B]/95"
      >
        <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-500/15 text-emerald-700 dark:border-emerald-500/35 dark:text-emerald-300">
          <ShoppingBag className="h-4 w-4" aria-hidden="true" />
          <CheckCircle2
            className="absolute -right-1 -bottom-1 h-3.5 w-3.5 rounded-full bg-white text-emerald-600 dark:bg-[#141B2B]"
            aria-hidden="true"
          />
        </span>

        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 truncate font-semibold text-slate-900 dark:text-white">
            <span className="truncate font-mono text-emerald-700 dark:text-emerald-300">
              {current.masked_buyer}
            </span>
            <span className="shrink-0 text-[11px] font-normal text-slate-500 dark:text-slate-400">
              vừa mua ×{current.quantity}
            </span>
          </p>
          {current.product_slug ? (
            <Link
              href={`/store/${encodeURIComponent(current.product_slug)}`}
              prefetch={false}
              className="block truncate text-[11px] font-medium text-[var(--accent-text)] hover:underline"
            >
              {current.product_name}
            </Link>
          ) : (
            <p className="truncate text-[11px] text-slate-600 dark:text-slate-300">
              {current.product_name}
            </p>
          )}
          <p className="mt-0.5 inline-flex items-center gap-1 font-mono text-[10px] text-slate-400 tabular-nums">
            <Clock className="h-2.5 w-2.5" aria-hidden="true" />
            <span>{formatRelativeDeliveredTime(current.created_at)}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Ẩn thông báo mua hàng"
          className="-my-1 -mr-1.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100/80 hover:text-slate-900 active:scale-[0.97] sm:h-9 sm:w-9 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </aside>
    </div>
  );
}

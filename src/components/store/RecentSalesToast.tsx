"use client";

import { ShoppingBag, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { RecentAnonymizedSale } from "@/lib/supabase/types";

export interface RecentSalesToastProps {
  sales: RecentAnonymizedSale[];
  enabled: boolean;
  offsetForAdminBar?: boolean;
}

const DISMISS_KEY = "hloi_recent_sales_dismissed_v1";

export function RecentSalesToast({
  sales,
  enabled,
  offsetForAdminBar = false,
}: RecentSalesToastProps) {
  const [dismissed, setDismissed] = useState(false);
  const [visibleIndex, setVisibleIndex] = useState<number | null>(null);

  useEffect(() => {
    if (!enabled || dismissed || sales.length === 0) return;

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
      setVisibleIndex(0);
    }, 1800);

    const cycleTimer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      setVisibleIndex((prev) => {
        if (prev === null) return 0;
        return (prev + 1) % sales.length;
      });
    }, 12_000);

    return () => {
      window.clearTimeout(startTimer);
      window.clearInterval(cycleTimer);
    };
  }, [enabled, dismissed, sales.length]);

  const current =
    enabled && !dismissed && visibleIndex !== null && sales.length > 0
      ? (sales[visibleIndex] ?? null)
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
    <aside
      key={`recent-sale-${visibleIndex}-${current.product_slug ?? current.product_name}`}
      aria-live="polite"
      aria-label="Đơn hàng gần đây"
      className={`fixed left-4 z-30 hidden max-w-xs items-center gap-3 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] px-3.5 py-2.5 text-xs shadow-lg transition-opacity duration-200 sm:flex print:hidden ${
        offsetForAdminBar
          ? "bottom-[7.5rem] lg:bottom-16"
          : "bottom-[4.35rem] lg:bottom-4"
      }`}
    >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-500/15 text-emerald-700">
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
          </span>

          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-slate-900">
              <span className="font-mono text-emerald-700">
                {current.masked_buyer}
              </span>{" "}
              vừa mua x{current.quantity}
            </p>
            {current.product_slug ? (
              <Link
                href={`/store/${encodeURIComponent(current.product_slug)}`}
                prefetch={false}
                className="block truncate text-[11px] text-[var(--accent-text)] hover:underline"
              >
                {current.product_name}
              </Link>
            ) : (
              <p className="truncate text-[11px] text-slate-600">
                {current.product_name}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Ẩn thông báo mua hàng"
            className="-my-1 -mr-1.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100/80 hover:text-slate-900 active:scale-[0.97] sm:h-9 sm:w-9"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </aside>
  );
}

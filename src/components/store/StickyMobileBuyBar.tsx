"use client";

import { ShoppingBag } from "lucide-react";
import { useEffect, useState } from "react";
import { SaveProductButton } from "@/components/store/SaveProductButton";
import type { ProductMode } from "@/lib/supabase/types";

export interface StickyMobileBuyBarProps {
  targetElementId: string;
  productId: string;
  productSlug: string;
  productName: string;
  displayPrice: number;
  productMode: ProductMode;
  badgeText: string | null;
  isAvailable: boolean;
  ctaLabel: string;
}

export function StickyMobileBuyBar({
  targetElementId,
  productId,
  productSlug,
  productName,
  displayPrice,
  productMode,
  badgeText,
  isAvailable,
  ctaLabel,
}: StickyMobileBuyBarProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const target = document.getElementById(targetElementId);
    if (!target || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        const scrolledPast =
          !entry.isIntersecting && entry.boundingClientRect.top < 0;
        setVisible(scrolledPast);
      },
      { threshold: 0 }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [targetElementId]);

  if (!visible) {
    return null;
  }

  const handleQuickTrigger = () => {
    const container = document.getElementById(targetElementId);
    const primaryBtn = container?.querySelector<HTMLButtonElement>(
      "button:not([disabled])"
    );
    if (primaryBtn) {
      primaryBtn.click();
      return;
    }
    container?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <div
      data-testid="sticky-mobile-buy-bar"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-white/15 bg-[var(--bg-secondary)]/95 px-3.5 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-2xl backdrop-blur-md print:hidden sm:hidden"
    >
      <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-zinc-200">
            {productName}
          </p>
          <p className="font-mono text-sm font-bold text-white tabular-nums">
            {displayPrice.toLocaleString("vi-VN")} ₫
          </p>
        </div>

        {isAvailable ? (
          <button
            type="button"
            onClick={handleQuickTrigger}
            aria-label={`${ctaLabel} ${productName}`}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-4 text-xs font-semibold text-white transition hover:opacity-95"
          >
            <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{ctaLabel}</span>
          </button>
        ) : (
          <SaveProductButton
            variant="pill"
            product={{
              id: productId,
              slug: productSlug,
              name: productName,
              price: displayPrice,
              product_mode: productMode,
              badge_text: badgeText,
            }}
          />
        )}
      </div>
    </div>
  );
}

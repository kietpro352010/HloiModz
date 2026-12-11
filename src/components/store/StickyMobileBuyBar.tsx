"use client";

import { ShoppingBag } from "lucide-react";
import { useEffect, useState } from "react";
import { FLASH_SALE_EXPIRED_EVENT } from "@/components/store/FlashSaleCountdown";
import {
  PDP_QUANTITY_CHANGE_EVENT,
  PURCHASE_MODAL_OPEN_EVENT,
} from "@/components/store/PurchaseModal";
import { SaveProductButton } from "@/components/store/SaveProductButton";
import type { ProductMode, VolumeTierConfig } from "@/lib/supabase/types";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";

export interface StickyMobileBuyBarProps {
  targetElementId: string;
  productId: string;
  productSlug: string;
  productName: string;
  displayPrice: number;
  basePrice?: number;
  flashSalePrice?: number | null;
  flashSaleEndsAt?: string | null;
  volumeTiers?: VolumeTierConfig[];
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
  basePrice,
  flashSalePrice = null,
  flashSaleEndsAt = null,
  volumeTiers = [],
  productMode,
  badgeText,
  isAvailable,
  ctaLabel,
}: StickyMobileBuyBarProps) {
  const [visible, setVisible] = useState(false);
  const [clientNowMs, setClientNowMs] = useState<number | null>(null);
  const [selectedQty, setSelectedQty] = useState(1);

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

  useEffect(() => {
    const handleQtyChange = (event: Event) => {
      const custom = event as CustomEvent<{
        productId?: string;
        quantity?: number;
      }>;
      if (custom.detail?.productId !== productId) return;
      if (
        typeof custom.detail.quantity === "number" &&
        Number.isFinite(custom.detail.quantity) &&
        custom.detail.quantity >= 1
      ) {
        setSelectedQty(custom.detail.quantity);
      }
    };
    window.addEventListener(PDP_QUANTITY_CHANGE_EVENT, handleQtyChange);
    return () => {
      window.removeEventListener(PDP_QUANTITY_CHANGE_EVENT, handleQtyChange);
    };
  }, [productId]);

  useEffect(() => {
    if (typeof basePrice !== "number") return;
    const initTimer = window.setTimeout(() => {
      setClientNowMs(Date.now());
    }, 0);

    let expireTimer: number | null = null;
    if (flashSaleEndsAt) {
      const endMs = Date.parse(flashSaleEndsAt);
      if (!Number.isNaN(endMs)) {
        const delay = Math.max(0, endMs - Date.now()) + 60;
        if (delay <= 86_400_000) {
          expireTimer = window.setTimeout(() => {
            setClientNowMs(Date.now());
          }, delay);
        }
      }
    }

    const handleExpiredEvent = (event: Event) => {
      const custom = event as CustomEvent<{ productId?: string | null }>;
      if (!custom.detail?.productId || custom.detail.productId === productId) {
        setClientNowMs(Date.now());
      }
    };

    window.addEventListener(FLASH_SALE_EXPIRED_EVENT, handleExpiredEvent);
    return () => {
      window.clearTimeout(initTimer);
      if (expireTimer !== null) window.clearTimeout(expireTimer);
      window.removeEventListener(FLASH_SALE_EXPIRED_EVENT, handleExpiredEvent);
    };
  }, [basePrice, flashSaleEndsAt, productId]);

  if (!visible) {
    return null;
  }

  const effectiveUnitPrice =
    typeof basePrice === "number"
      ? resolveEffectiveUnitPriceClient(
          {
            price: basePrice,
            flash_sale_price: flashSalePrice,
            flash_sale_ends_at: flashSaleEndsAt,
            volume_tiers: volumeTiers,
          },
          selectedQty,
          clientNowMs ?? undefined
        ).unitPrice
      : displayPrice;

  const totalPrice = effectiveUnitPrice * selectedQty;

  const handleQuickTrigger = () => {
    if (selectedQty > 1 && typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent(PURCHASE_MODAL_OPEN_EVENT, {
          detail: { productId, quantity: selectedQty },
        })
      );
      return;
    }
    const container = document.getElementById(targetElementId);
    const primaryBtn = container?.querySelector<HTMLButtonElement>(
      "button:not([disabled])"
    );
    if (primaryBtn) {
      primaryBtn.click();
      return;
    }
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    container?.scrollIntoView({
      behavior: prefersReduced ? "auto" : "smooth",
      block: "center",
    });
  };

  const buttonLabel =
    selectedQty > 1 ? `${ctaLabel} · x${selectedQty}` : ctaLabel;

  return (
    <div
      data-testid="sticky-mobile-buy-bar"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-specular,rgba(255,255,255,0.16))] bg-[var(--bg-secondary)]/92 px-3.5 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-[0_-12px_32px_rgba(0,0,0,0.68),inset_0_1px_0_0_rgba(255,255,255,0.08)] backdrop-blur-xl print:hidden sm:hidden"
    >
      <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-slate-800">
            {productName}
          </p>
          <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
            {selectedQty > 1
              ? `${totalPrice.toLocaleString("vi-VN")} ₫ (x${selectedQty})`
              : `${effectiveUnitPrice.toLocaleString("vi-VN")} ₫`}
          </p>
        </div>

        {isAvailable ? (
          <button
            type="button"
            onClick={handleQuickTrigger}
            aria-label={`${buttonLabel} ${productName}`}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-4 text-xs font-semibold text-white transition hover:opacity-95 active:scale-[0.97]"
          >
            <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{buttonLabel}</span>
          </button>
        ) : (
          <SaveProductButton
            variant="pill"
            product={{
              id: productId,
              slug: productSlug,
              name: productName,
              price: effectiveUnitPrice,
              product_mode: productMode,
              badge_text: badgeText,
            }}
          />
        )}
      </div>
    </div>
  );
}

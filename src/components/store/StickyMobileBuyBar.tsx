"use client";

import { ArrowRight, Check, LifeBuoy, ShoppingBag, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { FLASH_SALE_EXPIRED_EVENT } from "@/components/store/FlashSaleCountdown";
import { useOptionalPdpVariant } from "@/components/store/PdpVariantContext";
import { formatCleanVariantLabel } from "@/components/store/ProductVariantPicker";
import {
  PDP_QUANTITY_CHANGE_EVENT,
  PURCHASE_MODAL_OPEN_EVENT,
} from "@/components/store/PurchaseModal";
import { dispatchToast } from "@/components/shared/ToastProvider";
import { addToCart, type AddToCartInput } from "@/lib/store/cart";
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
  isSoldAccount?: boolean;
  similarHref?: string;
  ctaLabel: string;
  cartItem?: Omit<AddToCartInput, "quantity"> | null;
}

export function StickyMobileBuyBar({
  targetElementId,
  productId: propProductId,
  productName: propProductName,
  displayPrice: propDisplayPrice,
  basePrice: propBasePrice,
  flashSalePrice: propFlashSalePrice = null,
  flashSaleEndsAt: propFlashSaleEndsAt = null,
  volumeTiers: propVolumeTiers = [],
  isAvailable: propIsAvailable,
  isSoldAccount: propIsSoldAccount = false,
  similarHref = "/store?service=acc",
  ctaLabel: propCtaLabel,
  cartItem: propCartItem = null,
}: StickyMobileBuyBarProps) {
  const pdpCtx = useOptionalPdpVariant();
  const activeV = pdpCtx?.activeVariant ?? null;

  const productId = activeV ? activeV.id : propProductId;
  const productName = activeV
    ? activeV.variantLabel?.trim()
      ? formatCleanVariantLabel(activeV.variantLabel.trim())
      : activeV.name
    : propProductName;
  const displayPrice = activeV ? activeV.effectiveBasePrice : propDisplayPrice;
  const basePrice = activeV ? activeV.price : propBasePrice;
  const flashSalePrice = activeV ? activeV.flashSalePrice : propFlashSalePrice;
  const flashSaleEndsAt = activeV
    ? activeV.flashSaleEndsAt
    : propFlashSaleEndsAt;
  const volumeTiers = activeV ? activeV.volumeTiers : propVolumeTiers;
  const isAvailable = activeV ? activeV.isAvailable : propIsAvailable;
  const isSoldAccount = activeV
    ? activeV.gameServiceType === "account" &&
      !activeV.isMaintenance &&
      activeV.isOnSale
    : propIsSoldAccount;
  const ctaLabel = activeV ? activeV.ctaLabel : propCtaLabel;
  const cartItem = activeV ? activeV.cartItem : propCartItem;

  const [visible, setVisible] = useState(true);
  const [clientNowMs, setClientNowMs] = useState<number | null>(null);
  const [selectedQty, setSelectedQty] = useState(1);
  const [prevProductId, setPrevProductId] = useState(productId);
  if (prevProductId !== productId) {
    setPrevProductId(productId);
    setSelectedQty(1);
  }
  const [justAddedCart, setJustAddedCart] = useState(false);

  useEffect(() => {
    const target = document.getElementById(targetElementId);
    if (!target || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        // Show sticky mobile buy bar whenever the primary CTA block is outside the viewport
        // (both BEFORE scrolling down to it while browsing variants AND AFTER scrolling past it)
        setVisible(!entry.isIntersecting);
      },
      { rootMargin: "-52px 0px -64px 0px", threshold: 0 }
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

  if (!visible || pdpCtx?.isMultiComboMode) {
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
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent(PURCHASE_MODAL_OPEN_EVENT, {
        detail: { productId, quantity: selectedQty },
      })
    );
  };

  const handleQuickAddCart = () => {
    if (!cartItem) return;
    const res = addToCart({
      ...cartItem,
      quantity: selectedQty,
    });
    if (!res.ok) {
      dispatchToast({
        title: "Không thể thêm vào giỏ",
        description: res.error,
        tone: "error",
      });
      return;
    }
    setJustAddedCart(true);
    dispatchToast({
      title: `Đã thêm x${selectedQty} vào giỏ`,
      description: productName,
      tone: "success",
    });
    window.setTimeout(() => setJustAddedCart(false), 1600);
  };

  const buttonLabel =
    selectedQty > 1 ? `${ctaLabel} · x${selectedQty}` : ctaLabel;

  return (
    <div
      data-testid="sticky-mobile-buy-bar"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 bg-white/95 px-3.5 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgba(15,23,42,0.08)] backdrop-blur-xl dark:border-[var(--border-specular,rgba(255,255,255,0.16))] dark:bg-[#111622]/95 dark:shadow-[0_-12px_32px_rgba(0,0,0,0.68),inset_0_1px_0_0_rgba(255,255,255,0.08)] print:hidden sm:hidden"
    >
      <div className="mx-auto flex max-w-lg items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
            {productName}
          </p>
          <p className="font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-white">
            {!isAvailable && isSoldAccount
              ? "Đã bán"
              : selectedQty > 1
                ? `${totalPrice.toLocaleString("vi-VN")} ₫ (x${selectedQty})`
                : `${effectiveUnitPrice.toLocaleString("vi-VN")} ₫`}
          </p>
        </div>

        {isAvailable ? (
          <div className="flex shrink-0 items-center gap-1.5">
            {cartItem && (
              <button
                type="button"
                data-testid="sticky-mobile-add-cart"
                onClick={handleQuickAddCart}
                aria-label={`Thêm x${selectedQty} ${productName} vào giỏ hàng`}
                className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition active:scale-[0.97] ${
                  justAddedCart
                    ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-300"
                    : "border-slate-200 bg-white text-slate-700 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#161F33] dark:text-slate-100"
                }`}
              >
                {justAddedCart ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={handleQuickTrigger}
              aria-label={`${buttonLabel} ${productName}`}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-4 text-xs font-semibold text-white transition hover:opacity-95 active:scale-[0.97]"
            >
              <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{buttonLabel}</span>
            </button>
          </div>
        ) : isSoldAccount ? (
          <Link
            href={similarHref}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3.5 text-xs font-semibold text-white transition hover:opacity-95"
          >
            <span>Xem Acc khác</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        ) : (
          <Link
            href="/support"
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-[var(--accent-primary)]"
          >
            <LifeBuoy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Liên hệ hỗ trợ</span>
          </Link>
        )}
      </div>
    </div>
  );
}

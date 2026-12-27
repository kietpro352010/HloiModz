"use client";

import { Flame } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useOptionalPdpVariant } from "@/components/store/PdpVariantContext";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";

export const FLASH_SALE_EXPIRED_EVENT = "hloi:flash-sale-expired";

export interface FlashSaleCountdownProps {
  basePrice: number;
  flashSalePrice: number | null;
  flashSaleEndsAt: string | null;
  compact?: boolean;
  productId?: string;
  onExpire?: () => void;
}

function formatRemainingTime(msRemaining: number): string {
  const totalSeconds = Math.max(0, Math.floor(msRemaining / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");

  return days > 0 ? `${days}d ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;
}

export function FlashSaleCountdown({
  basePrice,
  flashSalePrice,
  flashSaleEndsAt,
  compact = false,
  productId,
  onExpire,
}: FlashSaleCountdownProps) {
  const [nowMs, setNowMs] = useState<number | null>(null);
  const expiredNotifiedRef = useRef(false);
  const onExpireRef = useRef(onExpire);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  const endMs =
    flashSaleEndsAt && flashSaleEndsAt.trim() !== ""
      ? Date.parse(flashSaleEndsAt)
      : null;

  useEffect(() => {
    expiredNotifiedRef.current = false;
  }, [flashSaleEndsAt]);

  useEffect(() => {
    if (endMs === null || Number.isNaN(endMs)) {
      return;
    }

    let interval: number | null = null;
    const stopInterval = () => {
      if (interval !== null) {
        window.clearInterval(interval);
        interval = null;
      }
    };

    const tick = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const current = Date.now();
      setNowMs(current);
      if (endMs <= current) {
        stopInterval();
        if (!expiredNotifiedRef.current) {
          expiredNotifiedRef.current = true;
          onExpireRef.current?.();
          if (typeof window !== "undefined") {
            window.dispatchEvent(
              new CustomEvent(FLASH_SALE_EXPIRED_EVENT, {
                detail: { productId: productId ?? null },
              })
            );
          }
        }
      }
    };

    const initTimer = window.setTimeout(() => {
      tick();
      if (!expiredNotifiedRef.current) {
        interval = window.setInterval(tick, 1000);
      }
    }, 0);

    const onVisibility = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        tick();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearTimeout(initTimer);
      stopInterval();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [endMs, productId]);

  if (
    typeof flashSalePrice !== "number" ||
    flashSalePrice < 0 ||
    flashSalePrice >= basePrice
  ) {
    return null;
  }

  if (endMs !== null && Number.isNaN(endMs)) {
    return null;
  }

  if (endMs !== null && nowMs !== null && endMs <= nowMs) {
    return null;
  }

  const remainingLabel =
    endMs !== null && nowMs !== null
      ? formatRemainingTime(endMs - nowMs)
      : endMs !== null
        ? "Đang diễn ra"
        : "Số lượng có hạn";

  const savePercent = Math.round(
    ((basePrice - flashSalePrice) / basePrice) * 100
  );

  if (compact) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-orange-400/40 bg-orange-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-orange-700 tabular-nums">
        <Flame className="h-3 w-3 text-orange-400" aria-hidden="true" />
        <span>-{savePercent}%</span>
      </span>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-500/40 bg-gradient-to-r from-orange-500/15 via-rose-500/10 to-transparent px-3.5 py-2.5 text-xs">
      <div className="flex items-center gap-2 font-semibold text-orange-700">
        <Flame className="h-4 w-4 shrink-0 text-orange-400" aria-hidden="true" />
        <span>FLASH SALE · Giảm ngay {savePercent}%</span>
      </div>
      <span className="rounded-lg border border-orange-400/35 bg-[var(--bg-primary)]/85 px-2.5 py-1 font-mono text-[11px] font-bold text-orange-700 tabular-nums">
        {endMs !== null ? `Còn ${remainingLabel}` : remainingLabel}
      </span>
    </div>
  );
}

export interface ProductDetailPriceHeaderProps {
  productId: string;
  basePrice: number;
  originalPrice: number | null;
  flashSalePrice: number | null;
  flashSaleEndsAt: string | null;
  initialDisplayPrice: number;
  initialIsFlashSale: boolean;
  soldCount: number;
}

export function ProductDetailPriceHeader({
  productId: propProductId,
  basePrice: propBasePrice,
  originalPrice: propOriginalPrice,
  flashSalePrice: propFlashSalePrice,
  flashSaleEndsAt: propFlashSaleEndsAt,
  initialDisplayPrice: propInitialDisplayPrice,
  initialIsFlashSale: propInitialIsFlashSale,
  soldCount: propSoldCount,
}: ProductDetailPriceHeaderProps) {
  const pdpCtx = useOptionalPdpVariant();
  const activeV = pdpCtx?.activeVariant ?? null;

  const productId = activeV ? activeV.id : propProductId;
  const basePrice = activeV ? activeV.price : propBasePrice;
  const originalPrice = activeV ? activeV.originalPrice : propOriginalPrice;
  const flashSalePrice = activeV ? activeV.flashSalePrice : propFlashSalePrice;
  const flashSaleEndsAt = activeV ? activeV.flashSaleEndsAt : propFlashSaleEndsAt;
  const initialDisplayPrice = activeV
    ? activeV.effectiveBasePrice
    : propInitialDisplayPrice;
  const initialIsFlashSale = activeV
    ? activeV.isFlashSaleActive
    : propInitialIsFlashSale;
  const soldCount = activeV ? activeV.soldCount : propSoldCount;

  const [clientNowMs, setClientNowMs] = useState<number | null>(null);

  const refreshClock = useCallback(() => {
    setClientNowMs(Date.now());
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setClientNowMs(Date.now());
    }, 0);
    return () => window.clearTimeout(timer);
  }, [flashSaleEndsAt, flashSalePrice]);

  const resolved =
    clientNowMs !== null
      ? resolveEffectiveUnitPriceClient(
          {
            price: basePrice,
            flash_sale_price: flashSalePrice,
            flash_sale_ends_at: flashSaleEndsAt,
            volume_tiers: [],
          },
          1,
          clientNowMs
        )
      : {
          unitPrice: initialDisplayPrice,
          isFlashSaleActive: initialIsFlashSale,
        };

  const displayPrice = resolved.unitPrice;
  const isFlashSaleActive = resolved.isFlashSaleActive;
  const strikePrice = isFlashSaleActive
    ? basePrice
    : typeof originalPrice === "number" && originalPrice > displayPrice
      ? originalPrice
      : null;

  return (
    <>
      {isFlashSaleActive && (
        <FlashSaleCountdown
          productId={productId}
          basePrice={basePrice}
          flashSalePrice={flashSalePrice}
          flashSaleEndsAt={flashSaleEndsAt}
          onExpire={refreshClock}
        />
      )}

      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500">
            {isFlashSaleActive ? "Giá Flash Sale" : "Giá bán"}
          </p>
          <div className="mt-1 flex items-baseline gap-2.5">
            <span className="font-mono text-2xl font-bold text-[var(--text-primary)] tabular-nums">
              {displayPrice.toLocaleString("vi-VN")} ₫
            </span>
            {strikePrice !== null && strikePrice > displayPrice && (
              <span className="font-mono text-sm text-slate-500 line-through tabular-nums">
                {strikePrice.toLocaleString("vi-VN")} ₫
              </span>
            )}
          </div>
        </div>

        {soldCount > 0 && (
          <div className="text-right">
            <p className="text-xs text-slate-500">Đã giao</p>
            <p className="mt-1 font-mono text-sm font-semibold text-slate-800 tabular-nums">
              {soldCount} lượt
            </p>
          </div>
        )}
      </div>
    </>
  );
}

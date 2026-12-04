"use client";

import { Flame } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export interface FlashSaleCountdownProps {
  basePrice: number;
  flashSalePrice: number | null;
  flashSaleEndsAt: string | null;
  compact?: boolean;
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
  onExpire,
}: FlashSaleCountdownProps) {
  const [nowMs, setNowMs] = useState<number | null>(null);
  const expiredNotifiedRef = useRef(false);

  const endMs =
    flashSaleEndsAt && flashSaleEndsAt.trim() !== ""
      ? Date.parse(flashSaleEndsAt)
      : null;

  useEffect(() => {
    expiredNotifiedRef.current = false;
  }, [flashSaleEndsAt]);

  useEffect(() => {
    const tick = () => {
      const current = Date.now();
      setNowMs(current);
      if (
        endMs !== null &&
        !Number.isNaN(endMs) &&
        endMs <= current &&
        !expiredNotifiedRef.current
      ) {
        expiredNotifiedRef.current = true;
        onExpire?.();
      }
    };
    const initTimer = window.setTimeout(tick, 0);
    const interval = window.setInterval(tick, 1000);

    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, [endMs, onExpire]);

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

  const savePercent = Math.round(((basePrice - flashSalePrice) / basePrice) * 100);

  if (compact) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-orange-400/40 bg-orange-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-orange-200 tabular-nums">
        <Flame className="h-3 w-3 text-orange-400" aria-hidden="true" />
        <span>-{savePercent}%</span>
      </span>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-500/40 bg-gradient-to-r from-orange-500/15 via-rose-500/10 to-transparent px-3.5 py-2.5 text-xs">
      <div className="flex items-center gap-2 font-semibold text-orange-200">
        <Flame className="h-4 w-4 shrink-0 text-orange-400" aria-hidden="true" />
        <span>FLASH SALE · Giảm ngay {savePercent}%</span>
      </div>
      <span className="rounded-lg border border-orange-400/35 bg-[var(--bg-primary)]/85 px-2.5 py-1 font-mono text-[11px] font-bold text-orange-200 tabular-nums">
        {endMs !== null ? `Còn ${remainingLabel}` : remainingLabel}
      </span>
    </div>
  );
}

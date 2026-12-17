"use client";

import { useEffect, useState } from "react";
import { subscribeWalletBalanceSync } from "@/lib/events/store-sync";
import { useCartItemCount } from "@/lib/store/cart";

export interface LiveWalletBalanceProps {
  initialBalance: number;
  className?: string;
}

/**
 * Tiny client island so server-rendered mobile/header balance indicators stay
 * synchronized in real time across tabs & modals without hydrating whole layouts.
 */
export function LiveWalletBalance({
  initialBalance,
  className = "",
}: LiveWalletBalanceProps) {
  const [override, setOverride] = useState<{
    base: number;
    value: number;
  } | null>(null);

  const liveBalance =
    override && override.base === initialBalance
      ? override.value
      : initialBalance;

  useEffect(() => {
    return subscribeWalletBalanceSync((payload) => {
      if (typeof payload.balance === "number") {
        setOverride({ base: initialBalance, value: payload.balance });
      }
    });
  }, [initialBalance]);

  return (
    <span className={`font-mono tabular-nums ${className}`.trim()}>
      {liveBalance.toLocaleString("vi-VN")} ₫
    </span>
  );
}

/**
 * Tiny client island for server-rendered mobile nav drawers so the cart badge
 * stays live without forcing parent layouts to become Client Components.
 */
export function LiveCartCountBadge() {
  const count = useCartItemCount();
  if (count <= 0) return null;
  return (
    <span className="rounded-full bg-[var(--accent-solid)] px-2 py-0.5 font-mono text-[11px] font-bold text-white tabular-nums">
      {count > 99 ? "99+" : count}
    </span>
  );
}

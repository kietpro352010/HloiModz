"use client";

import { Check, ShoppingCart } from "lucide-react";
import { useState } from "react";
import { addToCart, type AddToCartInput } from "@/lib/store/cart";

export interface AddToCartButtonProps {
  item: Omit<AddToCartInput, "quantity">;
  quantity?: number;
  disabled?: boolean;
  variant?: "icon" | "button";
  className?: string;
}

export function AddToCartButton({
  item,
  quantity = 1,
  disabled = false,
  variant = "button",
  className = "",
}: AddToCartButtonProps) {
  const [feedback, setFeedback] = useState<
    "idle" | "added" | "cart_full" | "out_of_stock" | "max_qty"
  >("idle");

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (variant === "icon") {
      e.preventDefault();
      e.stopPropagation();
    }
    if (disabled) return;

    const res = addToCart({
      ...item,
      quantity,
    });
    setFeedback(res.ok ? "added" : (res.reason ?? "cart_full"));
    window.setTimeout(() => {
      setFeedback("idle");
    }, 1600);
  };

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={handleClick}
        disabled={disabled}
        title={
          feedback === "added"
            ? "Đã thêm vào giỏ hàng"
            : feedback === "out_of_stock"
              ? "Đã đạt giới hạn key còn lại trong kho"
              : feedback === "max_qty"
                ? "Mỗi sản phẩm tối đa 10 đơn vị"
                : feedback === "cart_full"
                  ? "Giỏ hàng đã đầy (tối đa 10 mặt hàng)"
                  : "Thêm vào giỏ hàng"
        }
        aria-label="Thêm vào giỏ hàng"
        className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border transition sm:h-9 sm:w-9 disabled:cursor-not-allowed disabled:opacity-45 ${
          feedback === "added"
            ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
            : feedback !== "idle"
              ? "border-rose-400/50 bg-rose-500/15 text-rose-200"
              : "border-white/10 bg-[var(--bg-primary)] text-slate-200 hover:border-[var(--accent-primary)]/60 hover:text-white"
        } ${className}`}
      >
        {feedback === "added" ? (
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled}
      className={`inline-flex h-11 shrink-0 whitespace-nowrap items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
        feedback === "added"
          ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
          : feedback !== "idle"
            ? "border-rose-400/60 bg-rose-500/15 text-rose-200"
            : "border-white/15 bg-[var(--bg-primary)] text-slate-100 hover:border-[var(--accent-primary)]/60 hover:text-white"
      } ${className}`}
    >
      {feedback === "added" ? (
        <>
          <Check className="h-4 w-4 text-emerald-300" aria-hidden="true" />
          <span>Đã thêm vào giỏ</span>
        </>
      ) : feedback === "out_of_stock" ? (
        <span>Đã đạt giới hạn kho</span>
      ) : feedback === "max_qty" ? (
        <span>Tối đa 10 đơn vị</span>
      ) : feedback === "cart_full" ? (
        <span>Giỏ đầy (tối đa 10 món)</span>
      ) : (
        <>
          <ShoppingCart className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
          <span>Thêm vào giỏ</span>
        </>
      )}
    </button>
  );
}

"use client";

import { Check, ShoppingCart } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { TactileCopyIcon } from "@/components/motion/MotionPrimitives";
import { dispatchToast } from "@/components/shared/ToastProvider";
import {
  PDP_MANUAL_NOTE_CHANGE_EVENT,
  PDP_QUANTITY_CHANGE_EVENT,
} from "@/components/store/PurchaseModal";
import { addToCart, type AddToCartInput } from "@/lib/store/cart";

export interface AddToCartButtonProps {
  item: Omit<AddToCartInput, "quantity">;
  quantity?: number;
  disabled?: boolean;
  variant?: "icon" | "button";
  className?: string;
  syncWithPdpQuantity?: boolean;
}

export function AddToCartButton({
  item,
  quantity = 1,
  disabled = false,
  variant = "button",
  className = "",
  syncWithPdpQuantity = false,
}: AddToCartButtonProps) {
  const [syncedQuantity, setSyncedQuantity] = useState<number | null>(null);
  const [syncedCustomerNote, setSyncedCustomerNote] = useState<string>("");
  const [feedback, setFeedback] = useState<
    "idle" | "added" | "cart_full" | "out_of_stock" | "max_qty"
  >("idle");
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!syncWithPdpQuantity) return;
    const handleQtySync = (event: Event) => {
      const custom = event as CustomEvent<{
        productId?: string;
        quantity?: number;
      }>;
      if (custom.detail?.productId !== item.productId) return;
      if (
        typeof custom.detail.quantity === "number" &&
        Number.isFinite(custom.detail.quantity) &&
        custom.detail.quantity >= 1
      ) {
        setSyncedQuantity(custom.detail.quantity);
      }
    };
    const handleManualNoteSync = (event: Event) => {
      const custom = event as CustomEvent<{
        productId?: string;
        customerNote?: string;
      }>;
      if (custom.detail?.productId !== item.productId) return;
      if (typeof custom.detail.customerNote === "string") {
        setSyncedCustomerNote(custom.detail.customerNote.slice(0, 500));
      }
    };
    window.addEventListener(PDP_QUANTITY_CHANGE_EVENT, handleQtySync);
    window.addEventListener(PDP_MANUAL_NOTE_CHANGE_EVENT, handleManualNoteSync);
    return () => {
      window.removeEventListener(PDP_QUANTITY_CHANGE_EVENT, handleQtySync);
      window.removeEventListener(
        PDP_MANUAL_NOTE_CHANGE_EVENT,
        handleManualNoteSync
      );
    };
  }, [syncWithPdpQuantity, item.productId]);

  const effectiveQuantity =
    syncWithPdpQuantity && syncedQuantity !== null ? syncedQuantity : quantity;

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (variant === "icon") {
      e.preventDefault();
      e.stopPropagation();
    }
    if (disabled) return;

    const res = addToCart({
      ...item,
      quantity: effectiveQuantity,
      ...(syncWithPdpQuantity && syncedCustomerNote.trim().length > 0
        ? { customerNote: syncedCustomerNote }
        : {}),
    });
    const nextState = res.ok ? "added" : (res.reason ?? "cart_full");
    setFeedback(nextState);

    if (res.ok) {
      dispatchToast({
        title:
          effectiveQuantity > 1
            ? `Đã thêm x${effectiveQuantity} vào giỏ hàng`
            : "Đã thêm sản phẩm vào giỏ hàng",
        description: item.name,
        tone: "success",
        actionLabel: "Xem giỏ →",
        actionHref: "/cart",
      });
    } else {
      dispatchToast({
        title:
          nextState === "out_of_stock"
            ? "Đã đạt giới hạn tồn kho khả dụng"
            : nextState === "max_qty"
              ? "Mỗi sản phẩm tối đa 10 đơn vị"
              : "Giỏ hàng đã đầy (tối đa 10 mặt hàng)",
        description: item.name,
        tone: "error",
        actionLabel: "Xem giỏ →",
        actionHref: "/cart",
      });
    }

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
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
        className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border transition active:scale-[0.97] sm:h-9 sm:w-9 disabled:cursor-not-allowed disabled:opacity-45 ${
          feedback === "added"
            ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
            : feedback !== "idle"
              ? "border-rose-400/50 bg-rose-500/15 text-rose-700 dark:text-rose-300"
              : "border-slate-200 bg-[var(--bg-primary)] text-slate-800 hover:border-[var(--accent-primary)]/60 hover:text-slate-900"
        } ${className}`}
      >
        <TactileCopyIcon
          copied={feedback === "added"}
          idleIcon={<ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />}
          copiedIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
        />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled}
      className={`inline-flex min-h-11 shrink-0 whitespace-nowrap items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold transition active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45 ${
        feedback === "added"
          ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
          : feedback !== "idle"
            ? "border-rose-400/60 bg-rose-500/15 text-rose-700 dark:text-rose-300"
            : "border-slate-200 bg-[var(--bg-primary)] text-slate-800 hover:border-[var(--accent-primary)]/60 hover:text-slate-900"
      } ${className}`}
    >
      {feedback === "added" ? (
        <>
          <TactileCopyIcon
            copied
            idleIcon={<ShoppingCart className="h-4 w-4" aria-hidden="true" />}
            copiedIcon={
              <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            }
          />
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
          <TactileCopyIcon
            copied={false}
            idleIcon={
              <ShoppingCart
                className="h-4 w-4 text-[var(--accent-primary)]"
                aria-hidden="true"
              />
            }
            copiedIcon={<Check className="h-4 w-4" aria-hidden="true" />}
          />
          <span>
            {effectiveQuantity > 1
              ? `Thêm vào giỏ · x${effectiveQuantity}`
              : "Thêm vào giỏ"}
          </span>
        </>
      )}
    </button>
  );
}

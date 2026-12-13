"use client";

import { Minus, Plus } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { PDP_QUANTITY_CHANGE_EVENT } from "@/components/store/PurchaseModal";
import { MAX_PURCHASE_QUANTITY } from "@/lib/validation/order";

export interface ProductBuyOptionsProps {
  productId: string;
  availableKeys: number;
  maxPerOrder?: number;
  productMode: "paid_manual" | "paid_auto" | "service";
  allowPreorder?: boolean;
  isFixedAuto?: boolean;
  hasFiniteStock?: boolean;
}

export function ProductBuyOptions({
  productId,
  availableKeys,
  maxPerOrder = MAX_PURCHASE_QUANTITY,
  productMode,
  allowPreorder = false,
  isFixedAuto = false,
  hasFiniteStock = false,
}: ProductBuyOptionsProps) {
  const baseId = useId();
  const qtyInputId = `${baseId}-pdp-qty`;

  const isManualMode = productMode === "paid_manual";
  const isServiceMode = productMode === "service";
  const effectiveAllowPreorder = !isFixedAuto && allowPreorder;
  const effectiveMax =
    isManualMode || isServiceMode || isFixedAuto
      ? hasFiniteStock
        ? Math.max(0, Math.min(maxPerOrder, availableKeys, MAX_PURCHASE_QUANTITY))
        : Math.max(0, Math.min(maxPerOrder, MAX_PURCHASE_QUANTITY))
      : effectiveAllowPreorder
        ? Math.max(0, Math.min(maxPerOrder, MAX_PURCHASE_QUANTITY))
        : Math.max(
            0,
            Math.min(maxPerOrder, availableKeys, MAX_PURCHASE_QUANTITY)
          );

  const [quantity, setQuantity] = useState(1);
  const [qtyDraft, setQtyDraft] = useState("1");

  const clampedQty =
    effectiveMax > 0 ? Math.min(Math.max(1, quantity), effectiveMax) : 1;

  const commitQuantity = (rawNext: number) => {
    const safeMax = Math.max(1, effectiveMax);
    const bounded = Math.min(
      Math.max(1, Math.floor(Number.isFinite(rawNext) ? rawNext : 1)),
      safeMax
    );
    setQuantity(bounded);
    setQtyDraft(String(bounded));
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent(PDP_QUANTITY_CHANGE_EVENT, {
          detail: { productId, quantity: bounded },
        })
      );
    }
  };

  useEffect(() => {
    const handleExternalQuantity = (event: Event) => {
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
        const safeMax = Math.max(1, effectiveMax);
        const bounded = Math.min(
          Math.max(1, Math.floor(custom.detail.quantity)),
          safeMax
        );
        setQuantity(bounded);
        setQtyDraft(String(bounded));
      }
    };

    window.addEventListener(PDP_QUANTITY_CHANGE_EVENT, handleExternalQuantity);
    return () => {
      window.removeEventListener(
        PDP_QUANTITY_CHANGE_EVENT,
        handleExternalQuantity
      );
    };
  }, [productId, effectiveMax]);

  if (effectiveMax < 1) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-900/20 bg-white p-3.5 dark:border-[#272D3D] dark:bg-[#111622]">
      <div>
        <label
          htmlFor={qtyInputId}
          className="block text-xs font-semibold text-slate-900 dark:text-[#FAFAFA]"
        >
          Số lượng sản phẩm
        </label>
        <span className="text-[11px] text-slate-500 dark:text-[#9F9FA9] tabular-nums">
          {isManualMode || isServiceMode || isFixedAuto
            ? hasFiniteStock
              ? `Kho còn ${availableKeys} suất`
              : "Không giới hạn tồn kho"
            : effectiveAllowPreorder
              ? `Kho còn ${availableKeys} · Hỗ trợ đặt trước`
              : `Kho còn ${availableKeys} sản phẩm`}
        </span>
      </div>

      <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-900/25 bg-[var(--bg-primary)] p-1 dark:border-[#272D3D] dark:bg-[#0B111E]">
        <button
          type="button"
          onClick={() => commitQuantity(clampedQty - 1)}
          disabled={clampedQty <= 1}
          aria-label="Giảm số lượng sản phẩm"
          data-testid="pdp-qty-minus"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-transparent bg-white text-slate-800 transition hover:border-[#1447E6]/40 hover:text-[#1447E6] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#161B26] dark:text-[#FAFAFA] dark:hover:border-[#3B82F6] sm:h-9 sm:w-9"
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>

        <input
          id={qtyInputId}
          data-testid="pdp-qty-input"
          type="number"
          inputMode="numeric"
          min={1}
          max={effectiveMax}
          value={qtyDraft}
          aria-label="Nhập số lượng sản phẩm"
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === "") {
              setQtyDraft("");
              return;
            }
            const digits = raw.replace(/[^\d]/g, "");
            if (!digits) {
              setQtyDraft("");
              return;
            }
            const parsed = Number.parseInt(digits, 10);
            if (Number.isFinite(parsed) && parsed >= 1) {
              commitQuantity(parsed);
            } else {
              setQtyDraft(digits);
            }
          }}
          onBlur={() => {
            const parsed = Number.parseInt(qtyDraft, 10);
            commitQuantity(Number.isFinite(parsed) && parsed >= 1 ? parsed : 1);
          }}
          className="h-10 w-14 rounded-lg border border-slate-900/20 bg-white px-1.5 text-center font-mono text-sm font-bold text-slate-900 tabular-nums focus:border-[#1447E6] focus-visible:ring-2 focus-visible:ring-[#1447E6]/35 dark:border-[#272D3D] dark:bg-[#161B26] dark:text-[#FAFAFA] sm:h-9 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />

        <button
          type="button"
          onClick={() => commitQuantity(clampedQty + 1)}
          disabled={clampedQty >= effectiveMax}
          aria-label="Tăng số lượng sản phẩm"
          data-testid="pdp-qty-plus"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-transparent bg-white text-slate-800 transition hover:border-[#1447E6]/40 hover:text-[#1447E6] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#161B26] dark:text-[#FAFAFA] dark:hover:border-[#3B82F6] sm:h-9 sm:w-9"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

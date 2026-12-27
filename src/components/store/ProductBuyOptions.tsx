"use client";

import { Minus, Plus, Wallet } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { useOptionalPdpVariant } from "@/components/store/PdpVariantContext";
import { PDP_QUANTITY_CHANGE_EVENT } from "@/components/store/PurchaseModal";
import { MAX_PURCHASE_QUANTITY } from "@/lib/constants/order";
import type { GameServiceType, VolumeTierConfig } from "@/lib/supabase/types";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";

export interface ProductBuyOptionsProps {
  productId: string;
  availableKeys: number;
  maxPerOrder?: number;
  productMode: "paid_manual" | "paid_auto" | "service";
  allowPreorder?: boolean;
  isFixedAuto?: boolean;
  hasFiniteStock?: boolean;
  gameServiceType?: GameServiceType | null;
  basePrice?: number;
  flashSalePrice?: number | null;
  flashSaleEndsAt?: string | null;
  volumeTiers?: VolumeTierConfig[];
  currentBalance?: number | null;
  isAuthenticated?: boolean;
}

export function ProductBuyOptions({
  productId: propProductId,
  availableKeys: propAvailableKeys,
  maxPerOrder = MAX_PURCHASE_QUANTITY,
  productMode: propProductMode,
  allowPreorder: propAllowPreorder = false,
  isFixedAuto: propIsFixedAuto = false,
  hasFiniteStock: propHasFiniteStock = false,
  gameServiceType: propGameServiceType = null,
  basePrice: propBasePrice,
  flashSalePrice: propFlashSalePrice = null,
  flashSaleEndsAt: propFlashSaleEndsAt = null,
  volumeTiers: propVolumeTiers = [],
  currentBalance = null,
  isAuthenticated = false,
}: ProductBuyOptionsProps) {
  const pdpCtx = useOptionalPdpVariant();
  const activeV = pdpCtx?.activeVariant ?? null;

  const productId = activeV ? activeV.id : propProductId;
  const availableKeys = activeV ? activeV.effectiveStock : propAvailableKeys;
  const productMode: "paid_manual" | "paid_auto" | "service" = activeV
    ? activeV.isServiceMode
      ? "service"
      : activeV.isManualMode
        ? "paid_manual"
        : "paid_auto"
    : propProductMode;
  const allowPreorder = activeV ? activeV.allowPreorder : propAllowPreorder;
  const isFixedAuto = activeV ? activeV.isFixedAuto : propIsFixedAuto;
  const hasFiniteStock = activeV
    ? activeV.finiteStock !== null
    : propHasFiniteStock;
  const gameServiceType = activeV ? activeV.gameServiceType : propGameServiceType;
  const basePrice = activeV ? activeV.price : propBasePrice;
  const flashSalePrice = activeV ? activeV.flashSalePrice : propFlashSalePrice;
  const flashSaleEndsAt = activeV
    ? activeV.flashSaleEndsAt
    : propFlashSaleEndsAt;
  const volumeTiers = activeV ? activeV.volumeTiers : propVolumeTiers;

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
  const [prevProductId, setPrevProductId] = useState(productId);
  if (prevProductId !== productId) {
    setPrevProductId(productId);
    setQuantity(1);
    setQtyDraft("1");
  }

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

  const quickPresets = useMemo(() => {
    if (effectiveMax <= 1) return [];
    const tierQtys = volumeTiers
      .map((t) => t.min_qty)
      .filter((n) => n >= 2 && n <= effectiveMax);
    const defaults = [1, 2, 3, 5].filter((n) => n <= effectiveMax);
    return Array.from(new Set([...defaults, ...tierQtys]))
      .sort((a, b) => a - b)
      .slice(0, 5);
  }, [effectiveMax, volumeTiers]);

  const liveTotal = useMemo(() => {
    if (typeof basePrice !== "number" || !Number.isFinite(basePrice)) {
      return null;
    }
    const resolved = resolveEffectiveUnitPriceClient(
      {
        price: basePrice,
        flash_sale_price: flashSalePrice,
        flash_sale_ends_at: flashSaleEndsAt,
        volume_tiers: volumeTiers,
      },
      clampedQty
    );
    return {
      unitPrice: resolved.unitPrice,
      total: resolved.unitPrice * clampedQty,
      appliedTier: resolved.appliedTier,
    };
  }, [basePrice, flashSalePrice, flashSaleEndsAt, volumeTiers, clampedQty]);

  if (effectiveMax < 1) {
    return null;
  }

  if (effectiveMax === 1) {
    const isSingleAcc = gameServiceType === "account";
    return (
      <div
        data-testid="pdp-single-stock-banner"
        className="flex items-center justify-between gap-2 rounded-xl border border-slate-900/20 bg-white px-3 py-2 text-xs dark:border-[#272D3D] dark:bg-[#111622] sm:px-3.5 sm:py-2.5"
      >
        <span className="font-semibold text-slate-900 dark:text-[#FAFAFA]">
          {isSingleAcc ? "Sẵn 1 tài khoản duy nhất" : "Số lượng mua"}
        </span>
        <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300">
          {isSingleAcc ? "x1 · Độc bản" : "x1 (Còn 1)"}
        </span>
      </div>
    );
  }

  const walletAfter =
    liveTotal !== null &&
    isAuthenticated &&
    typeof currentBalance === "number"
      ? currentBalance - liveTotal.total
      : null;

  return (
    <div className="space-y-2 rounded-xl border border-slate-200/90 bg-white px-3 py-2.5 sm:px-3.5 sm:py-3 dark:border-[#272D3D] dark:bg-[#111622]">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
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
                : "Tùy chỉnh số lượng / suất"
              : effectiveAllowPreorder
                ? `Kho còn ${availableKeys} · Hỗ trợ đặt trước`
                : `Kho còn ${availableKeys} sản phẩm`}
          </span>
        </div>

        <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200/90 bg-[var(--bg-primary)] p-0.5 sm:gap-1.5 sm:p-1 dark:border-[#272D3D] dark:bg-[#0B111E]">
          <button
            type="button"
            onClick={() => commitQuantity(clampedQty - 1)}
            disabled={clampedQty <= 1}
            aria-label="Giảm số lượng sản phẩm"
            data-testid="pdp-qty-minus"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-transparent bg-white text-slate-800 transition hover:border-[#1447E6]/40 hover:text-[#1447E6] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#161B26] dark:text-[#FAFAFA] dark:hover:border-[#3B82F6]"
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
              commitQuantity(
                Number.isFinite(parsed) && parsed >= 1 ? parsed : 1
              );
            }}
            className="h-9 w-12 rounded-lg border border-slate-900/20 bg-white px-1 text-center font-mono text-sm font-bold text-slate-900 tabular-nums focus:border-[#1447E6] focus-visible:ring-2 focus-visible:ring-[#1447E6]/35 dark:border-[#272D3D] dark:bg-[#161B26] dark:text-[#FAFAFA] sm:w-14 sm:px-1.5 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />

          <button
            type="button"
            onClick={() => commitQuantity(clampedQty + 1)}
            disabled={clampedQty >= effectiveMax}
            aria-label="Tăng số lượng sản phẩm"
            data-testid="pdp-qty-plus"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-transparent bg-white text-slate-800 transition hover:border-[#1447E6]/40 hover:text-[#1447E6] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#161B26] dark:text-[#FAFAFA] dark:hover:border-[#3B82F6]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {quickPresets.length > 1 && (
        <div
          data-testid="pdp-qty-presets"
          className="flex flex-wrap items-center gap-1.5"
        >
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Chọn nhanh:
          </span>
          {quickPresets.map((preset) => {
            const active = clampedQty === preset;
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={active}
                onClick={() => commitQuantity(preset)}
                className={`min-h-8 rounded-lg border px-2.5 py-0.5 font-mono text-[11px] font-semibold transition active:scale-[0.97] ${
                  active
                    ? "border-[var(--accent-primary)] bg-blue-50 text-[var(--accent-primary)] dark:bg-blue-500/20 dark:text-blue-300"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-300"
                }`}
              >
                x{preset}
              </button>
            );
          })}
        </div>
      )}

      {liveTotal !== null && (clampedQty > 1 || walletAfter !== null) && (
        <div
          data-testid="pdp-live-subtotal"
          className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11.5px] dark:border-[#272D3D]"
        >
          <span className="font-medium text-slate-600 dark:text-slate-300 tabular-nums">
            Tạm tính (x{clampedQty}):{" "}
            <strong className="font-mono text-slate-900 dark:text-white">
              {liveTotal.total.toLocaleString("vi-VN")} ₫
            </strong>
          </span>

          {walletAfter !== null && (
            <span
              className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums ${
                walletAfter >= 0
                  ? "text-emerald-700 dark:text-emerald-300"
                  : "text-amber-700 dark:text-amber-300"
              }`}
            >
              <Wallet className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>
                {walletAfter >= 0
                  ? `Ví còn ${walletAfter.toLocaleString("vi-VN")} ₫`
                  : `Thiếu ${Math.abs(walletAfter).toLocaleString("vi-VN")} ₫`}
              </span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}

"use client";

import { Calculator, ShoppingBag, Sparkles, Tag } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { FLASH_SALE_EXPIRED_EVENT } from "@/components/store/FlashSaleCountdown";
import { useOptionalPdpVariant } from "@/components/store/PdpVariantContext";
import type { ProductVariantSibling } from "@/lib/catalog/store-catalog";
import { PDP_QUANTITY_CHANGE_EVENT } from "@/lib/events/store-sync";
import { isSensitiveServiceField } from "@/lib/store/cart";
import type {
  GameServiceType,
  PublicHintCoupon,
  ServiceFieldConfig,
  VolumeTierConfig,
} from "@/lib/supabase/types";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";
import { MAX_PURCHASE_QUANTITY } from "@/lib/constants/order";

export interface PurchaseModalProps {
  productId: string;
  productName: string;
  productSlug: string;
  unitPrice: number;
  availableKeys: number;
  currentBalance: number;
  maxPerOrder?: number;
  productMode?: "paid_manual" | "paid_auto" | "service";
  publicCoupons?: PublicHintCoupon[];
  isAuthenticated?: boolean;
  serviceFields?: ServiceFieldConfig[];
  slaHours?: number | null;
  slaLabel?: string;
  volumeTiers?: VolumeTierConfig[];
  allowPreorder?: boolean;
  isFixedAuto?: boolean;
  hasFiniteStock?: boolean;
  flashSalePrice?: number | null;
  flashSaleEndsAt?: string | null;
  gameServiceType?: GameServiceType;
  variantLabel?: string | null;
  servicePrerequisite?: string | null;
  variantSiblings?: ProductVariantSibling[];
  triggerLabel?: string;
  triggerClassName?: string;
}

export const PURCHASE_MODAL_OPEN_EVENT = "hloi:open-purchase-modal";
export { PDP_QUANTITY_CHANGE_EVENT };

export const PURCHASE_DIALOG_PANEL_CLASS =
  "vault-card flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[var(--border-specular,rgba(255,255,255,0.16))] bg-[var(--bg-secondary)] text-[var(--text-primary)] shadow-2xl outline-none sm:max-h-[90dvh]";

export const PURCHASE_DIALOG_SCROLL_CLASS =
  "scroll-panel min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6";

export function getPurchaseServiceFieldAttrs(
  fieldId: string,
  fieldLabel: string,
  isRevealed: boolean
): {
  isSensitive: boolean;
  type: "password" | "text";
  autoComplete: "new-password" | "off";
} {
  const isSensitive = isSensitiveServiceField(fieldId, fieldLabel);
  return {
    isSensitive,
    type: isSensitive && !isRevealed ? "password" : "text",
    autoComplete: isSensitive ? "new-password" : "off",
  };
}

const loadPurchaseModalDialog = () => import("./PurchaseModalDialog");

const LazyPurchaseModalDialog = dynamic(loadPurchaseModalDialog, {
  ssr: false,
});

export interface VolumeTierQuickSelectProps {
  productId: string;
  volumeTiers: VolumeTierConfig[];
  isAvailable: boolean;
  maxPurchasableQty?: number | null;
  baseUnitPrice?: number;
  regularBasePrice?: number;
  flashSalePrice?: number | null;
  flashSaleEndsAt?: string | null;
}

export function VolumeTierQuickSelect({
  productId: propProductId,
  volumeTiers: propVolumeTiers,
  isAvailable: propIsAvailable,
  maxPurchasableQty: propMaxPurchasableQty = null,
  baseUnitPrice: propBaseUnitPrice,
  regularBasePrice: propRegularBasePrice,
  flashSalePrice: propFlashSalePrice = null,
  flashSaleEndsAt: propFlashSaleEndsAt = null,
}: VolumeTierQuickSelectProps) {
  const pdpCtx = useOptionalPdpVariant();
  const activeV = pdpCtx?.activeVariant ?? null;

  const productId = activeV ? activeV.id : propProductId;
  const volumeTiers = activeV ? activeV.volumeTiers : propVolumeTiers;
  const isAvailable = activeV ? activeV.isAvailable : propIsAvailable;
  const maxPurchasableQty = activeV
    ? activeV.maxPurchasableQty
    : propMaxPurchasableQty;
  const baseUnitPrice = activeV ? activeV.effectiveBasePrice : propBaseUnitPrice;
  const regularBasePrice = activeV ? activeV.price : propRegularBasePrice;
  const flashSalePrice = activeV ? activeV.flashSalePrice : propFlashSalePrice;
  const flashSaleEndsAt = activeV
    ? activeV.flashSaleEndsAt
    : propFlashSaleEndsAt;

  const [selectedQty, setSelectedQty] = useState(1);
  const [prevProductId, setPrevProductId] = useState(productId);
  if (prevProductId !== productId) {
    setPrevProductId(productId);
    setSelectedQty(1);
  }
  const [clientNowMs, setClientNowMs] = useState<number | null>(null);

  useEffect(() => {
    const handleQuantitySync = (event: Event) => {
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
    window.addEventListener(PDP_QUANTITY_CHANGE_EVENT, handleQuantitySync);
    return () => {
      window.removeEventListener(PDP_QUANTITY_CHANGE_EVENT, handleQuantitySync);
    };
  }, [productId]);

  useEffect(() => {
    if (typeof regularBasePrice !== "number") return;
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
  }, [regularBasePrice, flashSaleEndsAt, productId]);

  if (volumeTiers.length === 0) return null;

  const dispatchQuantityChange = (qty: number) => {
    if (!isAvailable || typeof window === "undefined") return;
    if (typeof maxPurchasableQty === "number" && qty > maxPurchasableQty) {
      return;
    }
    void loadPurchaseModalDialog();
    setSelectedQty(qty);
    window.dispatchEvent(
      new CustomEvent(PDP_QUANTITY_CHANGE_EVENT, {
        detail: { productId, quantity: qty },
      })
    );
  };

  const handleQuickBuySelected = (qty: number) => {
    if (!isAvailable || typeof window === "undefined") return;
    if (typeof maxPurchasableQty === "number" && qty > maxPurchasableQty) {
      return;
    }
    void loadPurchaseModalDialog();
    window.dispatchEvent(
      new CustomEvent(PURCHASE_MODAL_OPEN_EVENT, {
        detail: { productId, quantity: qty },
      })
    );
  };

  const resolvedBaseUnitPrice =
    clientNowMs !== null && typeof regularBasePrice === "number"
      ? resolveEffectiveUnitPriceClient(
          {
            price: regularBasePrice,
            flash_sale_price: flashSalePrice,
            flash_sale_ends_at: flashSaleEndsAt,
            volume_tiers: [],
          },
          1,
          clientNowMs
        ).unitPrice
      : baseUnitPrice;

  const effectiveRetailUnit =
    typeof resolvedBaseUnitPrice === "number" && resolvedBaseUnitPrice > 0
      ? resolvedBaseUnitPrice
      : null;

  const activeTierForSelected = (() => {
    let best: VolumeTierConfig | null = null;
    for (const tier of volumeTiers) {
      if (tier.min_qty <= selectedQty) {
        if (!best || tier.unit_price < best.unit_price) {
          best = tier;
        }
      }
    }
    return best;
  })();

  const selectedUnitPrice =
    activeTierForSelected &&
    (effectiveRetailUnit === null ||
      activeTierForSelected.unit_price < effectiveRetailUnit)
      ? activeTierForSelected.unit_price
      : effectiveRetailUnit;

  const selectedTotal =
    selectedUnitPrice !== null ? selectedUnitPrice * selectedQty : null;
  const selectedTotalSaved =
    effectiveRetailUnit !== null && selectedUnitPrice !== null
      ? Math.max(0, (effectiveRetailUnit - selectedUnitPrice) * selectedQty)
      : 0;

  return (
    <div
      data-testid="wholesale-tier-calculator"
      className="vault-surface space-y-2.5 rounded-xl border border-[var(--accent-primary)]/25 bg-[var(--bg-primary)] p-3.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent-text)]">
          <Calculator
            className="h-3.5 w-3.5 text-[var(--accent-primary)]"
            aria-hidden="true"
          />
          <span>Máy tính giá sỉ 1-chạm</span>
        </p>
        {isAvailable && (
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
            <Tag className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>Chạm gói để tính tiết kiệm &amp; đồng bộ số lượng</span>
          </span>
        )}
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {effectiveRetailUnit !== null && isAvailable && (
          <button
            type="button"
            aria-pressed={selectedQty === 1}
            onPointerEnter={() => void loadPurchaseModalDialog()}
            onClick={() => dispatchQuantityChange(1)}
            className={`flex min-h-11 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition active:scale-[0.98] ${
              selectedQty === 1
                ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--accent-primary)] font-semibold"
                : "border-slate-200 bg-[var(--bg-secondary)] text-slate-600 hover:border-slate-200 hover:text-slate-900"
            }`}
          >
            <span className="font-medium">Mua lẻ x1 gói</span>
            <span className="font-mono font-bold text-slate-800 tabular-nums">
              {effectiveRetailUnit.toLocaleString("vi-VN")} ₫/gói
            </span>
          </button>
        )}

        {volumeTiers.map((tier) => {
          const exceedsStock =
            typeof maxPurchasableQty === "number" &&
            tier.min_qty > maxPurchasableQty;
          const isSelected = selectedQty === tier.min_qty;
          const savePerUnit =
            effectiveRetailUnit !== null
              ? Math.max(0, effectiveRetailUnit - tier.unit_price)
              : 0;
          const totalTierSaved = savePerUnit * tier.min_qty;
          const savePercent =
            effectiveRetailUnit && effectiveRetailUnit > 0 && savePerUnit > 0
              ? Math.round((savePerUnit / effectiveRetailUnit) * 100)
              : 0;

          if (!isAvailable || exceedsStock) {
            return (
              <button
                key={tier.min_qty}
                type="button"
                disabled
                aria-disabled="true"
                className="flex min-h-11 cursor-not-allowed items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[var(--bg-secondary)]/60 px-3 py-2 text-left opacity-55"
              >
                <span className="min-w-0">
                  <span className="block text-slate-500">
                    Từ x{tier.min_qty} gói
                  </span>
                  {exceedsStock && maxPurchasableQty !== null && (
                    <span className="block text-[10px] text-amber-800 opacity-90 tabular-nums">
                      (Còn {maxPurchasableQty} sản phẩm)
                    </span>
                  )}
                </span>
                <span className="shrink-0 font-mono font-bold text-slate-500 tabular-nums">
                  {tier.unit_price.toLocaleString("vi-VN")} ₫/gói
                </span>
              </button>
            );
          }

          return (
            <button
              key={tier.min_qty}
              type="button"
              aria-pressed={isSelected}
              onPointerEnter={() => void loadPurchaseModalDialog()}
              onClick={() => dispatchQuantityChange(tier.min_qty)}
              className={`flex min-h-11 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition active:scale-[0.98] ${
                isSelected
                  ? "border-emerald-400/70 bg-emerald-500/15 text-emerald-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                  : "border-slate-200 bg-[var(--bg-secondary)] hover:border-[var(--accent-primary)]/50 hover:bg-slate-50"
              }`}
            >
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-900">
                  <span>Từ x{tier.min_qty} gói</span>
                  {savePercent > 0 && (
                    <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700 tabular-nums">
                      -{savePercent}%
                    </span>
                  )}
                </span>
                {totalTierSaved > 0 && (
                  <span className="mt-0.5 block font-mono text-[10px] text-emerald-700 opacity-90 tabular-nums">
                    Tiết kiệm {totalTierSaved.toLocaleString("vi-VN")} ₫
                  </span>
                )}
              </span>
              <span className="shrink-0 font-mono font-bold text-emerald-700 tabular-nums">
                {tier.unit_price.toLocaleString("vi-VN")} ₫/gói
              </span>
            </button>
          );
        })}
      </div>

      {isAvailable && selectedQty > 1 && selectedTotal !== null && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-500/10 px-3 py-2 text-[11px]">
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold text-emerald-700 tabular-nums">
              Đang chọn x{selectedQty} · Tổng tạm tính:{" "}
              <span className="font-mono text-slate-900">
                {selectedTotal.toLocaleString("vi-VN")} ₫
              </span>
            </p>
            {selectedTotalSaved > 0 && (
              <p className="inline-flex items-center gap-1 font-mono text-emerald-700 tabular-nums">
                <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>
                  Tiết kiệm ngay {selectedTotalSaved.toLocaleString("vi-VN")} ₫ so với mua lẻ
                </span>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => handleQuickBuySelected(selectedQty)}
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 font-bold text-zinc-950 transition hover:bg-emerald-400 active:scale-[0.97]"
          >
            <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Mua sỉ x{selectedQty}</span>
          </button>
        </div>
      )}
    </div>
  );
}

export function PurchaseModal(props: PurchaseModalProps) {
  const pdpCtx = useOptionalPdpVariant();
  const activeV = pdpCtx?.activeVariant ?? null;

  const resolvedProps: PurchaseModalProps = activeV
    ? {
        ...props,
        productId: activeV.id,
        productName: activeV.name,
        productSlug: activeV.slug,
        unitPrice: activeV.price,
        availableKeys: activeV.effectiveStock,
        productMode: activeV.isServiceMode
          ? "service"
          : activeV.isManualMode
            ? "paid_manual"
            : "paid_auto",
        serviceFields: activeV.serviceFields,
        slaHours: activeV.slaHours,
        slaLabel: activeV.slaLabel,
        volumeTiers: activeV.volumeTiers,
        allowPreorder: activeV.allowPreorder,
        isFixedAuto: activeV.isFixedAuto,
        hasFiniteStock: activeV.finiteStock !== null,
        flashSalePrice: activeV.flashSalePrice,
        flashSaleEndsAt: activeV.flashSaleEndsAt,
        gameServiceType: activeV.gameServiceType,
        variantLabel: activeV.variantLabel,
        servicePrerequisite: activeV.servicePrerequisite,
      }
    : props;

  const {
    productId,
    availableKeys,
    maxPerOrder = MAX_PURCHASE_QUANTITY,
    productMode = "paid_auto",
    allowPreorder = false,
    isFixedAuto = false,
    hasFiniteStock = false,
    triggerLabel,
    triggerClassName,
  } = resolvedProps;

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [selectedQuantity, setSelectedQuantity] = useState(1);
  const [prevModalProductId, setPrevModalProductId] = useState(productId);
  if (prevModalProductId !== productId) {
    setPrevModalProductId(productId);
    setSelectedQuantity(1);
  }
  const [shouldLoadDialog, setShouldLoadDialog] = useState(false);
  const [openState, setOpenState] = useState<{
    open: boolean;
    initialQuantity: number;
    openSeq: number;
  }>({
    open: false,
    initialQuantity: 1,
    openSeq: 0,
  });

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

  const clampedSelectedQty =
    effectiveMax > 0
      ? Math.min(Math.max(1, selectedQuantity), effectiveMax)
      : 1;

  const isPreorderFlow =
    productMode === "paid_auto" &&
    !isFixedAuto &&
    effectiveAllowPreorder &&
    clampedSelectedQty > availableKeys;

  const preloadDialog = useCallback(() => {
    void loadPurchaseModalDialog();
  }, []);

  const openModalWithQuantity = useCallback(
    (requestedQty = 1) => {
      if (effectiveMax < 1) return;
      const bounded = Math.min(Math.max(1, requestedQty), effectiveMax);
      void loadPurchaseModalDialog();
      setShouldLoadDialog(true);
      setOpenState((prev) => ({
        open: true,
        initialQuantity: bounded,
        openSeq: prev.openSeq + 1,
      }));
    },
    [effectiveMax]
  );

  const handleRequestClose = useCallback(() => {
    setOpenState((prev) => (prev.open ? { ...prev, open: false } : prev));
    requestAnimationFrame(() => {
      triggerRef.current?.focus();
    });
  }, []);

  useEffect(() => {
    const handleQuantityChange = (event: Event) => {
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
        setSelectedQuantity(custom.detail.quantity);
      }
    };
    window.addEventListener(PDP_QUANTITY_CHANGE_EVENT, handleQuantityChange);
    return () => {
      window.removeEventListener(
        PDP_QUANTITY_CHANGE_EVENT,
        handleQuantityChange
      );
    };
  }, [productId]);

  useEffect(() => {
    if (effectiveMax < 1) return;
    const handleExternalOpen = (event: Event) => {
      const custom = event as CustomEvent<{
        productId?: string;
        quantity?: number;
      }>;
      if (custom.detail?.productId !== productId) return;
      const requestedQty =
        typeof custom.detail.quantity === "number" &&
        Number.isFinite(custom.detail.quantity)
          ? custom.detail.quantity
          : clampedSelectedQty;
      openModalWithQuantity(requestedQty);
    };
    window.addEventListener(PURCHASE_MODAL_OPEN_EVENT, handleExternalOpen);
    return () => {
      window.removeEventListener(PURCHASE_MODAL_OPEN_EVENT, handleExternalOpen);
    };
  }, [effectiveMax, productId, clampedSelectedQty, openModalWithQuantity]);

  const baseCtaLabel =
    triggerLabel ||
    (resolvedProps.gameServiceType === "boosting"
      ? "Đặt cày ngay"
      : resolvedProps.gameServiceType === "item"
        ? "Mua vật phẩm ngay"
        : isServiceMode
          ? "Đặt dịch vụ ngay"
          : isPreorderFlow
            ? "Đặt trước ngay"
            : "Mua ngay");

  const defaultCtaLabel =
    !triggerLabel && clampedSelectedQty > 1
      ? `${baseCtaLabel} · x${clampedSelectedQty}`
      : baseCtaLabel;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onPointerEnter={preloadDialog}
        onFocus={preloadDialog}
        onClick={() => openModalWithQuantity(clampedSelectedQty)}
        disabled={effectiveMax < 1}
        className={
          triggerClassName ||
          "inline-flex min-h-11 w-full shrink-0 whitespace-nowrap items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-4 text-sm font-semibold text-white transition hover:opacity-95 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
        }
      >
        <ShoppingBag className="h-4 w-4" aria-hidden="true" />
        <span>{defaultCtaLabel}</span>
      </button>

      {shouldLoadDialog && (
        <LazyPurchaseModalDialog
          {...resolvedProps}
          open={openState.open}
          initialQuantity={openState.initialQuantity}
          openSeq={openState.openSeq}
          onRequestClose={handleRequestClose}
        />
      )}
    </>
  );
}

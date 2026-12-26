"use client";

import {
  ArrowRight,
  ArrowUpDown,
  Check,
  Layers,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { useOptionalPdpVariant } from "@/components/store/PdpVariantContext";
import type { ProductVariantSibling } from "@/lib/catalog/store-catalog";
import { MAX_PURCHASE_QUANTITY } from "@/lib/constants/order";
import { dispatchToast } from "@/components/shared/ToastProvider";
import { extractExplicitGameServiceType } from "@/lib/game/presets";
import { addToCart } from "@/lib/store/cart";
import type { GameServiceType } from "@/lib/supabase/types";
import {
  parseServiceFields,
  parseVolumeTiers,
  resolveEffectiveUnitPriceClient,
} from "@/lib/utils/credential-format";
import {
  getRemainingStockLimit,
  isFixedAutoProduct,
  parseProductSpecs,
} from "@/lib/utils/product-media";

export interface ProductVariantPickerProps {
  currentProductId: string;
  siblings: ProductVariantSibling[];
  gameServiceType?: GameServiceType | null;
  currentBalance?: number | null;
  isAuthenticated?: boolean;
  onSelectVariant?: (productId: string) => void;
}

interface NormalizedSibling {
  raw: ProductVariantSibling;
  label: string;
  isFree: boolean;
  isMaintenance: boolean;
  isOnSale: boolean;
  isPurchasable: boolean;
  isFixedAuto: boolean;
  finiteStock: number | null;
  maxQty: number;
  effectivePrice: number;
  savePercent: number;
  slaHint: string;
  volumeHint: string;
}

function normalizeSibling(sibling: ProductVariantSibling): NormalizedSibling {
  const isFree =
    sibling.product_mode === "free_link" ||
    sibling.product_mode === "free_direct";
  const isMaintenance = sibling.operational_status === "maintenance";
  const isOnSale = sibling.is_on_sale !== false;
  const fixedAuto = isFixedAutoProduct(sibling);
  const finiteStock = getRemainingStockLimit({
    product_mode: sibling.product_mode,
    stock_limit: sibling.stock_limit ?? null,
    product_specs: sibling.product_specs,
  });
  const effectiveStock =
    finiteStock !== null ? finiteStock : sibling.available_keys;
  const allowPreorder = !fixedAuto && Boolean(sibling.allow_preorder);

  const isInStock =
    Boolean(sibling.in_stock) ||
    (sibling.product_mode === "paid_auto" && !fixedAuto && allowPreorder);

  const isPurchasable =
    !isFree && !isMaintenance && isOnSale && isInStock;

  const isManualOrService =
    sibling.product_mode === "paid_manual" ||
    sibling.product_mode === "service";

  const maxQty = !isPurchasable
    ? 0
    : isManualOrService || fixedAuto
      ? finiteStock !== null
        ? Math.max(0, Math.min(MAX_PURCHASE_QUANTITY, finiteStock))
        : MAX_PURCHASE_QUANTITY
      : allowPreorder
        ? MAX_PURCHASE_QUANTITY
        : Math.max(0, Math.min(MAX_PURCHASE_QUANTITY, effectiveStock));

  const effectivePrice = isFree
    ? 0
    : resolveEffectiveUnitPriceClient(
        {
          price: sibling.price,
          flash_sale_price: sibling.flash_sale_price ?? null,
          flash_sale_ends_at: sibling.flash_sale_ends_at ?? null,
          volume_tiers: [],
        },
        1
      ).unitPrice;

  const savePercent =
    !isFree &&
    typeof sibling.original_price === "number" &&
    sibling.original_price > effectivePrice
      ? Math.round(
          ((sibling.original_price - effectivePrice) / sibling.original_price) *
            100
        )
      : 0;

  const parsedTiers = parseVolumeTiers(sibling.volume_tiers);
  const firstVolumeTier =
    !isFree && parsedTiers.length > 0
      ? parsedTiers.find((t) => t.unit_price < effectivePrice) ?? null
      : null;
  const volumeHint = firstVolumeTier
    ? `x${firstVolumeTier.min_qty}: ${Math.round(firstVolumeTier.unit_price / 1_000).toLocaleString("vi-VN")}K`
    : "";

  return {
    raw: sibling,
    label: sibling.variant_label.trim() || sibling.name,
    isFree,
    isMaintenance,
    isOnSale,
    isPurchasable,
    isFixedAuto: fixedAuto,
    finiteStock,
    maxQty,
    effectivePrice,
    savePercent,
    slaHint: sibling.sla_label?.trim() || "",
    volumeHint,
  };
}

export function ProductVariantPicker({
  currentProductId,
  siblings,
  gameServiceType = null,
  currentBalance = null,
  isAuthenticated = false,
  onSelectVariant,
}: ProductVariantPickerProps) {
  const router = useRouter();
  const pdpCtx = useOptionalPdpVariant();
  const activeProductId = pdpCtx ? pdpCtx.activeVariant.id : currentProductId;
  const searchInputId = useId();
  const [mode, setMode] = useState<"single" | "multi">("single");
  const [filterText, setFilterText] = useState("");
  const [sortByPriceAsc, setSortByPriceAsc] = useState(false);
  const [selectedQtyById, setSelectedQtyById] = useState<
    Record<string, number>
  >({});
  const [comboFeedback, setComboFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const normalizedSiblings = useMemo(
    () => siblings.map(normalizeSibling),
    [siblings]
  );

  const purchasableCount = useMemo(
    () => normalizedSiblings.filter((item) => item.isPurchasable).length,
    [normalizedSiblings]
  );

  const minEffectivePrice = useMemo(() => {
    const prices = normalizedSiblings
      .filter((item) => !item.isFree && item.effectivePrice > 0)
      .map((item) => item.effectivePrice);
    return prices.length > 0 ? Math.min(...prices) : 0;
  }, [normalizedSiblings]);

  const showSearchAndSort = normalizedSiblings.length >= 5;
  const canUseMultiSelect = purchasableCount >= 2;

  const visibleSiblings = useMemo(() => {
    const needle = filterText.trim().toLowerCase();
    const filtered = needle
      ? normalizedSiblings.filter(
          (item) =>
            item.label.toLowerCase().includes(needle) ||
            item.raw.name.toLowerCase().includes(needle)
        )
      : normalizedSiblings;

    if (!sortByPriceAsc) return filtered;
    return [...filtered].sort((a, b) => {
      if (a.isPurchasable !== b.isPurchasable) {
        return a.isPurchasable ? -1 : 1;
      }
      return a.effectivePrice - b.effectivePrice;
    });
  }, [normalizedSiblings, filterText, sortByPriceAsc]);

  const selectedEntries = useMemo(() => {
    const entries: Array<{ item: NormalizedSibling; qty: number; subtotal: number }> = [];
    for (const item of normalizedSiblings) {
      const qty = selectedQtyById[item.raw.id];
      if (!qty || qty < 1 || !item.isPurchasable) continue;
      const resolved = resolveEffectiveUnitPriceClient(
        {
          price: item.raw.price,
          flash_sale_price: item.raw.flash_sale_price ?? null,
          flash_sale_ends_at: item.raw.flash_sale_ends_at ?? null,
          volume_tiers: parseVolumeTiers(item.raw.volume_tiers),
        },
        qty
      );
      entries.push({
        item,
        qty,
        subtotal: resolved.unitPrice * qty,
      });
    }
    return entries;
  }, [normalizedSiblings, selectedQtyById]);

  const comboTotalPrice = useMemo(
    () => selectedEntries.reduce((sum, entry) => sum + entry.subtotal, 0),
    [selectedEntries]
  );
  const comboTotalUnits = useMemo(
    () => selectedEntries.reduce((sum, entry) => sum + entry.qty, 0),
    [selectedEntries]
  );

  const handleSwitchToMulti = () => {
    setMode("multi");
    setComboFeedback(null);
    setSelectedQtyById((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      const current = normalizedSiblings.find(
        (s) => s.raw.id === activeProductId && s.isPurchasable
      );
      return current ? { [current.raw.id]: 1 } : {};
    });
  };

  const handleSelectSingle = (item: NormalizedSibling) => {
    if (item.raw.id === activeProductId) return;
    if (pdpCtx) {
      pdpCtx.selectVariant(item.raw.id);
      return;
    }
    if (onSelectVariant) {
      onSelectVariant(item.raw.id);
      return;
    }
    router.push(`/store/${encodeURIComponent(item.raw.slug)}`);
  };

  const toggleSiblingInCombo = (item: NormalizedSibling) => {
    if (!item.isPurchasable) return;
    setComboFeedback(null);
    setSelectedQtyById((prev) => {
      const next = { ...prev };
      if (next[item.raw.id]) {
        delete next[item.raw.id];
      } else {
        next[item.raw.id] = 1;
      }
      return next;
    });
  };

  const stepSiblingQty = (item: NormalizedSibling, delta: number) => {
    if (!item.isPurchasable) return;
    setComboFeedback(null);
    setSelectedQtyById((prev) => {
      const current = prev[item.raw.id] ?? 1;
      const nextQty = Math.min(item.maxQty, Math.max(0, current + delta));
      const next = { ...prev };
      if (nextQty <= 0) {
        delete next[item.raw.id];
      } else {
        next[item.raw.id] = nextQty;
      }
      return next;
    });
  };

  const commitComboToCart = (goToCart: boolean) => {
    if (selectedEntries.length === 0) return;

    let addedCount = 0;
    let firstError: string | null = null;

    for (const { item, qty } of selectedEntries) {
      const sibling = item.raw;
      if (
        sibling.product_mode !== "paid_auto" &&
        sibling.product_mode !== "paid_manual" &&
        sibling.product_mode !== "service"
      ) {
        continue;
      }
      const parsedSpecs = parseProductSpecs(sibling.product_specs);
      const siblingServiceType =
        extractExplicitGameServiceType(sibling.product_specs) ??
        gameServiceType ??
        null;

      const res = addToCart({
        productId: sibling.id,
        slug: sibling.slug,
        name: sibling.name,
        thumbnailUrl: sibling.thumbnail_url ?? null,
        productMode: sibling.product_mode,
        unitPrice: sibling.price,
        flashSalePrice: sibling.flash_sale_price ?? null,
        flashSaleEndsAt: sibling.flash_sale_ends_at ?? null,
        volumeTiers: parseVolumeTiers(sibling.volume_tiers),
        serviceFields: parseServiceFields(sibling.service_fields),
        slaHours: sibling.sla_hours ?? null,
        slaLabel: sibling.sla_label ?? "",
        allowPreorder: !item.isFixedAuto && Boolean(sibling.allow_preorder),
        availableKeys:
          item.finiteStock !== null ? item.finiteStock : sibling.available_keys,
        autoDeliveryKind: item.isFixedAuto ? "fixed" : "key_pool",
        hasFiniteStock: item.finiteStock !== null,
        gameServiceType: siblingServiceType,
        accountCode: parsedSpecs.account_code?.trim() || null,
        variantLabel: sibling.variant_label.trim() || null,
        servicePrerequisite: parsedSpecs.service_prerequisite ?? null,
        quantity: qty,
        replaceQuantity: true,
      });

      if (res.ok) {
        addedCount += 1;
      } else if (!firstError) {
        firstError = res.error ?? "Không thể thêm một số gói vào giỏ hàng.";
      }
    }

    if (addedCount === 0) {
      setComboFeedback({
        tone: "error",
        text: firstError ?? "Không thể thêm các gói đã chọn vào giỏ hàng.",
      });
      return;
    }

    if (goToCart) {
      dispatchToast({
        title: `Đã thêm ${addedCount} gói vào Giỏ hàng`,
        description:
          gameServiceType === "boosting"
            ? "Bạn chỉ cần điền tài khoản Roblox 1 lần cho tất cả gói."
            : "Kiểm tra lại danh sách và thanh toán bằng số dư Ví.",
        tone: "success",
      });
      router.push("/cart");
      return;
    }

    const msg = firstError
      ? `Đã thêm ${addedCount}/${selectedEntries.length} gói (${firstError})`
      : `Đã thêm ${addedCount} gói (${comboTotalUnits} suất · ${comboTotalPrice.toLocaleString("vi-VN")} ₫) vào giỏ hàng.`;

    setComboFeedback({
      tone: firstError ? "error" : "success",
      text: msg,
    });
    dispatchToast({
      title: `Đã thêm ${addedCount} gói vào giỏ`,
      description: `Tổng tạm tính ${comboTotalPrice.toLocaleString("vi-VN")} ₫`,
      tone: firstError ? "info" : "success",
    });
  };

  if (siblings.length <= 1) {
    return null;
  }

  const activeSiblingItem =
    normalizedSiblings.find((item) => item.raw.id === activeProductId) ?? null;
  const useScrollViewport = visibleSiblings.length > 8;

  const walletAfterCombo =
    isAuthenticated && typeof currentBalance === "number"
      ? currentBalance - comboTotalPrice
      : null;

  return (
    <div
      data-testid="pdp-variant-selector"
      className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/75 p-3 dark:border-[#272D3D] dark:bg-[#111622]/90 sm:space-y-3 sm:p-4"
    >
      {/* Header + Single/Combo mode switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 sm:text-xs">
            {gameServiceType === "boosting" || gameServiceType === "item"
              ? "Chọn gói dịch vụ"
              : "Chọn gói / Thời hạn"}
          </p>
          <p className="font-mono text-[11px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
            {siblings.length} gói
            {minEffectivePrice > 0
              ? ` · Từ ${minEffectivePrice.toLocaleString("vi-VN")} ₫`
              : ""}
            {mode === "single" && activeSiblingItem
              ? ` · Đang chọn: ${activeSiblingItem.label}`
              : ""}
          </p>
        </div>

        {canUseMultiSelect && (
          <div
            role="group"
            aria-label="Chế độ chọn gói"
            className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-[11px] dark:border-[#272D3D] dark:bg-[#0D1321]"
          >
            <button
              type="button"
              data-testid="variant-mode-single"
              aria-pressed={mode === "single"}
              onClick={() => {
                setMode("single");
                setComboFeedback(null);
              }}
              className={`min-h-8 rounded-lg px-2.5 py-1 font-semibold transition ${
                mode === "single"
                  ? "bg-[var(--accent-solid)] text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              Đặt 1 gói
            </button>
            <button
              type="button"
              data-testid="variant-mode-multi"
              aria-pressed={mode === "multi"}
              onClick={handleSwitchToMulti}
              className={`inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                mode === "multi"
                  ? "bg-[var(--accent-solid)] text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              <Layers className="h-3 w-3" aria-hidden="true" />
              <span>Gộp nhiều gói</span>
            </button>
          </div>
        )}
      </div>

      {mode === "multi" && (
        <p className="rounded-xl border border-blue-200/80 bg-blue-50/70 px-3 py-2 text-[11px] leading-relaxed text-slate-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-slate-200">
          Tích chọn nhiều gói bạn cần làm chung — hệ thống tự cộng tổng và gộp vào Giỏ hàng để{" "}
          {gameServiceType === "boosting"
            ? "điền tài khoản Roblox 1 lần duy nhất."
            : "thanh toán gọn trong 1 lượt."}
        </p>
      )}

      {/* Quick search & sort bar when a group has many options */}
      {showSearchAndSort && (
        <div className="flex items-center gap-1.5 sm:gap-2">
          <div className="relative min-w-0 flex-1">
            <label htmlFor={searchInputId} className="visually-hidden">
              Tìm nhanh gói dịch vụ
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id={searchInputId}
              data-testid="variant-search-input"
              type="search"
              value={filterText}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Tìm nhanh gói..."
              className="h-9 w-full rounded-xl border border-slate-200 bg-white pr-8 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[var(--accent-primary)] focus:outline-none dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-white"
            />
            {filterText && (
              <button
                type="button"
                aria-label="Xóa từ khóa tìm gói"
                onClick={() => setFilterText("")}
                className="absolute top-1/2 right-1 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            data-testid="variant-sort-price"
            aria-pressed={sortByPriceAsc}
            onClick={() => setSortByPriceAsc((prev) => !prev)}
            className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-semibold transition ${
              sortByPriceAsc
                ? "border-[var(--accent-primary)] bg-blue-50 text-[var(--accent-primary)] dark:bg-blue-500/15 dark:text-blue-300"
                : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-300"
            }`}
          >
            <ArrowUpDown className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="sm:hidden">Giá tăng</span>
            <span className="hidden sm:inline">Giá thấp → cao</span>
          </button>
        </div>
      )}

      {/* Package Grid */}
      {visibleSiblings.length === 0 ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-3 py-3 text-xs text-slate-600 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-300">
          <span>Không tìm thấy gói khớp &ldquo;{filterText.trim()}&rdquo;.</span>
          <button
            type="button"
            onClick={() => setFilterText("")}
            className="shrink-0 font-semibold text-[var(--accent-primary)] hover:underline"
          >
            Xem tất cả
          </button>
        </div>
      ) : mode === "single" ? (
        <div
          role="group"
          aria-label="Danh sách gói dịch vụ"
          className={`grid grid-cols-2 gap-1.5 sm:gap-2.5 ${
            useScrollViewport
              ? "scroll-panel max-h-[300px] overflow-y-auto overscroll-contain pr-1 sm:max-h-[360px]"
              : ""
          }`}
        >
          {visibleSiblings.map((item) => {
            const sibling = item.raw;
            const isActive = sibling.id === activeProductId;
            return (
              <button
                key={sibling.id}
                type="button"
                aria-pressed={isActive}
                data-variant-slug={sibling.slug}
                data-testid={`variant-option-${sibling.slug}`}
                onClick={() => handleSelectSingle(item)}
                className={`relative flex min-h-11 flex-col items-start justify-between gap-1 overflow-hidden rounded-xl border px-2.5 py-2 text-left text-xs transition active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] sm:flex-row sm:items-center sm:gap-2 sm:px-3.5 sm:py-2.5 ${
                  isActive
                    ? "border-2 border-[var(--accent-primary)] bg-blue-50/75 text-slate-900 shadow-xs dark:bg-blue-500/15 dark:text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-[#1447E6]/45 hover:text-slate-900 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-200 dark:hover:border-[#3B82F6]/60"
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 right-0 flex h-5 w-5 items-center justify-center rounded-bl-lg bg-[var(--accent-primary)] text-[10px] font-bold text-white"
                  >
                    ✓
                  </span>
                )}
                <span className="min-w-0 pr-4">
                  <span className="flex flex-wrap items-center gap-1">
                    <span className="line-clamp-2 font-semibold leading-snug">
                      {item.label}
                    </span>
                    {item.savePercent > 0 && (
                      <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700 tabular-nums dark:bg-emerald-500/20 dark:text-emerald-300">
                        -{item.savePercent}%
                      </span>
                    )}
                    {item.volumeHint && (
                      <span className="hidden shrink-0 rounded bg-sky-100/90 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-sky-700 tabular-nums dark:bg-sky-500/20 dark:text-sky-300 sm:inline-block">
                        {item.volumeHint}
                      </span>
                    )}
                  </span>
                  {item.slaHint && (
                    <span className="mt-0.5 hidden truncate text-[10px] text-slate-500 dark:text-slate-400 sm:block">
                      {item.slaHint}
                    </span>
                  )}
                </span>
                <span className="shrink-0 font-mono text-[12px] font-bold text-[var(--accent-primary)] tabular-nums">
                  {item.isMaintenance ? (
                    <span className="text-rose-600">Bảo trì</span>
                  ) : !item.isOnSale ? (
                    <span className="text-slate-500">Tạm ngưng</span>
                  ) : !item.isPurchasable && !item.isFree ? (
                    <span className="text-amber-700">Hết hàng</span>
                  ) : item.isFree ? (
                    <span className="text-emerald-700">MIỄN PHÍ</span>
                  ) : (
                    `${item.effectivePrice.toLocaleString("vi-VN")} ₫`
                  )}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div
          data-testid="variant-multi-grid"
          className={`grid grid-cols-2 gap-1.5 sm:gap-2.5 ${
            useScrollViewport
              ? "scroll-panel max-h-[300px] overflow-y-auto overscroll-contain pr-1 sm:max-h-[360px]"
              : ""
          }`}
        >
          {visibleSiblings.map((item) => {
            const sibling = item.raw;
            const qty = selectedQtyById[sibling.id] ?? 0;
            const isSelected = qty > 0;
            const isDisabled = !item.isPurchasable;

            return (
              <div
                key={sibling.id}
                className={`flex flex-col justify-between gap-2 rounded-xl border p-2.5 text-xs transition sm:p-3 ${
                  isDisabled
                    ? "cursor-not-allowed border-slate-200 bg-slate-100/70 opacity-55 dark:border-[#272D3D] dark:bg-[#0D1321]/50"
                    : isSelected
                      ? "border-2 border-[var(--accent-primary)] bg-blue-50/75 text-slate-900 shadow-xs dark:bg-blue-500/15 dark:text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:border-[#1447E6]/45 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-200"
                }`}
              >
                <button
                  type="button"
                  disabled={isDisabled}
                  aria-pressed={isSelected}
                  data-testid={`combo-option-${sibling.slug}`}
                  onClick={() => toggleSiblingInCombo(item)}
                  className="flex w-full items-start gap-2 text-left disabled:cursor-not-allowed"
                >
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                      isSelected
                        ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white"
                        : "border-slate-300 bg-white dark:border-slate-600 dark:bg-[#161F33]"
                    }`}
                  >
                    {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 block font-semibold leading-snug">
                      {item.label}
                    </span>
                    <span className="mt-0.5 block font-mono text-[11.5px] font-bold text-[var(--accent-primary)] tabular-nums">
                      {item.isMaintenance
                        ? "Bảo trì"
                        : !item.isOnSale
                          ? "Tạm ngưng"
                          : !item.isPurchasable
                            ? "Hết hàng"
                            : `${item.effectivePrice.toLocaleString("vi-VN")} ₫`}
                    </span>
                  </span>
                </button>

                {isSelected && item.maxQty > 1 && (
                  <div className="flex items-center justify-between gap-1 border-t border-blue-200/70 pt-1.5 dark:border-blue-500/25">
                    <span className="shrink-0 whitespace-nowrap text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                      <span className="sm:hidden">SL</span>
                      <span className="hidden sm:inline">Số lượng</span>
                    </span>
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Giảm số lượng ${item.label}`}
                        onClick={() => stepSiblingQty(item, -1)}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#161F33] dark:text-slate-200"
                      >
                        <Minus className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <span className="min-w-5 text-center font-mono text-[11px] font-bold tabular-nums">
                        {qty}
                      </span>
                      <button
                        type="button"
                        disabled={qty >= item.maxQty}
                        aria-label={`Tăng số lượng ${item.label}`}
                        onClick={() => stepSiblingQty(item, 1)}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] disabled:opacity-40 dark:border-[#272D3D] dark:bg-[#161F33] dark:text-slate-200"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Live Multi-Package Combo Summary Bar */}
      {mode === "multi" && (
        <div
          data-testid="variant-combo-bar"
          className="space-y-2.5 rounded-xl border border-blue-200 bg-white p-3 text-xs shadow-2xs dark:border-blue-500/35 dark:bg-[#0D1321]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 dark:text-white tabular-nums">
                {selectedEntries.length > 0
                  ? `Đã chọn ${selectedEntries.length} gói (${comboTotalUnits} suất)`
                  : "Chưa chọn gói nào"}
              </p>
              {walletAfterCombo !== null && selectedEntries.length > 0 && (
                <p
                  className={`mt-0.5 font-mono text-[11px] font-medium tabular-nums ${
                    walletAfterCombo >= 0
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-amber-700 dark:text-amber-300"
                  }`}
                >
                  {walletAfterCombo >= 0
                    ? `Ví còn ${walletAfterCombo.toLocaleString("vi-VN")} ₫ sau thanh toán`
                    : `Ví còn thiếu ${Math.abs(walletAfterCombo).toLocaleString("vi-VN")} ₫`}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {selectedEntries.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedQtyById({});
                    setComboFeedback(null);
                  }}
                  className="text-[11px] font-medium text-slate-500 hover:text-rose-600 hover:underline"
                >
                  Bỏ chọn
                </button>
              )}
              <span
                data-testid="variant-combo-total"
                className="font-mono text-base font-bold text-[var(--accent-primary)] tabular-nums"
              >
                {comboTotalPrice.toLocaleString("vi-VN")} ₫
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              data-testid="variant-combo-checkout-btn"
              disabled={selectedEntries.length === 0}
              onClick={() => commitComboToCart(true)}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3.5 py-2 text-xs font-semibold text-white transition hover:opacity-95 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <span>
                Đặt {selectedEntries.length > 0 ? `${selectedEntries.length} gói` : "combo"} ngay
              </span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid="variant-combo-add-btn"
              disabled={selectedEntries.length === 0}
              onClick={() => commitComboToCart(false)}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 dark:border-[#272D3D] dark:bg-[#161F33] dark:text-slate-100"
            >
              <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Thêm vào giỏ</span>
            </button>
          </div>

          {comboFeedback && (
            <div
              role="status"
              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-[11px] ${
                comboFeedback.tone === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/10 dark:text-emerald-200"
                  : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-200"
              }`}
            >
              <span>{comboFeedback.text}</span>
              <Link
                href="/cart"
                className="shrink-0 font-bold underline hover:opacity-80"
              >
                Mở Giỏ hàng
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

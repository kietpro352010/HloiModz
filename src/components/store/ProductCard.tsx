"use client";

import {
  ArrowUpRight,
  ClipboardCheck,
  Clock,
  Flame,
  Gift,
  Images,
  KeyRound,
  Layers,
  Link2,
  Package,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Swords,
  Tag,
  Wrench,
  Zap,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AddToCartButton } from "@/components/store/AddToCartButton";
import {
  extractExplicitGameServiceType,
  GAME_SERVICE_TYPE_META,
} from "@/lib/game/presets";
import {
  getVisualConfiguratorBadgeLabel,
  resolveVisualConfiguratorKind,
} from "@/lib/game/visual-configurators";
import type { ProductPublic } from "@/lib/supabase/types";
import {
  parseServiceFields,
  parseVolumeTiers,
  resolveEffectiveUnitPriceClient,
} from "@/lib/utils/credential-format";
import {
  getProductCardHighlightSpecs,
  getRemainingStockLimit,
  isFixedAutoProduct,
  isSafeProductImageUrl,
  parseProductGalleryUrls,
  parseProductSpecs,
  withLocalCatalogAssetVersion,
} from "@/lib/utils/product-media";

export { isSafeProductImageUrl };

interface ProductCardProps {
  product: ProductPublic;
  categoryName?: string | null;
  referenceNowMs?: number;
  priority?: boolean;
}

export function ProductCard({
  product,
  categoryName,
  referenceNowMs,
  priority = false,
}: ProductCardProps) {
  const [clientNowMs, setClientNowMs] = useState<number | undefined>(undefined);

  useEffect(() => {
    if (
      typeof product.flash_sale_price !== "number" ||
      !product.flash_sale_ends_at
    ) {
      return;
    }
    const endMs = Date.parse(product.flash_sale_ends_at);
    if (Number.isNaN(endMs)) return;

    const initTimer = window.setTimeout(() => {
      setClientNowMs(Date.now());
    }, 0);

    let expireTimer: number | null = null;
    const remaining = endMs - Date.now();
    if (remaining > 0 && remaining <= 86_400_000) {
      expireTimer = window.setTimeout(() => {
        setClientNowMs(Date.now());
      }, remaining + 60);
    }

    return () => {
      window.clearTimeout(initTimer);
      if (expireTimer !== null) window.clearTimeout(expireTimer);
    };
  }, [product.flash_sale_ends_at, product.flash_sale_price]);

  const mode = product.product_mode ?? "paid_auto";
  const opStatus = product.operational_status ?? "working";
  const isMaintenance = opStatus === "maintenance";
  const isUpdating = opStatus === "updating";
  const isFreeLink = mode === "free_link";
  const isFreeDirect = mode === "free_direct";
  const isFreeMode = isFreeLink || isFreeDirect;
  const isManualMode = mode === "paid_manual";
  const isServiceMode = mode === "service";
  const parsedSpecs = parseProductSpecs(product.product_specs);
  const explicitGameServiceType = extractExplicitGameServiceType(
    product.product_specs
  );
  const gameServiceType = explicitGameServiceType ?? "other";
  const gameServiceMeta = GAME_SERVICE_TYPE_META[gameServiceType];
  const accountCode = parsedSpecs.account_code?.trim() || null;
  const highlightSpecs = getProductCardHighlightSpecs(product, 4);
  const isSelectedAcc = gameServiceType === "account";
  const isRandomAcc = gameServiceType === "account_random";
  const isAccProduct = isSelectedAcc || isRandomAcc;
  const isItemProduct = gameServiceType === "item";
  const isBoostingProduct = gameServiceType === "boosting";
  const isFixedAuto = isFixedAutoProduct(product);
  const finiteStock = getRemainingStockLimit(product);
  const effectiveStock =
    finiteStock !== null ? finiteStock : product.available_keys;
  const allowPreorder = !isFixedAuto && product.allow_preorder === true;
  const isPreorderReady =
    mode === "paid_auto" &&
    !isFixedAuto &&
    product.is_on_sale &&
    product.available_keys < 1 &&
    allowPreorder;

  const isAvailable = isMaintenance
    ? false
    : mode === "paid_auto"
      ? product.is_on_sale &&
        (isFixedAuto
          ? finiteStock === null || finiteStock >= 1
          : product.available_keys >= 1 || allowPreorder)
      : product.is_on_sale && (finiteStock === null || finiteStock >= 1);

  const resolvedPrice = resolveEffectiveUnitPriceClient(
    product,
    1,
    clientNowMs ?? referenceNowMs
  );
  const displayPrice = resolvedPrice.unitPrice;
  const strikePrice = resolvedPrice.isFlashSaleActive
    ? product.price
    : typeof product.original_price === "number" &&
        product.original_price > displayPrice
      ? product.original_price
      : null;

  const hasDiscount = !isFreeMode && strikePrice !== null && strikePrice > displayPrice;
  const discountPercent =
    hasDiscount && strikePrice
      ? Math.round(((strikePrice - displayPrice) / strikePrice) * 100)
      : 0;
  const savingsVnd =
    hasDiscount && strikePrice ? Math.max(0, strikePrice - displayPrice) : 0;

  const volumeTiers = parseVolumeTiers(product.volume_tiers);
  const serviceFields = parseServiceFields(product.service_fields);
  const lowestTierPrice =
    !isFreeMode && volumeTiers.length > 0
      ? Math.min(...volumeTiers.map((t) => Math.min(displayPrice, t.unit_price)))
      : null;
  const galleryUrls = parseProductGalleryUrls(
    product.gallery_urls,
    product.thumbnail_url,
    8
  );
  const hasReviews = product.review_count > 0;
  const hasSales = !isFreeMode && product.sold_count > 0;

  const shortDescriptionFallback = isFreeLink
    ? "Nhận miễn phí qua liên kết, không cần đăng nhập."
    : isFreeDirect
      ? "Nhận mã miễn phí trực tiếp, không cần đăng nhập."
      : isBoostingProduct
        ? "Cày thuê an toàn, theo dõi tiến độ & nhận ảnh bàn giao."
        : isItemProduct
          ? "Gift vật phẩm qua Username / UID — không cần mật khẩu."
          : isAccProduct
            ? "Giao TK | MK tự động ngay sau khi thanh toán."
            : isServiceMode || isManualMode
              ? "Shop kiểm tra và xử lý thủ công sau khi đặt."
              : "Thanh toán bằng số dư ví và nhận hàng ngay.";

  const hasVariantGroup = Boolean(product.variant_group?.trim());
  const cardDisplayTitle =
    hasVariantGroup && parsedSpecs.group_title
      ? parsedSpecs.group_title
      : product.name;
  const groupMinPrice =
    !isFreeMode &&
    hasVariantGroup &&
    typeof parsedSpecs.group_min_price === "number" &&
    parsedSpecs.group_min_price >= 0 &&
    (parsedSpecs.group_min_price < displayPrice ||
      (parsedSpecs.group_min_price <= displayPrice &&
        typeof parsedSpecs.group_package_count === "number" &&
        parsedSpecs.group_package_count > 1))
      ? parsedSpecs.group_min_price
      : null;
  const variantBadgeText =
    hasVariantGroup &&
    typeof parsedSpecs.group_package_count === "number" &&
    parsedSpecs.group_package_count > 1
      ? `${parsedSpecs.group_package_count} gói`
      : "Nhiều gói";
  const visualConfigBadge = getVisualConfiguratorBadgeLabel(
    resolveVisualConfiguratorKind({
      variantGroup: product.variant_group,
      slug: product.slug,
      gameServiceType,
    })
  );

  const isOutOfStock = !isMaintenance && !isFreeMode && !isAvailable;

  const ctaLabel = isMaintenance
    ? "Bảo trì"
    : isFreeLink
      ? "Vượt link"
      : isFreeDirect
        ? "Nhận mã"
        : isOutOfStock
          ? isSelectedAcc
            ? "Đã bán"
            : "Xem chi tiết"
          : hasVariantGroup
            ? "Chọn gói"
            : isItemProduct
              ? "Mua ngay"
              : isBoostingProduct
                ? "Đặt cày"
                : isServiceMode
                  ? "Đặt dịch vụ"
                  : isPreorderReady
                    ? "Đặt trước"
                    : isAccProduct
                      ? "Xem Acc"
                      : "Chi tiết";

  const canQuickAddToCart =
    !isFreeMode && !isMaintenance && isAvailable && !hasVariantGroup;

  const handleSpotlightMove = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== "mouse") return;
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty(
      "--spot-x",
      `${Math.round(e.clientX - rect.left)}px`
    );
    e.currentTarget.style.setProperty(
      "--spot-y",
      `${Math.round(e.clientY - rect.top)}px`
    );
  };

  const thumbnailBadges: Array<{ key: string; node: React.ReactNode }> = [];
  if (isMaintenance) {
    thumbnailBadges.push({
      key: "maintenance",
      node: (
        <span className="rounded-md border border-rose-200 bg-rose-50/95 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase text-rose-700 shadow-xs sm:px-2 sm:text-[10px]">
          Bảo trì
        </span>
      ),
    });
  } else if (isOutOfStock) {
    thumbnailBadges.push({
      key: "out_of_stock",
      node: (
        <span className="rounded-md border border-rose-200 bg-rose-50/95 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase text-rose-700 shadow-xs sm:px-2 sm:text-[10px]">
          {isSelectedAcc
            ? "Đã bán"
            : isServiceMode || isManualMode
              ? "Hết suất"
              : "Tạm hết hàng"}
        </span>
      ),
    });
  } else if (isUpdating) {
    thumbnailBadges.push({
      key: "updating",
      node: (
        <span className="rounded-md border border-amber-200 bg-amber-50/95 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-800 shadow-xs">
          Đang cập nhật
        </span>
      ),
    });
  }
  if (resolvedPrice.isFlashSaleActive) {
    thumbnailBadges.push({
      key: "flash",
      node: (
        <span className="inline-flex items-center gap-1 rounded-md border border-orange-200 bg-orange-50/95 px-2 py-0.5 text-[10px] font-bold uppercase text-orange-700 shadow-xs">
          <Flame className="h-3 w-3 text-orange-700" aria-hidden="true" />
          Flash Sale
        </span>
      ),
    });
  }
  if (product.badge_text) {
    thumbnailBadges.push({
      key: "badge",
      node: (
        <span className="rounded-md border border-blue-200 bg-white/95 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--accent-primary)] shadow-xs">
          {product.badge_text}
        </span>
      ),
    });
  }
  if (product.is_demo) {
    thumbnailBadges.push({
      key: "demo",
      node: (
        <span className="rounded-md border border-amber-200 bg-amber-50/95 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-800 shadow-xs">
          MẪU
        </span>
      ),
    });
  }

  return (
    <article
      data-spotlight="true"
      data-stock-state={isOutOfStock ? "out_of_stock" : "in_stock"}
      onPointerMove={handleSpotlightMove}
      className="group vault-card commercial-card-glow relative flex h-full min-w-0 cursor-pointer flex-col overflow-hidden rounded-2xl bg-[var(--bg-secondary)] hover:-translate-y-0.5 motion-reduce:hover:translate-y-0"
    >
      <Link
        href={`/store/${product.slug}`}
        prefetch={false}
        aria-label={`Xem chi tiết ${product.name}`}
        tabIndex={-1}
        data-testid="product-card-overlay-link"
        className="absolute inset-0 z-[1] rounded-2xl focus:outline-none"
      />
      <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-slate-100 bg-slate-50">
        <div className="relative block h-full w-full">
          {isSafeProductImageUrl(product.thumbnail_url) ? (
            <Image
              src={withLocalCatalogAssetVersion(product.thumbnail_url)}
              alt={product.name}
              fill
              priority={priority}
              fetchPriority={priority ? "high" : undefined}
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 50vw, 33vw"
              className="object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />
          ) : (
            <div
              className={`relative flex h-full w-full flex-col justify-between overflow-hidden p-2.5 sm:p-3.5 ${
                isFreeMode
                  ? "bg-gradient-to-br from-emerald-50 via-white to-teal-50 dark:from-[#0B1E1A] dark:via-[#101C22] dark:to-[#0A171C]"
                  : isBoostingProduct
                    ? "bg-gradient-to-br from-[#EAF2FF] via-white to-[#DCEBFF] dark:from-[#0C1426] dark:via-[#121D33] dark:to-[#0A101E]"
                    : isServiceMode || isManualMode
                      ? "bg-gradient-to-br from-sky-50 via-white to-blue-50 dark:from-[#0D1626] dark:via-[#121C2E] dark:to-[#0A111D]"
                      : "bg-gradient-to-br from-blue-50/90 via-white to-slate-100/80 dark:from-[#0E1525] dark:via-[#141B2B] dark:to-[#0B101C]"
              }`}
            >
              <div className="h-4 sm:h-5" aria-hidden="true" />

              <div className="my-auto flex flex-col items-center justify-center gap-1.5 text-center">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-blue-200/70 bg-white/95 text-[var(--accent-primary)] shadow-2xs dark:border-[#2C3A57] dark:bg-[#161F33] dark:text-[#60A5FA] sm:h-10 sm:w-10">
                  {isFreeMode ? (
                    <Gift className="h-4 w-4 text-emerald-600 sm:h-5 sm:w-5" aria-hidden="true" />
                  ) : isBoostingProduct ? (
                    <Swords className="h-4 w-4 text-[var(--accent-primary)] sm:h-5 sm:w-5" aria-hidden="true" />
                  ) : isItemProduct ? (
                    <Gift className="h-4 w-4 text-[var(--accent-primary)] sm:h-5 sm:w-5" aria-hidden="true" />
                  ) : isServiceMode || isManualMode ? (
                    <ClipboardCheck className="h-4 w-4 text-[var(--accent-primary)] sm:h-5 sm:w-5" aria-hidden="true" />
                  ) : (
                    <Package className="h-4 w-4 text-[var(--accent-primary)] sm:h-5 sm:w-5" aria-hidden="true" />
                  )}
                </span>
                <span className="line-clamp-1 max-w-full font-mono text-[9.5px] font-semibold tracking-wide text-slate-600 dark:text-slate-300 sm:text-[10.5px]">
                  {isFreeMode
                    ? "Miễn phí"
                    : isBoostingProduct
                      ? product.sla_label?.trim() || "Cày thuê Blox Fruits"
                      : isItemProduct
                        ? "Gift qua UID"
                        : isServiceMode || isManualMode
                          ? "Xử lý thủ công"
                          : "Giao tự động 24/7"}
                </span>
              </div>

              <div className="flex min-h-4 items-center justify-end gap-1 sm:min-h-5">
                {hasVariantGroup && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-white/95 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#1447E6] shadow-2xs dark:border-blue-500/40 dark:bg-[#161F33] dark:text-[#60A5FA] sm:px-2 sm:text-[10px]">
                    <Layers className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                    <span>{variantBadgeText}</span>
                  </span>
                )}
              </div>
            </div>
          )}

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-slate-900/15 via-transparent to-transparent"
          />

          <div className="pointer-events-none absolute top-2 left-2 z-[2] flex max-w-[calc(100%-3.5rem)] flex-wrap gap-1 sm:top-3 sm:left-3 sm:max-w-[calc(100%-7rem)] sm:gap-1.5">
            {thumbnailBadges.slice(0, 1).map((b) => (
              <span key={b.key}>{b.node}</span>
            ))}
          </div>

          {accountCode && (
            <span
              data-testid="product-card-account-code"
              className="pointer-events-none absolute bottom-2 left-2 z-[2] inline-flex max-w-[calc(100%-1rem)] items-center truncate rounded-md border border-slate-900/20 bg-[#0F172A]/90 px-1.5 py-0.5 font-mono text-[9.5px] font-bold tracking-wide text-white shadow-xs dark:border-white/20 dark:bg-[#0F172A]/95 sm:bottom-2.5 sm:left-3 sm:px-2 sm:text-[10.5px]"
            >
              MS: {accountCode}
            </span>
          )}

          {galleryUrls.length > 1 ? (
            <span className="pointer-events-none absolute right-2 bottom-2 z-[2] hidden items-center gap-1 rounded-full border border-slate-200 bg-white/95 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-700 shadow-xs tabular-nums sm:inline-flex sm:right-3 sm:bottom-2.5">
              <Images className="h-3 w-3 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>{galleryUrls.length} ảnh</span>
            </span>
          ) : hasVariantGroup && isSafeProductImageUrl(product.thumbnail_url) ? (
            <span className="pointer-events-none absolute right-2 bottom-2 z-[2] inline-flex items-center gap-1 rounded-full border border-white/25 bg-slate-950/75 px-2 py-0.5 font-mono text-[9.5px] font-bold text-white shadow-xs backdrop-blur-xs tabular-nums sm:right-2.5 sm:bottom-2.5 sm:text-[10px]">
              <Layers className="h-2.5 w-2.5 shrink-0 text-sky-300" aria-hidden="true" />
              <span>{variantBadgeText}</span>
            </span>
          ) : null}
        </div>

        {groupMinPrice === null && hasDiscount && discountPercent > 0 && (
          <div className="absolute top-2 right-2 z-20 flex items-center gap-1 sm:top-3 sm:right-3 sm:gap-1.5">
            <span className="pointer-events-none rounded-md bg-rose-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white shadow-xs tabular-nums sm:px-2 sm:py-1 sm:text-[11px]">
              -{discountPercent}%
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between gap-2 p-2.5 sm:gap-2.5 sm:p-3.5">
        <div className="space-y-1.5 sm:space-y-1.5">
          <div
            className={`flex-wrap items-center justify-between gap-1 ${
              isAvailable && (isServiceMode || isManualMode)
                ? "hidden"
                : "flex"
            }`}
          >
            <span className="hidden truncate text-[11px] font-semibold text-slate-500 sm:inline">
              {categoryName || "Sản phẩm số"}
            </span>

            {isFreeMode ? (
              <span
                className={
                  product.is_on_sale
                    ? "inline-flex max-w-full items-center gap-1 truncate rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-700 sm:px-2 sm:text-[11px]"
                    : "inline-flex max-w-full items-center gap-1 truncate rounded-full border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-rose-700 sm:px-2 sm:text-[11px]"
                }
              >
                {isFreeLink ? (
                  <Link2 className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" aria-hidden="true" />
                ) : (
                  <Gift className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" aria-hidden="true" />
                )}
                <span className="truncate">
                  {!product.is_on_sale
                    ? "Tạm ngưng"
                    : isFreeLink
                      ? "Miễn phí · Vượt link"
                      : "Miễn phí · Nhận ngay"}
                </span>
              </span>
            ) : isServiceMode ? (
              <span
                className={
                  isAvailable
                    ? "inline-flex max-w-full items-center gap-1 truncate rounded-full border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-sky-700 tabular-nums sm:px-2 sm:text-[11px]"
                    : "inline-flex max-w-full items-center gap-1 truncate rounded-full border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-rose-700 sm:px-2 sm:text-[11px]"
                }
              >
                <Wrench className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" aria-hidden="true" />
                <span className="truncate">
                  {!product.is_on_sale
                    ? "Tạm ngưng"
                    : !isAvailable
                      ? "Hết suất"
                      : finiteStock !== null
                        ? `Còn ${finiteStock} suất`
                        : "Thủ công"}
                </span>
              </span>
            ) : isManualMode ? (
              <span
                className={
                  isAvailable
                    ? "inline-flex max-w-full items-center gap-1 truncate rounded-full border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-[var(--accent-primary)] tabular-nums sm:px-2 sm:text-[11px]"
                    : "inline-flex max-w-full items-center gap-1 truncate rounded-full border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-rose-700 sm:px-2 sm:text-[11px]"
                }
              >
                <ClipboardCheck className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" aria-hidden="true" />
                <span className="truncate">
                  {!product.is_on_sale
                    ? "Tạm ngưng"
                    : !isAvailable
                      ? "Hết suất"
                      : finiteStock !== null
                        ? `Còn ${finiteStock} suất`
                        : "Thủ công"}
                </span>
              </span>
            ) : isPreorderReady ? (
              <span className="inline-flex max-w-full items-center gap-1 truncate rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-800 sm:px-2 sm:text-[11px]">
                <Clock className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" aria-hidden="true" />
                <span className="truncate">Đặt trước</span>
              </span>
            ) : (
              <span
                className={
                  isAvailable
                    ? "inline-flex max-w-full items-center gap-1 truncate rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-700 tabular-nums sm:px-2 sm:text-[11px]"
                    : "inline-flex max-w-full items-center gap-1 truncate rounded-full border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-rose-700 sm:px-2 sm:text-[11px]"
                }
              >
                <KeyRound className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" aria-hidden="true" />
                <span className="truncate">
                  {isAvailable
                    ? isAccProduct
                      ? isFixedAuto
                        ? finiteStock !== null
                          ? `Còn ${finiteStock} acc`
                          : "Sẵn acc · 24/7"
                        : product.available_keys === 1 && isSelectedAcc
                          ? "Sẵn 1 acc · 24/7"
                          : `Còn ${product.available_keys} acc`
                      : isFixedAuto
                        ? finiteStock !== null
                          ? `Giao tự động · Còn ${finiteStock}`
                          : "Giao tự động"
                        : `Còn ${product.available_keys} sản phẩm`
                    : isSelectedAcc
                      ? "Đã bán"
                      : "Hết hàng"}
                </span>
              </span>
            )}
          </div>

          <h3 className="relative z-[2] line-clamp-2 min-h-[2.45em] text-[12px] font-bold leading-[1.35] tracking-tight text-slate-900 sm:text-[15px] sm:leading-snug">
            <Link
              href={`/store/${product.slug}`}
              prefetch={false}
              className="transition-colors hover:text-[var(--accent-primary)]"
            >
              {cardDisplayTitle}
            </Link>
          </h3>

          {/* Highlight game spec — show 2 specs on unique Acc cards, 1 concise spec on service/item cards */}
          {highlightSpecs.length > 0 && (
            <ul
              data-testid="product-card-game-specs"
              className="hidden min-h-[1.25rem] flex-wrap items-center gap-1 sm:flex"
            >
              {highlightSpecs.slice(0, isSelectedAcc ? 2 : 1).map((spec, idx) => (
                <li
                  key={`${spec.label}-${spec.value}-${idx}`}
                  className="inline-flex max-w-full truncate rounded-md bg-slate-100/80 px-1.5 py-0.5 text-[10.5px] font-medium text-slate-600 dark:bg-[#1A2234] dark:text-slate-300"
                >
                  <span className="truncate">
                    {spec.label ? `${spec.label}: ${spec.value}` : spec.value}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {/* Concise 1-line summary on desktop when no game highlight specs are configured */}
          {highlightSpecs.length === 0 && (
            <p className="hidden text-xs leading-relaxed text-slate-500 sm:line-clamp-1">
              {product.short_description || shortDescriptionFallback}
            </p>
          )}

          {/* Quiet inline clarity metadata — hidden on cramped mobile 2-col cards, clean on sm+ */}
          <div
            data-testid="product-card-clarity-strip"
            className="hidden flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-slate-500 sm:flex sm:text-[11px]"
          >
            {visualConfigBadge && (
              <span
                data-testid="product-card-visual-badge"
                className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full border border-blue-200/90 bg-blue-50/85 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-primary)] dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-sky-300"
              >
                <Sparkles className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                <span>{visualConfigBadge}</span>
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 font-medium ${
                isFreeMode
                  ? "text-emerald-700"
                  : isBoostingProduct
                    ? "text-sky-700"
                    : isItemProduct
                      ? "text-[var(--accent-primary)]"
                      : isPreorderReady
                        ? "text-amber-800"
                        : isAccProduct
                          ? "text-emerald-700"
                          : isServiceMode || isManualMode
                            ? "text-[var(--accent-primary)]"
                            : "text-emerald-700"
              }`}
            >
              {isFreeMode ? (
                <Gift className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" aria-hidden="true" />
              ) : isBoostingProduct ? (
                <Swords className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" aria-hidden="true" />
              ) : isItemProduct ? (
                <Gift className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" aria-hidden="true" />
              ) : isPreorderReady ? (
                <Clock className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" aria-hidden="true" />
              ) : isAccProduct ? (
                <Zap className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" aria-hidden="true" />
              ) : isServiceMode || isManualMode ? (
                <ClipboardCheck className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" aria-hidden="true" />
              ) : (
                <Zap className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" aria-hidden="true" />
              )}
              <span>
                {isFreeMode
                  ? "Miễn phí"
                  : isPreorderReady
                    ? "Đặt trước"
                    : gameServiceType !== "other"
                      ? gameServiceMeta.shortLabel
                      : isServiceMode || isManualMode
                        ? "Xử lý thủ công"
                        : "Giao tự động"}
              </span>
            </span>

            {lowestTierPrice !== null && lowestTierPrice < displayPrice ? (
              <span className="hidden items-center gap-1 font-mono font-medium text-[var(--accent-primary)] tabular-nums sm:inline-flex">
                <span aria-hidden="true" className="text-slate-300">·</span>
                <Tag className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Sỉ từ {lowestTierPrice.toLocaleString("vi-VN")} ₫</span>
              </span>
            ) : serviceFields.length > 0 && !isFreeMode ? (
              <span className="hidden items-center gap-1 text-slate-500 sm:inline-flex">
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>Điền {serviceFields.length} thông tin</span>
              </span>
            ) : !isFreeMode && product.warranty_label?.trim() ? (
              <span className="hidden items-center gap-1 text-slate-500 sm:inline-flex">
                <span aria-hidden="true" className="text-slate-300">·</span>
                <ShieldCheck className="h-3 w-3 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                <span className="max-w-[11rem] truncate">{product.warranty_label.trim()}</span>
              </span>
            ) : null}
          </div>

          {(hasReviews || hasSales) && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] text-slate-500 tabular-nums sm:text-[11px]">
              {hasReviews &&
                Number.isFinite(Number(product.avg_rating)) &&
                Number(product.avg_rating) >= 1 && (
                <span className="inline-flex items-center gap-0.5 text-amber-600">
                  <Star className="h-3 w-3 fill-amber-400 text-amber-400 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  <span className="font-mono font-semibold text-slate-800">
                    {Number(product.avg_rating).toFixed(1)}
                  </span>
                  <span className="hidden text-slate-500 sm:inline">({product.review_count})</span>
                </span>
              )}
              {hasSales && (
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <ShoppingBag className="h-2.5 w-2.5 text-slate-500 sm:h-3 sm:w-3" aria-hidden="true" />
                  <span>Đã giao {product.sold_count}</span>
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1.5 border-t border-slate-100 pt-2 sm:flex-row sm:items-center sm:justify-between sm:gap-2 sm:pt-3">
          <div className="min-w-0">
            {isFreeMode ? (
              <>
                <p className="font-mono text-[13px] font-bold tracking-wide text-emerald-600 tabular-nums sm:text-base">
                  MIỄN PHÍ
                </p>
                <p className="hidden text-[11px] text-slate-500 sm:block">Không cần đăng nhập</p>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 sm:block">
                  <p className="font-mono text-[13.5px] font-bold tracking-tight text-[var(--accent-primary)] tabular-nums sm:text-lg">
                    {groupMinPrice !== null ? (
                      <>
                        <span className="mr-1 font-sans text-[10.5px] font-semibold text-slate-500 sm:text-xs">
                          Từ
                        </span>
                        {groupMinPrice.toLocaleString("vi-VN")} ₫
                      </>
                    ) : (
                      `${displayPrice.toLocaleString("vi-VN")} ₫`
                    )}
                  </p>
                  {groupMinPrice === null && hasDiscount && strikePrice && (
                    <div className="inline-flex flex-wrap items-center gap-1.5 sm:flex">
                      <p className="font-mono text-[9.5px] text-slate-500 line-through tabular-nums sm:text-[11px]">
                        {strikePrice.toLocaleString("vi-VN")} ₫
                      </p>
                      {savingsVnd > 0 && (
                        <span className="hidden font-mono text-[10px] font-semibold text-emerald-700 tabular-nums sm:inline">
                          -{savingsVnd.toLocaleString("vi-VN")} ₫
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="relative z-10 flex shrink-0 items-center gap-1 sm:gap-1.5">
            {canQuickAddToCart && (
              <div className="hidden sm:block">
                <AddToCartButton
                  variant="icon"
                  item={{
                    productId: product.id,
                    slug: product.slug,
                    name: product.name,
                    thumbnailUrl: product.thumbnail_url,
                    productMode: mode as "paid_auto" | "paid_manual" | "service",
                    unitPrice: product.price,
                    flashSalePrice: product.flash_sale_price,
                    flashSaleEndsAt: product.flash_sale_ends_at,
                    volumeTiers,
                    serviceFields,
                    slaHours: product.sla_hours,
                    slaLabel: product.sla_label,
                    allowPreorder,
                    availableKeys: effectiveStock,
                    autoDeliveryKind: isFixedAuto ? "fixed" : "key_pool",
                    hasFiniteStock: finiteStock !== null,
                    gameServiceType,
                    accountCode,
                    variantLabel: product.variant_label?.trim() || null,
                    servicePrerequisite: parsedSpecs.service_prerequisite ?? null,
                  }}
                />
              </div>
            )}

            <Link
              href={`/store/${product.slug}`}
              prefetch={false}
              className={`inline-flex h-9.5 w-full shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl px-2.5 text-[11.5px] font-semibold transition hover:brightness-105 active:scale-[0.98] sm:h-9 sm:w-auto sm:gap-1.5 sm:px-3.5 sm:text-xs ${
                isMaintenance
                  ? "border border-slate-200 bg-slate-100 text-slate-500"
                  : isOutOfStock
                    ? "border border-slate-300 bg-slate-100 text-slate-700 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
                    : isFreeMode
                      ? "bg-emerald-600 text-white"
                      : "bg-[var(--accent-solid)] text-white shadow-xs"
              }`}
            >
              <span>{ctaLabel}</span>
              <span className="visually-hidden"> {product.name}</span>
              <ArrowUpRight
                className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0 sm:h-3.5 sm:w-3.5"
                aria-hidden="true"
              />
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}

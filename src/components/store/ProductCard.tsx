"use client";

import {
  ArrowUpRight,
  ClipboardCheck,
  Clock,
  Flame,
  Gift,
  Images,
  KeyRound,
  Link2,
  Package,
  ShieldCheck,
  ShoppingBag,
  Star,
  Tag,
  Wrench,
  Zap,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AddToCartButton } from "@/components/store/AddToCartButton";
import type { ProductPublic } from "@/lib/supabase/types";
import {
  parseServiceFields,
  parseVolumeTiers,
  resolveEffectiveUnitPriceClient,
} from "@/lib/utils/credential-format";
import {
  getRemainingStockLimit,
  isFixedAutoProduct,
  isSafeProductImageUrl,
  parseProductGalleryUrls,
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
    ? "Nhận sản phẩm miễn phí qua liên kết vượt link, không cần đăng nhập."
    : isFreeDirect
      ? "Nhận sản phẩm miễn phí trực tiếp ngay lập tức, không cần đăng nhập."
      : isServiceMode
        ? "Xử lý thủ công theo yêu cầu, cam kết hoàn thành đúng hẹn."
        : isManualMode
          ? "Xử lý thủ công và giao trực tiếp sau khi thanh toán."
          : "Thanh toán bằng ví và nhận sản phẩm ngay lập tức.";

  const hasVariantGroup = Boolean(product.variant_group?.trim());

  const isOutOfStock = !isMaintenance && !isFreeMode && !isAvailable;

  const ctaLabel = isMaintenance
    ? "Bảo trì"
    : isFreeLink
      ? "Vượt link"
      : isFreeDirect
        ? "Nhận mã"
        : isOutOfStock
          ? "Xem chi tiết"
          : hasVariantGroup
            ? "Chọn gói"
            : isServiceMode
              ? "Đặt dịch vụ"
              : isPreorderReady
                ? "Đặt trước"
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
          {isServiceMode || isManualMode ? "Hết suất" : "Tạm hết hàng"}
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
        aria-label={`Xem chi tiết ${product.name}`}
        tabIndex={-1}
        data-testid="product-card-overlay-link"
        className="absolute inset-0 z-[1] rounded-2xl focus:outline-none"
      />
      <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-slate-100 bg-slate-50">
        <div className="relative block h-full w-full">
          {isSafeProductImageUrl(product.thumbnail_url) ? (
            <Image
              src={product.thumbnail_url}
              alt={product.name}
              fill
              priority={priority}
              fetchPriority={priority ? "high" : undefined}
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 50vw, 33vw"
              className="object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />
          ) : (
            <div
              className={`flex h-full w-full flex-col items-center justify-center gap-1.5 px-2 text-center ${
                isFreeMode
                  ? "bg-[radial-gradient(circle_at_top,rgba(16,185,129,0.16),transparent_72%)]"
                  : isServiceMode || isManualMode
                    ? "bg-[radial-gradient(circle_at_top,rgba(2,132,199,0.15),transparent_72%)]"
                    : "bg-[radial-gradient(circle_at_top,rgba(20,71,230,0.15),transparent_72%)]"
              }`}
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-blue-200/80 bg-white/90 text-[var(--accent-primary)] shadow-2xs sm:h-11 sm:w-11">
                {isFreeMode ? (
                  <Gift className="h-4 w-4 text-emerald-600 sm:h-5 sm:w-5" aria-hidden="true" />
                ) : isServiceMode || isManualMode ? (
                  <ClipboardCheck className="h-4 w-4 text-[var(--accent-primary)] sm:h-5 sm:w-5" aria-hidden="true" />
                ) : (
                  <Package className="h-4 w-4 text-[var(--accent-primary)] sm:h-5 sm:w-5" aria-hidden="true" />
                )}
              </span>
              <span className="hidden rounded-full border border-slate-200 bg-white/90 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-slate-600 sm:inline-block">
                {isFreeMode
                  ? "MIỄN PHÍ"
                  : isServiceMode || isManualMode
                    ? "THỦ CÔNG 1-1"
                    : "TỰ ĐỘNG 24/7"}
              </span>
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

          {galleryUrls.length > 1 && (
            <span className="pointer-events-none absolute bottom-2.5 left-3 z-[2] hidden items-center gap-1 rounded-full border border-slate-200 bg-white/95 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-700 shadow-xs tabular-nums sm:inline-flex">
              <Images className="h-3 w-3 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>{galleryUrls.length} ảnh</span>
            </span>
          )}
        </div>

        {hasDiscount && discountPercent > 0 && (
          <div className="absolute top-2 right-2 z-20 flex items-center gap-1 sm:top-3 sm:right-3 sm:gap-1.5">
            <span className="pointer-events-none rounded-md bg-rose-500 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white shadow-xs tabular-nums sm:px-2 sm:py-1 sm:text-[11px]">
              -{discountPercent}%
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between gap-2 p-2 sm:gap-3.5 sm:p-4">
        <div className="space-y-1 sm:space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-1">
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
                    ? isFixedAuto
                      ? finiteStock !== null
                        ? `Giao tự động · Còn ${finiteStock}`
                        : "Giao tự động"
                      : `Còn ${product.available_keys} sản phẩm`
                    : "Hết hàng"}
                </span>
              </span>
            )}
          </div>

          <h3 className="relative z-[2] line-clamp-2 min-h-[2.45em] text-[12px] font-bold leading-[1.35] tracking-tight text-slate-900 sm:text-[15px] sm:leading-snug">
            <Link
              href={`/store/${product.slug}`}
              className="transition-colors hover:text-[var(--accent-primary)]"
            >
              {product.name}
            </Link>
          </h3>

          {/* Concise 1-line summary on desktop; hidden on compact 2-col mobile cards */}
          <p className="hidden text-xs leading-relaxed text-slate-500 sm:line-clamp-1">
            {product.short_description || shortDescriptionFallback}
          </p>

          {/* Compact clarity tag — keeps cards airy & scannable on 2-col mobile & 3-col PC */}
          <div
            data-testid="product-card-clarity-strip"
            className="flex flex-wrap items-center gap-1 text-[9.5px] sm:gap-1.5 sm:text-[11px]"
          >
            <span
              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-medium sm:px-2 ${
                isFreeMode
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : isServiceMode || isManualMode
                    ? "border-blue-200 bg-blue-50 text-[var(--accent-primary)]"
                    : isPreorderReady
                      ? "border-amber-200 bg-amber-50 text-amber-800"
                      : "border-emerald-200 bg-emerald-50 text-emerald-700"
              }`}
            >
              {isFreeMode ? (
                <Gift className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" aria-hidden="true" />
              ) : isServiceMode || isManualMode ? (
                <ClipboardCheck className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" aria-hidden="true" />
              ) : isPreorderReady ? (
                <Clock className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" aria-hidden="true" />
              ) : (
                <Zap className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" aria-hidden="true" />
              )}
              <span>
                {isFreeMode
                  ? "Nhận miễn phí"
                  : isServiceMode || isManualMode
                    ? "Xử lý thủ công 1-1"
                    : isPreorderReady
                      ? "Đặt trước giữ suất"
                      : "Giao ngay < 1s"}
              </span>
            </span>

            {lowestTierPrice !== null && lowestTierPrice < displayPrice ? (
              <span className="hidden items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono font-semibold text-[var(--accent-primary)] tabular-nums sm:inline-flex">
                <Tag className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Sỉ từ {lowestTierPrice.toLocaleString("vi-VN")} ₫</span>
              </span>
            ) : serviceFields.length > 0 && !isFreeMode ? (
              <span className="hidden items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-600 sm:inline-flex">
                <span>Điền {serviceFields.length} thông tin</span>
              </span>
            ) : !isFreeMode ? (
              <span className="hidden items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-600 sm:inline-flex">
                <ShieldCheck className="h-3 w-3 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                <span>Bảo hành hóa đơn</span>
              </span>
            ) : null}
          </div>

          {(hasReviews || hasSales) && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] text-slate-500 tabular-nums sm:text-[11px]">
              {hasReviews && (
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
                    {displayPrice.toLocaleString("vi-VN")} ₫
                  </p>
                  {hasDiscount && strikePrice && (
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
                  }}
                />
              </div>
            )}

            <Link
              href={`/store/${product.slug}`}
              className={`inline-flex h-7.5 w-full shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2 text-[10.5px] font-semibold transition hover:brightness-105 active:scale-[0.98] sm:h-9 sm:w-auto sm:gap-1.5 sm:rounded-xl sm:px-3.5 sm:text-xs ${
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

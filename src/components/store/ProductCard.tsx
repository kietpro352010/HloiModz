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
  ShoppingBag,
  Star,
  Wrench,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AddToCartButton } from "@/components/store/AddToCartButton";
import { ProductQuickViewButton } from "@/components/store/ProductQuickViewModal";
import { SaveProductButton } from "@/components/store/SaveProductButton";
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

  const volumeTiers = parseVolumeTiers(product.volume_tiers);
  const serviceFields = parseServiceFields(product.service_fields);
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
        ? "Sản phẩm thủ công xử lý theo thông tin yêu cầu, có cam kết thời gian hoàn thành (SLA)."
        : isManualMode
          ? "Sản phẩm thủ công, Admin kiểm tra và bàn giao sau khi thanh toán."
          : "Thanh toán bằng số dư ví, hệ thống tự trừ tiền và giao sản phẩm ngay.";

  const hasVariantGroup = Boolean(product.variant_group?.trim());

  const ctaLabel = isMaintenance
    ? "Bảo trì"
    : isFreeLink
      ? "Vượt link"
      : isFreeDirect
        ? "Nhận mã"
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
        <span className="rounded-md border border-rose-500/40 bg-rose-950/90 px-2 py-0.5 text-[10px] font-semibold uppercase text-rose-200">
          Bảo trì
        </span>
      ),
    });
  } else if (isUpdating) {
    thumbnailBadges.push({
      key: "updating",
      node: (
        <span className="rounded-md border border-amber-400/40 bg-amber-950/90 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-200">
          Đang cập nhật
        </span>
      ),
    });
  }
  if (resolvedPrice.isFlashSaleActive) {
    thumbnailBadges.push({
      key: "flash",
      node: (
        <span className="inline-flex items-center gap-1 rounded-md border border-orange-400/50 bg-orange-950/90 px-2 py-0.5 text-[10px] font-bold uppercase text-orange-200">
          <Flame className="h-3 w-3 text-orange-400" aria-hidden="true" />
          Flash Sale
        </span>
      ),
    });
  }
  if (product.badge_text) {
    thumbnailBadges.push({
      key: "badge",
      node: (
        <span className="rounded-md border border-[var(--accent-primary)]/35 bg-[var(--bg-primary)]/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--accent-text)]">
          {product.badge_text}
        </span>
      ),
    });
  }
  if (product.is_demo) {
    thumbnailBadges.push({
      key: "demo",
      node: (
        <span className="rounded-md border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-200">
          MẪU
        </span>
      ),
    });
  }

  return (
    <article
      data-spotlight="true"
      onPointerMove={handleSpotlightMove}
      className="group vault-card commercial-card-glow relative flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.08))] bg-[var(--bg-secondary)] hover:-translate-y-0.5 motion-reduce:hover:translate-y-0"
    >
      <Link
        href={`/store/${product.slug}`}
        aria-label={`Xem chi tiết ${product.name}`}
        tabIndex={-1}
        data-testid="product-card-overlay-link"
        className="absolute inset-0 z-[1] rounded-2xl focus:outline-none"
      />
      <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-white/[0.06] bg-[var(--bg-primary)]">
        <div className="relative block h-full w-full">
          {isSafeProductImageUrl(product.thumbnail_url) ? (
            <Image
              src={product.thumbnail_url}
              alt={product.name}
              fill
              priority={priority}
              fetchPriority={priority ? "high" : undefined}
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
              className="object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_top,rgba(139,92,246,0.16),transparent_68%)]">
              <Package className="h-10 w-10 text-[var(--accent-primary)]/75" aria-hidden="true" />
            </div>
          )}

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/55 via-transparent to-transparent"
          />

          <div className="pointer-events-none absolute top-3 left-3 z-[2] flex max-w-[calc(100%-7rem)] flex-wrap gap-1.5">
            {thumbnailBadges.slice(0, 2).map((b) => (
              <span key={b.key}>{b.node}</span>
            ))}
          </div>

          {galleryUrls.length > 1 && (
            <span className="pointer-events-none absolute bottom-2.5 left-3 z-[2] inline-flex items-center gap-1 rounded-full border border-white/15 bg-zinc-950/80 px-2 py-0.5 font-mono text-[10px] font-medium text-zinc-100 shadow-sm backdrop-blur-sm tabular-nums">
              <Images className="h-3 w-3 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>{galleryUrls.length} ảnh</span>
            </span>
          )}
        </div>

        <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
          {hasDiscount && discountPercent > 0 && (
            <span className="pointer-events-none rounded-md bg-rose-500 px-2 py-1 font-mono text-[11px] font-bold text-white tabular-nums">
              -{discountPercent}%
            </span>
          )}
          <SaveProductButton
            product={{
              id: product.id,
              slug: product.slug,
              name: product.name,
              price: displayPrice,
              product_mode: mode,
              badge_text: product.badge_text,
            }}
          />
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-between gap-4 p-4">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {categoryName ? (
              <span className="truncate text-[11px] font-medium text-zinc-400">
                {categoryName}
              </span>
            ) : (
              <span className="text-[11px] font-medium text-zinc-400">
                Sản phẩm số
              </span>
            )}

            {isFreeMode ? (
              <span
                className={
                  product.is_on_sale
                    ? "inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300"
                    : "inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300"
                }
              >
                {isFreeLink ? (
                  <Link2 className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Gift className="h-3 w-3" aria-hidden="true" />
                )}
                {!product.is_on_sale
                  ? "Tạm ngưng"
                  : isFreeLink
                    ? "Miễn phí · Vượt link"
                    : "Miễn phí · Nhận ngay"}
              </span>
            ) : isServiceMode ? (
              <span
                className={
                  isAvailable
                    ? "inline-flex items-center gap-1 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-medium text-cyan-200 tabular-nums"
                    : "inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300"
                }
              >
                <Wrench className="h-3 w-3" aria-hidden="true" />
                {!product.is_on_sale
                  ? "Tạm ngưng"
                  : !isAvailable
                    ? "Hết suất"
                    : finiteStock !== null
                      ? `Còn ${finiteStock} suất`
                      : "Thủ công"}
              </span>
            ) : isManualMode ? (
              <span
                className={
                  isAvailable
                    ? "inline-flex items-center gap-1 rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-300 tabular-nums"
                    : "inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300"
                }
              >
                <ClipboardCheck className="h-3 w-3" aria-hidden="true" />
                {!product.is_on_sale
                  ? "Tạm ngưng"
                  : !isAvailable
                    ? "Hết suất"
                    : finiteStock !== null
                      ? `Còn ${finiteStock} suất`
                      : "Thủ công"}
              </span>
            ) : isPreorderReady ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-200">
                <Clock className="h-3 w-3" aria-hidden="true" />
                Đặt trước
              </span>
            ) : (
              <span
                className={
                  isAvailable
                    ? "inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300 tabular-nums"
                    : "inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300"
                }
              >
                <KeyRound className="h-3 w-3" aria-hidden="true" />
                {isAvailable
                  ? isFixedAuto
                    ? finiteStock !== null
                      ? `Giao tự động · Còn ${finiteStock}`
                      : "Giao tự động"
                    : `Còn ${product.available_keys} sản phẩm`
                  : "Hết hàng"}
              </span>
            )}
          </div>

          <h3 className="relative z-[2] line-clamp-2 text-[15px] font-bold tracking-tight text-[var(--text-primary)]">
            <Link
              href={`/store/${product.slug}`}
              className="transition-colors hover:text-[var(--accent-primary)]"
            >
              {product.name}
            </Link>
          </h3>

          <p className="line-clamp-2 text-xs leading-relaxed text-zinc-400">
            {product.short_description || shortDescriptionFallback}
          </p>

          {(hasReviews ||
            hasSales ||
            Boolean(product.version_label) ||
            Boolean(product.warranty_label) ||
            volumeTiers.length > 0 ||
            Boolean(product.sla_hours)) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11px] text-zinc-400 tabular-nums">
              {product.version_label && (
                <span className="vault-surface rounded border border-white/10 bg-[var(--bg-primary)] px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                  {product.version_label}
                </span>
              )}
              {product.sla_hours && (
                <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200">
                  SLA {product.sla_hours}h
                </span>
              )}
              {volumeTiers.length > 0 && (
                <span className="rounded border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/10 px-1.5 py-0.5 text-[10px] text-[var(--accent-text)]">
                  Có giá sỉ
                </span>
              )}
              {product.warranty_label && (
                <span className="text-[11px] text-zinc-400">
                  {product.warranty_label}
                </span>
              )}
              {hasReviews && (
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                  <span className="font-mono font-semibold text-zinc-200">
                    {Number(product.avg_rating).toFixed(1)}
                  </span>
                  <span className="text-zinc-400">({product.review_count})</span>
                </span>
              )}
              {hasSales && (
                <span className="inline-flex items-center gap-1 text-zinc-400">
                  <ShoppingBag className="h-3 w-3 text-zinc-400" aria-hidden="true" />
                  <span>Đã giao {product.sold_count}</span>
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
          <div className="min-w-0">
            {isFreeMode ? (
              <>
                <p className="font-mono text-base font-bold tracking-wide text-emerald-400 tabular-nums">
                  MIỄN PHÍ
                </p>
                <p className="text-[11px] text-zinc-400">Không cần đăng nhập</p>
              </>
            ) : (
              <>
                <p className="font-mono text-lg font-bold tracking-tight text-[var(--text-primary)] tabular-nums">
                  {displayPrice.toLocaleString("vi-VN")} ₫
                </p>
                {hasDiscount && strikePrice && (
                  <p className="font-mono text-[11px] text-zinc-400 line-through tabular-nums">
                    {strikePrice.toLocaleString("vi-VN")} ₫
                  </p>
                )}
              </>
            )}
          </div>

          <div className="relative z-10 flex shrink-0 items-center gap-1.5">
            {!isFreeMode && (
              <ProductQuickViewButton
                product={product}
                categoryName={categoryName}
                referenceNowMs={referenceNowMs}
              />
            )}

            {canQuickAddToCart && (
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
            )}

            <Link
              href={`/store/${product.slug}`}
              className={`inline-flex h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition hover:brightness-110 active:scale-[0.98] sm:h-9 sm:px-3.5 ${
                isMaintenance
                  ? "border border-white/10 bg-white/5 text-slate-300"
                  : isFreeMode
                    ? "bg-emerald-500 text-zinc-950"
                    : "bg-[var(--accent-solid)] text-white"
              }`}
            >
              <span>{ctaLabel}</span>
              <ArrowUpRight
                className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0"
                aria-hidden="true"
              />
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}

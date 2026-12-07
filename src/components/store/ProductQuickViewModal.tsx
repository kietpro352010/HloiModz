"use client";

import { AutoHeight } from "@animate-ui/react/primitives/effects/auto-height";
import {
  motionTokens,
  useShouldReduceMotion,
} from "@animate-ui/react/utils/motion";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Eye,
  Flame,
  KeyRound,
  Package,
  Play,
  ShieldCheck,
  Sparkles,
  Tag,
  Wrench,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { GlidingPillIndicator } from "@/components/motion/MotionPrimitives";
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
  parseProductMediaItems,
  resolveBuyerProductSpecs,
} from "@/lib/utils/product-media";

export interface ProductQuickViewButtonProps {
  product: ProductPublic;
  categoryName?: string | null;
  referenceNowMs?: number;
}

export function ProductQuickViewButton({
  product,
  categoryName,
  referenceNowMs,
}: ProductQuickViewButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [imageIndex, setImageIndex] = useState(0);
  const [clientNowMs, setClientNowMs] = useState<number | undefined>(undefined);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pointerDownOnBackdropRef = useRef(false);
  const quickViewPillId = useId();
  const shouldReduceMotion = useShouldReduceMotion();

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

  const buyerSpecs = useMemo(
    () => resolveBuyerProductSpecs(product),
    [product]
  );

  const mediaItems = useMemo(
    () =>
      parseProductMediaItems(
        product.gallery_urls,
        product.thumbnail_url,
        buyerSpecs.previewVideoUrl,
        8
      ),
    [product.gallery_urls, product.thumbnail_url, buyerSpecs.previewVideoUrl]
  );

  const mode = product.product_mode ?? "paid_auto";
  const isMaintenance = product.operational_status === "maintenance";
  const isUpdating = product.operational_status === "updating";
  const isServiceMode = mode === "service";
  const isManualMode = mode === "paid_manual";
  const isFixedAuto = isFixedAutoProduct(product);
  const finiteStock = getRemainingStockLimit(product);
  const effectiveStock =
    finiteStock !== null ? finiteStock : product.available_keys;
  const allowPreorder = !isFixedAuto && product.allow_preorder === true;
  const isAvailable = isMaintenance
    ? false
    : mode === "paid_auto"
      ? product.is_on_sale &&
        (isFixedAuto
          ? finiteStock === null || finiteStock >= 1
          : product.available_keys >= 1 || allowPreorder)
      : product.is_on_sale && (finiteStock === null || finiteStock >= 1);

  const volumeTiers = useMemo(
    () => parseVolumeTiers(product.volume_tiers),
    [product.volume_tiers]
  );
  const serviceFields = useMemo(
    () => parseServiceFields(product.service_fields),
    [product.service_fields]
  );
  const priceInfo = useMemo(
    () =>
      resolveEffectiveUnitPriceClient(
        product,
        1,
        clientNowMs ?? referenceNowMs
      ),
    [product, clientNowMs, referenceNowMs]
  );

  const strikePrice = priceInfo.isFlashSaleActive
    ? product.price
    : typeof product.original_price === "number" &&
        product.original_price > priceInfo.unitPrice
      ? product.original_price
      : null;

  const hasVariantGroup = Boolean(product.variant_group?.trim());
  const canQuickAdd =
    mode !== "free_link" &&
    mode !== "free_direct" &&
    !isMaintenance &&
    isAvailable &&
    !hasVariantGroup;

  const safeImageIdx =
    mediaItems.length > 0 ? Math.min(imageIndex, mediaItems.length - 1) : 0;
  const activeMedia = mediaItems[safeImageIdx] ?? null;

  const closeModal = useCallback(() => {
    setIsOpen(false);
  }, []);

  const openModal = useCallback(() => {
    setImageIndex(0);
    setIsOpen(true);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open && typeof dialog.showModal === "function") {
        dialog.showModal();
      }
    } else if (dialog.open && typeof dialog.close === "function") {
      dialog.close();
    }
  }, [isOpen]);

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        aria-label={`Xem nhanh ${product.name}`}
        title="Xem nhanh ảnh & thông số"
        className="vault-surface inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-[var(--bg-primary)] text-zinc-300 transition hover:border-[var(--accent-primary)]/50 hover:text-white active:scale-[0.97] sm:h-9 sm:w-9"
      >
        <Eye className="h-4 w-4" aria-hidden="true" />
      </button>

      <AnimatePresence>
      {isOpen && (
        <dialog
          ref={dialogRef}
          aria-modal="true"
          aria-label={`Xem nhanh sản phẩm ${product.name}`}
          onClose={closeModal}
          onPointerDown={(e) => {
            pointerDownOnBackdropRef.current = e.target === dialogRef.current;
          }}
          onClick={(e) => {
            if (
              e.target === dialogRef.current &&
              pointerDownOnBackdropRef.current
            ) {
              closeModal();
            }
            pointerDownOnBackdropRef.current = false;
          }}
          className="vault-card m-auto w-[min(94vw,860px)] max-w-none overflow-hidden rounded-2xl border border-[var(--border-specular,rgba(255,255,255,0.16))] bg-[var(--bg-secondary)] p-0 text-[var(--text-primary)] shadow-2xl backdrop:bg-black/80 backdrop:backdrop-blur-sm"
        >
          <motion.div
            initial={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: motionTokens.scale.dialog, y: 10 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              shouldReduceMotion
                ? { opacity: 0, transition: motionTokens.transition.instant }
                : {
                    opacity: 0,
                    scale: 0.96,
                    y: 6,
                    transition: motionTokens.transition.dismiss,
                  }
            }
            transition={
              shouldReduceMotion
                ? motionTokens.transition.instant
                : motionTokens.spring.dialog
            }
            className="scroll-panel flex max-h-[90vh] flex-col overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
              <div className="flex min-w-0 items-center gap-2">
                <Sparkles
                  className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                  aria-hidden="true"
                />
                <span className="truncate text-xs font-semibold uppercase tracking-wider text-zinc-300">
                  {categoryName || "Xem nhanh sản phẩm"}
                </span>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Đóng xem nhanh"
                className="vault-surface inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[var(--bg-primary)] text-zinc-300 transition hover:border-white/25 hover:text-white sm:h-9 sm:w-9"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid gap-6 p-5 sm:p-6 md:grid-cols-12">
              <div className="space-y-2.5 md:col-span-6">
                <div className="vault-surface relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-white/10 bg-[var(--bg-primary)]">
                  {activeMedia ? (
                    activeMedia.kind === "video" ? (
                      <video
                        key={activeMedia.url}
                        src={activeMedia.url}
                        controls
                        playsInline
                        preload="metadata"
                        className="h-full w-full bg-black object-contain"
                      />
                    ) : (
                      <Image
                        src={activeMedia.url}
                        alt={`${product.name} — ảnh xem nhanh ${safeImageIdx + 1}`}
                        fill
                        sizes="(max-width: 768px) 92vw, 420px"
                        className="object-cover"
                      />
                    )
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[radial-gradient(circle_at_top,rgba(139,92,246,0.18),transparent_70%)]">
                      <Package
                        className="h-12 w-12 text-[var(--accent-primary)]/75"
                        aria-hidden="true"
                      />
                      <span className="text-xs text-zinc-400">
                        Chưa có ảnh xem trước
                      </span>
                    </div>
                  )}

                  {mediaItems.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setImageIndex(
                            (prev) => (prev - 1 + mediaItems.length) % mediaItems.length
                          )
                        }
                        aria-label="Media trước"
                        className="absolute top-1/2 left-2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-zinc-950/80 text-white transition hover:border-[var(--accent-primary)] sm:h-8 sm:w-8"
                      >
                        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setImageIndex((prev) => (prev + 1) % mediaItems.length)
                        }
                        aria-label="Media tiếp theo"
                        className="absolute top-1/2 right-2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-zinc-950/80 text-white transition hover:border-[var(--accent-primary)] sm:h-8 sm:w-8"
                      >
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>

                {mediaItems.length > 1 && (
                  <div className="grid grid-cols-4 gap-2">
                    {mediaItems.map((media, idx) => {
                      const isActiveThumb = idx === safeImageIdx;
                      return (
                        <button
                          key={`qv-${media.kind}-${media.url}`}
                          type="button"
                          onClick={() => setImageIndex(idx)}
                          aria-label={
                            media.kind === "video"
                              ? "Xem video giới thiệu"
                              : `Xem ảnh ${idx + 1}`
                          }
                          className={`vault-surface relative aspect-[16/10] overflow-hidden rounded-lg border transition ${
                            isActiveThumb
                              ? "border-[var(--accent-primary)]"
                              : "border-white/10 opacity-70 hover:opacity-100"
                          }`}
                        >
                          {isActiveThumb && (
                            <GlidingPillIndicator
                              layoutId={`${quickViewPillId}-thumb`}
                              className="pointer-events-none absolute inset-0 z-10 rounded-lg ring-2 ring-inset ring-[var(--accent-primary)]"
                            />
                          )}
                          {media.kind === "video" ? (
                            <span className="flex h-full w-full flex-col items-center justify-center gap-1 bg-zinc-900 text-[var(--accent-text)]">
                              <Play className="h-3.5 w-3.5 fill-current text-[var(--accent-primary)]" aria-hidden="true" />
                              <span className="font-mono text-[10px]">Video</span>
                            </span>
                          ) : (
                            <Image
                              src={media.url}
                              alt=""
                              fill
                              sizes="96px"
                              className="object-cover"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-col justify-between space-y-4 md:col-span-6">
                <AutoHeight
                  deps={[safeImageIdx, priceInfo.unitPrice]}
                  transition={motionTokens.spring.height}
                >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {product.badge_text && (
                      <span className="rounded-md border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--accent-text)]">
                        {product.badge_text}
                      </span>
                    )}
                    {isServiceMode ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-cyan-500/35 bg-cyan-500/12 px-2 py-0.5 text-[10px] font-semibold text-cyan-200 tabular-nums">
                        <Wrench className="h-3 w-3" aria-hidden="true" />
                        <span>
                          {finiteStock !== null
                            ? finiteStock > 0
                              ? `Thủ công · Còn ${finiteStock} suất`
                              : "Tạm hết suất"
                            : "Giao thủ công"}
                        </span>
                      </span>
                    ) : isManualMode ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/12 px-2 py-0.5 text-[10px] font-semibold text-sky-200 tabular-nums">
                        <ClipboardCheck className="h-3 w-3" aria-hidden="true" />
                        <span>
                          {finiteStock !== null
                            ? finiteStock > 0
                              ? `Thủ công · Còn ${finiteStock} suất`
                              : "Tạm hết suất"
                            : "Giao thủ công"}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 tabular-nums">
                        <KeyRound className="h-3 w-3" aria-hidden="true" />
                        <span>
                          {isFixedAuto
                            ? finiteStock !== null
                              ? finiteStock > 0
                                ? `Giao tự động · Còn ${finiteStock} suất`
                                : "Tạm hết hàng"
                              : "Giao tự động tức thì"
                            : product.available_keys > 0
                              ? `Còn ${product.available_keys} key`
                              : allowPreorder
                                ? "Nhận đặt trước"
                                : "Tạm hết hàng"}
                        </span>
                      </span>
                    )}
                    {(isMaintenance || isUpdating) && (
                      <span className="rounded-md border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                        {isMaintenance ? "Đang bảo trì" : "Đang cập nhật"}
                      </span>
                    )}
                  </div>

                  <h3 className="text-xl font-bold tracking-tight text-white">
                    {product.name}
                  </h3>

                  <p className="text-xs leading-relaxed text-zinc-300 sm:text-sm">
                    {product.short_description ||
                      "Sản phẩm số chính hãng, giao tự động và lưu giữ hóa đơn trọn đời."}
                  </p>

                  <div className="vault-surface rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5">
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <span className="font-mono text-2xl font-bold text-white tabular-nums">
                        {priceInfo.unitPrice.toLocaleString("vi-VN")} ₫
                      </span>
                      {strikePrice && (
                        <span className="font-mono text-xs text-zinc-400 line-through tabular-nums">
                          {strikePrice.toLocaleString("vi-VN")} ₫
                        </span>
                      )}
                      {priceInfo.isFlashSaleActive && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/20 px-2 py-0.5 text-[10px] font-bold text-orange-300">
                          <Flame className="h-3 w-3" aria-hidden="true" />
                          <span>Flash Sale</span>
                        </span>
                      )}
                    </div>

                    {volumeTiers.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--accent-text)]">
                        <Tag className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                        {volumeTiers.map((tier) => (
                          <span
                            key={tier.min_qty}
                            className="rounded border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/10 px-2 py-0.5 font-mono"
                          >
                            {tier.min_qty}+ = {tier.unit_price.toLocaleString("vi-VN")} ₫
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 text-xs text-zinc-300">
                    {(product.version_label || product.warranty_label) && (
                      <div className="flex flex-wrap gap-2 text-[11px]">
                        {product.version_label && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[var(--bg-primary)] px-2 py-1 font-mono text-cyan-300">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            <span>{product.version_label}</span>
                          </span>
                        )}
                        {product.warranty_label && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[var(--bg-primary)] px-2 py-1 text-emerald-300">
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                            <span>{product.warranty_label}</span>
                          </span>
                        )}
                      </div>
                    )}
                    <dl className="vault-surface grid grid-cols-2 gap-2 rounded-xl border border-white/[0.08] bg-[var(--bg-primary)]/80 p-3 text-[11px]">
                      <div>
                        <dt className="text-zinc-400">Hình thức cấp</dt>
                        <dd className="mt-0.5 truncate font-medium text-zinc-100">
                          {buyerSpecs.keyType}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-400">Thời hạn</dt>
                        <dd className="mt-0.5 truncate font-medium text-zinc-100">
                          {buyerSpecs.durationLabel}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-400">Tương thích</dt>
                        <dd className="mt-0.5 truncate font-medium text-zinc-100">
                          {buyerSpecs.compatibility}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-400">Bảo hành</dt>
                        <dd className="mt-0.5 truncate font-medium text-emerald-300">
                          {buyerSpecs.warrantyTerms}
                        </dd>
                      </div>
                    </dl>
                    {product.pre_purchase_note && (
                      <p className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                        {product.pre_purchase_note}
                      </p>
                    )}
                  </div>
                </div>
                </AutoHeight>

                <div className="flex flex-wrap items-center gap-2.5 border-t border-white/10 pt-4">
                  {canQuickAdd && (
                    <AddToCartButton
                      variant="button"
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
                    onClick={closeModal}
                    className="group/cta inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-4 text-xs font-semibold text-white transition hover:brightness-110 active:scale-[0.98] sm:min-h-10"
                  >
                    <span>
                      {hasVariantGroup
                        ? "Chọn gói & Mua ngay"
                        : "Xem chi tiết & Mua ngay"}
                    </span>
                    <ArrowUpRight
                      className="h-4 w-4 transition-transform duration-200 group-hover/cta:translate-x-0.5 group-hover/cta:-translate-y-0.5 motion-reduce:transition-none"
                      aria-hidden="true"
                    />
                  </Link>
                </div>
              </div>
            </div>
          </motion.div>
        </dialog>
      )}
      </AnimatePresence>
    </>
  );
}

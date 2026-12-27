"use client";

import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Gift,
  KeyRound,
  Layers,
  Package,
  Play,
  ShieldCheck,
  Swords,
  Video,
  X,
  ZoomIn,
} from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState, useMemo } from "react";
import { useOptionalPdpVariant } from "@/components/store/PdpVariantContext";
import { GAME_SERVICE_TYPE_META } from "@/lib/game/presets";
import type { GameServiceType } from "@/lib/supabase/types";
import {
  parseProductMediaItems,
  withLocalCatalogAssetVersion,
} from "@/lib/utils/product-media";

export interface ProductGalleryProps {
  productName: string;
  gallery: string[];
  previewVideoUrl?: string | null;
  slug?: string;
  categoryName?: string | null;
  gameServiceType?: GameServiceType | null;
  variantLabel?: string | null;
  slaLabel?: string | null;
  badgeText?: string | null;
  highlightSpecs?: Array<{ label: string; value: string }>;
  packageCount?: number;
  displayPrice?: number | null;
}

export function ProductGallery({
  productName: propProductName,
  gallery: propGallery,
  previewVideoUrl: propPreviewVideoUrl = null,
  categoryName = null,
  gameServiceType: propGameServiceType = null,
  variantLabel: propVariantLabel = null,
  slaLabel: propSlaLabel = null,
  badgeText: propBadgeText = null,
  highlightSpecs: propHighlightSpecs = [],
  packageCount = 0,
  displayPrice: propDisplayPrice = null,
}: ProductGalleryProps) {
  const pdpCtx = useOptionalPdpVariant();
  const activeV = pdpCtx?.activeVariant ?? null;

  const productName = activeV ? activeV.name : propProductName;
  const gallery = activeV ? activeV.gallery : propGallery;
  const previewVideoUrl = activeV ? activeV.previewVideoUrl : propPreviewVideoUrl;
  const gameServiceType = activeV ? activeV.gameServiceType : propGameServiceType;
  const variantLabel = activeV ? activeV.variantLabel : propVariantLabel;
  const slaLabel = activeV ? activeV.slaLabel : propSlaLabel;
  const badgeText = activeV ? activeV.badgeText : propBadgeText;
  const highlightSpecs = activeV ? activeV.highlightSpecs : propHighlightSpecs;
  const displayPrice = activeV
    ? activeV.isFree
      ? 0
      : activeV.effectiveBasePrice
    : propDisplayPrice;
  const activeVariantKey = activeV?.id ?? productName;

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [prevVariantKey, setPrevVariantKey] = useState(activeVariantKey);
  if (prevVariantKey !== activeVariantKey) {
    setPrevVariantKey(activeVariantKey);
    setSelectedIndex(0);
  }
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const lightboxRef = useRef<HTMLDialogElement | null>(null);

  const mediaItems = useMemo(
    () => parseProductMediaItems(gallery, undefined, previewVideoUrl, 8),
    [gallery, previewVideoUrl]
  );

  const totalItems = mediaItems.length;
  const hasVideo = mediaItems.some((item) => item.kind === "video");
  const safeIndex = totalItems > 0 ? Math.min(selectedIndex, totalItems - 1) : 0;
  const activeItem = mediaItems[safeIndex] ?? null;

  const goPrev = useCallback(() => {
    if (totalItems <= 1) return;
    setSelectedIndex((prev) => (prev - 1 + totalItems) % totalItems);
  }, [totalItems]);

  const goNext = useCallback(() => {
    if (totalItems <= 1) return;
    setSelectedIndex((prev) => (prev + 1) % totalItems);
  }, [totalItems]);

  const openLightbox = useCallback(() => {
    if (!activeItem) return;
    setLightboxOpen(true);
  }, [activeItem]);

  const closeLightbox = useCallback(() => {
    setLightboxOpen(false);
  }, []);

  useEffect(() => {
    const dialog = lightboxRef.current;
    if (!dialog) return;

    if (lightboxOpen) {
      if (!dialog.open && typeof dialog.showModal === "function") {
        dialog.showModal();
      }
    } else if (dialog.open && typeof dialog.close === "function") {
      dialog.close();
    }
  }, [lightboxOpen]);

  useEffect(() => {
    if (!lightboxOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setLightboxOpen(false);
      } else if (event.key === "ArrowLeft") {
        goPrev();
      } else if (event.key === "ArrowRight") {
        goNext();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lightboxOpen, goPrev, goNext]);

  return (
    <div className="space-y-2 sm:space-y-3">
      <div
        className={`vault-card group relative w-full overflow-hidden rounded-xl border border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)] sm:rounded-2xl ${
          activeItem
            ? "aspect-[16/9] sm:aspect-[16/10]"
            : "min-h-0 lg:min-h-[260px]"
        }`}
      >
        {activeItem ? (
          <>
            {activeItem.kind === "video" ? (
              <div
                key={`vid-${safeIndex}-${activeItem.url}`}
                className="ket-fade-up relative h-full w-full bg-black"
              >
                <video
                  src={activeItem.url}
                  controls
                  playsInline
                  preload="metadata"
                  aria-label={`${productName} — video xem trước`}
                  className="h-full w-full object-contain"
                />
                <span className="pointer-events-none absolute top-3 left-3 z-10 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-text)]">
                  <Video className="h-3 w-3 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>Video xem trước</span>
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={openLightbox}
                aria-label={`Phóng to ảnh ${safeIndex + 1} của ${productName}`}
                className="relative block h-full w-full cursor-zoom-in text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
              >
                <div
                  key={`img-${safeIndex}-${activeItem.url}`}
                  className="ket-fade-up relative h-full w-full"
                >
                  <Image
                    src={withLocalCatalogAssetVersion(activeItem.url)}
                    alt={`${productName} — ảnh ${safeIndex + 1}`}
                    fill
                    priority={safeIndex === 0}
                    fetchPriority={safeIndex === 0 ? "high" : undefined}
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    className="object-cover transition-transform duration-300 group-hover:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/55 via-transparent to-transparent"
                  />
                </div>
              </button>
            )}

            <button
              type="button"
              onClick={openLightbox}
              aria-label={
                hasVideo
                  ? "Mở chế độ xem kích thước lớn"
                  : "Mở chế độ xem ảnh lớn"
              }
              title="Phóng to"
              className="absolute top-3 right-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white/95 text-slate-800 transition hover:border-[var(--accent-primary)]/60 hover:text-slate-900 sm:h-8 sm:w-8"
            >
              <ZoomIn className="h-4 w-4" aria-hidden="true" />
            </button>

            {totalItems > 1 && (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label={hasVideo ? "Media trước" : "Ảnh trước"}
                  className="absolute top-1/2 left-3 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-900 opacity-95 transition hover:border-[var(--accent-primary)]/60 hover:bg-white sm:h-9 sm:w-9 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label={hasVideo ? "Media tiếp theo" : "Ảnh tiếp theo"}
                  className="absolute top-1/2 right-3 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-900 opacity-95 transition hover:border-[var(--accent-primary)]/60 hover:bg-white sm:h-9 sm:w-9 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-full border border-slate-200 bg-white/95 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-800 tabular-nums">
                  {safeIndex + 1} / {totalItems}
                </span>
              </>
            )}
          </>
        ) : (
          <div
            data-testid="pdp-branded-visual-card"
            className="relative flex h-full w-full flex-col justify-between gap-2 overflow-hidden bg-gradient-to-br from-[#F2F7FF] via-white to-[#E6F0FF] p-3 dark:from-[#0C1324] dark:via-[#111A2E] dark:to-[#09101F] lg:min-h-[260px] lg:gap-3 lg:p-5"
          >
            <div className="relative z-[1] flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900/15 bg-white/95 px-2.5 py-1 text-[10.5px] font-semibold text-[#1447E6] dark:border-white/15 dark:bg-[#161F33] dark:text-[#60A5FA]">
                {gameServiceType === "boosting" ? (
                  <Swords className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : gameServiceType === "item" ? (
                  <Gift className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : gameServiceType === "account" ||
                  gameServiceType === "account_random" ? (
                  <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Package className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {categoryName?.trim() ||
                    (gameServiceType && gameServiceType !== "other"
                      ? GAME_SERVICE_TYPE_META[gameServiceType].label
                      : "Shop ZeroxHL")}
                </span>
              </span>

              {packageCount > 1 ? (
                <span className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50/90 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#1447E6] dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-blue-300">
                  <Layers className="h-3 w-3" aria-hidden="true" />
                  <span>{packageCount} gói tùy chọn</span>
                </span>
              ) : badgeText?.trim() ? (
                <span className="rounded-lg border border-slate-200 bg-white/90 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-700 dark:border-white/15 dark:bg-[#161F33] dark:text-slate-200">
                  {badgeText.trim()}
                </span>
              ) : null}
            </div>

            <div className="relative z-[1] my-auto hidden space-y-2 py-2 lg:block lg:space-y-3">
              {variantLabel?.trim() && (
                <span className="inline-flex items-center rounded-md bg-[#1447E6]/10 px-2 py-0.5 text-[11px] font-semibold text-[#1447E6] dark:bg-[#3B82F6]/20 dark:text-[#93C5FD]">
                  Gói đang xem: {variantLabel.trim()}
                </span>
              )}
              <p className="line-clamp-2 text-base font-bold leading-snug tracking-tight text-slate-900 dark:text-white sm:text-xl">
                {productName}
              </p>

              {highlightSpecs.length > 0 && (
                <div className="hidden flex-wrap gap-1.5 sm:flex">
                  {highlightSpecs.slice(0, 3).map((spec, idx) => (
                    <span
                      key={`${spec.label}-${spec.value}-${idx}`}
                      className="inline-flex max-w-full items-center truncate rounded-md border border-slate-900/10 bg-white/90 px-2 py-0.5 text-[10.5px] font-medium text-slate-700 dark:border-white/10 dark:bg-[#161F33]/90 dark:text-slate-200"
                    >
                      <span className="truncate">
                        {spec.label ? `${spec.label}: ${spec.value}` : spec.value}
                      </span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="relative z-[1] flex flex-wrap items-center justify-between gap-2 border-t border-slate-900/10 pt-2 text-[11px] dark:border-white/10 lg:pt-2.5">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                {slaLabel?.trim() ? (
                  <>
                    <Clock
                      className="h-3.5 w-3.5 shrink-0 text-[#1447E6] dark:text-[#60A5FA]"
                      aria-hidden="true"
                    />
                    <span className="truncate">{slaLabel.trim()}</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck
                      className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>Cập nhật tiến độ &amp; ảnh bàn giao</span>
                  </>
                )}
              </span>

              {typeof displayPrice === "number" && displayPrice > 0 ? (
                <span className="hidden rounded-lg bg-[#1447E6] px-2.5 py-0.5 font-mono text-xs font-bold text-white tabular-nums dark:bg-[#2563EB] lg:inline-flex">
                  {displayPrice.toLocaleString("vi-VN")} ₫
                </span>
              ) : (
                <span className="hidden font-mono text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 lg:inline">
                  Shop ZeroxHL
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {totalItems > 1 && (
        <div className="hidden space-y-2.5 sm:block">
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono text-[11px] text-slate-500 tabular-nums">
              {hasVideo ? "Media" : "Ảnh"} {safeIndex + 1} / {totalItems}
            </p>
            <button
              type="button"
              onClick={openLightbox}
              className="inline-flex min-h-9 items-center gap-1 text-[11px] font-medium text-[var(--accent-text)] hover:underline"
            >
              <ZoomIn className="h-3 w-3" aria-hidden="true" />
              <span>Xem kích thước lớn</span>
            </button>
          </div>
          <div
            role="group"
            aria-label="Chọn ảnh hoặc video xem trước sản phẩm"
            className={`grid gap-1.5 sm:gap-2.5 ${
              totalItems <= 4 ? "grid-cols-4" : "grid-cols-5"
            }`}
          >
            {mediaItems.map((item, index) => {
              const isActive = index === safeIndex;
              return (
                <button
                  key={`${item.kind}-${item.url}`}
                  type="button"
                  aria-pressed={isActive}
                  aria-label={
                    item.kind === "video"
                      ? `Xem video giới thiệu ${productName}`
                      : `Xem ảnh ${index + 1} của ${productName}`
                  }
                  onClick={() => setSelectedIndex(index)}
                  className={`vault-surface relative aspect-[16/10] overflow-hidden rounded-xl border bg-[var(--bg-secondary)] transition-all ${
                    isActive
                      ? "border-[var(--accent-primary)] ring-2 ring-inset ring-[var(--accent-primary)] shadow-[0_0_16px_-6px_var(--accent-primary)]"
                      : "border-slate-200 opacity-75 hover:border-slate-200 hover:opacity-100"
                  }`}
                >
                  {item.kind === "video" ? (
                    <span className="flex h-full w-full flex-col items-center justify-center gap-1 bg-white/95 text-[var(--accent-text)]">
                      <Play className="h-4 w-4 fill-current text-[var(--accent-primary)]" aria-hidden="true" />
                      <span className="font-mono text-[10px] font-semibold uppercase">Video</span>
                    </span>
                  ) : (
                    <Image
                      src={withLocalCatalogAssetVersion(item.url)}
                      alt={`${productName} thumbnail ${index + 1}`}
                      fill
                      loading="eager"
                      sizes="(max-width: 640px) 25vw, 120px"
                      className="object-cover"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <dialog
        ref={lightboxRef}
        aria-modal="true"
        aria-label={`Trình xem media ${productName}`}
        onClose={closeLightbox}
        onClick={(e) => {
          if (e.target === lightboxRef.current) {
            closeLightbox();
          }
        }}
        className="vault-card m-auto w-[min(96vw,1080px)] max-w-none overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-0 text-slate-900 shadow-2xl backdrop:bg-black/85 backdrop:backdrop-blur-sm"
      >
        {lightboxOpen && activeItem && (
          <div className="flex flex-col">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {productName}
                </p>
                <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                  Media {safeIndex + 1} / {totalItems} · Dùng phím mũi tên hoặc Esc để đóng
                </p>
              </div>
              <button
                type="button"
                onClick={closeLightbox}
                aria-label="Đóng trình xem media"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-100/80 text-slate-600 transition hover:border-slate-200 hover:text-slate-900 sm:h-9 sm:w-9"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="relative aspect-[16/9] max-h-[72vh] w-full bg-black">
              {activeItem.kind === "video" ? (
                <video
                  key={`lb-vid-${activeItem.url}`}
                  src={activeItem.url}
                  controls
                  autoPlay
                  playsInline
                  preload="metadata"
                  className="h-full w-full object-contain"
                />
              ) : (
                <Image
                  src={withLocalCatalogAssetVersion(activeItem.url)}
                  alt={`${productName} — ảnh phóng to ${safeIndex + 1}`}
                  fill
                  sizes="96vw"
                  className="object-contain"
                />
              )}
              {totalItems > 1 && (
                <>
                  <button
                    type="button"
                    onClick={goPrev}
                    aria-label="Media trước trong trình phóng to"
                    className="absolute top-1/2 left-4 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-900 transition hover:border-[var(--accent-primary)] hover:bg-white"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    aria-label="Media tiếp theo trong trình phóng to"
                    className="absolute top-1/2 right-4 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-900 transition hover:border-[var(--accent-primary)] hover:bg-white"
                  >
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>

            {totalItems > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto border-t border-slate-200 bg-[var(--bg-secondary)] px-4 py-3">
                {mediaItems.map((item, index) => {
                  const isActive = index === safeIndex;
                  return (
                    <button
                      key={`lb-${item.kind}-${item.url}`}
                      type="button"
                      onClick={() => setSelectedIndex(index)}
                      aria-label={`Chọn media ${index + 1}`}
                      className={`relative h-12 w-20 shrink-0 overflow-hidden rounded-lg border transition ${
                        isActive
                          ? "border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/40"
                          : "border-slate-200 opacity-65 hover:opacity-100"
                      }`}
                    >
                      {item.kind === "video" ? (
                        <span className="flex h-full w-full items-center justify-center gap-1 bg-white text-[var(--accent-text)]">
                          <Play className="h-3.5 w-3.5 fill-current text-[var(--accent-primary)]" aria-hidden="true" />
                          <span className="font-mono text-[10px]">Video</span>
                        </span>
                      ) : (
                        <Image
                          src={withLocalCatalogAssetVersion(item.url)}
                          alt=""
                          fill
                          sizes="80px"
                          className="object-cover"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </dialog>
    </div>
  );
}

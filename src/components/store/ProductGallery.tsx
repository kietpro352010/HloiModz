"use client";

import { useShouldReduceMotion } from "@animate-ui/react/utils/motion";
import { ChevronLeft, ChevronRight, Package, Play, Video, X, ZoomIn } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  GlidingPillIndicator,
  MOTION_SPRINGS,
} from "@/components/motion/MotionPrimitives";
import { parseProductMediaItems } from "@/lib/utils/product-media";

export interface ProductGalleryProps {
  productName: string;
  gallery: string[];
  previewVideoUrl?: string | null;
  slug?: string;
}

export function ProductGallery({
  productName,
  gallery,
  previewVideoUrl = null,
}: ProductGalleryProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const lightboxRef = useRef<HTMLDialogElement | null>(null);
  const thumbPillId = useId();
  const shouldReduceMotion = useShouldReduceMotion();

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
    <div className="space-y-3">
      <div className="vault-card group relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)]">
        {activeItem ? (
          <>
            {activeItem.kind === "video" ? (
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div
                  key={`vid-${safeIndex}-${activeItem.url}`}
                  initial={
                    shouldReduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, filter: "blur(5px)" }
                  }
                  animate={
                    shouldReduceMotion
                      ? { opacity: 1 }
                      : {
                          opacity: 1,
                          filter: "blur(0px)",
                          transitionEnd: { filter: "none" },
                        }
                  }
                  exit={
                    shouldReduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, filter: "blur(4px)" }
                  }
                  transition={MOTION_SPRINGS.pop}
                  className="relative h-full w-full bg-black"
                >
                  <video
                    src={activeItem.url}
                    controls
                    playsInline
                    preload="metadata"
                    aria-label={`${productName} — video xem trước`}
                    className="h-full w-full object-contain"
                  />
                  <span className="pointer-events-none absolute top-3 left-3 z-10 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-text)] backdrop-blur-md">
                    <Video className="h-3 w-3 text-[var(--accent-primary)]" aria-hidden="true" />
                    <span>Video xem trước</span>
                  </span>
                </motion.div>
              </AnimatePresence>
            ) : (
              <button
                type="button"
                onClick={openLightbox}
                aria-label={`Phóng to ảnh ${safeIndex + 1} của ${productName}`}
                className="relative block h-full w-full cursor-zoom-in text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
              >
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.div
                    key={`img-${safeIndex}-${activeItem.url}`}
                    initial={
                      shouldReduceMotion
                        ? { opacity: 0 }
                        : { opacity: 0, filter: "blur(6px)", scale: 1.015 }
                    }
                    animate={
                      shouldReduceMotion
                        ? { opacity: 1 }
                        : {
                            opacity: 1,
                            filter: "blur(0px)",
                            scale: 1,
                            transitionEnd: { filter: "none" },
                          }
                    }
                    exit={
                      shouldReduceMotion
                        ? { opacity: 0 }
                        : { opacity: 0, filter: "blur(4px)", scale: 0.99 }
                    }
                    transition={MOTION_SPRINGS.pop}
                    className="relative h-full w-full"
                  >
                    <Image
                      src={activeItem.url}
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
                  </motion.div>
                </AnimatePresence>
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
              className="absolute top-3 right-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-800 backdrop-blur-md transition hover:border-[var(--accent-primary)]/60 hover:text-slate-900 sm:h-8 sm:w-8"
            >
              <ZoomIn className="h-4 w-4" aria-hidden="true" />
            </button>

            {totalItems > 1 && (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label={hasVideo ? "Media trước" : "Ảnh trước"}
                  className="absolute top-1/2 left-3 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-900 opacity-90 backdrop-blur-md transition hover:border-[var(--accent-primary)]/60 hover:bg-white sm:h-9 sm:w-9 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label={hasVideo ? "Media tiếp theo" : "Ảnh tiếp theo"}
                  className="absolute top-1/2 right-3 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-900 opacity-90 backdrop-blur-md transition hover:border-[var(--accent-primary)]/60 hover:bg-white sm:h-9 sm:w-9 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-800 backdrop-blur-md tabular-nums">
                  {safeIndex + 1} / {totalItems}
                </span>
              </>
            )}
          </>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[radial-gradient(circle_at_top,rgba(168,85,247,0.22),transparent_65%),radial-gradient(circle_at_bottom_right,rgba(59,130,246,0.16),transparent_60%)]">
            <Package
              className="h-14 w-14 text-[var(--accent-primary)]/80"
              aria-hidden="true"
            />
            <span className="text-xs text-slate-500">
              Chưa có ảnh hoặc video xem trước
            </span>
          </div>
        )}
      </div>

      {totalItems > 1 && (
        <div className="space-y-2.5">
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
            className="grid grid-cols-4 gap-2.5 sm:grid-cols-5"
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
                      ? "border-[var(--accent-primary)] shadow-[0_0_16px_-6px_var(--accent-primary)]"
                      : "border-slate-200 opacity-75 hover:border-slate-200 hover:opacity-100"
                  }`}
                >
                  {isActive && (
                    <GlidingPillIndicator
                      layoutId={thumbPillId}
                      className="pointer-events-none absolute inset-0 z-10 rounded-xl ring-2 ring-inset ring-[var(--accent-primary)]"
                    />
                  )}
                  {item.kind === "video" ? (
                    <span className="flex h-full w-full flex-col items-center justify-center gap-1 bg-white/95 text-[var(--accent-text)]">
                      <Play className="h-4 w-4 fill-current text-[var(--accent-primary)]" aria-hidden="true" />
                      <span className="font-mono text-[10px] font-semibold uppercase">Video</span>
                    </span>
                  ) : (
                    <Image
                      src={item.url}
                      alt={`${productName} thumbnail ${index + 1}`}
                      fill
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
                  src={activeItem.url}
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
                    className="absolute top-1/2 left-4 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-900 backdrop-blur transition hover:border-[var(--accent-primary)] hover:bg-white"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    aria-label="Media tiếp theo trong trình phóng to"
                    className="absolute top-1/2 right-4 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-900 backdrop-blur transition hover:border-[var(--accent-primary)] hover:bg-white"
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
                          src={item.url}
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

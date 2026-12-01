"use client";

import { useShouldReduceMotion } from "@animate-ui/react/utils/motion";
import { ChevronLeft, ChevronRight, Package, X, ZoomIn } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  GlidingPillIndicator,
  MOTION_SPRINGS,
} from "@/components/motion/MotionPrimitives";

export interface ProductGalleryProps {
  productName: string;
  gallery: string[];
  slug?: string;
}

export function ProductGallery({
  productName,
  gallery,
}: ProductGalleryProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const lightboxRef = useRef<HTMLDialogElement | null>(null);
  const thumbPillId = useId();
  const shouldReduceMotion = useShouldReduceMotion();

  const totalImages = gallery.length;
  const safeIndex = totalImages > 0 ? Math.min(selectedIndex, totalImages - 1) : 0;
  const activeUrl = gallery[safeIndex] ?? null;

  const goPrev = useCallback(() => {
    if (totalImages <= 1) return;
    setSelectedIndex((prev) => (prev - 1 + totalImages) % totalImages);
  }, [totalImages]);

  const goNext = useCallback(() => {
    if (totalImages <= 1) return;
    setSelectedIndex((prev) => (prev + 1) % totalImages);
  }, [totalImages]);

  const openLightbox = useCallback(() => {
    if (!activeUrl) return;
    setLightboxOpen(true);
  }, [activeUrl]);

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
      <div className="group relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-white/10 bg-[var(--bg-secondary)]">
        {activeUrl ? (
          <>
            <button
              type="button"
              onClick={openLightbox}
              aria-label={`Phóng to ảnh ${safeIndex + 1} của ${productName}`}
              className="relative block h-full w-full cursor-zoom-in text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
            >
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div
                  key={activeUrl}
                  initial={
                    shouldReduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, filter: "blur(6px)", scale: 1.015 }
                  }
                  animate={{ opacity: 1, filter: "blur(0px)", scale: 1 }}
                  exit={
                    shouldReduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, filter: "blur(4px)", scale: 0.99 }
                  }
                  transition={MOTION_SPRINGS.pop}
                  className="relative h-full w-full"
                >
                  <Image
                    src={activeUrl}
                    alt={`${productName} — ảnh ${safeIndex + 1}`}
                    fill
                    priority={safeIndex === 0}
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                </motion.div>
              </AnimatePresence>
            </button>

            <button
              type="button"
              onClick={openLightbox}
              aria-label="Mở chế độ xem ảnh lớn"
              title="Phóng to ảnh"
              className="absolute top-3 right-3 z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-zinc-950/75 text-zinc-200 backdrop-blur-md transition hover:border-[var(--accent-primary)]/60 hover:text-white"
            >
              <ZoomIn className="h-4 w-4" aria-hidden="true" />
            </button>

            {totalImages > 1 && (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label="Ảnh trước"
                  className="absolute top-1/2 left-3 z-10 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-zinc-950/75 text-zinc-100 opacity-90 backdrop-blur-md transition hover:border-[var(--accent-primary)]/60 hover:bg-zinc-900 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label="Ảnh tiếp theo"
                  className="absolute top-1/2 right-3 z-10 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-zinc-950/75 text-zinc-100 opacity-90 backdrop-blur-md transition hover:border-[var(--accent-primary)]/60 hover:bg-zinc-900 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-full border border-white/15 bg-zinc-950/80 px-2.5 py-0.5 font-mono text-[11px] font-medium text-zinc-200 backdrop-blur-md tabular-nums">
                  {safeIndex + 1} / {totalImages}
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
            <span className="text-xs text-slate-400">
              Chưa có ảnh xem trước
            </span>
          </div>
        )}
      </div>

      {totalImages > 1 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono text-[11px] text-slate-400 tabular-nums">
              Ảnh {safeIndex + 1} / {totalImages}
            </p>
            <button
              type="button"
              onClick={openLightbox}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-primary)] hover:underline"
            >
              <ZoomIn className="h-3 w-3" aria-hidden="true" />
              <span>Xem kích thước lớn</span>
            </button>
          </div>
          <div
            role="group"
            aria-label="Chọn ảnh xem trước sản phẩm"
            className="grid grid-cols-4 gap-2.5 sm:grid-cols-5"
          >
            {gallery.map((imgUrl, index) => {
              const isActive = index === safeIndex;
              return (
                <button
                  key={imgUrl}
                  type="button"
                  aria-pressed={isActive}
                  aria-label={`Xem ảnh ${index + 1} của ${productName}`}
                  onClick={() => setSelectedIndex(index)}
                  className={`relative aspect-[16/10] overflow-hidden rounded-xl border bg-[var(--bg-secondary)] transition-all ${
                    isActive
                      ? "border-[var(--accent-primary)]"
                      : "border-white/10 opacity-75 hover:border-white/30 hover:opacity-100"
                  }`}
                >
                  {isActive && (
                    <GlidingPillIndicator
                      layoutId={thumbPillId}
                      className="pointer-events-none absolute inset-0 z-10 rounded-xl ring-2 ring-inset ring-[var(--accent-primary)]"
                    />
                  )}
                  <Image
                    src={imgUrl}
                    alt={`${productName} thumbnail ${index + 1}`}
                    fill
                    sizes="(max-width: 640px) 25vw, 120px"
                    className="object-cover"
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}

      <dialog
        ref={lightboxRef}
        aria-modal="true"
        aria-label={`Trình xem ảnh ${productName}`}
        onClose={closeLightbox}
        onClick={(e) => {
          if (e.target === lightboxRef.current) {
            closeLightbox();
          }
        }}
        className="m-auto w-[min(96vw,1080px)] max-w-none overflow-hidden rounded-2xl border border-white/15 bg-zinc-950 p-0 text-zinc-100 shadow-2xl backdrop:bg-black/85 backdrop:backdrop-blur-sm"
      >
        {lightboxOpen && activeUrl && (
          <div className="flex flex-col">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">
                  {productName}
                </p>
                <p className="font-mono text-[11px] text-zinc-400 tabular-nums">
                  Ảnh {safeIndex + 1} / {totalImages} · Dùng phím mũi tên hoặc Esc để đóng
                </p>
              </div>
              <button
                type="button"
                onClick={closeLightbox}
                aria-label="Đóng trình xem ảnh"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-300 transition hover:border-white/25 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="relative aspect-[16/9] max-h-[72vh] w-full bg-black">
              <Image
                src={activeUrl}
                alt={`${productName} — ảnh phóng to ${safeIndex + 1}`}
                fill
                sizes="96vw"
                className="object-contain"
              />
              {totalImages > 1 && (
                <>
                  <button
                    type="button"
                    onClick={goPrev}
                    aria-label="Ảnh trước trong trình phóng to"
                    className="absolute top-1/2 left-4 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-zinc-950/80 text-white backdrop-blur transition hover:border-[var(--accent-primary)] hover:bg-zinc-900"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    aria-label="Ảnh tiếp theo trong trình phóng to"
                    className="absolute top-1/2 right-4 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-zinc-950/80 text-white backdrop-blur transition hover:border-[var(--accent-primary)] hover:bg-zinc-900"
                  >
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>

            {totalImages > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto border-t border-white/10 bg-[var(--bg-secondary)] px-4 py-3">
                {gallery.map((imgUrl, index) => {
                  const isActive = index === safeIndex;
                  return (
                    <button
                      key={`lb-${imgUrl}`}
                      type="button"
                      onClick={() => setSelectedIndex(index)}
                      aria-label={`Chọn ảnh phóng to ${index + 1}`}
                      className={`relative h-12 w-20 shrink-0 overflow-hidden rounded-lg border transition ${
                        isActive
                          ? "border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/40"
                          : "border-white/10 opacity-65 hover:opacity-100"
                      }`}
                    >
                      <Image
                        src={imgUrl}
                        alt=""
                        fill
                        sizes="80px"
                        className="object-cover"
                      />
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

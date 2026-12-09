"use client";

import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import Image from "next/image";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { canOptimizeNextImageSrc } from "@/lib/utils/product-media";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";

export interface HeroCarouselSlide {
  src: string;
  alt: string;
  stepBadge: string;
  title: string;
  description: string;
}

const DEFAULT_SLIDE_1_SRC = "/videos/hero-workflow-poster.png";
const AUTO_SCROLL_MS = 4500;

const DEFAULT_HERO_CAROUSEL_SLIDES: readonly HeroCarouselSlide[] = [
  {
    src: DEFAULT_SLIDE_1_SRC,
    alt: "Bước 1: Chọn sản phẩm tự động hoặc thủ công và nạp ví VietQR",
    stepBadge: "01 · Chọn sản phẩm",
    title: "Chọn sản phẩm & Nạp số dư ví",
    description:
      "Lọc nhanh sản phẩm tự động hoặc thủ công, nạp ví VietQR minh bạch.",
  },
  {
    src: "/videos/slot-gojo-poster.png",
    alt: "Bước 2: Thanh toán bằng số dư ví và xử lý giao hàng nhanh chóng",
    stepBadge: "02 · Thanh toán & Giao hàng",
    title: "Thanh toán & Giao hàng nhanh chóng",
    description:
      "Sản phẩm tự động giao tức thì 24/7; sản phẩm thủ công xử lý chuẩn xác.",
  },
  {
    src: "/videos/slot-leon-poster.png",
    alt: "Bước 3: Nhận sản phẩm, xem hướng dẫn và lưu hóa đơn trọn đời",
    stepBadge: "03 · Nhận sản phẩm",
    title: "Nhận sản phẩm & Lưu hóa đơn trọn đời",
    description:
      "Mọi đơn hàng và tài nguyên bàn giao lưu an toàn trong tài khoản của bạn.",
  },
] as const;

function sanitizeSlideImageUrl(
  candidate: string | null | undefined,
  fallback: string
): string {
  if (!candidate) return fallback;
  const trimmed = candidate.trim();
  if (
    !trimmed ||
    trimmed.toLowerCase().endsWith(".mp4") ||
    trimmed.toLowerCase().endsWith(".webm")
  ) {
    return fallback;
  }
  return isSafePublicMediaUrl(trimmed) ? trimmed : fallback;
}

function subscribeReducedMotion(onStoreChange: () => void): () => void {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return () => {};
  }
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", onStoreChange);
  return () => mq.removeEventListener("change", onStoreChange);
}

function getReducedMotionSnapshot(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getFalseServerSnapshot(): boolean {
  return false;
}

export interface HeroLivePreviewProps {
  videoUrl?: string | null;
  posterUrl?: string | null;
  caption?: string;
  slides?: readonly HeroCarouselSlide[];
  defaultMode?: "interactive" | "video";
}

export interface HeroWorkflowVideoPanelProps {
  videoUrl?: string | null;
  posterUrl?: string | null;
  caption?: string;
  slides?: readonly HeroCarouselSlide[];
  onSwitchInteractive?: () => void;
}

function HeroUnifiedCarousel({
  posterUrl,
  caption,
  slides,
}: {
  posterUrl?: string | null;
  caption?: string;
  slides?: readonly HeroCarouselSlide[];
}) {
  const resolvedSlides = useMemo<HeroCarouselSlide[]>(() => {
    const source =
      slides && slides.length === 3 ? slides : DEFAULT_HERO_CAROUSEL_SLIDES;
    const customSlide1 = sanitizeSlideImageUrl(posterUrl, source[0]!.src);
    return source.map((slide, idx) => ({
      ...slide,
      src:
        idx === 0 && customSlide1 !== DEFAULT_SLIDE_1_SRC
          ? customSlide1
          : sanitizeSlideImageUrl(slide.src, DEFAULT_HERO_CAROUSEL_SLIDES[idx]!.src),
    }));
  }, [posterUrl, slides]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [manualResetNonce, setManualResetNonce] = useState(0);
  const [isInView, setIsInView] = useState(true);
  const [isDocHidden, setIsDocHidden] = useState(false);

  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getFalseServerSnapshot
  );

  const rootRef = useRef<HTMLDivElement | null>(null);
  const pointerStartXRef = useRef<number | null>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsInView(entry.isIntersecting);
        }
      },
      { threshold: 0.2 }
    );
    observer.observe(el);

    const handleVisibility = () => {
      setIsDocHidden(document.hidden);
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  const canAutoScroll = !reducedMotion && isInView && !isDocHidden;

  useEffect(() => {
    if (!canAutoScroll) return;

    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % resolvedSlides.length);
    }, AUTO_SCROLL_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [activeIndex, canAutoScroll, manualResetNonce, resolvedSlides.length]);

  const safeIndex = activeIndex % resolvedSlides.length;
  const activeSlide = resolvedSlides[safeIndex] ?? resolvedSlides[0]!;

  function goToSlide(nextIdx: number) {
    const normalized =
      ((nextIdx % resolvedSlides.length) + resolvedSlides.length) %
      resolvedSlides.length;
    setActiveIndex(normalized);
    setManualResetNonce((n) => n + 1);
  }

  return (
    <section
      ref={rootRef}
      data-testid="hero-showcase-carousel"
      data-slide-count={resolvedSlides.length}
      data-active-slide={safeIndex + 1}
      aria-roledescription="carousel"
      aria-label="Trải nghiệm quy trình mua và nhận sản phẩm"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          goToSlide(safeIndex - 1);
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          goToSlide(safeIndex + 1);
        }
      }}
      className="vault-card relative overflow-hidden rounded-2xl border border-white/[0.1] bg-[var(--bg-secondary)] shadow-2xl shadow-black/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]"
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[var(--bg-primary)]/90 px-3.5 py-2.5 sm:px-4 sm:py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]"
          />
          <Sparkles
            className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]"
            aria-hidden="true"
          />
          <p className="truncate text-xs font-semibold tracking-tight text-zinc-100">
            {caption?.trim() || "Trải nghiệm mua & nhận sản phẩm"}
          </p>
        </div>

        <span className="shrink-0 rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-300 tabular-nums">
          0{safeIndex + 1} / 0{resolvedSlides.length}
        </span>
      </div>

      {/* 3-Image Auto-Scrolling Track with Swipe + Prev/Next */}
      <div
        className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--bg-primary)] touch-pan-y select-none"
        onPointerDown={(e) => {
          pointerStartXRef.current = e.clientX;
        }}
        onPointerUp={(e) => {
          if (pointerStartXRef.current === null) return;
          const deltaX = e.clientX - pointerStartXRef.current;
          pointerStartXRef.current = null;
          if (Math.abs(deltaX) >= 36) {
            goToSlide(deltaX < 0 ? safeIndex + 1 : safeIndex - 1);
          }
        }}
        onPointerCancel={() => {
          pointerStartXRef.current = null;
        }}
      >
        <div
          className="flex h-full w-full transition-transform duration-500 ease-out"
          style={{
            transform: `translate3d(-${safeIndex * 100}%, 0, 0)`,
          }}
        >
          {resolvedSlides.map((slide, idx) => (
            <div
              key={`${slide.stepBadge}-${idx}`}
              data-testid={`hero-carousel-slide-${idx + 1}`}
              aria-hidden={idx !== safeIndex}
              className="relative h-full w-full shrink-0"
            >
              <Image
                src={slide.src}
                alt={slide.alt}
                fill
                preload={idx === 0}
                fetchPriority={idx === 0 ? "high" : "auto"}
                unoptimized={!canOptimizeNextImageSrc(slide.src)}
                sizes="(max-width: 1024px) 100vw, 42vw"
                className="object-cover"
              />
            </div>
          ))}
        </div>

        {/* Manual Prev / Next Navigation Buttons */}
        <button
          type="button"
          onClick={() => goToSlide(safeIndex - 1)}
          aria-label="Ảnh trước"
          data-testid="hero-carousel-prev"
          className="absolute top-1/2 left-2.5 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-[var(--bg-primary)]/80 text-zinc-100 backdrop-blur-md transition hover:border-[var(--accent-primary)]/60 hover:bg-[var(--bg-primary)] hover:text-white active:scale-95 sm:h-9 sm:w-9"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => goToSlide(safeIndex + 1)}
          aria-label="Ảnh tiếp theo"
          data-testid="hero-carousel-next"
          className="absolute top-1/2 right-2.5 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-[var(--bg-primary)]/80 text-zinc-100 backdrop-blur-md transition hover:border-[var(--accent-primary)]/60 hover:bg-[var(--bg-primary)] hover:text-white active:scale-95 sm:h-9 sm:w-9"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Caption & 3 Slide Indicator Controls */}
      <div className="flex flex-col gap-3 border-t border-white/[0.08] bg-[var(--bg-primary)]/90 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1 space-y-0.5">
          <span className="inline-flex items-center rounded border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-text)]">
            {activeSlide.stepBadge}
          </span>
          <p className="truncate text-xs font-semibold text-zinc-100">
            {activeSlide.title}
          </p>
          <p className="truncate text-[11px] text-zinc-400">
            {activeSlide.description}
          </p>
        </div>

        <div
          role="group"
          aria-label="Chọn ảnh minh họa"
          className="flex shrink-0 items-center gap-1.5 self-start sm:self-center"
        >
          {resolvedSlides.map((slide, idx) => {
            const isActive = idx === safeIndex;
            return (
              <button
                key={slide.stepBadge}
                type="button"
                onClick={() => goToSlide(idx)}
                aria-label={`Xem ảnh ${idx + 1}: ${slide.title}`}
                aria-current={isActive ? "true" : undefined}
                data-testid={`hero-carousel-dot-${idx + 1}`}
                className={`inline-flex h-7 items-center justify-center rounded-full px-1 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]`}
              >
                <span
                  aria-hidden="true"
                  className={`block h-2 rounded-full transition-all duration-300 ${
                    isActive
                      ? "w-7 bg-[var(--accent-primary)]"
                      : "w-2 bg-zinc-600 hover:bg-zinc-400"
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function HeroWorkflowVideoPanel({
  videoUrl,
  posterUrl,
  caption,
  slides,
  onSwitchInteractive,
}: HeroWorkflowVideoPanelProps) {
  void videoUrl;
  void onSwitchInteractive;
  return (
    <HeroUnifiedCarousel
      posterUrl={posterUrl}
      caption={caption}
      slides={slides}
    />
  );
}

export function HeroLivePreview({
  videoUrl,
  posterUrl,
  caption,
  slides,
  defaultMode,
}: HeroLivePreviewProps = {}) {
  void videoUrl;
  void defaultMode;
  return (
    <HeroUnifiedCarousel
      posterUrl={posterUrl}
      caption={caption}
      slides={slides}
    />
  );
}

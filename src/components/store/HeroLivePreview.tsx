"use client";

import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Gamepad2,
  PackageCheck,
  QrCode,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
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
    src: "",
    alt: "Bước 1: Chọn gói Cày Thuê Blox Fruits hoặc Acc Game",
    stepBadge: "01 · Chọn dịch vụ",
    title: "Chọn gói Cày Thuê, Acc Random & Robux 120h",
    description:
      "3 mục dọc rõ ràng (185 gói): Robux 120h (23K→19.5K), 18 Gamepass/Bundle, 35 Trái Perm (≥500R$) & 21 Trái Rương; 9 chủ đề Cày Thuê & 3 hạng Random Acc (9K/29K/49K).",
  },
  {
    src: "",
    alt: "Bước 2: Nạp ví qua VietQR hoặc thẻ cào và thanh toán",
    stepBadge: "02 · Nạp ví",
    title: "Nạp ví VietQR hoặc thẻ cào",
    description:
      "Quét mã QR ngân hàng tự cộng số dư hoặc nạp thẻ cào nhanh gọn.",
  },
  {
    src: "",
    alt: "Bước 3: Theo dõi tiến độ cày và nhận ảnh bàn giao tại Đơn hàng",
    stepBadge: "03 · Bàn giao đơn",
    title: "Nhận TK|MK hoặc Tiến độ tại Đơn hàng",
    description:
      "Đơn cày thuê cập nhật tiến độ & ảnh bàn giao; đơn Acc tự động trả TK|MK < 1 giây.",
  },
] as const;

function sanitizeCustomSlideImageUrl(
  candidate: string | null | undefined
): string {
  if (!candidate) return "";
  const trimmed = candidate.trim();
  if (
    !trimmed ||
    trimmed === DEFAULT_SLIDE_1_SRC ||
    trimmed.toLowerCase().endsWith(".mp4") ||
    trimmed.toLowerCase().endsWith(".webm")
  ) {
    return "";
  }
  return isSafePublicMediaUrl(trimmed) ? trimmed : "";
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

function CleanOceanSlideGraphic({
  slideIndex,
}: {
  slideIndex: number;
}) {
  if (slideIndex === 0) {
    return (
      <div className="flex h-full w-full flex-col justify-between bg-gradient-to-br from-[#F4F8FF] via-white to-[#EAF2FF] py-2.5 px-11 dark:from-[#0F1523] dark:via-[#121928] dark:to-[#0B111E] sm:py-5 sm:px-12">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border border-slate-900/20 bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-[#1447E6] shadow-2xs dark:border-[#272D3D] dark:bg-[#161B26] dark:text-[#60A5FA] sm:py-1 sm:text-[11px]">
            <Gamepad2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Shop ZeroxHL</span>
          </span>
          <span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full border border-emerald-600/30 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300">
            <Zap className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>3 mục · 185 gói</span>
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="home-float-slow rounded-xl border-2 border-[#1447E6] bg-blue-50/75 p-2.5 shadow-2xs dark:border-[#3B82F6] dark:bg-[#3B82F6]/15 sm:p-3">
            <div className="flex items-center justify-between gap-1">
              <span className="truncate font-mono text-[10px] font-bold text-[#1447E6] dark:text-[#60A5FA] sm:text-[10.5px]">
                LEVEL 1 → MAX
              </span>
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#1447E6] text-[9px] font-bold text-white dark:bg-[#3B82F6]">
                ✓
              </span>
            </div>
            <p className="mt-0.5 truncate text-[11px] font-bold text-slate-900 dark:text-white">
              Cày Max Level 2800
            </p>
            <p className="mt-1 font-mono text-sm font-bold text-[#1447E6] tabular-nums dark:text-[#60A5FA]">
              170.000 ₫
            </p>
            <p className="mt-1 truncate text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
              Tặng +80M Beli (~280K)
            </p>
          </div>

          <div className="home-float-delayed rounded-xl border border-slate-900/20 bg-white p-2.5 dark:border-[#272D3D] dark:bg-[#161B26] sm:p-3">
            <span className="inline-block rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
              ROBUX 120H
            </span>
            <p className="mt-1 truncate text-[11px] font-bold text-slate-800 dark:text-slate-100">
              23K → 21K → 19.5K
            </p>
            <p className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-white">
              25.000 ₫
            </p>
            <p className="mt-1 truncate text-[10px] font-medium text-slate-600 dark:text-[#9F9FA9]">
              Acc Random 9K–49K
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-900/25 bg-white px-3 py-2 text-[11px] dark:border-[#272D3D] dark:bg-[#161B26]">
          <span className="truncate font-medium text-slate-700 dark:text-slate-300">
            Cày Thuê · Robux 120h · Gamepass · Trái Perm &amp; Trái Rương
          </span>
          <span className="shrink-0 rounded-lg bg-[#1447E6] px-2.5 py-1 font-semibold text-white dark:bg-[#2563EB]">
            Xem bảng giá
          </span>
        </div>
      </div>
    );
  }

  if (slideIndex === 1) {
    return (
      <div className="flex h-full w-full flex-col justify-between bg-gradient-to-br from-[#F0F7FF] via-white to-[#E6F4FE] py-2.5 px-11 dark:from-[#0F1523] dark:via-[#121928] dark:to-[#0B111E] sm:py-5 sm:px-12">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-600/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-sky-700 shadow-2xs dark:border-sky-500/35 dark:bg-[#161B26] dark:text-sky-300">
            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Nạp ví VietQR</span>
          </span>
          <span className="rounded-full border border-blue-600/30 bg-blue-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#1447E6] dark:border-[#3B82F6]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]">
            Thẻ cào 75%
          </span>
        </div>

        <div className="flex items-center gap-3.5 rounded-xl border border-slate-900/25 bg-white p-3.5 shadow-xs dark:border-[#272D3D] dark:bg-[#161B26]">
          <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-blue-600/30 bg-blue-50 text-[#1447E6] dark:border-[#3B82F6]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]">
            <QrCode className="h-9 w-9" aria-hidden="true" />
            <span
              aria-hidden="true"
              className="home-qr-scan-beam pointer-events-none absolute inset-x-1 top-0 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[#1447E6] to-transparent dark:via-sky-400"
            />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xs font-bold text-slate-900 dark:text-white">
              Quét mã ngân hàng
            </p>
            <p className="text-[11px] text-slate-600 dark:text-[#9F9FA9]">
              Tự điền sẵn số tiền và nội dung chuyển khoản cố định.
            </p>
            <div className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              <span>Cộng số dư vào ví tự động</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-lg border border-slate-900/25 bg-white px-3 py-1.5 font-mono font-semibold text-slate-800 tabular-nums dark:border-[#272D3D] dark:bg-[#161B26] dark:text-slate-200">
            Ví: 250.000 ₫
          </div>
          <div className="rounded-lg border border-blue-600/35 bg-blue-50 px-3 py-1.5 font-mono font-semibold text-[#1447E6] dark:border-[#3B82F6]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]">
            Mã: HLM908123456
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col justify-between bg-gradient-to-br from-[#F2FBF7] via-white to-[#EEF5FF] py-2.5 px-11 dark:from-[#0F1523] dark:via-[#121928] dark:to-[#0B111E] sm:py-5 sm:px-12">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/35 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 shadow-2xs dark:border-emerald-500/35 dark:bg-[#161B26] dark:text-emerald-300">
          <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Đã bàn giao đơn</span>
        </span>
        <span className="font-mono text-[10px] font-semibold text-slate-600 dark:text-[#9F9FA9]">
          HOÀN TẤT
        </span>
      </div>

      <div className="home-verified-sheen space-y-2 rounded-xl border border-emerald-600/35 bg-white p-3.5 shadow-xs dark:border-emerald-500/35 dark:bg-[#161B26]">
        <div className="flex items-center justify-between text-xs">
          <span className="font-mono font-bold text-slate-900 dark:text-white">
            Acc #BF-1042
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            <span>Đã giao TK|MK</span>
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-900/20 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-700 dark:border-[#272D3D] dark:bg-[#0B111E] dark:text-slate-300">
          <span className="truncate">TK: blox_vip1042 · MK: ••••••••</span>
          <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#1447E6] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]">
            Sao chép
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-blue-600/30 bg-blue-50/70 px-3 py-2 text-[11px] font-semibold text-[#1447E6] dark:border-[#3B82F6]/35 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]">
        <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Đổi mật khẩu &amp; bật 2FA ngay sau khi nhận Acc</span>
      </div>
    </div>
  );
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
    const customSlide1 = sanitizeCustomSlideImageUrl(posterUrl);
    return source.map((slide, idx) => ({
      ...slide,
      src:
        idx === 0 && customSlide1
          ? customSlide1
          : sanitizeCustomSlideImageUrl(slide.src),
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
    <div className="home-orbit-frame shadow-[0_18px_42px_-16px_rgba(20,71,230,0.28)] dark:shadow-[0_20px_48px_-16px_rgba(37,99,235,0.34)]">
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
      className="vault-card relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]"
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/80 px-3 py-1.5 sm:px-4 sm:py-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="relative flex h-2 w-2 shrink-0">
            <span
              aria-hidden="true"
              className="home-beacon-ring absolute inset-0 rounded-full bg-emerald-400"
            />
            <span
              aria-hidden="true"
              className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500"
            />
          </span>
          <Sparkles
            className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]"
            aria-hidden="true"
          />
          <p className="truncate text-xs font-semibold tracking-tight text-slate-900">
            {caption?.trim() || "Quy trình mua & nhận hàng"}
          </p>
        </div>

        <span className="shrink-0 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600 tabular-nums">
          0{safeIndex + 1} / 0{resolvedSlides.length}
        </span>
      </div>

      {/* Live 4.5s Auto-Advance Progress Rail */}
      <div
        aria-hidden="true"
        data-testid="hero-slide-progress"
        className="h-[2.5px] w-full overflow-hidden bg-slate-200/70 dark:bg-[#1E293B]"
      >
        <div
          key={`prog-${safeIndex}-${manualResetNonce}`}
          data-paused={!canAutoScroll ? "true" : "false"}
          className="home-slide-progress-fill h-full w-full bg-gradient-to-r from-[#1447E6] via-sky-500 to-emerald-500 dark:from-blue-500 dark:via-cyan-400 dark:to-emerald-400"
        />
      </div>

      {/* 3-Slide Auto-Scrolling Track with Swipe + Prev/Next */}
      <div
        className="relative min-h-[212px] aspect-[16/9] w-full overflow-hidden bg-white touch-pan-y select-none sm:min-h-0 sm:aspect-[16/10]"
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
          className="flex h-full w-full transition-transform duration-500 ease-out motion-reduce:transition-none"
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
              {slide.src ? (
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
              ) : (
                <CleanOceanSlideGraphic slideIndex={idx} />
              )}
            </div>
          ))}
        </div>

        {/* Manual Prev / Next Navigation Buttons */}
        <button
          type="button"
          onClick={() => goToSlide(safeIndex - 1)}
          aria-label="Ảnh trước"
          data-testid="hero-carousel-prev"
          className="absolute top-1/2 left-1.5 z-10 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-700 shadow-xs transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] active:scale-95 sm:left-2 sm:h-8 sm:w-8"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => goToSlide(safeIndex + 1)}
          aria-label="Ảnh tiếp theo"
          data-testid="hero-carousel-next"
          className="absolute top-1/2 right-1.5 z-10 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-700 shadow-xs transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] active:scale-95 sm:right-2 sm:h-8 sm:w-8"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Caption & 3 Slide Indicator Controls */}
      <div className="flex items-center justify-between gap-1.5 border-t border-slate-200/80 bg-white px-2.5 py-2 sm:gap-3 sm:px-4 sm:py-3">
        <div key={`cap-${safeIndex}`} className="ket-fade-up min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex shrink-0 items-center rounded-full border border-blue-200 bg-blue-50 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[var(--accent-primary)] sm:px-2 sm:text-[10px]">
              {activeSlide.stepBadge}
            </span>
            <p className="truncate text-[11px] font-bold text-slate-900 sm:hidden">
              {activeSlide.title}
            </p>
          </div>
          <p className="hidden truncate text-xs font-bold text-slate-900 sm:block">
            {activeSlide.title}
          </p>
          <p className="hidden truncate text-[11px] text-slate-500 sm:block">
            {activeSlide.description}
          </p>
        </div>

        <div
          role="group"
          aria-label="Chọn ảnh minh họa"
          className="flex shrink-0 items-center gap-0.5 self-center sm:gap-1.5"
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
                className="inline-flex h-8 min-w-7 items-center justify-center rounded-full px-1 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] sm:h-7 sm:min-w-0"
              >
                <span
                  aria-hidden="true"
                  className={`block h-1.5 rounded-full transition-all duration-300 motion-reduce:transition-none sm:h-2 ${
                    isActive
                      ? "w-5 bg-[var(--accent-primary)] sm:w-7"
                      : "w-1.5 bg-slate-300 hover:bg-slate-400 sm:w-2"
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>
    </section>
    </div>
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

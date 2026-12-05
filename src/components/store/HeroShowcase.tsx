"use client";

import {
  ArrowUpRight,
  Music,
  Pause,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { PAUSE_OTHER_AUDIO_EVENT } from "@/components/store/MusicWidget";
import { isSupabaseStorageUrl } from "@/lib/utils/product-media";
import {
  isCharacterSlotActive,
  type CharacterSlot,
} from "@/lib/validation/settings";

export type CharacterSlotInput = Omit<
  CharacterSlot,
  "enabled" | "badge" | "label" | "cta_label" | "poster_url" | "subtitle" | "href"
> & {
  enabled?: boolean;
  badge?: string;
  label?: string;
  cta_label?: string;
  poster_url?: string | null;
  subtitle?: string;
  href?: string;
};

interface HeroShowcaseProps {
  slots: {
    gojo: CharacterSlotInput;
    sukuna: CharacterSlotInput;
    leon: CharacterSlotInput;
  };
  eyebrow?: string;
  title?: string;
  description?: string;
  isCatalogEmpty?: boolean;
}

function resolveSlotHref(raw: string | undefined): {
  href: string;
  external: boolean;
} | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return { href: trimmed, external: false };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return { href: trimmed, external: true };
    }
  } catch {
    return null;
  }
  return null;
}

type SlotKey = "gojo" | "sukuna" | "leon";

interface SlotThemeConfig {
  key: SlotKey;
  subtitle: string;
  emptySubtitle: string;
  accentFrom: string;
  accentTo: string;
  ringColor: string;
  secondaryColor: string;
}

const DEFAULT_SLOT_VIDEO: Record<SlotKey, { mp4: string; poster: string }> = {
  gojo: {
    mp4: "/videos/slot-gojo-loop.mp4",
    poster: "/videos/slot-gojo-poster.png",
  },
  sukuna: {
    mp4: "/videos/slot-sukuna-loop.mp4",
    poster: "/videos/slot-sukuna-poster.png",
  },
  leon: {
    mp4: "/videos/slot-leon-loop.mp4",
    poster: "/videos/slot-leon-poster.png",
  },
};

const SLOT_CONFIGS: readonly SlotThemeConfig[] = [
  {
    key: "gojo",
    subtitle: "Từ 29.000 ₫ · Cấp mã tức thì qua ví thành viên",
    emptySubtitle: "Sắp mở bán · Đang đồng bộ kho License Key",
    accentFrom: "from-violet-500/20",
    accentTo: "to-indigo-500/10",
    ringColor: "#8B5CF6",
    secondaryColor: "#6366F1",
  },
  {
    key: "sukuna",
    subtitle: "Từ 49.000 ₫ · Công cụ bản quyền sạch",
    emptySubtitle: "Sắp mở bán · Đang cập nhật bảng giá công cụ",
    accentFrom: "from-rose-500/20",
    accentTo: "to-violet-600/10",
    ringColor: "#F43F5E",
    secondaryColor: "#8B5CF6",
  },
  {
    key: "leon",
    subtitle: "Từ 99.000 ₫ · Hỗ trợ 1-1 khung 08:00–23:00",
    emptySubtitle: "Nhận tư vấn & đặt gói riêng khung 08:00–23:00",
    accentFrom: "from-indigo-500/20",
    accentTo: "to-cyan-500/10",
    ringColor: "#6366F1",
    secondaryColor: "#22D3EE",
  },
] as const;

export function getActiveShowcaseEntries(slots: HeroShowcaseProps["slots"]) {
  return SLOT_CONFIGS.filter((cfg) => isCharacterSlotActive(slots[cfg.key]));
}

export function isSafeSlotImageUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  if (url.startsWith("/") && !url.startsWith("//")) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function subscribeDesktopViewport(onStoreChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia("(min-width: 768px)");
  mq.addEventListener("change", onStoreChange);
  return () => mq.removeEventListener("change", onStoreChange);
}

function getDesktopSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(min-width: 768px)").matches;
}

function subscribeReducedMotion(onStoreChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", onStoreChange);
  return () => mq.removeEventListener("change", onStoreChange);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getFalseServerSnapshot(): boolean {
  return false;
}

function FallbackSlotArtwork({
  slotKey,
  slotLabel,
  ringColor,
  secondaryColor,
  isLottiePreview = false,
  overlayVideo = false,
  isPaused = false,
  isMuted = true,
}: {
  slotKey: SlotKey;
  slotLabel: string;
  ringColor: string;
  secondaryColor: string;
  isLottiePreview?: boolean;
  overlayVideo?: boolean;
  isPaused?: boolean;
  isMuted?: boolean;
}) {
  const studioLoop = DEFAULT_SLOT_VIDEO[slotKey];

  return (
    <div
      data-testid={`slot-fallback-${slotKey}`}
      className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[var(--bg-primary)]"
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-75"
        style={{
          backgroundImage: `radial-gradient(circle at 50% 45%, ${ringColor}38 0%, transparent 62%), radial-gradient(circle at 80% 80%, ${secondaryColor}24 0%, transparent 55%)`,
        }}
      />

      {/* Precision vector coordinate grid */}
      <svg
        aria-hidden="true"
        viewBox="0 0 320 200"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
        fill="none"
      >
        <path d="M0 50H320M0 100H320M0 150H320" stroke="white" strokeOpacity="0.16" strokeWidth="0.75" />
        <path d="M80 0V200M160 0V200M240 0V200" stroke="white" strokeOpacity="0.16" strokeWidth="0.75" />
        <path d="M16 24V14H26M304 24V14H294M16 176V186H26M304 176V186H294" stroke={ringColor} strokeOpacity="0.6" strokeWidth="1.2" />
      </svg>

      {slotKey === "gojo" && (
        <svg
          aria-hidden="true"
          viewBox="0 0 180 130"
          className="relative h-32 w-44"
          fill="none"
        >
          <circle cx="90" cy="65" r="46" stroke={ringColor} strokeOpacity="0.32" strokeWidth="1" />
          <circle cx="90" cy="65" r="36" stroke={ringColor} strokeWidth="1.5" strokeOpacity="0.75" />
          <circle cx="90" cy="65" r="24" stroke={secondaryColor} strokeWidth="1.5" strokeDasharray="6 4" />
          <circle cx="90" cy="65" r="14" stroke="white" strokeOpacity="0.45" strokeWidth="1" />
          <circle cx="90" cy="65" r="6" fill={ringColor} />
          <path d="M22 65H158M90 14V116" stroke="white" strokeOpacity="0.2" strokeWidth="1" />
        </svg>
      )}

      {slotKey === "sukuna" && (
        <svg
          aria-hidden="true"
          viewBox="0 0 180 130"
          className="relative h-32 w-44"
          fill="none"
        >
          <circle cx="90" cy="65" r="44" stroke={ringColor} strokeOpacity="0.25" strokeDasharray="3 5" strokeWidth="1" />
          <polygon
            points="90,14 136,98 44,98"
            stroke={ringColor}
            strokeWidth="1.6"
            strokeOpacity="0.85"
          />
          <polygon
            points="90,32 120,88 60,88"
            stroke={secondaryColor}
            strokeWidth="1.3"
            strokeDasharray="5 4"
          />
          <line x1="42" y1="28" x2="138" y2="102" stroke="white" strokeOpacity="0.24" strokeWidth="1" />
          <line x1="138" y1="28" x2="42" y2="102" stroke="white" strokeOpacity="0.24" strokeWidth="1" />
          <circle cx="90" cy="68" r="4.5" fill={ringColor} />
        </svg>
      )}

      {slotKey === "leon" && (
        <svg
          aria-hidden="true"
          viewBox="0 0 180 130"
          className="relative h-32 w-44"
          fill="none"
        >
          <polygon
            points="90,14 132,38 132,92 90,116 48,92 48,38"
            stroke={ringColor}
            strokeWidth="1.6"
            strokeOpacity="0.82"
          />
          <polygon
            points="90,26 120,44 120,86 90,104 60,86 60,44"
            stroke={secondaryColor}
            strokeWidth="1.1"
            strokeOpacity="0.55"
          />
          <circle cx="90" cy="65" r="18" stroke="#94A3B8" strokeWidth="1.25" strokeDasharray="3 3" />
          <path d="M90 32V98M56 65H124" stroke="white" strokeOpacity="0.26" strokeWidth="1" />
          <circle cx="90" cy="65" r="4" fill={secondaryColor} />
        </svg>
      )}

      {isLottiePreview && (
        <span className="absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--bg-primary)]/90 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[var(--accent-text)]">
          Lottie
        </span>
      )}

      {overlayVideo && (
        <div className="absolute inset-0 z-10 h-full w-full">
          <ShowcaseVideoPlayer
            src={studioLoop.mp4}
            poster={studioLoop.poster}
            label={slotLabel}
            paused={isPaused}
            muted={isMuted}
          />
        </div>
      )}
    </div>
  );
}

function ShowcaseAudioControl({
  src,
  label,
}: {
  src: string;
  label: string;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const sourceId = `showcase-audio:${src}`;

  useEffect(() => {
    const handlePauseOther = (event: Event) => {
      const custom = event as CustomEvent<{ source?: string }>;
      if (custom.detail?.source === sourceId) return;
      setPlaying(false);
    };
    window.addEventListener(PAUSE_OTHER_AUDIO_EVENT, handlePauseOther);
    return () =>
      window.removeEventListener(PAUSE_OTHER_AUDIO_EVENT, handlePauseOther);
  }, [sourceId]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      window.dispatchEvent(
        new CustomEvent(PAUSE_OTHER_AUDIO_EVENT, {
          detail: { source: sourceId },
        })
      );
      void el.play().catch(() => {
        setPlaying(false);
      });
    } else {
      el.pause();
    }
  }, [playing, src, sourceId]);

  return (
    <div className="pointer-events-auto absolute right-2.5 bottom-2.5 z-20 flex items-center gap-1.5">
      <audio ref={audioRef} src={src} preload="none" loop className="block hidden" />
      <button
        type="button"
        onClick={() => setPlaying((prev) => !prev)}
        title={playing ? "Tạm dừng nhạc" : "Phát nhạc"}
        aria-label={playing ? `Tạm dừng nhạc ${label}` : `Phát nhạc ${label}`}
        className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-white/15 bg-[var(--bg-primary)]/90 px-3 text-xs font-medium text-zinc-100 backdrop-blur-md transition hover:border-[var(--accent-primary)]/60 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] sm:h-9"
      >
        {playing ? (
          <Pause className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
        ) : (
          <Music className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
        )}
        <span>{playing ? "Đang phát" : "Nghe nhạc"}</span>
      </button>
    </div>
  );
}

function ShowcaseVideoPlayer({
  src,
  poster,
  label,
  paused,
  muted,
}: {
  src: string;
  poster?: string;
  label: string;
  paused: boolean;
  muted: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const visibleRef = useRef(true);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    videoEl.muted = muted;

    const syncPlayback = () => {
      if (paused || !visibleRef.current || document.hidden) {
        videoEl.pause();
      } else {
        void videoEl.play().catch(() => {});
      }
    };

    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              if (!entry) return;
              visibleRef.current = entry.isIntersecting;
              syncPlayback();
            },
            { threshold: 0.15 }
          )
        : null;

    observer?.observe(videoEl);
    document.addEventListener("visibilitychange", syncPlayback);
    syncPlayback();

    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", syncPlayback);
    };
  }, [paused, muted, src]);

  return (
    <video
      ref={videoRef}
      src={src}
      poster={poster}
      width={960}
      height={540}
      autoPlay
      muted
      playsInline
      loop
      preload="metadata"
      aria-label={label || "Video trưng bày nổi bật"}
      className="block h-full w-full object-cover"
    />
  );
}

function SlotMedia({
  slotKey,
  slot,
  ringColor,
  secondaryColor,
  isDesktop,
  reducedMotion,
  isPaused,
  isMuted,
  isSingleSpotlight,
  allowRemoteVideoPlayback,
}: {
  slotKey: SlotKey;
  slot: CharacterSlotInput;
  ringColor: string;
  secondaryColor: string;
  isDesktop: boolean;
  reducedMotion: boolean;
  isPaused: boolean;
  isMuted: boolean;
  isSingleSpotlight: boolean;
  allowRemoteVideoPlayback: boolean;
}) {
  const safeUrl = isSafeSlotImageUrl(slot.media_url) ? slot.media_url : null;
  const safePosterUrl = isSafeSlotImageUrl(slot.poster_url)
    ? slot.poster_url
    : null;
  const displayAlt = slot.label?.trim() || "Ảnh trưng bày nổi bật";
  const imageSizes = isSingleSpotlight
    ? "(max-width: 768px) 100vw, 896px"
    : "(max-width: 768px) 100vw, 33vw";
  const studioLoop = DEFAULT_SLOT_VIDEO[slotKey];

  if (slot.media_type === "image" && safeUrl) {
    return (
      <Image
        src={safeUrl}
        alt={displayAlt}
        fill
        sizes={imageSizes}
        className="block object-cover transition-transform duration-300 group-hover:scale-[1.03]"
      />
    );
  }

  if (slot.media_type === "video") {
    const isRemoteStorageVideo = Boolean(
      safeUrl && isSupabaseStorageUrl(safeUrl)
    );
    const shouldRenderLiveVideo =
      Boolean(safeUrl) &&
      isDesktop &&
      !reducedMotion &&
      (!isRemoteStorageVideo || allowRemoteVideoPlayback);

    if (shouldRenderLiveVideo && safeUrl) {
      return (
        <ShowcaseVideoPlayer
          src={safeUrl}
          poster={safePosterUrl ?? studioLoop.poster}
          label={displayAlt}
          paused={isPaused}
          muted={isMuted}
        />
      );
    }

    const posterFallback = safePosterUrl ?? studioLoop.poster;
    if (posterFallback) {
      return (
        <Image
          src={posterFallback}
          alt={displayAlt}
          fill
          sizes={imageSizes}
          className="block object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      );
    }
  }

  if (slot.media_type === "lottie") {
    if (safePosterUrl) {
      return (
        <div className="relative h-full w-full">
          <Image
            src={safePosterUrl}
            alt={displayAlt}
            fill
            sizes={imageSizes}
            className="block object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
          <span className="pointer-events-none absolute right-3 bottom-3 z-10 inline-flex items-center gap-1 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--bg-primary)]/90 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[var(--accent-text)]">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            <span>Motion</span>
          </span>
        </div>
      );
    }

    return (
      <FallbackSlotArtwork
        slotKey={slotKey}
        slotLabel={displayAlt}
        ringColor={ringColor}
        secondaryColor={secondaryColor}
        isLottiePreview={Boolean(safeUrl)}
      />
    );
  }

  if (slot.media_type === "audio" && safePosterUrl) {
    return (
      <Image
        src={safePosterUrl}
        alt={displayAlt}
        fill
        sizes={imageSizes}
        className="block object-cover transition-transform duration-300 group-hover:scale-[1.03]"
      />
    );
  }

  if (slot.media_type === "fallback" && !safeUrl) {
    return (
      <FallbackSlotArtwork
        slotKey={slotKey}
        slotLabel={displayAlt}
        ringColor={ringColor}
        secondaryColor={secondaryColor}
        overlayVideo={isDesktop && !reducedMotion}
        isPaused={isPaused}
        isMuted={isMuted}
      />
    );
  }

  return (
    <FallbackSlotArtwork
      slotKey={slotKey}
      slotLabel={displayAlt}
      ringColor={ringColor}
      secondaryColor={secondaryColor}
      isLottiePreview={false}
    />
  );
}

export function HeroShowcase({
  slots,
  eyebrow = "Danh mục trọng tâm",
  title = "Nhóm Sản Phẩm & Dịch Vụ Chính",
  description = "Khám phá các dòng License Key, công cụ tối ưu PC và gói cài đặt kỹ thuật.",
  isCatalogEmpty = false,
}: HeroShowcaseProps) {
  const isDesktop = useSyncExternalStore(
    subscribeDesktopViewport,
    getDesktopSnapshot,
    getFalseServerSnapshot
  );
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getFalseServerSnapshot
  );
  const [pausedSlots, setPausedSlots] = useState<Partial<Record<SlotKey, boolean>>>({});
  const [unmutedSlots, setUnmutedSlots] = useState<Partial<Record<SlotKey, boolean>>>({});
  const [activatedRemoteVideos, setActivatedRemoteVideos] = useState<
    Partial<Record<SlotKey, boolean>>
  >({});

  useEffect(() => {
    const handlePauseOther = (event: Event) => {
      const custom = event as CustomEvent<{ source?: string }>;
      if (custom.detail?.source?.startsWith("showcase-video:")) return;
      setUnmutedSlots({});
    };
    window.addEventListener(PAUSE_OTHER_AUDIO_EVENT, handlePauseOther);
    return () =>
      window.removeEventListener(PAUSE_OTHER_AUDIO_EVENT, handlePauseOther);
  }, []);

  const activeEntries = getActiveShowcaseEntries(slots);
  if (activeEntries.length === 0) {
    return null;
  }

  const activeCount = activeEntries.length;
  const isSingleSpotlight = activeCount === 1;
  const gridLayoutClass =
    activeCount === 1
      ? "mx-auto grid max-w-4xl grid-cols-1 gap-5"
      : activeCount === 2
        ? "grid grid-cols-1 gap-5 sm:grid-cols-2"
        : "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3";
  const mediaOverlayAspectClass = isSingleSpotlight
    ? "aspect-[16/9] sm:aspect-[21/9]"
    : "aspect-[16/10]";
  const mediaAspectClass = `relative ${mediaOverlayAspectClass} w-full overflow-hidden`;
  const hasSectionHeader = Boolean(
    eyebrow?.trim() || title?.trim() || description?.trim()
  );

  return (
    <MotionConfig reducedMotion="user">
      <section
        aria-labelledby={title?.trim() ? "showcase-heading" : undefined}
        aria-label={!title?.trim() ? "Trưng bày nổi bật" : undefined}
        className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10"
      >
        {hasSectionHeader && (
          <div className="mb-5 flex flex-col gap-2 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              {eyebrow?.trim() && (
                <p className="font-mono text-xs uppercase tracking-widest text-[var(--accent-text)]">
                  {eyebrow}
                </p>
              )}
              {title?.trim() && (
                <h2
                  id="showcase-heading"
                  className="mt-1 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
                >
                  {title}
                </h2>
              )}
            </div>
            {description?.trim() && (
              <p className="text-xs text-zinc-400">{description}</p>
            )}
          </div>
        )}

        <div className={gridLayoutClass}>
          {activeEntries.map((cfg, idx) => {
            const slot = slots[cfg.key];
            const slotTitle = slot.label?.trim() ?? "";
            const slotBadge = slot.badge?.trim() ?? "";
            const subtitle = isCatalogEmpty
              ? cfg.emptySubtitle
              : slot.subtitle === undefined
                ? cfg.subtitle
                : slot.subtitle.trim();
            const rawTarget = resolveSlotHref(slot.href);
            const linkTarget =
              isCatalogEmpty &&
              rawTarget &&
              !rawTarget.external &&
              rawTarget.href.startsWith("/store")
                ? { href: "/support", external: false }
                : rawTarget;
            const safeUrl = isSafeSlotImageUrl(slot.media_url)
              ? slot.media_url
              : null;
            const isRemoteStorageVideo = Boolean(
              slot.media_type === "video" &&
                safeUrl &&
                isSupabaseStorageUrl(safeUrl)
            );
            const isRemoteVideoStarted = Boolean(
              activatedRemoteVideos[cfg.key]
            );
            const hasVideoLoop =
              isDesktop &&
              !reducedMotion &&
              ((slot.media_type === "video" &&
                Boolean(safeUrl) &&
                (!isRemoteStorageVideo || isRemoteVideoStarted)) ||
                (slot.media_type === "fallback" && !safeUrl));
            const showClickToPlayVideoButton =
              isDesktop &&
              !reducedMotion &&
              isRemoteStorageVideo &&
              !isRemoteVideoStarted;
            const hasAudioTrack = slot.media_type === "audio" && Boolean(safeUrl);
            const isPaused = Boolean(pausedSlots[cfg.key]);
            const isUnmuted = Boolean(unmutedSlots[cfg.key]);
            const ctaLabel = isCatalogEmpty
              ? "Sắp mở bán"
              : slot.cta_label?.trim() || "Khám phá";
            const showFooter = Boolean(
              slotTitle || subtitle || linkTarget || slot.cta_label?.trim() || isCatalogEmpty
            );
            const colSpanClass =
              activeCount === 3 && idx === 2 ? "sm:col-span-2 lg:col-span-1" : "";

            const cardBody: ReactNode = (
              <>
                <div
                  className={`${mediaAspectClass} ${showFooter ? "border-b border-white/10" : ""}`}
                >
                  <SlotMedia
                    slotKey={cfg.key}
                    slot={slot}
                    ringColor={cfg.ringColor}
                    secondaryColor={cfg.secondaryColor}
                    isDesktop={isDesktop}
                    reducedMotion={reducedMotion}
                    isPaused={isPaused}
                    isMuted={!isUnmuted}
                    isSingleSpotlight={isSingleSpotlight}
                    allowRemoteVideoPlayback={isRemoteVideoStarted}
                  />
                  {slotBadge && (
                    <span className="pointer-events-none absolute top-3 left-3 z-20 rounded-full border border-white/20 bg-[var(--bg-primary)]/85 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
                      {slotBadge}
                    </span>
                  )}
                  <div
                    className={`pointer-events-none absolute inset-0 bg-gradient-to-t ${cfg.accentFrom} ${cfg.accentTo} opacity-35`}
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/55 via-black/15 to-transparent" />
                </div>

                {showFooter && (
                  <div className="mt-auto flex items-center justify-between gap-3 px-4 py-3.5">
                    <div className="min-w-0">
                      {slotTitle && (
                        <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-[var(--text-primary)] transition-colors group-hover:text-white">
                          {slotTitle}
                        </h3>
                      )}
                      {subtitle && (
                        <p className="mt-1 line-clamp-2 text-xs leading-snug text-zinc-400 tabular-nums">
                          {subtitle}
                        </p>
                      )}
                    </div>
                    {(linkTarget || slot.cta_label?.trim() || isCatalogEmpty) && (
                      <span className="vault-surface inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/[0.08] bg-[var(--bg-primary)] px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition-colors group-hover:border-[var(--accent-primary)]/45 group-hover:text-white">
                        <span>{ctaLabel}</span>
                        <ArrowUpRight
                          className="h-3 w-3 text-zinc-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--accent-text)]"
                          aria-hidden="true"
                        />
                      </span>
                    )}
                  </div>
                )}
              </>
            );

            return (
              <motion.article
                key={cfg.key}
                data-spotlight="true"
                onPointerMove={(e) => {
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
                }}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                className={`group vault-card commercial-card-glow relative flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[var(--bg-secondary)] ${colSpanClass}`}
              >
                {(hasAudioTrack || showClickToPlayVideoButton || hasVideoLoop) && (
                  <div
                    className={`pointer-events-none absolute inset-x-0 top-0 z-20 ${mediaOverlayAspectClass}`}
                  >
                    {hasAudioTrack && safeUrl && (
                      <ShowcaseAudioControl
                        src={safeUrl}
                        label={slotTitle || `Bản nhạc #${idx + 1}`}
                      />
                    )}

                    {showClickToPlayVideoButton && (
                      <div className="pointer-events-auto absolute right-2.5 bottom-2.5 z-20">
                        <button
                          type="button"
                          onClick={() =>
                            setActivatedRemoteVideos((prev) => ({
                              ...prev,
                              [cfg.key]: true,
                            }))
                          }
                          aria-label={`Phát video ${slotTitle || `#${idx + 1}`}`}
                          className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-white/15 bg-[var(--bg-primary)]/90 px-3 text-xs font-medium text-zinc-100 backdrop-blur-md transition hover:border-[var(--accent-primary)]/60 hover:text-white sm:h-9"
                        >
                          <Play className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                          <span>Phát video</span>
                        </button>
                      </div>
                    )}

                    {hasVideoLoop && (
                      <div className="pointer-events-auto absolute right-2.5 bottom-2.5 z-20 flex items-center gap-1.5">
                        {slot.media_type === "video" && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextUnmuted = !isUnmuted;
                              if (nextUnmuted) {
                                window.dispatchEvent(
                                  new CustomEvent(PAUSE_OTHER_AUDIO_EVENT, {
                                    detail: { source: `showcase-video:${cfg.key}` },
                                  })
                                );
                              }
                              setUnmutedSlots((prev) => ({
                                ...prev,
                                [cfg.key]: nextUnmuted,
                              }));
                            }}
                            title={isUnmuted ? "Tắt tiếng video" : "Bật tiếng video"}
                            aria-label={
                              isUnmuted
                                ? `Tắt tiếng video ${slotTitle || `#${idx + 1}`}`
                                : `Bật tiếng video ${slotTitle || `#${idx + 1}`}`
                            }
                            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-[var(--bg-primary)]/90 text-zinc-200 backdrop-blur-md transition hover:border-[var(--accent-primary)]/60 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] sm:h-9 sm:w-9"
                          >
                            {isUnmuted ? (
                              <Volume2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                            ) : (
                              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setPausedSlots((prev) => ({
                              ...prev,
                              [cfg.key]: !prev[cfg.key],
                            }))
                          }
                          title={isPaused ? "Phát hiệu ứng" : "Tạm dừng hiệu ứng"}
                          aria-label={
                            isPaused
                              ? `Phát video ${slotTitle || `#${idx + 1}`}`
                              : `Tạm dừng video ${slotTitle || `#${idx + 1}`}`
                          }
                          className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-[var(--bg-primary)]/90 text-zinc-200 backdrop-blur-md transition hover:border-[var(--accent-primary)]/60 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] sm:h-9 sm:w-9"
                        >
                          {isPaused ? (
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {linkTarget ? (
                  linkTarget.external ? (
                    <a
                      href={linkTarget.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex flex-1 flex-col focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]"
                    >
                      {cardBody}
                    </a>
                  ) : (
                    <Link
                      href={linkTarget.href}
                      className="flex flex-1 flex-col focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]"
                    >
                      {cardBody}
                    </Link>
                  )
                ) : (
                  <div className="flex flex-1 flex-col">{cardBody}</div>
                )}
              </motion.article>
            );
          })}
        </div>
      </section>
    </MotionConfig>
  );
}

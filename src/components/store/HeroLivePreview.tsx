"use client";

import {
  Check,
  Copy,
  FileCheck2,
  Film,
  KeyRound,
  Lock,
  Pause,
  Play,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { motion } from "motion/react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  GlidingPillIndicator,
  MOTION_SPRINGS,
  TactileCopyIcon,
} from "@/components/motion/MotionPrimitives";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";

type PreviewTabKey = "topup" | "delivery" | "invoice";

const DEFAULT_HERO_VIDEO_MP4 = "/videos/hero-workflow-loop.mp4";
const DEFAULT_HERO_VIDEO_WEBM = "/videos/hero-workflow-loop.webm";
const DEFAULT_HERO_POSTER = "/videos/hero-workflow-poster.png";
const AUTO_ADVANCE_MS = 5600;

const PREVIEW_TABS: readonly {
  key: PreviewTabKey;
  label: string;
  shortLabel: string;
}[] = [
  {
    key: "topup",
    label: "01 · Nạp ví nhanh",
    shortLabel: "01 · Nạp ví",
  },
  {
    key: "delivery",
    label: "02 · Duyệt & Giao Key",
    shortLabel: "02 · Giao Key",
  },
  {
    key: "invoice",
    label: "03 · Hóa đơn & Bảo hành",
    shortLabel: "03 · Hóa đơn",
  },
] as const;

const TAB_INDEX_BY_KEY: Record<PreviewTabKey, number> = {
  topup: 0,
  delivery: 1,
  invoice: 2,
};

function sanitizeLoopMediaUrl(
  candidate: string | null | undefined,
  fallback: string
): string {
  if (!candidate) return fallback;
  const trimmed = candidate.trim();
  return isSafePublicMediaUrl(trimmed) ? trimmed : fallback;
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

export interface HeroWorkflowVideoPanelProps {
  videoUrl?: string | null;
  posterUrl?: string | null;
  caption?: string;
  onSwitchInteractive?: () => void;
}

export function HeroWorkflowVideoPanel({
  videoUrl,
  posterUrl,
  caption,
  onSwitchInteractive,
}: HeroWorkflowVideoPanelProps) {
  const safeVideo = sanitizeLoopMediaUrl(videoUrl, DEFAULT_HERO_VIDEO_MP4);
  const safePoster = sanitizeLoopMediaUrl(posterUrl, DEFAULT_HERO_POSTER);
  const isDefaultStudioVideo = safeVideo === DEFAULT_HERO_VIDEO_MP4;

  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getFalseServerSnapshot
  );

  const [pausedByUser, setPausedByUser] = useState(false);
  const [manualPlayAllowed, setManualPlayAllowed] = useState(false);
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isIntersectingRef = useRef(true);

  useEffect(() => {
    const el = containerRef.current;
    const videoEl = videoRef.current;
    if (!el || !videoEl) return;

    const syncPlayback = () => {
      if (
        (reducedMotion && !manualPlayAllowed) ||
        pausedByUser ||
        !isIntersectingRef.current ||
        document.hidden
      ) {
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
              isIntersectingRef.current = entry.isIntersecting;
              syncPlayback();
            },
            { threshold: 0.15 }
          )
        : null;

    observer?.observe(el);
    document.addEventListener("visibilitychange", syncPlayback);
    syncPlayback();

    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", syncPlayback);
    };
  }, [manualPlayAllowed, pausedByUser, reducedMotion, safeVideo]);

  function toggleVideoPlayback() {
    const videoEl = videoRef.current;
    if (!videoEl) {
      setPausedByUser((prev) => {
        const nextPaused = !prev;
        if (!nextPaused && reducedMotion) {
          setManualPlayAllowed(true);
        } else if (nextPaused) {
          setManualPlayAllowed(false);
        }
        return nextPaused;
      });
      return;
    }
    if (videoEl.paused) {
      if (reducedMotion) {
        setManualPlayAllowed(true);
      }
      setPausedByUser(false);
      if (isIntersectingRef.current && !document.hidden) {
        void videoEl.play().catch(() => {});
      }
    } else {
      setManualPlayAllowed(false);
      setPausedByUser(true);
      videoEl.pause();
    }
  }

  const effectivelyPaused = reducedMotion ? !isVideoPlaying : pausedByUser;

  return (
    <div
      ref={containerRef}
      data-testid="hero-workflow-video-panel"
      className="vault-card relative overflow-hidden rounded-2xl border border-white/[0.1] bg-[var(--bg-secondary)] shadow-2xl shadow-black/60"
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[var(--bg-primary)]/90 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full ${
              effectivelyPaused
                ? "bg-amber-400"
                : "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.65)]"
            }`}
          />
          <Film
            className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]"
            aria-hidden="true"
          />
          <p className="truncate text-xs font-medium text-zinc-200">
            {caption?.trim() || "Minh họa quy trình mua & nhận Key"}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onSwitchInteractive && (
            <button
              type="button"
              onClick={onSwitchInteractive}
              className="inline-flex min-h-11 items-center rounded-md border border-white/15 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-white/30 hover:text-white sm:min-h-8"
            >
              Xem 3 bước
            </button>
          )}
          <button
            type="button"
            onClick={toggleVideoPlayback}
            aria-label={
              effectivelyPaused
                ? "Phát video quy trình"
                : "Tạm dừng video quy trình"
            }
            className="inline-flex min-h-11 items-center gap-1 rounded-md border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-[var(--accent-primary)]/60 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] sm:min-h-8"
          >
            {effectivelyPaused ? (
              <>
                <Play className="h-3 w-3" aria-hidden="true" />
                <span>Phát</span>
              </>
            ) : (
              <>
                <Pause className="h-3 w-3" aria-hidden="true" />
                <span>Tạm dừng</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--bg-primary)]">
        <video
          ref={videoRef}
          width={1280}
          height={800}
          poster={safePoster}
          autoPlay={!reducedMotion}
          controls={reducedMotion || pausedByUser}
          muted
          loop
          playsInline
          preload="metadata"
          onPlay={() => {
            setIsVideoPlaying(true);
            if (reducedMotion) {
              setManualPlayAllowed(true);
              setPausedByUser(false);
            }
          }}
          onPause={() => {
            setIsVideoPlaying(false);
            if (isIntersectingRef.current && !document.hidden) {
              setPausedByUser(true);
              if (reducedMotion) {
                setManualPlayAllowed(false);
              }
            }
          }}
          onClick={() => {
            if (!reducedMotion && !pausedByUser) {
              toggleVideoPlayback();
            }
          }}
          aria-label="Video minh họa quy trình nạp ví VietQR và duyệt giao License Key"
          className={`h-full w-full object-cover ${
            !reducedMotion && !pausedByUser ? "cursor-pointer" : ""
          }`}
        >
          {isDefaultStudioVideo && (
            <source src={DEFAULT_HERO_VIDEO_WEBM} type="video/webm" />
          )}
          <source src={safeVideo} type="video/mp4" />
        </video>

        {!reducedMotion && !pausedByUser && (
          <div className="pointer-events-none absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[var(--bg-primary)]/85 px-2.5 py-1 text-[11px] font-medium text-zinc-200 backdrop-blur-md">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-emerald-400"
            />
            <span>Đang phát video · Chạm để tạm dừng</span>
          </div>
        )}
      </div>
    </div>
  );
}

export interface HeroLivePreviewProps {
  videoUrl?: string | null;
  posterUrl?: string | null;
  defaultMode?: "interactive" | "video";
}

export function HeroLivePreview({
  videoUrl,
  posterUrl,
  defaultMode = "interactive",
}: HeroLivePreviewProps = {}) {
  const [viewMode, setViewMode] = useState<"interactive" | "video">(defaultMode);
  const [activeTab, setActiveTab] = useState<PreviewTabKey>("topup");
  const [direction, setDirection] = useState<1 | -1>(1);
  const [userInteracted, setUserInteracted] = useState(false);
  const [isInView, setIsInView] = useState(true);
  const [isDocHidden, setIsDocHidden] = useState(false);
  const [copiedDemo, setCopiedDemo] = useState(false);

  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getFalseServerSnapshot
  );

  const rootRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const baseId = useId();

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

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
      { threshold: 0.25 }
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

  const canAutoAdvance =
    viewMode === "interactive" &&
    !reducedMotion &&
    !userInteracted &&
    isInView &&
    !isDocHidden;

  useEffect(() => {
    if (!canAutoAdvance) return;

    const stepTimer = window.setTimeout(() => {
      setDirection(1);
      setActiveTab((prev) => {
        const nextIdx = (TAB_INDEX_BY_KEY[prev] + 1) % PREVIEW_TABS.length;
        return PREVIEW_TABS[nextIdx]!.key;
      });
    }, AUTO_ADVANCE_MS);

    return () => {
      window.clearTimeout(stepTimer);
    };
  }, [activeTab, canAutoAdvance]);

  function selectTabManually(nextKey: PreviewTabKey) {
    setUserInteracted(true);
    setActiveTab((prev) => {
      if (prev === nextKey) return prev;
      setDirection(TAB_INDEX_BY_KEY[nextKey] >= TAB_INDEX_BY_KEY[prev] ? 1 : -1);
      return nextKey;
    });
  }

  async function handleCopySampleKey() {
    setUserInteracted(true);
    try {
      await navigator.clipboard.writeText("DEMO-XXXX-XXXX-XXXX");
      setCopiedDemo(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopiedDemo(false), 1800);
    } catch {
      // Ignore clipboard denials in restricted browser contexts
    }
  }

  if (viewMode === "video") {
    return (
      <HeroWorkflowVideoPanel
        videoUrl={videoUrl}
        posterUrl={posterUrl}
        onSwitchInteractive={() => {
          setUserInteracted(true);
          setViewMode("interactive");
        }}
      />
    );
  }

  return (
    <div
      ref={rootRef}
      onPointerEnter={() => setUserInteracted(true)}
      onFocusCapture={() => setUserInteracted(true)}
      className="vault-card relative overflow-hidden rounded-2xl border border-white/[0.1] bg-[var(--bg-secondary)] shadow-2xl shadow-black/60"
    >
      {/* Key Vault Studio Header Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[var(--bg-primary)]/90 px-3.5 py-2.5 sm:px-4 sm:py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="relative flex h-2.5 w-2.5 shrink-0 items-center justify-center" aria-hidden="true">
            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]" />
          </span>
          <p className="truncate text-xs font-semibold tracking-tight text-zinc-100">
            Trải nghiệm mua &amp; nhận License Key
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setUserInteracted(true);
              setViewMode("video");
            }}
            className="inline-flex min-h-9 items-center gap-1 rounded-md border border-white/15 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-zinc-200 transition hover:border-[var(--accent-primary)]/50 hover:text-white sm:min-h-8"
          >
            <Film className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>Xem video</span>
          </button>
          <span className="hidden shrink-0 rounded-md border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15 px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-text)] xl:inline-flex">
            Ví &amp; Giao Key
          </span>
        </div>
      </div>

      {/* Interactive Step Tabs */}
      <div
        role="tablist"
        aria-label="Các bước quy trình cấp phát Key"
        className="grid grid-cols-3 gap-1 border-b border-white/[0.08] bg-[var(--bg-primary)]/65 p-1.5"
      >
        {PREVIEW_TABS.map((tab, tabIndex) => {
          const isSelected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              ref={(el) => {
                tabRefs.current[tabIndex] = el;
              }}
              id={`${baseId}-tab-${tab.key}`}
              type="button"
              role="tab"
              tabIndex={isSelected ? 0 : -1}
              aria-selected={isSelected}
              aria-controls={`${baseId}-panel-${tab.key}`}
              onClick={() => selectTabManually(tab.key)}
              onKeyDown={(e) => {
                let nextIdx: number | null = null;
                if (e.key === "ArrowRight") {
                  nextIdx = (tabIndex + 1) % PREVIEW_TABS.length;
                } else if (e.key === "ArrowLeft") {
                  nextIdx =
                    (tabIndex - 1 + PREVIEW_TABS.length) % PREVIEW_TABS.length;
                } else if (e.key === "Home") {
                  nextIdx = 0;
                } else if (e.key === "End") {
                  nextIdx = PREVIEW_TABS.length - 1;
                }
                if (nextIdx !== null) {
                  e.preventDefault();
                  const nextTab = PREVIEW_TABS[nextIdx];
                  if (nextTab) {
                    selectTabManually(nextTab.key);
                    tabRefs.current[nextIdx]?.focus();
                  }
                }
              }}
              className={`relative min-h-11 min-w-0 overflow-hidden whitespace-nowrap rounded-xl px-2 py-2 text-center text-[11px] font-semibold transition-colors ${
                isSelected
                  ? "text-white"
                  : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
              }`}
            >
              {isSelected && (
                <GlidingPillIndicator
                  layoutId={`${baseId}-preview-pill`}
                  className="absolute inset-0 rounded-xl border border-[var(--accent-primary)]/45 bg-[var(--accent-primary)]/16 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                />
              )}
              <span className="relative z-10 hidden xl:inline">{tab.label}</span>
              <span className="relative z-10 xl:hidden">{tab.shortLabel}</span>

              {isSelected && canAutoAdvance && (
                <motion.span
                  key={`progress-${tab.key}`}
                  aria-hidden="true"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: AUTO_ADVANCE_MS / 1000, ease: "linear" }}
                  style={{ transformOrigin: "left" }}
                  className="pointer-events-none absolute right-2 bottom-0.5 left-2 z-20 h-[2px] rounded-full bg-gradient-to-r from-[var(--accent-primary)] to-emerald-400"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Single Strict-ARIA Tabpanel Wrapper + Spring-Animated Inner Stage */}
      <div
        id={`${baseId}-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${activeTab}`}
        className="p-4 sm:p-5"
      >
        <motion.div
          key={activeTab}
          initial={
            reducedMotion
              ? false
              : {
                  opacity: 0.35,
                  x: direction * 12,
                  filter: "blur(4px)",
                }
          }
          animate={
            reducedMotion
              ? { opacity: 1, x: 0 }
              : {
                  opacity: 1,
                  x: 0,
                  filter: "blur(0px)",
                  transitionEnd: { filter: "none" },
                }
          }
          transition={MOTION_SPRINGS.slide}
        >
          {activeTab === "topup" && (
            <div className="space-y-3.5">
              <div className="vault-surface flex flex-col items-center gap-4 rounded-xl border border-white/[0.08] bg-[var(--bg-primary)]/85 p-4 sm:flex-row">
                {/* Dark Obsidian Reticle Scanner Frame */}
                <div className="relative flex h-28 w-28 shrink-0 items-center justify-center rounded-2xl border border-white/[0.1] bg-[var(--bg-secondary)] p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1.5 left-1.5 h-3 w-3 rounded-tl border-t-2 border-l-2 border-emerald-400"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1.5 right-1.5 h-3 w-3 rounded-tr border-t-2 border-r-2 border-emerald-400"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-1.5 left-1.5 h-3 w-3 rounded-bl border-b-2 border-l-2 border-emerald-400"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-1.5 bottom-1.5 h-3 w-3 rounded-br border-r-2 border-b-2 border-emerald-400"
                  />

                  <div className="flex h-full w-full items-center justify-center rounded-lg bg-white p-1.5 text-slate-950 shadow-sm">
                    <svg
                      viewBox="0 0 100 100"
                      className="h-full w-full"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path d="M6 6h28v28H6V6zm6 6v16h16V12H12zm6 6h4v4h-4v-4z" />
                      <path d="M66 6h28v28H66V6zm6 6v16h16V12H72zm6 6h4v4h-4v-4z" />
                      <path d="M6 66h28v28H6V66zm6 6v16h16V72H12zm6 6h4v4h-4v-4z" />
                      <rect x="42" y="8" width="6" height="6" />
                      <rect x="52" y="14" width="6" height="12" />
                      <rect x="42" y="24" width="6" height="10" />
                      <rect x="8" y="42" width="12" height="6" />
                      <rect x="26" y="42" width="14" height="6" />
                      <rect x="46" y="42" width="10" height="10" />
                      <rect x="64" y="42" width="8" height="6" />
                      <rect x="80" y="42" width="14" height="6" />
                      <rect x="14" y="54" width="8" height="6" />
                      <rect x="30" y="52" width="10" height="8" />
                      <rect x="58" y="54" width="12" height="6" />
                      <rect x="78" y="54" width="10" height="12" />
                      <rect x="42" y="66" width="8" height="8" />
                      <rect x="56" y="66" width="12" height="6" />
                      <rect x="74" y="72" width="8" height="8" />
                      <rect x="44" y="82" width="14" height="12" />
                      <rect x="66" y="84" width="10" height="10" />
                      <rect x="84" y="82" width="10" height="12" />
                    </svg>
                  </div>
                </div>

                <div className="min-w-0 flex-1 space-y-2 text-center sm:text-left">
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    <QrCode className="h-3 w-3" aria-hidden="true" />
                    <span>VietQR Ngân hàng kèm mã đơn</span>
                  </div>
                  <p className="text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                    Nạp số dư ví rõ ràng, 0₫ phụ phí
                  </p>
                  <p className="text-xs leading-relaxed text-zinc-400">
                    Vào Ví trên web tạo đơn nạp để nhận mã VietQR gắn sẵn số tiền &amp; mã đơn đối soát (08:00–23:00).
                  </p>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div className="vault-surface flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[var(--bg-primary)]/60 px-3 py-2 text-xs text-zinc-300">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Đối soát mã giao dịch chính xác</span>
                </div>
                <div className="vault-surface flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[var(--bg-primary)]/60 px-3 py-2 text-xs text-zinc-300 tabular-nums">
                  <RefreshCw className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                  <span>Admin duyệt &amp; cộng ví 08:00–23:00</span>
                </div>
              </div>
            </div>
          )}

          {activeTab === "delivery" && (
            <div className="space-y-2.5">
              <div className="vault-surface flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[var(--bg-primary)]/85 px-3.5 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/15 text-[var(--accent-text)]">
                    <Lock className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold leading-snug text-[var(--text-primary)]">
                      1. Thanh toán 1 chạm bằng số dư ví
                    </p>
                    <p className="text-[11px] leading-snug text-zinc-400">
                      Đặt đơn an toàn bằng số dư ví và giữ đúng gói bạn đã chọn
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  An toàn
                </span>
              </div>

              <div className="vault-surface flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[var(--bg-primary)]/85 px-3.5 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-indigo-400/35 bg-indigo-500/15 text-indigo-300">
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold leading-snug text-[var(--text-primary)]">
                      2. Admin kiểm duyệt &amp; bàn giao chính chủ
                    </p>
                    <p className="text-[11px] leading-snug text-zinc-400">
                      Kiểm tra kỹ từng đơn và gửi Key / thông tin dịch vụ trực tiếp vào hóa đơn
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold text-indigo-300">
                  Chính chủ
                </span>
              </div>

              <div className="vault-surface flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[var(--bg-primary)]/85 px-3.5 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/15 text-[var(--accent-text)]">
                    <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold leading-snug text-[var(--text-primary)]">
                      3. Lưu lịch sử giao dịch &amp; hóa đơn trọn đời
                    </p>
                    <p className="text-[11px] leading-snug text-zinc-400">
                      Xem lại key, hướng dẫn cài đặt và biến động số dư bất cứ lúc nào
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-md border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-text)]">
                  Minh bạch
                </span>
              </div>
            </div>
          )}

          {activeTab === "invoice" && (
            <div className="space-y-3">
              <div className="vault-surface space-y-3 rounded-xl border border-white/[0.08] bg-[var(--bg-primary)]/85 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                      Hóa đơn mẫu minh họa
                    </p>
                    <p className="font-mono text-sm font-bold text-[var(--text-primary)]">
                      HLOI-DEMO-PREVIEW
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    <Wallet className="h-3 w-3" aria-hidden="true" />
                    <span>Hoàn thành</span>
                  </span>
                </div>

                <div
                  className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 transition-colors duration-200 ${
                    copiedDemo
                      ? "border-emerald-400/50 bg-emerald-500/[0.08] shadow-[inset_0_1px_0_rgba(52,211,153,0.18)]"
                      : "border-white/[0.08] bg-[var(--bg-secondary)]"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-wider text-zinc-400">
                      License Key minh họa
                    </p>
                    <p className="break-all font-mono text-xs font-semibold text-emerald-300 sm:text-sm">
                      DEMO-XXXX-XXXX-XXXX
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleCopySampleKey()}
                    className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition active:scale-[0.97] ${
                      copiedDemo
                        ? "border-emerald-400/55 bg-emerald-500/20 text-emerald-200"
                        : "border-white/12 bg-[var(--bg-primary)] text-zinc-200 hover:border-[var(--accent-primary)]/50 hover:text-white"
                    }`}
                  >
                    <TactileCopyIcon
                      copied={copiedDemo}
                      idleIcon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                      copiedIcon={
                        <Check
                          className="h-3.5 w-3.5 text-emerald-300"
                          aria-hidden="true"
                        />
                      }
                    />
                    <span>{copiedDemo ? "Đã chép" : "Sao chép"}</span>
                  </button>
                </div>

                <p className="text-[11px] text-zinc-400">
                  Mẫu hiển thị hóa đơn điện tử sau khi mua thành công — bạn có thể sao chép hoặc tải file .txt ngay trong tài khoản.
                </p>
              </div>
            </div>
          )}
        </motion.div>
      </div>
    </div>
  );
}

"use client";

import {
  Disc3,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";

export const MUSIC_PREFS_STORAGE_KEY = "hloi_music_prefs_v1";
export const PAUSE_OTHER_AUDIO_EVENT = "hloi:pause-other-audio";
const MUSIC_PREFS_CHANGE_EVENT = "hloi:music-prefs-change";
const MUSIC_ENABLE_EVENT = "hloi:music-enable";

const HIDDEN_MUSIC_ROUTE_PREFIXES = [
  "/admin",
  "/seller",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
] as const;

export interface PublicMusicTrack {
  id: string;
  title: string;
  artist: string;
  audio_url: string;
  cover_url: string | null;
}

export interface MusicPrefs {
  enabled: boolean;
  volume: number;
  trackIndex: number;
  minimized?: boolean;
}

export function clampTrackIndex(index: number, trackCount: number): number {
  if (trackCount <= 0 || !Number.isFinite(index)) return 0;
  const normalized = Math.floor(index) % trackCount;
  return normalized < 0 ? normalized + trackCount : normalized;
}

export function clampVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 0.5;
  return Math.min(1, Math.max(0, Number(volume.toFixed(2))));
}

function getDefaultMinimizedForViewport(): boolean {
  if (typeof window === "undefined") return false;
  return window.innerWidth > 0 && window.innerWidth < 640;
}

export function readMusicPrefs(
  defaultEnabled: boolean,
  trackCount: number
): MusicPrefs {
  const defaultMin = getDefaultMinimizedForViewport();
  const fallback: MusicPrefs = {
    enabled: defaultEnabled,
    volume: 0.5,
    trackIndex: 0,
    ...(defaultMin ? { minimized: true } : {}),
  };

  if (typeof window === "undefined" || !window.localStorage) {
    return fallback;
  }

  try {
    const raw = window.localStorage.getItem(MUSIC_PREFS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<MusicPrefs>;
    const resolvedMin =
      typeof parsed.minimized === "boolean" ? parsed.minimized : defaultMin;
    return {
      enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : defaultEnabled,
      volume: typeof parsed.volume === "number" ? clampVolume(parsed.volume) : 0.5,
      trackIndex:
        typeof parsed.trackIndex === "number"
          ? clampTrackIndex(parsed.trackIndex, trackCount)
          : 0,
      ...(resolvedMin ? { minimized: true } : typeof parsed.minimized === "boolean" ? { minimized: false } : {}),
    };
  } catch {
    return fallback;
  }
}

export function writeMusicPrefs(prefs: MusicPrefs): void {
  if (typeof window === "undefined" || !window.localStorage) {
    return;
  }
  try {
    const normalized: MusicPrefs = {
      enabled: prefs.enabled,
      volume: prefs.volume,
      trackIndex: prefs.trackIndex,
      ...(typeof prefs.minimized === "boolean"
        ? { minimized: prefs.minimized }
        : {}),
    };
    window.localStorage.setItem(MUSIC_PREFS_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

export function isSafeAudioUrl(url: string): boolean {
  return isSafePublicMediaUrl(url);
}

export function resolveAudioSrc(
  tracks: readonly PublicMusicTrack[],
  trackIndex: number,
  hasUserClickedPlay: boolean
): string | undefined {
  if (!hasUserClickedPlay || tracks.length === 0) {
    return undefined;
  }
  const safeIndex = clampTrackIndex(trackIndex, tracks.length);
  const track = tracks[safeIndex];
  if (!track || !isSafeAudioUrl(track.audio_url)) {
    return undefined;
  }
  return track.audio_url;
}

function subscribeMusicStorage(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const handleStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === MUSIC_PREFS_STORAGE_KEY) {
      onStoreChange();
    }
  };
  const handleCustom = () => onStoreChange();

  window.addEventListener("storage", handleStorage);
  window.addEventListener(MUSIC_PREFS_CHANGE_EVENT, handleCustom);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(MUSIC_PREFS_CHANGE_EVENT, handleCustom);
  };
}

function getSerializedPrefsSnapshot(defaultEnabled: boolean): string {
  const defaultMin = getDefaultMinimizedForViewport();
  const fallbackJson = JSON.stringify({
    enabled: defaultEnabled,
    volume: 0.5,
    trackIndex: 0,
    ...(defaultMin ? { minimized: true } : {}),
  });
  if (typeof window === "undefined" || !window.localStorage) {
    return fallbackJson;
  }
  try {
    return window.localStorage.getItem(MUSIC_PREFS_STORAGE_KEY) ?? fallbackJson;
  } catch {
    return fallbackJson;
  }
}

function parseSerializedPrefs(
  raw: string,
  defaultEnabled: boolean,
  trackCount: number
): MusicPrefs {
  const defaultMin = getDefaultMinimizedForViewport();
  try {
    const parsed = JSON.parse(raw) as Partial<MusicPrefs>;
    const resolvedMin =
      typeof parsed.minimized === "boolean" ? parsed.minimized : defaultMin;
    return {
      enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : defaultEnabled,
      volume: typeof parsed.volume === "number" ? clampVolume(parsed.volume) : 0.5,
      trackIndex:
        typeof parsed.trackIndex === "number"
          ? clampTrackIndex(parsed.trackIndex, trackCount)
          : 0,
      ...(resolvedMin ? { minimized: true } : {}),
    };
  } catch {
    return {
      enabled: defaultEnabled,
      volume: 0.5,
      trackIndex: 0,
      ...(defaultMin ? { minimized: true } : {}),
    };
  }
}

interface MusicWidgetProps {
  tracks: PublicMusicTrack[];
  settingsEnabled: boolean;
}

export function MusicWidget({ tracks, settingsEnabled }: MusicWidgetProps) {
  const pathname = usePathname();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [hasUserClickedPlay, setHasUserClickedPlay] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  const rawPrefs = useSyncExternalStore(
    subscribeMusicStorage,
    () => getSerializedPrefsSnapshot(settingsEnabled),
    () => JSON.stringify({ enabled: settingsEnabled, volume: 0.5, trackIndex: 0 })
  );

  const prefs = parseSerializedPrefs(rawPrefs, settingsEnabled, tracks.length);
  const isMinimized = prefs.minimized === true;

  const updatePrefs = useCallback(
    (updater: (prev: MusicPrefs) => MusicPrefs) => {
      const current = readMusicPrefs(settingsEnabled, tracks.length);
      const next = updater(current);
      writeMusicPrefs(next);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(MUSIC_PREFS_CHANGE_EVENT));
      }
    },
    [settingsEnabled, tracks.length]
  );

  const setMinimizedPersisted = useCallback(
    (nextMinimized: boolean) => {
      updatePrefs((prev) => ({
        enabled: prev.enabled,
        volume: prev.volume,
        trackIndex: prev.trackIndex,
        minimized: nextMinimized,
      }));
    },
    [updatePrefs]
  );

  useEffect(() => {
    const handleReEnable = () => {
      updatePrefs((prev) => ({
        enabled: true,
        volume: prev.volume,
        trackIndex: prev.trackIndex,
      }));
    };
    const handlePauseOther = (event: Event) => {
      const custom = event as CustomEvent<{ source?: string }>;
      if (custom.detail?.source === "music-widget") return;
      const el = audioRef.current;
      if (el && !el.paused) {
        el.pause();
        setIsPlaying(false);
      }
    };
    window.addEventListener(MUSIC_ENABLE_EVENT, handleReEnable);
    window.addEventListener(PAUSE_OTHER_AUDIO_EVENT, handlePauseOther);
    return () => {
      window.removeEventListener(MUSIC_ENABLE_EVENT, handleReEnable);
      window.removeEventListener(PAUSE_OTHER_AUDIO_EVENT, handlePauseOther);
    };
  }, [updatePrefs]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.volume = prefs.volume;
  }, [prefs.volume, hasUserClickedPlay]);

  if (!settingsEnabled || tracks.length === 0 || !prefs.enabled) {
    return null;
  }

  const activeIndex = clampTrackIndex(prefs.trackIndex, tracks.length);
  const currentTrack = tracks[activeIndex];
  if (!currentTrack) {
    return null;
  }

  const isHiddenRoute = Boolean(
    pathname &&
      HIDDEN_MUSIC_ROUTE_PREFIXES.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
      )
  );
  if (isHiddenRoute && !hasUserClickedPlay) {
    return null;
  }
  const isProductDetailRoute = Boolean(
    pathname?.startsWith("/store/") && pathname !== "/store"
  );
  const audioSrc = resolveAudioSrc(tracks, activeIndex, hasUserClickedPlay);

  const handleTogglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;

    if (!hasUserClickedPlay) {
      const nextSrc = resolveAudioSrc(tracks, activeIndex, true);
      if (!nextSrc) return;
      setHasUserClickedPlay(true);
      el.src = nextSrc;
      el.volume = prefs.volume;
      window.dispatchEvent(
        new CustomEvent(PAUSE_OTHER_AUDIO_EVENT, {
          detail: { source: "music-widget" },
        })
      );
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
      return;
    }

    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      window.dispatchEvent(
        new CustomEvent(PAUSE_OTHER_AUDIO_EVENT, {
          detail: { source: "music-widget" },
        })
      );
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const handleStepTrack = async (delta: number) => {
    if (tracks.length <= 1) return;
    const nextIndex = clampTrackIndex(activeIndex + delta, tracks.length);
    updatePrefs((prev) => ({ ...prev, trackIndex: nextIndex }));

    const el = audioRef.current;
    if (!el || !hasUserClickedPlay) return;

    const nextSrc = resolveAudioSrc(tracks, nextIndex, true);
    if (!nextSrc) return;
    el.src = nextSrc;
    if (isPlaying) {
      try {
        await el.play();
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const handleDisable = () => {
    const el = audioRef.current;
    if (el) {
      el.pause();
    }
    setIsPlaying(false);
    updatePrefs((prev) => ({ ...prev, enabled: false }));
  };

  const handleToggleMute = () => {
    updatePrefs((prev) => ({
      ...prev,
      volume: prev.volume > 0 ? 0 : 0.5,
    }));
  };

  return (
    <aside
      aria-label="Trình phát nhạc nền"
      data-testid="music-widget"
      hidden={isHiddenRoute}
      className={`${
        isHiddenRoute
          ? "hidden"
          : `fixed right-3 ${
              isProductDetailRoute ? "bottom-[8.25rem]" : "bottom-[7.75rem]"
            } z-30 max-w-[calc(100vw-1.5rem)] pb-[env(safe-area-inset-bottom)] text-[var(--text-primary)] print:hidden lg:right-4 lg:bottom-[68px]`
      } ${isMinimized ? "w-auto" : "w-[300px]"}`}
    >
      <audio
        ref={audioRef}
        preload="none"
        src={audioSrc}
        onEnded={() => void handleStepTrack(1)}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
      />

      {isMinimized ? (
        <div className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-[var(--bg-secondary)]/95 py-1 pr-1.5 pl-2.5 shadow-2xl shadow-slate-900/10">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15">
            <Disc3
              className={`h-3.5 w-3.5 text-[var(--accent-primary)] ${
                isPlaying ? "motion-safe:animate-spin" : ""
              }`}
              aria-hidden="true"
            />
          </span>

          <span className="max-w-[104px] truncate text-xs font-medium text-[var(--text-primary)]">
            {currentTrack.title}
          </span>

          <button
            type="button"
            onClick={() => void handleTogglePlay()}
            aria-label={isPlaying ? "Tạm dừng nhạc" : "Phát nhạc"}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-solid)] text-white transition-opacity hover:opacity-90"
          >
            {isPlaying ? (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setMinimizedPersisted(false)}
            aria-label="Mở rộng trình phát nhạc"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100/80 hover:text-slate-900"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleDisable}
            aria-label="Ẩn trình phát nhạc"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100/80 hover:text-slate-900"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-[var(--bg-secondary)]/95 p-3 shadow-2xl shadow-slate-900/10">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15">
                <Disc3
                  className={`h-4 w-4 text-[var(--accent-primary)] ${
                    isPlaying ? "motion-safe:animate-spin" : ""
                  }`}
                  aria-hidden="true"
                />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                  {currentTrack.title}
                </p>
                <p className="truncate text-[11px] text-slate-500">
                  {currentTrack.artist || "KetStore Audio"}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={() => setMinimizedPersisted(true)}
                aria-label="Thu gọn trình phát nhạc"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100/80 hover:text-slate-900"
              >
                <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleDisable}
                aria-label="Ẩn trình phát nhạc"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100/80 hover:text-slate-900"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleStepTrack(-1)}
                disabled={tracks.length <= 1}
                aria-label="Bài trước"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-[var(--bg-primary)] text-slate-600 transition-colors hover:border-slate-200 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <SkipBack className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => void handleTogglePlay()}
                aria-label={isPlaying ? "Tạm dừng nhạc" : "Phát nhạc"}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--accent-solid)] text-white transition-opacity hover:opacity-90"
              >
                {isPlaying ? (
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleStepTrack(1)}
                disabled={tracks.length <= 1}
                aria-label="Bài tiếp theo"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-[var(--bg-primary)] text-slate-600 transition-colors hover:border-slate-200 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={prefs.volume === 0 ? "Bật âm thanh" : "Tắt tiếng"}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100/80 hover:text-slate-900"
              >
                {prefs.volume === 0 ? (
                  <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={prefs.volume}
                aria-label="Âm lượng nhạc nền"
                onChange={(e) =>
                  updatePrefs((prev) => ({
                    ...prev,
                    volume: clampVolume(Number.parseFloat(e.target.value)),
                  }))
                }
                className="h-1.5 w-20 cursor-pointer accent-[var(--accent-primary)]"
              />
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}

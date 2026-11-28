"use client";

import { MotionConfig, motion } from "motion/react";
import Image from "next/image";
import { useSyncExternalStore } from "react";
import type { CharacterSlot, SiteSettings } from "@/lib/validation/settings";

interface HeroShowcaseProps {
  slots: SiteSettings["character_slots"];
}

type SlotKey = "gojo" | "sukuna" | "leon";

interface SlotThemeConfig {
  key: SlotKey;
  subtitle: string;
  accentFrom: string;
  accentTo: string;
  ringColor: string;
}

const SLOT_CONFIGS: readonly SlotThemeConfig[] = [
  {
    key: "gojo",
    subtitle: "Vô Hạn · Aura Lam Tím",
    accentFrom: "from-purple-500/25",
    accentTo: "to-blue-500/15",
    ringColor: "#A855F7",
  },
  {
    key: "sukuna",
    subtitle: "Huyết Ấn · Aura Đỏ Tím",
    accentFrom: "from-rose-500/25",
    accentTo: "to-purple-600/15",
    ringColor: "#F43F5E",
  },
  {
    key: "leon",
    subtitle: "Chiến Thuật · Aura Bạc Lam",
    accentFrom: "from-blue-500/25",
    accentTo: "to-cyan-500/15",
    ringColor: "#3B82F6",
  },
] as const;

export function isSafeSlotImageUrl(url: string | null): url is string {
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
  ringColor,
}: {
  slotKey: SlotKey;
  ringColor: string;
}) {
  return (
    <div
      data-testid={`slot-fallback-${slotKey}`}
      className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#06060A]"
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-60"
        style={{
          backgroundImage: `radial-gradient(circle at 50% 45%, ${ringColor}33 0%, transparent 65%)`,
        }}
      />

      {slotKey === "gojo" && (
        <svg
          aria-hidden="true"
          viewBox="0 0 160 120"
          className="relative h-28 w-36"
          fill="none"
        >
          <circle cx="80" cy="60" r="38" stroke={ringColor} strokeWidth="1.5" strokeOpacity="0.6" />
          <circle cx="80" cy="60" r="24" stroke="#3B82F6" strokeWidth="1.5" strokeDasharray="6 4" />
          <circle cx="80" cy="60" r="8" fill={ringColor} fillOpacity="0.85" />
          <path d="M24 60H136" stroke="white" strokeOpacity="0.18" strokeWidth="1" />
        </svg>
      )}

      {slotKey === "sukuna" && (
        <svg
          aria-hidden="true"
          viewBox="0 0 160 120"
          className="relative h-28 w-36"
          fill="none"
        >
          <polygon
            points="80,16 122,94 38,94"
            stroke={ringColor}
            strokeWidth="1.5"
            strokeOpacity="0.7"
          />
          <polygon
            points="80,32 108,84 52,84"
            stroke="#A855F7"
            strokeWidth="1.25"
            strokeDasharray="4 4"
          />
          <line x1="40" y1="30" x2="120" y2="90" stroke="white" strokeOpacity="0.22" strokeWidth="1" />
          <line x1="120" y1="30" x2="40" y2="90" stroke="white" strokeOpacity="0.22" strokeWidth="1" />
        </svg>
      )}

      {slotKey === "leon" && (
        <svg
          aria-hidden="true"
          viewBox="0 0 160 120"
          className="relative h-28 w-36"
          fill="none"
        >
          <polygon
            points="80,14 118,36 118,84 80,106 42,84 42,36"
            stroke={ringColor}
            strokeWidth="1.5"
            strokeOpacity="0.75"
          />
          <circle cx="80" cy="60" r="20" stroke="#94A3B8" strokeWidth="1.25" strokeDasharray="3 3" />
          <path d="M80 34V86M54 60H106" stroke="white" strokeOpacity="0.25" strokeWidth="1" />
        </svg>
      )}
    </div>
  );
}

function SlotMedia({
  slotKey,
  slot,
  ringColor,
  isDesktop,
  reducedMotion,
}: {
  slotKey: SlotKey;
  slot: CharacterSlot;
  ringColor: string;
  isDesktop: boolean;
  reducedMotion: boolean;
}) {
  const safeUrl = isSafeSlotImageUrl(slot.media_url) ? slot.media_url : null;

  if (slot.media_type === "image" && safeUrl) {
    return (
      <Image
        src={safeUrl}
        alt={slot.label}
        fill
        sizes="(max-width: 768px) 100vw, 33vw"
        className="object-cover"
      />
    );
  }

  if (slot.media_type === "video" && safeUrl && isDesktop && !reducedMotion) {
    return (
      <video
        src={safeUrl}
        autoPlay
        muted
        playsInline
        loop
        preload="metadata"
        aria-label={slot.label}
        className="h-full w-full object-cover"
      />
    );
  }

  return <FallbackSlotArtwork slotKey={slotKey} ringColor={ringColor} />;
}

export function HeroShowcase({ slots }: HeroShowcaseProps) {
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

  return (
    <MotionConfig reducedMotion="user">
      <section
        aria-labelledby="showcase-heading"
        className="mx-auto max-w-6xl px-4 py-12 sm:px-6"
      >
        <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-[var(--accent-primary)]">
              Showcase Slots
            </p>
            <h2
              id="showcase-heading"
              className="mt-1 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
            >
              Không Gian Trưng Bày Chủ Đề
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Tùy chỉnh trực tiếp hình ảnh/video hoặc giữ nguyên đồ họa vector mặc định từ trang quản trị.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SLOT_CONFIGS.map((cfg, index) => {
            const slot = slots[cfg.key];
            return (
              <motion.article
                key={cfg.key}
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.28, delay: index * 0.05, ease: [0.23, 1, 0.32, 1] }}
                className="group overflow-hidden rounded-2xl border border-white/10 bg-[var(--bg-secondary)] transition-colors hover:border-[var(--accent-primary)]/40"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-white/10">
                  <SlotMedia
                    slotKey={cfg.key}
                    slot={slot}
                    ringColor={cfg.ringColor}
                    isDesktop={isDesktop}
                    reducedMotion={reducedMotion}
                  />
                  <div
                    className={`pointer-events-none absolute inset-0 bg-gradient-to-t ${cfg.accentFrom} ${cfg.accentTo} opacity-40`}
                  />
                </div>

                <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {slot.label}
                    </h3>
                    <p className="truncate text-xs text-slate-400">{cfg.subtitle}</p>
                  </div>
                  <span className="shrink-0 rounded-lg border border-white/10 bg-[var(--bg-primary)] px-2 py-0.5 font-mono text-[11px] uppercase text-slate-300">
                    {slot.media_type}
                  </span>
                </div>
              </motion.article>
            );
          })}
        </div>
      </section>
    </MotionConfig>
  );
}

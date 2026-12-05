"use client";

import { useShouldReduceMotion } from "@animate-ui/react/utils/motion";
import { Flame, Pause, Play, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ProductPublic } from "@/lib/supabase/types";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";

export function HomeScrollProgressBar() {
  const barRef = useRef<HTMLDivElement | null>(null);
  const shouldReduceMotion = useShouldReduceMotion();

  useEffect(() => {
    if (shouldReduceMotion) return;
    const supportsScrollTimeline =
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("animation-timeline", "scroll()");
    if (supportsScrollTimeline) return;

    let rafId = 0;
    const updateProgress = () => {
      rafId = 0;
      const el = barRef.current;
      if (!el) return;
      const maxScroll =
        document.documentElement.scrollHeight - window.innerHeight;
      const ratio =
        maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
      el.style.transform = `scaleX(${ratio})`;
    };

    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(updateProgress);
    };

    updateProgress();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [shouldReduceMotion]);

  if (shouldReduceMotion) return null;

  return (
    <div
      ref={barRef}
      aria-hidden="true"
      data-testid="home-scroll-progress"
      className="home-scroll-progress pointer-events-none fixed top-0 right-0 left-0 z-[60] h-[3px] bg-gradient-to-r from-[var(--accent-primary)] via-indigo-400 to-cyan-400"
    />
  );
}

interface TickerChip {
  id: string;
  label: string;
  badge?: string;
  href: string;
}

export function HomeLoopMarquee({
  trendingProducts = [],
  workingHoursStart = "08:00",
  workingHoursEnd = "23:00",
}: {
  trendingProducts?: ProductPublic[];
  workingHoursStart?: string;
  workingHoursEnd?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const shouldReduceMotion = useShouldReduceMotion();
  const [isUserPaused, setIsUserPaused] = useState(false);
  const [isPointerHovered, setIsPointerHovered] = useState(false);
  const [isInViewport, setIsInViewport] = useState(true);

  useEffect(() => {
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsInViewport(entry.isIntersecting);
        }
      },
      { rootMargin: "80px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const isPaused = Boolean(
    shouldReduceMotion || isUserPaused || isPointerHovered || !isInViewport
  );

  const staticHighlights: TickerChip[] = [
    {
      id: "hl-instant",
      badge: "HOT",
      label: "Giao License Key tự động & tức thì sau xác nhận",
      href: "/store",
    },
    {
      id: "hl-vietqr",
      badge: "VÍ 10K",
      label: "Nạp ví mệnh giá chẵn 10k qua VietQR kèm mã số ngẫu nhiên",
      href: "/deposit",
    },
    {
      id: "hl-chat",
      badge: "CHAT",
      label: `Chat hỗ trợ trực tiếp ảnh, chữ, số (${workingHoursStart}–${workingHoursEnd})`,
      href: "/tickets",
    },
  ];

  const productChips: TickerChip[] = trendingProducts.slice(0, 5).map((p, i) => {
    const isFree =
      p.product_mode === "free_link" || p.product_mode === "free_direct";
    const effective = isFree
      ? 0
      : resolveEffectiveUnitPriceClient(p, 1).unitPrice;
    return {
      id: `trend-${p.id}`,
      badge: `#${i + 1} THỊNH HÀNH`,
      label: `${p.name} · ${effective === 0 ? "Miễn phí" : `${effective.toLocaleString("vi-VN")} ₫`}`,
      href: `/store/${encodeURIComponent(p.slug)}`,
    };
  });

  const items = [...productChips, ...staticHighlights];

  return (
    <section
      ref={containerRef}
      aria-label="Bảng tin thịnh hành & tiện ích nổi bật"
      data-testid="home-loop-marquee"
      onPointerEnter={() => setIsPointerHovered(true)}
      onPointerLeave={() => setIsPointerHovered(false)}
      className="relative border-b border-white/[0.08] bg-[var(--bg-secondary)]/85 py-2"
    >
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 sm:px-6">
        <div className="marquee-edge-fade min-w-0 flex-1 overflow-hidden py-1">
          {shouldReduceMotion ? (
            <div className="flex flex-wrap items-center gap-2">
              {items.slice(0, 4).map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  className="vault-surface inline-flex min-h-10 items-center gap-1.5 rounded-full border border-white/10 bg-[var(--bg-primary)] px-3 py-1.5 text-xs text-zinc-200 tabular-nums transition hover:border-[var(--accent-primary)]/45 hover:text-white"
                >
                  {item.badge && (
                    <span className="rounded bg-[var(--accent-primary)]/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-text)]">
                      {item.badge}
                    </span>
                  )}
                  <span className="truncate">{item.label}</span>
                </Link>
              ))}
            </div>
          ) : (
            <div
              data-paused={isPaused ? "true" : "false"}
              className="home-marquee-track flex w-max items-center gap-3"
            >
              {items.map((item) => (
                <Link
                  key={`a-${item.id}`}
                  href={item.href}
                  className="vault-surface inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-[var(--bg-primary)] px-3.5 py-1.5 text-xs text-zinc-200 tabular-nums transition hover:border-[var(--accent-primary)]/45 hover:text-white"
                >
                  {item.badge?.includes("THỊNH HÀNH") ? (
                    <Flame className="h-3 w-3 text-amber-400" aria-hidden="true" />
                  ) : (
                    <Sparkles
                      className="h-3 w-3 text-[var(--accent-text)]"
                      aria-hidden="true"
                    />
                  )}
                  {item.badge && (
                    <span className="font-mono text-[10px] font-bold text-amber-300">
                      {item.badge}
                    </span>
                  )}
                  <span className="whitespace-nowrap">{item.label}</span>
                </Link>
              ))}
              <div
                aria-hidden="true"
                className="pointer-events-none flex items-center gap-3 select-none"
              >
                {items.map((item) => (
                  <span
                    key={`b-${item.id}`}
                    className="vault-surface inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-[var(--bg-primary)] px-3.5 py-1.5 text-xs text-zinc-200 tabular-nums"
                  >
                    {item.badge?.includes("THỊNH HÀNH") ? (
                      <Flame className="h-3 w-3 text-amber-400" aria-hidden="true" />
                    ) : (
                      <Sparkles
                        className="h-3 w-3 text-[var(--accent-text)]"
                        aria-hidden="true"
                      />
                    )}
                    {item.badge && (
                      <span className="font-mono text-[10px] font-bold text-amber-300">
                        {item.badge}
                      </span>
                    )}
                    <span className="whitespace-nowrap">{item.label}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {!shouldReduceMotion && (
          <button
            type="button"
            onClick={() => setIsUserPaused((prev) => !prev)}
            aria-label={
              isUserPaused
                ? "Chạy tiếp bảng tin chạy ngang"
                : "Tạm dừng bảng tin chạy ngang"
            }
            data-testid="home-marquee-toggle"
            className="vault-surface inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-[var(--bg-primary)] px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:border-white/25 hover:text-white sm:min-h-9 sm:py-1"
          >
            {isUserPaused ? (
              <>
                <Play className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                <span className="hidden sm:inline">Chạy tiếp</span>
              </>
            ) : (
              <>
                <Pause className="h-3 w-3 text-amber-300" aria-hidden="true" />
                <span className="hidden sm:inline">Tạm dừng</span>
              </>
            )}
          </button>
        )}
      </div>
    </section>
  );
}

export function HomeScrollReveal({
  children,
  className = "",
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  void delay;
  const shouldReduceMotion = useShouldReduceMotion();

  if (shouldReduceMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <div className={`home-scroll-entry ${className}`.trim()}>{children}</div>
  );
}

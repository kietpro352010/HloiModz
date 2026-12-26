"use client";

import { Flame, Gamepad2, Sparkles, Swords } from "lucide-react";
import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { ProductPublic } from "@/lib/supabase/types";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";

function subscribeReducedMotion(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getReducedMotionServerSnapshot(): boolean {
  return false;
}

function useNativeReduceMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );
}

export function HomeScrollProgressBar() {
  const barRef = useRef<HTMLDivElement | null>(null);
  const shouldReduceMotion = useNativeReduceMotion();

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
      className="home-scroll-progress pointer-events-none fixed top-0 right-0 left-0 z-[60] h-[3px] bg-gradient-to-r from-[var(--accent-primary)] via-blue-500 to-cyan-400"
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
  showServiceTrack = false,
  referenceNowMs,
}: {
  trendingProducts?: ProductPublic[];
  workingHoursStart?: string;
  workingHoursEnd?: string;
  showServiceTrack?: boolean;
  referenceNowMs?: number;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const shouldReduceMotion = useNativeReduceMotion();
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

  const isPaused = Boolean(shouldReduceMotion || !isInViewport);

  const staticHighlights: TickerChip[] = [
    {
      id: "hl-instant",
      badge: "BLOX FRUITS",
      label: "185 gói: Cày thuê 9 chủ đề từ 15K · Robux 120h (23K → 19.5K) · 35 Trái Perm · 21 Trái Rương từ 20K · Kiểm tra nick Roblox tức thì · Acc Random 9K–49K",
      href: "/store",
    },
    {
      id: "hl-vietqr",
      badge: "VIETQR",
      label: "Nạp ví tự động 24/7 qua VietQR hoặc Thẻ cào 75%",
      href: "/deposit",
    },
    {
      id: "hl-chat",
      badge: "HỖ TRỢ",
      label: `Chat hỗ trợ trực tiếp ảnh, chữ, số (${workingHoursStart}–${workingHoursEnd})`,
      href: "/tickets",
    },
  ];

  const productChips: TickerChip[] = trendingProducts.slice(0, 6).map((p, i) => {
    const isFree =
      p.product_mode === "free_link" || p.product_mode === "free_direct";
    const effective = isFree
      ? 0
      : resolveEffectiveUnitPriceClient(p, 1, referenceNowMs ?? 0).unitPrice;
    return {
      id: `trend-${p.id}`,
      badge: `#${i + 1} THỊNH HÀNH`,
      label: `${p.name} · ${effective === 0 ? "Miễn phí" : `${effective.toLocaleString("vi-VN")} ₫`}`,
      href: `/store/${encodeURIComponent(p.slug)}`,
    };
  });

  const serviceLoopChips: TickerChip[] = [
    { id: "svc-robux", badge: "23K → 19.5K", label: "Robux 120h Chính Hãng", href: "/store?q=Robux" },
    { id: "svc-gp", badge: "TỪ 25K", label: "18 Gamepass & Bundle 2026", href: "/store?q=Gamepass" },
    { id: "svc-perm", badge: "TỪ 125K", label: "35 Trái Vĩnh Viễn (≥500R$)", href: "/store?q=Tr%C3%A1i%20V%C4%A9nh%20Vi%E1%BB%85n" },
    { id: "svc-ruong", badge: "TỪ 20K", label: "21 Trái Lưu Trữ Trong Rương", href: "/store?q=Tr%C3%A1i%20R%C6%B0%C6%A1ng" },
    { id: "svc-lv", badge: "TỪ 45K", label: "Cày Level & NV Ẩn 2800–3000", href: "/store?q=Level" },
    { id: "svc-beli", badge: "TỪ 25K", label: "Cày Beli & Fragment", href: "/store?q=Beli" },
    { id: "svc-mas", badge: "TỪ 30K", label: "Mastery & Raid Thức Tỉnh", href: "/store?q=Mastery" },
    { id: "svc-cdk", badge: "TỪ 15K", label: "Vũ Khí, Võ & Leviathan", href: "/store?q=CDK" },
    { id: "svc-v3", badge: "TỪ 40K", label: "Tộc Race V1–V4 & Draco Dojo", href: "/store?q=V4" },
    { id: "svc-bounty", badge: "TỪ 15K", label: "Bounty · Update 26/27 · Haki", href: "/store?q=Bounty" },
    { id: "svc-random", badge: "9K · 29K · 49K", label: "Acc Random Mini / Pro / Ultra", href: "/store?q=Acc%20Random" },
  ];

  const items = [...productChips, ...staticHighlights];

  return (
    <section
      ref={containerRef}
      aria-label="Bảng tin thịnh hành & tiện ích nổi bật"
      data-testid="home-loop-marquee"
      className="relative overflow-hidden border-b border-slate-900/20 bg-white/80 py-2 backdrop-blur-xs dark:border-[#243047] dark:bg-[#0D1424]/85 sm:py-2.5"
    >
      <div className="mx-auto max-w-7xl space-y-1.5 px-3 sm:px-6">
        {/* Track 1: Infinite Left Loop (Trending Products + Real Highlights) */}
        <div className="marquee-edge-fade min-w-0 overflow-hidden py-0.5">
          {shouldReduceMotion ? (
            <div className="flex flex-wrap items-center gap-2">
              {items.slice(0, 4).map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  className="vault-surface inline-flex min-h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-[var(--bg-primary)] px-3 py-1 text-xs text-slate-800 tabular-nums transition hover:border-[var(--accent-primary)]/45 hover:text-slate-900"
                >
                  {item.badge && (
                    <span className="rounded bg-[var(--accent-primary)]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-text)]">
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
              className="home-marquee-track flex w-max items-center gap-2.5 sm:gap-3"
            >
              {items.map((item) => (
                <Link
                  key={`a-${item.id}`}
                  href={item.href}
                  className="vault-surface inline-flex min-h-8.5 shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-800 tabular-nums shadow-2xs transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#161B26] dark:text-slate-200 sm:min-h-9 sm:px-3.5 sm:text-xs"
                >
                  {item.badge?.includes("THỊNH HÀNH") ? (
                    <Flame className="h-3 w-3 shrink-0 text-amber-500" aria-hidden="true" />
                  ) : (
                    <Sparkles
                      className="h-3 w-3 shrink-0 text-[var(--accent-primary)]"
                      aria-hidden="true"
                    />
                  )}
                  {item.badge && (
                    <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-[var(--accent-primary)] dark:bg-[#3B82F6]/20 dark:text-[#93C5FD] sm:text-[10px]">
                      {item.badge}
                    </span>
                  )}
                  <span className="whitespace-nowrap">{item.label}</span>
                </Link>
              ))}
              <div
                aria-hidden="true"
                className="pointer-events-none flex items-center gap-2.5 select-none sm:gap-3"
              >
                {items.map((item) => (
                  <span
                    key={`b-${item.id}`}
                    className="vault-surface inline-flex min-h-8.5 shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-800 tabular-nums shadow-2xs dark:border-[#272D3D] dark:bg-[#161B26] dark:text-slate-200 sm:min-h-9 sm:px-3.5 sm:text-xs"
                  >
                    {item.badge?.includes("THỊNH HÀNH") ? (
                      <Flame className="h-3 w-3 shrink-0 text-amber-500" aria-hidden="true" />
                    ) : (
                      <Sparkles
                        className="h-3 w-3 shrink-0 text-[var(--accent-primary)]"
                        aria-hidden="true"
                      />
                    )}
                    {item.badge && (
                      <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-[var(--accent-primary)] dark:bg-[#3B82F6]/20 dark:text-[#93C5FD] sm:text-[10px]">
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

        {/* Track 2 (Desktop): Opposing Right Infinite Loop for 10 Blox Fruits Service Groups */}
        {showServiceTrack && !shouldReduceMotion && (
          <div
            data-testid="home-service-reverse-marquee"
            className="marquee-edge-fade hidden min-w-0 overflow-hidden py-0.5 sm:block"
          >
            <div
              data-paused={isPaused ? "true" : "false"}
              className="home-marquee-track-reverse flex w-max items-center gap-2.5"
            >
              {serviceLoopChips.map((chip) => (
                <Link
                  key={`sa-${chip.id}`}
                  href={chip.href}
                  className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full border border-slate-900/20 bg-slate-50/90 px-3 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-[var(--accent-primary)] hover:bg-blue-50/80 hover:text-[var(--accent-primary)] dark:border-[#243047] dark:bg-[#111622] dark:text-slate-300 dark:hover:border-[#3B82F6]"
                >
                  {chip.id === "svc-combo" ? (
                    <Gamepad2 className="h-3 w-3 shrink-0 text-amber-500" aria-hidden="true" />
                  ) : (
                    <Swords className="h-3 w-3 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                  )}
                  <span className="whitespace-nowrap">{chip.label}</span>
                  {chip.badge && (
                    <span className="rounded-full border border-emerald-500/30 bg-emerald-50 px-1.5 py-0.2 font-mono text-[9.5px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                      {chip.badge}
                    </span>
                  )}
                </Link>
              ))}
              <div
                aria-hidden="true"
                className="pointer-events-none flex items-center gap-2.5 select-none"
              >
                {serviceLoopChips.map((chip) => (
                  <span
                    key={`sb-${chip.id}`}
                    className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full border border-slate-900/20 bg-slate-50/90 px-3 py-1 text-[11px] font-semibold text-slate-700 dark:border-[#243047] dark:bg-[#111622] dark:text-slate-300"
                  >
                    {chip.id === "svc-combo" ? (
                      <Gamepad2 className="h-3 w-3 shrink-0 text-amber-500" aria-hidden="true" />
                    ) : (
                      <Swords className="h-3 w-3 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                    )}
                    <span className="whitespace-nowrap">{chip.label}</span>
                    {chip.badge && (
                      <span className="rounded-full border border-emerald-500/30 bg-emerald-50 px-1.5 py-0.2 font-mono text-[9.5px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                        {chip.badge}
                      </span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          </div>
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
  const ref = useRef<HTMLDivElement | null>(null);
  const shouldReduceMotion = useNativeReduceMotion();
  const [revealState, setRevealState] = useState<"native" | "pending" | "visible">("native");

  useEffect(() => {
    if (shouldReduceMotion) return;
    const supportsNativeViewTimeline =
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("animation-timeline", "view()") &&
      CSS.supports("animation-range", "entry");
    if (supportsNativeViewTimeline) return;

    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.92) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      setRevealState("pending");
    });

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setRevealState("visible");
          observer.disconnect();
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -30px 0px" }
    );
    observer.observe(el);

    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [shouldReduceMotion]);

  if (shouldReduceMotion) {
    return <div className={className}>{children}</div>;
  }

  const revealStyle: CSSProperties | undefined =
    delay > 0
      ? ({ "--reveal-delay": `${Math.round(delay * 1000)}ms` } as CSSProperties)
      : undefined;

  return (
    <div
      ref={ref}
      style={revealStyle}
      data-reveal={revealState === "native" ? undefined : revealState}
      className={`home-scroll-entry ${className}`.trim()}
    >
      {children}
    </div>
  );
}

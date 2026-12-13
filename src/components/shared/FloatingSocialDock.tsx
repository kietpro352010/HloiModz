"use client";

import { useShouldReduceMotion } from "@animate-ui/react/utils/motion";
import {
  ChevronRight,
  Clock,
  Headphones,
  LifeBuoy,
  MessageCircleHeart,
  Send,
  ShieldAlert,
  Store,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { MOTION_SPRINGS } from "@/components/motion/MotionPrimitives";

export interface FloatingSocialDockProps {
  discordUrl: string;
  zaloUrl: string;
  tiktokUrl: string;
  telegramUrl?: string;
  workingHoursStart?: string;
  workingHoursEnd?: string;
  antiPhishingNote?: string;
}

interface SocialChannelConfig {
  id: "discord" | "zalo" | "tiktok";
  label: string;
  href: string;
  accentClass: string;
  badgeBgClass: string;
  ariaLabel: string;
  title: string;
}

const HIDDEN_ON_PREFIXES = [
  "/support",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
] as const;

function isSafeExternalHref(value: string): boolean {
  if (!value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function parseMinutes(hhmm: string, fallbackMinutes: number): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) return fallbackMinutes;
  return Number(match[1]) * 60 + Number(match[2]);
}

function computeVnWorkingHoursOnline(startHhmm: string, endHhmm: string): boolean {
  try {
    const formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const parts = formatter.format(new Date()).split(":");
    const nowMinutes = Number(parts[0] ?? 0) * 60 + Number(parts[1] ?? 0);
    const startMin = parseMinutes(startHhmm, 8 * 60);
    const endMin = parseMinutes(endHhmm, 23 * 60);

    if (startMin <= endMin) {
      return nowMinutes >= startMin && nowMinutes <= endMin;
    }
    return nowMinutes >= startMin || nowMinutes <= endMin;
  } catch {
    return true;
  }
}

function DiscordGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-3.5 w-3.5 shrink-0"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

function ZaloGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-3.5 w-3.5 shrink-0"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12 2.5C6.75 2.5 2.5 6.32 2.5 11.04c0 2.59 1.29 4.92 3.35 6.48-.12 1.19-.64 2.46-1.45 3.32a.5.5 0 0 0 .45.84c1.73-.32 3.24-.97 4.46-1.76.86.2 1.76.31 2.69.31 5.25 0 9.5-3.82 9.5-8.54S17.25 2.5 12 2.5Z"
        stroke="currentColor"
        strokeWidth="1.85"
      />
      <path
        d="M8.5 9.1h7L8.6 15h6.9"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TiktokGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-3.5 w-3.5 shrink-0"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
    </svg>
  );
}

function renderSocialIcon(id: SocialChannelConfig["id"]) {
  switch (id) {
    case "discord":
      return <DiscordGlyph />;
    case "zalo":
      return <ZaloGlyph />;
    case "tiktok":
      return <TiktokGlyph />;
  }
}

export function FloatingSocialDock({
  discordUrl,
  zaloUrl,
  tiktokUrl,
  telegramUrl = "",
  workingHoursStart = "08:00",
  workingHoursEnd = "23:00",
  antiPhishingNote = "Shop không bao giờ chủ động nhắn tin đòi mật khẩu hoặc mã OTP.",
}: FloatingSocialDockProps) {
  const pathname = usePathname();
  const reduceMotion = useShouldReduceMotion();
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const dialogId = useId();
  const containerRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const fabButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const updateTimer = window.setTimeout(() => {
      setIsOnline(computeVnWorkingHoursOnline(workingHoursStart, workingHoursEnd));
    }, 0);
    const interval = window.setInterval(() => {
      setIsOnline(computeVnWorkingHoursOnline(workingHoursStart, workingHoursEnd));
    }, 60_000);
    return () => {
      window.clearTimeout(updateTimer);
      window.clearInterval(interval);
    };
  }, [workingHoursStart, workingHoursEnd]);

  useEffect(() => {
    if (!launcherOpen) return;

    const focusTimer = requestAnimationFrame(() => {
      const firstFocusable = dialogRef.current?.querySelector<HTMLElement>(
        'button, a[href], [tabindex]:not([tabindex="-1"])'
      );
      firstFocusable?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setLauncherOpen(false);
        requestAnimationFrame(() => {
          fabButtonRef.current?.focus();
        });
      }
    };
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setLauncherOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleOutsideClick);
    return () => {
      cancelAnimationFrame(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [launcherOpen]);

  if (
    pathname &&
    HIDDEN_ON_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    )
  ) {
    return null;
  }

  const configuredSocialChannels: SocialChannelConfig[] = [
    ...(isSafeExternalHref(discordUrl)
      ? [
          {
            id: "discord" as const,
            label: "Discord",
            href: discordUrl.trim(),
            accentClass:
              "hover:border-[#5865F2]/70 hover:bg-[#5865F2]/20 hover:text-slate-900",
            badgeBgClass: "bg-[#5865F2]/15 text-[#5865F2] dark:bg-[#5865F2]/20 dark:text-[#9EA8FF]",
            ariaLabel: "Tham gia Discord cộng đồng",
            title: "Tham gia Discord ngay",
          },
        ]
      : []),
    ...(isSafeExternalHref(zaloUrl)
      ? [
          {
            id: "zalo" as const,
            label: "Zalo",
            href: zaloUrl.trim(),
            accentClass:
              "hover:border-cyan-400/70 hover:bg-cyan-500/20 hover:text-slate-900",
            badgeBgClass: "bg-cyan-500/20 text-sky-700",
            ariaLabel: "Tham gia nhóm Zalo",
            title: "Tham gia Zalo ngay",
          },
        ]
      : []),
    ...(isSafeExternalHref(tiktokUrl)
      ? [
          {
            id: "tiktok" as const,
            label: "TikTok",
            href: tiktokUrl.trim(),
            accentClass:
              "hover:border-rose-400/70 hover:bg-rose-500/20 hover:text-slate-900",
            badgeBgClass: "bg-rose-500/20 text-rose-700",
            ariaLabel: "Theo dõi kênh TikTok",
            title: "Xem kênh TikTok chính thức",
          },
        ]
      : []),
  ];

  const hasTelegram = isSafeExternalHref(telegramUrl);
  const isProductDetailRoute = Boolean(
    pathname?.startsWith("/store/") && pathname !== "/store"
  );

  return (
    <aside
      ref={containerRef}
      aria-label="Trung tâm hỗ trợ nhanh & Cộng đồng"
      data-testid="floating-social-dock"
      className={`fixed right-3 ${
        isProductDetailRoute ? "bottom-[4.75rem]" : "bottom-3"
      } z-40 flex max-h-[calc(100dvh-1.5rem)] flex-col items-end gap-2 pb-[env(safe-area-inset-bottom)] sm:right-5 sm:bottom-5 print:hidden`}
    >
      <AnimatePresence>
        {launcherOpen && (
          <motion.div
            ref={dialogRef}
            id={dialogId}
            key="support-dock-dialog"
            role="dialog"
            aria-label="Hỗ trợ khách hàng & Giờ trực"
            initial={
              reduceMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.96, y: 6 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              reduceMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.97, y: 4 }
            }
            transition={MOTION_SPRINGS.pop}
            style={{ transformOrigin: "bottom right" }}
            className="vault-card scroll-panel max-h-[calc(100dvh-6.5rem)] w-[min(18rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/95 p-4 text-xs backdrop-blur-xl"
          >
            <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
              <div>
                <p className="font-bold text-slate-900">Hỗ trợ nhanh KetStore</p>
                <p className="mt-0.5 inline-flex items-center gap-1.5 text-[11px] font-medium">
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full ${
                      isOnline === false
                        ? "bg-amber-400 shadow-[0_0_0_3px_rgba(251,191,36,0.18)]"
                        : "bg-emerald-400 shadow-[0_0_0_3px_rgba(52,211,153,0.2)]"
                    }`}
                  />
                  <span
                    className={
                      isOnline === false ? "text-amber-800" : "text-emerald-700"
                    }
                  >
                    {isOnline === false
                      ? `Ngoài giờ trực (${workingHoursStart}–${workingHoursEnd})`
                      : `Đang trực tuyến (${workingHoursStart}–${workingHoursEnd})`}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLauncherOpen(false);
                  requestAnimationFrame(() => {
                    fabButtonRef.current?.focus();
                  });
                }}
                aria-label="Đóng bảng hỗ trợ nhanh"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100/80 hover:text-slate-900 sm:h-9 sm:w-9"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-3 space-y-1.5">
              <Link
                href="/tickets"
                onClick={() => setLauncherOpen(false)}
                className="flex min-h-10 items-center justify-between rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-3 py-2 font-semibold text-slate-900 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)] transition hover:bg-[var(--accent-primary)]/25"
              >
                <span className="inline-flex items-center gap-2">
                  <LifeBuoy className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Gửi Ticket Bảo hành / Đơn hàng</span>
                </span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>

              <Link
                href="/support"
                onClick={() => setLauncherOpen(false)}
                className="vault-surface flex min-h-10 items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-slate-800 transition hover:border-slate-200 hover:text-slate-900"
              >
                <span className="inline-flex items-center gap-2">
                  <Headphones className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Trung tâm hỗ trợ &amp; Tra cứu</span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
              </Link>

              <Link
                href="/store"
                onClick={() => setLauncherOpen(false)}
                className="vault-surface flex min-h-10 items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-slate-800 transition hover:border-slate-200 hover:text-slate-900"
              >
                <span className="inline-flex items-center gap-2">
                  <Store className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Xem toàn bộ Cửa hàng</span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
              </Link>

              {hasTelegram && (
                <a
                  href={telegramUrl.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-10 items-center justify-between rounded-xl border border-sky-200 bg-sky-500/10 px-3 py-2 text-sky-700 transition hover:bg-sky-500/20"
                >
                  <span className="inline-flex items-center gap-2">
                    <Send className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                    <span>Liên hệ Telegram Admin</span>
                  </span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}

              {configuredSocialChannels.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {configuredSocialChannels.map((ch) => (
                    <a
                      key={ch.id}
                      href={ch.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={ch.ariaLabel}
                      title={ch.title}
                      className={`vault-surface inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-2.5 py-1.5 font-medium text-slate-800 transition ${ch.accentClass}`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${ch.badgeBgClass}`}
                      >
                        {renderSocialIcon(ch.id)}
                      </span>
                      <span>{ch.label}</span>
                    </a>
                  ))}
                </div>
              )}
            </div>

            {antiPhishingNote.trim() && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-800">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
                <span>{antiPhishingNote}</span>
              </div>
            )}

            <p className="mt-2.5 flex items-center gap-1 text-[10px] text-slate-500">
              <Clock className="h-3 w-3" aria-hidden="true" />
              <span>Múi giờ hỗ trợ: Việt Nam (GMT+7)</span>
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Compact Floating Action Button (FAB) */}
      <button
        ref={fabButtonRef}
        type="button"
        onClick={() => setLauncherOpen((v) => !v)}
        aria-expanded={launcherOpen}
        aria-controls={dialogId}
        aria-label="Mở bảng hỗ trợ trực tuyến & chống giả mạo"
        title="Trung tâm hỗ trợ nhanh"
        className="relative inline-flex h-11 w-11 items-center justify-center gap-2 rounded-full border border-[var(--accent-primary)]/45 bg-[var(--bg-secondary)]/95 text-xs font-semibold text-slate-900 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12),0_12px_28px_rgba(0,0,0,0.72)] backdrop-blur-xl transition hover:border-[var(--accent-primary)] hover:bg-[var(--bg-secondary)] sm:h-10 sm:w-auto sm:px-3.5"
      >
        <span
          aria-hidden="true"
          className={`absolute top-1.5 right-1.5 h-2 w-2 rounded-full sm:static ${
            isOnline === false
              ? "bg-amber-400 shadow-[0_0_0_3px_rgba(251,191,36,0.18)]"
              : "bg-emerald-400 shadow-[0_0_0_3px_rgba(52,211,153,0.22)]"
          }`}
        />
        <MessageCircleHeart className="h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
        <span className="hidden sm:inline">Hỗ trợ</span>
      </button>
    </aside>
  );
}

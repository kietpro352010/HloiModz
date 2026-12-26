"use client";

import {
  ChevronRight,
  Clock,
  ExternalLink,
  Globe,
  Headphones,
  MessageCircleHeart,
  Play,
  Send,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type {
  FloatingDockButton,
  FloatingDockButtonIcon,
} from "@/lib/validation/settings";

export interface FloatingSocialDockProps {
  discordUrl: string;
  zaloUrl: string;
  tiktokUrl: string;
  telegramUrl?: string;
  facebookUrl?: string;
  youtubeUrl?: string;
  communityButtons?: readonly FloatingDockButton[];
  workingHoursStart?: string;
  workingHoursEnd?: string;
  antiPhishingNote?: string;
}

interface ResolvedCommunityLink {
  id: string;
  icon: FloatingDockButtonIcon;
  label: string;
  description: string;
  href: string;
}

const HIDDEN_ON_PREFIXES = [
  "/support",
  "/tickets",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
] as const;

const BARE_DOMAIN_URL_REGEX =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?:[/?#].*)?$/i;

export function normalizeSafeExternalHref(
  value: string | null | undefined
): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || /[\u0000-\u001F\u007F\\\s]/.test(trimmed)) return null;

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (
      candidate.includes(":") ||
      candidate.startsWith("/") ||
      candidate.split(/[/?#]/, 1)[0]?.includes("@") ||
      !BARE_DOMAIN_URL_REGEX.test(candidate)
    ) {
      return null;
    }
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.username || parsed.password) return null;
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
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

function FacebookGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-3.5 w-3.5 shrink-0"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M13.5 22v-8.2h2.7l.4-3.2h-3.1V8.6c0-.9.3-1.6 1.6-1.6h1.7V4.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.3H7.4v3.2h2.7V22h3.4z" />
    </svg>
  );
}

const CHANNEL_STYLES: Record<
  FloatingDockButtonIcon,
  { badge: string; hoverBorder: string; defaultLabel: string }
> = {
  telegram: {
    badge: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
    hoverBorder: "hover:border-sky-400/60 hover:bg-sky-50/70",
    defaultLabel: "Cộng đồng Telegram",
  },
  zalo: {
    badge: "bg-blue-500/15 text-[#1447E6] dark:text-blue-300",
    hoverBorder: "hover:border-blue-400/60 hover:bg-blue-50/70",
    defaultLabel: "Nhóm Zalo Hỗ trợ",
  },
  tiktok: {
    badge: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
    hoverBorder: "hover:border-rose-400/60 hover:bg-rose-50/70",
    defaultLabel: "Kênh TikTok chính thức",
  },
  discord: {
    badge: "bg-[#5865F2]/15 text-[#5865F2] dark:text-[#9EA8FF]",
    hoverBorder: "hover:border-[#5865F2]/60 hover:bg-[#5865F2]/10",
    defaultLabel: "Discord Cộng đồng",
  },
  facebook: {
    badge: "bg-blue-600/15 text-blue-700 dark:text-blue-300",
    hoverBorder: "hover:border-blue-400/60 hover:bg-blue-50/70",
    defaultLabel: "Fanpage Facebook",
  },
  youtube: {
    badge: "bg-red-500/15 text-red-700 dark:text-red-300",
    hoverBorder: "hover:border-red-400/60 hover:bg-red-50/70",
    defaultLabel: "Kênh YouTube",
  },
  community: {
    badge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    hoverBorder: "hover:border-emerald-400/60 hover:bg-emerald-50/70",
    defaultLabel: "Cộng đồng Shop ZeroxHL",
  },
};

function renderChannelIcon(icon: FloatingDockButtonIcon) {
  switch (icon) {
    case "telegram":
      return <Send className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case "zalo":
      return <ZaloGlyph />;
    case "tiktok":
      return <TiktokGlyph />;
    case "discord":
      return <DiscordGlyph />;
    case "facebook":
      return <FacebookGlyph />;
    case "youtube":
      return <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    default:
      return <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
}

export function resolveDockCommunityLinks({
  communityButtons,
  telegramUrl = "",
  zaloUrl = "",
  tiktokUrl = "",
  discordUrl = "",
  facebookUrl = "",
  youtubeUrl = "",
}: {
  communityButtons?: readonly FloatingDockButton[];
  telegramUrl?: string;
  zaloUrl?: string;
  tiktokUrl?: string;
  discordUrl?: string;
  facebookUrl?: string;
  youtubeUrl?: string;
}): ResolvedCommunityLink[] {
  const configured: readonly FloatingDockButton[] = Array.isArray(
    communityButtons
  )
    ? communityButtons
    : [];

  const standardChannelMeta: ReadonlyArray<{
    icon: FloatingDockButtonIcon;
    url: string;
    label: string;
    description: string;
  }> = [
    {
      icon: "telegram",
      url: telegramUrl,
      label: "Telegram Cộng đồng",
      description: "Thông báo hàng mới & hỗ trợ nhanh",
    },
    {
      icon: "zalo",
      url: zaloUrl,
      label: "Nhóm Zalo",
      description: "Cập nhật ưu đãi & giải đáp trực tiếp",
    },
    {
      icon: "tiktok",
      url: tiktokUrl,
      label: "Kênh TikTok",
      description: "Video hướng dẫn & tin tức mới nhất",
    },
    {
      icon: "discord",
      url: discordUrl,
      label: "Discord Cộng đồng",
      description: "Giao lưu thành viên & nhận thông báo",
    },
    {
      icon: "facebook",
      url: facebookUrl,
      label: "Fanpage Facebook",
      description: "Theo dõi tin tức & ưu đãi mới nhất",
    },
    {
      icon: "youtube",
      url: youtubeUrl,
      label: "Kênh YouTube",
      description: "Video hướng dẫn & giới thiệu sản phẩm",
    },
  ];

  const fallbackUrlByIcon = new Map<FloatingDockButtonIcon, string>(
    standardChannelMeta.map((ch) => [ch.icon, ch.url])
  );

  const configuredIcons = new Set<FloatingDockButtonIcon>();
  const resolved: ResolvedCommunityLink[] = [];

  for (const btn of configured) {
    configuredIcons.add(btn.icon);
    if (!btn.enabled) continue;
    const effectiveHref =
      normalizeSafeExternalHref(btn.url) ??
      normalizeSafeExternalHref(fallbackUrlByIcon.get(btn.icon));
    if (!effectiveHref) continue;
    resolved.push({
      id: btn.id,
      icon: btn.icon,
      label: (btn.label ?? "").trim() || CHANNEL_STYLES[btn.icon].defaultLabel,
      description: (btn.description ?? "").trim(),
      href: effectiveHref,
    });
  }

  // Also include any standard support channel URLs not explicitly configured (enabled or disabled) in communityButtons
  for (const ch of standardChannelMeta) {
    if (configuredIcons.has(ch.icon)) continue;
    const safeHref = normalizeSafeExternalHref(ch.url);
    if (!safeHref) continue;
    resolved.push({
      id: `legacy-${ch.icon}`,
      icon: ch.icon,
      label: ch.label,
      description: ch.description,
      href: safeHref,
    });
  }

  return resolved;
}

export function FloatingSocialDock({
  discordUrl,
  zaloUrl,
  tiktokUrl,
  telegramUrl = "",
  facebookUrl = "",
  youtubeUrl = "",
  communityButtons,
  workingHoursStart = "08:00",
  workingHoursEnd = "23:00",
  antiPhishingNote = "Shop không bao giờ chủ động nhắn tin đòi mật khẩu hoặc mã OTP.",
}: FloatingSocialDockProps) {
  const pathname = usePathname();
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const dialogId = useId();
  const containerRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const fabButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const syncOnline = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      setIsOnline(computeVnWorkingHoursOnline(workingHoursStart, workingHoursEnd));
    };
    const updateTimer = window.setTimeout(syncOnline, 0);
    const interval = window.setInterval(syncOnline, 300_000);
    document.addEventListener("visibilitychange", syncOnline);
    return () => {
      window.clearTimeout(updateTimer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", syncOnline);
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

  const communityLinks = resolveDockCommunityLinks({
    communityButtons,
    telegramUrl,
    zaloUrl,
    tiktokUrl,
    discordUrl,
    facebookUrl,
    youtubeUrl,
  });

  const isProductDetailRoute = Boolean(
    pathname?.startsWith("/store/") && pathname !== "/store"
  );

  return (
    <aside
      ref={containerRef}
      aria-label="Trung tâm hỗ trợ nhanh & Cộng đồng"
      data-testid="floating-social-dock"
      className={`fixed right-3 ${
        isProductDetailRoute ? "bottom-[4.75rem]" : "bottom-[4.35rem]"
      } z-50 flex max-h-[calc(100dvh-5.5rem)] flex-col items-end gap-2 pb-[env(safe-area-inset-bottom)] lg:right-5 lg:bottom-5 lg:max-h-[calc(100dvh-1.5rem)] print:hidden`}
    >
      {launcherOpen && (
        <div
          ref={dialogRef}
          id={dialogId}
          role="dialog"
          data-testid="floating-support-dialog"
          aria-label="Hỗ trợ khách hàng & Cộng đồng"
          className="scroll-panel max-h-[calc(100dvh-10.5rem)] w-[min(21.5rem,calc(100vw-1.5rem))] origin-bottom-right overflow-y-auto overscroll-contain rounded-2xl border-[1.5px] border-slate-900/75 bg-white p-3.5 text-xs shadow-2xl dark:border dark:border-[#2F3E5B] dark:bg-[#111622] sm:p-4 lg:max-h-[calc(100dvh-6.5rem)]"
        >
          <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
            <div>
              <p className="font-bold text-slate-900">Hỗ trợ &amp; Cộng đồng</p>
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
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100/80 hover:text-slate-900"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3 space-y-2">
            {/* Merged Support + Ticket button -> /support */}
            <Link
              href="/support"
              data-testid="dock-support-hub-link"
              onClick={() => setLauncherOpen(false)}
              className="group flex items-center justify-between gap-2.5 rounded-xl bg-[var(--accent-solid)] px-3 py-2.5 text-white shadow-xs transition hover:brightness-110"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white">
                  <Headphones className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-bold text-white">
                    Hỗ trợ &amp; Gửi Ticket
                  </span>
                  <span className="block truncate text-[10.5px] text-white/85">
                    Hỏi đáp, kiểm tra đơn &amp; liên hệ shop
                  </span>
                </span>
              </span>
              <ChevronRight
                className="h-4 w-4 shrink-0 text-white/80 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>

            {communityLinks.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="flex items-center gap-1.5 px-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                  <Users className="h-3 w-3 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Liên hệ hỗ trợ &amp; Cộng đồng</span>
                </p>
                <div className="space-y-1.5">
                  {communityLinks.map((item) => {
                    const style = CHANNEL_STYLES[item.icon];
                    return (
                      <a
                        key={item.id}
                        href={item.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="dock-community-link"
                        className={`vault-surface group flex items-center justify-between gap-2.5 rounded-xl border border-[var(--border-subtle)] px-3 py-2 transition ${style.hoverBorder}`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${style.badge}`}
                          >
                            {renderChannelIcon(item.icon)}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-semibold text-slate-900">
                              {item.label}
                            </span>
                            {item.description && (
                              <span className="block line-clamp-1 text-[10.5px] text-slate-500">
                                {item.description}
                              </span>
                            )}
                          </span>
                        </span>
                        <ExternalLink
                          className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-colors group-hover:text-[var(--accent-primary)]"
                          aria-hidden="true"
                        />
                      </a>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {antiPhishingNote.trim() && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[10.5px] leading-relaxed text-amber-800 dark:border-amber-400/35 dark:bg-amber-500/12 dark:text-amber-200">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-300" aria-hidden="true" />
              <span>{antiPhishingNote}</span>
            </div>
          )}

          <p className="mt-2 flex items-center gap-1 text-[10px] text-slate-500">
            <Clock className="h-3 w-3" aria-hidden="true" />
            <span>Múi giờ hỗ trợ: Việt Nam (GMT+7)</span>
          </p>
        </div>
      )}

      {/* Compact Floating Action Button (FAB) — 40x40 circular icon on mobile to avoid covering CTAs; pill with label on sm+ */}
      <button
        ref={fabButtonRef}
        type="button"
        onClick={() => setLauncherOpen((v) => !v)}
        aria-expanded={launcherOpen}
        aria-controls={dialogId}
        aria-label="Mở bảng hỗ trợ trực tuyến & chống giả mạo"
        title="Liên hệ hỗ trợ & Cộng đồng"
        className="relative inline-flex h-10 w-10 items-center justify-center gap-1.5 rounded-full border border-[var(--accent-primary)]/50 bg-[var(--bg-secondary)] px-0 text-xs font-semibold text-slate-900 shadow-lg transition hover:border-[var(--accent-primary)] hover:shadow-xl sm:w-auto sm:gap-2 sm:px-3.5"
      >
        <span
          aria-hidden="true"
          className={`absolute top-0.5 left-0.5 h-2 w-2 shrink-0 rounded-full sm:static ${
            isOnline === false
              ? "bg-amber-400 shadow-[0_0_0_2px_rgba(251,191,36,0.22)]"
              : "bg-emerald-400 shadow-[0_0_0_2px_rgba(52,211,153,0.25)]"
          }`}
        />
        <MessageCircleHeart className="h-4.5 w-4.5 shrink-0 text-[var(--accent-text)] sm:h-4 sm:w-4" aria-hidden="true" />
        <span className="sr-only sm:not-sr-only">Hỗ trợ</span>
        {communityLinks.length > 0 && (
          <span className="absolute -top-1 -right-1 inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-[var(--accent-solid)] px-1 font-mono text-[10px] font-bold text-white shadow-xs sm:static">
            {communityLinks.length}
          </span>
        )}
      </button>
    </aside>
  );
}

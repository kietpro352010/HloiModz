"use client";

import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  ExternalLink,
  Info,
  Sparkles,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { GlobalAnnouncementSettings } from "@/lib/validation/settings";

export const GLOBAL_BROADCAST_STORAGE_KEY = "hloi-broadcast-dismissed-sig";
export const GLOBAL_BROADCAST_OPEN_EVENT = "hloi:open-global-broadcast";

export interface GlobalBroadcastModalProps {
  announcement: GlobalAnnouncementSettings;
  renderedContent?: ReactNode;
}

export function getVnTodayKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function formatVnDisplayDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

function isSafeBroadcastHref(href: string | undefined): string | null {
  if (!href) return null;
  const trimmed = href.trim();
  if (!trimmed || /[\u0000-\u001F\u007F\\]/.test(trimmed)) return null;
  if (trimmed.startsWith("/")) {
    return trimmed.startsWith("//") ? null : trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

export function buildAnnouncementSignature(
  announcement: Pick<GlobalAnnouncementSettings, "title" | "content_md">
): string {
  return `${announcement.title.trim()}::${announcement.content_md.trim()}`;
}

export function buildAnnouncementDismissToken(
  announcement: Pick<GlobalAnnouncementSettings, "title" | "content_md" | "frequency">,
  todayKey: string = getVnTodayKey()
): string {
  const baseSig = buildAnnouncementSignature(announcement);
  const frequency = announcement.frequency ?? "daily";
  if (frequency === "every_visit") {
    return `session::${baseSig}`;
  }
  if (frequency === "once") {
    return `once::${baseSig}`;
  }
  return `daily::${todayKey}::${baseSig}`;
}

function readDismissedToken(
  frequency: GlobalAnnouncementSettings["frequency"] | undefined
): string {
  if (typeof window === "undefined") return "";
  try {
    const storage =
      frequency === "every_visit" ? window.sessionStorage : window.localStorage;
    return storage?.getItem(GLOBAL_BROADCAST_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function writeDismissedToken(
  token: string,
  frequency: GlobalAnnouncementSettings["frequency"] | undefined
): void {
  if (typeof window === "undefined") return;
  try {
    const storage =
      frequency === "every_visit" ? window.sessionStorage : window.localStorage;
    storage?.setItem(GLOBAL_BROADCAST_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

const LEVEL_STYLES: Record<
  GlobalAnnouncementSettings["level"],
  {
    badgeLabel: string;
    badgeClass: string;
    accentBorderClass: string;
    headerGlowClass: string;
    iconClass: string;
    Icon: typeof Info;
  }
> = {
  info: {
    badgeLabel: "Thông báo hệ thống",
    badgeClass: "border-blue-200 bg-blue-500/15 text-[#1447E6]",
    accentBorderClass: "border-blue-200",
    headerGlowClass: "from-blue-500/15 via-transparent to-cyan-500/10",
    iconClass: "text-blue-400",
    Icon: Info,
  },
  promo: {
    badgeLabel: "Ưu đãi & Sự kiện",
    badgeClass:
      "border-[var(--accent-primary)]/45 bg-[var(--accent-primary)]/20 text-[var(--accent-text)]",
    accentBorderClass: "border-[var(--accent-primary)]/45",
    headerGlowClass:
      "from-[var(--accent-primary)]/20 via-transparent to-[var(--accent-secondary)]/15",
    iconClass: "text-[var(--accent-primary)]",
    Icon: Sparkles,
  },
  warning: {
    badgeLabel: "Lưu ý quan trọng",
    badgeClass: "border-amber-500/45 bg-amber-500/15 text-amber-800",
    accentBorderClass: "border-amber-200",
    headerGlowClass: "from-amber-500/15 via-transparent to-orange-500/10",
    iconClass: "text-amber-400",
    Icon: AlertTriangle,
  },
};

const subscribeNoop = () => () => {};
const getServerEmptyDate = () => "";

export function GlobalBroadcastModal({
  announcement,
  renderedContent,
}: GlobalBroadcastModalProps) {
  const pathname = usePathname();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const ackButtonRef = useRef<HTMLButtonElement | null>(null);

  const trimmedTitle = announcement.title.trim();
  const trimmedContent = announcement.content_md.trim();
  const isRenderable =
    announcement.enabled && (trimmedContent.length > 0 || trimmedTitle.length > 0);
  const frequency = announcement.frequency ?? "daily";
  const showDateBadge = announcement.show_date_badge !== false;
  const baseSig = buildAnnouncementSignature(announcement);
  const todayDisplay = useSyncExternalStore(
    subscribeNoop,
    () => formatVnDisplayDate(),
    getServerEmptyDate
  );

  const persistDismissal = useCallback(() => {
    if (!isRenderable) return;
    const token = buildAnnouncementDismissToken(
      { title: trimmedTitle, content_md: trimmedContent, frequency },
      getVnTodayKey()
    );
    writeDismissedToken(token, frequency);
  }, [isRenderable, trimmedTitle, trimmedContent, frequency]);

  const openModal = useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      dialog.showModal();
    }
    requestAnimationFrame(() => {
      ackButtonRef.current?.focus();
    });
  }, []);

  const dismissAndClose = useCallback(() => {
    persistDismissal();
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
    }
  }, [persistDismissal]);

  useEffect(() => {
    if (!isRenderable) return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    // Progressive enhancement for declarative light-dismiss
    dialog.setAttribute("closedby", "any");

    const isOutsideDialog = (event: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };

    let pressedOutside = false;
    const handlePointerDown = (event: PointerEvent) => {
      pressedOutside = isOutsideDialog(event);
    };
    const handlePointerUp = (event: PointerEvent) => {
      if (pressedOutside && isOutsideDialog(event)) {
        dismissAndClose();
      }
      pressedOutside = false;
    };

    const usesFallbackLightDismiss = !("closedBy" in HTMLDialogElement.prototype);
    if (usesFallbackLightDismiss) {
      dialog.addEventListener("pointerdown", handlePointerDown);
      dialog.addEventListener("pointerup", handlePointerUp);
    }

    return () => {
      if (usesFallbackLightDismiss) {
        dialog.removeEventListener("pointerdown", handlePointerDown);
        dialog.removeEventListener("pointerup", handlePointerUp);
      }
    };
  }, [isRenderable, dismissAndClose]);

  useEffect(() => {
    if (!isRenderable) return;

    let delayTimer: number | null = null;
    let idleHandle: number | null = null;
    const winWithIdle = window as Window & {
      requestIdleCallback?: (
        cb: () => void,
        opts?: { timeout: number }
      ) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (pathname === "/") {
      const currentToken = buildAnnouncementDismissToken(
        { title: trimmedTitle, content_md: trimmedContent, frequency },
        getVnTodayKey()
      );
      if (readDismissedToken(frequency) !== currentToken) {
        const scheduleOpen = () => {
          delayTimer = window.setTimeout(() => {
            if (readDismissedToken(frequency) !== currentToken) {
              openModal();
            }
          }, 180);
        };

        if (typeof winWithIdle.requestIdleCallback === "function") {
          idleHandle = winWithIdle.requestIdleCallback(scheduleOpen, {
            timeout: 800,
          });
        } else {
          scheduleOpen();
        }
      }
    }

    const handleManualOpen = () => {
      openModal();
    };

    window.addEventListener(GLOBAL_BROADCAST_OPEN_EVENT, handleManualOpen);
    return () => {
      if (
        idleHandle !== null &&
        typeof winWithIdle.cancelIdleCallback === "function"
      ) {
        winWithIdle.cancelIdleCallback(idleHandle);
      }
      if (delayTimer !== null) {
        window.clearTimeout(delayTimer);
      }
      window.removeEventListener(GLOBAL_BROADCAST_OPEN_EVENT, handleManualOpen);
    };
  }, [
    isRenderable,
    pathname,
    frequency,
    baseSig,
    trimmedTitle,
    trimmedContent,
    openModal,
  ]);

  if (!isRenderable) {
    return null;
  }

  const theme = LEVEL_STYLES[announcement.level] ?? LEVEL_STYLES.info;
  const LevelIcon = theme.Icon;
  const hideRedundantInfoBadge =
    announcement.level === "info" &&
    trimmedTitle.toLowerCase().includes("thông báo");
  const safeCtaHref = isSafeBroadcastHref(announcement.cta_href);
  const trimmedCtaLabel = announcement.cta_label.trim();
  const hasCta = Boolean(trimmedCtaLabel && safeCtaHref);
  const isExternalCta =
    safeCtaHref !== null &&
    (safeCtaHref.startsWith("https://") || safeCtaHref.startsWith("http://"));

  return (
    <dialog
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="daily-announcement-dialog"
      onCancel={(e) => {
        e.preventDefault();
        dismissAndClose();
      }}
      onClose={persistDismissal}
      className={`m-auto w-[calc(100vw-2rem)] max-w-lg rounded-2xl border bg-[var(--bg-secondary)] p-0 text-[var(--text-primary)] shadow-2xl shadow-slate-900/10 ${theme.accentBorderClass}`}
    >
      <div className="flex max-h-[85vh] flex-col overflow-hidden">
        <header
          className={`relative border-b border-slate-200 bg-gradient-to-r px-5 py-4 sm:px-6 ${theme.headerGlowClass}`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-2">
              {(!hideRedundantInfoBadge || showDateBadge) && (
                <div className="flex flex-wrap items-center gap-2">
                  {!hideRedundantInfoBadge && (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider ${theme.badgeClass}`}
                    >
                      <LevelIcon
                        className={`h-3.5 w-3.5 ${theme.iconClass}`}
                        aria-hidden="true"
                      />
                      <span>{theme.badgeLabel}</span>
                    </span>
                  )}

                  {showDateBadge && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-600">
                      <CalendarDays
                        className="h-3 w-3 text-slate-500"
                        aria-hidden="true"
                      />
                      <span>
                        Hôm nay{todayDisplay ? ` · ${todayDisplay}` : ""}
                      </span>
                    </span>
                  )}
                </div>
              )}

              <h2
                id={titleId}
                className="text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-xl"
              >
                {trimmedTitle || "Thông báo hằng ngày"}
              </h2>
            </div>

            <button
              type="button"
              onClick={dismissAndClose}
              aria-label="Đóng thông báo"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-[var(--bg-primary)] text-slate-600 transition-colors hover:border-slate-200 hover:text-slate-900 sm:h-9 sm:w-9"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
          {renderedContent ?? (
            trimmedContent ? (
              <p className="whitespace-pre-line text-sm leading-relaxed text-slate-800">
                {trimmedContent}
              </p>
            ) : (
              <p className="text-sm text-slate-600">{trimmedTitle}</p>
            )
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 bg-[var(--bg-primary)]/70 px-5 py-3.5 sm:px-6">
          {hasCta && safeCtaHref && (
            isExternalCta ? (
              <a
                href={safeCtaHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={dismissAndClose}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/20 px-4 py-2 text-xs font-semibold text-slate-900 transition-colors hover:bg-[var(--accent-primary)]/30"
              >
                <span>{trimmedCtaLabel}</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            ) : (
              <Link
                href={safeCtaHref}
                onClick={dismissAndClose}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/20 px-4 py-2 text-xs font-semibold text-slate-900 transition-colors hover:bg-[var(--accent-primary)]/30"
              >
                <span>{trimmedCtaLabel}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )
          )}

          <button
            ref={ackButtonRef}
            type="button"
            data-testid="daily-announcement-ack"
            onClick={dismissAndClose}
            className="inline-flex min-h-10 items-center justify-center rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90"
          >
            {frequency === "daily" ? "Đã xem hôm nay" : "Đã hiểu / Đóng"}
          </button>
        </footer>
      </div>
    </dialog>
  );
}

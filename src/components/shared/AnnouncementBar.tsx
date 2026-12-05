"use client";

import { ArrowRight, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useSyncExternalStore } from "react";

export interface AnnouncementBarProps {
  enabled: boolean;
  badge: string;
  text: string;
  href?: string;
}

const DISMISS_STORAGE_KEY = "hloi_announcement_dismissed_v1";
const DISMISS_CHANGE_EVENT = "hloi:announcement-dismiss-change";

function isSafeAnnouncementHref(href: string | undefined): string | null {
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

function subscribeDismissStorage(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(DISMISS_CHANGE_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(DISMISS_CHANGE_EVENT, handler);
  };
}

function readDismissedSignature(): string {
  if (typeof window === "undefined" || !window.sessionStorage) {
    return "";
  }
  try {
    return window.sessionStorage.getItem(DISMISS_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function getEmptyServerSnapshot(): string {
  return "";
}

export function AnnouncementBar({
  enabled,
  badge,
  text,
  href,
}: AnnouncementBarProps) {
  const trimmedText = text.trim();
  const trimmedBadge = badge.trim();
  const signature = `${trimmedBadge}|${trimmedText}`;

  const dismissedSignature = useSyncExternalStore(
    subscribeDismissStorage,
    readDismissedSignature,
    getEmptyServerSnapshot
  );

  const handleDismiss = useCallback(() => {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    try {
      window.sessionStorage.setItem(DISMISS_STORAGE_KEY, signature);
      window.dispatchEvent(new CustomEvent(DISMISS_CHANGE_EVENT));
    } catch {
      // Ignore private-mode storage failures
    }
  }, [signature]);

  if (!enabled || !trimmedText || dismissedSignature === signature) {
    return null;
  }

  const safeHref = isSafeAnnouncementHref(href);
  const isExternal =
    safeHref !== null &&
    (safeHref.startsWith("https://") || safeHref.startsWith("http://"));

  return (
    <div
      role="region"
      aria-label="Thông báo cửa hàng"
      className="relative z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/95 text-xs text-zinc-200 backdrop-blur-md print:hidden"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[var(--accent-primary)]/12 via-transparent to-[var(--accent-secondary)]/10"
      />
      <div className="relative mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-1 sm:gap-3 sm:px-6 sm:py-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden pr-1 sm:justify-center sm:gap-2.5 sm:pr-0">
          {trimmedBadge && (
            <span className="hidden min-[360px]:inline-flex max-w-[7.25rem] shrink-0 items-center gap-1 overflow-hidden rounded-md border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/16 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-text)] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)] sm:max-w-none sm:px-2">
              <Sparkles className="h-3 w-3 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
              <span className="truncate">{trimmedBadge}</span>
            </span>
          )}

          {safeHref ? (
            isExternal ? (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="group inline-flex min-h-11 min-w-0 flex-1 items-center gap-1.5 overflow-hidden font-medium text-zinc-100 transition-colors hover:text-white sm:min-h-0 sm:flex-initial"
              >
                <span className="min-w-0 flex-1 truncate sm:flex-initial sm:whitespace-normal sm:text-center">{trimmedText}</span>
                <ArrowRight
                  className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)] transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </a>
            ) : (
              <Link
                href={safeHref}
                className="group inline-flex min-h-11 min-w-0 flex-1 items-center gap-1.5 overflow-hidden font-medium text-zinc-100 transition-colors hover:text-white sm:min-h-0 sm:flex-initial"
              >
                <span className="min-w-0 flex-1 truncate sm:flex-initial sm:whitespace-normal sm:text-center">{trimmedText}</span>
                <ArrowRight
                  className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)] transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </Link>
            )
          ) : (
            <p className="min-w-0 flex-1 truncate font-medium text-zinc-100 sm:flex-initial">{trimmedText}</p>
          )}
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Đóng thanh thông báo"
          className="-mr-1.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/10 hover:text-white sm:mr-0 sm:h-8 sm:w-8"
        >
          <X className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

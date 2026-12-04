"use client";

import {
  Bell,
  CheckCheck,
  LifeBuoy,
  PackageCheck,
  RefreshCw,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  fetchLatestNotificationsAction,
  markNotificationsReadAction,
} from "@/app/(member)/notifications-actions";
import type { UserNotification } from "@/lib/supabase/types";

export interface NotificationBellProps {
  initialNotifications: UserNotification[];
}

type NotificationCategory = "all" | "order" | "wallet" | "support";

const VN_SHORT_DTF = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

const VISIBILITY_REFRESH_COOLDOWN_MS = 30_000;

export function sanitizeNotificationHref(
  rawHref: string | null | undefined
): string {
  if (!rawHref) return "/orders";
  const trimmed = rawHref.trim();
  if (
    !trimmed ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    /[\u0000-\u001F\u007F\\]/.test(trimmed)
  ) {
    return "/orders";
  }
  return trimmed;
}

function getNotificationCategory(
  kind: string | null | undefined
): Exclude<NotificationCategory, "all"> {
  const k = (kind ?? "").toLowerCase();
  if (
    k.includes("deposit") ||
    k.includes("wallet") ||
    k.includes("balance") ||
    k.includes("withdraw")
  ) {
    return "wallet";
  }
  if (k.includes("ticket") || k.includes("support")) {
    return "support";
  }
  return "order";
}

function getNotificationTone(
  kind: string | null | undefined,
  title?: string | null
): {
  iconBg: string;
  label: string;
} {
  const k = (kind ?? "").toLowerCase();
  const t = (title ?? "").toLowerCase();
  if (
    k.includes("rejected") ||
    k.includes("failed") ||
    k.includes("refunded") ||
    t.includes("không được duyệt") ||
    t.includes("từ chối") ||
    t.includes("bị trừ") ||
    t.includes("hoàn tiền") ||
    t.includes("hủy đơn")
  ) {
    return {
      iconBg: "border-rose-500/35 bg-rose-500/15 text-rose-300",
      label: "Cần chú ý",
    };
  }
  const cat = getNotificationCategory(k);
  if (cat === "wallet") {
    return {
      iconBg: "border-emerald-500/35 bg-emerald-500/15 text-emerald-300",
      label: "Ví & Số dư",
    };
  }
  if (cat === "support") {
    return {
      iconBg: "border-cyan-500/35 bg-cyan-500/15 text-cyan-300",
      label: "Hỗ trợ",
    };
  }
  return {
    iconBg: "border-violet-500/35 bg-violet-500/15 text-violet-300",
    label: "Đơn hàng",
  };
}

function buildNotificationsSignature(list: UserNotification[]): string {
  return list.map((n) => `${n.id}:${n.is_read ? 1 : 0}`).join("|");
}

export function NotificationBell({
  initialNotifications,
}: NotificationBellProps) {
  const initialSig = buildNotificationsSignature(initialNotifications);
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<NotificationCategory>("all");
  const [liveState, setLiveState] = useState<{
    baseSig: string;
    items: UserNotification[];
  } | null>(null);
  const [locallyReadIds, setLocallyReadIds] = useState<string[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isPending, startTransition] = useTransition();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const lastFetchedAtRef = useRef<number>(0);

  // Automatically adopt fresh RSC `initialNotifications` whenever route navigation changes `initialSig`
  const sourceItems =
    liveState && liveState.baseSig === initialSig
      ? liveState.items
      : initialNotifications;

  const readSet = new Set(locallyReadIds);
  const items = sourceItems.map((item) =>
    item.is_read || readSet.has(item.id) ? { ...item, is_read: true } : item
  );

  const refreshInbox = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const res = await fetchLatestNotificationsAction();
      if (res.ok) {
        lastFetchedAtRef.current = Date.now();
        setLiveState({
          baseSig: initialSig,
          items: res.items,
        });
      }
    } finally {
      setIsRefreshing(false);
    }
  }, [initialSig]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "visible" &&
        Date.now() - lastFetchedAtRef.current >= VISIBILITY_REFRESH_COOLDOWN_MS
      ) {
        void refreshInbox();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [refreshInbox]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const unreadCount = items.filter((n) => !n.is_read).length;
  const filteredItems =
    category === "all"
      ? items
      : items.filter((n) => getNotificationCategory(n.kind) === category);

  const handleToggleOpen = () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      void refreshInbox();
    }
  };

  const markSingleRead = (notif: UserNotification) => {
    setOpen(false);
    if (notif.is_read || readSet.has(notif.id)) return;
    setLocallyReadIds((prev) =>
      prev.includes(notif.id) ? prev : [...prev, notif.id]
    );
    startTransition(async () => {
      await markNotificationsReadAction([notif.id]);
    });
  };

  const markAllRead = () => {
    if (unreadCount === 0 || isPending) return;
    setLocallyReadIds(items.map((n) => n.id));
    startTransition(async () => {
      await markNotificationsReadAction();
    });
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggleOpen}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Thông báo tài khoản"
        title="Hộp thư thông báo của bạn"
        className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[var(--bg-secondary)] text-zinc-200 transition-colors hover:border-white/20 hover:text-white sm:h-10 sm:w-10"
      >
        <Bell className="h-4 w-4 text-[var(--accent-text,var(--accent-primary))]" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Danh sách thông báo"
          className="fixed inset-x-3 top-[4.25rem] z-50 overflow-hidden rounded-2xl border border-white/15 bg-[var(--bg-secondary)] shadow-2xl shadow-black/80 overscroll-contain sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent-text,var(--accent-primary))]" aria-hidden="true" />
              <span>Hộp thư thông báo ({unreadCount} mới)</span>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void refreshInbox()}
                disabled={isRefreshing}
                aria-label="Làm mới thông báo"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:border-white/25 hover:text-white disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={markAllRead}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-[var(--accent-text,var(--accent-primary))] hover:bg-white/[0.06] hover:text-white disabled:opacity-50"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Đã đọc hết</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                aria-label="Đóng hộp thư thông báo"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:border-white/25 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Lọc thông báo theo danh mục"
            className="flex flex-wrap gap-1 border-b border-white/10 bg-black/20 px-3 py-2"
          >
            {(
              [
                { id: "all", label: "Tất cả" },
                { id: "order", label: "Đơn hàng" },
                { id: "wallet", label: "Ví & Nạp" },
                { id: "support", label: "Hỗ trợ" },
              ] as const
            ).map((tab) => {
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategory(tab.id)}
                  className={`min-h-8 rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                    active
                      ? "bg-[var(--accent-solid,var(--accent-primary))] text-white"
                      : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {filteredItems.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-400">
              {items.length === 0
                ? "Chưa có thông báo nào. Mọi cập nhật đơn hàng, duyệt/từ chối nạp ví và hỗ trợ sẽ hiển thị riêng tại đây."
                : "Không có thông báo nào trong mục này."}
            </div>
          ) : (
            <ul className="scroll-panel max-h-80 divide-y divide-white/[0.06]">
              {filteredItems.map((notif) => {
                const cat = getNotificationCategory(notif.kind);
                const tone = getNotificationTone(notif.kind, notif.title);
                const safeHref = sanitizeNotificationHref(notif.href);
                return (
                  <li key={notif.id}>
                    <Link
                      href={safeHref}
                      onClick={() => markSingleRead(notif)}
                      className={`flex items-start gap-2.5 px-4 py-3 transition-colors hover:bg-white/[0.05] ${
                        notif.is_read ? "opacity-75" : "bg-[var(--accent-primary)]/10"
                      }`}
                    >
                      <span
                        className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${tone.iconBg}`}
                        aria-hidden="true"
                      >
                        {cat === "wallet" ? (
                          <Wallet className="h-3.5 w-3.5" />
                        ) : cat === "support" ? (
                          <LifeBuoy className="h-3.5 w-3.5" />
                        ) : (
                          <PackageCheck className="h-3.5 w-3.5" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-white">
                            {notif.title}
                          </p>
                          {!notif.is_read && (
                            <span
                              aria-hidden="true"
                              className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[var(--accent-primary)]"
                            />
                          )}
                        </div>
                        {notif.body && (
                          <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-slate-300">
                            {notif.body}
                          </p>
                        )}
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <span className="text-[10px] font-medium text-slate-400">
                            {tone.label}
                          </span>
                          <time
                            dateTime={notif.created_at}
                            className="font-mono text-[10px] text-slate-400"
                          >
                            {VN_SHORT_DTF.format(new Date(notif.created_at))}
                          </time>
                        </div>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

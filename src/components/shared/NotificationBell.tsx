"use client";

import {
  Bell,
  CheckCheck,
  LifeBuoy,
  PackageCheck,
  RefreshCw,
  Sparkles,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  fetchLatestNotificationsAction,
  markNotificationsReadAction,
} from "@/app/(member)/notifications-actions";
import type { UserNotification } from "@/lib/supabase/types";

export interface NotificationBellProps {
  initialNotifications: UserNotification[];
}

type NotificationCategory = "all" | "order" | "wallet" | "support";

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
    t.includes("hoàn tiền")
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
      label: "Nạp / Ví",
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

export function NotificationBell({
  initialNotifications,
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<NotificationCategory>("all");
  const [liveItems, setLiveItems] = useState<UserNotification[] | null>(null);
  const [locallyReadIds, setLocallyReadIds] = useState<string[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isPending, startTransition] = useTransition();
  const containerRef = useRef<HTMLDivElement | null>(null);

  const sourceItems = liveItems ?? initialNotifications;
  const readSet = new Set(locallyReadIds);
  const items = sourceItems.map((item) =>
    item.is_read || readSet.has(item.id) ? { ...item, is_read: true } : item
  );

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
    document.addEventListener("mousedown", handleOutside);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
    };
  }, [open]);

  const unreadCount = items.filter((n) => !n.is_read).length;
  const filteredItems =
    category === "all"
      ? items
      : items.filter((n) => getNotificationCategory(n.kind) === category);

  const refreshInbox = async () => {
    setIsRefreshing(true);
    try {
      const res = await fetchLatestNotificationsAction();
      if (res.ok) {
        setLiveItems(res.items);
      }
    } finally {
      setIsRefreshing(false);
    }
  };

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
        type="button"
        onClick={handleToggleOpen}
        aria-expanded={open}
        aria-label="Thông báo tài khoản"
        title="Hộp thư thông báo của bạn"
        className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[var(--bg-secondary)] text-zinc-200 transition-colors hover:border-white/20 hover:text-white sm:h-10 sm:w-10"
      >
        <Bell className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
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
          className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-white/15 bg-[var(--bg-secondary)] shadow-2xl shadow-black/80 sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>Hộp thư thông báo ({unreadCount} mới)</span>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void refreshInbox()}
                disabled={isRefreshing}
                aria-label="Làm mới thông báo"
                className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-white/10 text-slate-300 hover:border-white/25 hover:text-white disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3 w-3 ${isRefreshing ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={markAllRead}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-300 hover:text-white disabled:opacity-50"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Đã đọc hết</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-1 border-b border-white/10 bg-black/20 px-3 py-2">
            {(
              [
                { id: "all", label: "Tất cả" },
                { id: "order", label: "Đơn hàng" },
                { id: "wallet", label: "Nạp ví" },
                { id: "support", label: "Hỗ trợ" },
              ] as const
            ).map((tab) => {
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                    active
                      ? "bg-[var(--accent-primary)] text-white"
                      : "text-slate-400 hover:bg-white/[0.06] hover:text-slate-200"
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
                return (
                  <li key={notif.id}>
                    <Link
                      href={notif.href || "/orders"}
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
                          <span className="text-[10px] font-medium text-slate-500">
                            {tone.label}
                          </span>
                          <time
                            dateTime={notif.created_at}
                            className="font-mono text-[10px] text-slate-500"
                          >
                            {new Intl.DateTimeFormat("vi-VN", {
                              dateStyle: "short",
                              timeStyle: "short",
                              timeZone: "Asia/Ho_Chi_Minh",
                            }).format(new Date(notif.created_at))}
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

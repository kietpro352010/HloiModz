"use client";

import { Bell, CheckCheck, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { markNotificationsReadAction } from "@/app/(member)/notifications-actions";
import type { UserNotification } from "@/lib/supabase/types";

export interface NotificationBellProps {
  initialNotifications: UserNotification[];
}

export function NotificationBell({
  initialNotifications,
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [locallyReadIds, setLocallyReadIds] = useState<string[]>([]);
  const [isPending, startTransition] = useTransition();
  const containerRef = useRef<HTMLDivElement | null>(null);

  const readSet = new Set(locallyReadIds);
  const items = initialNotifications.map((item) =>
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
    setLocallyReadIds(initialNotifications.map((n) => n.id));
    startTransition(async () => {
      await markNotificationsReadAction();
    });
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Thông báo tài khoản"
        title="Thông báo của bạn"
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
          className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-white/15 bg-[var(--bg-secondary)] shadow-2xl shadow-black/80"
        >
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>Thông báo ({unreadCount} mới)</span>
            </span>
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

          {items.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-400">
              Chưa có thông báo nào. Mọi cập nhật đơn hàng, nạp/rút ví và ticket sẽ hiển thị tại đây.
            </div>
          ) : (
            <ul className="scroll-panel max-h-80 divide-y divide-white/[0.06]">
              {items.map((notif) => (
                <li key={notif.id}>
                  <Link
                    href={notif.href || "/orders"}
                    onClick={() => markSingleRead(notif)}
                    className={`block px-4 py-3 transition-colors hover:bg-white/[0.05] ${
                      notif.is_read ? "opacity-75" : "bg-[var(--accent-primary)]/10"
                    }`}
                  >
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
                      <p className="mt-1 line-clamp-2 text-[11px] text-slate-300">
                        {notif.body}
                      </p>
                    )}
                    <time
                      dateTime={notif.created_at}
                      className="mt-1 block font-mono text-[10px] text-slate-500"
                    >
                      {new Intl.DateTimeFormat("vi-VN", {
                        dateStyle: "short",
                        timeStyle: "short",
                        timeZone: "Asia/Ho_Chi_Minh",
                      }).format(new Date(notif.created_at))}
                    </time>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

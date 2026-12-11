"use client";

import { AutoHeight } from "@animate-ui/react/primitives/effects/auto-height";
import {
  scale,
  spring,
  transition as motionTransition,
  useShouldReduceMotion,
} from "@animate-ui/react/utils/motion";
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
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  fetchLatestNotificationsAction,
  markNotificationsReadAction,
} from "@/app/(member)/notifications-actions";
import { GlidingPillIndicator } from "@/components/motion/MotionPrimitives";
import type { UserNotification } from "@/lib/supabase/types";

export interface NotificationBellProps {
  initialNotifications: UserNotification[];
}

type NotificationCategory = "all" | "order" | "wallet" | "support";

const NOTIFICATION_TABS: readonly {
  id: NotificationCategory;
  label: string;
}[] = [
  { id: "all", label: "Tất cả" },
  { id: "order", label: "Đơn hàng" },
  { id: "wallet", label: "Ví & Nạp" },
  { id: "support", label: "Hỗ trợ" },
] as const;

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
      iconBg: "border-rose-200 bg-rose-500/15 text-rose-700",
      label: "Cần chú ý",
    };
  }
  const cat = getNotificationCategory(k);
  if (cat === "wallet") {
    return {
      iconBg: "border-emerald-200 bg-emerald-500/15 text-emerald-700",
      label: "Ví & Số dư",
    };
  }
  if (cat === "support") {
    return {
      iconBg: "border-sky-200 bg-cyan-500/15 text-sky-700",
      label: "Hỗ trợ",
    };
  }
  return {
    iconBg: "border-blue-200 bg-blue-50 text-[#1447E6]",
    label: "Đơn hàng",
  };
}

function buildNotificationsSignature(list: UserNotification[]): string {
  return list.map((n) => `${n.id}:${n.is_read ? 1 : 0}`).join("|");
}

export function NotificationBell({
  initialNotifications,
}: NotificationBellProps) {
  const baseId = useId();
  const reduceMotion = useShouldReduceMotion();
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
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const categoryRef = useRef<NotificationCategory>(category);
  const lastFetchedAtRef = useRef<number>(0);

  useEffect(() => {
    categoryRef.current = category;
  }, [category]);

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

    const focusFrame = requestAnimationFrame(() => {
      const activeIdx = NOTIFICATION_TABS.findIndex(
        (t) => t.id === categoryRef.current
      );
      const firstTarget =
        tabRefs.current[activeIdx >= 0 ? activeIdx : 0] ?? popoverRef.current;
      firstTarget?.focus();
    });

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
        return;
      }

      if (event.key === "Tab" && popoverRef.current) {
        const focusables = Array.from(
          popoverRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!first || !last) return;

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      cancelAnimationFrame(focusFrame);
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

  const handleTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % NOTIFICATION_TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex =
        (index - 1 + NOTIFICATION_TABS.length) % NOTIFICATION_TABS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = NOTIFICATION_TABS.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const nextTab = NOTIFICATION_TABS[nextIndex];
      if (nextTab) {
        setCategory(nextTab.id);
        tabRefs.current[nextIndex]?.focus();
      }
    }
  };

  const popoverHidden = {
    opacity: 0,
    scale: reduceMotion ? 1 : scale.popover,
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
        className="vault-surface relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-[var(--bg-secondary)] text-slate-800 transition-colors hover:border-slate-200 hover:text-slate-900 sm:h-10 sm:w-10"
      >
        <Bell className="h-4 w-4 text-[var(--accent-text,var(--accent-primary))]" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            ref={popoverRef}
            role="dialog"
            aria-modal="true"
            aria-label="Danh sách thông báo"
            tabIndex={-1}
            style={{ transformOrigin: "top right" }}
            initial={popoverHidden}
            animate={{
              opacity: 1,
              scale: 1,
              transition: reduceMotion ? motionTransition.instant : spring.pop,
            }}
            exit={{
              ...popoverHidden,
              transition: reduceMotion
                ? motionTransition.instant
                : motionTransition.dismiss,
            }}
            className="vault-card fixed inset-x-3 top-[4.25rem] z-50 flex max-h-[calc(100dvh-5rem)] flex-col overflow-hidden rounded-2xl border border-[var(--border-specular,rgba(255,255,255,0.16))] bg-[var(--bg-secondary)] shadow-2xl shadow-slate-900/10 outline-none overscroll-contain sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-96"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 tabular-nums">
                <Sparkles
                  className="h-3.5 w-3.5 text-[var(--accent-text,var(--accent-primary))]"
                  aria-hidden="true"
                />
                <span>Hộp thư thông báo ({unreadCount} mới)</span>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void refreshInbox()}
                  disabled={isRefreshing}
                  aria-label="Làm mới thông báo"
                  className="vault-surface inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-slate-200 hover:text-slate-900 disabled:opacity-50 sm:h-9 sm:w-9"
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
                    className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold text-[var(--accent-text,var(--accent-primary))] hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 sm:min-h-9 sm:px-2"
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
                  className="vault-surface inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-slate-200 hover:text-slate-900 sm:h-9 sm:w-9"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              role="tablist"
              aria-label="Lọc thông báo theo danh mục"
              className="flex shrink-0 flex-wrap gap-1 border-b border-slate-200 bg-slate-100/80 px-3 py-2"
            >
              {NOTIFICATION_TABS.map((tab, idx) => {
                const active = category === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[idx] = el;
                    }}
                    id={`${baseId}-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    tabIndex={active ? 0 : -1}
                    aria-selected={active}
                    aria-controls={`${baseId}-tabpanel`}
                    onClick={() => setCategory(tab.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    className={`relative inline-flex min-h-11 items-center justify-center overflow-hidden rounded-lg px-2.5 py-1 text-[11px] font-medium transition sm:min-h-8 ${
                      active
                        ? "text-white"
                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    }`}
                  >
                    {active && (
                      <GlidingPillIndicator
                        layoutId={`${baseId}-notif-tab-pill`}
                        className="pointer-events-none absolute inset-0 rounded-lg border border-[var(--accent-primary)]/50 bg-[var(--accent-solid,var(--accent-primary))] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.14)]"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div
              id={`${baseId}-tabpanel`}
              role="tabpanel"
              aria-labelledby={`${baseId}-tab-${category}`}
              className="min-h-0 flex-1 overflow-y-auto"
            >
              <AutoHeight
                deps={[category, filteredItems.length]}
                transition={
                  reduceMotion ? motionTransition.instant : spring.height
                }
              >
                {filteredItems.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-500">
                    {items.length === 0
                      ? "Chưa có thông báo nào. Mọi cập nhật đơn hàng, duyệt/từ chối nạp ví và hỗ trợ sẽ hiển thị riêng tại đây."
                      : "Không có thông báo nào trong mục này."}
                  </div>
                ) : (
                  <ul className="scroll-panel max-h-[min(20rem,calc(100dvh-12.5rem))] divide-y divide-slate-200">
                    <AnimatePresence initial={false}>
                      {filteredItems.map((notif) => {
                        const cat = getNotificationCategory(notif.kind);
                        const tone = getNotificationTone(
                          notif.kind,
                          notif.title
                        );
                        const safeHref = sanitizeNotificationHref(notif.href);
                        return (
                          <motion.li
                            key={notif.id}
                            layout={reduceMotion ? false : "position"}
                            initial={
                              reduceMotion ? false : { opacity: 0, y: -4 }
                            }
                            animate={{ opacity: 1, y: 0 }}
                            exit={
                              reduceMotion
                                ? { opacity: 0 }
                                : {
                                    opacity: 0,
                                    transition: motionTransition.fade,
                                  }
                            }
                            transition={spring.reflow}
                          >
                            <Link
                              href={safeHref}
                              onClick={() => markSingleRead(notif)}
                              className={`flex items-start gap-2.5 px-4 py-3 transition-colors hover:bg-slate-50 ${
                                notif.is_read
                                  ? "opacity-75"
                                  : "bg-[var(--accent-primary)]/10"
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
                                  <p className="text-xs font-semibold text-slate-900">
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
                                  <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-slate-600">
                                    {notif.body}
                                  </p>
                                )}
                                <div className="mt-1 flex items-center justify-between gap-2">
                                  <span className="text-[10px] font-medium text-slate-500">
                                    {tone.label}
                                  </span>
                                  <time
                                    dateTime={notif.created_at}
                                    className="font-mono text-[10px] text-slate-500 tabular-nums"
                                  >
                                    {VN_SHORT_DTF.format(
                                      new Date(notif.created_at)
                                    )}
                                  </time>
                                </div>
                              </div>
                            </Link>
                          </motion.li>
                        );
                      })}
                    </AnimatePresence>
                  </ul>
                )}
              </AutoHeight>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

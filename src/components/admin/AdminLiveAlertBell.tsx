"use client";

import {
  Bell,
  ClipboardCheck,
  History,
  MessageSquare,
  Volume2,
  VolumeX,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { AdminNavPendingCounts } from "@/components/admin/AdminNav";

interface LiveCounts {
  orders: number;
  deposits: number;
  unmatchedTransfers: number;
  tickets: number;
  staffPendingRequests: number;
}

const SOUND_STORAGE_KEY = "ketstore:admin-alert-sound";
const POLL_INTERVAL_MS = 25_000;
const soundPrefListeners = new Set<() => void>();

function subscribeSoundPref(onStoreChange: () => void): () => void {
  soundPrefListeners.add(onStoreChange);
  const onStorage = (event: StorageEvent) => {
    if (event.key === SOUND_STORAGE_KEY) {
      onStoreChange();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    soundPrefListeners.delete(onStoreChange);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

function getSoundPrefSnapshot(): boolean {
  try {
    return typeof window !== "undefined" &&
      window.localStorage.getItem(SOUND_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function getSoundPrefServerSnapshot(): boolean {
  return false;
}

function playSubtleChime(): void {
  try {
    if (typeof window === "undefined") return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1174.66, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 450);
  } catch {
    // Ignore autoplay restriction or unsupported browsers
  }
}

export function AdminLiveAlertBell({
  initialCounts,
}: {
  initialCounts?: AdminNavPendingCounts;
}) {
  const [counts, setCounts] = useState<LiveCounts>({
    orders: Math.max(0, initialCounts?.orders ?? 0),
    deposits: Math.max(0, initialCounts?.deposits ?? 0),
    unmatchedTransfers: Math.max(0, initialCounts?.unmatchedTransfers ?? 0),
    tickets: Math.max(0, initialCounts?.tickets ?? 0),
    staffPendingRequests: Math.max(0, initialCounts?.staffPendingRequests ?? 0),
  });
  const [open, setOpen] = useState(false);
  const soundEnabled = useSyncExternalStore(
    subscribeSoundPref,
    getSoundPrefSnapshot,
    getSoundPrefServerSnapshot
  );
  const [pulse, setPulse] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const prevTotalRef = useRef<number>(
    counts.orders +
      counts.deposits +
      counts.unmatchedTransfers +
      counts.tickets +
      counts.staffPendingRequests
  );

  const toggleSound = () => {
    const next = !soundEnabled;
    try {
      window.localStorage.setItem(SOUND_STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Ignore storage errors
    }
    soundPrefListeners.forEach((listener) => listener());
    if (next) {
      playSubtleChime();
    }
  };

  const fetchCounts = useCallback(async () => {
    if (typeof document !== "undefined" && document.hidden) return;
    try {
      const res = await fetch("/api/admin/pending-summary", {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) return;
      const body = (await res.json()) as {
        ok?: boolean;
        counts?: Partial<LiveCounts>;
      };
      if (!body.ok || !body.counts) return;

      const next: LiveCounts = {
        orders: Math.max(0, Number(body.counts.orders ?? 0)),
        deposits: Math.max(0, Number(body.counts.deposits ?? 0)),
        unmatchedTransfers: Math.max(0, Number(body.counts.unmatchedTransfers ?? 0)),
        tickets: Math.max(0, Number(body.counts.tickets ?? 0)),
        staffPendingRequests: Math.max(
          0,
          Number(body.counts.staffPendingRequests ?? 0)
        ),
      };
      const nextTotal =
        next.orders +
        next.deposits +
        next.unmatchedTransfers +
        next.tickets +
        next.staffPendingRequests;

      if (nextTotal > prevTotalRef.current) {
        setPulse(true);
        window.setTimeout(() => setPulse(false), 3000);
        if (getSoundPrefSnapshot()) {
          playSubtleChime();
        }
      }
      prevTotalRef.current = nextTotal;
      setCounts(next);
    } catch {
      // Non-blocking poll
    }
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void fetchCounts();
    }, POLL_INTERVAL_MS);

    const handleVisibility = () => {
      if (!document.hidden) {
        void fetchCounts();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [fetchCounts]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        containerRef.current &&
        e.target instanceof Node &&
        !containerRef.current.contains(e.target)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const totalPending =
    counts.orders +
    counts.deposits +
    counts.unmatchedTransfers +
    counts.tickets +
    counts.staffPendingRequests;

  const items = [
    {
      label: "Đơn thủ công / Cày thuê",
      count: counts.orders,
      href: "/admin/transactions?tab=orders",
      icon: History,
    },
    {
      label: "Phiếu nạp VietQR & Thẻ cào",
      count: counts.deposits,
      href: "/admin/transactions?tab=deposits",
      icon: Wallet,
    },
    {
      label: "Chuyển khoản lệch / chưa khớp",
      count: counts.unmatchedTransfers,
      href: "/admin/transactions?tab=unmatched",
      icon: Wallet,
    },
    {
      label: "Đề xuất QTV chờ duyệt",
      count: counts.staffPendingRequests,
      href: "/admin/approvals",
      icon: ClipboardCheck,
    },
    {
      label: "Chat hỗ trợ / Ticket mở",
      count: counts.tickets,
      href: "/admin/tickets",
      icon: MessageSquare,
    },
  ];

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        data-testid="admin-live-alert-bell"
        aria-expanded={open}
        aria-label={
          totalPending > 0
            ? `Cảnh báo trực tiếp: ${totalPending} mục đang chờ xử lý`
            : "Cảnh báo trực tiếp quản trị"
        }
        onClick={() => {
          setOpen((v) => !v);
          void fetchCounts();
        }}
        className={`relative inline-flex h-8 w-8 items-center justify-center rounded-lg border transition ${
          pulse
            ? "border-amber-400 bg-amber-50 text-amber-700 ring-2 ring-amber-300/60"
            : "border-slate-200 bg-[var(--bg-secondary)] text-slate-600 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
        }`}
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {totalPending > 0 && (
          <span className="absolute -top-1.5 -right-1.5 inline-flex min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 font-mono text-[9.5px] font-bold text-zinc-950 tabular-nums shadow-xs">
            {totalPending > 99 ? "99+" : totalPending}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Hàng đợi trực tiếp cần xử lý"
          className="ket-pop-in absolute right-0 top-full z-50 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl dark:border-[#272D3D] dark:bg-[#111622]"
        >
          <div className="mb-2 flex items-center justify-between border-b border-slate-200 pb-2 dark:border-[#272D3D]">
            <div>
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Cảnh báo trực tiếp
              </p>
              <p className="text-[10px] text-slate-500">
                Tự làm mới mỗi 25 giây
              </p>
            </div>
            <button
              type="button"
              onClick={toggleSound}
              title={soundEnabled ? "Tắt chuông báo" : "Bật chuông báo khi có đơn/nạp mới"}
              className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[10px] font-semibold transition ${
                soundEnabled
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-slate-200 bg-slate-50 text-slate-500"
              }`}
            >
              {soundEnabled ? (
                <>
                  <Volume2 className="h-3 w-3" />
                  <span>Chuông bật</span>
                </>
              ) : (
                <>
                  <VolumeX className="h-3 w-3" />
                  <span>Tắt tiếng</span>
                </>
              )}
            </button>
          </div>

          <ul className="space-y-1">
            {items.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs transition hover:bg-slate-50 dark:hover:bg-white/5"
                  >
                    <span className="flex min-w-0 items-center gap-2 text-slate-700 dark:text-slate-200">
                      <Icon className="h-3.5 w-3.5 shrink-0 text-[#1447E6]" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                        item.count > 0
                          ? "bg-amber-500/20 text-amber-800 dark:text-amber-300"
                          : "bg-slate-100 text-slate-400 dark:bg-white/5"
                      }`}
                    >
                      {item.count}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

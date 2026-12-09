"use client";

import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCheck,
  Coins,
  ShoppingBag,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { markSellerNotificationsReadAction } from "@/app/seller/actions";
import type { UserNotification } from "@/lib/supabase/types";

interface SellerNotificationsCardProps {
  notifications: UserNotification[];
  readOnly?: boolean;
}

function formatVnTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

function renderNotificationIcon(kind: UserNotification["kind"]) {
  if (kind === "order") {
    return <ShoppingBag className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />;
  }
  if (kind === "deposit") {
    return <Coins className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />;
  }
  return <AlertTriangle className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />;
}

export function SellerNotificationsCard({
  notifications,
  readOnly = false,
}: SellerNotificationsCardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [localReadIds, setLocalReadIds] = useState<Set<string>>(() => new Set());
  const [actionError, setActionError] = useState<string | null>(null);

  const enriched = notifications.map((n) => ({
    ...n,
    effectivelyRead: n.is_read || localReadIds.has(n.id),
  }));
  const unreadCount = enriched.filter((n) => !n.effectivelyRead).length;

  const handleMarkAllRead = () => {
    if (readOnly || unreadCount === 0) return;
    setActionError(null);
    const snapshotIds = notifications.map((n) => n.id);
    startTransition(async () => {
      try {
        const res = await markSellerNotificationsReadAction();
        if (!res.ok) {
          setActionError(res.message);
          return;
        }
        setLocalReadIds((prev) => {
          const next = new Set(prev);
          for (const nid of snapshotIds) next.add(nid);
          return next;
        });
        router.refresh();
      } catch {
        setActionError("Không thể cập nhật trạng thái thông báo. Vui lòng thử lại.");
      }
    });
  };

  const handleMarkOneRead = (id: string) => {
    if (readOnly) return;
    setActionError(null);
    setLocalReadIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    startTransition(async () => {
      try {
        const res = await markSellerNotificationsReadAction(id);
        if (!res.ok) {
          setLocalReadIds((prev) => {
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
          setActionError(res.message);
          return;
        }
        router.refresh();
      } catch {
        setLocalReadIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        setActionError("Không thể đánh dấu đã đọc. Vui lòng thử lại.");
      }
    });
  };

  return (
    <section
      aria-label="Thông báo đơn hàng & hệ thống cho Seller"
      className="vault-card space-y-3 rounded-2xl p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-violet-500/35 bg-violet-500/15">
            <Bell className="h-4 w-4 text-violet-300" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-[#FAFAFA]">
                Hộp thông báo đơn hàng &amp; vận hành Seller
              </h2>
              {unreadCount > 0 && (
                <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300 tabular-nums">
                  {unreadCount} mới
                </span>
              )}
            </div>
            <p className="text-[11px] text-zinc-400">
              Đơn hàng mới, thông tin khách sửa, cảnh báo sắp hết kho và kết quả Admin duyệt SP / cộng tiền được đẩy trực tiếp về đây.
            </p>
          </div>
        </div>

        {!readOnly && unreadCount > 0 && (
          <button
            type="button"
            disabled={isPending}
            onClick={handleMarkAllRead}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-[#09090B] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-white/30 hover:text-white disabled:opacity-50"
          >
            <CheckCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            <span>Đánh dấu đã đọc hết</span>
          </button>
        )}
      </div>

      {actionError && (
        <p
          role="alert"
          className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
        >
          {actionError}
        </p>
      )}

      {enriched.length === 0 ? (
        <p className="py-5 text-center text-xs text-zinc-400">
          Chưa có thông báo mới nào cho gian hàng của bạn.
        </p>
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2">
          {enriched.map((item) => {
            const safeHref =
              item.href && item.href.startsWith("/") && !item.href.startsWith("//")
                ? item.href
                : "/seller/orders";
            return (
              <article
                key={item.id}
                className={`flex flex-col justify-between gap-2 rounded-xl border p-3.5 text-xs transition ${
                  item.effectivelyRead
                    ? "border-white/[0.06] bg-[#09090B]/70 opacity-85"
                    : "border-emerald-500/35 bg-emerald-500/[0.06]"
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="inline-flex items-center gap-1.5 font-semibold text-white">
                      {renderNotificationIcon(item.kind)}
                      <span>{item.title}</span>
                    </p>
                    <span className="shrink-0 text-[10px] text-zinc-400 tabular-nums">
                      {formatVnTime(item.created_at)}
                    </span>
                  </div>
                  {item.body && (
                    <p className="leading-relaxed text-zinc-300">{item.body}</p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <Link
                    href={safeHref}
                    onClick={() => {
                      if (!item.effectivelyRead && !readOnly) {
                        handleMarkOneRead(item.id);
                      }
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#c084fc] hover:underline"
                  >
                    <span>Mở xử lý ngay</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>

                  {!item.effectivelyRead && !readOnly && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleMarkOneRead(item.id)}
                      className="text-[10px] text-zinc-400 hover:text-zinc-200"
                    >
                      Đã xem
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

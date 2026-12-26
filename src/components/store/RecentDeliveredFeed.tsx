import { ArrowUpRight, CheckCircle2, Clock } from "lucide-react";
import Link from "next/link";
import type { RecentAnonymizedSale } from "@/lib/supabase/types";

interface RecentDeliveredFeedProps {
  sales: readonly RecentAnonymizedSale[];
  referenceNowMs?: number;
}

function formatRelativeDeliveredTime(
  iso: string,
  referenceNowMs?: number
): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "Vừa xong";
  const now = typeof referenceNowMs === "number" ? referenceNowMs : Date.now();
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  if (diffSec < 60) return "Vừa xong";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay} ngày trước`;
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(ts));
}

export function RecentDeliveredFeed({
  sales,
  referenceNowMs,
}: RecentDeliveredFeedProps) {
  if (!sales || sales.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="recent-delivered-heading"
      data-testid="home-recent-sales-section"
      className="mx-auto max-w-7xl px-3 py-4 sm:px-6 sm:py-7"
    >
      <div className="vault-card relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-6">
        <span
          aria-hidden="true"
          className="home-shimmer-line pointer-events-none absolute inset-x-0 top-0 h-[2.5px]"
        />
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 sm:mb-4">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-emerald-700 sm:text-xs">
              <span className="relative flex h-2 w-2 shrink-0">
                <span
                  aria-hidden="true"
                  className="home-beacon-ring absolute inset-0 rounded-full bg-emerald-400"
                />
                <span
                  aria-hidden="true"
                  className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500"
                />
              </span>
              <span>Hoạt động thực tế</span>
            </p>
            <h2
              id="recent-delivered-heading"
              className="mt-0.5 text-sm font-bold tracking-tight text-slate-900 sm:text-xl"
            >
              Đơn hàng vừa giao gần đây
            </h2>
          </div>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[10.5px] font-medium text-slate-600 sm:text-[11px]">
            Ẩn danh người mua · Dữ liệu thật
          </span>
        </div>

        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 sm:gap-3">
          {sales
            .filter((sale) => Boolean(sale.product_slug?.trim()))
            .slice(0, 6)
            .map((sale) => (
            <li key={sale.order_id}>
              <Link
                href={`/store/${encodeURIComponent(sale.product_slug.trim())}`}
                prefetch={false}
                className="home-card-lift group flex items-center justify-between gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 transition-colors hover:border-[var(--accent-primary)]/40 hover:bg-blue-50/40 dark:border-[#272D3D] dark:bg-[#111622] dark:hover:border-[#3B82F6]/50"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-mono text-[11px] font-bold text-slate-900 sm:text-xs">
                        {sale.masked_buyer}
                      </span>
                      {sale.quantity > 1 && (
                        <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-[var(--accent-primary)] tabular-nums">
                          ×{sale.quantity}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[11px] font-medium text-slate-600 group-hover:text-[var(--accent-primary)] sm:text-xs">
                      {sale.product_name}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-500 tabular-nums">
                    <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                    <span>
                      {formatRelativeDeliveredTime(
                        sale.created_at,
                        referenceNowMs
                      )}
                    </span>
                  </span>
                  <ArrowUpRight
                    className="h-3 w-3 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--accent-primary)]"
                    aria-hidden="true"
                  />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

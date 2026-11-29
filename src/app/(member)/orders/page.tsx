import {
  Eye,
  PackageCheck,
  Search,
  ShoppingBag,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import Loading from "@/app/loading";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import type { OrderStatus } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import {
  ORDER_STATUS_LABELS,
  ORDER_STATUS_VALUES,
  parseProductSnapshot,
} from "@/lib/validation/order";

export const metadata: Metadata = {
  title: "Đơn hàng của tôi",
  description: "Danh sách đơn hàng License Key đã mua và hóa đơn chi tiết.",
};

interface OrdersPageProps {
  searchParams: Promise<{
    q?: string;
    status?: string;
    page?: string;
  }>;
}

function parseOrderStatusFilter(raw: string | undefined): OrderStatus | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed === "all" || trimmed === "") return null;
  return (ORDER_STATUS_VALUES as readonly string[]).includes(trimmed)
    ? (trimmed as OrderStatus)
    : null;
}

function escapeLikeLiteral(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function buildOrdersHref(
  status: OrderStatus | null,
  q: string,
  page: number
): string {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (q.trim().length > 0) params.set("q", q.trim());
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/orders?${query}` : "/orders";
}

function getOrderStatusBadgeClass(status: OrderStatus): string {
  switch (status) {
    case "pending_approval":
      return "border-amber-500/30 bg-amber-500/15 text-amber-200";
    case "completed":
      return "border-emerald-500/30 bg-emerald-500/15 text-emerald-300";
    case "refunded":
      return "border-purple-500/30 bg-purple-500/15 text-purple-300";
  }
}

async function OrdersContent({ searchParams }: OrdersPageProps) {
  const ctx = await requireUserOrRedirect("/orders");
  const resolvedParams = await searchParams;
  const activeStatus = parseOrderStatusFilter(resolvedParams.status);
  const searchQuery = (resolvedParams.q ?? "").trim().slice(0, 64);

  const supabase = await tryCreateClient();
  if (!supabase) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-10">
        <ErrorState
          title="Chưa cấu hình cơ sở dữ liệu"
          message="Không thể tải danh sách đơn hàng do thiếu cấu hình Supabase."
        />
      </main>
    );
  }

  let countQuery = supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("user_id", ctx.userId);

  if (activeStatus) {
    countQuery = countQuery.eq("status", activeStatus);
  }
  if (searchQuery) {
    countQuery = countQuery.ilike(
      "order_code",
      `%${escapeLikeLiteral(searchQuery)}%`
    );
  }

  const { count, error: countError } = await countQuery;
  if (countError) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-10">
        <ErrorState
          title="Không thể tải đơn hàng"
          message="Đã xảy ra lỗi khi truy vấn danh sách đơn hàng. Vui lòng thử lại sau."
        />
      </main>
    );
  }

  const totalCount = count ?? 0;
  const pagination = getPaginationRange(
    resolvedParams.page,
    DEFAULT_PAGE_SIZE,
    totalCount
  );

  let listQuery = supabase
    .from("orders")
    .select("*")
    .eq("user_id", ctx.userId)
    .order("created_at", { ascending: false })
    .range(pagination.from, pagination.to);

  if (activeStatus) {
    listQuery = listQuery.eq("status", activeStatus);
  }
  if (searchQuery) {
    listQuery = listQuery.ilike(
      "order_code",
      `%${escapeLikeLiteral(searchQuery)}%`
    );
  }

  const { data: rows, error: listError } = await listQuery;
  if (listError) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-10">
        <ErrorState
          title="Không thể tải danh sách đơn hàng"
          message="Đã xảy ra lỗi khi đọc dữ liệu đơn hàng của bạn. Vui lòng thử lại sau."
        />
      </main>
    );
  }

  const orders = rows ?? [];
  const totalPages = pagination.totalPages ?? 1;
  const hasActiveFilters = Boolean(activeStatus || searchQuery);

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:py-12">
      <div className="space-y-6">
        <nav
          aria-label="Điều hướng thành viên"
          className="flex flex-wrap items-center gap-2 text-xs font-medium"
        >
          <Link
            href="/account"
            className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 text-slate-300 transition hover:border-white/25 hover:text-white"
          >
            Tài khoản
          </Link>
          <Link
            href="/deposit"
            className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 text-slate-300 transition hover:border-white/25 hover:text-white"
          >
            Nạp tiền
          </Link>
          <Link
            href="/transactions"
            className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 text-slate-300 transition hover:border-white/25 hover:text-white"
          >
            Lịch sử ví
          </Link>
          <Link
            href="/orders"
            className="rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-3.5 py-2 text-[var(--text-primary)]"
          >
            Đơn hàng
          </Link>
          <Link
            href="/store"
            className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 text-slate-300 transition hover:border-white/25 hover:text-white"
          >
            Cửa hàng
          </Link>
        </nav>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[var(--text-primary)]">
              Đơn hàng của tôi
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Theo dõi hóa đơn và nhận License Key đã mua · Hiển thị{" "}
              {DEFAULT_PAGE_SIZE} đơn/trang
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-4 py-2.5 text-right">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">
              Số dư hiện tại
            </p>
            <p className="font-mono text-base font-bold text-[var(--accent-primary)] tabular-nums">
              {ctx.profile.balance.toLocaleString("vi-VN")} ₫
            </p>
          </div>
        </div>

        <section className="space-y-4 rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-4 sm:p-5">
          <form
            method="GET"
            action="/orders"
            className="flex flex-col gap-3 sm:flex-row sm:items-center"
          >
            {activeStatus && (
              <input type="hidden" name="status" value={activeStatus} />
            )}
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                name="q"
                defaultValue={searchQuery}
                maxLength={64}
                aria-label="Tìm kiếm theo mã đơn hàng"
                placeholder="Tìm theo mã đơn hàng (VD: HLOI-20261128-...)"
                className="min-h-10 w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] pr-3 pl-9 font-mono text-xs text-[var(--text-primary)] placeholder:font-sans placeholder:text-slate-500"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="inline-flex min-h-10 items-center justify-center rounded-xl bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-95"
              >
                Tìm kiếm
              </button>
              {hasActiveFilters && (
                <Link
                  href="/orders"
                  className="inline-flex min-h-10 items-center justify-center rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3.5 py-2 text-xs font-medium text-slate-300 transition hover:border-white/25 hover:text-white"
                >
                  Đặt lại
                </Link>
              )}
            </div>
          </form>

          <div
            aria-label="Lọc theo trạng thái đơn hàng"
            className="flex flex-wrap items-center gap-2"
          >
            <Link
              href={buildOrdersHref(null, searchQuery, 1)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                activeStatus === null
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-white"
                  : "border-white/10 bg-[var(--bg-primary)] text-slate-300 hover:border-white/25"
              }`}
            >
              Tất cả
            </Link>
            {ORDER_STATUS_VALUES.map((st) => (
              <Link
                key={st}
                href={buildOrdersHref(st, searchQuery, 1)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                  activeStatus === st
                    ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-white"
                    : "border-white/10 bg-[var(--bg-primary)] text-slate-300 hover:border-white/25"
                }`}
              >
                {ORDER_STATUS_LABELS[st]}
              </Link>
            ))}
          </div>
        </section>

        {orders.length === 0 ? (
          <EmptyState
            icon={PackageCheck}
            title={
              hasActiveFilters
                ? "Không tìm thấy đơn hàng phù hợp"
                : "Bạn chưa có đơn hàng nào"
            }
            description={
              hasActiveFilters
                ? "Thử xóa bộ lọc hoặc nhập lại mã đơn hàng để tra cứu."
                : "Khi bạn mua License Key tại cửa hàng, đơn hàng và mã kích hoạt sẽ được lưu vĩnh viễn tại đây."
            }
            actionLabel={
              hasActiveFilters ? "Xem tất cả đơn hàng" : "Khám phá cửa hàng"
            }
            actionHref={hasActiveFilters ? "/orders" : "/store"}
          />
        ) : (
          <section className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-4 sm:p-6">
            {/* Mobile cards */}
            <div className="space-y-3 md:hidden">
              {orders.map((order) => {
                const snapshot = parseProductSnapshot(order.product_snapshot);
                const detailHref = `/orders/${encodeURIComponent(order.order_code)}`;
                return (
                  <article
                    key={order.id}
                    className="space-y-2.5 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={detailHref}
                        className="font-mono font-semibold text-[var(--accent-primary)] hover:underline"
                      >
                        {order.order_code}
                      </Link>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${getOrderStatusBadgeClass(order.status)}`}
                      >
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                    </div>

                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {snapshot.name}
                    </p>

                    <div className="flex items-center justify-between text-slate-400">
                      <span className="tabular-nums">
                        SL: {order.quantity} ×{" "}
                        {order.unit_price.toLocaleString("vi-VN")} ₫
                      </span>
                      <span className="font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
                        {order.total_amount.toLocaleString("vi-VN")} ₫
                      </span>
                    </div>

                    <div className="flex items-center justify-between border-t border-white/10 pt-2.5 text-[11px] text-slate-400">
                      <time dateTime={order.created_at}>
                        {new Intl.DateTimeFormat("vi-VN", {
                          dateStyle: "short",
                          timeStyle: "short",
                          timeZone: "Asia/Ho_Chi_Minh",
                        }).format(new Date(order.created_at))}
                      </time>
                      <Link
                        href={detailHref}
                        className="inline-flex items-center gap-1 font-semibold text-purple-200 hover:text-white"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {order.status === "completed"
                            ? "Xem hóa đơn & key"
                            : order.status === "pending_approval"
                              ? "Đang chờ duyệt"
                              : "Xem hóa đơn"}
                        </span>
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-xs uppercase text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">Mã đơn</th>
                    <th className="py-2.5 pr-4 font-medium">Sản phẩm</th>
                    <th className="py-2.5 pr-4 font-medium">Số lượng</th>
                    <th className="py-2.5 pr-4 font-medium">Tổng tiền</th>
                    <th className="py-2.5 pr-4 font-medium">Trạng thái</th>
                    <th className="py-2.5 pr-4 font-medium">Thời gian</th>
                    <th className="py-2.5 text-right font-medium">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {orders.map((order) => {
                    const snapshot = parseProductSnapshot(order.product_snapshot);
                    const detailHref = `/orders/${encodeURIComponent(order.order_code)}`;
                    return (
                      <tr key={order.id} className="text-slate-200">
                        <td className="py-3 pr-4 font-mono text-xs font-semibold">
                          <Link
                            href={detailHref}
                            className="text-[var(--accent-primary)] hover:underline"
                          >
                            {order.order_code}
                          </Link>
                        </td>
                        <td className="max-w-xs py-3 pr-4">
                          <div className="flex items-center gap-2">
                            <ShoppingBag
                              className="h-3.5 w-3.5 shrink-0 text-slate-400"
                              aria-hidden="true"
                            />
                            <span className="truncate font-medium text-[var(--text-primary)]">
                              {snapshot.name}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs tabular-nums">
                          {order.quantity}
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs font-bold text-[var(--text-primary)] tabular-nums">
                          {order.total_amount.toLocaleString("vi-VN")} ₫
                        </td>
                        <td className="py-3 pr-4">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${getOrderStatusBadgeClass(order.status)}`}
                          >
                            {ORDER_STATUS_LABELS[order.status]}
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-400">
                          <time dateTime={order.created_at}>
                            {new Intl.DateTimeFormat("vi-VN", {
                              dateStyle: "short",
                              timeStyle: "short",
                              timeZone: "Asia/Ho_Chi_Minh",
                            }).format(new Date(order.created_at))}
                          </time>
                        </td>
                        <td className="py-3 text-right">
                          <Link
                            href={detailHref}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-[var(--accent-primary)]/50 hover:text-white"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {order.status === "completed"
                                ? "Xem key"
                                : order.status === "pending_approval"
                                  ? "Đang chờ duyệt"
                                  : "Chi tiết"}
                            </span>
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4">
              <PaginationBar
                currentPage={pagination.page}
                totalPages={totalPages}
                totalItems={totalCount}
                pageSize={DEFAULT_PAGE_SIZE}
                basePath="/orders"
                queryParams={{
                  q: searchQuery || undefined,
                  status: activeStatus ?? undefined,
                }}
              />
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

export default function OrdersPage(props: OrdersPageProps) {
  return (
    <Suspense fallback={<Loading />}>
      <OrdersContent searchParams={props.searchParams} />
    </Suspense>
  );
}

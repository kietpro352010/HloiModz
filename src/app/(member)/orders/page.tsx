import {
  ChevronRight,
  Clock,
  CreditCard,
  PackageCheck,
  QrCode,
  Search,
  ShoppingBag,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SlaCountdownBadge } from "@/components/member/SlaCountdownBadge";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import type { OrderStatus } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import { escapePostgrestQuotedIlikePattern } from "@/lib/utils/store-search";
import {
  ORDER_STATUS_LABELS,
  ORDER_STATUS_VALUES,
  parseProductSnapshot,
} from "@/lib/validation/order";

export const metadata: Metadata = {
  title: "Đơn hàng",
  description:
    "Danh sách đơn hàng của bạn. Bấm vào từng đơn để xem chi tiết, mã bàn giao và hỗ trợ.",
};

interface OrdersPageProps {
  searchParams: Promise<{
    q?: string;
    status?: string;
    page?: string;
  }>;
}

type OrderFilterValue =
  | "all"
  | "awaiting_payment"
  | "processing"
  | OrderStatus;

const VN_SHORT_DTF = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

function parseOrderStatusFilter(raw: string | undefined): OrderFilterValue {
  if (!raw) return "all";
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed === "all") return "all";
  if (trimmed === "awaiting_payment" || trimmed === "processing") {
    return trimmed;
  }
  return (ORDER_STATUS_VALUES as readonly string[]).includes(trimmed)
    ? (trimmed as OrderStatus)
    : "all";
}

function sanitizePostgrestOrSearchLiteral(input: string): string {
  const cleaned = input.replace(/^#+/, "").trim();
  if (!cleaned) return "";
  return `"%${escapePostgrestQuotedIlikePattern(cleaned)}%"`;
}

function buildOrdersHref(
  status: OrderFilterValue,
  q: string,
  page: number
): string {
  const params = new URLSearchParams();
  if (status !== "all") params.set("status", status);
  if (q.trim().length > 0) params.set("q", q.trim());
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/orders?${query}` : "/orders";
}

const MEMBER_ORDER_STATUS_DISPLAY: Record<
  OrderStatus,
  { label: string; dotClass: string }
> = {
  pending_approval: {
    label: "Đang chờ",
    dotClass: "bg-amber-500",
  },
  in_progress: {
    label: "Đang tiến hành",
    dotClass: "bg-sky-500",
  },
  completed: {
    label: "Đã xong",
    dotClass: "bg-emerald-500",
  },
  refunded: {
    label: "Đã hoàn tiền",
    dotClass: "bg-blue-500",
  },
};

function getOrderStatusBadgeClass(status: OrderStatus): string {
  switch (status) {
    case "pending_approval":
      return "border-amber-200 bg-amber-500/15 text-amber-800";
    case "in_progress":
      return "border-sky-200 bg-cyan-500/15 text-sky-700";
    case "completed":
      return "border-emerald-200 bg-emerald-500/15 text-emerald-700";
    case "refunded":
      return "border-blue-200 bg-blue-50 text-[#1447E6]";
  }
}

const ORDER_LIST_SELECT_COLUMNS =
  "id, order_code, user_id, product_id, quantity, unit_price, total_amount, status, batch_code, sla_deadline_at, product_snapshot, created_at";

async function fetchServerSnapshotNowMs(): Promise<number> {
  return Date.now();
}

async function OrdersContent({ searchParams }: OrdersPageProps) {
  const [ctx, resolvedParams, supabase] = await Promise.all([
    requireUserOrRedirect("/orders"),
    searchParams,
    tryCreateClient(),
  ]);
  const serverNowMs = await fetchServerSnapshotNowMs();
  const activeFilter = parseOrderStatusFilter(resolvedParams.status);
  const searchQuery = (resolvedParams.q ?? "").trim().slice(0, 64);
  const safeOrPattern = sanitizePostgrestOrSearchLiteral(searchQuery);

  if (!supabase) {
    return (
      <div className="space-y-6">
        <ErrorState
          title="Hệ thống tạm thời gián đoạn"
          message="Không thể tải danh sách đơn hàng lúc này. Vui lòng thử lại sau."
        />
      </div>
    );
  }

  const initialPagination = getPaginationRange(
    resolvedParams.page,
    DEFAULT_PAGE_SIZE
  );

  const buildListQuery = (includeCount: boolean) => {
    let query = supabase
      .from("orders")
      .select(
        ORDER_LIST_SELECT_COLUMNS,
        includeCount ? { count: "exact" } : undefined
      )
      .eq("user_id", ctx.userId)
      .order("created_at", { ascending: false });

    if (activeFilter === "processing") {
      query = query.in("status", ["pending_approval", "in_progress"]);
    } else if (
      activeFilter !== "all" &&
      activeFilter !== "awaiting_payment"
    ) {
      query = query.eq("status", activeFilter);
    }
    if (safeOrPattern) {
      query = query.or(
        `order_code.ilike.${safeOrPattern},batch_code.ilike.${safeOrPattern},product_snapshot->>name.ilike.${safeOrPattern}`
      );
    }
    return query;
  };

  const [ordersRes, pendingDepositsRes] = await Promise.all([
    activeFilter === "awaiting_payment"
      ? Promise.resolve({ data: [], count: 0, error: null })
      : buildListQuery(true).range(initialPagination.from, initialPagination.to),
    supabase
      .from("deposits")
      .select(
        "id, provider, app_trans_id, amount, transfer_note, created_at, expires_at, status"
      )
      .eq("user_id", ctx.userId)
      .eq("status", "pending")
      .or(`expires_at.is.null,expires_at.gt.${new Date(serverNowMs).toISOString()}`)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  if (ordersRes.error) {
    return (
      <div className="space-y-6">
        <ErrorState
          title="Không thể tải danh sách đơn hàng"
          message="Đã xảy ra lỗi khi đọc dữ liệu đơn hàng của bạn. Vui lòng thử lại sau."
        />
      </div>
    );
  }

  const pendingDeposits = (pendingDepositsRes.data ?? []).filter((dep) => {
    if (!dep.expires_at) return true;
    const expMs = Date.parse(dep.expires_at);
    return !Number.isFinite(expMs) || expMs > serverNowMs;
  });

  const totalCount = ordersRes.count ?? 0;
  const pagination = getPaginationRange(
    resolvedParams.page,
    DEFAULT_PAGE_SIZE,
    totalCount
  );

  let orders = ordersRes.data ?? [];
  if (
    activeFilter !== "awaiting_payment" &&
    totalCount > 0 &&
    orders.length === 0 &&
    pagination.page !== initialPagination.page
  ) {
    const { data: clampedRows } = await buildListQuery(false).range(
      pagination.from,
      pagination.to
    );
    orders = clampedRows ?? [];
  }

  const totalPages = pagination.totalPages ?? 1;
  const hasActiveFilters = Boolean(activeFilter !== "all" || searchQuery);
  const showPendingDepositsBlock =
    activeFilter === "awaiting_payment" ||
    (activeFilter === "all" && !searchQuery && pendingDeposits.length > 0);

  const filterChips: Array<{
    key: OrderFilterValue;
    label: string;
    badgeCount?: number;
  }> = [
    { key: "all", label: "Tất cả" },
    { key: "pending_approval", label: "Đang chờ" },
    { key: "in_progress", label: "Đang tiến hành" },
    { key: "completed", label: "Đã xong" },
    { key: "refunded", label: "Đã hoàn tiền" },
    ...(pendingDeposits.length > 0 || activeFilter === "awaiting_payment"
      ? [
          {
            key: "awaiting_payment" as const,
            label: "Chờ nạp ví",
            badgeCount: pendingDeposits.length,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-3 sm:space-y-5">
      <div className="flex items-center justify-between gap-2 sm:items-end sm:gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-bold text-[var(--text-primary)] sm:text-2xl">
            Đơn hàng
          </h1>
          <p className="mt-0.5 hidden text-xs text-slate-500 sm:mt-1 sm:block sm:text-sm">
            Theo dõi tiến độ cày thuê, xem ảnh bàn giao hoặc TK|MK trực tiếp trong từng đơn hàng.
          </p>
        </div>
        <Link
          href="/store"
          className="inline-flex h-8.5 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:border-[var(--accent-primary)]/40 sm:min-h-10 sm:px-3.5 sm:py-2"
        >
          <ShoppingBag className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
          <span>Mua thêm</span>
        </Link>
      </div>

      <section className="space-y-2 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-2.5 sm:space-y-3 sm:p-4">
        <form
          method="GET"
          action="/orders"
          className="flex items-center gap-1.5 sm:gap-2.5"
        >
          {activeFilter !== "all" && (
            <input type="hidden" name="status" value={activeFilter} />
          )}
          <div className="relative min-w-0 flex-1">
            <label htmlFor="orders-search-input" className="sr-only">
              Tìm kiếm theo tên sản phẩm hoặc mã đơn hàng
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500 sm:left-3 sm:h-4 sm:w-4"
              aria-hidden="true"
            />
            <input
              id="orders-search-input"
              type="search"
              name="q"
              defaultValue={searchQuery}
              maxLength={64}
              placeholder="Tìm tên SP hoặc mã đơn..."
              className="h-9 w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] pr-2.5 pl-8 text-xs text-[var(--text-primary)] placeholder:text-slate-500 sm:min-h-10 sm:pr-3 sm:pl-9"
            />
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="submit"
              className="inline-flex h-9 items-center justify-center rounded-xl bg-[var(--accent-solid,var(--accent-primary))] px-3 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 sm:min-h-10 sm:px-4 sm:py-2"
            >
              Tìm
            </button>
            {hasActiveFilters && (
              <Link
                href="/orders"
                className="inline-flex h-9 items-center justify-center rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:text-slate-900 sm:min-h-10 sm:px-3.5 sm:py-2"
              >
                Xóa lọc
              </Link>
            )}
          </div>
        </form>

        <div
          aria-label="Lọc theo trạng thái đơn hàng"
          className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:gap-2 sm:overflow-visible sm:pb-0"
        >
          {filterChips.map((chip) => {
            const isActive =
              activeFilter === chip.key ||
              (activeFilter === "processing" &&
                (chip.key === "pending_approval" || chip.key === "in_progress"));
            return (
              <Link
                key={chip.key}
                href={buildOrdersHref(chip.key, searchQuery, 1)}
                className={`inline-flex h-8.5 shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition sm:min-h-9 sm:gap-1.5 sm:rounded-xl sm:px-3 sm:py-1.5 sm:text-xs ${
                  isActive
                    ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 font-semibold text-[var(--accent-primary)]"
                    : "border-slate-200 bg-[var(--bg-primary)] text-slate-600 hover:border-slate-300"
                }`}
              >
                <span>{chip.label}</span>
                {typeof chip.badgeCount === "number" && chip.badgeCount > 0 && (
                  <span className="rounded-full bg-amber-500/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-800 tabular-nums">
                    {chip.badgeCount}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </section>

      {showPendingDepositsBlock && (
        <section
          aria-labelledby="awaiting-payment-heading"
          className="space-y-2.5 rounded-2xl border border-amber-200 bg-amber-500/[0.06] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-800" aria-hidden="true" />
              <h2
                id="awaiting-payment-heading"
                className="text-sm font-bold text-amber-800"
              >
                Yêu cầu nạp ví đang chờ ({pendingDeposits.length})
              </h2>
            </div>
            <Link
              href="/deposit"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/30"
            >
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Mở trang Ví</span>
            </Link>
          </div>

          {pendingDeposits.length === 0 ? (
            <p className="text-xs text-slate-600">
              Không có yêu cầu nạp ví nào đang chờ xử lý.
            </p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {pendingDeposits.map((dep) => {
                const isCard = dep.provider === "scratch_card";
                return (
                  <li
                    key={dep.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex max-w-full items-center gap-1.5 font-mono font-semibold text-amber-800">
                        {isCard ? (
                          <CreditCard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <QrCode className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span className="truncate">
                          {dep.transfer_note || dep.app_trans_id}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {isCard ? "Thẻ cào · Chờ Admin duyệt" : "VietQR · Chờ chuyển khoản"}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono font-bold text-amber-800 tabular-nums">
                        +{dep.amount.toLocaleString("vi-VN")} ₫
                      </p>
                      <Link
                        href={isCard ? "/deposit?tab=card" : "/deposit"}
                        className="inline-flex min-h-8 items-center py-1 text-[11px] font-semibold text-[var(--accent-text,var(--accent-primary))] hover:underline"
                      >
                        Xem →
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {activeFilter !== "awaiting_payment" &&
        (orders.length === 0 ? (
          <EmptyState
            icon={PackageCheck}
            title={
              hasActiveFilters
                ? "Không tìm thấy đơn hàng phù hợp"
                : "Bạn chưa có đơn hàng nào"
            }
            description={
              hasActiveFilters
                ? "Thử xóa bộ lọc hoặc nhập tên sản phẩm / mã đơn hàng để tra cứu."
                : "Khi bạn mua sản phẩm bằng số dư Ví, đơn hàng sẽ hiển thị gọn gàng tại đây."
            }
            actionLabel={
              hasActiveFilters ? "Xem tất cả đơn hàng" : "Khám phá cửa hàng"
            }
            actionHref={hasActiveFilters ? "/orders" : "/store"}
          />
        ) : (
          <section className="rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-4 sm:p-5">
            {/* Mobile cards */}
            <div className="space-y-2.5 md:hidden">
              {orders.map((order) => {
                const snapshot = parseProductSnapshot(order.product_snapshot);
                const detailHref = `/orders/${encodeURIComponent(order.order_code)}`;
                return (
                  <Link
                    key={order.id}
                    href={detailHref}
                    className="block space-y-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3.5 text-xs transition hover:border-[var(--accent-primary)]/45"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[var(--accent-text,var(--accent-primary))]">
                        {order.order_code}
                      </span>
                      <span
                        title={ORDER_STATUS_LABELS[order.status]}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${getOrderStatusBadgeClass(order.status)}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${MEMBER_ORDER_STATUS_DISPLAY[order.status].dotClass}`}
                        />
                        <span>{MEMBER_ORDER_STATUS_DISPLAY[order.status].label}</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {snapshot.account_code && (
                        <span className="rounded bg-[#0F172A] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-[#1E293B]">
                          #MS:{snapshot.account_code}
                        </span>
                      )}
                      {snapshot.variant_label && (
                        <span className="rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#1447E6] dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-blue-300">
                          Gói: {snapshot.variant_label}
                        </span>
                      )}
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        {snapshot.name}
                      </p>
                    </div>

                    {order.status === "in_progress" && (
                      <p className="rounded-lg border border-sky-200 bg-sky-50/80 px-2.5 py-1 text-[11px] font-medium text-sky-800 dark:border-sky-500/35 dark:bg-sky-500/10 dark:text-sky-200">
                        {snapshot.game_service_type === "boosting" ||
                        snapshot.product_mode === "service"
                          ? "Đang thực hiện — không đăng nhập game trong lúc thợ đang cày."
                          : "Đang thực hiện — Shop đang xử lý đơn hàng của bạn."}
                      </p>
                    )}

                    {order.sla_deadline_at &&
                      (order.status === "pending_approval" ||
                        order.status === "in_progress") && (
                        <SlaCountdownBadge
                          slaDeadlineAt={order.sla_deadline_at}
                          status={order.status}
                          serverNowMs={serverNowMs}
                        />
                      )}

                    <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-slate-500">
                      <span className="tabular-nums">
                        SL {order.quantity} ·{" "}
                        <time dateTime={order.created_at}>
                          {VN_SHORT_DTF.format(new Date(order.created_at))}
                        </time>
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
                        {order.total_amount.toLocaleString("vi-VN")} ₫
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th scope="col" className="py-2.5 pr-4 font-medium">
                      Mã đơn
                    </th>
                    <th scope="col" className="py-2.5 pr-4 font-medium">
                      Sản phẩm
                    </th>
                    <th scope="col" className="py-2.5 pr-4 font-medium">
                      SL
                    </th>
                    <th scope="col" className="py-2.5 pr-4 font-medium">
                      Tổng tiền
                    </th>
                    <th scope="col" className="py-2.5 pr-4 font-medium">
                      Trạng thái
                    </th>
                    <th scope="col" className="py-2.5 pr-4 font-medium">
                      Ngày mua
                    </th>
                    <th scope="col" className="py-2.5 text-right font-medium">
                      Chi tiết
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {orders.map((order) => {
                    const snapshot = parseProductSnapshot(order.product_snapshot);
                    const detailHref = `/orders/${encodeURIComponent(order.order_code)}`;
                    return (
                      <tr
                        key={order.id}
                        className="text-slate-800 transition-colors hover:bg-slate-50/60"
                      >
                        <td className="py-3 pr-4 font-mono text-xs font-semibold">
                          <Link
                            href={detailHref}
                            className="text-[var(--accent-text,var(--accent-primary))] hover:underline"
                          >
                            {order.order_code}
                          </Link>
                        </td>
                        <td className="max-w-xs py-3 pr-4">
                          <Link
                            href={detailHref}
                            className="flex flex-wrap items-center gap-1.5 font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)]"
                          >
                            {snapshot.account_code && (
                              <span className="shrink-0 rounded bg-[#0F172A] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-[#1E293B]">
                                #MS:{snapshot.account_code}
                              </span>
                            )}
                            <span className="truncate">{snapshot.name}</span>
                            {snapshot.variant_label && (
                              <span className="shrink-0 rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#1447E6] dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-blue-300">
                                {snapshot.variant_label}
                              </span>
                            )}
                          </Link>
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs tabular-nums">
                          {order.quantity}
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs font-bold text-[var(--text-primary)] tabular-nums">
                          {order.total_amount.toLocaleString("vi-VN")} ₫
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex flex-col items-start gap-1">
                            <span
                              title={ORDER_STATUS_LABELS[order.status]}
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${getOrderStatusBadgeClass(order.status)}`}
                            >
                              <span
                                aria-hidden="true"
                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${MEMBER_ORDER_STATUS_DISPLAY[order.status].dotClass}`}
                              />
                              <span>{MEMBER_ORDER_STATUS_DISPLAY[order.status].label}</span>
                            </span>
                            {order.sla_deadline_at &&
                              (order.status === "pending_approval" ||
                                order.status === "in_progress") && (
                                <SlaCountdownBadge
                                  slaDeadlineAt={order.sla_deadline_at}
                                  status={order.status}
                                  overdueHref={detailHref}
                                  serverNowMs={serverNowMs}
                                />
                              )}
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-500">
                          <time dateTime={order.created_at}>
                            {VN_SHORT_DTF.format(new Date(order.created_at))}
                          </time>
                        </td>
                        <td className="py-3 text-right">
                          <Link
                            href={detailHref}
                            className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/10 px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary)] transition hover:bg-[var(--accent-primary)]/20"
                          >
                            <span>Chi tiết</span>
                            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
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
                  status: activeFilter !== "all" ? activeFilter : undefined,
                }}
              />
            </div>
          </section>
        ))}
    </div>
  );
}

export default function OrdersPage(props: OrdersPageProps) {
  return (
    <Suspense
      fallback={
        <PageSectionSkeleton className="mx-auto max-w-5xl px-4 py-8 sm:py-12" />
      }
    >
      <OrdersContent searchParams={props.searchParams} />
    </Suspense>
  );
}

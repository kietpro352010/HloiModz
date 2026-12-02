import {
  AlertTriangle,
  Clock,
  Eye,
  LifeBuoy,
  PackageCheck,
  QrCode,
  Search,
  ShoppingBag,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, Suspense } from "react";
import {
  BulkOrderKeysDownloadButton,
  OrderInlineDeliveryPanel,
  type OrderDeliveryVaultEntry,
} from "@/components/member/OrderInlineDeliveryPanel";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Json, OrderKeyRow, OrderStatus } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import {
  ORDER_STATUS_LABELS,
  ORDER_STATUS_VALUES,
  parseProductSnapshot,
} from "@/lib/validation/order";

export const metadata: Metadata = {
  title: "Đơn hàng & Key đã mua",
  description:
    "Theo dõi đơn hàng, xem và tải lại toàn bộ License Key / tài khoản đã mua, tải hóa đơn, báo lỗi và mở Chat hỗ trợ.",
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

function escapeLikeLiteral(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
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

function getOrderStatusBadgeClass(status: OrderStatus): string {
  switch (status) {
    case "pending_approval":
      return "border-amber-500/30 bg-amber-500/15 text-amber-200";
    case "in_progress":
      return "border-cyan-500/35 bg-cyan-500/15 text-cyan-200";
    case "completed":
      return "border-emerald-500/30 bg-emerald-500/15 text-emerald-300";
    case "refunded":
      return "border-purple-500/30 bg-purple-500/15 text-purple-300";
  }
}

async function OrdersContent({ searchParams }: OrdersPageProps) {
  const [ctx, resolvedParams, supabase] = await Promise.all([
    requireUserOrRedirect("/orders"),
    searchParams,
    tryCreateClient(),
  ]);
  const activeFilter = parseOrderStatusFilter(resolvedParams.status);
  const searchQuery = (resolvedParams.q ?? "").trim().slice(0, 64);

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
      .select("*", includeCount ? { count: "exact" } : undefined)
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
    if (searchQuery) {
      query = query.ilike(
        "order_code",
        `%${escapeLikeLiteral(searchQuery)}%`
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
        "id, app_trans_id, amount, transfer_note, created_at, expires_at, status"
      )
      .eq("user_id", ctx.userId)
      .eq("status", "pending")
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

  const pendingDeposits = pendingDepositsRes.data ?? [];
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

  const completedOrderIds = orders
    .filter((order) => order.status === "completed")
    .map((order) => order.id);

  const keysEntries =
    completedOrderIds.length > 0
      ? await Promise.all(
          completedOrderIds.map(async (orderId) => {
            const { data } = await supabase.rpc("get_my_order_keys", {
              p_order_id: orderId,
            });
            return [orderId, (data ?? []) as OrderKeyRow[]] as const;
          })
        )
      : [];
  const keysByOrderId = new Map<string, OrderKeyRow[]>(keysEntries);

  function extractServiceInputPairs(
    rawOrderInputs: Json | null | undefined,
    snapshotInputs: Record<string, string>
  ): Array<[string, string]> {
    const merged: Record<string, string> = { ...snapshotInputs };
    if (
      rawOrderInputs &&
      typeof rawOrderInputs === "object" &&
      !Array.isArray(rawOrderInputs)
    ) {
      for (const [k, v] of Object.entries(rawOrderInputs)) {
        if (typeof v === "string" && v.trim().length > 0 && !merged[k]) {
          merged[k] = v.trim();
        }
      }
    }
    return Object.entries(merged);
  }

  const vaultByOrderId = new Map<string, OrderDeliveryVaultEntry>(
    orders.map((order) => {
      const snapshot = parseProductSnapshot(order.product_snapshot);
      return [
        order.id,
        {
          orderCode: order.order_code,
          productName: snapshot.name,
          variantLabel: snapshot.variant_label,
          quantity: order.quantity,
          downloadUrl:
            order.status === "completed" ? snapshot.download_url : null,
          adminDeliveryNote: order.admin_delivery_note ?? null,
          serviceInputs: extractServiceInputPairs(
            order.service_inputs,
            snapshot.service_inputs
          ),
          keys: keysByOrderId.get(order.id) ?? [],
        },
      ];
    })
  );
  const allVaultEntries = Array.from(vaultByOrderId.values());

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
    {
      key: "awaiting_payment",
      label: "Đang chờ thanh toán",
      badgeCount: pendingDeposits.length,
    },
    { key: "processing", label: "Đang xử lý" },
    { key: "completed", label: "Đã giao key" },
    { key: "refunded", label: "Đã hoàn tiền" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">
            Đơn hàng &amp; Key đã mua
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Theo dõi trạng thái, sao chép hoặc tải trực tiếp toàn bộ License Key / Loader đã mua tại đây, báo lỗi hoặc mở Chat hỗ trợ.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <BulkOrderKeysDownloadButton entries={allVaultEntries} />
          <div className="rounded-xl border border-white/[0.08] bg-[var(--bg-secondary)] px-4 py-2.5 text-right">
            <p className="text-[11px] uppercase tracking-wider text-zinc-400">
              Số dư hiện tại
            </p>
            <p className="font-mono text-base font-bold text-[var(--accent-primary)] tabular-nums">
              {ctx.profile.balance.toLocaleString("vi-VN")} ₫
            </p>
          </div>
        </div>
      </div>

      <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] p-4 sm:p-5">
        <form
          method="GET"
          action="/orders"
          className="flex flex-col gap-3 sm:flex-row sm:items-center"
        >
          {activeFilter !== "all" && (
            <input type="hidden" name="status" value={activeFilter} />
          )}
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400"
              aria-hidden="true"
            />
            <input
              type="search"
              name="q"
              defaultValue={searchQuery}
              maxLength={64}
              aria-label="Tìm kiếm theo mã đơn hàng"
              placeholder="Tìm theo mã đơn hàng (VD: HLOI-20261128-...)"
              className="min-h-10 w-full rounded-xl border border-white/[0.08] bg-[var(--bg-primary)] pr-3 pl-9 font-mono text-xs text-[var(--text-primary)] placeholder:font-sans placeholder:text-zinc-500"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110"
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
          {filterChips.map((chip) => {
            const isActive =
              activeFilter === chip.key ||
              (chip.key === "processing" &&
                (activeFilter === "pending_approval" ||
                  activeFilter === "in_progress"));
            return (
              <Link
                key={chip.key}
                href={buildOrdersHref(chip.key, searchQuery, 1)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                  isActive
                    ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-white"
                    : "border-white/10 bg-[var(--bg-primary)] text-slate-300 hover:border-white/25"
                }`}
              >
                <span>{chip.label}</span>
                {typeof chip.badgeCount === "number" && chip.badgeCount > 0 && (
                  <span className="rounded-full bg-amber-500/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200 tabular-nums">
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
          className="space-y-3 rounded-2xl border border-amber-500/30 bg-amber-500/[0.06] p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <h2
                id="awaiting-payment-heading"
                className="text-sm font-bold text-amber-100"
              >
                Đang chờ thanh toán VietQR ({pendingDeposits.length})
              </h2>
            </div>
            <Link
              href="/deposit"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/30"
            >
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Mở trang Ví &amp; Quét QR</span>
            </Link>
          </div>

          {pendingDeposits.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4 text-xs text-slate-300">
              Hiện không có giao dịch nạp ví nào đang chờ chuyển khoản. Vào mục{" "}
              <Link href="/deposit" className="font-semibold text-[var(--accent-primary)] hover:underline">
                Nạp tiền VietQR
              </Link>{" "}
              để tạo mã thanh toán mới.
            </div>
          ) : (
            <ul className="grid gap-2.5 sm:grid-cols-2">
              {pendingDeposits.map((dep) => (
                <li
                  key={dep.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                        Đang chờ thanh toán
                      </span>
                      {dep.transfer_note && (
                        <span className="font-mono font-semibold text-violet-200">
                          {dep.transfer_note}
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-[11px] text-slate-400">
                      Mã yêu cầu: {dep.app_trans_id}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono text-sm font-bold text-amber-200 tabular-nums">
                      +{dep.amount.toLocaleString("vi-VN")} ₫
                    </p>
                    <Link
                      href="/deposit"
                      className="mt-1 inline-block text-[11px] font-semibold text-[var(--accent-primary)] hover:underline"
                    >
                      Thanh toán ngay →
                    </Link>
                  </div>
                </li>
              ))}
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
                ? "Thử xóa bộ lọc hoặc nhập lại mã đơn hàng để tra cứu."
                : "Khi bạn mua License Key tại cửa hàng, đơn hàng và mã kích hoạt sẽ hiển thị tập trung ngay tại đây."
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
                const reportHref = `/tickets?orderId=${encodeURIComponent(order.id)}&orderCode=${encodeURIComponent(order.order_code)}&intent=report_issue`;
                const supportHref = `/tickets?orderId=${encodeURIComponent(order.id)}&orderCode=${encodeURIComponent(order.order_code)}&intent=support`;
                const vaultEntry = vaultByOrderId.get(order.id);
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

                    {vaultEntry && <OrderInlineDeliveryPanel entry={vaultEntry} />}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-[11px] text-slate-400">
                      <time dateTime={order.created_at}>
                        {new Intl.DateTimeFormat("vi-VN", {
                          dateStyle: "short",
                          timeStyle: "short",
                          timeZone: "Asia/Ho_Chi_Minh",
                        }).format(new Date(order.created_at))}
                      </time>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={reportHref}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-amber-200 hover:border-amber-400/40"
                        >
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          <span>Báo lỗi</span>
                        </Link>
                        <Link
                          href={supportHref}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-cyan-200 hover:border-cyan-400/40"
                        >
                          <LifeBuoy className="h-3 w-3" aria-hidden="true" />
                          <span>Chat hỗ trợ</span>
                        </Link>
                        <Link
                          href={detailHref}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-2.5 py-1 font-semibold text-purple-100"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {order.status === "completed"
                              ? "Xem key"
                              : "Hóa đơn"}
                          </span>
                        </Link>
                      </div>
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
                    const reportHref = `/tickets?orderId=${encodeURIComponent(order.id)}&orderCode=${encodeURIComponent(order.order_code)}&intent=report_issue`;
                    const supportHref = `/tickets?orderId=${encodeURIComponent(order.id)}&orderCode=${encodeURIComponent(order.order_code)}&intent=support`;
                    const vaultEntry = vaultByOrderId.get(order.id);
                    const hasInlineDelivery = Boolean(
                      vaultEntry &&
                        (vaultEntry.keys.length > 0 ||
                          vaultEntry.downloadUrl ||
                          vaultEntry.adminDeliveryNote ||
                          vaultEntry.serviceInputs.length > 0)
                    );
                    return (
                      <Fragment key={order.id}>
                        <tr className="text-slate-200">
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
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <Link
                                href={reportHref}
                                className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs font-medium text-amber-200 transition hover:border-amber-400/45"
                              >
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                <span>Báo lỗi</span>
                              </Link>
                              <Link
                                href={supportHref}
                                className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs font-medium text-cyan-200 transition hover:border-cyan-400/45"
                              >
                                <LifeBuoy className="h-3 w-3" aria-hidden="true" />
                                <span>Chat hỗ trợ</span>
                              </Link>
                              <Link
                                href={detailHref}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-3 py-1.5 text-xs font-semibold text-purple-100 transition hover:bg-[var(--accent-primary)]/25"
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>
                                  {order.status === "completed"
                                    ? "Xem key & Hóa đơn"
                                    : "Xem hóa đơn"}
                                </span>
                              </Link>
                            </div>
                          </td>
                        </tr>
                        {hasInlineDelivery && vaultEntry && (
                          <tr className="border-t-0">
                            <td colSpan={7} className="pb-4 pt-1">
                              <OrderInlineDeliveryPanel entry={vaultEntry} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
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

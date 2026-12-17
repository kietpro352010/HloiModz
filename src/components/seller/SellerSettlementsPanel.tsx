"use client";

import {
  ArrowDownToLine,
  ArrowRight,
  BadgeCheck,
  Clock,
  Download,
  Search,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

export interface SellerSettlementOrderItem {
  id: string;
  orderCode: string;
  productName: string;
  quantity: number;
  totalAmount: number;
  fulfillmentMode: string;
  status: string;
  createdAt: string;
  completedAt: string | null;
  settlementStatus: "settled" | "pending_admin_review" | "not_applicable";
  settledAmount: number | null;
  settledAt: string | null;
  settlementNote: string | null;
}

interface SellerSettlementsPanelProps {
  orders: SellerSettlementOrderItem[];
  totalCompletedRevenue: number;
  settledPayoutTotal: number;
  pendingSettlementTotal: number;
  settledCount: number;
  pendingSettlementCount: number;
  settlementRatio: number | null;
  walletBalance: number;
  withdrawableCash: number;
  isOwnerInspecting?: boolean;
  sellerOrdersBaseHref?: string;
}

type SettlementFilter = "all" | "pending_admin" | "settled" | "actionable" | "refunded";

const PAGE_SIZE = 15;

function formatShortVnTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

function escapeCsvCell(raw: string | number): string {
  const str = String(raw);
  const formulaUnsafe = /^[\s]*[=+\-@\t\r]/.test(str);
  const safe = formulaUnsafe ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function getOrderStatusLabel(status: string): string {
  if (status === "completed") return "Hoàn tất";
  if (status === "in_progress") return "Đang xử lý";
  if (status === "pending_approval") return "Chờ giao tay";
  if (status === "refunded") return "Đã hoàn tiền";
  return status;
}

export function SellerSettlementsPanel({
  orders,
  totalCompletedRevenue,
  settledPayoutTotal,
  pendingSettlementTotal,
  settledCount,
  pendingSettlementCount,
  settlementRatio,
  walletBalance,
  withdrawableCash,
  isOwnerInspecting = false,
  sellerOrdersBaseHref = "/seller/orders",
}: SellerSettlementsPanelProps) {
  const [filter, setFilter] = useState<SettlementFilter>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((ord) => {
      if (filter === "pending_admin" && ord.settlementStatus !== "pending_admin_review") {
        return false;
      }
      if (filter === "settled" && ord.settlementStatus !== "settled") {
        return false;
      }
      if (
        filter === "actionable" &&
        ord.status !== "pending_approval" &&
        ord.status !== "in_progress"
      ) {
        return false;
      }
      if (filter === "refunded" && ord.status !== "refunded") {
        return false;
      }
      if (!q) return true;
      return (
        ord.orderCode.toLowerCase().includes(q) ||
        ord.productName.toLowerCase().includes(q) ||
        (ord.settlementNote ?? "").toLowerCase().includes(q)
      );
    });
  }, [orders, filter, search]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedOrders = filteredOrders.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const actionableCount = useMemo(
    () =>
      orders.filter(
        (o) => o.status === "pending_approval" || o.status === "in_progress"
      ).length,
    [orders]
  );
  const refundedCount = useMemo(
    () => orders.filter((o) => o.status === "refunded").length,
    [orders]
  );

  const handleExportCsv = () => {
    if (typeof document === "undefined" || filteredOrders.length === 0) return;
    const header = [
      "Ma don",
      "San pham",
      "So luong",
      "Gia tri don (VND)",
      "Hinh thuc",
      "Trang thai don",
      "Doi soat Admin",
      "So tien da cong (VND)",
      "Ghi chu doi soat",
      "Thoi gian",
    ];
    const rows = filteredOrders.map((o) => [
      o.orderCode,
      o.productName,
      o.quantity,
      o.totalAmount,
      o.fulfillmentMode === "auto" ? "Tu dong" : "Thu cong",
      getOrderStatusLabel(o.status),
      o.settlementStatus === "settled"
        ? "Da cong vi"
        : o.settlementStatus === "pending_admin_review"
          ? "Cho Admin cong"
          : "Chua ap dung",
      o.settlementStatus === "settled"
        ? (o.settledAmount ?? o.totalAmount)
        : 0,
      o.settlementNote ?? "",
      formatShortVnTime(o.settledAt ?? o.completedAt ?? o.createdAt),
    ]);
    const csvBody = [header, ...rows]
      .map((line) => line.map(escapeCsvCell).join(","))
      .join("\r\n");
    const blob = new Blob([`\uFEFF${csvBody}`], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    try {
      const a = document.createElement("a");
      a.href = url;
      a.download = `ketstore-seller-doi-soat-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 3000);
    }
  };

  const pills: ReadonlyArray<{ id: SettlementFilter; label: string; count: number }> = [
    { id: "all", label: "Tất cả", count: orders.length },
    { id: "pending_admin", label: "Chờ Admin cộng", count: pendingSettlementCount },
    { id: "settled", label: "Đã cộng ví", count: settledCount },
    { id: "actionable", label: "Chờ giao / Xử lý", count: actionableCount },
    { id: "refunded", label: "Đã hoàn tiền", count: refundedCount },
  ];

  const buildOrderHref = (orderCode: string) => {
    const sep = sellerOrdersBaseHref.includes("?") ? "&" : "?";
    return `${sellerOrdersBaseHref}${sep}q=${encodeURIComponent(orderCode)}`;
  };

  return (
    <div className="space-y-4">
      {/* Cashflow & Withdrawal Summary Strip */}
      <section className="vault-card rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3.5">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Tổng quan Thu nhập &amp; Rút tiền Seller
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Tiến độ quyết toán từ Admin:{" "}
              <strong className="font-mono text-slate-800">
                {settlementRatio !== null ? `${settlementRatio}%` : "—"}
              </strong>{" "}
              ({settledCount} đơn đã cộng · {pendingSettlementCount} đơn chờ xác nhận)
            </p>
          </div>

          {!isOwnerInspecting && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Link
                href="/deposit?tab=withdraw"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 font-semibold text-white transition hover:bg-emerald-500"
              >
                <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Rút tiền về Ngân hàng</span>
              </Link>
              <Link
                href="/transactions"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-medium text-slate-800 hover:border-blue-300"
              >
                <Wallet className="h-3.5 w-3.5 text-[#1447E6]" aria-hidden="true" />
                <span>Sổ cái ví</span>
              </Link>
            </div>
          )}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-[11px] text-slate-500">Tổng doanh thu hoàn tất</p>
            <p className="mt-1 font-mono text-base font-bold text-slate-900 tabular-nums">
              {totalCompletedRevenue.toLocaleString("vi-VN")} ₫
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-500/10 p-3.5">
            <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
              Đã được Admin cộng ví
            </p>
            <p className="mt-1 font-mono text-base font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
              +{settledPayoutTotal.toLocaleString("vi-VN")} ₫
            </p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-500/10 p-3.5">
            <p className="text-[11px] text-amber-800 dark:text-amber-300">
              Đang chờ Admin xác nhận
            </p>
            <p className="mt-1 font-mono text-base font-bold text-amber-800 dark:text-amber-300 tabular-nums">
              {pendingSettlementTotal.toLocaleString("vi-VN")} ₫
            </p>
          </div>
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 dark:border-blue-500/30 dark:bg-blue-950/25">
            <p className="text-[11px] text-[#1447E6] dark:text-blue-300">
              Khả dụng rút về Ngân hàng
            </p>
            <p className="mt-1 font-mono text-base font-bold text-[#1447E6] dark:text-blue-300 tabular-nums">
              {withdrawableCash.toLocaleString("vi-VN")} ₫
            </p>
            <p className="mt-0.5 font-mono text-[10px] text-slate-500 tabular-nums">
              Tổng số dư ví: {walletBalance.toLocaleString("vi-VN")} ₫
            </p>
          </div>
        </div>
      </section>

      {/* Filterable Settlement Ledger */}
      <section className="vault-card space-y-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Chi tiết Đối soát theo từng Đơn hàng ({filteredOrders.length})
            </h3>
            <p className="text-[11px] text-slate-500">
              Tra cứu trạng thái thanh toán từng đơn, ghi chú đối soát từ Admin và tải file CSV lưu trữ.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative w-full sm:w-56">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Tìm mã đơn hoặc tên sản phẩm đối soát"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm mã đơn / sản phẩm..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-slate-900 placeholder:text-slate-500"
              />
            </div>

            <button
              type="button"
              disabled={filteredOrders.length === 0}
              onClick={handleExportCsv}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-800 transition hover:border-blue-300 hover:text-[#1447E6] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Xuất CSV</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {pills.map((pill) => {
            const active = filter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setFilter(pill.id);
                  setPage(1);
                }}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition ${
                  active
                    ? "border-[#1447E6] bg-blue-50 text-[#1447E6]"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300"
                }`}
              >
                <span>{pill.label}</span>
                <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-slate-600">
                  {pill.count}
                </span>
              </button>
            );
          })}
        </div>

        {pagedOrders.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-slate-50 py-8 text-center text-xs text-slate-500">
            Không có đơn hàng nào khớp bộ lọc hiện tại.
          </p>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="grid gap-2.5 md:hidden">
              {pagedOrders.map((ord) => (
                <div
                  key={`mob-s-${ord.id}`}
                  className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-900">
                      {ord.orderCode}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {formatShortVnTime(ord.settledAt ?? ord.completedAt ?? ord.createdAt)}
                    </span>
                  </div>
                  <p className="text-slate-800">
                    {ord.productName} ×{ord.quantity}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2">
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {ord.totalAmount.toLocaleString("vi-VN")} ₫ ·{" "}
                      {getOrderStatusLabel(ord.status)}
                    </span>
                    {ord.settlementStatus === "settled" ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                        <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                        <span>
                          +{(ord.settledAmount ?? ord.totalAmount).toLocaleString("vi-VN")} ₫
                        </span>
                      </span>
                    ) : ord.settlementStatus === "pending_admin_review" ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        <span>Chờ Admin cộng</span>
                      </span>
                    ) : (
                      <Link
                        href={buildOrderHref(ord.orderCode)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1447E6] hover:underline"
                      >
                        <span>Mở đơn</span>
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                  {ord.settlementNote && (
                    <p className="text-[11px] text-slate-500">
                      Ghi chú Admin: {ord.settlementNote}
                    </p>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 uppercase text-slate-500">
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Mã đơn
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Sản phẩm
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Giá trị đơn
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Trạng thái đơn
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Đối soát Admin
                    </th>
                    <th scope="col" className="py-2 text-right font-medium">
                      Thời gian
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {pagedOrders.map((ord) => (
                    <tr key={ord.id} className="text-slate-800">
                      <td className="py-2.5 pr-4 font-mono font-semibold text-slate-900">
                        <Link
                          href={buildOrderHref(ord.orderCode)}
                          className="hover:text-[#1447E6] hover:underline"
                        >
                          {ord.orderCode}
                        </Link>
                      </td>
                      <td className="py-2.5 pr-4">
                        <p className="font-medium text-slate-900">
                          {ord.productName} ×{ord.quantity}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {ord.fulfillmentMode === "auto" ? "Tự động" : "Thủ công"}
                        </p>
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-slate-900 tabular-nums">
                        {ord.totalAmount.toLocaleString("vi-VN")} ₫
                      </td>
                      <td className="py-2.5 pr-4">
                        {getOrderStatusLabel(ord.status)}
                      </td>
                      <td className="py-2.5 pr-4">
                        {ord.settlementStatus === "settled" ? (
                          <div>
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                              Admin đã cộng +
                              {(ord.settledAmount ?? ord.totalAmount).toLocaleString("vi-VN")}{" "}
                              ₫
                            </span>
                            {ord.settlementNote && (
                              <p className="mt-0.5 max-w-xs truncate text-[10px] text-slate-500">
                                {ord.settlementNote}
                              </p>
                            )}
                          </div>
                        ) : ord.settlementStatus === "pending_admin_review" ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                            Chờ Admin xác nhận
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 text-right text-[11px] text-slate-500">
                        {formatShortVnTime(ord.settledAt ?? ord.completedAt ?? ord.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-xs text-slate-600">
                <span>
                  Trang {safePage} / {totalPages} ({filteredOrders.length} đơn)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 disabled:opacity-40"
                  >
                    Trước
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 disabled:opacity-40"
                  >
                    Sau
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

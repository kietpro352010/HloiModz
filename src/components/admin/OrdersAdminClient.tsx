"use client";

import {
  CheckCircle2,
  Copy,
  KeyRound,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  adminRefundOrderAction,
  inspectOrderKeysAction,
} from "@/app/admin/orders/actions";
import { PaginationBar } from "@/components/shared/PaginationBar";
import type { Order, OrderKeyRow } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE } from "@/lib/utils/pagination";

export interface AdminOrderListItem extends Order {
  buyerEmail: string;
  productName: string;
}

interface OrdersAdminClientProps {
  orders: AdminOrderListItem[];
  searchQuery: string;
  statusFilter: string;
  currentPage: number;
  totalPages: number;
  totalItems: number;
}

export function OrdersAdminClient({
  orders,
  searchQuery,
  statusFilter,
  currentPage,
  totalPages,
  totalItems,
}: OrdersAdminClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [searchInput, setSearchInput] = useState(searchQuery);
  const [statusSelect, setStatusSelect] = useState(statusFilter);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Inspect Keys Modal
  const [inspectOrder, setInspectOrder] = useState<AdminOrderListItem | null>(null);
  const [inspectedKeys, setInspectedKeys] = useState<OrderKeyRow[]>([]);
  const [inspectError, setInspectError] = useState<string | null>(null);

  // Refund Modal
  const [refundOrder, setRefundOrder] = useState<AdminOrderListItem | null>(null);
  const [refundReason, setRefundReason] = useState("");
  const [revokeKeys, setRevokeKeys] = useState(true);

  const pushFilters = (overrides?: { q?: string; status?: string }) => {
    const params = new URLSearchParams();
    const qVal = (overrides?.q ?? searchInput).trim();
    const stVal = overrides?.status ?? statusSelect;
    if (qVal) params.set("q", qVal);
    if (stVal) params.set("status", stVal);
    const qs = params.toString();
    router.push(qs ? `/admin/orders?${qs}` : "/admin/orders");
  };

  const handleInspectKeys = (order: AdminOrderListItem) => {
    setInspectOrder(order);
    setInspectedKeys([]);
    setInspectError(null);
    startTransition(async () => {
      const res = await inspectOrderKeysAction(order.id);
      if (!res.ok) {
        setInspectError(res.message ?? "Không thể tải key.");
      } else {
        setInspectedKeys(res.keys);
      }
    });
  };

  const handleRefundSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!refundOrder) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await adminRefundOrderAction({
        orderId: refundOrder.id,
        reason: refundReason,
        revokeKeys,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setRefundOrder(null);
        setRefundReason("");
        router.refresh();
      }
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#F8FAFC]">
          Quản lý Đơn hàng &amp; Hoàn tiền
        </h1>
        <p className="text-xs text-slate-400">
          Tra cứu mã đơn hàng, kiểm tra danh sách key đã xuất và hoàn tiền nguyên tử vào số dư ví.
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "error"
              ? "border-red-500/30 bg-red-500/10 text-red-200"
              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{feedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filter bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          pushFilters();
        }}
        className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-[#0F0B1A] p-4"
      >
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm theo mã đơn hàng (HLOI-...)..."
            className="w-full rounded-xl border border-white/10 bg-[#06060A] py-2 pr-3 pl-9 font-mono text-xs text-[#F8FAFC] placeholder:text-slate-500"
          />
        </div>

        <select
          aria-label="Lọc trạng thái đơn hàng"
          value={statusSelect}
          onChange={(e) => {
            setStatusSelect(e.target.value);
            pushFilters({ status: e.target.value });
          }}
          className="rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-xs text-[#F8FAFC]"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="completed">completed (Hoàn tất)</option>
          <option value="refunded">refunded (Đã hoàn tiền)</option>
        </select>

        <button
          type="submit"
          className="rounded-xl border border-[#A855F7]/40 bg-[#A855F7]/20 px-4 py-2 text-xs font-semibold text-white"
        >
          Lọc
        </button>

        {(searchQuery || statusFilter) && (
          <Link
            href="/admin/orders"
            onClick={() => {
              setSearchInput("");
              setStatusSelect("");
            }}
            className="rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-xs text-slate-300"
          >
            Đặt lại
          </Link>
        )}
      </form>

      <section className="rounded-2xl border border-white/10 bg-[#0F0B1A] p-4 sm:p-6">
        {orders.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">
            Không tìm thấy đơn hàng nào.
          </p>
        ) : (
          <>
            {/* Mobile cards */}
            <div className="space-y-3 md:hidden">
              {orders.map((order) => (
                <div
                  key={order.id}
                  className="space-y-2 rounded-xl border border-white/10 bg-[#06060A] p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#F8FAFC]">
                      {order.order_code}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] ${
                        order.status === "completed"
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          : "border-purple-500/30 bg-purple-500/10 text-purple-300"
                      }`}
                    >
                      {order.status === "completed" ? "Hoàn tất" : "Đã hoàn tiền"}
                    </span>
                  </div>
                  <p className="text-slate-200">
                    {order.productName} (x{order.quantity})
                  </p>
                  <p className="font-mono text-[11px] text-slate-400">
                    {order.buyerEmail} · {order.total_amount.toLocaleString("vi-VN")} ₫
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleInspectKeys(order)}
                      className="rounded-lg border border-white/10 px-2.5 py-1 text-slate-200"
                    >
                      Xem Key
                    </button>
                    {order.status === "completed" && (
                      <button
                        type="button"
                        onClick={() => {
                          setRefundOrder(order);
                          setRefundReason("");
                          setRevokeKeys(true);
                        }}
                        className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-amber-200"
                      >
                        Hoàn tiền
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 uppercase text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">Mã đơn</th>
                    <th className="py-2.5 pr-4 font-medium">Khách hàng</th>
                    <th className="py-2.5 pr-4 font-medium">Sản phẩm</th>
                    <th className="py-2.5 pr-4 font-medium">Tổng tiền</th>
                    <th className="py-2.5 pr-4 font-medium">Trạng thái</th>
                    <th className="py-2.5 text-right font-medium">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {orders.map((order) => (
                    <tr key={order.id} className="text-slate-200">
                      <td className="py-3 pr-4">
                        <div className="font-mono font-semibold text-[#F8FAFC]">
                          {order.order_code}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {new Intl.DateTimeFormat("vi-VN", {
                            dateStyle: "short",
                            timeStyle: "short",
                            timeZone: "Asia/Ho_Chi_Minh",
                          }).format(new Date(order.created_at))}
                        </div>
                      </td>
                      <td className="py-3 pr-4 font-mono text-[11px] text-slate-300">
                        {order.buyerEmail}
                      </td>
                      <td className="py-3 pr-4">
                        {order.productName}{" "}
                        <span className="font-mono text-slate-400">
                          (x{order.quantity})
                        </span>
                      </td>
                      <td className="py-3 pr-4 font-mono font-semibold text-[#c084fc] tabular-nums">
                        {order.total_amount.toLocaleString("vi-VN")} ₫
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
                            order.status === "completed"
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                              : "border-purple-500/30 bg-purple-500/10 text-purple-300"
                          }`}
                        >
                          {order.status === "completed" ? "Hoàn tất" : "Đã hoàn tiền"}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleInspectKeys(order)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#06060A] px-2.5 py-1.5 text-slate-200 hover:border-white/25"
                          >
                            <KeyRound className="h-3.5 w-3.5 text-[#A855F7]" />
                            <span>Xem Key</span>
                          </button>
                          {order.status === "completed" && (
                            <button
                              type="button"
                              onClick={() => {
                                setRefundOrder(order);
                                setRefundReason("");
                                setRevokeKeys(true);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-amber-200 hover:bg-amber-500/20"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Hoàn tiền</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <PaginationBar
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={totalItems}
          pageSize={DEFAULT_PAGE_SIZE}
          basePath="/admin/orders"
          queryParams={{
            q: searchQuery || undefined,
            status: statusFilter || undefined,
          }}
        />
      </section>

      {/* Inspect Order Keys Modal */}
      {inspectOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Chi tiết License Key đơn hàng"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#0F0B1A] p-6">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-[#F8FAFC]">
                License Key — {inspectOrder.order_code}
              </h2>
              <button
                type="button"
                onClick={() => setInspectOrder(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {inspectError ? (
              <p role="alert" className="text-xs text-red-300">
                {inspectError}
              </p>
            ) : isPending && inspectedKeys.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                Đang tải danh sách key...
              </p>
            ) : inspectedKeys.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                Không có key nào gắn với đơn hàng này.
              </p>
            ) : (
              <div className="space-y-2">
                {inspectedKeys.map((k) => (
                  <div
                    key={k.key_id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[#F8FAFC]">
                        {k.key_value}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Trạng thái: {k.status}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void navigator.clipboard?.writeText(k.key_value)
                      }
                      aria-label="Sao chép key"
                      className="rounded-lg border border-white/10 px-2 py-1 text-slate-300 hover:border-white/25"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Refund Modal */}
      {refundOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Hoàn tiền đơn hàng"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0F0B1A] p-6">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-[#F8FAFC]">
                Hoàn tiền đơn {refundOrder.order_code}
              </h2>
              <button
                type="button"
                onClick={() => setRefundOrder(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleRefundSubmit} className="space-y-4 text-xs">
              <div className="rounded-xl border border-white/10 bg-[#06060A] p-3">
                <p className="text-slate-300">
                  Khách hàng:{" "}
                  <span className="font-mono text-[#F8FAFC]">
                    {refundOrder.buyerEmail}
                  </span>
                </p>
                <p className="mt-1 text-slate-300">
                  Số tiền hoàn:{" "}
                  <span className="font-mono font-bold text-[#c084fc]">
                    {refundOrder.total_amount.toLocaleString("vi-VN")} ₫
                  </span>
                </p>
              </div>

              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  Lý do hoàn tiền (tối thiểu 5 ký tự)
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  maxLength={500}
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="Nhập lý do hoàn tiền rõ ràng..."
                  className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
                />
              </div>

              <label className="flex items-start gap-2 rounded-xl border border-white/10 bg-[#06060A] p-3 text-slate-200">
                <input
                  type="checkbox"
                  checked={revokeKeys}
                  onChange={(e) => setRevokeKeys(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  Thu hồi License Key của đơn này (chuyển trạng thái sang{" "}
                  <span className="font-mono text-red-300">revoked</span>)
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRefundOrder(null)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-slate-300"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-gradient-to-r from-[#A855F7] to-[#3B82F6] px-4 py-2 font-semibold text-white"
                >
                  {isPending ? "Đang hoàn tiền..." : "Xác nhận hoàn tiền"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

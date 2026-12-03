"use client";

import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  KeyRound,
  MessageSquare,
  RotateCcw,
  Search,
  Send,
  Zap,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  adminApproveManualOrderAction,
  adminRefundOrderAction,
  inspectOrderKeysAction,
} from "@/app/admin/orders/actions";
import { PaginationBar } from "@/components/shared/PaginationBar";
import type { Order, OrderKeyRow, OrderStatus } from "@/lib/supabase/types";
import { downloadUtf8Csv } from "@/lib/utils/admin-tools";
import { DEFAULT_PAGE_SIZE } from "@/lib/utils/pagination";
import { parseProductSnapshot } from "@/lib/validation/order";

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
  embedded?: boolean;
  basePath?: string;
}

const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; badgeClass: string }
> = {
  pending_approval: {
    label: "Chờ giao tay",
    badgeClass: "border-amber-500/35 bg-amber-500/15 text-amber-200",
  },
  in_progress: {
    label: "Đang xử lý",
    badgeClass: "border-cyan-500/35 bg-cyan-500/15 text-cyan-200",
  },
  completed: {
    label: "Hoàn tất",
    badgeClass: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  },
  refunded: {
    label: "Đã hoàn tiền",
    badgeClass: "border-purple-500/30 bg-purple-500/10 text-purple-300",
  },
};

function extractServiceInputEntries(order: AdminOrderListItem): [string, string][] {
  const raw = order.service_inputs;
  const record =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : parseProductSnapshot(order.product_snapshot).service_inputs;

  return Object.entries(record).filter(
    (entry): entry is [string, string] =>
      typeof entry[1] === "string" && entry[1].trim().length > 0
  );
}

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

export function OrdersAdminClient({
  orders,
  searchQuery,
  statusFilter,
  currentPage,
  totalPages,
  totalItems,
  embedded = false,
  basePath = "/admin/transactions",
}: OrdersAdminClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [searchInput, setSearchInput] = useState(searchQuery);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Inspect Keys Modal
  const [inspectOrder, setInspectOrder] = useState<AdminOrderListItem | null>(null);
  const [inspectedKeys, setInspectedKeys] = useState<OrderKeyRow[]>([]);
  const [inspectError, setInspectError] = useState<string | null>(null);

  // Deliver Manual Order Modal
  const [approveOrder, setApproveOrder] = useState<AdminOrderListItem | null>(null);
  const [approveRawKeys, setApproveRawKeys] = useState("");
  const [approveDeliveryNote, setApproveDeliveryNote] = useState("");

  // Refund Modal
  const [refundOrder, setRefundOrder] = useState<AdminOrderListItem | null>(null);
  const [refundReason, setRefundReason] = useState("");
  const [revokeKeys, setRevokeKeys] = useState(true);

  const handleCopy = (token: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedToken(token);
    setTimeout(() => {
      setCopiedToken((prev) => (prev === token ? null : prev));
    }, 1600);
  };

  const pushFilters = (overrides?: { q?: string; status?: string }) => {
    const params = new URLSearchParams();
    if (basePath === "/admin/transactions") {
      params.set("tab", "orders");
    }
    const qVal = (overrides?.q ?? searchInput).trim();
    const stVal = overrides?.status ?? statusFilter;
    if (qVal) params.set("q", qVal);
    if (stVal) params.set("status", stVal);
    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `${basePath}?${qs}` : basePath, { scroll: false });
    });
  };

  const handleInspectKeys = (order: AdminOrderListItem) => {
    setInspectOrder(order);
    setInspectedKeys([]);
    setInspectError(null);
    startTransition(async () => {
      const res = await inspectOrderKeysAction(order.id);
      if (!res.ok) {
        setInspectError(res.message ?? "Không thể tải key của đơn hàng.");
      } else {
        setInspectedKeys(res.keys);
      }
    });
  };

  const handleApproveSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!approveOrder) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await adminApproveManualOrderAction({
        orderId: approveOrder.id,
        rawKeys: approveRawKeys,
        deliveryNote: approveDeliveryNote,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setApproveOrder(null);
        setApproveRawKeys("");
        setApproveDeliveryNote("");
        router.refresh();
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
    <div className="space-y-4">
      {!embedded && (
        <div>
          <h1 className="text-2xl font-bold text-[#FAFAFA]">
            Lịch sử Đơn hàng
          </h1>
          <p className="text-xs text-slate-400">
            Đơn tự động tự trừ tiền &amp; giao key ngay; Admin chỉ cần giao đơn cần tay hoặc hoàn tiền khi cần.
          </p>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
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
            aria-label="Đóng thông báo"
            className="text-current opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {[
            { value: "", label: "Tất cả" },
            { value: "actionable", label: "Hàng thủ công" },
            { value: "completed", label: "Hoàn tất" },
            { value: "refunded", label: "Đã hoàn tiền" },
          ].map((pill) => {
            const active = statusFilter === pill.value;
            return (
              <button
                key={pill.value || "all"}
                type="button"
                disabled={isPending}
                onClick={() => pushFilters({ status: pill.value })}
                className={`rounded-lg border px-3 py-1.5 font-medium transition ${
                  active
                    ? "border-[#8B5CF6] bg-[#8B5CF6]/20 text-white"
                    : "border-white/10 bg-[#09090B] text-slate-300 hover:border-white/25"
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            pushFilters({ q: searchInput });
          }}
          className="flex flex-wrap items-center gap-2 text-xs"
        >
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Mã đơn HLOI-, @username..."
              className="w-56 rounded-lg border border-white/10 bg-[#09090B] py-1.5 pl-8 pr-3 text-[#FAFAFA] placeholder:text-slate-500"
            />
          </div>
          <button
            type="submit"
            disabled={isPending}
            className="rounded-lg border border-white/10 bg-[#09090B] px-3 py-1.5 font-medium text-slate-200 hover:border-white/25"
          >
            Lọc
          </button>
          <button
            type="button"
            disabled={orders.length === 0}
            onClick={() =>
              downloadUtf8Csv(
                "hloi-orders.csv",
                ["Mã đơn", "Khách hàng", "Sản phẩm", "Chế độ", "SL", "Tổng tiền", "Trạng thái", "Thời gian"],
                orders.map((o) => [
                  o.order_code,
                  o.buyerEmail,
                  o.productName,
                  o.fulfillment_mode === "auto" ? "Tự động" : "Cần tay",
                  o.quantity,
                  o.total_amount,
                  ORDER_STATUS_META[o.status].label,
                  o.created_at,
                ])
              )
            }
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1.5 text-slate-300 hover:border-white/25 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
        </form>
      </div>

      {/* Orders List */}
      {orders.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#09090B] py-10 text-center text-xs text-slate-400">
          Không có đơn hàng nào khớp bộ lọc.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 uppercase text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Mã đơn / Thời gian</th>
                <th className="py-2.5 pr-4 font-medium">Khách</th>
                <th className="py-2.5 pr-4 font-medium">Sản phẩm &amp; Ghi chú</th>
                <th className="py-2.5 pr-4 font-medium">Tổng tiền</th>
                <th className="py-2.5 pr-4 font-medium">Trạng thái</th>
                <th className="py-2.5 text-right font-medium">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {orders.map((order) => {
                const statusMeta = ORDER_STATUS_META[order.status];
                const isAuto = order.fulfillment_mode === "auto";
                const canDeliver =
                  order.fulfillment_mode === "manual" &&
                  (order.status === "pending_approval" ||
                    order.status === "in_progress");
                const canRefund = order.status !== "refunded";
                const serviceEntries = extractServiceInputEntries(order);

                return (
                  <tr key={order.id} className="text-slate-200">
                    <td className="py-3 pr-4 align-top">
                      <button
                        type="button"
                        onClick={() => handleCopy(`code-${order.id}`, order.order_code)}
                        className="inline-flex items-center gap-1 font-mono font-semibold text-[#FAFAFA] hover:text-[#c084fc]"
                      >
                        <span>{order.order_code}</span>
                        {copiedToken === `code-${order.id}` ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3 text-slate-500" />
                        )}
                      </button>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {formatShortVnTime(order.created_at)}
                      </p>
                    </td>

                    <td className="py-3 pr-4 align-top font-mono text-[11px] text-slate-300">
                      {order.buyerEmail}
                    </td>

                    <td className="max-w-sm py-3 pr-4 align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-white">
                          {order.productName}
                        </span>
                        <span className="font-mono text-slate-400">
                          ×{order.quantity}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            isAuto
                              ? "border-violet-500/35 bg-violet-500/15 text-violet-200"
                              : "border-amber-500/35 bg-amber-500/10 text-amber-200"
                          }`}
                        >
                          {isAuto ? (
                            <Zap className="h-2.5 w-2.5" />
                          ) : (
                            <Clock className="h-2.5 w-2.5" />
                          )}
                          <span>{isAuto ? "Tự động" : "Cần tay"}</span>
                        </span>
                      </div>

                      {serviceEntries.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {serviceEntries.map(([k, v]) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => handleCopy(`svc-${order.id}-${k}`, v)}
                              className="inline-flex items-center gap-1 rounded border border-white/10 bg-[#09090B] px-1.5 py-0.5 font-mono text-[10px] text-cyan-200 hover:border-cyan-400/50"
                            >
                              <span className="text-slate-400">{k}:</span>
                              <span>{v}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {order.customer_note && (
                        <p className="mt-1 flex items-start gap-1 text-[11px] text-blue-200">
                          <MessageSquare className="mt-0.5 h-3 w-3 shrink-0" />
                          <span>{order.customer_note}</span>
                        </p>
                      )}

                      {order.status === "refunded" && order.refund_reason && (
                        <p className="mt-1 text-[11px] text-purple-300">
                          Lý do hoàn: {order.refund_reason}
                        </p>
                      )}
                    </td>

                    <td className="py-3 pr-4 align-top font-mono font-semibold text-[#c084fc] tabular-nums">
                      {order.total_amount.toLocaleString("vi-VN")} ₫
                    </td>

                    <td className="py-3 pr-4 align-top">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                    </td>

                    <td className="py-3 text-right align-top">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {canDeliver && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => {
                              setFeedback(null);
                              setApproveOrder(order);
                              setApproveRawKeys("");
                              setApproveDeliveryNote("");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#8B5CF6] px-2.5 py-1.5 font-semibold text-white hover:brightness-110 disabled:opacity-50"
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>Giao đơn</span>
                          </button>
                        )}
                        {order.status === "completed" && (
                          <button
                            type="button"
                            onClick={() => handleInspectKeys(order)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1.5 text-slate-200 hover:border-white/25"
                          >
                            <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                            <span>Chi tiết / Key</span>
                          </button>
                        )}
                        {canRefund && (
                          <button
                            type="button"
                            onClick={() => {
                              setRefundOrder(order);
                              setRefundReason("");
                              setRevokeKeys(order.status === "completed");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 py-1.5 text-red-200 hover:bg-red-500/20"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Hoàn tiền</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <PaginationBar
        currentPage={currentPage}
        totalPages={totalPages}
        totalItems={totalItems}
        pageSize={DEFAULT_PAGE_SIZE}
        basePath={basePath}
        queryParams={{
          tab: basePath === "/admin/transactions" ? "orders" : undefined,
          q: searchQuery || undefined,
          status: statusFilter || undefined,
        }}
      />

      {/* Inspect Keys & Delivery Detail Modal */}
      {inspectOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Chi tiết key đã giao"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-white/15 bg-[#121217] p-5 text-xs">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h3 className="text-base font-bold text-[#FAFAFA]">
                  Chi tiết đơn {inspectOrder.order_code}
                </h3>
                <p className="text-slate-400">
                  {inspectOrder.buyerEmail} · {inspectOrder.productName} (×{inspectOrder.quantity})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectOrder(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {inspectOrder.admin_delivery_note && (
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-emerald-100">
                <p className="font-semibold">Lời nhắn bàn giao:</p>
                <p className="mt-1 whitespace-pre-wrap">{inspectOrder.admin_delivery_note}</p>
              </div>
            )}

            {inspectError ? (
              <p className="text-red-300">{inspectError}</p>
            ) : inspectedKeys.length === 0 ? (
              <p className="rounded-xl border border-white/10 bg-[#09090B] p-4 text-center text-slate-400">
                Đơn hàng này không kèm dòng License Key (đơn dịch vụ / giao qua lời nhắn).
              </p>
            ) : (
              <div className="max-h-64 space-y-2 overflow-y-auto rounded-xl border border-white/10 bg-[#09090B] p-3 font-mono">
                {inspectedKeys.map((k, idx) => (
                  <div
                    key={k.key_id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-[#121217] px-3 py-2"
                  >
                    <span className="break-all text-emerald-300">
                      {idx + 1}. {k.key_value}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(`k-${k.key_id}`, k.key_value)}
                      className="shrink-0 rounded border border-white/10 px-2 py-0.5 text-[10px] text-slate-300"
                    >
                      {copiedToken === `k-${k.key_id}` ? "Đã chép" : "Copy"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Deliver Manual Order Modal */}
      {approveOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Giao đơn hàng cần tay"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-[#121217] p-5 text-xs">
            <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#FAFAFA]">
                Giao đơn {approveOrder.order_code}
              </h3>
              <button
                type="button"
                onClick={() => setApproveOrder(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleApproveSubmit} className="space-y-3.5">
              <div className="space-y-1 rounded-xl border border-white/10 bg-[#09090B] p-3">
                <p>
                  <span className="text-slate-400">Khách:</span>{" "}
                  <span className="font-mono text-white">{approveOrder.buyerEmail}</span>
                </p>
                <p>
                  <span className="text-slate-400">Sản phẩm:</span>{" "}
                  <strong className="text-white">
                    {approveOrder.productName} (×{approveOrder.quantity})
                  </strong>
                </p>
                {extractServiceInputEntries(approveOrder).map(([k, v]) => (
                  <p key={k} className="font-mono text-cyan-200">
                    {k}: {v}
                  </p>
                ))}
                {approveOrder.customer_note && (
                  <p className="text-blue-200">Ghi chú khách: {approveOrder.customer_note}</p>
                )}
              </div>

              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  Key / Tài khoản bàn giao (mỗi dòng 1 mã — tùy chọn)
                </label>
                <textarea
                  rows={3}
                  value={approveRawKeys}
                  onChange={(e) => setApproveRawKeys(e.target.value)}
                  placeholder="Dán Key hoặc thông tin tài khoản tại đây (bỏ trống nếu là dịch vụ)..."
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-medium text-slate-200">
                  Lời nhắn / Kết quả gửi khách
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "Đã xử lý xong đơn hàng, cảm ơn bạn đã ủng hộ!",
                    "Đã gửi Key kèm hướng dẫn kích hoạt, vui lòng kiểm tra.",
                  ].map((tpl) => (
                    <button
                      key={tpl}
                      type="button"
                      onClick={() => setApproveDeliveryNote(tpl)}
                      className="rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1 text-[11px] text-slate-300 hover:border-[#8B5CF6]/50"
                    >
                      + {tpl.slice(0, 38)}...
                    </button>
                  ))}
                </div>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={approveDeliveryNote}
                  onChange={(e) => setApproveDeliveryNote(e.target.value)}
                  placeholder="Nhập hướng dẫn hoặc ghi chú kết quả..."
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setApproveOrder(null)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-slate-300"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#8B5CF6] px-4 py-2 font-semibold text-white hover:brightness-110 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{isPending ? "Đang giao..." : "Xác nhận giao đơn"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Refund Order Modal */}
      {refundOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Hoàn tiền đơn hàng"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121217] p-5 text-xs">
            <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#FAFAFA]">
                Hoàn tiền đơn {refundOrder.order_code}
              </h3>
              <button
                type="button"
                onClick={() => setRefundOrder(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleRefundSubmit} className="space-y-3">
              <p className="rounded-xl border border-white/10 bg-[#09090B] p-3 text-slate-300">
                Hoàn lại{" "}
                <strong className="font-mono text-emerald-300">
                  +{refundOrder.total_amount.toLocaleString("vi-VN")} ₫
                </strong>{" "}
                vào ví của <span className="font-mono">{refundOrder.buyerEmail}</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  "Tạm hết hàng, hoàn tiền 100% về ví khách.",
                  "Lỗi kỹ thuật / khách yêu cầu hoàn đơn.",
                ].map((tpl) => (
                  <button
                    key={tpl}
                    type="button"
                    onClick={() => setRefundReason(tpl)}
                    className="rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1 text-[11px] text-slate-300 hover:border-amber-400/50"
                  >
                    + {tpl.slice(0, 36)}...
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                required
                minLength={5}
                maxLength={500}
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Nhập lý do hoàn tiền (tối thiểu 5 ký tự)..."
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
              />
              {refundOrder.status === "completed" && (
                <label className="flex items-center gap-2 text-slate-200">
                  <input
                    type="checkbox"
                    checked={revokeKeys}
                    onChange={(e) => setRevokeKeys(e.target.checked)}
                  />
                  <span>Thu hồi key đã giao (ẩn key khỏi khách)</span>
                </label>
              )}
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
                  className="rounded-xl bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                >
                  {isPending ? "Đang hoàn..." : "Xác nhận hoàn tiền"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

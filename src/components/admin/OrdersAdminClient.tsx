"use client";

import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  KeyRound,
  Layers,
  LifeBuoy,
  MessageSquare,
  Play,
  RotateCcw,
  Search,
  Send,
  User,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  adminApproveManualOrderAction,
  adminRefundOrderAction,
  adminStartOrderProcessingAction,
  getAdminOrderDetailAction,
  inspectOrderKeysAction,
  type AdminOrderDetailSnapshot,
} from "@/app/admin/orders/actions";
import { PaginationBar } from "@/components/shared/PaginationBar";
import type { Order, OrderKeyRow, OrderStatus } from "@/lib/supabase/types";
import { downloadUtf8Csv } from "@/lib/utils/admin-tools";
import { DEFAULT_PAGE_SIZE } from "@/lib/utils/pagination";
import { parseProductSnapshot } from "@/lib/validation/order";
import { WALLET_TRANSACTION_TYPE_LABELS } from "@/lib/validation/payment";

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

const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; badgeClass: string }
> = {
  pending_approval: {
    label: "Chờ Admin duyệt",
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

function formatShortVnTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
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
}: OrdersAdminClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [searchInput, setSearchInput] = useState(searchQuery);
  const [statusSelect, setStatusSelect] = useState(statusFilter);
  const [copiedOrderCode, setCopiedOrderCode] = useState<string | null>(null);
  const [copiedServiceKey, setCopiedServiceKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const handleCopyOrderCode = (orderCode: string) => {
    void navigator.clipboard?.writeText(orderCode);
    setCopiedOrderCode(orderCode);
    setTimeout(() => {
      setCopiedOrderCode((prev) => (prev === orderCode ? null : prev));
    }, 1800);
  };

  const handleCopyServiceValue = (tokenId: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedServiceKey(tokenId);
    setTimeout(() => {
      setCopiedServiceKey((prev) => (prev === tokenId ? null : prev));
    }, 1800);
  };

  const handleStartProcessing = (orderId: string) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await adminStartOrderProcessingAction(orderId);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  // Inspect Keys Modal
  const [inspectOrder, setInspectOrder] = useState<AdminOrderListItem | null>(null);
  const [inspectedKeys, setInspectedKeys] = useState<OrderKeyRow[]>([]);
  const [inspectError, setInspectError] = useState<string | null>(null);

  // Full Order Detail Modal (v9.0)
  const [detailOrderItem, setDetailOrderItem] =
    useState<AdminOrderListItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailSnapshot, setDetailSnapshot] =
    useState<AdminOrderDetailSnapshot | null>(null);

  // Approve Manual Order Modal
  const [approveOrder, setApproveOrder] = useState<AdminOrderListItem | null>(
    null
  );
  const [approveRawKeys, setApproveRawKeys] = useState("");
  const [approveDeliveryNote, setApproveDeliveryNote] = useState("");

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
    startTransition(() => {
      router.push(qs ? `/admin/orders?${qs}` : "/admin/orders", {
        scroll: false,
      });
    });
  };

  const openApproveModal = (order: AdminOrderListItem) => {
    setFeedback(null);
    setApproveOrder(order);
    setApproveRawKeys("");
    setApproveDeliveryNote("");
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

  const openOrderDetailModal = async (order: AdminOrderListItem) => {
    setDetailOrderItem(order);
    setDetailSnapshot(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const res = await getAdminOrderDetailAction(order.id);
      if (!res.ok || !res.detail) {
        setDetailError(res.message ?? "Không thể tải chi tiết đơn hàng.");
      } else {
        setDetailSnapshot(res.detail);
      }
    } catch {
      setDetailError("Lỗi kết nối khi tải chi tiết đơn hàng.");
    } finally {
      setDetailLoading(false);
    }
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
        <h1 className="text-2xl font-bold text-[#FAFAFA]">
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

      {/* Quick Status Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { value: "", label: "Tất cả" },
          { value: "actionable", label: "Cần xử lý" },
          { value: "pending_approval", label: "Chờ Admin duyệt" },
          { value: "in_progress", label: "Đang xử lý" },
          { value: "completed", label: "Hoàn tất" },
          { value: "refunded", label: "Đã hoàn tiền" },
        ].map((tab) => {
          const active = statusSelect === tab.value;
          return (
            <button
              key={tab.value || "all"}
              type="button"
              onClick={() => {
                setStatusSelect(tab.value);
                pushFilters({ status: tab.value });
              }}
              className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? "border-[#8B5CF6] bg-[#8B5CF6]/20 text-white"
                  : "border-white/10 bg-[#121217] text-slate-300 hover:border-white/25"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Filter bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          pushFilters();
        }}
        className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-[#121217] p-4"
      >
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm theo mã đơn (HLOI-...), email khách hoặc ghi chú..."
            className="w-full rounded-xl border border-white/10 bg-[#09090B] py-2 pr-3 pl-9 font-mono text-xs text-[#FAFAFA] placeholder:text-slate-500"
          />
        </div>

        <select
          aria-label="Lọc trạng thái đơn hàng"
          value={statusSelect}
          onChange={(e) => {
            setStatusSelect(e.target.value);
            pushFilters({ status: e.target.value });
          }}
          className="rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs text-[#FAFAFA]"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="actionable">Cần xử lý (Chờ duyệt + Đang xử lý)</option>
          <option value="pending_approval">Chờ Admin duyệt</option>
          <option value="in_progress">Đang xử lý</option>
          <option value="completed">Hoàn tất</option>
          <option value="refunded">Đã hoàn tiền</option>
        </select>

        <button
          type="submit"
          className="rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/20 px-4 py-2 text-xs font-semibold text-white"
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
            className="rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs text-slate-300"
          >
            Đặt lại
          </Link>
        )}

        <button
          type="button"
          disabled={orders.length === 0}
          onClick={() =>
            downloadUtf8Csv(
              `hloi-orders-page-${currentPage}.csv`,
              [
                "Ma don",
                "Khach hang",
                "San pham",
                "Hinh thuc",
                "So luong",
                "Tong tien (VND)",
                "Trang thai",
                "Ghi chu khach",
                "Thoi gian tao",
              ],
              orders.map((o) => [
                o.order_code,
                o.buyerEmail,
                o.productName,
                o.fulfillment_mode === "manual" ? "Duyet tay" : "Tu dong",
                o.quantity,
                o.total_amount,
                ORDER_STATUS_META[o.status].label,
                o.customer_note ?? "",
                o.created_at,
              ])
            )
          }
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-white/25 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Download className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          <span>Xuất CSV</span>
        </button>
      </form>

      <section className="rounded-2xl border border-white/10 bg-[#121217] p-4 sm:p-6">
        {orders.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">
            Không tìm thấy đơn hàng nào.
          </p>
        ) : (
          <>
            {/* Mobile cards */}
            <div className="space-y-3 md:hidden">
              {orders.map((order) => {
                const statusMeta = ORDER_STATUS_META[order.status];
                const isActionableManual =
                  order.status === "pending_approval" ||
                  order.status === "in_progress";
                const serviceEntries = extractServiceInputEntries(order);
                const slaText = formatShortVnTime(order.sla_deadline_at);
                return (
                  <div
                    key={order.id}
                    className="space-y-2 rounded-xl border border-white/10 bg-[#09090B] p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="truncate font-mono font-semibold text-[#FAFAFA]">
                          {order.order_code}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyOrderCode(order.order_code)}
                          aria-label={`Sao chép mã đơn ${order.order_code}`}
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/10 bg-[#121217] text-slate-300 hover:border-[#8B5CF6]/50"
                        >
                          {copiedOrderCode === order.order_code ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-slate-200">
                        {order.productName} (x{order.quantity})
                      </p>
                      {order.fulfillment_mode === "manual" && (
                        <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200">
                          Duyệt tay
                        </span>
                      )}
                      {order.is_preorder && (
                        <span className="rounded-full border border-fuchsia-500/35 bg-fuchsia-500/15 px-2 py-0.5 text-[10px] text-fuchsia-200">
                          Đặt trước
                        </span>
                      )}
                      {order.batch_code && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-[10px] text-indigo-200">
                          <Layers className="h-2.5 w-2.5" />
                          {order.batch_code}
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-[11px] text-slate-400">
                      {order.buyerEmail} ·{" "}
                      {order.total_amount.toLocaleString("vi-VN")} ₫
                    </p>
                    {slaText && (
                      <p className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/25 bg-cyan-500/10 px-2 py-1 font-mono text-[11px] text-cyan-200">
                        <Clock className="h-3 w-3 shrink-0" />
                        <span>Hạn SLA: {slaText}</span>
                      </p>
                    )}
                    {serviceEntries.length > 0 && (
                      <div className="space-y-1 rounded-lg border border-purple-500/25 bg-purple-500/10 p-2 text-[11px] text-purple-100">
                        <p className="font-semibold text-purple-200">
                          Thông tin dịch vụ khách gửi:
                        </p>
                        {serviceEntries.map(([fieldKey, fieldVal]) => {
                          const tokenId = `m-${order.id}-${fieldKey}`;
                          return (
                            <div
                              key={fieldKey}
                              className="flex items-center justify-between gap-2"
                            >
                              <span className="truncate font-mono">
                                <span className="text-purple-300">{fieldKey}:</span>{" "}
                                {fieldVal}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyServiceValue(tokenId, fieldVal)}
                                aria-label={`Sao chép ${fieldKey}`}
                                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-purple-400/30 bg-[#09090B] text-purple-200"
                              >
                                {copiedServiceKey === tokenId ? (
                                  <Check className="h-2.5 w-2.5 text-emerald-400" />
                                ) : (
                                  <Copy className="h-2.5 w-2.5" />
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {order.customer_note && (
                      <p className="rounded-lg border border-blue-500/25 bg-blue-500/10 px-2.5 py-1.5 text-[11px] text-blue-100">
                        <span className="font-semibold">Ghi chú khách:</span>{" "}
                        {order.customer_note}
                      </p>
                    )}
                    {order.admin_delivery_note && (
                      <p className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-100">
                        <span className="font-semibold">Bàn giao:</span>{" "}
                        {order.admin_delivery_note}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void openOrderDetailModal(order)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#121217] px-2.5 py-1 text-slate-200 hover:border-[#8B5CF6]/50"
                      >
                        <Eye className="h-3 w-3 text-[#c084fc]" />
                        <span>Chi tiết</span>
                      </button>
                      {order.status === "pending_approval" && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleStartProcessing(order.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 font-medium text-cyan-200 disabled:opacity-50"
                        >
                          <Play className="h-3 w-3" />
                          <span>Bắt đầu xử lý</span>
                        </button>
                      )}
                      {isActionableManual && (
                        <>
                          <button
                            type="button"
                            onClick={() => openApproveModal(order)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-2.5 py-1 font-semibold text-white"
                          >
                            <Send className="h-3 w-3" />
                            <span>Duyệt &amp; Giao kết quả</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRefundOrder(order);
                              setRefundReason("");
                              setRevokeKeys(false);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 py-1 text-red-200"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Từ chối &amp; Hoàn tiền</span>
                          </button>
                        </>
                      )}
                      {!isActionableManual && (
                        <button
                          type="button"
                          onClick={() => handleInspectKeys(order)}
                          className="rounded-lg border border-white/10 px-2.5 py-1 text-slate-200"
                        >
                          Xem Key
                        </button>
                      )}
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
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 uppercase text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">Mã đơn</th>
                    <th className="py-2.5 pr-4 font-medium">Khách hàng</th>
                    <th className="py-2.5 pr-4 font-medium">
                      Sản phẩm &amp; Ghi chú
                    </th>
                    <th className="py-2.5 pr-4 font-medium">Tổng tiền</th>
                    <th className="py-2.5 pr-4 font-medium">Trạng thái</th>
                    <th className="py-2.5 text-right font-medium">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {orders.map((order) => {
                    const statusMeta = ORDER_STATUS_META[order.status];
                    const isActionableManual =
                      order.status === "pending_approval" ||
                      order.status === "in_progress";
                    const serviceEntries = extractServiceInputEntries(order);
                    const slaText = formatShortVnTime(order.sla_deadline_at);
                    return (
                      <tr key={order.id} className="text-slate-200">
                        <td className="py-3 pr-4 align-top">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-semibold text-[#FAFAFA]">
                              {order.order_code}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyOrderCode(order.order_code)
                              }
                              aria-label={`Sao chép mã đơn ${order.order_code}`}
                              className="inline-flex h-5 w-5 items-center justify-center rounded border border-white/10 bg-[#09090B] text-slate-300 hover:border-[#8B5CF6]/50"
                            >
                              {copiedOrderCode === order.order_code ? (
                                <Check className="h-3 w-3 text-emerald-400" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                          {order.batch_code && (
                            <div className="mt-1 inline-flex items-center gap-1 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-[10px] text-indigo-200">
                              <Layers className="h-2.5 w-2.5" />
                              <span>{order.batch_code}</span>
                            </div>
                          )}
                          <div className="mt-0.5 text-[11px] text-slate-400">
                            {new Intl.DateTimeFormat("vi-VN", {
                              dateStyle: "short",
                              timeStyle: "short",
                              timeZone: "Asia/Ho_Chi_Minh",
                            }).format(new Date(order.created_at))}
                          </div>
                        </td>
                        <td className="py-3 pr-4 align-top font-mono text-[11px] text-slate-300">
                          {order.buyerEmail}
                        </td>
                        <td className="max-w-xs py-3 pr-4 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span>{order.productName}</span>
                            <span className="font-mono text-slate-400">
                              (x{order.quantity})
                            </span>
                            {order.fulfillment_mode === "manual" && (
                              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200">
                                Duyệt tay
                              </span>
                            )}
                            {order.is_preorder && (
                              <span className="rounded-full border border-fuchsia-500/35 bg-fuchsia-500/15 px-2 py-0.5 text-[10px] text-fuchsia-200">
                                Đặt trước
                              </span>
                            )}
                          </div>
                          {slaText && (
                            <p className="mt-1 inline-flex items-center gap-1 rounded border border-cyan-500/25 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200">
                              <Clock className="h-2.5 w-2.5 shrink-0" />
                              <span>SLA: {slaText}</span>
                            </p>
                          )}
                          {serviceEntries.length > 0 && (
                            <div className="mt-1.5 space-y-1 rounded-lg border border-purple-500/25 bg-purple-500/10 p-2 text-[11px] text-purple-100">
                              <p className="font-semibold text-purple-200">
                                Thông tin dịch vụ:
                              </p>
                              {serviceEntries.map(([fieldKey, fieldVal]) => {
                                const tokenId = `d-${order.id}-${fieldKey}`;
                                return (
                                  <div
                                    key={fieldKey}
                                    className="flex items-center justify-between gap-2"
                                  >
                                    <span className="truncate font-mono">
                                      <span className="text-purple-300">{fieldKey}:</span>{" "}
                                      {fieldVal}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleCopyServiceValue(tokenId, fieldVal)}
                                      aria-label={`Sao chép ${fieldKey}`}
                                      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border border-purple-400/30 bg-[#09090B] text-purple-200"
                                    >
                                      {copiedServiceKey === tokenId ? (
                                        <Check className="h-2.5 w-2.5 text-emerald-400" />
                                      ) : (
                                        <Copy className="h-2.5 w-2.5" />
                                      )}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                          {order.customer_note && (
                            <p className="mt-1.5 flex items-start gap-1 rounded-lg border border-blue-500/20 bg-blue-500/10 px-2 py-1 text-[11px] text-blue-100">
                              <MessageSquare className="mt-0.5 h-3 w-3 shrink-0 text-blue-300" />
                              <span>
                                <strong className="font-medium">Khách:</strong>{" "}
                                {order.customer_note}
                              </span>
                            </p>
                          )}
                          {order.admin_delivery_note && (
                            <p className="mt-1 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-100">
                              <strong className="font-medium">Bàn giao:</strong>{" "}
                              {order.admin_delivery_note}
                            </p>
                          )}
                        </td>
                        <td className="py-3 pr-4 align-top font-mono font-semibold text-[#c084fc] tabular-nums">
                          {order.total_amount.toLocaleString("vi-VN")} ₫
                        </td>
                        <td className="py-3 pr-4 align-top">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] ${statusMeta.badgeClass}`}
                          >
                            {isActionableManual && (
                              <Clock className="h-3 w-3" />
                            )}
                            <span>{statusMeta.label}</span>
                          </span>
                        </td>
                        <td className="py-3 text-right align-top">
                          <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void openOrderDetailModal(order)}
                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1.5 text-slate-200 hover:border-[#8B5CF6]/50"
                            >
                              <Eye className="h-3.5 w-3.5 text-[#c084fc]" />
                              <span>Chi tiết</span>
                            </button>
                            {order.status === "pending_approval" && (
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleStartProcessing(order.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1.5 font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
                              >
                                <Play className="h-3.5 w-3.5" />
                                <span>Bắt đầu xử lý</span>
                              </button>
                            )}
                            {isActionableManual && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openApproveModal(order)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-2.5 py-1.5 font-semibold text-white hover:opacity-95"
                                >
                                  <Send className="h-3.5 w-3.5" />
                                  <span>Duyệt &amp; Giao kết quả</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRefundOrder(order);
                                    setRefundReason("");
                                    setRevokeKeys(false);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 py-1.5 text-red-200 hover:bg-red-500/20"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  <span>Từ chối &amp; Hoàn tiền</span>
                                </button>
                              </>
                            )}
                            {!isActionableManual && (
                              <button
                                type="button"
                                onClick={() => handleInspectKeys(order)}
                                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1.5 text-slate-200 hover:border-white/25"
                              >
                                <KeyRound className="h-3.5 w-3.5 text-[#8B5CF6]" />
                                <span>Xem Key</span>
                              </button>
                            )}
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
                    );
                  })}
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
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#121217] p-6">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-[#FAFAFA]">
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
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[#FAFAFA]">
                        {k.key_value}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Trạng thái:{" "}
                        {k.status === "sold"
                          ? "Đã giao"
                          : k.status === "available"
                            ? "Trong kho"
                            : "Đã thu hồi"}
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

      {/* Approve Manual Order Modal */}
      {approveOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Duyệt đơn hàng thủ công"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-[#121217] p-6">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-[#FAFAFA]">
                Duyệt &amp; Giao đơn {approveOrder.order_code}
              </h2>
              <button
                type="button"
                onClick={() => setApproveOrder(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleApproveSubmit} className="space-y-4 text-xs">
              <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#09090B] p-3">
                <p className="text-slate-300">
                  Khách hàng:{" "}
                  <span className="font-mono text-[#FAFAFA]">
                    {approveOrder.buyerEmail}
                  </span>
                </p>
                <p className="text-slate-300">
                  Sản phẩm:{" "}
                  <span className="font-semibold text-[#FAFAFA]">
                    {approveOrder.productName} (x{approveOrder.quantity})
                  </span>
                </p>
                <p className="text-slate-300">
                  Tổng thanh toán:{" "}
                  <span className="font-mono font-bold text-[#c084fc]">
                    {approveOrder.total_amount.toLocaleString("vi-VN")} ₫
                  </span>
                </p>
                {approveOrder.customer_note && (
                  <div className="mt-2 rounded-lg border border-blue-500/30 bg-blue-500/10 p-2.5 text-blue-100">
                    <p className="font-semibold text-blue-200">
                      Ghi chú từ khách hàng:
                    </p>
                    <p className="mt-0.5 whitespace-pre-wrap">
                      {approveOrder.customer_note}
                    </p>
                  </div>
                )}
                {extractServiceInputEntries(approveOrder).length > 0 && (
                  <div className="mt-2 space-y-1 rounded-lg border border-purple-500/30 bg-purple-500/10 p-2.5 text-purple-100">
                    <p className="font-semibold text-purple-200">
                      Thông tin dịch vụ khách gửi:
                    </p>
                    {extractServiceInputEntries(approveOrder).map(
                      ([fieldKey, fieldVal]) => (
                        <p key={fieldKey} className="font-mono text-[11px]">
                          <span className="text-purple-300">{fieldKey}:</span>{" "}
                          {fieldVal}
                        </p>
                      )
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  Danh sách License Key bàn giao (mỗi dòng 1 key)
                </label>
                <textarea
                  rows={4}
                  value={approveRawKeys}
                  onChange={(e) => setApproveRawKeys(e.target.value)}
                  placeholder={
                    "Dán key mới tại đây (mỗi dòng 1 key)...\nNếu bỏ trống, hệ thống sẽ tự rút từ kho key hoặc giao bằng ghi chú bàn giao bên dưới."
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-medium text-slate-200">
                  Ghi chú bàn giao cho khách hàng
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "Đã kiểm tra và bàn giao đầy đủ key/thông tin kích hoạt!",
                    "Đã hoàn tất xử lý gói dịch vụ theo yêu cầu của bạn.",
                    "Đã cấp key chính hãng, vui lòng xem hướng dẫn sử dụng kèm theo.",
                  ].map((tpl) => (
                    <button
                      key={tpl}
                      type="button"
                      onClick={() => setApproveDeliveryNote(tpl)}
                      className="rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1 text-left text-[11px] text-slate-300 hover:border-[#8B5CF6]/50 hover:text-white"
                    >
                      + {tpl.slice(0, 42)}...
                    </button>
                  ))}
                </div>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={approveDeliveryNote}
                  onChange={(e) => setApproveDeliveryNote(e.target.value)}
                  placeholder="VD: Đã kích hoạt VIP cho UID của bạn, hoặc hướng dẫn sử dụng chi tiết..."
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
                <p className="text-[11px] text-slate-400">
                  Cần nhập ít nhất 1 License Key, sẵn key trong kho hoặc ghi chú
                  bàn giao.
                </p>
              </div>

              <div className="flex justify-end gap-2 border-t border-white/10 pt-3">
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
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-4 py-2 font-semibold text-white disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>
                    {isPending ? "Đang duyệt..." : "Xác nhận duyệt & giao đơn"}
                  </span>
                </button>
              </div>
            </form>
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
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121217] p-6">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-[#FAFAFA]">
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
              <div className="rounded-xl border border-white/10 bg-[#09090B] p-3">
                <p className="text-slate-300">
                  Khách hàng:{" "}
                  <span className="font-mono text-[#FAFAFA]">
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

              <div className="space-y-1.5">
                <label className="block font-medium text-slate-200">
                  Lý do hoàn tiền (tối thiểu 5 ký tự)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "Tạm hết hàng trong đợt duyệt này, hoàn 100% số dư vào ví.",
                    "Thông tin dịch vụ chưa đầy đủ hoặc chưa đúng định dạng.",
                    "Khách hàng yêu cầu hủy đơn trước khi xử lý.",
                  ].map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setRefundReason(reason)}
                      className="rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1 text-left text-[11px] text-slate-300 hover:border-amber-400/50 hover:text-white"
                    >
                      + {reason.slice(0, 38)}...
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
                  placeholder="Nhập lý do hoàn tiền rõ ràng..."
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>

              <label className="flex items-start gap-2 rounded-xl border border-white/10 bg-[#09090B] p-3 text-slate-200">
                <input
                  type="checkbox"
                  checked={revokeKeys}
                  onChange={(e) => setRevokeKeys(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  Thu hồi License Key của đơn này (chuyển sang trạng thái đã thu hồi)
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
                  className="rounded-xl bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-4 py-2 font-semibold text-white"
                >
                  {isPending ? "Đang hoàn tiền..." : "Xác nhận hoàn tiền"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Full Order Detail Modal (360° View) */}
      {detailOrderItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Chi tiết đơn hàng ${detailOrderItem.order_code}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-white/15 bg-[#121217] p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-mono text-lg font-bold text-[#FAFAFA]">
                    {detailOrderItem.order_code}
                  </h2>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${ORDER_STATUS_META[detailOrderItem.status].badgeClass}`}
                  >
                    {ORDER_STATUS_META[detailOrderItem.status].label}
                  </span>
                  <span className="rounded-full border border-white/10 bg-[#09090B] px-2.5 py-0.5 text-[11px] text-slate-300">
                    {detailOrderItem.fulfillment_mode === "manual"
                      ? "Duyệt thủ công"
                      : "Giao tự động"}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Khởi tạo:{" "}
                  {formatShortVnTime(detailOrderItem.created_at) ??
                    detailOrderItem.created_at}
                  {detailOrderItem.sla_deadline_at
                    ? ` · Hạn xử lý SLA: ${formatShortVnTime(detailOrderItem.sla_deadline_at)}`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailOrderItem(null)}
                aria-label="Đóng chi tiết đơn hàng"
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {detailLoading ? (
              <div className="py-10 text-center text-xs text-slate-400">
                Đang tải dữ liệu đơn hàng chi tiết...
              </div>
            ) : detailError ? (
              <div
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200"
              >
                {detailError}
              </div>
            ) : detailSnapshot ? (
              <div className="space-y-4 text-xs">
                {/* Buyer & Payment summary */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2 rounded-xl border border-white/10 bg-[#09090B] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
                        <User className="h-3.5 w-3.5 text-[#c084fc]" />
                        <span>Thông tin người mua</span>
                      </span>
                      <Link
                        href={`/admin/users?q=${encodeURIComponent(
                          detailSnapshot.buyer?.username ||
                            detailSnapshot.buyer?.email ||
                            detailOrderItem.buyerEmail
                        )}`}
                        className="text-[11px] font-medium text-[#c084fc] hover:underline"
                      >
                        Mở hồ sơ khách →
                      </Link>
                    </div>
                    <p className="font-semibold text-[#FAFAFA]">
                      {detailSnapshot.buyer?.full_name ||
                        detailOrderItem.buyerEmail}
                    </p>
                    <p className="font-mono text-[11px] text-slate-400">
                      {detailSnapshot.buyer?.email || detailOrderItem.buyerEmail}
                    </p>
                    {detailSnapshot.buyer && (
                      <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                        <span className="rounded-md border border-white/10 bg-[#121217] px-2 py-0.5 text-slate-200">
                          Số dư ví hiện tại:{" "}
                          <strong className="font-mono text-[#c084fc]">
                            {detailSnapshot.buyer.balance.toLocaleString("vi-VN")} ₫
                          </strong>
                        </span>
                        {detailSnapshot.buyer.is_banned && (
                          <span className="rounded-md border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-red-300">
                            Đang bị khóa
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#09090B] p-4">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
                      <Wallet className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Chi tiết sản phẩm &amp; Thanh toán</span>
                    </span>
                    <p className="font-semibold text-[#FAFAFA]">
                      {detailSnapshot.productName} (x{detailSnapshot.order.quantity})
                    </p>
                    <div className="grid grid-cols-2 gap-1 pt-1 text-[11px] text-slate-300">
                      <span>Đơn giá:</span>
                      <span className="text-right font-mono tabular-nums">
                        {detailSnapshot.order.unit_price.toLocaleString("vi-VN")} ₫
                      </span>
                      <span>Tạm tính:</span>
                      <span className="text-right font-mono tabular-nums">
                        {detailSnapshot.order.subtotal_amount.toLocaleString("vi-VN")} ₫
                      </span>
                      {detailSnapshot.order.discount_amount > 0 && (
                        <>
                          <span>
                            Mã giảm ({detailSnapshot.order.coupon_code || "Ưu đãi"}):
                          </span>
                          <span className="text-right font-mono text-emerald-300 tabular-nums">
                            -{detailSnapshot.order.discount_amount.toLocaleString("vi-VN")} ₫
                          </span>
                        </>
                      )}
                      <span className="font-semibold text-white">Tổng thanh toán:</span>
                      <span className="text-right font-mono font-bold text-[#c084fc] tabular-nums">
                        {detailSnapshot.order.total_amount.toLocaleString("vi-VN")} ₫
                      </span>
                    </div>
                  </div>
                </div>

                {/* Notes & Service Inputs */}
                {(detailSnapshot.order.customer_note ||
                  detailSnapshot.order.admin_delivery_note ||
                  detailSnapshot.order.refund_reason ||
                  extractServiceInputEntries(detailOrderItem).length > 0) && (
                  <div className="space-y-2 rounded-xl border border-white/10 bg-[#09090B] p-4">
                    <p className="font-semibold text-slate-200">
                      Thông tin trao đổi &amp; Xử lý đơn hàng
                    </p>
                    {detailSnapshot.order.customer_note && (
                      <p className="rounded-lg border border-blue-500/25 bg-blue-500/10 p-2.5 text-blue-100">
                        <strong>Ghi chú khách hàng:</strong>{" "}
                        {detailSnapshot.order.customer_note}
                      </p>
                    )}
                    {extractServiceInputEntries(detailOrderItem).length > 0 && (
                      <div className="rounded-lg border border-purple-500/25 bg-purple-500/10 p-2.5 text-purple-100">
                        <p className="mb-1 font-semibold text-purple-200">
                          Thông tin dịch vụ khách gửi:
                        </p>
                        <div className="grid gap-1 sm:grid-cols-2">
                          {extractServiceInputEntries(detailOrderItem).map(
                            ([k, v]) => (
                              <p key={k} className="font-mono text-[11px]">
                                <span className="text-purple-300">{k}:</span> {v}
                              </p>
                            )
                          )}
                        </div>
                      </div>
                    )}
                    {detailSnapshot.order.admin_delivery_note && (
                      <p className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-2.5 text-emerald-100">
                        <strong>Nội dung bàn giao:</strong>{" "}
                        {detailSnapshot.order.admin_delivery_note}
                      </p>
                    )}
                    {detailSnapshot.order.refund_reason && (
                      <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-2.5 text-rose-100">
                        <strong>Lý do hoàn tiền:</strong>{" "}
                        {detailSnapshot.order.refund_reason}
                      </p>
                    )}
                  </div>
                )}

                {/* Delivered Keys */}
                <div className="space-y-2 rounded-xl border border-white/10 bg-[#09090B] p-4">
                  <p className="font-semibold text-slate-200">
                    License Key / Kết quả đã giao ({detailSnapshot.deliveredKeys.length})
                  </p>
                  {detailSnapshot.deliveredKeys.length === 0 ? (
                    <p className="text-[11px] text-slate-400">
                      Đơn hàng chưa gắn License Key riêng hoặc bàn giao qua ghi chú.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {detailSnapshot.deliveredKeys.map((k) => (
                        <div
                          key={k.key_id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#121217] px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-mono text-[#FAFAFA]">
                              {k.key_value}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              Trạng thái:{" "}
                              {k.status === "sold"
                                ? "Đã giao"
                                : k.status === "available"
                                  ? "Trong kho"
                                  : "Đã thu hồi"}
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

                {/* Wallet Ledger & Linked Support Tickets */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2 rounded-xl border border-white/10 bg-[#09090B] p-4">
                    <p className="font-semibold text-slate-200">
                      Biến động sổ cái ({detailSnapshot.walletTransactions.length})
                    </p>
                    {detailSnapshot.walletTransactions.length === 0 ? (
                      <p className="text-[11px] text-slate-400">
                        Chưa ghi nhận giao dịch sổ cái liên kết.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {detailSnapshot.walletTransactions.map((tx) => (
                          <div
                            key={tx.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-[#121217] px-2.5 py-1.5 text-[11px]"
                          >
                            <span className="truncate text-slate-300">
                              {WALLET_TRANSACTION_TYPE_LABELS[tx.type]}
                            </span>
                            <span
                              className={`font-mono font-semibold tabular-nums ${
                                tx.amount >= 0
                                  ? "text-emerald-300"
                                  : "text-rose-300"
                              }`}
                            >
                              {tx.amount >= 0 ? "+" : ""}
                              {tx.amount.toLocaleString("vi-VN")} ₫
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 rounded-xl border border-white/10 bg-[#09090B] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
                        <LifeBuoy className="h-3.5 w-3.5 text-cyan-400" />
                        <span>
                          Ticket hỗ trợ ({detailSnapshot.supportTickets.length})
                        </span>
                      </span>
                      <Link
                        href="/admin/tickets"
                        className="text-[11px] text-cyan-300 hover:underline"
                      >
                        Quản lý Ticket →
                      </Link>
                    </div>
                    {detailSnapshot.supportTickets.length === 0 ? (
                      <p className="text-[11px] text-slate-400">
                        Khách chưa gửi ticket bảo hành cho đơn này.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {detailSnapshot.supportTickets.map((t) => (
                          <div
                            key={t.id}
                            className="rounded-lg border border-white/5 bg-[#121217] px-2.5 py-1.5 text-[11px]"
                          >
                            <p className="font-mono font-semibold text-white">
                              {t.ticket_code}
                            </p>
                            <p className="truncate text-slate-300">{t.subject}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Quick Actions */}
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 pt-3">
                  {detailOrderItem.status === "pending_approval" && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => {
                        const targetId = detailOrderItem.id;
                        setDetailOrderItem(null);
                        handleStartProcessing(targetId);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 font-medium text-cyan-200 hover:bg-cyan-500/25"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Bắt đầu xử lý</span>
                    </button>
                  )}
                  {(detailOrderItem.status === "pending_approval" ||
                    detailOrderItem.status === "in_progress") && (
                    <button
                      type="button"
                      onClick={() => {
                        const orderToApprove = detailOrderItem;
                        setDetailOrderItem(null);
                        openApproveModal(orderToApprove);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#8B5CF6] px-3 py-2 font-semibold text-white hover:brightness-110"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Duyệt &amp; Giao kết quả</span>
                    </button>
                  )}
                  {detailOrderItem.status === "completed" && (
                    <button
                      type="button"
                      onClick={() => {
                        const orderToRefund = detailOrderItem;
                        setDetailOrderItem(null);
                        setRefundOrder(orderToRefund);
                        setRefundReason("");
                        setRevokeKeys(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-amber-200 hover:bg-amber-500/20"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Hoàn tiền đơn</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDetailOrderItem(null)}
                    className="rounded-xl border border-white/10 px-4 py-2 text-slate-300 hover:border-white/25"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

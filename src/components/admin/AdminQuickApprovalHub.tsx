"use client";

import {
  Ban,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  LifeBuoy,
  MessageSquare,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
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
} from "@/app/admin/orders/actions";
import { convertAllProductsToManualAction } from "@/app/admin/products/actions";
import {
  adminApproveManualDepositAction,
  adminRejectManualDepositAction,
} from "@/app/admin/transactions/actions";
import type { OrderStatus, TicketStatus } from "@/lib/supabase/types";

export interface HubPendingOrder {
  id: string;
  order_code: string;
  buyerHandle: string;
  productName: string;
  quantity: number;
  total_amount: number;
  status: OrderStatus;
  customer_note: string | null;
  service_inputs: Record<string, string>;
  created_at: string;
}

export interface HubPendingDeposit {
  id: string;
  buyerHandle: string;
  amount: number;
  transfer_note: string | null;
  user_note: string | null;
  app_trans_id: string;
  created_at: string;
}

export interface HubOpenTicket {
  id: string;
  ticket_code: string;
  buyerHandle: string;
  subject: string;
  category: string;
  status: TicketStatus;
  last_message_at: string;
}

export interface AdminQuickApprovalHubProps {
  pendingOrders: HubPendingOrder[];
  pendingDeposits: HubPendingDeposit[];
  openTickets: HubOpenTicket[];
  totalPendingOrdersCount: number;
  totalPendingDepositsCount: number;
  totalOpenTicketsCount: number;
  legacyAutoProductsCount: number;
  permissions: {
    canOrders: boolean;
    canDeposits: boolean;
    canTickets: boolean;
    canProducts: boolean;
  };
}

type HubFilterTab = "all" | "orders" | "deposits" | "tickets";

const QUICK_ORDER_DELIVERY_TEMPLATES = [
  "Đã kiểm tra và bàn giao đầy đủ thông tin kích hoạt, cảm ơn bạn đã ủng hộ!",
  "Đã hoàn tất xử lý gói dịch vụ theo thông tin bạn cung cấp.",
  "Đã cấp License Key chính hãng, vui lòng xem hướng dẫn sử dụng kèm theo.",
];

const QUICK_REFUND_REASONS = [
  "Tạm hết hàng trong đợt duyệt này, hoàn 100% số dư vào ví.",
  "Thông tin dịch vụ chưa đầy đủ hoặc chưa đúng định dạng.",
  "Khách hàng yêu cầu hủy đơn trước khi xử lý.",
];

const QUICK_DEPOSIT_REJECT_REASONS = [
  "Chưa nhận được giao dịch chuyển khoản đúng số tiền & mã đối soát.",
  "Thông tin chuyển khoản không khớp với lệnh nạp trên hệ thống.",
];

function formatVnCompactTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

export function AdminQuickApprovalHub({
  pendingOrders,
  pendingDeposits,
  openTickets,
  totalPendingOrdersCount,
  totalPendingDepositsCount,
  totalOpenTicketsCount,
  legacyAutoProductsCount,
  permissions,
}: AdminQuickApprovalHubProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<HubFilterTab>("all");
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Order approve modal
  const [approveOrderTarget, setApproveOrderTarget] =
    useState<HubPendingOrder | null>(null);
  const [approveOrderKeys, setApproveOrderKeys] = useState("");
  const [approveOrderNote, setApproveOrderNote] = useState("");

  // Order refund modal
  const [refundOrderTarget, setRefundOrderTarget] =
    useState<HubPendingOrder | null>(null);
  const [refundOrderReason, setRefundOrderReason] = useState("");

  // Deposit reject modal
  const [rejectDepositTarget, setRejectDepositTarget] =
    useState<HubPendingDeposit | null>(null);
  const [rejectDepositReason, setRejectDepositReason] = useState("");

  const totalActionable =
    (permissions.canOrders ? totalPendingOrdersCount : 0) +
    (permissions.canDeposits ? totalPendingDepositsCount : 0) +
    (permissions.canTickets ? totalOpenTicketsCount : 0);

  const handleCopy = (token: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedToken(token);
    setTimeout(() => {
      setCopiedToken((prev) => (prev === token ? null : prev));
    }, 1600);
  };

  const handleConvertLegacyProducts = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await convertAllProductsToManualAction();
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const handleQuickApproveDeposit = (dep: HubPendingDeposit) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await adminApproveManualDepositAction({
        depositId: dep.id,
        note: dep.transfer_note
          ? `Đã đối soát CK ${dep.transfer_note}`
          : "Đã đối soát giao dịch VietQR",
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const handleRejectDepositSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!rejectDepositTarget) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await adminRejectManualDepositAction({
        depositId: rejectDepositTarget.id,
        reason: rejectDepositReason,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setRejectDepositTarget(null);
        setRejectDepositReason("");
        router.refresh();
      }
    });
  };

  const handleStartOrder = (orderId: string) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await adminStartOrderProcessingAction(orderId);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const handleApproveOrderSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!approveOrderTarget) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await adminApproveManualOrderAction({
        orderId: approveOrderTarget.id,
        rawKeys: approveOrderKeys,
        deliveryNote: approveOrderNote,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setApproveOrderTarget(null);
        setApproveOrderKeys("");
        setApproveOrderNote("");
        router.refresh();
      }
    });
  };

  const handleRefundOrderSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!refundOrderTarget) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await adminRefundOrderAction({
        orderId: refundOrderTarget.id,
        reason: refundOrderReason,
        revokeKeys: false,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setRefundOrderTarget(null);
        setRefundOrderReason("");
        router.refresh();
      }
    });
  };

  const showDeposits =
    permissions.canDeposits &&
    (activeTab === "all" || activeTab === "deposits") &&
    pendingDeposits.length > 0;
  const showOrders =
    permissions.canOrders &&
    (activeTab === "all" || activeTab === "orders") &&
    pendingOrders.length > 0;
  const showTickets =
    permissions.canTickets &&
    (activeTab === "all" || activeTab === "tickets") &&
    openTickets.length > 0;

  return (
    <section
      aria-label="Trung tâm duyệt đơn và yêu cầu thủ công"
      className="space-y-4 rounded-2xl border border-[#8B5CF6]/30 bg-[#121217] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#8B5CF6]/35 bg-[#8B5CF6]/15">
            <ShieldCheck className="h-4 w-4 text-[#c084fc]" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-[#FAFAFA]">
                Hàng đợi cần duyệt tay ngay
              </h2>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                  totalActionable > 0
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                    : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                }`}
              >
                {totalActionable > 0 ? `${totalActionable} mục chờ xử lý` : "Sạch hàng đợi"}
              </span>
            </div>
            <p className="text-[11px] text-zinc-400">
              Duyệt nạp ví VietQR, nhận xử lý đơn hàng và phản hồi ticket trực tiếp tại đây.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isPending}
          onClick={() => router.refresh()}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#09090B] px-3 text-xs font-medium text-zinc-200 transition hover:border-white/25 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isPending ? "animate-spin" : ""}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {legacyAutoProductsCount > 0 && permissions.canProducts && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
            <span>
              Đang có <strong>{legacyAutoProductsCount}</strong> sản phẩm cũ ở chế độ tự động. Chuyển sang Duyệt thủ công để mọi đơn mới đều qua tay Admin.
            </span>
          </div>
          <button
            type="button"
            disabled={isPending}
            onClick={handleConvertLegacyProducts}
            className="rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-zinc-950 transition hover:brightness-110 disabled:opacity-50"
          >
            Chuyển toàn bộ sang Duyệt tay
          </button>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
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
            aria-label="Đóng thông báo duyệt nhanh"
            className="opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {(
          [
            {
              key: "all" as const,
              label: `Tất cả (${totalActionable})`,
              show: true,
            },
            {
              key: "deposits" as const,
              label: `Nạp ví VietQR (${totalPendingDepositsCount})`,
              show: permissions.canDeposits,
            },
            {
              key: "orders" as const,
              label: `Đơn hàng (${totalPendingOrdersCount})`,
              show: permissions.canOrders,
            },
            {
              key: "tickets" as const,
              label: `Ticket (${totalOpenTicketsCount})`,
              show: permissions.canTickets,
            },
          ] as const
        )
          .filter((tab) => tab.show)
          .map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`rounded-xl border px-3 py-1.5 font-medium transition ${
                  active
                    ? "border-[#8B5CF6] bg-[#8B5CF6]/20 text-white"
                    : "border-white/10 bg-[#09090B] text-zinc-300 hover:border-white/25"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
      </div>

      {!showDeposits && !showOrders && !showTickets ? (
        <div className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-white/[0.06] bg-[#09090B] px-4 py-7 text-center text-xs">
          <CheckCircle2 className="h-7 w-7 text-emerald-400" aria-hidden="true" />
          <p className="font-semibold text-[#FAFAFA]">
            Tuyệt vời! Hiện không có yêu cầu nào đang chờ duyệt.
          </p>
          <p className="text-zinc-400">
            Khi khách tạo lệnh nạp VietQR, đặt hàng hoặc gửi Ticket mới, mục cần duyệt sẽ hiện ngay tại đây.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Pending Deposits Queue */}
          {showDeposits && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-amber-200">
                  <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Yêu cầu nạp ví VietQR chờ duyệt ({totalPendingDepositsCount})</span>
                </span>
                <Link
                  href="/admin/transactions?tab=deposits&status=pending"
                  className="text-[11px] font-medium text-[#c084fc] hover:underline"
                >
                  Xem tất cả →
                </Link>
              </div>

              <div className="grid gap-2.5 md:grid-cols-2">
                {pendingDeposits.map((dep) => {
                  const ckCode = dep.transfer_note || dep.app_trans_id;
                  const copyKey = `dep-${dep.id}`;
                  return (
                    <div
                      key={dep.id}
                      className="flex flex-col justify-between gap-2.5 rounded-xl border border-amber-500/25 bg-[#09090B] p-3.5 text-xs"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-mono font-bold text-emerald-300 tabular-nums">
                            <Building2 className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                            +{dep.amount.toLocaleString("vi-VN")} ₫
                          </span>
                          <span className="text-[11px] text-zinc-400">
                            {formatVnCompactTime(dep.created_at)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-zinc-200">
                            @{dep.buyerHandle}
                          </span>
                          <span className="text-zinc-600">·</span>
                          <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-200">
                            {ckCode}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(copyKey, ckCode)}
                            aria-label={`Sao chép mã chuyển khoản ${ckCode}`}
                            className="inline-flex h-6 items-center gap-1 rounded border border-white/10 bg-[#121217] px-1.5 text-[10px] text-zinc-300 hover:border-amber-400/40"
                          >
                            {copiedToken === copyKey ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-400" />
                                <span>Đã chép</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                <span>Copy mã CK</span>
                              </>
                            )}
                          </button>
                        </div>
                        {dep.user_note && (
                          <p className="rounded-lg border border-white/10 bg-[#121217] px-2.5 py-1.5 text-[11px] text-zinc-300">
                            Ghi chú khách: {dep.user_note}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleQuickApproveDeposit(dep)}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Duyệt cộng tiền</span>
                        </button>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => {
                            setRejectDepositTarget(dep);
                            setRejectDepositReason("");
                          }}
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-1.5 font-medium text-red-200 hover:bg-red-500/20 disabled:opacity-50"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          <span>Từ chối</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Pending & In-Progress Orders Queue */}
          {showOrders && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-violet-200">
                  <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Đơn hàng chờ duyệt &amp; đang xử lý ({totalPendingOrdersCount})</span>
                </span>
                <Link
                  href="/admin/orders?status=actionable"
                  className="text-[11px] font-medium text-[#c084fc] hover:underline"
                >
                  Mở trang Đơn hàng →
                </Link>
              </div>

              <div className="space-y-2.5">
                {pendingOrders.map((order) => {
                  const serviceEntries = Object.entries(order.service_inputs);
                  return (
                    <div
                      key={order.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-[#09090B] p-3.5 text-xs md:flex-row md:items-center"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-[#FAFAFA]">
                            {order.order_code}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              order.status === "pending_approval"
                                ? "border-amber-500/35 bg-amber-500/15 text-amber-200"
                                : "border-cyan-500/35 bg-cyan-500/15 text-cyan-200"
                            }`}
                          >
                            <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>
                              {order.status === "pending_approval"
                                ? "Chờ Admin duyệt"
                                : "Đang xử lý"}
                            </span>
                          </span>
                          <span className="font-mono text-zinc-400">
                            @{order.buyerHandle}
                          </span>
                          <span className="text-[11px] text-zinc-500">
                            {formatVnCompactTime(order.created_at)}
                          </span>
                        </div>

                        <p className="text-slate-200">
                          <span className="font-semibold text-white">
                            {order.productName}
                          </span>{" "}
                          <span className="font-mono text-zinc-400">
                            (x{order.quantity})
                          </span>{" "}
                          ·{" "}
                          <span className="font-mono font-semibold text-[#c084fc] tabular-nums">
                            {order.total_amount.toLocaleString("vi-VN")} ₫
                          </span>
                        </p>

                        {serviceEntries.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {serviceEntries.map(([fieldKey, fieldVal]) => {
                              const token = `hub-${order.id}-${fieldKey}`;
                              return (
                                <button
                                  key={fieldKey}
                                  type="button"
                                  onClick={() => handleCopy(token, fieldVal)}
                                  className="inline-flex items-center gap-1 rounded-md border border-purple-500/30 bg-purple-500/10 px-2 py-0.5 font-mono text-[11px] text-purple-100 hover:border-purple-400/50"
                                >
                                  <span className="text-purple-300">
                                    {fieldKey}:
                                  </span>
                                  <span>{fieldVal}</span>
                                  {copiedToken === token ? (
                                    <Check className="h-3 w-3 text-emerald-400" />
                                  ) : (
                                    <Copy className="h-3 w-3 text-purple-300" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {order.customer_note && (
                          <p className="flex items-start gap-1.5 rounded-lg border border-blue-500/20 bg-blue-500/10 px-2.5 py-1 text-[11px] text-blue-100">
                            <MessageSquare className="mt-0.5 h-3 w-3 shrink-0 text-blue-300" />
                            <span>
                              <strong>Khách nhắn:</strong> {order.customer_note}
                            </span>
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {order.status === "pending_approval" && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleStartOrder(order.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1.5 font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
                          >
                            <Play className="h-3.5 w-3.5" />
                            <span>Nhận xử lý</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => {
                            setApproveOrderTarget(order);
                            setApproveOrderKeys("");
                            setApproveOrderNote("");
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#8B5CF6] px-3 py-1.5 font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>Duyệt &amp; Giao</span>
                        </button>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => {
                            setRefundOrderTarget(order);
                            setRefundOrderReason("");
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 py-1.5 text-red-200 hover:bg-red-500/20 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Hoàn tiền</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Open Support Tickets Queue */}
          {showTickets && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-200">
                  <LifeBuoy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ticket hỗ trợ chờ trả lời ({totalOpenTicketsCount})</span>
                </span>
                <Link
                  href="/admin/tickets?status=pending"
                  className="text-[11px] font-medium text-cyan-300 hover:underline"
                >
                  Mở hộp thư Ticket →
                </Link>
              </div>

              <div className="grid gap-2 md:grid-cols-2">
                {openTickets.map((t) => (
                  <Link
                    key={t.id}
                    href={`/admin/tickets?ticketId=${encodeURIComponent(t.id)}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-cyan-500/25 bg-[#09090B] px-3.5 py-2.5 text-xs transition hover:border-cyan-400/50"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-cyan-300">
                          {t.ticket_code}
                        </span>
                        <span className="font-mono text-[11px] text-zinc-400">
                          @{t.buyerHandle}
                        </span>
                        <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200">
                          {t.status === "open" ? "Mới gửi" : "Khách vừa nhắn"}
                        </span>
                      </div>
                      <p className="truncate font-medium text-slate-200">
                        {t.subject}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-lg border border-cyan-500/35 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-200">
                      Trả lời
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Quick Approve Order Modal */}
      {approveOrderTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Duyệt và giao đơn hàng nhanh"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-[#121217] p-5 text-xs">
            <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#FAFAFA]">
                Duyệt &amp; Giao đơn {approveOrderTarget.order_code}
              </h3>
              <button
                type="button"
                onClick={() => setApproveOrderTarget(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleApproveOrderSubmit} className="space-y-3.5">
              <div className="space-y-1 rounded-xl border border-white/10 bg-[#09090B] p-3">
                <p>
                  <span className="text-zinc-400">Khách:</span>{" "}
                  <span className="font-mono text-white">
                    @{approveOrderTarget.buyerHandle}
                  </span>
                </p>
                <p>
                  <span className="text-zinc-400">Sản phẩm:</span>{" "}
                  <strong className="text-white">
                    {approveOrderTarget.productName} (x{approveOrderTarget.quantity})
                  </strong>
                </p>
                {approveOrderTarget.customer_note && (
                  <p className="mt-1 text-blue-200">
                    Ghi chú khách: {approveOrderTarget.customer_note}
                  </p>
                )}
                {Object.entries(approveOrderTarget.service_inputs).map(([k, v]) => (
                  <p key={k} className="font-mono text-purple-200">
                    {k}: {v}
                  </p>
                ))}
              </div>

              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  License Key / Tài khoản bàn giao (mỗi dòng 1 mục, tùy chọn)
                </label>
                <textarea
                  rows={3}
                  value={approveOrderKeys}
                  onChange={(e) => setApproveOrderKeys(e.target.value)}
                  placeholder="Dán Key hoặc thông tin tài khoản tại đây..."
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-medium text-slate-200">
                  Ghi chú bàn giao nhanh
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_ORDER_DELIVERY_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl}
                      type="button"
                      onClick={() => setApproveOrderNote(tpl)}
                      className="rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1 text-left text-[11px] text-zinc-300 hover:border-[#8B5CF6]/50 hover:text-white"
                    >
                      + {tpl.slice(0, 42)}...
                    </button>
                  ))}
                </div>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={approveOrderNote}
                  onChange={(e) => setApproveOrderNote(e.target.value)}
                  placeholder="Nhập hướng dẫn kích hoạt hoặc lời nhắn bàn giao cho khách..."
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-white/10 pt-3">
                <button
                  type="button"
                  onClick={() => setApproveOrderTarget(null)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-zinc-300"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#8B5CF6] px-4 py-2 font-semibold text-white hover:brightness-110 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{isPending ? "Đang duyệt..." : "Xác nhận giao đơn"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Refund Order Modal */}
      {refundOrderTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Từ chối và hoàn tiền đơn hàng"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121217] p-5 text-xs">
            <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#FAFAFA]">
                Hoàn tiền đơn {refundOrderTarget.order_code}
              </h3>
              <button
                type="button"
                onClick={() => setRefundOrderTarget(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleRefundOrderSubmit} className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {QUICK_REFUND_REASONS.map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => setRefundOrderReason(reason)}
                    className="rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1 text-left text-[11px] text-zinc-300 hover:border-amber-400/50"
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
                value={refundOrderReason}
                onChange={(e) => setRefundOrderReason(e.target.value)}
                placeholder="Nhập lý do hoàn tiền về ví khách (tối thiểu 5 ký tự)..."
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRefundOrderTarget(null)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-zinc-300"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                >
                  {isPending ? "Đang hoàn..." : "Xác nhận hoàn ví"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Reject Deposit Modal */}
      {rejectDepositTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Từ chối lệnh nạp VietQR"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121217] p-5 text-xs">
            <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#FAFAFA]">
                Từ chối nạp {rejectDepositTarget.amount.toLocaleString("vi-VN")} ₫
              </h3>
              <button
                type="button"
                onClick={() => setRejectDepositTarget(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleRejectDepositSubmit} className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {QUICK_DEPOSIT_REJECT_REASONS.map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => setRejectDepositReason(reason)}
                    className="rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1 text-left text-[11px] text-zinc-300 hover:border-red-400/50"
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
                value={rejectDepositReason}
                onChange={(e) => setRejectDepositReason(e.target.value)}
                placeholder="Nhập lý do từ chối lệnh nạp (tối thiểu 5 ký tự)..."
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRejectDepositTarget(null)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-zinc-300"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                >
                  {isPending ? "Đang xử lý..." : "Xác nhận từ chối"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

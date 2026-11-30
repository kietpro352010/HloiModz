"use client";

import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Order, OrderKeyRow, OrderStatus } from "@/lib/supabase/types";
import {
  ORDER_STATUS_LABELS,
  parseProductSnapshot,
} from "@/lib/validation/order";

export interface OrderInvoiceClientProps {
  order: Order;
  buyerEmail: string;
  keys: OrderKeyRow[];
  keysError: string | null;
}

function formatVnDateTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

function maskKeyMiddle(keyValue: string): string {
  const len = keyValue.length;
  if (len <= 4) {
    return "•".repeat(len);
  }
  const visibleEdge = len <= 10 ? 2 : 4;
  return Array.from(keyValue)
    .map((ch, idx) => {
      if (idx < visibleEdge || idx >= len - visibleEdge || ch === "-") {
        return ch;
      }
      return "•";
    })
    .join("");
}

function getOrderStatusBadgeClass(status: OrderStatus): string {
  switch (status) {
    case "pending_approval":
      return "border-amber-500/40 bg-amber-500/15 text-amber-200";
    case "completed":
      return "border-emerald-500/40 bg-emerald-500/15 text-emerald-300";
    case "refunded":
      return "border-purple-500/40 bg-purple-500/15 text-purple-200";
  }
}

function renderOrderStatusIcon(status: OrderStatus) {
  switch (status) {
    case "pending_approval":
      return <Clock className="h-3.5 w-3.5" aria-hidden="true" />;
    case "completed":
      return <Check className="h-3.5 w-3.5" aria-hidden="true" />;
    case "refunded":
      return <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />;
  }
}

export function OrderInvoiceClient({
  order,
  buyerEmail,
  keys,
  keysError,
}: OrderInvoiceClientProps) {
  const router = useRouter();
  const [isRefreshing, startRefreshTransition] = useTransition();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [maskKeys, setMaskKeys] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const snapshot = parseProductSnapshot(order.product_snapshot);
  const isRefunded = order.status === "refunded";
  const isPendingApproval = order.status === "pending_approval";
  const isCompleted = order.status === "completed";
  const customerNote = order.customer_note?.trim() ?? "";
  const adminDeliveryNote = order.admin_delivery_note?.trim() ?? "";

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  async function copyText(text: string, targetId: string) {
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(targetId);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopiedId(null);
      }, 2000);
    } catch {
      setCopyError(
        "Trình duyệt không cho phép sao chép tự động. Vui lòng chọn mã key và sao chép thủ công."
      );
    }
  }

  function handleDownloadKeysTxt() {
    if (keys.length === 0) return;
    const lines = [
      `HÓA ĐƠN ĐIỆN TỬ: ${order.order_code}`,
      `Sản phẩm: ${snapshot.name}`,
      `Số lượng: ${order.quantity}`,
      `Ngày mua (GMT+7): ${formatVnDateTime(order.created_at)}`,
      `Khách hàng: ${buyerEmail}`,
      "",
      "--- DANH SÁCH LICENSE KEY ---",
      ...keys.map((k, idx) => `${idx + 1}. ${k.key_value}`),
    ];

    const blob = new Blob([lines.join("\n")], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${order.order_code}-keys.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/orders"
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-white/25 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Quay lại đơn hàng</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {snapshot.slug && (
            <Link
              href={`/store/${encodeURIComponent(snapshot.slug)}`}
              className="inline-flex min-h-10 items-center rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-white/25 hover:text-white"
            >
              Xem trang sản phẩm
            </Link>
          )}
          {isCompleted && keys.length > 0 && !keysError && (
            <button
              type="button"
              onClick={handleDownloadKeysTxt}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-[var(--accent-primary)]/50 hover:text-white"
            >
              <Download className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>Tải file .TXT</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            <span>In hóa đơn</span>
          </button>
        </div>
      </div>

      <article className="space-y-6 rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-6 text-[var(--text-primary)] print:rounded-none print:border-slate-300 print:bg-white print:p-6 print:text-slate-950 print:shadow-none sm:p-8">
        {/* Invoice Header */}
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-6 print:border-slate-300">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)] print:text-slate-700">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Hóa đơn điện tử HLoi Mods</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-xl font-bold tracking-tight sm:text-2xl">
                {order.order_code}
              </h1>
              <button
                type="button"
                onClick={() => void copyText(order.order_code, "order-code")}
                aria-label="Sao chép mã đơn hàng"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[var(--bg-primary)] text-slate-300 transition hover:border-white/25 hover:text-white print:hidden"
              >
                {copiedId === "order-code" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
            <p className="text-xs text-slate-400 print:text-slate-600">
              Ngày mua (GMT+7): {formatVnDateTime(order.created_at)}
            </p>
          </div>

          <div className="flex flex-col items-start gap-2 sm:items-end">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold print:border-slate-400 print:bg-slate-100 print:text-slate-950 ${getOrderStatusBadgeClass(order.status)}`}
            >
              {renderOrderStatusIcon(order.status)}
              <span>{ORDER_STATUS_LABELS[order.status]}</span>
            </span>
            <p className="text-xs text-slate-400 print:text-slate-600">
              Khách hàng:{" "}
              <span className="font-medium text-slate-200 print:text-slate-950">
                {buyerEmail}
              </span>
            </p>
          </div>
        </header>

        {/* Product & Payment Summary */}
        <section aria-labelledby="invoice-summary-heading" className="space-y-3">
          <h2
            id="invoice-summary-heading"
            className="text-xs font-semibold uppercase tracking-wider text-slate-400 print:text-slate-700"
          >
            Thông tin thanh toán
          </h2>
          <div className="grid gap-3 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4 print:border-slate-300 print:bg-white sm:grid-cols-4">
            <div className="sm:col-span-2">
              <p className="text-[11px] text-slate-400 print:text-slate-600">
                Sản phẩm
              </p>
              <p className="mt-1 text-sm font-semibold">{snapshot.name}</p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400 print:text-slate-600">
                Đơn giá × Số lượng
              </p>
              <p className="mt-1 font-mono text-sm font-medium tabular-nums">
                {order.unit_price.toLocaleString("vi-VN")} ₫ × {order.quantity}
              </p>
            </div>
            <div className="sm:text-right">
              <p className="text-[11px] text-slate-400 print:text-slate-600">
                Tổng thanh toán
              </p>
              <p className="mt-1 font-mono text-base font-bold text-[var(--accent-primary)] tabular-nums print:text-slate-950">
                {order.total_amount.toLocaleString("vi-VN")} ₫
              </p>
            </div>
          </div>
        </section>

        {/* Pending Approval, Refund Notice OR Delivered License Keys */}
        {isPendingApproval ? (
          <section
            aria-labelledby="pending-approval-heading"
            className="space-y-3 rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 print:border-slate-400 print:bg-slate-50 print:text-slate-950"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock
                  className="h-4 w-4 shrink-0 text-amber-300 print:text-slate-800"
                  aria-hidden="true"
                />
                <h2
                  id="pending-approval-heading"
                  className="text-sm font-bold text-amber-100 print:text-slate-950"
                >
                  Đơn hàng đang chờ Admin kiểm duyệt
                </h2>
              </div>
              <button
                type="button"
                disabled={isRefreshing}
                onClick={() =>
                  startRefreshTransition(() => {
                    router.refresh();
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-100 transition hover:bg-amber-500/25 disabled:opacity-50 print:hidden"
              >
                <RefreshCw
                  className={`h-3 w-3 ${isRefreshing ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>{isRefreshing ? "Đang cập nhật..." : "Làm mới trạng thái đơn"}</span>
              </button>
            </div>

            <p className="text-xs leading-relaxed text-amber-100/90 print:text-slate-800">
              Đơn hàng đã thanh toán bằng ví và đang chờ Admin kiểm duyệt, cấp
              mã Key.
            </p>

            {customerNote && (
              <div className="rounded-xl border border-amber-500/25 bg-[var(--bg-primary)] p-3 text-xs print:border-slate-300 print:bg-white">
                <p className="font-medium text-slate-400 print:text-slate-600">
                  Ghi chú đơn hàng bạn đã gửi
                </p>
                <p className="mt-1 whitespace-pre-wrap text-slate-200 print:text-slate-950">
                  {customerNote}
                </p>
              </div>
            )}
          </section>
        ) : isRefunded ? (
          <section
            aria-labelledby="refund-info-heading"
            className="space-y-3 rounded-xl border border-purple-500/30 bg-purple-500/10 p-4 print:border-slate-400 print:bg-slate-50 print:text-slate-950"
          >
            <div className="flex items-center gap-2">
              <RotateCcw
                className="h-4 w-4 text-purple-300 print:text-slate-800"
                aria-hidden="true"
              />
              <h2
                id="refund-info-heading"
                className="text-sm font-bold text-purple-100 print:text-slate-950"
              >
                Đơn hàng đã được hoàn tiền vào ví
              </h2>
            </div>

            <dl className="grid gap-3 text-xs sm:grid-cols-2">
              <div>
                <dt className="text-slate-400 print:text-slate-600">
                  Thời điểm hoàn tiền
                </dt>
                <dd className="mt-0.5 font-medium text-slate-100 print:text-slate-950">
                  {formatVnDateTime(order.refunded_at)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400 print:text-slate-600">
                  Lý do hoàn tiền
                </dt>
                <dd className="mt-0.5 font-medium text-slate-100 print:text-slate-950">
                  {order.refund_reason || "Hoàn tiền theo yêu cầu hỗ trợ."}
                </dd>
              </div>
            </dl>

            <p className="text-xs text-purple-200/90 print:text-slate-700">
              Vì đơn hàng đã hoàn tiền, danh sách License Key không còn hiệu lực
              và không hiển thị trên hóa đơn.
            </p>
          </section>
        ) : (
          <div className="space-y-5">
            {adminDeliveryNote && (
              <section
                aria-labelledby="admin-delivery-note-heading"
                className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 print:border-slate-400 print:bg-slate-50 print:text-slate-950"
              >
                <div className="flex items-center gap-2">
                  <FileText
                    className="h-4 w-4 shrink-0 text-emerald-300 print:text-slate-800"
                    aria-hidden="true"
                  />
                  <h2
                    id="admin-delivery-note-heading"
                    className="text-sm font-bold text-emerald-100 print:text-slate-950"
                  >
                    Ghi chú bàn giao từ Admin
                  </h2>
                </div>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-emerald-50/90 print:text-slate-900">
                  {adminDeliveryNote}
                </p>
              </section>
            )}

            <section
              aria-labelledby="delivered-keys-heading"
              className="space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <KeyRound
                    className="h-4 w-4 text-[var(--accent-primary)] print:text-slate-800"
                    aria-hidden="true"
                  />
                  <h2
                    id="delivered-keys-heading"
                    className="text-sm font-bold"
                  >
                    License Key đã bàn giao ({keys.length})
                  </h2>
                </div>

                {keys.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 print:hidden">
                    <button
                      type="button"
                      aria-pressed={maskKeys}
                      onClick={() => setMaskKeys((prev) => !prev)}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-white/25 hover:text-white"
                    >
                      {maskKeys ? (
                        <>
                          <Eye
                            className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                            aria-hidden="true"
                          />
                          <span>Hiện key</span>
                        </>
                      ) : (
                        <>
                          <EyeOff
                            className="h-3.5 w-3.5 text-slate-400"
                            aria-hidden="true"
                          />
                          <span>Ẩn key</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void copyText(
                          keys.map((item) => item.key_value).join("\n"),
                          "all-keys"
                        )
                      }
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-3 py-1.5 text-xs font-semibold text-purple-100 transition hover:bg-[var(--accent-primary)]/25"
                    >
                      {copiedId === "all-keys" ? (
                        <>
                          <Check
                            className="h-3.5 w-3.5 text-emerald-400"
                            aria-hidden="true"
                          />
                          <span>Đã sao chép tất cả</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copy tất cả key</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {copyError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 print:hidden"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{copyError}</span>
                </div>
              )}

              {keysError ? (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200 print:border-slate-400 print:bg-white print:text-slate-950"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{keysError}</span>
                </div>
              ) : keys.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4 text-xs text-slate-400 print:border-slate-300 print:bg-white print:text-slate-700">
                  {adminDeliveryNote
                    ? "Đơn hàng này đã được Admin bàn giao qua ghi chú phía trên."
                    : "Không có License Key khả dụng cho đơn hàng này."}
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {keys.map((item, idx) => (
                    <li
                      key={item.key_id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5 print:border-slate-300 print:bg-white sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 text-[11px] text-slate-400 print:text-slate-600">
                          <span className="font-mono font-semibold">
                            Key #{idx + 1}
                          </span>
                          {item.sold_at && (
                            <span>
                              · Giao lúc {formatVnDateTime(item.sold_at)}
                            </span>
                          )}
                        </div>
                        <p className="select-all break-all font-mono text-sm font-semibold text-emerald-300 print:text-slate-950">
                          <span className="print:hidden">
                            {maskKeys
                              ? maskKeyMiddle(item.key_value)
                              : item.key_value}
                          </span>
                          <span className="hidden print:inline">
                            {item.key_value}
                          </span>
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => void copyText(item.key_value, item.key_id)}
                        aria-label={`Sao chép key ${idx + 1}`}
                        className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-[var(--accent-primary)]/50 hover:text-white print:hidden"
                      >
                        {copiedId === item.key_id ? (
                          <>
                            <Check
                              className="h-3.5 w-3.5 text-emerald-400"
                              aria-hidden="true"
                            />
                            <span>Đã chép</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Sao chép</span>
                          </>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        <footer className="border-t border-white/10 pt-4 text-[11px] text-slate-400 print:border-slate-300 print:text-slate-600">
          <p>
            Lưu ý bảo mật: Vui lòng không chia sẻ License Key cho bên thứ ba.
            Nếu gặp lỗi kích hoạt, liên hệ bộ phận hỗ trợ kèm mã đơn hàng{" "}
            <span className="font-mono font-semibold text-slate-200 print:text-slate-950">
              {order.order_code}
            </span>
            .
          </p>
        </footer>
      </article>
    </div>
  );
}

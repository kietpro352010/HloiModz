"use client";

import {
  AlertCircle,
  ArrowRight,
  LifeBuoy,
  Loader2,
  Plus,
  Send,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createTicketAction } from "@/app/(member)/tickets/actions";
import { uploadTicketImageAction } from "@/app/(member)/tickets/upload-action";
import { TicketImageAttachmentControl } from "@/components/member/TicketImageAttachmentControl";
import { compressImageForUpload } from "@/lib/utils/image-compression";
import { MAX_TICKET_IMAGE_BYTES } from "@/lib/utils/ticket-image";
import {
  TicketCategoryBadge,
  TicketPriorityBadge,
  TicketStatusBadge,
  formatTicketDateTime,
} from "@/components/shared/TicketBadges";
import type { SupportTicket, TicketCategory } from "@/lib/supabase/types";
import {
  TICKET_CATEGORY_LABELS,
  TICKET_CATEGORY_VALUES,
} from "@/lib/validation/ticket";

export interface MemberTicketOrderOption {
  id: string;
  order_code: string;
  total_amount: number;
  created_at: string;
  productName: string;
}

export interface MemberTicketRowItem extends SupportTicket {
  orderCode: string | null;
}

interface MemberTicketsClientProps {
  tickets: MemberTicketRowItem[];
  orders: MemberTicketOrderOption[];
  initialOrderId?: string;
  initialOrderCode?: string;
  initialIntent?: string;
}

export function MemberTicketsClient({
  tickets,
  orders,
  initialOrderId = "",
  initialOrderCode = "",
  initialIntent = "",
}: MemberTicketsClientProps) {
  const router = useRouter();
  const matchedInitialOrder = orders.find(
    (o) =>
      (initialOrderId && o.id === initialOrderId) ||
      (initialOrderCode && o.order_code === initialOrderCode)
  );
  const isReportIssueIntent = initialIntent === "report_issue";
  const isWarrantyIntent = initialIntent === "warranty";

  const [showCreateForm, setShowCreateForm] = useState(
    Boolean(matchedInitialOrder || isReportIssueIntent || isWarrantyIntent || tickets.length === 0)
  );
  const [category, setCategory] = useState<TicketCategory>(
    isReportIssueIntent
      ? "order_support"
      : isWarrantyIntent || matchedInitialOrder
        ? "warranty"
        : "order_support"
  );
  const [orderId, setOrderId] = useState<string>(
    matchedInitialOrder?.id ?? ""
  );
  const [subject, setSubject] = useState<string>(() => {
    if (!matchedInitialOrder) {
      if (isReportIssueIntent) {
        return "Báo lỗi đơn hàng / key kích hoạt";
      }
      if (isWarrantyIntent) {
        return "Hỗ trợ sản phẩm / key kích hoạt";
      }
      return "";
    }
    if (isReportIssueIntent) {
      return `Báo lỗi đơn ${matchedInitialOrder.order_code}`;
    }
    return `Hỗ trợ đơn ${matchedInitialOrder.order_code}`;
  });
  const [message, setMessage] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function handlePasteImage(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = event.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (!file) continue;
        event.preventDefault();
        setErrorMsg(null);
        if (file.size > MAX_TICKET_IMAGE_BYTES) {
          setErrorMsg("Ảnh dán vào phải nhỏ hơn 5MB.");
          return;
        }
        const prepared = await compressImageForUpload(file, {
          maxDimension: 1280,
          quality: 0.78,
        });
        const formData = new FormData();
        formData.append("file", prepared);
        const res = await uploadTicketImageAction(formData);
        if (res.ok) {
          setAttachmentUrl(res.url);
        } else {
          setErrorMsg(res.error);
        }
        return;
      }
    }
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isPending) return;
    setErrorMsg(null);

    startTransition(async () => {
      const res = await createTicketAction({
        category,
        subject,
        message,
        orderId: orderId || null,
        attachmentUrl: attachmentUrl.trim(),
      });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      setSubject("");
      setMessage("");
      setAttachmentUrl("");
      setShowCreateForm(false);
      router.push(`/tickets/${res.data.ticketId}`);
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2 text-xl font-bold text-[var(--text-primary)]">
            <LifeBuoy className="h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Chat hỗ trợ trực tiếp</span>
          </h1>
          <p className="text-xs text-slate-400">
            Mở phòng chat 2 chiều với Admin — hỗ trợ gửi chữ, số mã đơn hàng / giao dịch và tải hoặc dán ảnh trực tiếp.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-xs font-semibold text-white transition hover:brightness-110"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{showCreateForm ? "Ẩn biểu mẫu" : "Mở chat hỗ trợ mới"}</span>
        </button>
      </div>

      {showCreateForm && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-[var(--accent-primary)]/35 bg-[var(--bg-secondary)] p-5 sm:p-6"
        >
          <div className="border-b border-white/10 pb-3">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Mở cuộc trò chuyện hỗ trợ mới
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Hệ thống cho phép tối đa 5 cuộc trò chuyện đang mở cùng lúc để Admin phản hồi nhanh nhất.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="ticket-category"
                className="block text-xs font-medium text-slate-200"
              >
                Loại yêu cầu
              </label>
              <select
                id="ticket-category"
                value={category}
                disabled={isPending}
                onChange={(e) => setCategory(e.target.value as TicketCategory)}
                className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3 py-2.5 text-xs text-[var(--text-primary)]"
              >
                {TICKET_CATEGORY_VALUES.map((cat) => (
                  <option key={cat} value={cat}>
                    {TICKET_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="ticket-order"
                className="block text-xs font-medium text-slate-200"
              >
                Đơn hàng liên quan (nếu có)
              </label>
              <select
                id="ticket-order"
                value={orderId}
                disabled={isPending}
                onChange={(e) => setOrderId(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3 py-2.5 text-xs text-[var(--text-primary)]"
              >
                <option value="">-- Không gắn đơn hàng cụ thể --</option>
                {orders.map((order) => (
                  <option key={order.id} value={order.id}>
                    {order.order_code} · {order.productName} (
                    {order.total_amount.toLocaleString("vi-VN")} ₫)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="ticket-subject"
              className="block text-xs font-medium text-slate-200"
            >
              Tiêu đề tóm tắt
            </label>
            <input
              id="ticket-subject"
              type="text"
              required
              minLength={3}
              maxLength={160}
              disabled={isPending}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Ví dụ: Key báo lỗi HWID / Chưa nhận được tiền nạp VietQR..."
              className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-slate-500"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="ticket-message"
              className="block text-xs font-medium text-slate-200"
            >
              Mô tả chi tiết vấn đề
            </label>
            <textarea
              id="ticket-message"
              required
              minLength={5}
              maxLength={4000}
              rows={4}
              disabled={isPending}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onPaste={(e) => void handlePasteImage(e)}
              placeholder={
                isReportIssueIntent
                  ? "Mô tả rõ lỗi gặp phải (sai key, lỗi kích hoạt, không tương thích OS...) hoặc dán ảnh màn hình (Ctrl+V) để Admin hỗ trợ..."
                  : "Nhập nội dung hỗ trợ (chữ, số mã đơn/giao dịch hoặc Ctrl+V dán ảnh trực tiếp) để Admin kiểm tra nhanh..."
              }
              className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-slate-500"
            />
          </div>

          <TicketImageAttachmentControl
            url={attachmentUrl}
            onChangeUrl={setAttachmentUrl}
            disabled={isPending}
            onError={setErrorMsg}
            inputId="ticket-attachment"
          />

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
            >
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Đang gửi...</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>Bắt đầu chat hỗ trợ</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
          Phòng chat hỗ trợ của bạn ({tickets.length})
        </h2>

        {tickets.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-8 text-center text-xs text-slate-400">
            Bạn chưa có cuộc trò chuyện hỗ trợ nào. Hãy mở chat ở khung phía trên và gửi kèm chữ, số hoặc hình ảnh minh họa.
          </div>
        ) : (
          <div className="space-y-3">
            {tickets.map((ticket) => (
              <Link
                key={ticket.id}
                href={`/tickets/${ticket.id}`}
                className="group block rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-4 transition hover:border-[var(--accent-primary)]/50"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-cyan-300">
                        {ticket.ticket_code}
                      </span>
                      <TicketStatusBadge status={ticket.status} />
                      <TicketCategoryBadge category={ticket.category} />
                      <TicketPriorityBadge priority={ticket.priority} />
                      {ticket.orderCode && (
                        <span className="rounded border border-white/10 bg-[var(--bg-primary)] px-2 py-0.5 font-mono text-[11px] text-slate-300">
                          Đơn: {ticket.orderCode}
                        </span>
                      )}
                    </div>
                    <h3 className="truncate text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-primary)]">
                      {ticket.subject}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span>
                      Cập nhật {formatTicketDateTime(ticket.last_message_at)}
                    </span>
                    <ArrowRight className="h-4 w-4 text-slate-500 group-hover:text-white" aria-hidden="true" />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

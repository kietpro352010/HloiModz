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
import { useRef, useState, useTransition } from "react";
import { createTicketAction } from "@/app/(member)/tickets/actions";
import { deleteDraftTicketImageAction } from "@/app/(member)/tickets/upload-action";
import {
  TicketImageAttachmentControl,
  prepareAndUploadTicketImageFile,
} from "@/components/member/TicketImageAttachmentControl";
import {
  TicketCategoryBadge,
  TicketPriorityBadge,
  TicketStatusBadge,
  formatTicketDateTime,
} from "@/components/shared/TicketBadges";
import type {
  OrderStatus,
  SupportTicket,
  TicketCategory,
} from "@/lib/supabase/types";
import { ORDER_STATUS_LABELS } from "@/lib/validation/order";
import {
  TICKET_CATEGORY_LABELS,
  TICKET_CATEGORY_VALUES,
} from "@/lib/validation/ticket";

export interface MemberTicketOrderOption {
  id: string;
  order_code: string;
  status?: OrderStatus;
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
  totalCount?: number;
  initialOrderId?: string;
  initialOrderCode?: string;
  initialIntent?: string;
  initialKeyId?: string;
  initialKeyIndex?: string;
}

export function MemberTicketsClient({
  tickets,
  orders,
  totalCount,
  initialOrderId = "",
  initialOrderCode = "",
  initialIntent = "",
  initialKeyId = "",
  initialKeyIndex = "",
}: MemberTicketsClientProps) {
  const router = useRouter();
  const matchedInitialOrder = orders.find(
    (o) =>
      (initialOrderId && o.id === initialOrderId) ||
      (initialOrderCode && o.order_code === initialOrderCode)
  );
  const isReportIssueIntent = initialIntent === "report_issue";
  const isWarrantyIntent = initialIntent === "warranty";
  const cleanKeyIndex =
    initialKeyIndex && /^\d+$/.test(initialKeyIndex) ? initialKeyIndex : "";

  const [showCreateForm, setShowCreateForm] = useState(
    Boolean(
      matchedInitialOrder ||
        isReportIssueIntent ||
        isWarrantyIntent ||
        tickets.length === 0
    )
  );
  const [category, setCategory] = useState<TicketCategory>(() => {
    if (initialKeyId || isWarrantyIntent) return "warranty";
    if (isReportIssueIntent) return "key_issue";
    if (matchedInitialOrder) return "order_support";
    return "order_support";
  });
  const [orderId, setOrderId] = useState<string>(
    matchedInitialOrder?.id ?? ""
  );
  const [boundKeyId, setBoundKeyId] = useState<string>(initialKeyId);
  const initialDraftSubject = (() => {
    const orderRef = matchedInitialOrder?.order_code || initialOrderCode;
    if (cleanKeyIndex && orderRef) {
      return `Bảo hành Key #${cleanKeyIndex} — Đơn ${orderRef}`;
    }
    if (!orderRef) {
      if (isReportIssueIntent) {
        return "Báo lỗi đơn hàng / key kích hoạt";
      }
      if (isWarrantyIntent) {
        return "Yêu cầu bảo hành sản phẩm / key kích hoạt";
      }
      return "";
    }
    if (isReportIssueIntent || isWarrantyIntent) {
      return `Báo lỗi / Bảo hành đơn ${orderRef}`;
    }
    return `Hỗ trợ đơn ${orderRef}`;
  })();
  const initialDraftMessage = initialKeyId
    ? `Mã tham chiếu Key cần bảo hành: ${initialKeyId}${cleanKeyIndex ? ` (Key #${cleanKeyIndex})` : ""}\nMô tả tình trạng gặp phải: `
    : "";

  const [subject, setSubject] = useState<string>(initialDraftSubject);
  const [message, setMessage] = useState<string>(initialDraftMessage);
  const autoDraftMessageRef = useRef<string>(initialDraftMessage);

  function handleSelectOrderChange(nextOrderId: string) {
    if (nextOrderId === orderId) return;
    const prevKeyId = boundKeyId;
    setOrderId(nextOrderId);
    setBoundKeyId("");

    const nextOrder = orders.find((o) => o.id === nextOrderId);
    if (!nextOrder) {
      setSubject("");
    } else if (
      category === "warranty" ||
      category === "key_issue" ||
      isReportIssueIntent ||
      isWarrantyIntent
    ) {
      setSubject(`Báo lỗi / Bảo hành đơn ${nextOrder.order_code}`);
    } else {
      setSubject(`Hỗ trợ đơn ${nextOrder.order_code}`);
    }

    setMessage((prevMsg) => {
      if (!prevMsg || prevMsg === autoDraftMessageRef.current) {
        autoDraftMessageRef.current = "";
        return "";
      }
      let cleaned = prevMsg.replace(
        /^Mã tham chiếu Key cần bảo hành:[^\n]*\n?(?:Mô tả tình trạng gặp phải:\s*)?/i,
        ""
      );
      if (prevKeyId) {
        cleaned = cleaned.replaceAll(prevKeyId, "").trim();
      }
      autoDraftMessageRef.current = "";
      return cleaned.trim();
    });
  }
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [attachmentPreviewUrl, setAttachmentPreviewUrl] = useState<
    string | null
  >(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function handlePasteImage(
    event: React.ClipboardEvent<HTMLTextAreaElement>
  ) {
    const items = event.clipboardData?.items;
    if (!items || isUploadingImage || isPending) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (!file) continue;
        event.preventDefault();
        setErrorMsg(null);
        setIsUploadingImage(true);
        try {
          const res = await prepareAndUploadTicketImageFile(file);
          if (res.ok) {
            if (
              attachmentUrl &&
              attachmentUrl !== res.url &&
              attachmentUrl.includes("/private-vault/tickets/")
            ) {
              void deleteDraftTicketImageAction(attachmentUrl).catch(
                () => undefined
              );
            }
            setAttachmentUrl(res.url);
            setAttachmentPreviewUrl(res.previewUrl);
          } else {
            setErrorMsg(res.error);
          }
        } catch {
          setErrorMsg("Không thể tải ảnh dán từ khay nhớ tạm.");
        } finally {
          setIsUploadingImage(false);
        }
        return;
      }
    }
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isPending || isUploadingImage) return;
    setErrorMsg(null);

    const actualDescription = message
      .replace(
        /^Mã tham chiếu Key cần bảo hành:[^\n]*\n?(?:Mô tả tình trạng gặp phải:\s*)?/i,
        ""
      )
      .trim();
    if (actualDescription.length < 5) {
      setErrorMsg(
        "Vui lòng nhập mô tả chi tiết tình trạng gặp phải tối thiểu 5 ký tự."
      );
      return;
    }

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
      setAttachmentPreviewUrl(null);
      setShowCreateForm(false);
      router.push(`/tickets/${res.data.ticketId}`);
      router.refresh();
    });
  };

  const displayCount = typeof totalCount === "number" ? totalCount : tickets.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2 text-xl font-bold text-[var(--text-primary)]">
            <LifeBuoy
              className="h-5 w-5 text-[var(--accent-text,var(--accent-primary))]"
              aria-hidden="true"
            />
            <span>Chat hỗ trợ trực tiếp</span>
          </h1>
          <p className="text-xs text-slate-400">
            Mở phòng chat 2 chiều với Admin — hỗ trợ bảo hành từng Key, đối soát nạp ví và dán ảnh trực tiếp vào két bảo mật.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--accent-solid,var(--accent-primary))] px-4 py-2.5 text-xs font-semibold text-white transition hover:brightness-110"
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
                onChange={(e) => handleSelectOrderChange(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3 py-2.5 text-xs text-[var(--text-primary)]"
              >
                <option value="">-- Không gắn đơn hàng cụ thể --</option>
                {orders.map((order) => (
                  <option key={order.id} value={order.id}>
                    {order.order_code} · {order.productName} (
                    {order.total_amount.toLocaleString("vi-VN")} ₫)
                    {order.status ? ` — ${ORDER_STATUS_LABELS[order.status]}` : ""}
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
                isReportIssueIntent || isWarrantyIntent
                  ? "Mô tả rõ lỗi gặp phải (sai key, lỗi kích hoạt, sai mật khẩu...) hoặc dán ảnh màn hình (Ctrl+V) để Admin đổi bảo hành nhanh..."
                  : "Nhập nội dung hỗ trợ (chữ, số mã đơn/giao dịch hoặc Ctrl+V dán ảnh trực tiếp) để Admin kiểm tra nhanh..."
              }
              className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-slate-500"
            />
          </div>

          <TicketImageAttachmentControl
            url={attachmentUrl}
            previewUrl={attachmentPreviewUrl}
            onChangeAttachment={(nextUrl, nextPreview) => {
              setAttachmentUrl(nextUrl);
              setAttachmentPreviewUrl(nextPreview ?? null);
            }}
            disabled={isPending}
            externalUploading={isUploadingImage}
            onUploadingChange={setIsUploadingImage}
            onError={setErrorMsg}
            inputId="ticket-attachment"
          />

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
                aria-hidden="true"
              />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={isPending || isUploadingImage}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--accent-solid,var(--accent-primary))] px-4 py-2.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
            >
              {isUploadingImage ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Đang tải ảnh đính kèm...</span>
                </>
              ) : isPending ? (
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
          Phòng chat hỗ trợ của bạn ({displayCount})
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
                    <h3 className="truncate text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text,var(--accent-primary))]">
                      {ticket.subject}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span>
                      Cập nhật {formatTicketDateTime(ticket.last_message_at)}
                    </span>
                    <ArrowRight
                      className="h-4 w-4 text-slate-400 group-hover:text-white"
                      aria-hidden="true"
                    />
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

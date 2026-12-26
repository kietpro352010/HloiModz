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
  TicketStatusBadge,
  formatTicketDateTime,
} from "@/components/shared/TicketBadges";
import type {
  OrderStatus,
  SupportTicket,
  TicketCategory,
} from "@/lib/supabase/types";
import { ORDER_STATUS_LABELS } from "@/lib/constants/order";
import {
  TICKET_CATEGORY_LABELS,
  TICKET_CATEGORY_VALUES,
} from "@/lib/constants/ticket";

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

const BOOSTING_QUICK_CHIPS = [
  "Hỏi tiến độ đơn cày thuê đang xử lý",
  "Cập nhật lại mật khẩu / Mã 2FA cho đơn",
  "Chuyển khoản nạp ví / thẻ cào chưa cộng",
  "Tư vấn chọn gói Cày thuê / Robux / Trái Perm",
] as const;

const WARRANTY_SYMPTOM_CHIPS = [
  "Key báo không hợp lệ / đã được sử dụng",
  "Cần gỡ khóa thiết bị (HWID) khẩn cấp",
  "Sai mật khẩu / lỗi đăng nhập tài khoản",
  "Link tải hoặc tệp bàn giao không mở được",
  "Đơn quá hạn chưa nhận được bàn giao",
] as const;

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
    if (initialKeyId || isWarrantyIntent || isReportIssueIntent) {
      return "warranty";
    }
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
  const messageTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  function handleAppendSymptomChip(symptom: string) {
    setMessage((prev) => {
      if (prev.includes(symptom)) return prev;
      const trimmedEnd = prev.replace(/\s+$/, "");
      if (!trimmedEnd) return `${symptom}. `;
      if (trimmedEnd.endsWith(":")) return `${trimmedEnd} ${symptom}. `;
      return `${trimmedEnd}\n- ${symptom}`;
    });
    messageTextareaRef.current?.focus();
  }

  const subjectTouchedRef = useRef(false);

  function handleSelectOrderChange(nextOrderId: string) {
    if (nextOrderId === orderId) return;
    const prevKeyId = boundKeyId;
    setOrderId(nextOrderId);
    setBoundKeyId("");

    const nextOrder = orders.find((o) => o.id === nextOrderId);
    if (!subjectTouchedRef.current) {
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

    const firstLine = actualDescription.split(/\r?\n/)[0]?.trim() ?? "";
    const normalizedFlat = actualDescription.replace(/\s+/g, " ").trim();
    const resolvedSubject =
      subject.trim().length >= 3
        ? subject.trim()
        : firstLine.length >= 3
          ? firstLine.slice(0, 80)
          : normalizedFlat.length >= 3
            ? normalizedFlat.slice(0, 80)
            : "Yêu cầu hỗ trợ";

    startTransition(async () => {
      const res = await createTicketAction({
        category,
        subject: resolvedSubject,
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

  const showWarrantySymptomChips =
    category === "warranty" ||
    category === "key_issue" ||
    isReportIssueIntent ||
    isWarrantyIntent;

  return (
    <div className="space-y-3 sm:space-y-5">
      <div className="vault-card flex items-center justify-between gap-2.5 rounded-2xl bg-[var(--bg-secondary)] p-3 sm:flex-wrap sm:gap-3 sm:p-5">
        <div className="min-w-0 space-y-0.5">
          <h1 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)] sm:text-xl">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-[var(--accent-primary)] sm:h-8 sm:w-8 sm:rounded-xl">
              <LifeBuoy className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
            </span>
            <span className="truncate">Chat hỗ trợ trực tiếp</span>
          </h1>
          <p className="hidden text-xs text-slate-500 sm:block">
            Nhắn trực tiếp với Admin để được hỗ trợ đơn hàng, bảo hành và nạp ví.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex min-h-8.5 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent-solid,var(--accent-primary))] px-3 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 sm:min-h-10 sm:px-4 sm:py-2"
        >
          <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
          <span>{showCreateForm ? "Đóng" : "Nhắn hỗ trợ"}</span>
        </button>
      </div>

      {showCreateForm && (
        <form
          noValidate
          onSubmit={handleSubmit}
          className="vault-card ket-fade-up space-y-2.5 rounded-2xl border border-[var(--accent-primary)]/40 bg-[var(--bg-secondary)] p-3 sm:space-y-3.5 sm:p-5"
        >
          <div className="space-y-1.5">
            <label
              htmlFor="ticket-subject"
              className="block text-xs font-medium text-slate-800"
            >
              Tiêu đề <span className="font-normal text-slate-500">(có thể để trống, tự lấy theo tin nhắn)</span>
            </label>
            <input
              id="ticket-subject"
              type="text"
              maxLength={160}
              disabled={isPending}
              value={subject}
              onChange={(e) => {
                subjectTouchedRef.current = e.target.value.trim().length > 0;
                setSubject(e.target.value);
              }}
              placeholder="Ví dụ: Hỗ trợ đơn hàng / Chưa nhận tiền nạp..."
              className="w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-slate-500"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="ticket-message"
              className="block text-xs font-medium text-slate-800"
            >
              Nội dung cần hỗ trợ <span className="text-rose-500">*</span>
            </label>

            {showWarrantySymptomChips ? (
              <div className="flex flex-wrap gap-1.5">
                {WARRANTY_SYMPTOM_CHIPS.map((chip) => {
                  const selected = message.includes(chip);
                  return (
                    <button
                      key={chip}
                      type="button"
                      disabled={isPending}
                      onClick={() => handleAppendSymptomChip(chip)}
                      className={`min-h-8 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                        selected
                          ? "border-amber-400/50 bg-amber-500/20 text-amber-800 dark:text-amber-300"
                          : "vault-surface border-slate-200 bg-[var(--bg-primary)] text-slate-600 hover:border-amber-400/40 hover:text-slate-900"
                      }`}
                    >
                      + {chip}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div
                data-testid="ticket-boosting-quick-chips"
                className="flex flex-wrap gap-1.5"
              >
                {BOOSTING_QUICK_CHIPS.map((chip) => {
                  const selected = message.includes(chip);
                  return (
                    <button
                      key={chip}
                      type="button"
                      disabled={isPending}
                      onClick={() => handleAppendSymptomChip(chip)}
                      className={`min-h-8 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                        selected
                          ? "border-blue-400/60 bg-blue-500/15 text-[#1447E6] dark:text-blue-300"
                          : "vault-surface border-slate-200 bg-[var(--bg-primary)] text-slate-600 hover:border-blue-300 hover:text-[#1447E6]"
                      }`}
                    >
                      + {chip}
                    </button>
                  );
                })}
              </div>
            )}

            <textarea
              ref={messageTextareaRef}
              id="ticket-message"
              required
              minLength={5}
              maxLength={4000}
              rows={3}
              disabled={isPending}
              value={message}
              aria-invalid={Boolean(errorMsg)}
              aria-describedby={errorMsg ? "ticket-form-error" : undefined}
              onChange={(e) => setMessage(e.target.value)}
              onPaste={(e) => void handlePasteImage(e)}
              placeholder="Nhập câu hỏi hoặc vấn đề cần hỗ trợ (có thể Ctrl+V dán ảnh trực tiếp)..."
              className="vault-surface w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-slate-500"
            />
          </div>

          <details
            open={Boolean(
              matchedInitialOrder || isReportIssueIntent || isWarrantyIntent
            )}
            className="rounded-xl border border-slate-200 bg-[var(--surface-inset)] px-3 py-2 text-xs"
          >
            <summary className="cursor-pointer font-medium text-slate-700 select-none">
              Gắn đơn hàng / Phân loại (tùy chọn)
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="ticket-category"
                  className="block text-[11px] font-medium text-slate-700"
                >
                  Loại yêu cầu
                </label>
                <select
                  id="ticket-category"
                  value={category}
                  disabled={isPending}
                  onChange={(e) => setCategory(e.target.value as TicketCategory)}
                  className="w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-2 text-xs text-[var(--text-primary)]"
                >
                  {TICKET_CATEGORY_VALUES.map((cat) => (
                    <option key={cat} value={cat}>
                      {TICKET_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="ticket-order"
                  className="block text-[11px] font-medium text-slate-700"
                >
                  Đơn hàng liên quan
                </label>
                <select
                  id="ticket-order"
                  value={orderId}
                  disabled={isPending}
                  onChange={(e) => handleSelectOrderChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-2 text-xs text-[var(--text-primary)]"
                >
                  <option value="">-- Không chọn đơn hàng --</option>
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
          </details>

          {errorMsg && (
            <div
              id="ticket-form-error"
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-500/10 p-3 text-xs text-rose-700"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
                aria-hidden="true"
              />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex flex-wrap items-start justify-between gap-2 pt-1">
            <div className="min-w-0 flex-1">
              <TicketImageAttachmentControl
                compact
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
            </div>

            <button
              type="submit"
              disabled={isPending || isUploadingImage}
              className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-xl bg-[var(--accent-solid,var(--accent-primary))] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
            >
              {isUploadingImage ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Đang tải ảnh...</span>
                </>
              ) : isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Đang gửi...</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Gửi tin nhắn</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-600 sm:text-sm">
            Cuộc trò chuyện ({displayCount})
          </h2>
        </div>

        {tickets.length === 0 ? (
          <div className="vault-card rounded-2xl bg-[var(--bg-secondary)] p-7 text-center text-xs text-slate-500">
            Chưa có cuộc trò chuyện nào. Bấm{" "}
            <strong className="text-slate-800">Nhắn hỗ trợ</strong> để bắt đầu.
          </div>
        ) : (
          <div className="vault-card divide-y divide-slate-200 overflow-hidden rounded-2xl bg-[var(--bg-secondary)]">
            {tickets.map((ticket) => {
              const hasStaffReply = ticket.status === "staff_replied";
              const isWaiting =
                ticket.status === "open" || ticket.status === "member_replied";
              const isDone =
                ticket.status === "resolved" || ticket.status === "closed";

              return (
                <Link
                  key={ticket.id}
                  href={`/tickets/${ticket.id}`}
                  className={`group flex items-center justify-between gap-2.5 px-3 py-2.5 transition-colors hover:bg-blue-50/50 sm:gap-3 sm:px-4 sm:py-3.5 ${
                    hasStaffReply ? "bg-blue-50/40" : ""
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <span
                      aria-hidden="true"
                      className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                        hasStaffReply
                          ? "bg-[var(--accent-primary)] ring-4 ring-blue-500/15"
                          : isWaiting
                            ? "bg-amber-500"
                            : isDone
                              ? "bg-emerald-500"
                              : "bg-slate-400"
                      }`}
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <h3 className="truncate text-xs font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text,var(--accent-primary))] sm:text-sm">
                        {ticket.subject}
                      </h3>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <TicketStatusBadge status={ticket.status} />
                        {ticket.orderCode && (
                          <span className="rounded-md border border-slate-200 bg-[var(--surface-inset)] px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                            #{ticket.orderCode}
                          </span>
                        )}
                        <span className="text-[10.5px] text-slate-500 sm:hidden">
                          · {formatTicketDateTime(ticket.last_message_at)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 text-[11px] text-slate-500">
                    <span className="hidden whitespace-nowrap sm:inline">
                      {formatTicketDateTime(ticket.last_message_at)}
                    </span>
                    <ArrowRight
                      className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent-primary)]"
                      aria-hidden="true"
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

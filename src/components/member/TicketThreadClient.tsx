"use client";

import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  User,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  replyTicketAction,
  setMyTicketStatusAction,
} from "@/app/(member)/tickets/actions";
import { deleteDraftTicketImageAction } from "@/app/(member)/tickets/upload-action";
import {
  TicketAttachmentBubble,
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
  SupportTicket,
  SupportTicketMessage,
} from "@/lib/supabase/types";

interface TicketThreadClientProps {
  ticket: SupportTicket;
  messages: SupportTicketMessage[];
  orderCode: string | null;
  hasOlderMessages?: boolean;
}

export function TicketThreadClient({
  ticket,
  messages,
  orderCode,
  hasOlderMessages = false,
}: TicketThreadClientProps) {
  const router = useRouter();
  const [replyText, setReplyText] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [attachmentPreviewUrl, setAttachmentPreviewUrl] = useState<
    string | null
  >(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isRefreshing, startRefreshTransition] = useTransition();

  const isClosed = ticket.status === "closed";
  const isResolved = ticket.status === "resolved";

  async function handlePasteImage(
    event: React.ClipboardEvent<HTMLTextAreaElement>
  ) {
    const items = event.clipboardData?.items;
    if (!items || isUploadingImage || isPending || isClosed) return;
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

  const handleReply = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isPending || isUploadingImage || isClosed) return;
    setErrorMsg(null);
    setStatusFeedback(null);

    startTransition(async () => {
      const res = await replyTicketAction({
        ticketId: ticket.id,
        message: replyText,
        attachmentUrl: attachmentUrl.trim(),
      });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      setReplyText("");
      setAttachmentUrl("");
      setAttachmentPreviewUrl(null);
      router.refresh();
    });
  };

  const handleStatusToggle = (nextStatus: "resolved" | "open") => {
    if (isPending || isClosed) return;
    setErrorMsg(null);
    setStatusFeedback(null);

    startTransition(async () => {
      const res = await setMyTicketStatusAction({
        ticketId: ticket.id,
        status: nextStatus,
      });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      setStatusFeedback(
        nextStatus === "resolved"
          ? "Đã đánh dấu yêu cầu hỗ trợ hoàn tất."
          : "Đã mở lại phiên hỗ trợ."
      );
      router.refresh();
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/tickets"
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3.5 py-2 text-xs font-medium text-slate-800 transition hover:border-slate-200 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Danh sách Ticket</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isRefreshing}
            onClick={() =>
              startRefreshTransition(() => {
                router.refresh();
              })
            }
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 py-2 text-xs font-medium text-slate-800 transition hover:border-slate-200 hover:text-slate-900 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>Làm mới tin nhắn</span>
          </button>

          {orderCode && (
            <Link
              href={`/orders/${encodeURIComponent(orderCode)}`}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3.5 py-2 font-mono text-xs text-sky-700 transition hover:border-sky-200"
            >
              <span>Đơn {orderCode}</span>
            </Link>
          )}

          {!isClosed &&
            (isResolved ? (
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleStatusToggle("open")}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/25 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mở lại Ticket</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleStatusToggle("resolved")}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-500/25 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Đánh dấu đã giải quyết</span>
              </button>
            ))}
        </div>
      </div>

      {statusFeedback && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-500/10 p-3 text-xs text-emerald-700"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          <span>{statusFeedback}</span>
        </div>
      )}

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-bold text-sky-700">
            {ticket.ticket_code}
          </span>
          <TicketStatusBadge status={ticket.status} />
          <TicketCategoryBadge category={ticket.category} />
          <TicketPriorityBadge priority={ticket.priority} />
        </div>
        <h1 className="text-lg font-bold text-[var(--text-primary)]">
          {ticket.subject}
        </h1>
        <p className="text-xs text-slate-500">
          Tạo lúc {formatTicketDateTime(ticket.created_at)} · Cập nhật cuối{" "}
          {formatTicketDateTime(ticket.last_message_at)}
        </p>
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
            Lịch sử trao đổi ({messages.length} tin gần nhất)
          </h2>
          {hasOlderMessages && (
            <Link
              href={`/tickets/${encodeURIComponent(ticket.id)}?all=1`}
              className="text-[11px] font-semibold text-sky-700 hover:underline"
            >
              Xem toàn bộ tin nhắn cũ hơn →
            </Link>
          )}
        </div>

        <div className="space-y-3">
          {messages.map((msg) => {
            const isStaffMsg =
              msg.sender_role === "admin" || msg.sender_role === "staff";
            return (
              <div
                key={msg.id}
                className={`rounded-2xl border p-4 text-xs ${
                  isStaffMsg
                    ? "border-cyan-500/30 bg-cyan-500/10"
                    : "border-slate-200 bg-[var(--bg-primary)]"
                }`}
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    {isStaffMsg ? (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
                        <span className="text-sky-700">
                          {msg.sender_role === "admin"
                            ? "Quản trị viên (Admin)"
                            : "Nhân viên hỗ trợ (Staff)"}
                        </span>
                      </>
                    ) : (
                      <>
                        <User className="h-3.5 w-3.5 text-[var(--accent-text,var(--accent-primary))]" aria-hidden="true" />
                        <span className="text-slate-800">Bạn</span>
                      </>
                    )}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {formatTicketDateTime(msg.created_at)}
                  </span>
                </div>

                <p className="whitespace-pre-wrap leading-relaxed text-slate-800">
                  {msg.body}
                </p>

                {msg.attachment_url && (
                  <TicketAttachmentBubble url={msg.attachment_url} />
                )}
              </div>
            );
          })}
        </div>
      </section>

      {isClosed ? (
        <div className="flex items-center gap-2.5 rounded-2xl border border-slate-500/30 bg-slate-500/10 p-4 text-xs text-slate-600">
          <Lock className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          <span>
            Ticket này đã được Admin đóng vĩnh viễn. Nếu phát sinh vấn đề mới, vui lòng{" "}
            <Link href="/tickets" className="font-semibold text-slate-900 underline">
              tạo ticket mới
            </Link>
            .
          </span>
        </div>
      ) : (
        <form
          onSubmit={handleReply}
          className="space-y-3 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-5"
        >
          <label
            htmlFor="member-ticket-reply"
            className="block text-xs font-semibold text-slate-800"
          >
            Nhắn tin trực tiếp (hỗ trợ chữ, số mã đơn &amp; hình ảnh)
          </label>
          <textarea
            id="member-ticket-reply"
            rows={3}
            required
            maxLength={4000}
            disabled={isPending}
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            onPaste={(e) => void handlePasteImage(e)}
            placeholder="Nhập tin nhắn chữ, số (mã đơn, số tiền) hoặc Ctrl+V dán ảnh trực tiếp..."
            className="w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-slate-500"
          />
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
            inputId="member-ticket-reply-attachment"
          />

          {errorMsg && (
            <div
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

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isPending || isUploadingImage || !replyText.trim()}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--accent-solid,var(--accent-primary))] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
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
                  <span>Gửi tin nhắn</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

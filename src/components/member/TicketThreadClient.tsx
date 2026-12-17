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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/tickets"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Danh sách Ticket</span>
        </Link>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            disabled={isRefreshing}
            onClick={() =>
              startRefreshTransition(() => {
                router.refresh();
              })
            }
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-medium text-slate-800 transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Làm mới</span>
          </button>

          {orderCode && (
            <Link
              href={`/orders/${encodeURIComponent(orderCode)}`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 font-mono text-[11px] font-semibold text-[var(--accent-primary)] transition hover:bg-blue-100/70 sm:text-xs"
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
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-800 transition hover:bg-amber-100/70 disabled:opacity-50 sm:text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mở lại</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleStatusToggle("resolved")}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100/70 disabled:opacity-50 sm:text-xs"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Đã giải quyết</span>
              </button>
            ))}
        </div>
      </div>

      {statusFeedback && (
        <div
          role="status"
          className="ket-pop-in flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>{statusFeedback}</span>
        </div>
      )}

      {/* Unified Messenger-Style Support Chat Container */}
      <section className="vault-card overflow-hidden rounded-2xl bg-[var(--bg-secondary)]">
        {/* Compact Chat Header */}
        <header className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 bg-[var(--bg-secondary)] px-4 py-3.5 sm:px-5">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-xs font-bold text-[var(--accent-primary)]">
                {ticket.ticket_code}
              </span>
              <TicketStatusBadge status={ticket.status} />
              <TicketCategoryBadge category={ticket.category} />
              <span className="hidden sm:inline-flex">
                <TicketPriorityBadge priority={ticket.priority} />
              </span>
            </div>
            <h1 className="text-sm font-bold text-[var(--text-primary)] sm:text-base">
              {ticket.subject}
            </h1>
            <p className="text-[11px] text-slate-500">
              Tạo lúc {formatTicketDateTime(ticket.created_at)} · Cập nhật{" "}
              {formatTicketDateTime(ticket.last_message_at)}
            </p>
          </div>
          {hasOlderMessages && (
            <Link
              href={`/tickets/${encodeURIComponent(ticket.id)}?all=1`}
              className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-primary)] hover:underline"
            >
              Xem tin cũ hơn →
            </Link>
          )}
        </header>

        {/* 2-Sided Split Chat Stream: Admin LEFT · User RIGHT (Ocean Blue) */}
        <div
          data-testid="member-chat-thread"
          className="scroll-panel max-h-[520px] space-y-3 bg-[var(--surface-inset)] px-3 py-4 sm:px-5"
        >
          {messages.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              Chưa có tin nhắn nào trong phòng hỗ trợ này.
            </p>
          ) : (
            messages.map((msg) => {
              const isStaffMsg =
                msg.sender_role === "admin" || msg.sender_role === "staff";

              if (isStaffMsg) {
                return (
                  <div
                    key={msg.id}
                    data-sender="support"
                    className="ket-msg-in flex items-end gap-2 pr-6 sm:pr-14"
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-blue-50 text-[var(--accent-primary)]"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 max-w-[88%] space-y-1 sm:max-w-[78%]">
                      <div className="flex flex-wrap items-center gap-1.5 px-1 text-[10.5px] text-slate-500">
                        <span className="font-semibold text-[var(--accent-primary)]">
                          {msg.sender_role === "admin"
                            ? "Admin Hỗ trợ"
                            : "Nhân viên Hỗ trợ"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatTicketDateTime(msg.created_at)}</span>
                      </div>
                      <div className="rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-slate-800 shadow-2xs sm:text-[13px]">
                        <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                        {msg.attachment_url && (
                          <TicketAttachmentBubble url={msg.attachment_url} />
                        )}
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={msg.id}
                  data-sender="self"
                  className="ket-msg-in flex justify-end pl-6 sm:pl-14"
                >
                  <div className="min-w-0 max-w-[88%] space-y-1 sm:max-w-[78%]">
                    <div className="flex items-center justify-end gap-1.5 px-1 text-[10.5px] text-slate-500">
                      <span>{formatTicketDateTime(msg.created_at)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                        <User className="h-3 w-3" aria-hidden="true" />
                        <span>Bạn</span>
                      </span>
                    </div>
                    <div className="rounded-2xl rounded-br-sm bg-[#1447E6] px-3.5 py-2.5 text-xs leading-relaxed text-white shadow-xs dark:bg-[#2563EB] sm:text-[13px]">
                      <p className="whitespace-pre-wrap break-words text-white">
                        {msg.body}
                      </p>
                      {msg.attachment_url && (
                        <TicketAttachmentBubble
                          url={msg.attachment_url}
                          tone="outgoing"
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Clean Composer Footer */}
        <div className="border-t border-slate-200 bg-[var(--bg-secondary)] p-3.5 sm:p-4">
          {isClosed ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-[var(--surface-inset)] p-3 text-xs text-slate-600">
              <Lock className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
              <span>
                Phòng chat đã được Admin đóng. Nếu cần hỗ trợ thêm, vui lòng{" "}
                <Link
                  href="/tickets"
                  className="font-semibold text-[var(--accent-primary)] underline"
                >
                  tạo ticket mới
                </Link>
                .
              </span>
            </div>
          ) : (
            <form onSubmit={handleReply} className="space-y-2.5">
              <label htmlFor="member-ticket-reply" className="visually-hidden">
                Nhắn tin trực tiếp với hỗ trợ
              </label>
              <textarea
                id="member-ticket-reply"
                rows={2}
                required
                maxLength={4000}
                disabled={isPending}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    (e.ctrlKey || e.metaKey) &&
                    e.key === "Enter" &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    if (replyText.trim() && !isPending && !isUploadingImage) {
                      e.currentTarget.form?.requestSubmit();
                    }
                  }
                }}
                onPaste={(e) => void handlePasteImage(e)}
                placeholder="Nhập tin nhắn... (Ctrl+Enter để gửi nhanh · Ctrl+V dán ảnh)"
                className="w-full rounded-xl border border-slate-200 bg-[var(--surface-inset)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-slate-500 focus:border-[var(--accent-primary)] focus:bg-[var(--bg-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/20 sm:text-[13px]"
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
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-rose-500"
                    aria-hidden="true"
                  />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="hidden text-[11px] text-slate-500 sm:inline">
                  Nhấn Ctrl + Enter để gửi nhanh
                </span>
                <button
                  type="submit"
                  disabled={isPending || isUploadingImage || !replyText.trim()}
                  className="ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[var(--accent-solid,var(--accent-primary))] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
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
        </div>
      </section>
    </div>
  );
}

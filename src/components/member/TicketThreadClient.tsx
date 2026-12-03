"use client";

import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Lock,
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
import { uploadTicketImageAction } from "@/app/(member)/tickets/upload-action";
import {
  TicketAttachmentBubble,
  TicketImageAttachmentControl,
} from "@/components/member/TicketImageAttachmentControl";
import { compressImageForUpload } from "@/lib/utils/image-compression";
import { MAX_TICKET_IMAGE_BYTES } from "@/lib/utils/ticket-image";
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
}

export function TicketThreadClient({
  ticket,
  messages,
  orderCode,
}: TicketThreadClientProps) {
  const router = useRouter();
  const [replyText, setReplyText] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const isClosed = ticket.status === "closed";
  const isResolved = ticket.status === "resolved";

  const handleReply = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isPending || isClosed) return;
    setErrorMsg(null);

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
      router.refresh();
    });
  };

  const handleStatusToggle = (nextStatus: "resolved" | "open") => {
    if (isPending || isClosed) return;
    setErrorMsg(null);

    startTransition(async () => {
      const res = await setMyTicketStatusAction({
        ticketId: ticket.id,
        status: nextStatus,
      });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      router.refresh();
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/tickets"
          className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-white/25 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Danh sách Ticket</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {orderCode && (
            <Link
              href={`/orders/${encodeURIComponent(orderCode)}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 font-mono text-xs text-cyan-300 transition hover:border-cyan-400/50"
            >
              <span>Đơn {orderCode}</span>
            </Link>
          )}

          {!isClosed && (
            isResolved ? (
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleStatusToggle("open")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mở lại Ticket</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleStatusToggle("resolved")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Đánh dấu đã giải quyết</span>
              </button>
            )
          )}
        </div>
      </div>

      <section className="space-y-3 rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-bold text-cyan-300">
            {ticket.ticket_code}
          </span>
          <TicketStatusBadge status={ticket.status} />
          <TicketCategoryBadge category={ticket.category} />
          <TicketPriorityBadge priority={ticket.priority} />
        </div>
        <h1 className="text-lg font-bold text-[var(--text-primary)]">
          {ticket.subject}
        </h1>
        <p className="text-xs text-slate-400">
          Tạo lúc {formatTicketDateTime(ticket.created_at)} · Cập nhật cuối{" "}
          {formatTicketDateTime(ticket.last_message_at)}
        </p>
      </section>

      <section className="space-y-3 rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5">
        <h2 className="border-b border-white/10 pb-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
          Lịch sử trao đổi ({messages.length})
        </h2>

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
                    : "border-white/10 bg-[var(--bg-primary)]"
                }`}
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    {isStaffMsg ? (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                        <span className="text-cyan-200">
                          {msg.sender_role === "admin"
                            ? "Quản trị viên (Admin)"
                            : "Nhân viên hỗ trợ (Staff)"}
                        </span>
                      </>
                    ) : (
                      <>
                        <User className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
                        <span className="text-slate-200">Bạn</span>
                      </>
                    )}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {formatTicketDateTime(msg.created_at)}
                  </span>
                </div>

                <p className="whitespace-pre-wrap leading-relaxed text-slate-200">
                  {msg.body}
                </p>

                {msg.attachment_url && msg.attachment_url.startsWith("https://") && (
                  <TicketAttachmentBubble url={msg.attachment_url} />
                )}
              </div>
            );
          })}
        </div>
      </section>

      {isClosed ? (
        <div className="flex items-center gap-2.5 rounded-2xl border border-slate-500/30 bg-slate-500/10 p-4 text-xs text-slate-300">
          <Lock className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <span>
            Ticket này đã được Admin đóng vĩnh viễn. Nếu phát sinh vấn đề mới, vui lòng{" "}
            <Link href="/tickets" className="font-semibold text-white underline">
              tạo ticket mới
            </Link>
            .
          </span>
        </div>
      ) : (
        <form
          onSubmit={handleReply}
          className="space-y-3 rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5"
        >
          <label
            htmlFor="member-ticket-reply"
            className="block text-xs font-semibold text-slate-200"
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
            onPaste={async (e) => {
              const items = e.clipboardData?.items;
              if (!items) return;
              for (const item of Array.from(items)) {
                if (item.type.startsWith("image/")) {
                  const file = item.getAsFile();
                  if (!file) continue;
                  e.preventDefault();
                  setErrorMsg(null);
                  if (file.size > MAX_TICKET_IMAGE_BYTES) {
                    setErrorMsg("Ảnh dán vào phải nhỏ hơn 5MB.");
                    return;
                  }
                  const prepared = await compressImageForUpload(file, {
                    maxDimension: 1280,
                    quality: 0.78,
                  });
                  const fd = new FormData();
                  fd.append("file", prepared);
                  const res = await uploadTicketImageAction(fd);
                  if (res.ok) {
                    setAttachmentUrl(res.url);
                  } else {
                    setErrorMsg(res.error);
                  }
                  return;
                }
              }
            }}
            placeholder="Nhập tin nhắn chữ, số (mã đơn, số tiền) hoặc Ctrl+V dán ảnh trực tiếp..."
            className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-slate-500"
          />
          <TicketImageAttachmentControl
            url={attachmentUrl}
            onChangeUrl={setAttachmentUrl}
            disabled={isPending}
            onError={setErrorMsg}
            inputId="member-ticket-reply-attachment"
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

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isPending || !replyText.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
            >
              {isPending ? (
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

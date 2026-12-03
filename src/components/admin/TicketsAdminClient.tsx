"use client";

import {
  AlertCircle,
  Loader2,
  MessageSquare,
  Send,
  ShieldCheck,
  ShoppingBag,
  User,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import {
  adminReplyTicketAction,
  adminSetTicketStatusAction,
} from "@/app/admin/tickets/actions";
import { uploadTicketImageAction } from "@/app/(member)/tickets/upload-action";
import {
  TicketAttachmentBubble,
  TicketImageAttachmentControl,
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
  TicketStatus,
} from "@/lib/supabase/types";
import { compressImageForUpload } from "@/lib/utils/image-compression";
import { MAX_TICKET_IMAGE_BYTES } from "@/lib/utils/ticket-image";
import {
  TICKET_STATUS_LABELS,
  TICKET_STATUS_VALUES,
} from "@/lib/validation/ticket";

export interface AdminTicketListItem extends SupportTicket {
  memberLabel: string;
  orderCode: string | null;
}

interface TicketsAdminClientProps {
  tickets: AdminTicketListItem[];
  selectedTicket: AdminTicketListItem | null;
  messages: SupportTicketMessage[];
  statusFilter: string;
  searchQuery: string;
}

export function TicketsAdminClient({
  tickets,
  selectedTicket,
  messages,
  statusFilter,
  searchQuery,
}: TicketsAdminClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [replyText, setReplyText] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [searchInput, setSearchInput] = useState(searchQuery);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const navigateWith = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams?.toString() ?? "");
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const handleReply = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedTicket || isPending) return;
    setErrorMsg(null);

    startTransition(async () => {
      const res = await adminReplyTicketAction({
        ticketId: selectedTicket.id,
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

  const handleChangeStatus = (status: TicketStatus) => {
    if (!selectedTicket || isPending) return;
    setErrorMsg(null);

    startTransition(async () => {
      const res = await adminSetTicketStatusAction({
        ticketId: selectedTicket.id,
        status,
      });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#121217] p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/15">
            <MessageSquare className="h-5 w-5 text-cyan-300" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#FAFAFA]">
              Hỗ trợ khách hàng
            </h1>
            <p className="text-xs text-slate-400">
              Đoạn chat trực tiếp với từng khách hàng (chữ, số mã đơn và hình ảnh). Hoàn tiền đơn thực hiện ở mục Lịch sử → Đơn hàng.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            navigateWith({ q: searchInput.trim() || null, ticketId: null });
          }}
          className="flex items-center gap-2"
        >
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm mã TCK-, tiêu đề..."
            className="w-56 rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs text-[#FAFAFA] placeholder:text-slate-500"
          />
          <button
            type="submit"
            className="rounded-xl border border-white/15 bg-[#09090B] px-3 py-2 text-xs font-medium text-slate-200 hover:border-white/30"
          >
            Tìm
          </button>
        </form>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {[
          { key: "", label: "Tất cả" },
          { key: "pending", label: "Cần xử lý" },
          { key: "staff_replied", label: "Đã phản hồi" },
          { key: "resolved", label: "Đã giải quyết" },
          { key: "closed", label: "Đã đóng" },
        ].map((tab) => {
          const active = statusFilter === tab.key;
          return (
            <button
              key={tab.key || "all"}
              type="button"
              onClick={() =>
                navigateWith({ status: tab.key || null, ticketId: null })
              }
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-white"
                  : "border-white/10 bg-[#121217] text-slate-300 hover:border-white/25"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left List */}
        <section className="space-y-2.5 lg:col-span-5">
          {tickets.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#121217] p-8 text-center text-xs text-slate-400">
              Không có ticket nào trong bộ lọc này.
            </div>
          ) : (
            tickets.map((t) => {
              const selected = selectedTicket?.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => navigateWith({ ticketId: t.id })}
                  className={`block w-full rounded-2xl border p-4 text-left transition ${
                    selected
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/15"
                      : "border-white/10 bg-[#121217] hover:border-white/25"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-cyan-300">
                      {t.ticket_code}
                    </span>
                    <TicketStatusBadge status={t.status} />
                  </div>
                  <p className="mt-1.5 line-clamp-1 text-xs font-semibold text-[#FAFAFA]">
                    {t.subject}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span>{t.memberLabel}</span>
                    <span>{formatTicketDateTime(t.last_message_at)}</span>
                  </div>
                </button>
              );
            })
          )}
        </section>

        {/* Right Detail & Thread */}
        <section className="lg:col-span-7">
          {!selectedTicket ? (
            <div className="rounded-2xl border border-white/10 bg-[#121217] p-8 text-center text-xs text-slate-400">
              Chọn một ticket ở danh sách bên trái để xem chi tiết và trả lời.
            </div>
          ) : (
            <div className="space-y-4 rounded-2xl border border-white/10 bg-[#121217] p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-cyan-300">
                      {selectedTicket.ticket_code}
                    </span>
                    <TicketStatusBadge status={selectedTicket.status} />
                    <TicketCategoryBadge category={selectedTicket.category} />
                    <TicketPriorityBadge priority={selectedTicket.priority} />
                  </div>
                  <h2 className="text-base font-bold text-[#FAFAFA]">
                    {selectedTicket.subject}
                  </h2>
                  <p className="text-xs text-slate-400">
                    Khách hàng:{" "}
                    <span className="font-medium text-slate-200">
                      {selectedTicket.memberLabel}
                    </span>
                  </p>
                </div>

                <div className="flex flex-col items-end gap-2">
                  <select
                    aria-label="Cập nhật trạng thái ticket"
                    disabled={isPending}
                    value={selectedTicket.status}
                    onChange={(e) =>
                      handleChangeStatus(e.target.value as TicketStatus)
                    }
                    className="rounded-xl border border-white/15 bg-[#09090B] px-3 py-1.5 text-xs font-semibold text-[#FAFAFA]"
                  >
                    {TICKET_STATUS_VALUES.map((st) => (
                      <option key={st} value={st}>
                        {TICKET_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>

                  {selectedTicket.orderCode && (
                    <Link
                      href={`/admin/transactions?tab=orders&q=${encodeURIComponent(
                        selectedTicket.orderCode
                      )}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
                    >
                      <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        Mở đơn {selectedTicket.orderCode}
                      </span>
                    </Link>
                  )}
                </div>
              </div>

              <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
                {messages.map((msg) => {
                  const isStaffMsg =
                    msg.sender_role === "admin" || msg.sender_role === "staff";
                  return (
                    <div
                      key={msg.id}
                      className={`rounded-2xl border p-3.5 text-xs ${
                        isStaffMsg
                          ? "border-cyan-500/30 bg-cyan-500/10"
                          : "border-white/10 bg-[#09090B]"
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          {isStaffMsg ? (
                            <>
                              <ShieldCheck className="h-3.5 w-3.5 text-cyan-300" />
                              <span className="text-cyan-200">
                                {msg.sender_role === "admin"
                                  ? "Admin"
                                  : "Staff"}
                              </span>
                            </>
                          ) : (
                            <>
                              <User className="h-3.5 w-3.5 text-violet-300" />
                              <span className="text-slate-200">
                                {selectedTicket.memberLabel}
                              </span>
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

                      {msg.attachment_url &&
                        msg.attachment_url.startsWith("https://") && (
                          <TicketAttachmentBubble url={msg.attachment_url} />
                        )}
                    </div>
                  );
                })}
              </div>

              {selectedTicket.status === "closed" ? (
                <p className="rounded-xl border border-slate-500/30 bg-slate-500/10 p-3 text-xs text-slate-300">
                  Phiên hỗ trợ đang ở trạng thái Đã đóng. Đổi trạng thái ở góc trên để mở lại nếu cần phản hồi tiếp.
                </p>
              ) : (
                <form
                  onSubmit={handleReply}
                  className="space-y-3 border-t border-white/10 pt-4 text-xs"
                >
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      "Đã tiếp nhận yêu cầu của bạn và đang kiểm tra chi tiết.",
                      "Đã kiểm tra và xử lý xong đơn hàng, bạn vui lòng kiểm tra lại nhé.",
                      "Vấn đề đã được hỗ trợ hoàn tất, cần thêm gì bạn cứ nhắn tại đây.",
                    ].map((tpl) => (
                      <button
                        key={tpl}
                        type="button"
                        disabled={isPending}
                        onClick={() => setReplyText(tpl)}
                        className="rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1 text-left text-[11px] text-slate-300 transition hover:border-cyan-400/50 hover:text-white"
                      >
                        + {tpl.slice(0, 40)}...
                      </button>
                    ))}
                  </div>
                  <textarea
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
                    placeholder="Nhập tin nhắn trả lời khách (chữ, số hoặc Ctrl+V dán ảnh trực tiếp)..."
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA] placeholder:text-slate-500"
                  />
                  <TicketImageAttachmentControl
                    url={attachmentUrl}
                    onChangeUrl={setAttachmentUrl}
                    disabled={isPending}
                    onError={setErrorMsg}
                    inputId="admin-ticket-attachment"
                  />

                  {errorMsg && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {selectedTicket.status !== "resolved" && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleChangeStatus("resolved")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3.5 py-2 font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                      >
                        <span>Đánh dấu Đã giải quyết</span>
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={isPending || !replyText.trim()}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#8B5CF6] px-4 py-2 font-semibold text-white transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
                    >
                      {isPending ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Đang gửi...</span>
                        </>
                      ) : (
                        <>
                          <Send className="h-4 w-4" />
                          <span>Gửi phản hồi khách</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

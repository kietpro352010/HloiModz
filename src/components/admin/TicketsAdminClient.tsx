"use client";

import {
  AlertCircle,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldCheck,
  ShoppingBag,
  User,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { replaceOrderKeyWarrantyAction } from "@/app/admin/orders/actions";
import {
  adminReplyTicketAction,
  adminSetTicketStatusAction,
} from "@/app/admin/tickets/actions";
import {
  deleteDraftTicketImageAction,
  uploadTicketImageAction,
} from "@/app/(member)/tickets/upload-action";
import { AdminConfirmDialog } from "@/components/admin/AdminDialog";
import { AdminFeedbackBanner } from "@/components/admin/AdminFeedbackBanner";
import {
  TicketAttachmentBubble,
  TicketImageAttachmentControl,
} from "@/components/member/TicketImageAttachmentControl";
import { PaginationBar } from "@/components/shared/PaginationBar";
import {
  TicketCategoryBadge,
  TicketPriorityBadge,
  TicketStatusBadge,
  formatTicketDateTime,
} from "@/components/shared/TicketBadges";
import type {
  OrderKeyRow,
  OrderStatus,
  SupportTicket,
  SupportTicketMessage,
  TicketStatus,
} from "@/lib/supabase/types";
import { compressImageForUpload } from "@/lib/utils/image-compression";
import { DEFAULT_PAGE_SIZE } from "@/lib/utils/pagination";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";
import { MAX_TICKET_IMAGE_BYTES } from "@/lib/utils/ticket-image";
import {
  TICKET_STATUS_LABELS,
  TICKET_STATUS_VALUES,
} from "@/lib/validation/ticket";

const MAX_RAW_CLIPBOARD_IMAGE_BYTES = 15 * 1024 * 1024;

export interface AdminTicketListItem extends SupportTicket {
  memberLabel: string;
  orderCode: string | null;
}

export interface AdminTicketLinkedOrderSummary {
  id: string;
  order_code: string;
  productName: string;
  quantity: number;
  total_amount: number;
  status: OrderStatus;
  canReplaceFifoKey: boolean;
  deliveredKeys: OrderKeyRow[];
}

interface TicketsAdminClientProps {
  tickets: AdminTicketListItem[];
  selectedTicket: AdminTicketListItem | null;
  linkedOrder?: AdminTicketLinkedOrderSummary | null;
  messages: SupportTicketMessage[];
  statusFilter: string;
  searchQuery: string;
  currentPage?: number;
  totalPages?: number;
  totalItems?: number;
}

function maskWarrantyKey(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 6) return "••••••••";
  return `••••••••••••${trimmed.slice(-4)}`;
}

export function TicketsAdminClient({
  tickets,
  selectedTicket,
  linkedOrder = null,
  messages,
  statusFilter,
  searchQuery,
  currentPage = 1,
  totalPages = 1,
  totalItems,
}: TicketsAdminClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const threadSectionRef = useRef<HTMLElement | null>(null);
  const replyTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [replyText, setReplyText] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [attachmentPreviewUrl, setAttachmentPreviewUrl] = useState<string | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [searchInput, setSearchInput] = useState(searchQuery);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [revealedKeyIds, setRevealedKeyIds] = useState<Record<string, boolean>>({});
  const [replaceKeyTarget, setReplaceKeyTarget] = useState<OrderKeyRow | null>(null);
  const [replaceKeyReason, setReplaceKeyReason] = useState("");
  const [isPending, startTransition] = useTransition();
  const previousSelectedIdRef = useRef<string | null>(selectedTicket?.id ?? null);

  const reportedKeyNumbers = useMemo(() => {
    const matched = new Set<number>();
    if (!linkedOrder || linkedOrder.deliveredKeys.length === 0) {
      return matched;
    }
    const maxKeyNum = linkedOrder.deliveredKeys.length;
    const customerCorpus = [
      selectedTicket?.subject ?? "",
      ...messages
        .filter((m) => m.sender_role !== "admin" && m.sender_role !== "staff")
        .map((m) => m.body),
    ].join("\n");

    if (!customerCorpus.trim()) return matched;

    const explicitKeyPattern =
      /(?:key|mã|ma|dòng|dong|mục|muc)\s*#?\s*(\d{1,2})\b|#(\d{1,2})\b/gi;
    let m: RegExpExecArray | null = null;
    while ((m = explicitKeyPattern.exec(customerCorpus)) !== null) {
      const parsedNum = Number.parseInt(m[1] ?? m[2] ?? "", 10);
      if (parsedNum >= 1 && parsedNum <= maxKeyNum) {
        matched.add(parsedNum);
      }
    }

    linkedOrder.deliveredKeys.forEach((k, index) => {
      const cleanVal = k.key_value.trim();
      if (cleanVal.length >= 6 && customerCorpus.includes(cleanVal)) {
        matched.add(index + 1);
      }
    });

    return matched;
  }, [linkedOrder, messages, selectedTicket?.subject]);

  useEffect(() => {
    const currentId = selectedTicket?.id ?? null;
    if (
      currentId &&
      previousSelectedIdRef.current !== currentId &&
      typeof window !== "undefined" &&
      window.innerWidth < 1024
    ) {
      window.requestAnimationFrame(() => {
        threadSectionRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    }
    previousSelectedIdRef.current = currentId;
  }, [selectedTicket?.id]);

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
      setAttachmentPreviewUrl(null);
      router.refresh();
    });
  };

  const handleConfirmWarrantyKeyReplace = () => {
    if (!linkedOrder || !replaceKeyTarget) return;
    const reasonText = replaceKeyReason.trim();
    if (reasonText.length < 3) {
      setFeedback({
        type: "error",
        text: "Vui lòng nhập lý do bảo hành tối thiểu 3 ký tự.",
      });
      return;
    }
    const targetKey = replaceKeyTarget;
    setFeedback(null);
    startTransition(async () => {
      const res = await replaceOrderKeyWarrantyAction({
        orderId: linkedOrder.id,
        oldKeyId: targetKey.key_id,
        reason: reasonText,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setReplaceKeyTarget(null);
        setReplaceKeyReason("");
        setReplyText(
          `Đã thu hồi key lỗi và cấp mới 1 key bảo hành tự động trong chi tiết đơn ${linkedOrder.order_code}. Bạn vào Lịch sử mua hàng → Mở đơn để nhận key mới nhé!`
        );
        router.refresh();
      }
    });
  };

  const handleOneClickWarrantyKeyReplace = (
    targetKey: OrderKeyRow,
    keyNumber: number
  ) => {
    if (!linkedOrder || !selectedTicket || isPending) return;
    setFeedback(null);
    setErrorMsg(null);
    startTransition(async () => {
      const res = await replaceOrderKeyWarrantyAction({
        orderId: linkedOrder.id,
        oldKeyId: targetKey.key_id,
        reason: `Bảo hành 1-chạm Key #${keyNumber} tại Ticket ${selectedTicket.ticket_code}`,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setReplyText(
          `Đã thu hồi Key #${keyNumber} bị lỗi và cấp mới 1 key bảo hành tự động từ kho FIFO trong đơn ${linkedOrder.order_code}. Bạn vào Lịch sử mua hàng → Mở đơn ${linkedOrder.order_code} để nhận key mới ngay nhé!`
        );
        router.refresh();
        window.requestAnimationFrame(() => {
          replyTextareaRef.current?.focus();
        });
      }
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
            <p className="text-xs text-zinc-400">
              Đoạn chat trực tiếp với từng khách hàng (chữ, số mã đơn và hình ảnh). Hoàn tiền đơn thực hiện ở mục Đơn &amp; Dòng tiền → Đơn hàng.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            navigateWith({ q: searchInput.trim() || null, ticketId: null });
          }}
          className="flex w-full items-center gap-2 sm:w-auto"
        >
          <div className="min-w-0 flex-1 sm:w-56 sm:flex-none">
            <input
              type="search"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm mã TCK-, tiêu đề..."
              className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs text-[#FAFAFA] placeholder:text-zinc-500"
            />
          </div>
          <button
            type="submit"
            className="shrink-0 rounded-xl border border-white/15 bg-[#09090B] px-3 py-2 text-xs font-medium text-zinc-200 hover:border-white/30"
          >
            Tìm
          </button>
        </form>
      </div>

      <AdminFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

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
                navigateWith({ status: tab.key || null, ticketId: null, page: null })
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
                  onClick={() => {
                    navigateWith({ ticketId: t.id });
                  }}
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

          <PaginationBar
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={totalItems ?? tickets.length}
            pageSize={DEFAULT_PAGE_SIZE}
            basePath="/admin/tickets"
            queryParams={{
              status: statusFilter || undefined,
              q: searchQuery || undefined,
            }}
          />
        </section>

        {/* Right Detail & Thread */}
        <section ref={threadSectionRef} className="scroll-mt-20 lg:col-span-7">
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

              {/* Embedded Linked Order & 3-Second Warranty Key Replacement Card */}
              {linkedOrder && (
                <div className="space-y-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <KeyRound className="h-4 w-4 text-emerald-300" />
                      <span className="font-semibold text-white">
                        Đơn liên kết:{" "}
                        <span className="font-mono text-emerald-300">
                          {linkedOrder.order_code}
                        </span>
                      </span>
                      <span className="text-slate-300">
                        · {linkedOrder.productName} (x{linkedOrder.quantity})
                      </span>
                    </div>
                    <span className="font-mono font-semibold text-[#c084fc] tabular-nums">
                      {linkedOrder.total_amount.toLocaleString("vi-VN")} ₫
                    </span>
                  </div>

                  {linkedOrder.deliveredKeys.length > 0 && (
                    <div className="space-y-1.5">
                      {linkedOrder.deliveredKeys.map((k, idx) => {
                        const revealed = Boolean(revealedKeyIds[k.key_id]);
                        const keyNumber = idx + 1;
                        const isReportedKey = reportedKeyNumbers.has(keyNumber);
                        return (
                          <div
                            key={k.key_id}
                            data-reported-key={isReportedKey ? "true" : undefined}
                            className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 transition ${
                              isReportedKey
                                ? "border-amber-400/55 bg-amber-500/10 ring-1 ring-amber-400/30"
                                : "border-white/10 bg-[#09090B]"
                            }`}
                          >
                            <div className="flex min-w-0 flex-wrap items-center gap-2 font-mono text-[11px]">
                              <span
                                className={
                                  isReportedKey
                                    ? "font-bold text-amber-300"
                                    : "text-slate-400"
                                }
                              >
                                Key #{keyNumber}
                              </span>
                              {isReportedKey && (
                                <span className="rounded-full border border-amber-400/45 bg-amber-500/20 px-2 py-0.5 font-sans text-[10px] font-semibold text-amber-200">
                                  Khách báo lỗi Key #{keyNumber}
                                </span>
                              )}
                              {k.hwid_bound && (
                                <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-sans text-[10px] text-cyan-200">
                                  HWID đã khóa
                                </span>
                              )}
                              <span
                                className={
                                  k.status === "revoked"
                                    ? "text-rose-300 line-through"
                                    : "break-all text-emerald-200"
                                }
                              >
                                {revealed
                                  ? k.key_value
                                  : maskWarrantyKey(k.key_value)}
                              </span>
                              {k.status === "revoked" && (
                                <span className="rounded border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 font-sans text-[10px] text-rose-300">
                                  Đã thu hồi
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                aria-label={revealed ? "Ẩn key" : "Hiện key"}
                                onClick={() =>
                                  setRevealedKeyIds((prev) => ({
                                    ...prev,
                                    [k.key_id]: !prev[k.key_id],
                                  }))
                                }
                                className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg border border-white/10 bg-[#121217] p-1.5 text-zinc-300 hover:text-white"
                              >
                                {revealed ? (
                                  <EyeOff className="h-3.5 w-3.5 shrink-0" />
                                ) : (
                                  <Eye className="h-3.5 w-3.5 shrink-0" />
                                )}
                              </button>
                              <button
                                type="button"
                                aria-label="Sao chép key"
                                onClick={() => {
                                  if (navigator.clipboard?.writeText) {
                                    void navigator.clipboard.writeText(k.key_value);
                                    setFeedback({
                                      type: "success",
                                      text: "Đã sao chép key vào bộ nhớ tạm.",
                                    });
                                  }
                                }}
                                className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg border border-white/10 bg-[#121217] p-1.5 text-zinc-300 hover:text-white"
                              >
                                <Copy className="h-3.5 w-3.5 shrink-0" />
                              </button>
                              {linkedOrder.canReplaceFifoKey && k.status === "sold" && (
                                <>
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() =>
                                      handleOneClickWarrantyKeyReplace(k, keyNumber)
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-solid,#7C3AED)] px-2.5 py-1 text-[11px] font-semibold text-white hover:brightness-110 disabled:opacity-50"
                                  >
                                    <RefreshCw className="h-3 w-3 shrink-0" />
                                    <span>
                                      Đổi Key mới (FIFO) &amp; Điền tin nhắn báo khách
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => {
                                      setFeedback(null);
                                      setReplaceKeyTarget(k);
                                      setReplaceKeyReason(
                                        `Bảo hành đổi key tại Ticket ${selectedTicket.ticket_code}`
                                      );
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                                  >
                                    <RefreshCw className="h-3 w-3 shrink-0" />
                                    <span>Đổi key mới (FIFO)</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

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
                        isSafePublicMediaUrl(msg.attachment_url, {
                          allowRootRelative: false,
                        }) && (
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
                      "Đã đổi mới 1 key bảo hành trong chi tiết đơn hàng của bạn, vui lòng kiểm tra lại nhé!",
                      "Đã kiểm tra sao kê và hỗ trợ cập nhật giao dịch nạp ví của bạn.",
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
                    ref={replyTextareaRef}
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
                          if (file.size > MAX_RAW_CLIPBOARD_IMAGE_BYTES) {
                            setErrorMsg("Ảnh gốc dán vào tối đa 15MB trước khi nén.");
                            return;
                          }
                          setUploadingAttachment(true);
                          try {
                            const prepared = await compressImageForUpload(file, {
                              maxDimension: 1280,
                              quality: 0.78,
                            });
                            if (prepared.size > MAX_TICKET_IMAGE_BYTES) {
                              setErrorMsg("Ảnh sau khi nén phải nhỏ hơn 5MB.");
                              return;
                            }
                            const fd = new FormData();
                            fd.append("file", prepared);
                            const res = await uploadTicketImageAction(fd);
                            if (res.ok) {
                              if (
                                attachmentUrl &&
                                attachmentUrl !== res.url &&
                                attachmentUrl.includes("/private-vault/")
                              ) {
                                void deleteDraftTicketImageAction(attachmentUrl);
                              }
                              setAttachmentUrl(res.url);
                              setAttachmentPreviewUrl(res.previewUrl);
                            } else {
                              setErrorMsg(res.error);
                            }
                          } finally {
                            setUploadingAttachment(false);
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
                    previewUrl={attachmentPreviewUrl}
                    onChangeAttachment={(nextUrl, nextPreview) => {
                      setAttachmentUrl(nextUrl);
                      setAttachmentPreviewUrl(nextPreview ?? null);
                    }}
                    externalUploading={uploadingAttachment}
                    onUploadingChange={setUploadingAttachment}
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
                      disabled={isPending || uploadingAttachment || !replyText.trim()}
                      className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-solid,#7C3AED)] px-4 py-2 font-semibold text-white transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
                    >
                      {isPending ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Đang gửi...</span>
                        </>
                      ) : uploadingAttachment ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Đang tải ảnh...</span>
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

      <AdminConfirmDialog
        open={Boolean(replaceKeyTarget)}
        onClose={() => {
          setReplaceKeyTarget(null);
          if (feedback?.type === "error") {
            setFeedback(null);
          }
        }}
        onConfirm={handleConfirmWarrantyKeyReplace}
        title="Đổi key bảo hành tự động (FIFO)"
        feedback={feedback?.type === "error" ? feedback : null}
        onDismissFeedback={() => setFeedback(null)}
        description={
          linkedOrder ? (
            <p>
              Hệ thống sẽ thu hồi key lỗi và rút ngay <strong>1 key mới chưa bán</strong> từ kho FIFO của sản phẩm{" "}
              <strong className="text-white">{linkedOrder.productName}</strong> cho đơn{" "}
              <strong className="font-mono text-emerald-300">{linkedOrder.order_code}</strong>.
            </p>
          ) : null
        }
        confirmLabel="Thu hồi & Cấp key mới"
        tone="warning"
        isPending={isPending}
      >
        <div className="space-y-1 text-xs">
          <label className="block font-medium text-zinc-200">
            Lý do bảo hành (ghi vào kiểm toán)
          </label>
          <input
            type="text"
            required
            minLength={3}
            maxLength={500}
            value={replaceKeyReason}
            onChange={(e) => setReplaceKeyReason(e.target.value)}
            placeholder="VD: Key báo sai mật khẩu / khóa HWID lỗi..."
            className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-zinc-100"
          />
        </div>
      </AdminConfirmDialog>
    </div>
  );
}

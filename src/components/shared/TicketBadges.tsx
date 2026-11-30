import type {
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from "@/lib/supabase/types";
import {
  TICKET_CATEGORY_LABELS,
  TICKET_STATUS_LABELS,
} from "@/lib/validation/ticket";

const STATUS_BADGE_CLASSES: Record<TicketStatus, string> = {
  open: "border-amber-500/40 bg-amber-500/15 text-amber-200",
  staff_replied: "border-cyan-500/40 bg-cyan-500/15 text-cyan-200",
  member_replied: "border-violet-500/40 bg-violet-500/15 text-violet-200",
  resolved: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  closed: "border-slate-500/40 bg-slate-500/15 text-slate-300",
};

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_BADGE_CLASSES[status]}`}
    >
      {TICKET_STATUS_LABELS[status]}
    </span>
  );
}

export function TicketCategoryBadge({ category }: { category: TicketCategory }) {
  return (
    <span className="inline-flex items-center rounded-full border border-white/10 bg-[var(--bg-primary)] px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
      {TICKET_CATEGORY_LABELS[category]}
    </span>
  );
}

export function TicketPriorityBadge({ priority }: { priority: TicketPriority }) {
  if (priority !== "high") return null;
  return (
    <span className="inline-flex items-center rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-200">
      Ưu tiên cao
    </span>
  );
}

export function formatTicketDateTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

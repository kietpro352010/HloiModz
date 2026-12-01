import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import {
  TicketsAdminClient,
  type AdminTicketListItem,
} from "@/components/admin/TicketsAdminClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { formatAccountHandle } from "@/lib/auth/username";
import { tryCreateClient } from "@/lib/supabase/server";
import type { SupportTicket, SupportTicketMessage } from "@/lib/supabase/types";
import { escapeIlikePattern } from "@/lib/utils/store-search";

type RawSearchParams = Record<string, string | string[] | undefined>;

function readParam(params: RawSearchParams, key: string): string {
  const val = params[key];
  if (typeof val === "string") return val.trim();
  if (Array.isArray(val) && typeof val[0] === "string") return val[0].trim();
  return "";
}

async function TicketsAdminContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<RawSearchParams>;
}) {
  const [access, supabase, params] = await Promise.all([
    getAdminPageAccessOrRedirect("manage_orders"),
    tryCreateClient(),
    searchParamsPromise,
  ]);
  if (!access.allowed) {
    return (
      <div
        role="alert"
        className="mx-auto max-w-lg space-y-4 rounded-2xl border border-red-500/30 bg-[#121217] p-6 text-center"
      >
        <ShieldAlert className="mx-auto h-8 w-8 text-red-400" />
        <p className="font-mono text-xs uppercase tracking-widest text-red-400">
          403 · Forbidden
        </p>
        <h1 className="text-lg font-bold text-[#FAFAFA]">
          Không có quyền xử lý Ticket hỗ trợ
        </h1>
        <Link
          href="/admin"
          className="inline-block rounded-xl border border-white/10 bg-[#09090B] px-4 py-2 text-xs text-slate-200"
        >
          Về tổng quan quản trị
        </Link>
      </div>
    );
  }

  if (!supabase) {
    return (
      <ErrorState
        title="Chưa cấu hình cơ sở dữ liệu"
        message="Không thể tải hộp thư ticket hỗ trợ."
      />
    );
  }

  const statusFilter = readParam(params, "status");
  const q = readParam(params, "q").slice(0, 100);
  const requestedTicketId = readParam(params, "ticketId");

  let query = supabase
    .from("support_tickets")
    .select("*")
    .order("last_message_at", { ascending: false })
    .limit(60);

  if (statusFilter === "pending") {
    query = query.in("status", ["open", "member_replied"]);
  } else if (
    statusFilter === "staff_replied" ||
    statusFilter === "resolved" ||
    statusFilter === "closed"
  ) {
    query = query.eq("status", statusFilter);
  }

  if (q) {
    const escaped = `"%${escapeIlikePattern(q)}%"`;
    const userNeedle = q.startsWith("@") ? q.slice(1).trim() : q;
    let matchedUserIds: string[] = [];
    if (userNeedle.length > 0) {
      const userEscaped = `"%${escapeIlikePattern(userNeedle)}%"`;
      const { data: matchedUsers } = await supabase
        .from("profiles")
        .select("id")
        .or(
          `username.ilike.${userEscaped},email.ilike.${userEscaped},full_name.ilike.${userEscaped}`
        )
        .limit(50);
      matchedUserIds = (matchedUsers ?? []).map((u) => u.id);
    }
    const orParts = [`ticket_code.ilike.${escaped}`, `subject.ilike.${escaped}`];
    if (matchedUserIds.length > 0) {
      orParts.push(`user_id.in.(${matchedUserIds.join(",")})`);
    }
    query = query.or(orParts.join(","));
  }

  const { data: rawTickets, error: ticketsError } = await query;

  if (ticketsError) {
    return (
      <ErrorState
        title="Chưa tải được hộp thư ticket"
        message="Hãy đảm bảo bạn đã chạy migration SQL 0010 trên Supabase trước khi sử dụng phân hệ này."
      />
    );
  }

  const ticketRows = (rawTickets ?? []) as SupportTicket[];
  const userIds = Array.from(new Set(ticketRows.map((t) => t.user_id)));
  const orderIds = Array.from(
    new Set(
      ticketRows.map((t) => t.order_id).filter((id): id is string => Boolean(id))
    )
  );

  const [profilesRes, ordersRes] = await Promise.all([
    userIds.length > 0
      ? supabase
          .from("profiles")
          .select("id, username, full_name, email")
          .in("id", userIds)
      : Promise.resolve({ data: [], error: null }),
    orderIds.length > 0
      ? supabase
          .from("orders")
          .select("id, order_code")
          .in("id", orderIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const userLabelMap = new Map(
    (profilesRes.data ?? []).map((p) => {
      const handle = formatAccountHandle({ username: p.username, email: p.email });
      const label = p.full_name?.trim()
        ? `${p.full_name.trim()} (@${handle})`
        : `@${handle}`;
      return [p.id, label];
    })
  );
  const orderCodeMap = new Map(
    (ordersRes.data ?? []).map((o) => [o.id, o.order_code])
  );

  const tickets: AdminTicketListItem[] = ticketRows.map((t) => ({
    ...t,
    memberLabel: userLabelMap.get(t.user_id) ?? t.user_id,
    orderCode: t.order_id ? (orderCodeMap.get(t.order_id) ?? null) : null,
  }));

  const selectedTicket =
    tickets.find((t) => t.id === requestedTicketId) ?? tickets[0] ?? null;

  const messagesRes = selectedTicket
    ? await supabase
        .from("support_ticket_messages")
        .select("*")
        .eq("ticket_id", selectedTicket.id)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
    : { data: [] as SupportTicketMessage[], error: null };

  return (
    <TicketsAdminClient
      tickets={tickets}
      selectedTicket={selectedTicket}
      messages={(messagesRes.data ?? []) as SupportTicketMessage[]}
      statusFilter={statusFilter}
      searchQuery={q}
    />
  );
}

export default function AdminTicketsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <TicketsAdminContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}

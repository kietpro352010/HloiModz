import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TicketThreadClient } from "@/components/member/TicketThreadClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Chi tiết Ticket hỗ trợ",
  description: "Theo dõi và trao đổi trực tiếp trên ticket hỗ trợ HLoi Mods.",
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function TicketDetailContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ id: string }>;
}) {
  const { id } = await paramsPromise;
  const cleanId = id.trim();
  if (!UUID_REGEX.test(cleanId)) {
    notFound();
  }

  const [ctx, supabase] = await Promise.all([
    requireUserOrRedirect(`/tickets/${encodeURIComponent(cleanId)}`),
    tryCreateClient(),
  ]);

  if (!supabase) {
    return (
      <ErrorState
        title="Hệ thống tạm thời gián đoạn"
        message="Không thể tải chi tiết ticket lúc này."
      />
    );
  }

  const { data: ticket, error: ticketError } = await supabase
    .from("support_tickets")
    .select("*")
    .eq("id", cleanId)
    .eq("user_id", ctx.userId)
    .maybeSingle();

  if (ticketError) {
    return (
      <ErrorState
        title="Không thể tải ticket"
        message="Đã xảy ra lỗi khi truy vấn dữ liệu ticket."
      />
    );
  }

  if (!ticket) {
    notFound();
  }

  const [messagesRes, orderRes] = await Promise.all([
    supabase
      .from("support_ticket_messages")
      .select("*")
      .eq("ticket_id", ticket.id)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    ticket.order_id
      ? supabase
          .from("orders")
          .select("order_code")
          .eq("id", ticket.order_id)
          .eq("user_id", ctx.userId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  return (
    <TicketThreadClient
      ticket={ticket}
      messages={messagesRes.data ?? []}
      orderCode={orderRes.data?.order_code ?? null}
    />
  );
}

export default function TicketDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<PageSectionSkeleton />}>
        <TicketDetailContent paramsPromise={params} />
      </Suspense>
    </div>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import {
  MemberTicketsClient,
  type MemberTicketOrderOption,
  type MemberTicketRowItem,
} from "@/components/member/MemberTicketsClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import { parseProductSnapshot } from "@/lib/validation/order";

export const metadata: Metadata = {
  title: "Chat hỗ trợ trực tiếp",
  description:
    "Mở phòng chat hỗ trợ trực tiếp với Admin kèm chữ, số mã đơn và hình ảnh minh họa.",
};

type RawSearchParams = Record<string, string | string[] | undefined>;

function readParam(params: RawSearchParams, key: string): string {
  const val = params[key];
  if (typeof val === "string") return val.trim();
  if (Array.isArray(val) && typeof val[0] === "string") return val[0].trim();
  return "";
}

async function MemberTicketsContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<RawSearchParams>;
}) {
  const [params, ctx, supabase] = await Promise.all([
    searchParamsPromise,
    requireUserOrRedirect("/tickets"),
    tryCreateClient(),
  ]);

  if (!supabase) {
    return (
      <ErrorState
        title="Hệ thống tạm thời gián đoạn"
        message="Không thể tải danh sách ticket lúc này."
      />
    );
  }

  const [ticketsRes, ordersRes] = await Promise.all([
    supabase
      .from("support_tickets")
      .select("*")
      .eq("user_id", ctx.userId)
      .order("last_message_at", { ascending: false })
      .limit(50),
    supabase
      .from("orders")
      .select("id, order_code, total_amount, created_at, product_snapshot")
      .eq("user_id", ctx.userId)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  if (ticketsRes.error) {
    return (
      <ErrorState
        title="Chưa thể tải ticket hỗ trợ"
        message="Cơ sở dữ liệu chưa cập nhật bảng ticket hoặc đang gián đoạn. Vui lòng thử lại sau."
      />
    );
  }

  const rawOrders = ordersRes.data ?? [];
  const orderCodeById = new Map(rawOrders.map((o) => [o.id, o.order_code]));
  const orders: MemberTicketOrderOption[] = rawOrders.map((o) => ({
    id: o.id,
    order_code: o.order_code,
    total_amount: o.total_amount,
    created_at: o.created_at,
    productName: parseProductSnapshot(o.product_snapshot).name,
  }));

  const tickets: MemberTicketRowItem[] = (ticketsRes.data ?? []).map((t) => ({
    ...t,
    orderCode: t.order_id ? (orderCodeById.get(t.order_id) ?? null) : null,
  }));

  return (
    <MemberTicketsClient
      tickets={tickets}
      orders={orders}
      initialOrderId={readParam(params, "orderId")}
      initialOrderCode={readParam(params, "orderCode")}
      initialIntent={readParam(params, "intent")}
    />
  );
}

export default function MemberTicketsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <MemberTicketsContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}

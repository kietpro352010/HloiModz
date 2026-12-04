import type { Metadata } from "next";
import { Suspense } from "react";
import {
  MemberTicketsClient,
  type MemberTicketOrderOption,
  type MemberTicketRowItem,
} from "@/components/member/MemberTicketsClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import { parseProductSnapshot } from "@/lib/validation/order";

export const metadata: Metadata = {
  title: "Chat hỗ trợ trực tiếp",
  description:
    "Mở phòng chat hỗ trợ trực tiếp với Admin kèm chữ, số mã đơn và hình ảnh minh họa.",
};

type RawSearchParams = Record<string, string | string[] | undefined>;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

  const rawPage = readParam(params, "page");
  const requestedOrderId = readParam(params, "orderId");
  const requestedOrderCode = readParam(params, "orderCode");
  const initialRange = getPaginationRange(rawPage, DEFAULT_PAGE_SIZE);

  const [ticketsRes, recentOrdersRes, explicitOrderRes] = await Promise.all([
    supabase
      .from("support_tickets")
      .select("*", { count: "exact" })
      .eq("user_id", ctx.userId)
      .order("last_message_at", { ascending: false })
      .range(initialRange.from, initialRange.to),
    supabase
      .from("orders")
      .select(
        "id, order_code, status, total_amount, created_at, product_snapshot"
      )
      .eq("user_id", ctx.userId)
      .order("created_at", { ascending: false })
      .limit(30),
    requestedOrderId && UUID_REGEX.test(requestedOrderId)
      ? supabase
          .from("orders")
          .select(
            "id, order_code, status, total_amount, created_at, product_snapshot"
          )
          .eq("id", requestedOrderId)
          .eq("user_id", ctx.userId)
          .maybeSingle()
      : requestedOrderCode
        ? supabase
            .from("orders")
            .select(
              "id, order_code, status, total_amount, created_at, product_snapshot"
            )
            .eq("order_code", requestedOrderCode)
            .eq("user_id", ctx.userId)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
  ]);

  if (ticketsRes.error) {
    return (
      <ErrorState
        title="Chưa thể tải ticket hỗ trợ"
        message="Cơ sở dữ liệu chưa cập nhật bảng ticket hoặc đang gián đoạn. Vui lòng thử lại sau."
      />
    );
  }

  const totalCount = ticketsRes.count ?? 0;
  const pagination = getPaginationRange(rawPage, DEFAULT_PAGE_SIZE, totalCount);

  const mergedOrdersMap = new Map<string, MemberTicketOrderOption>();

  if (explicitOrderRes.data) {
    const eo = explicitOrderRes.data;
    mergedOrdersMap.set(eo.id, {
      id: eo.id,
      order_code: eo.order_code,
      status: eo.status,
      total_amount: eo.total_amount,
      created_at: eo.created_at,
      productName: parseProductSnapshot(eo.product_snapshot).name,
    });
  }

  for (const o of recentOrdersRes.data ?? []) {
    if (!mergedOrdersMap.has(o.id)) {
      mergedOrdersMap.set(o.id, {
        id: o.id,
        order_code: o.order_code,
        status: o.status,
        total_amount: o.total_amount,
        created_at: o.created_at,
        productName: parseProductSnapshot(o.product_snapshot).name,
      });
    }
  }

  const rawTickets = ticketsRes.data ?? [];
  const missingTicketOrderIds = Array.from(
    new Set(
      rawTickets
        .map((t) => t.order_id)
        .filter(
          (oid): oid is string =>
            Boolean(oid && !mergedOrdersMap.has(oid))
        )
    )
  );

  const extraOrderCodeById = new Map<string, string>();
  if (missingTicketOrderIds.length > 0) {
    const { data: extraOrders } = await supabase
      .from("orders")
      .select("id, order_code")
      .eq("user_id", ctx.userId)
      .in("id", missingTicketOrderIds);
    for (const row of extraOrders ?? []) {
      extraOrderCodeById.set(row.id, row.order_code);
    }
  }

  const orders: MemberTicketOrderOption[] = Array.from(
    mergedOrdersMap.values()
  );

  const tickets: MemberTicketRowItem[] = rawTickets.map((t) => ({
    ...t,
    orderCode: t.order_id
      ? (mergedOrdersMap.get(t.order_id)?.order_code ??
        extraOrderCodeById.get(t.order_id) ??
        null)
      : null,
  }));

  const requestedIntent = readParam(params, "intent");
  const requestedKeyId = readParam(params, "keyId");
  const requestedKeyIndex = readParam(params, "keyIndex");

  return (
    <div className="space-y-6">
      <MemberTicketsClient
        tickets={tickets}
        orders={orders}
        totalCount={totalCount}
        initialOrderId={requestedOrderId}
        initialOrderCode={requestedOrderCode}
        initialIntent={requestedIntent}
        initialKeyId={requestedKeyId}
        initialKeyIndex={requestedKeyIndex}
      />

      {totalCount > DEFAULT_PAGE_SIZE && (
        <PaginationBar
          currentPage={pagination.page}
          totalPages={pagination.totalPages ?? 1}
          totalItems={totalCount}
          pageSize={DEFAULT_PAGE_SIZE}
          basePath="/tickets"
          queryParams={{
            orderId: requestedOrderId || undefined,
            orderCode: requestedOrderCode || undefined,
            intent: requestedIntent || undefined,
            keyId: requestedKeyId || undefined,
            keyIndex: requestedKeyIndex || undefined,
          }}
        />
      )}
    </div>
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

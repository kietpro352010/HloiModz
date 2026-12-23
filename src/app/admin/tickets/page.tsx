import type { Metadata } from "next";
import * as nextNavigation from "next/navigation";
import { Suspense } from "react";
import {
  TicketsAdminClient,
  type AdminTicketLinkedOrderSummary,
  type AdminTicketListItem,
} from "@/components/admin/TicketsAdminClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { signDeliveredKeyLineForView } from "@/lib/admin/private-vault";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { isSellerProfile } from "@/lib/auth/roles";
import { formatAccountHandle } from "@/lib/auth/username";
import { tryCreateClient } from "@/lib/supabase/server";
import type { SupportTicket, SupportTicketMessage } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import { classifySingleDeliveredItem } from "@/lib/utils/delivery-payload";
import {
  extractOwnedTicketVaultPath,
  extractPrivateVaultObjectPath,
  signPrivateVaultBatchUrls,
} from "@/lib/utils/private-vault";
import { escapePostgrestQuotedIlikePattern } from "@/lib/utils/store-search";
import { isTrustedTicketStorageUrl } from "@/lib/utils/ticket-image";
import { parseProductSnapshot } from "@/lib/validation/order";

export const metadata: Metadata = {
  title: "Hỗ trợ & Bảo hành Ticket | Admin",
};

function triggerForbidden(): never {
  if (
    "forbidden" in nextNavigation &&
    typeof nextNavigation.forbidden === "function"
  ) {
    return nextNavigation.forbidden();
  }
  throw new Error("NEXT_HTTP_ERROR_FALLBACK;403");
}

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
  if (!access.allowed || isSellerProfile(access.ctx.profile)) {
    triggerForbidden();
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
  const pageParam = readParam(params, "page");

  let matchedUserIds: string[] = [];
  if (q) {
    const userNeedle = q.startsWith("@") ? q.slice(1).trim() : q;
    if (userNeedle.length > 0) {
      const userEscaped = `"%${escapePostgrestQuotedIlikePattern(userNeedle)}%"`;
      const { data: matchedUsers } = await supabase
        .from("profiles")
        .select("id")
        .or(
          `username.ilike.${userEscaped},email.ilike.${userEscaped},full_name.ilike.${userEscaped}`
        )
        .limit(50);
      matchedUserIds = (matchedUsers ?? []).map((u) => u.id);
    }
  }

  const buildTicketsQuery = (withCount: boolean) => {
    let query = supabase
      .from("support_tickets")
      .select("*", withCount ? { count: "exact" } : undefined)
      .order("last_message_at", { ascending: false });

    if (statusFilter === "pending") {
      query = query.in("status", ["open", "member_replied"]);
    } else if (statusFilter === "done") {
      query = query.in("status", ["resolved", "closed"]);
    } else if (
      statusFilter === "staff_replied" ||
      statusFilter === "resolved" ||
      statusFilter === "closed"
    ) {
      query = query.eq("status", statusFilter);
    }

    if (q) {
      const escaped = `"%${escapePostgrestQuotedIlikePattern(q)}%"`;
      const orParts = [`ticket_code.ilike.${escaped}`, `subject.ilike.${escaped}`];
      if (matchedUserIds.length > 0) {
        orParts.push(`user_id.in.(${matchedUserIds.join(",")})`);
      }
      query = query.or(orParts.join(","));
    }

    return query;
  };

  const initialPage = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE);
  const initialRes = await buildTicketsQuery(true).range(
    initialPage.from,
    initialPage.to
  );

  if (initialRes.error) {
    return (
      <ErrorState
        title="Chưa tải được hộp thư ticket"
        message="Hãy đảm bảo bạn đã chạy migration SQL 0010 trên Supabase trước khi sử dụng phân hệ này."
      />
    );
  }

  const totalCount = initialRes.count ?? 0;
  const clamped = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE, totalCount);
  const pageRes =
    totalCount > 0 && clamped.page < initialPage.page
      ? await buildTicketsQuery(false).range(clamped.from, clamped.to)
      : initialRes;

  let ticketRows = (pageRes.data ?? []) as SupportTicket[];
  if (
    requestedTicketId &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      requestedTicketId
    ) &&
    !ticketRows.some((t) => t.id === requestedTicketId)
  ) {
    const { data: pinnedTicket } = await supabase
      .from("support_tickets")
      .select("*")
      .eq("id", requestedTicketId)
      .maybeSingle();
    if (pinnedTicket) {
      ticketRows = [pinnedTicket as SupportTicket, ...ticketRows];
    }
  }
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
      return [p.id, `@${handle}`];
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

  const [messagesRes, linkedOrder] = await Promise.all([
    selectedTicket
      ? supabase
          .from("support_ticket_messages")
          .select("*")
          .eq("ticket_id", selectedTicket.id)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .limit(200)
      : Promise.resolve({ data: [] as SupportTicketMessage[], error: null }),
    (async (): Promise<AdminTicketLinkedOrderSummary | null> => {
      if (!selectedTicket?.order_id) return null;
      const { data: orderRow } = await supabase
        .from("orders")
        .select(
          "id, order_code, product_id, product_snapshot, quantity, total_amount, status"
        )
        .eq("id", selectedTicket.order_id)
        .maybeSingle();
      if (!orderRow) return null;

      const [productRes, keysRes] = await Promise.all([
        supabase
          .from("products")
          .select("name, product_mode, product_specs")
          .eq("id", orderRow.product_id)
          .maybeSingle(),
        supabase.rpc("get_my_order_keys", {
          p_order_id: orderRow.id,
        }),
      ]);

      const rawKeys = keysRes.data ?? [];
      const classifiedKeyRows = rawKeys.map((row) => ({
        row,
        single: classifySingleDeliveredItem(row.key_value),
      }));
      const keyImageCandidates = classifiedKeyRows
        .filter(
          ({ single }) =>
            single.kind === "image" &&
            Boolean(extractPrivateVaultObjectPath(single.value))
        )
        .map(({ single }) => single.value);

      const batchKeyImageMap =
        keyImageCandidates.length > 0
          ? await signPrivateVaultBatchUrls(keyImageCandidates)
          : new Map<string, string>();

      const signedKeys = await Promise.all(
        classifiedKeyRows.map(async ({ row, single }) => {
          if (single.kind === "image") {
            const signedImg =
              batchKeyImageMap.get(single.value.trim()) ?? row.key_value;
            return { ...row, key_value: signedImg };
          }
          if (single.kind === "file") {
            return {
              ...row,
              key_value: await signDeliveredKeyLineForView(row.key_value),
            };
          }
          return row;
        })
      );

      const snapshot = parseProductSnapshot(orderRow.product_snapshot);
      const specsObj =
        productRes.data?.product_specs &&
        typeof productRes.data.product_specs === "object" &&
        !Array.isArray(productRes.data.product_specs)
          ? (productRes.data.product_specs as Record<string, unknown>)
          : {};
      const canReplaceFifoKey =
        orderRow.status === "completed" &&
        productRes.data?.product_mode === "paid_auto" &&
        specsObj.auto_delivery_kind !== "fixed";

      return {
        id: orderRow.id,
        order_code: orderRow.order_code,
        productName: snapshot.name || productRes.data?.name || "Sản phẩm",
        quantity: orderRow.quantity,
        total_amount: orderRow.total_amount,
        status: orderRow.status,
        canReplaceFifoKey,
        deliveredKeys: signedKeys,
      };
    })(),
  ]);

  const VALID_TICKET_VAULT_PATH_RE =
    /^tickets\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9._-]+$/i;

  const rawMessages = (messagesRes.data ?? []) as SupportTicketMessage[];
  const classifiedAttachments = rawMessages.map((msg) => {
    const rawTrimmed = msg.attachment_url?.trim() ?? "";
    if (!rawTrimmed) {
      return { msg, kind: "none" as const, url: null };
    }

    let mentionsPrivateVault = /private-vault/i.test(rawTrimmed);
    if (!mentionsPrivateVault) {
      try {
        mentionsPrivateVault = /private-vault/i.test(
          decodeURIComponent(rawTrimmed)
        );
      } catch {
        return { msg, kind: "none" as const, url: null };
      }
    }

    const vaultObjectPath = extractPrivateVaultObjectPath(rawTrimmed);
    if (mentionsPrivateVault || vaultObjectPath !== null) {
      if (
        !vaultObjectPath ||
        vaultObjectPath.includes("%") ||
        vaultObjectPath.includes("..") ||
        vaultObjectPath.includes("\\") ||
        !VALID_TICKET_VAULT_PATH_RE.test(vaultObjectPath)
      ) {
        return { msg, kind: "none" as const, url: null };
      }

      if (msg.sender_id) {
        const ownedTicketPath = extractOwnedTicketVaultPath(
          rawTrimmed,
          msg.sender_id
        );
        if (!ownedTicketPath || !VALID_TICKET_VAULT_PATH_RE.test(ownedTicketPath)) {
          return { msg, kind: "none" as const, url: null };
        }
      } else if (
        msg.sender_role !== "staff" &&
        msg.sender_role !== "admin"
      ) {
        return { msg, kind: "none" as const, url: null };
      }

      return { msg, kind: "vault" as const, url: rawTrimmed };
    }

    return {
      msg,
      kind: "direct" as const,
      url: isTrustedTicketStorageUrl(rawTrimmed) ? rawTrimmed : null,
    };
  });

  const vaultUrlsToSign = classifiedAttachments
    .filter((item): item is { msg: SupportTicketMessage; kind: "vault"; url: string } => item.kind === "vault")
    .map((item) => item.url);

  const batchSignedMap =
    vaultUrlsToSign.length > 0
      ? await signPrivateVaultBatchUrls(vaultUrlsToSign)
      : new Map<string, string>();

  const signedMessages = classifiedAttachments.map((item) => {
    if (item.kind === "vault") {
      return {
        ...item.msg,
        attachment_url: batchSignedMap.get(item.url) ?? null,
      };
    }
    return {
      ...item.msg,
      attachment_url: item.url,
    };
  });

  return (
    <TicketsAdminClient
      tickets={tickets}
      selectedTicket={selectedTicket}
      linkedOrder={linkedOrder}
      messages={signedMessages}
      statusFilter={statusFilter}
      searchQuery={q}
      currentPage={clamped.page}
      totalPages={clamped.totalPages ?? 1}
      totalItems={totalCount}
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

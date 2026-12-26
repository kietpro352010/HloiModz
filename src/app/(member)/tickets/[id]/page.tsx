import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TicketThreadClient } from "@/components/member/TicketThreadClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import {
  extractOwnedTicketVaultPath,
  extractPrivateVaultObjectPath,
  signPrivateVaultBatchUrls,
} from "@/lib/utils/private-vault";

export const metadata: Metadata = {
  title: "Chi tiết Ticket hỗ trợ",
  description: "Theo dõi và trao đổi trực tiếp trên ticket hỗ trợ Shop ZeroxHL.",
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LEGACY_STAFF_TICKET_VAULT_PATH_REGEX =
  /^tickets\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9._-]+$/i;

const DEFAULT_THREAD_MESSAGE_LIMIT = 100;
const EXPANDED_THREAD_MESSAGE_LIMIT = 500;

async function TicketDetailContent({
  paramsPromise,
  searchParamsPromise,
}: {
  paramsPromise: Promise<{ id: string }>;
  searchParamsPromise: Promise<{ all?: string }>;
}) {
  const [{ id }, sp] = await Promise.all([paramsPromise, searchParamsPromise]);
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

  const fetchLimit =
    sp.all === "1"
      ? EXPANDED_THREAD_MESSAGE_LIMIT
      : DEFAULT_THREAD_MESSAGE_LIMIT;

  const [messagesRes, orderRes] = await Promise.all([
    supabase
      .from("support_ticket_messages")
      .select("*", { count: "exact" })
      .eq("ticket_id", ticket.id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(fetchLimit),
    ticket.order_id
      ? supabase
          .from("orders")
          .select("order_code")
          .eq("id", ticket.order_id)
          .eq("user_id", ctx.userId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (messagesRes.error) {
    return (
      <ErrorState
        title="Không thể tải nội dung hội thoại"
        message="Đã xảy ra lỗi khi truy vấn tin nhắn của ticket. Vui lòng thử lại."
      />
    );
  }

  const chronologicalMessages = [...(messagesRes.data ?? [])].reverse();
  const validatedMessages = chronologicalMessages.map((msg) => {
    if (!msg.attachment_url) return msg;
    const trimmedUrl = msg.attachment_url.trim();
    if (!trimmedUrl) {
      return { ...msg, attachment_url: null };
    }
    let decodedAttachment = trimmedUrl;
    try {
      decodedAttachment = decodeURIComponent(trimmedUrl);
    } catch {
      return { ...msg, attachment_url: null };
    }

    const vaultPath = extractPrivateVaultObjectPath(trimmedUrl);
    const isPrivateVaultUrl =
      vaultPath !== null ||
      /\/private-vault(?:\/|$)/i.test(decodedAttachment);

    if (isPrivateVaultUrl) {
      if (decodedAttachment.includes("%") || vaultPath?.includes("%")) {
        return { ...msg, attachment_url: null };
      }
      if (msg.sender_id) {
        const ownedPath = extractOwnedTicketVaultPath(
          trimmedUrl,
          msg.sender_id
        );
        if (!ownedPath || ownedPath.includes("%")) {
          return { ...msg, attachment_url: null };
        }
      } else if (
        msg.sender_role === "staff" ||
        msg.sender_role === "admin"
      ) {
        if (
          !vaultPath ||
          !LEGACY_STAFF_TICKET_VAULT_PATH_REGEX.test(vaultPath)
        ) {
          return { ...msg, attachment_url: null };
        }
      } else {
        return { ...msg, attachment_url: null };
      }
    }

    return trimmedUrl === msg.attachment_url
      ? msg
      : { ...msg, attachment_url: trimmedUrl };
  });

  const batchVaultMap = await signPrivateVaultBatchUrls(
    validatedMessages.map((m) => m.attachment_url)
  );

  const signedMessages = validatedMessages.map((msg) => {
    if (!msg.attachment_url) return msg;
    const signedUrl = batchVaultMap.get(msg.attachment_url);
    return signedUrl && signedUrl !== msg.attachment_url
      ? { ...msg, attachment_url: signedUrl }
      : msg;
  });

  const totalMessagesCount = messagesRes.count ?? signedMessages.length;

  return (
    <TicketThreadClient
      ticket={ticket}
      messages={signedMessages}
      orderCode={orderRes.data?.order_code ?? null}
      hasOlderMessages={
        sp.all !== "1" && totalMessagesCount > signedMessages.length
      }
    />
  );
}

export default function TicketDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ all?: string }>;
}) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<PageSectionSkeleton />}>
        <TicketDetailContent
          paramsPromise={params}
          searchParamsPromise={searchParams}
        />
      </Suspense>
    </div>
  );
}

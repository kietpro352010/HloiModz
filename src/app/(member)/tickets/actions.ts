"use server";

import { revalidatePath } from "next/cache";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import { tryCreateClient } from "@/lib/supabase/server";
import type { TicketStatus } from "@/lib/supabase/types";
import { runAfterResponse } from "@/lib/utils/after-response";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import {
  TICKET_CATEGORY_LABELS,
  createTicketSchema,
  replyTicketSchema,
  setTicketStatusSchema,
  type CreateTicketInput,
  type ReplyTicketInput,
  type SetTicketStatusInput,
} from "@/lib/validation/ticket";

export type CreateTicketActionResult =
  | { ok: true; data: { ticketId: string; ticketCode: string } }
  | { ok: false; error: string };

export type TicketMutationResult =
  | { ok: true; status: TicketStatus }
  | { ok: false; error: string };

function safeRevalidateTicketPaths(ticketId?: string): void {
  try {
    revalidatePath("/tickets");
    revalidatePath("/admin");
    revalidatePath("/admin/tickets");
    if (ticketId) {
      revalidatePath(`/tickets/${ticketId}`);
    }
  } catch {
    // Ignore outside Next.js request context
  }
}

export async function createTicketAction(
  input: CreateTicketInput
): Promise<CreateTicketActionResult> {
  let userId: string;
  let username: string;
  try {
    const ctx = await requireUser();
    userId = ctx.userId;
    username = ctx.username || "member";
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, error: err.message };
    }
    return { ok: false, error: "Vui lòng đăng nhập để mở ticket hỗ trợ." };
  }

  const rl = await checkRateLimit("deposit", `ticket-create:${userId}`);
  if (!rl.allowed) {
    return {
      ok: false,
      error: "Bạn tạo ticket quá nhanh. Vui lòng thử lại sau ít phút.",
    };
  }

  const parsed = createTicketSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Thông tin ticket không hợp lệ.",
    };
  }

  const supabase = await tryCreateClient();
  if (!supabase) {
    return {
      ok: false,
      error: "Chưa cấu hình Supabase. Không thể gửi ticket lúc này.",
    };
  }

  const { data, error } = await supabase.rpc("create_support_ticket", {
    p_category: parsed.data.category,
    p_subject: parsed.data.subject,
    p_message: parsed.data.message,
    p_order_id: parsed.data.orderId,
    p_attachment_url: parsed.data.attachmentUrl,
  });

  if (error) {
    return { ok: false, error: mapRpcErrorToVietnamese(error) };
  }

  const payload =
    data && typeof data === "object" && !Array.isArray(data)
      ? (data as { ticket_id?: unknown; ticket_code?: unknown })
      : null;
  const ticketId =
    typeof payload?.ticket_id === "string" ? payload.ticket_id : "";
  const ticketCode =
    typeof payload?.ticket_code === "string" ? payload.ticket_code : "";

  if (!ticketId || !ticketCode) {
    return { ok: false, error: "Không nhận được mã ticket từ hệ thống." };
  }

  runAfterResponse(() =>
    dispatchAdminAlert({
      kind: "ticket",
      title: `Ticket hỗ trợ mới ${ticketCode}`,
      lines: [
        `Thành viên: @${username}`,
        `Danh mục: ${TICKET_CATEGORY_LABELS[parsed.data.category] ?? parsed.data.category}`,
        `Tiêu đề: ${parsed.data.subject}`,
        `Mở nhanh: /admin/tickets?ticketId=${ticketId}`,
      ],
    })
  );

  safeRevalidateTicketPaths(ticketId);
  return { ok: true, data: { ticketId, ticketCode } };
}

export async function replyTicketAction(
  input: ReplyTicketInput
): Promise<TicketMutationResult> {
  let userId: string;
  let username: string;
  try {
    const ctx = await requireUser();
    userId = ctx.userId;
    username = ctx.username || "member";
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, error: err.message };
    }
    return { ok: false, error: "Vui lòng đăng nhập để gửi phản hồi." };
  }

  const rl = await checkRateLimit("purchase", `ticket-reply:${userId}`);
  if (!rl.allowed) {
    return {
      ok: false,
      error: "Bạn gửi tin nhắn quá nhanh. Vui lòng chờ giây lát.",
    };
  }

  const parsed = replyTicketSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Nội dung phản hồi không hợp lệ.",
    };
  }

  const supabase = await tryCreateClient();
  if (!supabase) {
    return {
      ok: false,
      error: "Chưa cấu hình Supabase. Không thể gửi phản hồi.",
    };
  }

  const { data, error } = await supabase.rpc("reply_support_ticket", {
    p_ticket_id: parsed.data.ticketId,
    p_message: parsed.data.message,
    p_attachment_url: parsed.data.attachmentUrl,
  });

  if (error) {
    return { ok: false, error: mapRpcErrorToVietnamese(error) };
  }

  const nextStatus =
    data && typeof data === "object" && !Array.isArray(data)
      ? ((data as { status?: TicketStatus }).status ?? "member_replied")
      : "member_replied";

  // Alert Admin/Staff when a member replies (only when status transitions to `member_replied`)
  if (nextStatus === "member_replied") {
    const preview = parsed.data.message.replace(/\s+/g, " ").trim().slice(0, 140);
    runAfterResponse(() =>
      dispatchAdminAlert({
        kind: "ticket",
        title: `Khách @${username} vừa phản hồi Ticket`,
        lines: [
          `Nội dung: ${preview}${parsed.data.message.length > 140 ? "..." : ""}`,
          ...(parsed.data.attachmentUrl ? ["Đính kèm: Có hình ảnh mới"] : []),
          `Mở nhanh: /admin/tickets?ticketId=${parsed.data.ticketId}`,
        ],
      })
    );
  }

  safeRevalidateTicketPaths(parsed.data.ticketId);
  return { ok: true, status: nextStatus };
}

export async function setMyTicketStatusAction(
  input: SetTicketStatusInput
): Promise<TicketMutationResult> {
  try {
    await requireUser();
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, error: err.message };
    }
    return { ok: false, error: "Vui lòng đăng nhập để cập nhật ticket." };
  }

  const parsed = setTicketStatusSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Trạng thái ticket không hợp lệ.",
    };
  }

  const supabase = await tryCreateClient();
  if (!supabase) {
    return {
      ok: false,
      error: "Chưa cấu hình Supabase. Không thể cập nhật ticket.",
    };
  }

  const { error } = await supabase.rpc("set_support_ticket_status", {
    p_ticket_id: parsed.data.ticketId,
    p_status: parsed.data.status,
  });

  if (error) {
    return { ok: false, error: mapRpcErrorToVietnamese(error) };
  }

  safeRevalidateTicketPaths(parsed.data.ticketId);
  return { ok: true, status: parsed.data.status };
}

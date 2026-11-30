"use server";

import { revalidatePath } from "next/cache";
import { AuthorizationError, requirePermission } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import type { TicketStatus } from "@/lib/supabase/types";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import {
  replyTicketSchema,
  setTicketStatusSchema,
  type ReplyTicketInput,
  type SetTicketStatusInput,
} from "@/lib/validation/ticket";

export type AdminTicketMutationResult =
  | { ok: true; status: TicketStatus }
  | { ok: false; error: string };

function safeRevalidateAdminTicketPaths(ticketId?: string): void {
  try {
    revalidatePath("/admin/tickets");
    revalidatePath("/admin");
    revalidatePath("/tickets");
    if (ticketId) {
      revalidatePath(`/tickets/${ticketId}`);
    }
  } catch {
    // Ignore outside Next.js request context
  }
}

export async function adminReplyTicketAction(
  input: ReplyTicketInput
): Promise<AdminTicketMutationResult> {
  try {
    await requirePermission("manage_orders");
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, error: err.message };
    }
    return { ok: false, error: "Không có quyền xử lý ticket." };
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
    return { ok: false, error: "Chưa cấu hình kết nối Supabase." };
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
      ? ((data as { status?: TicketStatus }).status ?? "staff_replied")
      : "staff_replied";

  safeRevalidateAdminTicketPaths(parsed.data.ticketId);
  return { ok: true, status: nextStatus };
}

export async function adminSetTicketStatusAction(
  input: SetTicketStatusInput
): Promise<AdminTicketMutationResult> {
  try {
    await requirePermission("manage_orders");
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, error: err.message };
    }
    return { ok: false, error: "Không có quyền cập nhật trạng thái ticket." };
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
    return { ok: false, error: "Chưa cấu hình kết nối Supabase." };
  }

  const { error } = await supabase.rpc("set_support_ticket_status", {
    p_ticket_id: parsed.data.ticketId,
    p_status: parsed.data.status,
  });

  if (error) {
    return { ok: false, error: mapRpcErrorToVietnamese(error) };
  }

  safeRevalidateAdminTicketPaths(parsed.data.ticketId);
  return { ok: true, status: parsed.data.status };
}

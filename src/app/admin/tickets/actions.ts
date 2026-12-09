"use server";

import { revalidatePath } from "next/cache";
import { AuthorizationError, requirePermission } from "@/lib/auth/guards";
import { isSellerProfile } from "@/lib/auth/roles";
import { tryCreateClient } from "@/lib/supabase/server";
import type { TicketStatus } from "@/lib/supabase/types";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import {
  buildPrivateVaultReferenceUrl,
  extractOwnedTicketVaultPath,
  extractPrivateVaultObjectPath,
} from "@/lib/utils/private-vault";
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
  let actorUserId: string;
  try {
    const ctx = await requirePermission("manage_orders");
    if (isSellerProfile(ctx.profile)) {
      return {
        ok: false,
        error: "Đối tác (Seller) không có quyền truy cập hộp thư hỗ trợ chung.",
      };
    }
    actorUserId = ctx.userId;
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, error: err.message };
    }
    return { ok: false, error: "Không có quyền xử lý ticket." };
  }

  const rl = await checkRateLimit("purchase", `admin-tickets:${actorUserId}`);
  if (!rl.allowed) {
    return {
      ok: false,
      error: "Thao tác phản hồi ticket quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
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

  const cleanedAttachmentUrl = (parsed.data.attachmentUrl ?? "").trim();
  let finalAttachmentUrl: string | undefined = cleanedAttachmentUrl || undefined;
  if (cleanedAttachmentUrl) {
    let mentionsVault = /private-vault/i.test(cleanedAttachmentUrl);
    if (!mentionsVault) {
      try {
        mentionsVault = /private-vault/i.test(
          decodeURIComponent(cleanedAttachmentUrl)
        );
      } catch {
        mentionsVault = true;
      }
    }
    const vaultObjPath = extractPrivateVaultObjectPath(cleanedAttachmentUrl);
    if (mentionsVault || vaultObjPath !== null) {
      const ownedPath = extractOwnedTicketVaultPath(
        cleanedAttachmentUrl,
        actorUserId
      );
      const isCleanOwnedTicketFile =
        ownedPath !== null &&
        !ownedPath.includes("%") &&
        !ownedPath.includes("..") &&
        !ownedPath.includes("\\") &&
        /^tickets\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9._-]+$/i.test(
          ownedPath
        );
      let canonicalVaultUrl: string | null = null;
      if (isCleanOwnedTicketFile && ownedPath) {
        let fallbackOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL;
        if (!fallbackOrigin) {
          try {
            fallbackOrigin = new URL(cleanedAttachmentUrl).origin;
          } catch {
            fallbackOrigin = undefined;
          }
        }
        canonicalVaultUrl = buildPrivateVaultReferenceUrl(
          ownedPath,
          fallbackOrigin
        );
      }
      if (!canonicalVaultUrl) {
        return {
          ok: false,
          error:
            "Đường dẫn ảnh đính kèm không hợp lệ hoặc không thuộc phiên tải lên của bạn.",
        };
      }
      finalAttachmentUrl = canonicalVaultUrl;
    }
  }

  const supabase = await tryCreateClient();
  if (!supabase) {
    return { ok: false, error: "Chưa cấu hình kết nối Supabase." };
  }

  const { data, error } = await supabase.rpc("reply_support_ticket", {
    p_ticket_id: parsed.data.ticketId,
    p_message: parsed.data.message,
    p_attachment_url: finalAttachmentUrl,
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
  let actorUserId: string;
  try {
    const ctx = await requirePermission("manage_orders");
    if (isSellerProfile(ctx.profile)) {
      return {
        ok: false,
        error: "Đối tác (Seller) không có quyền cập nhật trạng thái ticket.",
      };
    }
    actorUserId = ctx.userId;
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, error: err.message };
    }
    return { ok: false, error: "Không có quyền cập nhật trạng thái ticket." };
  }

  const rl = await checkRateLimit("purchase", `admin-tickets:${actorUserId}`);
  if (!rl.allowed) {
    return {
      ok: false,
      error:
        "Thao tác cập nhật trạng thái ticket quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
    };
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

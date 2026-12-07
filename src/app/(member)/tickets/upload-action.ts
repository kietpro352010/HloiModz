"use server";

import { randomUUID } from "node:crypto";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { normalizeSupabaseUrl } from "@/lib/supabase/url";
import {
  PRIVATE_VAULT_BUCKET,
  buildPrivateVaultReferenceUrl,
  extractOwnedTicketVaultPath,
} from "@/lib/utils/private-vault";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import {
  MAX_TICKET_IMAGE_BYTES,
  detectTicketImageMagic,
  isTrustedTicketStorageUrl,
} from "@/lib/utils/ticket-image";

export type UploadTicketImageResult =
  | { ok: true; url: string; previewUrl: string; mime: string }
  | { ok: false; error: string };

export async function uploadTicketImageAction(
  formData: FormData
): Promise<UploadTicketImageResult> {
  let userId: string;
  try {
    const ctx = await requireUser();
    userId = ctx.userId;
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, error: err.message };
    }
    return { ok: false, error: "Vui lòng đăng nhập để tải ảnh hỗ trợ." };
  }

  const rl = await checkRateLimit("purchase", `ticket-image:${userId}`);
  if (!rl.allowed) {
    return {
      ok: false,
      error: "Bạn tải ảnh quá nhanh. Vui lòng chờ một lát rồi thử lại.",
    };
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { ok: false, error: "Vui lòng chọn tệp hình ảnh hợp lệ." };
  }

  if (file.size <= 0 || file.size > MAX_TICKET_IMAGE_BYTES) {
    return {
      ok: false,
      error: "Dung lượng ảnh hỗ trợ tối đa 5MB.",
    };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectTicketImageMagic(bytes);
  if (!detected) {
    return {
      ok: false,
      error: "Chỉ chấp nhận ảnh PNG, JPG, WEBP hoặc GIF hợp lệ.",
    };
  }

  const admin = tryCreateAdminClient();
  const supabaseOrigin = normalizeSupabaseUrl(
    process.env.NEXT_PUBLIC_SUPABASE_URL
  );
  if (!admin || !supabaseOrigin) {
    return {
      ok: false,
      error: "Hệ thống lưu trữ chưa được cấu hình lúc này.",
    };
  }

  const storagePath = `tickets/${userId}/${Date.now()}-${randomUUID()}.${detected.ext}`;
  const { error: uploadError } = await admin.storage
    .from(PRIVATE_VAULT_BUCKET)
    .upload(storagePath, bytes, {
      contentType: detected.mime,
      cacheControl: "3600",
      upsert: false,
    });

  if (uploadError) {
    return {
      ok: false,
      error: "Không thể tải ảnh lên két lưu trữ bảo mật. Vui lòng thử lại sau.",
    };
  }

  const canonicalUrl = buildPrivateVaultReferenceUrl(
    storagePath,
    supabaseOrigin
  );
  if (!canonicalUrl || !isTrustedTicketStorageUrl(canonicalUrl, supabaseOrigin)) {
    await admin.storage.from(PRIVATE_VAULT_BUCKET).remove([storagePath]);
    return {
      ok: false,
      error: "Không tạo được đường dẫn tham chiếu két bảo mật hợp lệ.",
    };
  }

  let previewUrl = canonicalUrl;
  try {
    const { data: signed } = await admin.storage
      .from(PRIVATE_VAULT_BUCKET)
      .createSignedUrl(storagePath, 3600);
    if (signed?.signedUrl) {
      previewUrl = signed.signedUrl;
    }
  } catch {
    // Keep canonicalUrl if signing fails in non-standard environments
  }

  return {
    ok: true,
    url: canonicalUrl,
    previewUrl,
    mime: detected.mime,
  };
}

/**
 * Deletes an unsubmitted draft image from `private-vault/tickets/<userId>/*` when the member
 * clicks "Gỡ ảnh" or replaces a pasted screenshot, protecting the 1GB Supabase Free storage cap.
 */
export async function deleteDraftTicketImageAction(
  rawUrl: string
): Promise<{ ok: boolean }> {
  try {
    const ctx = await requireUser();
    const rl = await checkRateLimit("status", `ticket-draft-del:${ctx.userId}`);
    if (!rl.allowed) {
      return { ok: false };
    }
    const ownedPath = extractOwnedTicketVaultPath(rawUrl, ctx.userId);
    if (!ownedPath || ownedPath.includes("%")) {
      return { ok: false };
    }

    const canonicalUrl = buildPrivateVaultReferenceUrl(ownedPath);
    if (!canonicalUrl) {
      return { ok: false };
    }

    const admin = tryCreateAdminClient();
    if (!admin) {
      return { ok: false };
    }

    const { data: referencedRows, error: refErr } = await admin
      .from("support_ticket_messages")
      .select("id")
      .eq("attachment_url", canonicalUrl)
      .limit(1);

    // Fail-closed: abort deletion if reference lookup errored or matched a submitted message
    if (refErr || (Array.isArray(referencedRows) && referencedRows.length > 0)) {
      return { ok: false };
    }

    const escapedOwnedPath = ownedPath.replace(/[\\%_]/g, "\\$&");
    const fuzzySelect = admin
      .from("support_ticket_messages")
      .select("id") as unknown as {
      ilike?: (
        col: string,
        pattern: string
      ) => {
        limit: (
          n: number
        ) => Promise<{ data: Array<{ id: string }> | null; error?: unknown }>;
      };
    };
    if (typeof fuzzySelect.ilike === "function") {
      const { data: variantRows, error: variantErr } = await fuzzySelect
        .ilike("attachment_url", `%/${escapedOwnedPath}%`)
        .limit(1);
      if (
        variantErr ||
        (Array.isArray(variantRows) && variantRows.length > 0)
      ) {
        return { ok: false };
      }
    }

    const { error: removeErr } = await admin.storage
      .from(PRIVATE_VAULT_BUCKET)
      .remove([ownedPath]);
    if (removeErr) {
      return { ok: false };
    }
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

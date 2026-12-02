"use server";

import { randomUUID } from "node:crypto";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import {
  MAX_TICKET_IMAGE_BYTES,
  detectTicketImageMagic,
} from "@/lib/utils/ticket-image";

export type UploadTicketImageResult =
  | { ok: true; url: string; mime: string }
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
  if (!admin) {
    return {
      ok: false,
      error: "Hệ thống lưu trữ chưa được cấu hình lúc này.",
    };
  }

  const storagePath = `tickets/${userId}/${Date.now()}-${randomUUID()}.${detected.ext}`;
  const { error: uploadError } = await admin.storage
    .from("public-media")
    .upload(storagePath, Buffer.from(bytes), {
      contentType: detected.mime,
      cacheControl: "31536000",
      upsert: false,
    });

  if (uploadError) {
    return {
      ok: false,
      error: "Không thể tải ảnh lên kho lưu trữ. Vui lòng thử lại sau.",
    };
  }

  const {
    data: { publicUrl },
  } = admin.storage.from("public-media").getPublicUrl(storagePath);

  if (!publicUrl || !publicUrl.startsWith("https://")) {
    return {
      ok: false,
      error: "Không lấy được đường dẫn ảnh công khai hợp lệ.",
    };
  }

  return {
    ok: true,
    url: publicUrl,
    mime: detected.mime,
  };
}

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AuthorizationError, requireStaff } from "@/lib/auth/guards";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";

const optionalUuidSchema = z.string().uuid("Mã thông báo không hợp lệ.").optional();

export async function markSellerNotificationsReadAction(
  notificationId?: string
): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = await requireStaff();
    const parsedId = optionalUuidSchema.safeParse(notificationId);
    if (!parsedId.success) {
      return { ok: false, message: "Mã thông báo không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    const db = tryCreateAdminClient() ?? supabase;
    if (!db) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    let query = db
      .from("user_notifications")
      .update({ is_read: true })
      .eq("user_id", ctx.userId)
      .eq("is_read", false);

    if (parsedId.data) {
      query = query.eq("id", parsedId.data);
    }

    const { error } = await query;
    if (error) {
      return { ok: false, message: "Không thể cập nhật trạng thái thông báo." };
    }

    revalidatePath("/seller");
    return { ok: true, message: "Đã đánh dấu đã đọc." };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi cập nhật thông báo." };
  }
}

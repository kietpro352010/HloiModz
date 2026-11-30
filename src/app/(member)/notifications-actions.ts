"use server";

import { revalidatePath } from "next/cache";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";

export async function markNotificationsReadAction(
  notificationIds?: string[]
): Promise<{ ok: boolean; markedCount: number }> {
  try {
    await requireUser();
    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, markedCount: 0 };
    }

    const validIds = Array.isArray(notificationIds)
      ? notificationIds.filter((id) => /^[0-9a-f-]{36}$/i.test(id))
      : undefined;

    const { data, error } = await supabase.rpc("mark_notifications_read", {
      p_notification_ids: validIds && validIds.length > 0 ? validIds : null,
    });

    if (error) {
      return { ok: false, markedCount: 0 };
    }

    try {
      revalidatePath("/", "layout");
    } catch {
      // Ignore outside request scope
    }

    const record =
      data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : {};
    const markedCount =
      typeof record.marked_count === "number" ? record.marked_count : 0;

    return { ok: true, markedCount };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, markedCount: 0 };
    }
    return { ok: false, markedCount: 0 };
  }
}

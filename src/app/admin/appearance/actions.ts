"use server";

import { revalidatePath, revalidateTag, updateTag } from "next/cache";
import { z } from "zod";
import {
  computeAuditJsonDiff,
  updateSiteSettingsSection,
  writeAdminAuditLog,
} from "@/lib/admin/audit";
import { removeMusicBucketUrls } from "@/lib/admin/private-vault";
import {
  AuthorizationError,
  evaluateStaffAccess,
  requirePermission,
  requireStaff,
} from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/types";
import {
  appearanceSettingsSchema,
  musicTrackUpsertSchema,
  type AppearanceSettingsInput,
  type MusicTrackUpsertInput,
} from "@/lib/validation/admin";
import {
  DEFAULT_SITE_SETTINGS,
  GlobalAnnouncementSchema,
} from "@/lib/validation/settings";

function expireMusicTracksCache(): void {
  try {
    updateTag("music-tracks");
  } catch {
    try {
      revalidateTag("music-tracks", { expire: 0 });
    } catch {
      // Safe fallback outside Next.js Request/Action AsyncStorage
    }
  }
}

export async function saveAppearanceSettingsAction(
  input: AppearanceSettingsInput
): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = await requirePermission("manage_theme");
    const parsed = appearanceSettingsSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Cấu hình giao diện không hợp lệ.",
      };
    }

    const res = await updateSiteSettingsSection(ctx, {
      action: "admin_update_appearance_settings",
      patch: {
        ...parsed.data,
        theme: DEFAULT_SITE_SETTINGS.theme,
      },
      reason:
        "Cập nhật nội dung giao diện, thông báo, Hero, FAQ, hỗ trợ và bật/tắt nhạc",
    });

    if (!res.ok) {
      return { ok: false, message: res.error };
    }

    return {
      ok: true,
      message: "Đã lưu cấu hình giao diện và làm mới bộ nhớ đệm.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi lưu cấu hình giao diện.",
    };
  }
}

export async function saveDailyAnnouncementAction(
  input: z.input<typeof GlobalAnnouncementSchema>
): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = await requireStaff();
    if (
      !evaluateStaffAccess(ctx.profile, "manage_theme").ok &&
      !evaluateStaffAccess(ctx.profile, "manage_settings").ok
    ) {
      throw new AuthorizationError(
        "Bạn không có quyền thực hiện thao tác này (manage_theme | manage_settings).",
        403,
        "FORBIDDEN"
      );
    }
    const parsed = GlobalAnnouncementSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ??
          "Cấu hình Thông báo hằng ngày không hợp lệ.",
      };
    }

    const res = await updateSiteSettingsSection(ctx, {
      action: "admin_update_daily_announcement",
      patch: {
        global_announcement: parsed.data,
      },
      reason: "Cập nhật Thông báo hằng ngày toàn trang",
    });

    if (!res.ok) {
      return { ok: false, message: res.error };
    }

    return {
      ok: true,
      message: "Đã lưu Thông báo hằng ngày thành công.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi lưu Thông báo hằng ngày.",
    };
  }
}

export async function saveMusicWidgetEnabledAction(
  enabled: boolean
): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = await requirePermission("manage_theme");
    const parsed = z.boolean().safeParse(enabled);
    if (!parsed.success) {
      return {
        ok: false,
        message: "Trạng thái Widget nhạc nền không hợp lệ.",
      };
    }

    const res = await updateSiteSettingsSection(ctx, {
      action: "admin_update_music_widget_enabled",
      patch: {
        music_widget_enabled: parsed.data,
      },
      reason: parsed.data
        ? "Bật Widget Trình phát nhạc nổi ở cửa hàng"
        : "Tắt Widget Trình phát nhạc nổi ở cửa hàng",
    });

    if (!res.ok) {
      return { ok: false, message: res.error };
    }

    return {
      ok: true,
      message: parsed.data
        ? "Đã bật Widget Trình phát nhạc nổi ở cửa hàng."
        : "Đã tắt Widget Trình phát nhạc nổi ở cửa hàng.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi lưu trạng thái Widget nhạc nền.",
    };
  }
}

export async function upsertMusicTrackAction(
  input: MusicTrackUpsertInput
): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = await requirePermission("manage_music");
    const parsed = musicTrackUpsertSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Thông tin bài hát không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { id, ...fields } = parsed.data;

    if (id) {
      const { data: oldRow } = await supabase
        .from("music_tracks")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (!oldRow) {
        return { ok: false, message: "Không tìm thấy bài hát cần cập nhật." };
      }

      const { data: updated, error } = await supabase
        .from("music_tracks")
        .update(fields)
        .eq("id", id)
        .select("*")
        .single();

      if (error || !updated) {
        return { ok: false, message: "Không thể cập nhật bài hát." };
      }

      if (oldRow.audio_url && oldRow.audio_url !== updated.audio_url) {
        await removeMusicBucketUrls([oldRow.audio_url]);
      }

      const { oldDiff, newDiff } = computeAuditJsonDiff(
        oldRow as unknown as Record<string, unknown>,
        updated as unknown as Record<string, unknown>
      );
      await writeAdminAuditLog(supabase, {
        actorId: ctx.userId,
        action: "admin_update_music_track",
        targetType: "music_track",
        targetId: updated.id,
        oldData: oldDiff,
        newData: newDiff,
      });
    } else {
      const { data: inserted, error } = await supabase
        .from("music_tracks")
        .insert(fields)
        .select("*")
        .single();

      if (error || !inserted) {
        return { ok: false, message: "Không thể thêm bài hát mới." };
      }

      await writeAdminAuditLog(supabase, {
        actorId: ctx.userId,
        action: "admin_create_music_track",
        targetType: "music_track",
        targetId: inserted.id,
        oldData: null,
        newData: inserted as unknown as Json,
      });
    }

    expireMusicTracksCache();
    revalidatePath("/");
    revalidatePath("/store");
    revalidatePath("/admin/appearance");

    return {
      ok: true,
      message: id ? "Đã cập nhật bài hát." : "Đã thêm bài hát mới.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi lưu bài hát." };
  }
}

export async function deleteMusicTrackAction(
  trackId: string
): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = await requirePermission("manage_music");
    const validId = z.string().uuid("Mã bài hát không hợp lệ.").safeParse(trackId);
    if (!validId.success) {
      return { ok: false, message: "Mã bài hát không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { data: oldRow } = await supabase
      .from("music_tracks")
      .select("*")
      .eq("id", validId.data)
      .maybeSingle();

    if (!oldRow) {
      return { ok: false, message: "Không tìm thấy bài hát." };
    }

    const { error } = await supabase
      .from("music_tracks")
      .delete()
      .eq("id", validId.data);

    if (error) {
      return { ok: false, message: "Không thể xóa bài hát." };
    }

    await removeMusicBucketUrls([oldRow.audio_url]);

    await writeAdminAuditLog(supabase, {
      actorId: ctx.userId,
      action: "admin_delete_music_track",
      targetType: "music_track",
      targetId: validId.data,
      oldData: oldRow as unknown as Json,
      newData: null,
    });

    expireMusicTracksCache();
    revalidatePath("/");
    revalidatePath("/store");
    revalidatePath("/admin/appearance");

    return { ok: true, message: "Đã xóa bài hát khỏi danh sách phát." };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi xóa bài hát." };
  }
}

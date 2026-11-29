"use server";

import { updateSiteSettingsSection } from "@/lib/admin/audit";
import { AuthorizationError, requirePermission } from "@/lib/auth/guards";
import {
  generalSettingsSchema,
  type GeneralSettingsInput,
} from "@/lib/validation/admin";

export async function saveGeneralSettingsAction(
  input: GeneralSettingsInput
): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = await requirePermission("manage_settings");
    const parsed = generalSettingsSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Cài đặt hệ thống không hợp lệ.",
      };
    }

    const res = await updateSiteSettingsSection(ctx, {
      action: "admin_update_general_settings",
      patch: parsed.data,
      reason:
        "Cập nhật thông tin cửa hàng, logo, hạn mức nạp, bảo trì, ngân hàng tham khảo và chính sách",
    });

    if (!res.ok) {
      return { ok: false, message: res.error };
    }

    return {
      ok: true,
      message: "Đã lưu cài đặt hệ thống và làm mới bộ nhớ đệm.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi lưu cài đặt cửa hàng.",
    };
  }
}

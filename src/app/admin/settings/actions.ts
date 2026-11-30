"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { updateSiteSettingsSection } from "@/lib/admin/audit";
import { AuthorizationError, requirePermission } from "@/lib/auth/guards";
import { sendTestAdminAlert } from "@/lib/notifications/admin-alerts";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/types";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import {
  generalSettingsSchema,
  privateAlertSettingsSchema,
  type GeneralSettingsInput,
  type PrivateAlertSettingsInput,
} from "@/lib/validation/admin";
import { SupportSettingsSchema } from "@/lib/validation/settings";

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

export async function savePrivateAlertSettingsAction(
  input: PrivateAlertSettingsInput
): Promise<{ ok: boolean; message: string }> {
  try {
    await requirePermission("manage_settings");
    const parsed = privateAlertSettingsSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Cấu hình Bot cảnh báo không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { error } = await supabase.rpc("admin_save_private_alert_settings", {
      p_payload: parsed.data as unknown as Json,
    });

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    revalidatePath("/admin/settings");
    return {
      ok: true,
      message: "Đã lưu cấu hình cảnh báo Telegram & Discord bảo mật trên Server.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi lưu cấu hình Bot cảnh báo.",
    };
  }
}

export async function testAdminAlertAction(input: {
  channel: "telegram" | "discord";
  settings: PrivateAlertSettingsInput;
}): Promise<{ ok: boolean; message: string }> {
  try {
    await requirePermission("manage_settings");
    const channel = input.channel === "discord" ? "discord" : "telegram";
    const parsed = privateAlertSettingsSchema.safeParse(input.settings);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Thông số kết nối chưa hợp lệ.",
      };
    }

    return await sendTestAdminAlert(channel, parsed.data);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi gửi thử thông báo.",
    };
  }
}

const operationsQuickSchema = z.object({
  working_hours_start: SupportSettingsSchema.shape.working_hours_start,
  working_hours_end: SupportSettingsSchema.shape.working_hours_end,
  anti_phishing_note: SupportSettingsSchema.shape.anti_phishing_note,
  show_recent_sales_toast: z.boolean(),
});

export async function saveOperationsQuickSettingsAction(
  input: z.input<typeof operationsQuickSchema>
): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = await requirePermission("manage_settings");
    const parsed = operationsQuickSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Cấu hình vận hành không hợp lệ.",
      };
    }

    const current = await getSiteSettings();
    const res = await updateSiteSettingsSection(ctx, {
      action: "admin_update_operations_settings",
      patch: {
        support: {
          ...current.support,
          working_hours_start: parsed.data.working_hours_start,
          working_hours_end: parsed.data.working_hours_end,
          anti_phishing_note: parsed.data.anti_phishing_note,
        },
        homepage_sections: {
          ...current.homepage_sections,
          show_recent_sales_toast: parsed.data.show_recent_sales_toast,
        },
      },
      reason:
        "Cập nhật khung giờ hỗ trợ, cảnh báo chống giả mạo và hiển thị social proof",
    });

    if (!res.ok) {
      return { ok: false, message: res.error };
    }

    return {
      ok: true,
      message: "Đã lưu cấu hình vận hành & chống giả mạo.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi lưu cấu hình vận hành.",
    };
  }
}

"use server";

import { revalidatePath, revalidateTag, updateTag } from "next/cache";
import { requireAdmin, updateSiteSettingsSection } from "@/lib/admin/audit";
import { AuthorizationError, requirePermission } from "@/lib/auth/guards";
import { invalidateCatalogCache } from "@/lib/catalog/store-catalog";
import {
  invalidatePrivateAlertSettings,
  sendTestAdminAlert,
} from "@/lib/notifications/admin-alerts";
import { isSePayApiReconcileConfigured } from "@/lib/payments/bank-webhook";
import { reconcileSePayApiTransactions } from "@/lib/payments/process-bank-transfer";
import { invalidateSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/types";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import {
  generalSettingsSchema,
  privateAlertSettingsSchema,
  type GeneralSettingsInput,
  type PrivateAlertSettingsInput,
} from "@/lib/validation/admin";
import type { SiteSettings } from "@/lib/validation/settings";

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

    const isOwnerAdmin = ctx.profile.role === "admin";
    if (
      !isOwnerAdmin &&
      (input.bank_info !== undefined ||
        input.topup_bonus_tiers !== undefined ||
        input.vip_tiers_enabled !== undefined)
    ) {
      return {
        ok: false,
        message:
          "Chỉ Quản trị viên chính (Owner Admin) mới có quyền thay đổi tài khoản ngân hàng VietQR hoặc bậc thưởng nạp ví.",
      };
    }

    const scopedPatch: Partial<SiteSettings> = isOwnerAdmin
      ? parsed.data
      : {
          store_name: parsed.data.store_name,
          store_tagline: parsed.data.store_tagline,
          logo_url: parsed.data.logo_url,
          favicon_url: parsed.data.favicon_url,
          og_image_url: parsed.data.og_image_url,
          maintenance_mode: parsed.data.maintenance_mode,
          maintenance_message: parsed.data.maintenance_message,
          footer: parsed.data.footer,
          policies: parsed.data.policies,
        };

    const res = await updateSiteSettingsSection(ctx, {
      action: "admin_update_general_settings",
      patch: scopedPatch,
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
    await requireAdmin();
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

    invalidatePrivateAlertSettings();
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
    const ctx = await requireAdmin();
    const rl = await checkRateLimit("purchase", `admin-test-alert:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message:
          "Bạn đang gửi thử thông báo quá nhanh. Vui lòng đợi khoảng 1 phút rồi thử lại.",
      };
    }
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

export async function reconcileSePayNowAction(): Promise<{
  ok: boolean;
  message: string;
  fetched?: number;
  credited?: number;
}> {
  try {
    const ctx = await requireAdmin();
    const rl = await checkRateLimit("purchase", `admin-sepay-reconcile:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Bạn vừa chạy đối soát SePay gần đây. Vui lòng đợi ít giây rồi thử lại.",
      };
    }

    if (!isSePayApiReconcileConfigured()) {
      return {
        ok: false,
        message:
          "Chưa cấu hình biến môi trường SEPAY_API_TOKEN trên máy chủ để gọi SePay API v2.",
      };
    }

    const admin = tryCreateAdminClient();
    if (!admin) {
      return {
        ok: false,
        message: "Chưa cấu hình kết nối máy chủ cơ sở dữ liệu.",
      };
    }

    const summary = await reconcileSePayApiTransactions(admin, {
      maxPages: 3,
      lookbackHours: 48,
    });

    if (!summary.ok) {
      return {
        ok: false,
        message: summary.error || "Không thể đối soát giao dịch từ SePay API v2 lúc này.",
      };
    }

    try {
      revalidatePath("/admin");
      revalidatePath("/admin/transactions");
      revalidatePath("/admin/settings");
      revalidatePath("/admin/users");
      revalidatePath("/deposit");
      revalidatePath("/orders");
      revalidatePath("/account");
    } catch {
      // Ignore outside request context
    }

    return {
      ok: true,
      fetched: summary.fetched,
      credited: summary.credited,
      message:
        summary.credited > 0
          ? `Đối soát SePay API v2 thành công: quét ${summary.fetched} giao dịch, tự động cộng ví ${summary.credited} đơn nạp.`
          : `Kết nối SePay API v2 ổn định: đã quét ${summary.fetched} giao dịch gần đây, không có đơn nạp nào bị sót.`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi chạy đối soát SePay API v2.",
    };
  }
}

export async function clearStorefrontCacheAction(): Promise<{
  ok: boolean;
  message: string;
}> {
  try {
    const ctx = await requirePermission("manage_settings");
    const rl = await checkRateLimit("purchase", `admin-clear-cache:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Bạn vừa làm mới bộ nhớ đệm. Vui lòng đợi ít giây rồi thử lại.",
      };
    }

    invalidateSiteSettings();
    invalidateCatalogCache();
    invalidatePrivateAlertSettings();
    try {
      updateTag("music-tracks");
    } catch {
      try {
        revalidateTag("music-tracks", { expire: 0 });
      } catch {
        // Ignore outside request context
      }
    }

    for (const targetPath of [
      "/",
      "/store",
      "/support",
      "/deposit",
      "/terms",
      "/privacy",
      "/refund-policy",
      "/admin",
      "/admin/products",
      "/admin/sellers",
      "/admin/settings",
      "/admin/appearance",
      "/seller",
    ]) {
      try {
        revalidatePath(targetPath);
      } catch {
        // Ignore outside request context
      }
    }

    return {
      ok: true,
      message:
        "Đã xóa toàn bộ bộ nhớ đệm trên máy chủ — website đã đồng bộ dữ liệu mới nhất từ Supabase.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi làm mới bộ nhớ đệm.",
    };
  }
}

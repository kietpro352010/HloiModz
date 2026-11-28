import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import type { AuthContext } from "@/lib/auth/guards";
import {
  getZaloPayCallbackUrl,
  getZaloPayConfig,
} from "@/lib/payments/zalopay";
import { invalidateSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Database, Json } from "@/lib/supabase/types";
import {
  SiteSettingsSchema,
  parseSiteSettingsWithFallback,
  type SiteSettings,
} from "@/lib/validation/settings";

export interface WriteAdminAuditLogInput {
  actorId: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  oldData?: Json | null;
  newData?: Json | null;
  reason?: string | null;
  ipAddress?: string | null;
}

export async function writeAdminAuditLog(
  supabase: SupabaseClient<Database>,
  input: WriteAdminAuditLogInput
): Promise<{ ok: boolean; error: string | null }> {
  const { error } = await supabase.from("admin_audit_logs").insert({
    actor_id: input.actorId,
    action: input.action,
    target_type: input.targetType,
    target_id: input.targetId ?? null,
    old_data: input.oldData ?? null,
    new_data: input.newData ?? null,
    reason: input.reason ?? null,
    ip_address: input.ipAddress ?? null,
  });

  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true, error: null };
}

export function maskZaloPayAppId(appId: string): string {
  const trimmed = appId.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 2) {
    return "*".repeat(trimmed.length);
  }
  return `${trimmed.slice(0, 2)}${"*".repeat(trimmed.length - 2)}`;
}

export interface MaskedZaloPayStatus {
  configured: boolean;
  environment: "sandbox" | "production" | "unconfigured";
  maskedAppId: string | null;
  callbackUrl: string;
  missingVars: string[];
}

export function getMaskedZaloPayStatus(): MaskedZaloPayStatus {
  const rawAppId = process.env.ZALOPAY_APP_ID?.trim() ?? "";
  const key1 = process.env.ZALOPAY_KEY1?.trim() ?? "";
  const key2 = process.env.ZALOPAY_KEY2?.trim() ?? "";
  const endpoint = process.env.ZALOPAY_ENDPOINT?.trim() ?? "";

  const missingVars: string[] = [];
  if (!rawAppId) missingVars.push("ZALOPAY_APP_ID");
  if (!key1) missingVars.push("ZALOPAY_KEY1");
  if (!key2) missingVars.push("ZALOPAY_KEY2");
  if (!endpoint) missingVars.push("ZALOPAY_ENDPOINT");

  const config = getZaloPayConfig();
  const configured = config !== null;

  let environment: MaskedZaloPayStatus["environment"] = "unconfigured";
  if (configured) {
    const lowerEndpoint = config.endpoint.toLowerCase();
    environment =
      lowerEndpoint.includes("sb-openapi") || lowerEndpoint.includes("sandbox")
        ? "sandbox"
        : "production";
  }

  return {
    configured,
    environment,
    maskedAppId: rawAppId ? maskZaloPayAppId(rawAppId) : null,
    callbackUrl: getZaloPayCallbackUrl(),
    missingVars,
  };
}

export interface UpdateSiteSettingsSectionInput {
  action: string;
  patch: Partial<SiteSettings>;
  reason?: string | null;
  supabase?: SupabaseClient<Database>;
}

export type UpdateSiteSettingsSectionResult =
  | { ok: true; settings: SiteSettings }
  | { ok: false; error: string };

export async function updateSiteSettingsSection(
  ctx: Pick<AuthContext, "userId">,
  input: UpdateSiteSettingsSectionInput
): Promise<UpdateSiteSettingsSectionResult> {
  const supabase = input.supabase ?? (await tryCreateClient());
  if (!supabase) {
    return {
      ok: false,
      error: "Chưa cấu hình kết nối Supabase.",
    };
  }

  const { data: currentRow, error: fetchError } = await supabase
    .from("site_settings")
    .select("data")
    .eq("id", 1)
    .maybeSingle();

  if (fetchError) {
    return {
      ok: false,
      error: "Không thể đọc cấu hình hệ thống hiện tại.",
    };
  }

  const currentSettings = parseSiteSettingsWithFallback(currentRow?.data);

  const mergedCandidate: SiteSettings = {
    ...currentSettings,
    ...input.patch,
    theme: input.patch.theme
      ? { ...currentSettings.theme, ...input.patch.theme }
      : currentSettings.theme,
    hero: input.patch.hero
      ? { ...currentSettings.hero, ...input.patch.hero }
      : currentSettings.hero,
    character_slots: input.patch.character_slots
      ? {
          ...currentSettings.character_slots,
          ...input.patch.character_slots,
        }
      : currentSettings.character_slots,
    homepage_sections: input.patch.homepage_sections
      ? {
          ...currentSettings.homepage_sections,
          ...input.patch.homepage_sections,
        }
      : currentSettings.homepage_sections,
    support: input.patch.support
      ? { ...currentSettings.support, ...input.patch.support }
      : currentSettings.support,
    policies: input.patch.policies
      ? { ...currentSettings.policies, ...input.patch.policies }
      : currentSettings.policies,
  };

  const parsed = SiteSettingsSchema.safeParse(mergedCandidate);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Cấu hình hệ thống không hợp lệ.",
    };
  }

  const { error: upsertError } = await supabase.from("site_settings").upsert(
    {
      id: 1,
      data: parsed.data as unknown as Json,
      updated_by: ctx.userId,
    },
    { onConflict: "id" }
  );

  if (upsertError) {
    return {
      ok: false,
      error: "Không thể lưu cấu hình hệ thống. Vui lòng kiểm tra quyền truy cập.",
    };
  }

  await writeAdminAuditLog(supabase, {
    actorId: ctx.userId,
    action: input.action,
    targetType: "site_settings",
    targetId: "1",
    oldData: currentSettings as unknown as Json,
    newData: parsed.data as unknown as Json,
    reason: input.reason ?? null,
  });

  invalidateSiteSettings();
  revalidatePath("/");
  revalidatePath("/store");
  revalidatePath("/support");
  revalidatePath("/terms");
  revalidatePath("/privacy");
  revalidatePath("/refund-policy");
  revalidatePath("/admin/appearance");
  revalidatePath("/admin/settings");

  return {
    ok: true,
    settings: parsed.data,
  };
}

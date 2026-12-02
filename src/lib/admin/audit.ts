import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import type { AuthContext } from "@/lib/auth/guards";
import {
  getBankWebhookSecretConfig,
  getBankWebhookUrl,
} from "@/lib/payments/bank-webhook";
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

export interface MaskedBankWebhookStatus {
  configured: boolean;
  providerSource:
    | "BANK_WEBHOOK_SECRET"
    | "SEPAY_WEBHOOK_SECRET"
    | "CASSO_WEBHOOK_SECRET"
    | null;
  webhookUrl: string;
}

export function getMaskedBankWebhookStatus(): MaskedBankWebhookStatus {
  const cfg = getBankWebhookSecretConfig();
  return {
    configured: cfg !== null,
    providerSource: cfg?.source ?? null,
    webhookUrl: getBankWebhookUrl(),
  };
}

export interface UpdateSiteSettingsSectionInput {
  action: string;
  patch: Omit<Partial<SiteSettings>, "global_announcement"> & {
    global_announcement?: Partial<SiteSettings["global_announcement"]>;
  };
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

  const definedPatch: Partial<SiteSettings> = {};
  for (const [key, value] of Object.entries(input.patch) as [
    keyof SiteSettings,
    SiteSettings[keyof SiteSettings] | undefined,
  ][]) {
    if (value !== undefined) {
      (definedPatch as Record<string, unknown>)[key] = value;
    }
  }

  const mergedCandidate: SiteSettings = {
    ...currentSettings,
    ...definedPatch,
    logo_url:
      definedPatch.logo_url !== undefined
        ? definedPatch.logo_url
        : currentSettings.logo_url,
    favicon_url:
      definedPatch.favicon_url !== undefined
        ? definedPatch.favicon_url
        : currentSettings.favicon_url,
    og_image_url:
      definedPatch.og_image_url !== undefined
        ? definedPatch.og_image_url
        : currentSettings.og_image_url,
    theme: definedPatch.theme
      ? { ...currentSettings.theme, ...definedPatch.theme }
      : currentSettings.theme,
    announcement: definedPatch.announcement
      ? { ...currentSettings.announcement, ...definedPatch.announcement }
      : currentSettings.announcement,
    global_announcement: definedPatch.global_announcement
      ? {
          ...currentSettings.global_announcement,
          ...definedPatch.global_announcement,
        }
      : currentSettings.global_announcement,
    hero: definedPatch.hero
      ? { ...currentSettings.hero, ...definedPatch.hero }
      : currentSettings.hero,
    character_slots: definedPatch.character_slots
      ? {
          gojo: definedPatch.character_slots.gojo
            ? {
                ...currentSettings.character_slots.gojo,
                ...definedPatch.character_slots.gojo,
              }
            : currentSettings.character_slots.gojo,
          sukuna: definedPatch.character_slots.sukuna
            ? {
                ...currentSettings.character_slots.sukuna,
                ...definedPatch.character_slots.sukuna,
              }
            : currentSettings.character_slots.sukuna,
          leon: definedPatch.character_slots.leon
            ? {
                ...currentSettings.character_slots.leon,
                ...definedPatch.character_slots.leon,
              }
            : currentSettings.character_slots.leon,
        }
      : currentSettings.character_slots,
    homepage_sections: definedPatch.homepage_sections
      ? {
          ...currentSettings.homepage_sections,
          ...definedPatch.homepage_sections,
        }
      : currentSettings.homepage_sections,
    storefront_content: definedPatch.storefront_content
      ? {
          ...currentSettings.storefront_content,
          ...definedPatch.storefront_content,
          bottom_cta: definedPatch.storefront_content.bottom_cta
            ? {
                ...currentSettings.storefront_content.bottom_cta,
                ...definedPatch.storefront_content.bottom_cta,
              }
            : currentSettings.storefront_content.bottom_cta,
        }
      : currentSettings.storefront_content,
    footer: definedPatch.footer
      ? { ...currentSettings.footer, ...definedPatch.footer }
      : currentSettings.footer,
    support: definedPatch.support
      ? { ...currentSettings.support, ...definedPatch.support }
      : currentSettings.support,
    bank_info: definedPatch.bank_info
      ? { ...currentSettings.bank_info, ...definedPatch.bank_info }
      : currentSettings.bank_info,
    faq_items:
      definedPatch.faq_items !== undefined
        ? definedPatch.faq_items
        : currentSettings.faq_items,
    policies: definedPatch.policies
      ? { ...currentSettings.policies, ...definedPatch.policies }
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
  revalidatePath("/deposit");
  revalidatePath("/terms");
  revalidatePath("/privacy");
  revalidatePath("/refund-policy");
  revalidatePath("/admin/appearance");
  revalidatePath("/admin/settings");
  revalidatePath("/admin");
  revalidatePath("/admin/transactions");

  return {
    ok: true,
    settings: parsed.data,
  };
}

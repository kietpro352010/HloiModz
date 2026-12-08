import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import {
  AuthorizationError,
  requireStaff,
  type AuthContext,
} from "@/lib/auth/guards";
import { removeReplacedPublicMediaUrls } from "@/lib/admin/private-vault";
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

export async function requireAdmin(): Promise<AuthContext> {
  const ctx = await requireStaff();
  if (ctx.profile.role !== "admin") {
    throw new AuthorizationError(
      "Chỉ Quản trị viên chính (Owner Admin) mới có quyền thực hiện thao tác này.",
      403,
      "FORBIDDEN"
    );
  }
  return ctx;
}

function compactAuditValue(val: unknown): Json {
  if (val === null || val === undefined) return null;
  if (typeof val === "string") {
    return val.length > 300
      ? `${val.slice(0, 300)}… [len=${val.length}]`
      : val;
  }
  if (typeof val === "number" || typeof val === "boolean") return val;
  if (Array.isArray(val)) {
    const sliced = val.slice(0, 12).map((item) => compactAuditValue(item));
    if (val.length > 12) {
      sliced.push(`[+${val.length - 12} items]`);
    }
    return sliced;
  }
  if (typeof val === "object") {
    const out: Record<string, Json> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = compactAuditValue(v);
    }
    return out;
  }
  return String(val);
}

export function computeAuditJsonDiff(
  oldRecord: Record<string, unknown> | null | undefined,
  newRecord: Record<string, unknown> | null | undefined
): { oldDiff: Json; newDiff: Json } {
  const oldObj = oldRecord ?? {};
  const newObj = newRecord ?? {};
  const allKeys = new Set([...Object.keys(oldObj), ...Object.keys(newObj)]);
  const oldDiff: Record<string, Json> = {};
  const newDiff: Record<string, Json> = {};

  for (const key of allKeys) {
    if (key === "updated_at") continue;
    const before = oldObj[key];
    const after = newObj[key];
    if (JSON.stringify(before ?? null) !== JSON.stringify(after ?? null)) {
      oldDiff[key] = compactAuditValue(before);
      newDiff[key] = compactAuditValue(after);
    }
  }

  return { oldDiff, newDiff };
}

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
    old_data:
      input.oldData !== undefined && input.oldData !== null
        ? compactAuditValue(input.oldData)
        : null,
    new_data:
      input.newData !== undefined && input.newData !== null
        ? compactAuditValue(input.newData)
        : null,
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

export function getMaskedZaloPayStatus(
  baseUrl?: string
): MaskedZaloPayStatus {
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
    callbackUrl: getZaloPayCallbackUrl(baseUrl),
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

export function getMaskedBankWebhookStatus(
  baseUrl?: string
): MaskedBankWebhookStatus {
  const cfg = getBankWebhookSecretConfig();
  return {
    configured: cfg !== null,
    providerSource: cfg?.source ?? null,
    webhookUrl: getBankWebhookUrl(baseUrl),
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

function collectSiteSettingsPublicMediaUrls(
  settings: SiteSettings
): Array<string | null | undefined> {
  return [
    settings.logo_url,
    settings.favicon_url,
    settings.og_image_url,
    settings.bank_info.qr_image_url,
    settings.hero.banner_image_url,
    settings.hero.video_url,
    settings.hero.video_poster_url,
    settings.character_slots.gojo.media_url,
    settings.character_slots.gojo.poster_url,
    settings.character_slots.sukuna.media_url,
    settings.character_slots.sukuna.poster_url,
    settings.character_slots.leon.media_url,
    settings.character_slots.leon.poster_url,
  ];
}

export async function updateSiteSettingsSection(
  _ctx: Pick<AuthContext, "userId">,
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
    topup_bonus_tiers:
      definedPatch.topup_bonus_tiers !== undefined
        ? definedPatch.topup_bonus_tiers
        : currentSettings.topup_bonus_tiers,
    vip_tiers_enabled:
      definedPatch.vip_tiers_enabled !== undefined
        ? definedPatch.vip_tiers_enabled
        : currentSettings.vip_tiers_enabled,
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

  // Build normalized patch using validated subsections so RPC deep-merge stores sanitized values
  const sanitizedPatch: Record<string, Json> = {};
  for (const key of Object.keys(definedPatch) as Array<keyof SiteSettings>) {
    sanitizedPatch[key] = parsed.data[key] as unknown as Json;
  }

  const sectionName =
    input.action
      .replace(/^admin_(?:update|patch)_/, "")
      .replace(/_settings$/, "")
      .slice(0, 40) || "general";

  const { data: rpcResult, error: rpcError } = await supabase.rpc(
    "admin_patch_site_settings_section",
    {
      p_section: sectionName,
      p_patch: sanitizedPatch,
      p_reason: input.reason ?? undefined,
    }
  );

  if (rpcError) {
    const isForbidden =
      rpcError.code === "42501" ||
      (rpcError.message ?? "").includes("FORBIDDEN");
    return {
      ok: false,
      error: isForbidden
        ? "Bạn không có quyền thay đổi phân khu cấu hình này (thông tin ngân hàng / hạn mức nạp yêu cầu quyền Quản trị viên chính)."
        : "Không thể lưu cấu hình hệ thống. Vui lòng kiểm tra quyền truy cập.",
    };
  }

  const savedData =
    rpcResult && typeof rpcResult === "object" && !Array.isArray(rpcResult)
      ? (rpcResult as Record<string, unknown>).data
      : parsed.data;
  const finalSettings = parseSiteSettingsWithFallback(savedData ?? parsed.data);

  await removeReplacedPublicMediaUrls(
    collectSiteSettingsPublicMediaUrls(currentSettings),
    collectSiteSettingsPublicMediaUrls(finalSettings),
    [
      "hero",
      "showcase",
      "appearance",
      "brand",
      "branding",
      "settings",
      "bank-qr",
    ]
  );

  invalidateSiteSettings();
  if (sectionName === "daily_announcement") {
    revalidatePath("/admin");
    revalidatePath("/admin/appearance");
  } else {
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
  }

  return {
    ok: true,
    settings: finalSettings,
  };
}

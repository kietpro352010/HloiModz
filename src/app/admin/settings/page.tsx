import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import {
  SettingsAdminClient,
  type MaskedPrivateAlertView,
} from "@/components/admin/SettingsAdminClient";
import {
  getMaskedBankWebhookStatus,
  getMaskedZaloPayStatus,
} from "@/lib/admin/audit";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { resolveRuntimeSiteBaseUrl } from "@/lib/seo/site-url";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Cài đặt Cửa hàng & Ngân hàng | Admin",
};

const DEFAULT_MASKED_ALERT_VIEW: MaskedPrivateAlertView = {
  telegram_enabled: false,
  has_telegram_bot_token: false,
  masked_telegram_bot_token: "",
  telegram_chat_id: "",
  discord_enabled: false,
  has_discord_webhook_url: false,
  masked_discord_webhook_url: "",
  notify_on_order: true,
  notify_on_deposit: true,
  notify_on_withdrawal: true,
  notify_on_ticket: true,
  notify_on_low_stock: true,
};

function parseMaskedPrivateAlertView(raw: unknown): MaskedPrivateAlertView {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return DEFAULT_MASKED_ALERT_VIEW;
  }
  const r = raw as Record<string, unknown>;
  const rawTg =
    typeof r.telegram_bot_token === "string" ? r.telegram_bot_token.trim() : "";
  const rawDc =
    typeof r.discord_webhook_url === "string" ? r.discord_webhook_url.trim() : "";
  const hasTg =
    typeof r.has_telegram_bot_token === "boolean"
      ? r.has_telegram_bot_token
      : rawTg.length > 0;
  const hasDc =
    typeof r.has_discord_webhook_url === "boolean"
      ? r.has_discord_webhook_url
      : rawDc.length > 0;
  const maskedTg =
    typeof r.masked_telegram_bot_token === "string" && r.masked_telegram_bot_token
      ? r.masked_telegram_bot_token
      : hasTg
        ? `••••••••${rawTg.slice(-4)}`
        : "";
  const maskedDc =
    typeof r.masked_discord_webhook_url === "string" && r.masked_discord_webhook_url
      ? r.masked_discord_webhook_url
      : hasDc
        ? `https://discord.com/api/webhooks/••••••••${rawDc.slice(-6)}`
        : "";

  return {
    telegram_enabled: Boolean(r.telegram_enabled),
    has_telegram_bot_token: hasTg,
    masked_telegram_bot_token: maskedTg,
    telegram_chat_id:
      typeof r.telegram_chat_id === "string" ? r.telegram_chat_id : "",
    discord_enabled: Boolean(r.discord_enabled),
    has_discord_webhook_url: hasDc,
    masked_discord_webhook_url: maskedDc,
    notify_on_order: r.notify_on_order !== false,
    notify_on_deposit: r.notify_on_deposit !== false,
    notify_on_withdrawal: r.notify_on_withdrawal !== false,
    notify_on_ticket: r.notify_on_ticket !== false,
    notify_on_low_stock: r.notify_on_low_stock !== false,
  };
}

async function SettingsAdminContent() {
  const [access, settings, supabase, runtimeBaseUrl] = await Promise.all([
    getAdminPageAccessOrRedirect("manage_settings"),
    getSiteSettings(),
    tryCreateClient(),
    resolveRuntimeSiteBaseUrl(),
  ]);
  if (!access.allowed) {
    forbidden();
  }

  const isOwnerAdmin = access.ctx.profile.role === "admin";
  let maskedAlertView = DEFAULT_MASKED_ALERT_VIEW;
  if (isOwnerAdmin && supabase) {
    const { data, error } = await supabase.rpc("admin_get_private_alert_settings");
    if (!error && data) {
      maskedAlertView = parseMaskedPrivateAlertView(data);
    }
  }

  const sanitizedSettings = isOwnerAdmin
    ? settings
    : {
        ...settings,
        bank_info: {
          ...settings.bank_info,
          account_number: "",
          account_holder: "",
          qr_image_url: null,
        },
      };

  return (
    <SettingsAdminClient
      initialSettings={sanitizedSettings}
      isOwnerAdmin={isOwnerAdmin}
      maskedAlertView={isOwnerAdmin ? maskedAlertView : undefined}
      zalopayStatus={
        isOwnerAdmin ? getMaskedZaloPayStatus(runtimeBaseUrl) : undefined
      }
      bankWebhookStatus={
        isOwnerAdmin ? getMaskedBankWebhookStatus(runtimeBaseUrl) : undefined
      }
    />
  );
}

export default function AdminSettingsPage() {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <SettingsAdminContent />
    </Suspense>
  );
}

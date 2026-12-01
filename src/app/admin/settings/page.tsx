import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { SettingsAdminClient } from "@/components/admin/SettingsAdminClient";
import {
  getMaskedBankWebhookStatus,
  getMaskedZaloPayStatus,
} from "@/lib/admin/audit";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateClient } from "@/lib/supabase/server";
import type { PrivateAlertSettings } from "@/lib/supabase/types";

const DEFAULT_PRIVATE_ALERT_SETTINGS: PrivateAlertSettings = {
  telegram_enabled: false,
  telegram_bot_token: "",
  telegram_chat_id: "",
  discord_enabled: false,
  discord_webhook_url: "",
  notify_on_order: true,
  notify_on_deposit: true,
  notify_on_withdrawal: true,
  notify_on_ticket: true,
  notify_on_low_stock: true,
};

function parsePrivateAlertSettings(raw: unknown): PrivateAlertSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return DEFAULT_PRIVATE_ALERT_SETTINGS;
  }
  const r = raw as Record<string, unknown>;
  return {
    telegram_enabled: Boolean(r.telegram_enabled),
    telegram_bot_token:
      typeof r.telegram_bot_token === "string" ? r.telegram_bot_token : "",
    telegram_chat_id:
      typeof r.telegram_chat_id === "string" ? r.telegram_chat_id : "",
    discord_enabled: Boolean(r.discord_enabled),
    discord_webhook_url:
      typeof r.discord_webhook_url === "string" ? r.discord_webhook_url : "",
    notify_on_order: r.notify_on_order !== false,
    notify_on_deposit: r.notify_on_deposit !== false,
    notify_on_withdrawal: r.notify_on_withdrawal !== false,
    notify_on_ticket: r.notify_on_ticket !== false,
    notify_on_low_stock: r.notify_on_low_stock !== false,
  };
}

async function SettingsAdminContent() {
  const [access, settings, supabase] = await Promise.all([
    getAdminPageAccessOrRedirect("manage_settings"),
    getSiteSettings(),
    tryCreateClient(),
  ]);
  if (!access.allowed) {
    return (
      <div
        role="alert"
        className="mx-auto max-w-lg space-y-4 rounded-2xl border border-red-500/30 bg-[#121217] p-6 text-center"
      >
        <ShieldAlert className="mx-auto h-8 w-8 text-red-400" />
        <p className="font-mono text-xs uppercase tracking-widest text-red-400">
          403 · Forbidden
        </p>
        <h1 className="text-lg font-bold text-[#FAFAFA]">
          Không có quyền truy cập cài đặt hệ thống
        </h1>
        <Link
          href="/admin"
          className="inline-block rounded-xl border border-white/10 bg-[#09090B] px-4 py-2 text-xs text-slate-200"
        >
          Về tổng quan quản trị
        </Link>
      </div>
    );
  }

  let initialAlertSettings = DEFAULT_PRIVATE_ALERT_SETTINGS;
  if (supabase) {
    const { data, error } = await supabase.rpc("admin_get_private_alert_settings");
    if (!error && data) {
      initialAlertSettings = parsePrivateAlertSettings(data);
    }
  }

  const zalopayStatus = getMaskedZaloPayStatus();
  const bankWebhookStatus = getMaskedBankWebhookStatus();

  return (
    <SettingsAdminClient
      initialSettings={settings}
      initialAlertSettings={initialAlertSettings}
      zalopayStatus={zalopayStatus}
      bankWebhookStatus={bankWebhookStatus}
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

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

async function SettingsAdminContent() {
  const [access, settings] = await Promise.all([
    getAdminPageAccessOrRedirect("manage_settings"),
    getSiteSettings(),
  ]);
  if (!access.allowed) {
    return (
      <div
        role="alert"
        className="mx-auto max-w-lg space-y-4 rounded-2xl border border-red-500/30 bg-[#0F0B1A] p-6 text-center"
      >
        <ShieldAlert className="mx-auto h-8 w-8 text-red-400" />
        <p className="font-mono text-xs uppercase tracking-widest text-red-400">
          403 · Forbidden
        </p>
        <h1 className="text-lg font-bold text-[#F8FAFC]">
          Không có quyền truy cập cài đặt hệ thống
        </h1>
        <Link
          href="/admin"
          className="inline-block rounded-xl border border-white/10 bg-[#06060A] px-4 py-2 text-xs text-slate-200"
        >
          Về tổng quan quản trị
        </Link>
      </div>
    );
  }

  const zalopayStatus = getMaskedZaloPayStatus();
  const bankWebhookStatus = getMaskedBankWebhookStatus();

  return (
    <SettingsAdminClient
      initialSettings={settings}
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

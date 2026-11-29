import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { AppearanceAdminClient } from "@/components/admin/AppearanceAdminClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { evaluateStaffAccess, getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateClient } from "@/lib/supabase/server";

async function AppearanceAdminContent() {
  const [access, settings, supabase] = await Promise.all([
    getAdminPageAccessOrRedirect(),
    getSiteSettings(),
    tryCreateClient(),
  ]);
  if (!access.allowed) {
    return null;
  }

  const canTheme = evaluateStaffAccess(access.ctx.profile, "manage_theme").ok;
  const canMusic = evaluateStaffAccess(access.ctx.profile, "manage_music").ok;

  if (!canTheme && !canMusic) {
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
          Không có quyền chỉnh sửa giao diện hoặc nhạc nền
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

  if (!supabase) {
    return (
      <ErrorState
        title="Chưa cấu hình cơ sở dữ liệu"
        message="Không thể tải cấu hình giao diện do thiếu cấu hình Supabase."
      />
    );
  }

  const tracksRes = canMusic
    ? await supabase
        .from("music_tracks")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false })
    : { data: [] };

  return (
    <AppearanceAdminClient
      initialSettings={settings}
      tracks={tracksRes.data ?? []}
      canTheme={canTheme}
      canMusic={canMusic}
    />
  );
}

export default function AdminAppearancePage() {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <AppearanceAdminContent />
    </Suspense>
  );
}

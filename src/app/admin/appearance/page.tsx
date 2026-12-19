import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { AppearanceAdminClient } from "@/components/admin/AppearanceAdminClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { evaluateStaffAccess, getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { getLiveSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Giao diện, Banner & Nhạc nền | Admin",
};

async function AppearanceAdminContent() {
  const [access, settings, supabase] = await Promise.all([
    getAdminPageAccessOrRedirect(),
    getLiveSiteSettings(),
    tryCreateClient(),
  ]);
  if (!access.allowed) {
    forbidden();
  }

  const canTheme = evaluateStaffAccess(access.ctx.profile, "manage_theme").ok;
  const canMusic = evaluateStaffAccess(access.ctx.profile, "manage_music").ok;

  if (!canTheme && !canMusic) {
    forbidden();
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

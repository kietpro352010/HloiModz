import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { AdminReadOnlyBanner } from "@/components/admin/AdminReadOnlyBanner";
import { AppearanceAdminClient } from "@/components/admin/AppearanceAdminClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { isOwnerAdmin } from "@/lib/auth/roles";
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

  if (!supabase) {
    return (
      <ErrorState
        title="Chưa cấu hình cơ sở dữ liệu"
        message="Không thể tải cấu hình giao diện do thiếu cấu hình Supabase."
      />
    );
  }

  const owner = isOwnerAdmin(access.ctx.profile);
  const tracksRes = await supabase
    .from("music_tracks")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });

  return (
    <div className="space-y-4">
      {!owner && (
        <AdminReadOnlyBanner
          title="Chế độ Chỉ xem — Giao diện & Nội dung Cửa hàng"
          description="Bạn có thể xem toàn bộ thiết lập banner, thông báo, hỗ trợ và danh sách nhạc nền. Chỉ Chủ cửa hàng (Admin) mới được phép chỉnh sửa."
        />
      )}
      <div className={!owner ? "pointer-events-none select-none opacity-80" : undefined}>
        <AppearanceAdminClient
          initialSettings={settings}
          tracks={tracksRes.data ?? []}
          canTheme={true}
          canMusic={true}
        />
      </div>
    </div>
  );
}

export default function AdminAppearancePage() {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <AppearanceAdminContent />
    </Suspense>
  );
}

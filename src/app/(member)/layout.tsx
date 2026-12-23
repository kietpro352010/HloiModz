import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import Loading from "@/app/loading";
import { MemberSidebar } from "@/components/member/MemberSidebar";
import { AnnouncementBar } from "@/components/shared/AnnouncementBar";
import { CommandPalette } from "@/components/shared/CommandPalette";
import { FloatingSocialDock } from "@/components/shared/FloatingSocialDock";
import { GlobalBroadcastModal } from "@/components/shared/GlobalBroadcastModal";
import { MaintenanceView } from "@/components/shared/MaintenanceView";
import { MarkdownContent } from "@/components/shared/MarkdownContent";
import { MobileBottomNav } from "@/components/shared/MobileBottomNav";
import { NotificationBell } from "@/components/shared/NotificationBell";
import { StoreFooter } from "@/components/shared/StoreFooter";
import { StoreHeader } from "@/components/shared/StoreHeader";
import { evaluateStaffAccess, requireUserOrRedirect } from "@/lib/auth/guards";
import { isSellerProfile } from "@/lib/auth/roles";
import { getActiveMusicTracks } from "@/lib/catalog/music-tracks";
import { getLiveSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateClient } from "@/lib/supabase/server";
import type { UserNotification } from "@/lib/supabase/types";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

async function fetchInitialMemberNotifications(): Promise<UserNotification[]> {
  const supabase = await tryCreateClient();
  if (!supabase) return [];
  const { data } = await supabase
    .from("user_notifications")
    .select("id, user_id, kind, title, body, href, is_read, created_at")
    .order("created_at", { ascending: false })
    .limit(15);
  return data ?? [];
}

async function MemberGate({ children }: { children: ReactNode }) {
  const settingsPromise = getLiveSiteSettings();
  const [ctx, settings, activeTracks, notifications] = await Promise.all([
    requireUserOrRedirect("/account"),
    settingsPromise,
    settingsPromise.then((s) =>
      s.music_widget_enabled ? getActiveMusicTracks() : []
    ),
    fetchInitialMemberNotifications(),
  ]);
  const isStaff = evaluateStaffAccess(ctx.profile).ok;
  const isSeller = isSellerProfile(ctx.profile);

  if (settings.maintenance_mode && !isStaff) {
    return <MaintenanceView settings={settings} />;
  }

  const hasGlobalBroadcast =
    settings.global_announcement.enabled &&
    (Boolean(settings.global_announcement.content_md.trim()) ||
      Boolean(settings.global_announcement.title.trim()));

  return (
    <div className="flex min-h-dvh flex-col bg-transparent text-[var(--text-primary)] print:block print:bg-white print:text-slate-900">
      <AnnouncementBar
        enabled={settings.announcement.enabled}
        badge={settings.announcement.badge}
        text={settings.announcement.text}
        href={settings.announcement.href}
      />

      <StoreHeader
        storeName={settings.store_name}
        logoUrl={settings.logo_url}
        customNavLinks={settings.storefront_content.custom_nav_links}
        isAuthenticated
        userEmail={ctx.username ? `@${ctx.username}` : "Tài khoản"}
        balance={ctx.profile.balance}
        isStaff={isStaff}
        isSeller={isSeller}
        hasGlobalBroadcast={hasGlobalBroadcast}
        notificationSlot={
          <NotificationBell initialNotifications={notifications} />
        }
        logoutAction={logoutAction}
      />

      <div className="mx-auto w-full max-w-7xl flex-1 px-3 py-3 sm:px-6 sm:py-6 lg:py-8 print:max-w-none print:p-0">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:gap-6 lg:grid-cols-[256px_minmax(0,1fr)] lg:items-start lg:gap-8 print:block">
          <MemberSidebar
            username={ctx.username}
            fullName={ctx.profile.full_name}
            role={ctx.profile.role}
            balance={ctx.profile.balance}
            bonusBalance={ctx.profile.bonus_balance ?? 0}
            isStaff={isStaff}
            isSeller={isSeller}
          />
          <main id="main-content" tabIndex={-1} className="min-w-0 outline-none">
            {children}
          </main>
        </div>
      </div>

      <StoreFooter
        storeName={settings.store_name}
        storeTagline={settings.store_tagline}
        logoUrl={settings.logo_url}
        supportEmail={settings.support.email}
        discordUrl={settings.support.discord_url}
        telegramUrl={settings.support.telegram_url}
        facebookUrl={settings.support.facebook_url}
        youtubeUrl={settings.support.youtube_url}
        zaloUrl={settings.support.zalo_url}
        tiktokUrl={settings.support.tiktok_url}
        footerSettings={settings.footer}
        workingHoursStart={settings.support.working_hours_start}
        workingHoursEnd={settings.support.working_hours_end}
        hasActiveMusicTracks={activeTracks.length > 0}
        musicWidgetEnabled={settings.music_widget_enabled}
        isAuthenticated
      />

      <CommandPalette
        storeName={settings.store_name}
        isAuthenticated
        isStaff={isStaff}
      />
      <MobileBottomNav />

      <GlobalBroadcastModal
        announcement={settings.global_announcement}
        renderedContent={
          hasGlobalBroadcast && settings.global_announcement.content_md.trim() ? (
            <MarkdownContent
              content={settings.global_announcement.content_md.trim()}
            />
          ) : null
        }
      />

      {settings.homepage_sections.show_floating_social_dock && (
        <FloatingSocialDock
          discordUrl={settings.support.discord_url}
          zaloUrl={settings.support.zalo_url}
          tiktokUrl={settings.support.tiktok_url}
          telegramUrl={settings.support.telegram_url}
          facebookUrl={settings.support.facebook_url}
          youtubeUrl={settings.support.youtube_url}
          communityButtons={settings.support.floating_dock_buttons}
          workingHoursStart={settings.support.working_hours_start}
          workingHoursEnd={settings.support.working_hours_end}
          antiPhishingNote={settings.support.anti_phishing_note}
        />
      )}
    </div>
  );
}

export default function MemberLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<Loading />}>
      <MemberGate>{children}</MemberGate>
    </Suspense>
  );
}

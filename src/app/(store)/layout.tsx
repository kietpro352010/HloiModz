import { createClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import Loading from "@/app/loading";
import { AdminQuickBar } from "@/components/shared/AdminQuickBar";
import { AnnouncementBar } from "@/components/shared/AnnouncementBar";
import { CommandPalette } from "@/components/shared/CommandPalette";
import { FloatingSocialDock } from "@/components/shared/FloatingSocialDock";
import { GlobalBroadcastModal } from "@/components/shared/GlobalBroadcastModal";
import { MaintenanceView } from "@/components/shared/MaintenanceView";
import { StoreFooter } from "@/components/shared/StoreFooter";
import { StoreHeader } from "@/components/shared/StoreHeader";
import { MusicWidget, type PublicMusicTrack } from "@/components/store/MusicWidget";
import { evaluateStaffAccess, getAuthContext } from "@/lib/auth/guards";
import { getSafeThemeCssVars, getSiteSettings } from "@/lib/settings/site-settings";
import type { Database } from "@/lib/supabase/types";
import { getPublicSupabaseEnv } from "@/lib/supabase/url";

async function getActiveMusicTracks(): Promise<PublicMusicTrack[]> {
  "use cache";
  cacheTag("music-tracks");
  cacheLife("days");

  const env = getPublicSupabaseEnv();
  if (!env) {
    return [];
  }

  try {
    const supabase = createClient<Database>(env.url, env.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error } = await supabase
      .from("music_tracks")
      .select("id, title, artist, audio_url, cover_url")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });

    if (error || !data) {
      return [];
    }

    return data.filter((track) => track.audio_url.trim().length > 0);
  } catch {
    return [];
  }
}

async function StoreShell({ children }: { children: ReactNode }) {
  const [settings, activeTracks] = await Promise.all([
    getSiteSettings(),
    getActiveMusicTracks(),
  ]);
  const themeVars = getSafeThemeCssVars(settings);

  await connection();
  const ctx = await getAuthContext();
  const isStaff = ctx ? evaluateStaffAccess(ctx.profile).ok : false;

  if (settings.maintenance_mode && !isStaff) {
    return <MaintenanceView settings={settings} />;
  }

  const hasGlobalBroadcast =
    settings.global_announcement.enabled &&
    (Boolean(settings.global_announcement.content_md.trim()) ||
      Boolean(settings.global_announcement.title.trim()));

  return (
    <div style={themeVars} className="min-h-screen flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]">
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
        isAuthenticated={Boolean(ctx)}
        userEmail={ctx ? `@${ctx.username}` : null}
        balance={ctx?.profile.balance ?? null}
        isStaff={isStaff}
        hasGlobalBroadcast={hasGlobalBroadcast}
      />

      <main id="main-content" className="flex-1 min-w-0">
        {children}
      </main>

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
        hasActiveMusicTracks={activeTracks.length > 0}
        musicWidgetEnabled={settings.music_widget_enabled}
      />

      <CommandPalette
        storeName={settings.store_name}
        isAuthenticated={Boolean(ctx)}
        isStaff={isStaff}
      />

      <GlobalBroadcastModal announcement={settings.global_announcement} />

      {isStaff && <AdminQuickBar isStaff={isStaff} />}

      {settings.homepage_sections.show_floating_social_dock && (
        <FloatingSocialDock
          discordUrl={settings.support.discord_url}
          zaloUrl={settings.support.zalo_url}
          tiktokUrl={settings.support.tiktok_url}
        />
      )}

      <MusicWidget
        tracks={activeTracks}
        settingsEnabled={settings.music_widget_enabled}
      />
    </div>
  );
}

export default function StoreLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<Loading />}>
      <StoreShell>{children}</StoreShell>
    </Suspense>
  );
}

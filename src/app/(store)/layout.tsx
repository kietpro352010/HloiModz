import { createClient } from "@supabase/supabase-js";
import { LayoutDashboard, User } from "lucide-react";
import { cacheLife, cacheTag } from "next/cache";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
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
import { evaluateStaffAccess } from "@/lib/auth/guards";
import { getOptionalAuthContextFast } from "@/lib/auth/optional-auth";
import { getSafeThemeCssVars, getSiteSettings } from "@/lib/settings/site-settings";
import type { Database } from "@/lib/supabase/types";
import { getPublicSupabaseEnv } from "@/lib/supabase/url";
import type { SiteSettings } from "@/lib/validation/settings";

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

async function StoreHeaderDesktopAuth() {
  const ctx = await getOptionalAuthContextFast();
  const isStaff = ctx ? evaluateStaffAccess(ctx.profile).ok : false;

  return (
    <>
      {isStaff && (
        <Link
          href="/admin"
          className="hidden items-center gap-1.5 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-3 py-2 text-xs font-semibold text-purple-200 transition-colors hover:bg-[var(--accent-primary)]/25 sm:inline-flex"
        >
          <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Quản trị</span>
        </Link>
      )}

      {ctx ? (
        <Link
          href="/account"
          className="inline-flex min-h-9 items-center gap-2 rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-[var(--accent-primary)]/50"
        >
          <User className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
          <span className="hidden max-w-[140px] truncate sm:inline">
            {ctx.username ? `@${ctx.username}` : "Tài khoản"}
          </span>
          <span className="rounded-lg bg-[var(--accent-primary)]/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-purple-200 tabular-nums">
            {ctx.profile.balance.toLocaleString("vi-VN")} ₫
          </span>
        </Link>
      ) : (
        <div className="hidden items-center gap-2 sm:flex">
          <Link
            href="/login"
            className="inline-flex min-h-9 items-center rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-white/25"
          >
            Đăng nhập
          </Link>
          <Link
            href="/register"
            className="inline-flex min-h-9 items-center rounded-xl bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] px-3.5 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-95"
          >
            Đăng ký
          </Link>
        </div>
      )}
    </>
  );
}

async function StoreHeaderMobileAuth() {
  const ctx = await getOptionalAuthContextFast();
  const isStaff = ctx ? evaluateStaffAccess(ctx.profile).ok : false;

  if (!ctx) {
    return (
      <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
        <Link
          href="/login"
          className="flex min-h-10 items-center justify-center rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3 py-2 text-xs font-medium text-slate-200"
        >
          Đăng nhập
        </Link>
        <Link
          href="/register"
          className="flex min-h-10 items-center justify-center rounded-xl bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] px-3 py-2 text-xs font-semibold text-white"
        >
          Đăng ký
        </Link>
      </div>
    );
  }

  if (isStaff) {
    return (
      <div className="mt-2 border-t border-white/10 pt-2">
        <Link
          href="/admin"
          className="flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-purple-200 transition-colors hover:bg-white/5"
        >
          <LayoutDashboard className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
          <span>Trang quản trị</span>
        </Link>
      </div>
    );
  }

  return null;
}

async function StoreDynamicWidgets({ storeName }: { storeName: string }) {
  const ctx = await getOptionalAuthContextFast();
  const isStaff = ctx ? evaluateStaffAccess(ctx.profile).ok : false;

  return (
    <>
      <CommandPalette
        storeName={storeName}
        isAuthenticated={Boolean(ctx)}
        isStaff={isStaff}
      />
      {isStaff && <AdminQuickBar isStaff={isStaff} />}
    </>
  );
}

function StoreChromeShell({
  settings,
  activeTracks,
  children,
}: {
  settings: SiteSettings;
  activeTracks: PublicMusicTrack[];
  children: ReactNode;
}) {
  const themeVars = getSafeThemeCssVars(settings);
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
        hasGlobalBroadcast={hasGlobalBroadcast}
        desktopAuthSlot={
          <Suspense
            fallback={
              <div
                className="hidden h-9 w-28 animate-pulse rounded-xl border border-white/10 bg-[var(--bg-secondary)] sm:block"
                aria-hidden="true"
              />
            }
          >
            <StoreHeaderDesktopAuth />
          </Suspense>
        }
        mobileAuthSlot={
          <Suspense fallback={null}>
            <StoreHeaderMobileAuth />
          </Suspense>
        }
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

      <Suspense fallback={<CommandPalette storeName={settings.store_name} />}>
        <StoreDynamicWidgets storeName={settings.store_name} />
      </Suspense>

      <GlobalBroadcastModal announcement={settings.global_announcement} />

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

async function MaintenanceProtectedShell({
  settings,
  activeTracks,
  children,
}: {
  settings: SiteSettings;
  activeTracks: PublicMusicTrack[];
  children: ReactNode;
}) {
  const ctx = await getOptionalAuthContextFast();
  const isStaff = ctx ? evaluateStaffAccess(ctx.profile).ok : false;

  if (!isStaff) {
    return <MaintenanceView settings={settings} />;
  }

  return (
    <StoreChromeShell settings={settings} activeTracks={activeTracks}>
      {children}
    </StoreChromeShell>
  );
}

export default async function StoreLayout({ children }: { children: ReactNode }) {
  const [settings, activeTracks] = await Promise.all([
    getSiteSettings(),
    getActiveMusicTracks(),
  ]);

  if (settings.maintenance_mode) {
    return (
      <Suspense fallback={<Loading />}>
        <MaintenanceProtectedShell settings={settings} activeTracks={activeTracks}>
          {children}
        </MaintenanceProtectedShell>
      </Suspense>
    );
  }

  return (
    <StoreChromeShell settings={settings} activeTracks={activeTracks}>
      {children}
    </StoreChromeShell>
  );
}

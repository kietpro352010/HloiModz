import {
  HelpCircle,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  PackageCheck,
  ShoppingCart,
  User,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import Loading from "@/app/loading";
import { AccountDropdownMenu } from "@/components/shared/AccountDropdownMenu";
import { AdminQuickBar } from "@/components/shared/AdminQuickBar";
import { AnnouncementBar } from "@/components/shared/AnnouncementBar";
import {
  CommandPalette,
  CommandPaletteAuthSync,
} from "@/components/shared/CommandPalette";
import { FloatingSocialDock } from "@/components/shared/FloatingSocialDock";
import { GlobalBroadcastModal } from "@/components/shared/GlobalBroadcastModal";
import {
  LiveCartCountBadge,
  LiveWalletBalance,
} from "@/components/shared/LiveWalletBalance";
import { MaintenanceView } from "@/components/shared/MaintenanceView";
import { MarkdownContent } from "@/components/shared/MarkdownContent";
import { MobileBottomNav } from "@/components/shared/MobileBottomNav";
import { NotificationBell } from "@/components/shared/NotificationBell";
import { StoreFooter } from "@/components/shared/StoreFooter";
import { StoreHeader } from "@/components/shared/StoreHeader";
import type { PublicMusicTrack } from "@/components/store/MusicWidget";
import { RecentSalesToast } from "@/components/store/RecentSalesToast";
import { evaluateStaffAccess } from "@/lib/auth/guards";
import { getOptionalAuthContextFast } from "@/lib/auth/optional-auth";
import { isSellerProfile } from "@/lib/auth/roles";
import { getActiveMusicTracks } from "@/lib/catalog/music-tracks";
import { getCachedRecentAnonymizedSales } from "@/lib/catalog/store-catalog";
import { getLiveSiteSettings, getSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateClient } from "@/lib/supabase/server";
import type { RecentAnonymizedSale, UserNotification } from "@/lib/supabase/types";
import type { SiteSettings } from "@/lib/validation/settings";

async function StoreHeaderDesktopAuth() {
  const ctx = await getOptionalAuthContextFast();
  const isStaff = ctx ? evaluateStaffAccess(ctx.profile).ok : false;
  const isSeller = ctx ? isSellerProfile(ctx.profile) : false;
  let notifications: UserNotification[] = [];

  if (ctx) {
    const supabase = await tryCreateClient();
    if (supabase) {
      const { data } = await supabase
        .from("user_notifications")
        .select("id, user_id, kind, title, body, href, is_read, created_at")
        .order("created_at", { ascending: false })
        .limit(10);
      notifications = data ?? [];
    }
  }

  return (
    <>
      {ctx && <NotificationBell initialNotifications={notifications} />}

      {ctx ? (
        <AccountDropdownMenu
          username={ctx.username ? `@${ctx.username}` : "Tài khoản"}
          balance={ctx.profile.balance}
          isStaff={isStaff}
          isSeller={isSeller}
          logoutAction={logoutAction}
        />
      ) : (
        <>
          <Link
            href="/login"
            className="inline-flex h-9 shrink-0 whitespace-nowrap items-center justify-center rounded-full bg-[#0F172A] px-2.5 text-[11px] font-semibold text-white transition hover:bg-[#1E293B] dark:border dark:border-[#333B4E] dark:bg-[#1B2232] dark:text-[#FAFAFA] dark:hover:bg-[#242C40] sm:hidden"
          >
            Đăng nhập
          </Link>
          <div className="hidden shrink-0 items-center justify-end gap-2 sm:flex">
            <Link
              href="/login"
              className="inline-flex h-10 shrink-0 whitespace-nowrap items-center rounded-full bg-[#0F172A] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1E293B] dark:border dark:border-[#333B4E] dark:bg-[#1B2232] dark:text-[#FAFAFA] dark:hover:bg-[#242C40]"
            >
              Đăng nhập
            </Link>
            <Link
              href="/register"
              className="inline-flex h-10 shrink-0 whitespace-nowrap items-center rounded-full bg-[var(--accent-solid)] px-4 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
            >
              Đăng ký
            </Link>
          </div>
        </>
      )}
    </>
  );
}

async function StoreHeaderMobileAuth() {
  const ctx = await getOptionalAuthContextFast();
  const isStaff = ctx ? evaluateStaffAccess(ctx.profile).ok : false;
  const isSeller = ctx ? isSellerProfile(ctx.profile) : false;

  if (!ctx) {
    return (
      <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-200 pt-3">
        <Link
          href="/login"
          className="flex min-h-11 items-center justify-center rounded-full bg-[#0F172A] px-3 py-2 text-xs font-semibold text-white dark:border dark:border-[#333B4E] dark:bg-[#1B2232] dark:text-[#FAFAFA]"
        >
          Đăng nhập
        </Link>
        <Link
          href="/register"
          className="flex min-h-11 items-center justify-center rounded-full bg-[var(--accent-solid)] px-3 py-2 text-xs font-semibold text-white transition hover:opacity-90"
        >
          Đăng ký
        </Link>
      </div>
    );
  }

  return (
    <div className="mt-2 space-y-1 border-t border-slate-200 pt-2">
      <CommandPaletteAuthSync isAuthenticated isStaff={isStaff} />
      <Link
        href="/account"
        className="flex min-h-10 items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100"
      >
        <span className="inline-flex min-w-0 items-center gap-2.5">
          <User className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
          <span className="truncate">
            {ctx.username ? `@${ctx.username}` : "Tài khoản"}
          </span>
        </span>
        <LiveWalletBalance
          initialBalance={ctx.profile.balance}
          className="shrink-0 text-xs font-semibold text-[var(--accent-primary)]"
        />
      </Link>

      <Link
        href="/cart"
        className="flex min-h-10 items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
      >
        <span className="inline-flex items-center gap-2.5">
          <ShoppingCart className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
          <span>Giỏ hàng</span>
        </span>
        <LiveCartCountBadge />
      </Link>

      <Link
        href="/orders"
        className="flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
      >
        <PackageCheck className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
        <span>Đơn hàng</span>
      </Link>

      <Link
        href="/deposit"
        className="flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
      >
        <Wallet className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
        <span>Ví &amp; Nạp tiền</span>
      </Link>

      <Link
        href="/tickets"
        className="flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
      >
        <LifeBuoy className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
        <span>Chat hỗ trợ</span>
      </Link>

      <Link
        href="/support"
        className="flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
      >
        <HelpCircle className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
        <span>Trung tâm hỗ trợ</span>
      </Link>

      {isStaff && (
        <Link
          href={isSeller ? "/seller" : "/admin"}
          className="flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-[var(--accent-primary)] transition-colors hover:bg-blue-50"
        >
          <LayoutDashboard className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
          <span>{isSeller ? "Kênh Seller" : "Trang quản trị"}</span>
        </Link>
      )}

      <form action={logoutAction}>
        <button
          type="submit"
          className="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-rose-600 transition-colors hover:bg-rose-50"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Đăng xuất</span>
        </button>
      </form>
    </div>
  );
}

async function StoreDynamicWidgets({
  showRecentSalesToast,
}: {
  showRecentSalesToast: boolean;
}) {
  const [ctx, liveSettings] = await Promise.all([
    getOptionalAuthContextFast(),
    getLiveSiteSettings(),
  ]);
  const isStaff = ctx ? evaluateStaffAccess(ctx.profile).ok : false;
  const isSeller = ctx ? isSellerProfile(ctx.profile) : false;
  const effectiveShowRecentSales = Boolean(
    liveSettings.homepage_sections.show_recent_sales_toast ?? showRecentSalesToast
  );
  let recentSales: RecentAnonymizedSale[] = [];

  if (effectiveShowRecentSales) {
    recentSales = await getCachedRecentAnonymizedSales(8);
  }

  return (
    <>
      <CommandPaletteAuthSync
        isAuthenticated={Boolean(ctx)}
        isStaff={isStaff}
      />
      {isStaff && (
        <AdminQuickBar
          isStaff={isStaff}
          isSeller={isSeller}
          role={ctx?.profile.role ?? null}
          staffPermissions={
            ctx?.profile.staff_permissions &&
            typeof ctx.profile.staff_permissions === "object" &&
            !Array.isArray(ctx.profile.staff_permissions)
              ? (ctx.profile.staff_permissions as Record<string, boolean>)
              : null
          }
        />
      )}
      {effectiveShowRecentSales && (
        <RecentSalesToast
          sales={recentSales}
          enabled={effectiveShowRecentSales}
          offsetForAdminBar={isStaff}
        />
      )}
      {liveSettings.homepage_sections.show_floating_social_dock && (
        <FloatingSocialDock
          discordUrl={liveSettings.support.discord_url}
          zaloUrl={liveSettings.support.zalo_url}
          tiktokUrl={liveSettings.support.tiktok_url}
          telegramUrl={liveSettings.support.telegram_url}
          facebookUrl={liveSettings.support.facebook_url}
          youtubeUrl={liveSettings.support.youtube_url}
          communityButtons={liveSettings.support.floating_dock_buttons}
          workingHoursStart={liveSettings.support.working_hours_start}
          workingHoursEnd={liveSettings.support.working_hours_end}
          antiPhishingNote={liveSettings.support.anti_phishing_note}
        />
      )}
    </>
  );
}

function StoreChromeShell({
  settings,
  musicTracks,
  children,
}: {
  settings: SiteSettings;
  musicTracks: PublicMusicTrack[];
  children: ReactNode;
}) {
  const trimmedBroadcastMd = settings.global_announcement.content_md.trim();
  const hasGlobalBroadcast =
    settings.global_announcement.enabled &&
    (Boolean(trimmedBroadcastMd) ||
      Boolean(settings.global_announcement.title.trim()));
  const renderedBroadcastContent =
    hasGlobalBroadcast && trimmedBroadcastMd ? (
      <MarkdownContent content={trimmedBroadcastMd} />
    ) : null;

  return (
    <div className="flex min-h-dvh flex-col bg-transparent text-[var(--text-primary)]">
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
              <div className="flex shrink-0 items-center" aria-hidden="true">
                <div className="h-9 w-[74px] shrink-0 animate-pulse rounded-full bg-slate-200 dark:bg-[#1B2232] sm:hidden" />
                <div className="hidden shrink-0 items-center justify-end gap-2 sm:flex">
                  <span className="h-10 w-[92px] animate-pulse rounded-full bg-slate-200" />
                  <span className="h-10 w-[84px] animate-pulse rounded-full bg-blue-100 dark:bg-[#1E293B]" />
                </div>
              </div>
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

      <main id="main-content" tabIndex={-1} className="flex-1 min-w-0 outline-none">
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
        workingHoursStart={settings.support.working_hours_start}
        workingHoursEnd={settings.support.working_hours_end}
        footerSettings={settings.footer}
        hasActiveMusicTracks={musicTracks.length > 0}
        musicWidgetEnabled={settings.music_widget_enabled}
      />

      <CommandPalette storeName={settings.store_name} />
      <MobileBottomNav />

      <Suspense fallback={null}>
        <StoreDynamicWidgets
          showRecentSalesToast={Boolean(
            settings.homepage_sections.show_recent_sales_toast
          )}
        />
      </Suspense>

      <GlobalBroadcastModal
        announcement={settings.global_announcement}
        renderedContent={renderedBroadcastContent}
      />
    </div>
  );
}

async function MaintenanceProtectedShell({
  settings,
  musicTracks,
  children,
}: {
  settings: SiteSettings;
  musicTracks: PublicMusicTrack[];
  children: ReactNode;
}) {
  const ctx = await getOptionalAuthContextFast();
  const isStaff = ctx ? evaluateStaffAccess(ctx.profile).ok : false;

  if (!isStaff) {
    return <MaintenanceView settings={settings} />;
  }

  return (
    <StoreChromeShell settings={settings} musicTracks={musicTracks}>
      {children}
    </StoreChromeShell>
  );
}

export default async function StoreLayout({ children }: { children: ReactNode }) {
  const settingsPromise = getSiteSettings();
  const [settings, musicTracks] = await Promise.all([
    settingsPromise,
    settingsPromise.then((s) =>
      s.music_widget_enabled ? getActiveMusicTracks() : []
    ),
  ]);

  if (settings.maintenance_mode) {
    return (
      <Suspense fallback={<Loading />}>
        <MaintenanceProtectedShell settings={settings} musicTracks={musicTracks}>
          {children}
        </MaintenanceProtectedShell>
      </Suspense>
    );
  }

  return (
    <StoreChromeShell settings={settings} musicTracks={musicTracks}>
      {children}
    </StoreChromeShell>
  );
}

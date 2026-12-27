import { cacheLife, cacheTag, revalidateTag, updateTag } from "next/cache";
import { cache } from "react";
import { tryCreatePublicAnonClient } from "@/lib/supabase/public";
import {
  DEFAULT_SITE_SETTINGS,
  parseSiteSettingsWithFallback,
  type SiteSettings,
} from "@/lib/validation/settings";

export const SITE_SETTINGS_CACHE_TAG = "site-settings";

async function fetchSiteSettingsFromDb(): Promise<{
  settings: SiteSettings;
  live: boolean;
}> {
  const supabase = tryCreatePublicAnonClient();
  if (!supabase) {
    return { settings: DEFAULT_SITE_SETTINGS, live: false };
  }

  try {
    const { data, error } = await supabase
      .from("site_settings")
      .select("data")
      .eq("id", 1)
      .maybeSingle();

    if (error || !data) {
      return { settings: DEFAULT_SITE_SETTINGS, live: false };
    }

    return {
      settings: parseSiteSettingsWithFallback(data.data),
      live: true,
    };
  } catch {
    return { settings: DEFAULT_SITE_SETTINGS, live: false };
  }
}

async function getSiteSettingsCached(): Promise<SiteSettings> {
  "use cache";
  cacheTag(SITE_SETTINGS_CACHE_TAG);

  const { settings, live } = await fetchSiteSettingsFromDb();
  if (live) {
    cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  } else {
    // Prevent Docker build-time or transient-error fallback defaults from freezing into PPR caches for 24h
    cacheLife({ stale: 60, revalidate: 10, expire: 300 });
  }
  return settings;
}

const getSiteSettingsDeduped = cache(getSiteSettingsCached);
const getLiveSiteSettingsDeduped = cache(async (): Promise<SiteSettings> => {
  const { settings } = await fetchSiteSettingsFromDb();
  return settings;
});

export async function getSiteSettings(): Promise<SiteSettings> {
  return getSiteSettingsDeduped();
}

/**
 * Direct live read of `site_settings` (request-deduped via React `cache()`).
 * Use inside dynamic authenticated routes/actions (`/deposit`, `/admin/settings`,
 * `/admin/appearance`, checkout actions) so Docker build-time PPR defaults never
 * mask live bank/payment config after a cold start or deploy.
 */
export async function getLiveSiteSettings(): Promise<SiteSettings> {
  return getLiveSiteSettingsDeduped();
}

export function invalidateSiteSettings(): void {
  try {
    updateTag(SITE_SETTINGS_CACHE_TAG);
  } catch {
    try {
      revalidateTag(SITE_SETTINGS_CACHE_TAG, { expire: 0 });
    } catch {
      // Safe fallback outside Next.js Request/Action AsyncStorage
    }
  }
}

export function getSafeThemeCssVars(
  settings: SiteSettings
): Record<string, string> {
  void settings;
  // Theme locked to KetStore White & Ocean Blue design system
  const defaults = DEFAULT_SITE_SETTINGS.theme;
  return {
    "--bg-primary": defaults.bg_primary,
    "--bg-secondary": defaults.bg_secondary,
    "--accent-primary": defaults.accent_primary,
    "--accent-solid": defaults.accent_primary,
    "--accent-text": defaults.accent_primary,
    "--accent-secondary": defaults.accent_secondary,
    "--text-primary": defaults.text_primary,
  };
}

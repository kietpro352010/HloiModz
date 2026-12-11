import { createClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag, revalidateTag, updateTag } from "next/cache";
import { cache } from "react";
import type { Database } from "@/lib/supabase/types";
import { getPublicSupabaseEnv } from "@/lib/supabase/url";
import {
  DEFAULT_SITE_SETTINGS,
  parseSiteSettingsWithFallback,
  type SiteSettings,
} from "@/lib/validation/settings";

export const SITE_SETTINGS_CACHE_TAG = "site-settings";

async function getSiteSettingsCached(): Promise<SiteSettings> {
  "use cache";
  cacheTag(SITE_SETTINGS_CACHE_TAG);
  cacheLife("days");

  const env = getPublicSupabaseEnv();

  if (!env) {
    return DEFAULT_SITE_SETTINGS;
  }

  try {
    // Cookie-free public client: safe inside 'use cache' without touching cookies().
    const supabase = createClient<Database>(env.url, env.anonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const { data, error } = await supabase
      .from("site_settings")
      .select("data")
      .eq("id", 1)
      .maybeSingle();

    if (error || !data) {
      return DEFAULT_SITE_SETTINGS;
    }

    return parseSiteSettingsWithFallback(data.data);
  } catch {
    return DEFAULT_SITE_SETTINGS;
  }
}

const getSiteSettingsDeduped = cache(getSiteSettingsCached);

export async function getSiteSettings(): Promise<SiteSettings> {
  return getSiteSettingsDeduped();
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

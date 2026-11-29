import { createClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag, updateTag } from "next/cache";
import type { Database } from "@/lib/supabase/types";
import { getPublicSupabaseEnv } from "@/lib/supabase/url";
import {
  DEFAULT_SITE_SETTINGS,
  HexColorSchema,
  parseSiteSettingsWithFallback,
  type SiteSettings,
} from "@/lib/validation/settings";

export const SITE_SETTINGS_CACHE_TAG = "site-settings";

export async function getSiteSettings(): Promise<SiteSettings> {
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

export function invalidateSiteSettings(): void {
  updateTag(SITE_SETTINGS_CACHE_TAG);
}

export function getSafeThemeCssVars(
  settings: SiteSettings
): Record<string, string> {
  const defaults = DEFAULT_SITE_SETTINGS.theme;
  const pickHex = (candidate: string, fallback: string): string => {
    const res = HexColorSchema.safeParse(candidate);
    return res.success ? res.data : fallback;
  };

  return {
    "--bg-primary": pickHex(settings.theme.bg_primary, defaults.bg_primary),
    "--bg-secondary": pickHex(
      settings.theme.bg_secondary,
      defaults.bg_secondary
    ),
    "--accent-primary": pickHex(
      settings.theme.accent_primary,
      defaults.accent_primary
    ),
    "--accent-secondary": pickHex(
      settings.theme.accent_secondary,
      defaults.accent_secondary
    ),
    "--text-primary": pickHex(
      settings.theme.text_primary,
      defaults.text_primary
    ),
  };
}

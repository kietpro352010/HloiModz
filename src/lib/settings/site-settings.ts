import { createClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag, revalidateTag, updateTag } from "next/cache";
import { cache } from "react";
import type { Database } from "@/lib/supabase/types";
import { getPublicSupabaseEnv } from "@/lib/supabase/url";
import {
  DEFAULT_SITE_SETTINGS,
  HexColorSchema,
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

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function toHexRgb(r: number, g: number, b: number): string {
  const clamp = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(lumA: number, lumB: number): number {
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function computeAccentSolidHex(accentHex: string): string {
  if (accentHex.toUpperCase() === "#8B5CF6") {
    return "#7C3AED";
  }
  let [r, g, b] = parseHexRgb(accentHex);
  for (let step = 0; step < 24; step += 1) {
    if (contrastRatio(1, relativeLuminance([r, g, b])) >= 4.6) {
      return toHexRgb(r, g, b);
    }
    r *= 0.9;
    g *= 0.9;
    b *= 0.9;
  }
  return toHexRgb(r, g, b);
}

function computeAccentTextHex(
  accentHex: string,
  bgPrimaryHex: string,
  bgSecondaryHex: string
): string {
  if (
    accentHex.toUpperCase() === "#8B5CF6" &&
    relativeLuminance(parseHexRgb(bgSecondaryHex)) < 0.05
  ) {
    return "#A78BFA";
  }
  const surfaceLum = Math.max(
    relativeLuminance(parseHexRgb(bgPrimaryHex)),
    relativeLuminance(parseHexRgb(bgSecondaryHex))
  );
  let [r, g, b] = parseHexRgb(accentHex);
  for (let step = 0; step < 24; step += 1) {
    if (contrastRatio(relativeLuminance([r, g, b]), surfaceLum) >= 4.6) {
      return toHexRgb(r, g, b);
    }
    r += (255 - r) * 0.14;
    g += (255 - g) * 0.14;
    b += (255 - b) * 0.14;
  }
  return toHexRgb(r, g, b);
}

export function getSafeThemeCssVars(
  settings: SiteSettings
): Record<string, string> {
  const defaults = DEFAULT_SITE_SETTINGS.theme;
  const pickHex = (candidate: string, fallback: string): string => {
    const res = HexColorSchema.safeParse(candidate);
    return res.success ? res.data : fallback;
  };

  const bgPrimary = pickHex(settings.theme.bg_primary, defaults.bg_primary);
  const bgSecondary = pickHex(
    settings.theme.bg_secondary,
    defaults.bg_secondary
  );
  const accentPrimary = pickHex(
    settings.theme.accent_primary,
    defaults.accent_primary
  );
  const accentSecondary = pickHex(
    settings.theme.accent_secondary,
    defaults.accent_secondary
  );
  const textPrimary = pickHex(
    settings.theme.text_primary,
    defaults.text_primary
  );

  return {
    "--bg-primary": bgPrimary,
    "--bg-secondary": bgSecondary,
    "--accent-primary": accentPrimary,
    "--accent-solid": computeAccentSolidHex(accentPrimary),
    "--accent-text": computeAccentTextHex(
      accentPrimary,
      bgPrimary,
      bgSecondary
    ),
    "--accent-secondary": accentSecondary,
    "--text-primary": textPrimary,
  };
}

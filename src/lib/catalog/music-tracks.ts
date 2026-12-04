import { createClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import { cache } from "react";
import type { PublicMusicTrack } from "@/components/store/MusicWidget";
import type { Database } from "@/lib/supabase/types";
import { getPublicSupabaseEnv } from "@/lib/supabase/url";

/**
 * Fetches active storefront music tracks using Next.js cached read path,
 * deduplicated per RSC request via `React.cache()`.
 */
async function getActiveMusicTracksCached(): Promise<PublicMusicTrack[]> {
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

const getActiveMusicTracksDeduped = cache(getActiveMusicTracksCached);

export async function getActiveMusicTracks(): Promise<PublicMusicTrack[]> {
  return getActiveMusicTracksDeduped();
}

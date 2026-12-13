import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { getPublicSupabaseEnv } from "@/lib/supabase/url";

let cachedPublicClient: SupabaseClient<Database> | null = null;
let cachedPublicKey: string | null = null;

/**
 * Cookie-free public anon Supabase client singleton.
 * Safe inside Next.js `"use cache"` scopes and hot API endpoints without
 * allocating a fresh GoTrue/Realtime/PostgREST client graph on every request.
 */
export function tryCreatePublicAnonClient(): SupabaseClient<Database> | null {
  const env = getPublicSupabaseEnv();
  if (!env) return null;

  const cacheKey = `${env.url}::${env.anonKey}`;
  if (cachedPublicClient && cachedPublicKey === cacheKey) {
    return cachedPublicClient;
  }

  try {
    cachedPublicClient = createClient<Database>(env.url, env.anonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    cachedPublicKey = cacheKey;
    return cachedPublicClient;
  } catch {
    return null;
  }
}

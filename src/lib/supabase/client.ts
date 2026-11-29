import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import { getPublicSupabaseEnv } from "./url";

export function isSupabaseConfigured(): boolean {
  return getPublicSupabaseEnv() !== null;
}

export function createClient(): SupabaseClient<Database> {
  const env = getPublicSupabaseEnv();

  if (!env) {
    throw new Error(
      "Chưa cấu hình hoặc URL Supabase không hợp lệ (cần NEXT_PUBLIC_SUPABASE_URL dạng https://<project>.supabase.co và NEXT_PUBLIC_SUPABASE_ANON_KEY)."
    );
  }

  return createBrowserClient<Database>(env.url, env.anonKey);
}

export function tryCreateClient(): SupabaseClient<Database> | null {
  if (!isSupabaseConfigured()) {
    return null;
  }
  return createClient();
}

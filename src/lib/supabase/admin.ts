import "server-only";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import { normalizeSupabaseKey, normalizeSupabaseUrl } from "./url";

function getAdminSupabaseEnv(): { url: string; serviceRoleKey: string } | null {
  const url = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const serviceRoleKey = normalizeSupabaseKey(
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );
  if (!url || !serviceRoleKey) return null;
  return { url, serviceRoleKey };
}

export function isSupabaseAdminConfigured(): boolean {
  return getAdminSupabaseEnv() !== null;
}

export function createAdminClient(): SupabaseClient<Database> {
  const env = getAdminSupabaseEnv();

  if (!env) {
    throw new Error(
      "Chưa cấu hình hoặc URL Supabase Admin không hợp lệ (cần NEXT_PUBLIC_SUPABASE_URL dạng https://<project>.supabase.co và SUPABASE_SERVICE_ROLE_KEY)."
    );
  }

  return createSupabaseClient<Database>(env.url, env.serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function tryCreateAdminClient(): SupabaseClient<Database> | null {
  if (!isSupabaseAdminConfigured()) {
    return null;
  }
  return createAdminClient();
}

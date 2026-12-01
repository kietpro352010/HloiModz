import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { connection } from "next/server";
import type { Database } from "./types";
import { getPublicSupabaseEnv } from "./url";

export function isSupabaseServerConfigured(): boolean {
  return getPublicSupabaseEnv() !== null;
}

export async function createClient(): Promise<SupabaseClient<Database>> {
  const env = getPublicSupabaseEnv();

  if (!env) {
    throw new Error(
      "Chưa cấu hình hoặc URL Supabase không hợp lệ (cần NEXT_PUBLIC_SUPABASE_URL dạng https://<project>.supabase.co và NEXT_PUBLIC_SUPABASE_ANON_KEY)."
    );
  }

  await connection();
  const cookieStore = await cookies();

  return createServerClient<Database>(env.url, env.anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component where mutating cookies is disallowed;
          // src/proxy.ts refreshes session cookies on incoming requests.
        }
      },
    },
  });
}

export async function tryCreateClient(): Promise<SupabaseClient<Database> | null> {
  if (!isSupabaseServerConfigured()) {
    return null;
  }
  return createClient();
}

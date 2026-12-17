import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import {
  areForwardedHeadersTrusted,
  hardenSupabaseCookieOptions,
  resolveAuthSessionMode,
  resolveCookieSecureFlag,
  type AuthSessionMode,
} from "./cookie-options";
import type { Database } from "./types";
import { getPublicSupabaseEnv } from "./url";

export function isSupabaseServerConfigured(): boolean {
  return getPublicSupabaseEnv() !== null;
}

export async function createClient(opts?: {
  sessionMode?: AuthSessionMode;
}): Promise<SupabaseClient<Database>> {
  const env = getPublicSupabaseEnv();

  if (!env) {
    throw new Error(
      "Chưa cấu hình hoặc URL Supabase không hợp lệ (cần NEXT_PUBLIC_SUPABASE_URL dạng https://<project>.supabase.co và NEXT_PUBLIC_SUPABASE_ANON_KEY)."
    );
  }

  await connection();
  const cookieStore = await cookies();
  const sessionMode =
    opts?.sessionMode ?? resolveAuthSessionMode(cookieStore.getAll());

  let isSecureCookie = resolveCookieSecureFlag();
  try {
    const headerStore = await headers();
    const trustForwarded = areForwardedHeadersTrusted();
    isSecureCookie = resolveCookieSecureFlag({
      forwardedProto: trustForwarded
        ? headerStore.get("x-forwarded-proto")
        : null,
      host:
        (trustForwarded ? headerStore.get("x-forwarded-host") : null) ??
        headerStore.get("host"),
    });
  } catch {
    // Fallback when headers() is unavailable outside standard HTTP request context
  }

  return createServerClient<Database>(env.url, env.anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(
              name,
              value,
              hardenSupabaseCookieOptions(options, isSecureCookie, sessionMode)
            );
          }
        } catch {
          // Called from a Server Component where mutating cookies is disallowed;
          // src/proxy.ts refreshes session cookies on incoming requests.
        }
      },
    },
  });
}

export async function tryCreateClient(opts?: {
  sessionMode?: AuthSessionMode;
}): Promise<SupabaseClient<Database> | null> {
  if (!isSupabaseServerConfigured()) {
    return null;
  }
  return createClient(opts);
}

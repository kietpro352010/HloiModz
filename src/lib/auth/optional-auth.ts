import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getAuthContext, type AuthContext } from "@/lib/auth/guards";
import { hasSupabaseAuthCookie } from "@/lib/supabase/url";

/**
 * Fast optional authentication check for public routes.
 * Skips creating a Supabase SSR client and avoids auth RPC round-trips
 * whenever the incoming request has no Supabase session cookie.
 */
export const getOptionalAuthContextFast = cache(
  async (): Promise<AuthContext | null> => {
    await connection();
    const cookieStore = await cookies();
    if (!hasSupabaseAuthCookie(cookieStore.getAll())) {
      return null;
    }
    return getAuthContext();
  }
);

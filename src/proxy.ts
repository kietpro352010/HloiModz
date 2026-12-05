import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isBypassedProxyPath, isProtectedProxyPath } from "@/lib/auth/routes";
import {
  hardenSupabaseCookieOptions,
  resolveCookieSecureFlag,
} from "@/lib/supabase/cookie-options";
import type { Database } from "@/lib/supabase/types";
import {
  getPublicSupabaseEnv,
  hasSupabaseAuthCookie,
} from "@/lib/supabase/url";

const HSTS_HEADER_VALUE = "max-age=63072000; includeSubDomains; preload";

function applyRuntimeHttpsSecurityHeaders(
  request: NextRequest,
  response: NextResponse
): NextResponse {
  if (process.env.DISABLE_HSTS === "true") {
    return response;
  }

  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();

  if (forwardedProto === "https" || request.nextUrl.protocol === "https:") {
    response.headers.set("Strict-Transport-Security", HSTS_HEADER_VALUE);
  }

  return response;
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;

  if (isBypassedProxyPath(pathname)) {
    return applyRuntimeHttpsSecurityHeaders(request, NextResponse.next());
  }

  let supabaseResponse = NextResponse.next({ request });
  let isAuthenticated = false;
  const isSecureCookie = resolveCookieSecureFlag({
    protocol: request.nextUrl.protocol,
    forwardedProto: request.headers.get("x-forwarded-proto"),
    host:
      request.headers.get("x-forwarded-host") ??
      request.headers.get("host") ??
      request.nextUrl.host,
  });

  const env = getPublicSupabaseEnv();
  const hasAuthCookie = hasSupabaseAuthCookie(request.cookies.getAll());

  // Bỏ qua Supabase Auth RPC ở các request ẩn danh không có cookie phiên để tiết kiệm egress/CPU
  if (env && hasAuthCookie) {
    const supabase = createServerClient<Database>(env.url, env.anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          supabaseResponse = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            supabaseResponse.cookies.set(
              name,
              value,
              hardenSupabaseCookieOptions(options, isSecureCookie)
            );
          }
        },
      },
    });

    const { data, error } = await supabase.auth.getClaims();
    if (!error && data?.claims?.sub) {
      isAuthenticated = true;
    }
  }

  if (isProtectedProxyPath(pathname) && !isAuthenticated) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);

    const redirectResponse = NextResponse.redirect(loginUrl);
    for (const cookie of supabaseResponse.cookies.getAll()) {
      redirectResponse.cookies.set(
        cookie.name,
        cookie.value,
        hardenSupabaseCookieOptions(cookie, isSecureCookie)
      );
    }
    return applyRuntimeHttpsSecurityHeaders(request, redirectResponse);
  }

  return applyRuntimeHttpsSecurityHeaders(request, supabaseResponse);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|health$|api/health$|favicon.ico|manifest\\.webmanifest$|apple-icon|sitemap.xml|robots.txt|llms\\.txt|llms-full\\.txt|opengraph-image|twitter-image|videos/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|woff|woff2|mp4|webm|mp3|ogg|wav|m4a|vtt)$).*)",
  ],
};

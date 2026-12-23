import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isDeletedTombstoneProfile, isSellerProfile } from "@/lib/auth/roles";
import { isBypassedProxyPath, isProtectedProxyPath } from "@/lib/auth/routes";
import {
  hardenSupabaseCookieOptions,
  resolveAuthSessionMode,
  resolveCookieSecureFlag,
  SESSION_MODE_COOKIE_NAME,
} from "@/lib/supabase/cookie-options";
import type { Database, StaffPermissionKey } from "@/lib/supabase/types";
import {
  getPublicSupabaseEnv,
  hasSupabaseAuthCookie,
} from "@/lib/supabase/url";
import { sanitizeNextPath } from "@/lib/utils/redirect";

const HSTS_HEADER_VALUE = "max-age=63072000; includeSubDomains; preload";
const SENSITIVE_NO_STORE_CACHE_CONTROL =
  "private, no-store, max-age=0, must-revalidate";

const ADMIN_FORBIDDEN_HTML = `<!DOCTYPE html>
<html lang="vi" class="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>403 · Không có quyền truy cập | KetStore</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100dvh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 4rem 1.5rem;
      background-color: #0b111e;
      color: #fafafa;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .card {
      width: 100%;
      max-width: 28rem;
      border-radius: 1rem;
      border: 1px solid rgba(239, 68, 68, 0.35);
      background-color: #161b26;
      padding: 2rem;
      text-align: center;
      box-shadow: inset 0 1px 0 0 rgba(255, 255, 255, 0.06), 0 16px 36px -18px rgba(0, 0, 0, 0.75);
    }
    .icon-wrap {
      width: 3rem;
      height: 3rem;
      margin: 0 auto 1.25rem;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 1rem;
      border: 1px solid rgba(239, 68, 68, 0.3);
      background-color: rgba(239, 68, 68, 0.1);
      color: #f87171;
    }
    .badge {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.75rem;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #f87171;
      margin-bottom: 0.5rem;
    }
    h1 {
      font-size: 1.25rem;
      line-height: 1.75rem;
      font-weight: 700;
      color: #fafafa;
      margin-bottom: 0.5rem;
    }
    .desc {
      font-size: 0.875rem;
      line-height: 1.4;
      color: #d4d4d8;
      margin-bottom: 1.25rem;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 0.75rem;
    }
    .btn {
      display: inline-flex;
      min-height: 2.5rem;
      align-items: center;
      justify-content: center;
      border-radius: 0.5rem;
      padding: 0.5rem 1rem;
      font-size: 0.75rem;
      text-decoration: none;
      transition: filter 150ms ease, border-color 150ms ease;
    }
    .btn-secondary {
      border: 1px solid #272d3d;
      background-color: #0b111e;
      color: #e4e4e7;
      font-weight: 500;
    }
    .btn-secondary:hover { border-color: #3b82f6; }
    .btn-primary {
      border: 1px solid transparent;
      background-color: #2563eb;
      color: #ffffff;
      font-weight: 600;
    }
    .btn-primary:hover { filter: brightness(1.1); }
    .btn:focus-visible { outline: 2px solid #60a5fa; outline-offset: 2px; }
  </style>
</head>
<body>
  <main id="main-content" tabindex="-1">
    <div role="alert" class="card">
      <div class="icon-wrap" aria-hidden="true">
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>
          <path d="M12 8v4"/>
          <path d="M12 16h.01"/>
        </svg>
      </div>
      <p class="badge">403 · Forbidden</p>
      <h1>Không có quyền truy cập</h1>
      <p class="desc">Khu vực quản trị chỉ dành cho nhân viên được cấp quyền và quản trị viên.</p>
      <div class="actions">
        <a href="/account" class="btn btn-secondary">Về tài khoản</a>
        <a href="/" class="btn btn-primary">Về trang chủ</a>
      </div>
    </div>
  </main>
</body>
</html>`;

function renderAdminForbiddenHtml(isScopedStaff: boolean): string {
  if (!isScopedStaff) {
    return ADMIN_FORBIDDEN_HTML;
  }
  return ADMIN_FORBIDDEN_HTML.replace(
    "Khu vực quản trị chỉ dành cho nhân viên được cấp quyền và quản trị viên.",
    "Tài khoản nhân viên của bạn chưa được cấp quyền truy cập phân khu quản trị này."
  ).replace(
    `<a href="/account" class="btn btn-secondary">Về tài khoản</a>\n        <a href="/" class="btn btn-primary">Về trang chủ</a>`,
    `<a href="/admin" class="btn btn-primary">Về tổng quan Admin</a>\n        <a href="/" class="btn btn-secondary">Về trang chủ</a>`
  );
}

function isAdminProxyPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

function isSellerProxyPath(pathname: string): boolean {
  return pathname === "/seller" || pathname.startsWith("/seller/");
}

function resolveSellerAdminRedirect(
  pathname: string,
  searchParams: URLSearchParams
): string | null {
  const segment = pathname.slice("/admin".length).split("/").filter(Boolean)[0];
  if (!segment) {
    return "/seller";
  }

  switch (segment) {
    case "products": {
      const tab = searchParams.get("tab")?.trim() ?? "";
      if (tab === "categories" || tab === "reviews") return null;
      const nextParams = new URLSearchParams();
      if (tab) nextParams.set("tab", tab);
      for (const key of ["q", "mode", "productId", "page"] as const) {
        const val = searchParams.get(key)?.trim();
        if (val) nextParams.set(key, val);
      }
      const qs = nextParams.toString();
      return qs ? `/seller/products?${qs}` : "/seller/products";
    }
    case "coupons": {
      const nextParams = new URLSearchParams();
      for (const key of ["q", "page"] as const) {
        const val = searchParams.get(key)?.trim();
        if (val) nextParams.set(key, val);
      }
      const qs = nextParams.toString();
      return qs ? `/seller/coupons?${qs}` : "/seller/coupons";
    }
    case "orders": {
      const nextParams = new URLSearchParams();
      for (const key of ["q", "status", "page"] as const) {
        const val = searchParams.get(key)?.trim();
        if (val) nextParams.set(key, val);
      }
      const qs = nextParams.toString();
      return qs ? `/seller/orders?${qs}` : "/seller/orders";
    }
    case "transactions": {
      const tab = searchParams.get("tab")?.trim() ?? "";
      if (tab !== "" && tab !== "orders") return null;
      const nextParams = new URLSearchParams();
      for (const key of ["q", "status", "page"] as const) {
        const val = searchParams.get(key)?.trim();
        if (val) nextParams.set(key, val);
      }
      const qs = nextParams.toString();
      return qs ? `/seller/orders?${qs}` : "/seller/orders";
    }
    default:
      return null;
  }
}

function renderSellerForbiddenHtml(): string {
  return ADMIN_FORBIDDEN_HTML.replace(
    "Khu vực quản trị chỉ dành cho nhân viên được cấp quyền và quản trị viên.",
    "Khu vực này chỉ dành cho Quản trị viên. Tài khoản Seller vui lòng thao tác tại Kênh Seller."
  ).replace(
    `<a href="/account" class="btn btn-secondary">Về tài khoản</a>\n        <a href="/" class="btn btn-primary">Về trang chủ</a>`,
    `<a href="/seller" class="btn btn-primary">Về Kênh Seller</a>\n        <a href="/" class="btn btn-secondary">Về trang chủ</a>`
  );
}

function isAuthFormProxyPath(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname.startsWith("/login/") ||
    pathname === "/register" ||
    pathname.startsWith("/register/") ||
    pathname === "/forgot-password" ||
    pathname.startsWith("/forgot-password/")
  );
}

function applySensitiveRouteHeaders(
  pathname: string,
  response: NextResponse
): NextResponse {
  if (isProtectedProxyPath(pathname)) {
    response.headers.set("Cache-Control", SENSITIVE_NO_STORE_CACHE_CONTROL);
    response.headers.set("CDN-Cache-Control", "no-store");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  } else if (isAuthFormProxyPath(pathname)) {
    response.headers.set("Cache-Control", SENSITIVE_NO_STORE_CACHE_CONTROL);
    response.headers.set("CDN-Cache-Control", "no-store");
  }
  return response;
}

function isSupabaseAuthCookieName(name: string): boolean {
  return (
    name.startsWith("sb-") ||
    name.includes("-auth-token") ||
    name === SESSION_MODE_COOKIE_NAME
  );
}

function isBannedAuthError(authError: unknown): boolean {
  if (!authError || typeof authError !== "object") {
    return false;
  }
  const code = (authError as { code?: unknown }).code;
  if (typeof code === "string" && code.toLowerCase() === "user_banned") {
    return true;
  }
  const msg = (authError as { message?: unknown }).message;
  return (
    typeof msg === "string" &&
    /\buser[_\s]+is[_\s]+banned\b|\buser_banned\b/i.test(msg)
  );
}

function expireSupabaseAuthCookies(
  incomingCookies: readonly { name: string }[],
  request: NextRequest,
  response: NextResponse,
  isSecureCookie: boolean
): void {
  for (const cookie of incomingCookies) {
    if (isSupabaseAuthCookieName(cookie.name)) {
      if (typeof request.cookies.delete === "function") {
        request.cookies.delete(cookie.name);
      }
      response.cookies.set(
        cookie.name,
        "",
        hardenSupabaseCookieOptions(
          { maxAge: 0, expires: new Date(0) },
          isSecureCookie
        )
      );
    }
  }
}

function hasPermFlag(
  rawPermissions: unknown,
  key: StaffPermissionKey
): boolean {
  if (
    !rawPermissions ||
    typeof rawPermissions !== "object" ||
    Array.isArray(rawPermissions)
  ) {
    return false;
  }
  return (rawPermissions as Record<string, unknown>)[key] === true;
}

function hasScopedStaffAdminSubrouteAccess(
  pathname: string,
  searchParams: URLSearchParams,
  rawPermissions: unknown
): boolean {
  const segment = pathname.slice("/admin".length).split("/").filter(Boolean)[0];
  if (!segment) {
    return true;
  }

  switch (segment) {
    case "settings":
      return hasPermFlag(rawPermissions, "manage_settings");
    case "users":
      return hasPermFlag(rawPermissions, "manage_users");
    case "sellers":
      return (
        hasPermFlag(rawPermissions, "manage_products") ||
        hasPermFlag(rawPermissions, "manage_orders") ||
        hasPermFlag(rawPermissions, "manage_users")
      );
    case "products": {
      const canProducts = hasPermFlag(rawPermissions, "manage_products");
      const canKeys = hasPermFlag(rawPermissions, "manage_keys");
      const canReviews = hasPermFlag(rawPermissions, "manage_reviews");
      const tab = searchParams.get("tab")?.trim() ?? "";

      if (tab === "products" || tab === "categories") return canProducts;
      if (tab === "keys") return canKeys;
      if (tab === "reviews") return canReviews;
      return canProducts || canKeys || canReviews;
    }
    case "coupons":
      return hasPermFlag(rawPermissions, "manage_products");
    case "orders":
    case "tickets":
      return hasPermFlag(rawPermissions, "manage_orders");
    case "appearance":
      return (
        hasPermFlag(rawPermissions, "manage_theme") ||
        hasPermFlag(rawPermissions, "manage_music")
      );
    case "transactions": {
      const canOrders = hasPermFlag(rawPermissions, "manage_orders");
      const canDeposits = hasPermFlag(rawPermissions, "manage_deposits");
      const canUsers = hasPermFlag(rawPermissions, "manage_users");
      const canLedger = canDeposits || canUsers;
      const tab = searchParams.get("tab")?.trim() ?? "";

      if (tab === "orders") return canOrders;
      if (tab === "deposits" || tab === "withdrawals" || tab === "unmatched") {
        return canDeposits;
      }
      if (tab === "ledger") return canLedger;
      if (tab === "audit") return false;
      return canOrders || canDeposits || canLedger;
    }
    default:
      return false;
  }
}

function areForwardedHeadersTrusted(): boolean {
  if (process.env.TRUST_CLOUDFLARE_HEADERS === "true") {
    return true;
  }
  const rawHops = process.env.TRUSTED_PROXY_HOPS?.trim();
  const hops =
    rawHops !== undefined && rawHops !== ""
      ? Number.parseInt(rawHops, 10)
      : 1;
  return Number.isFinite(hops) && hops > 0;
}

function resolveTrustedForwardedProto(rawHeader: string | null): string | undefined {
  if (!rawHeader) return undefined;
  const hops = rawHeader
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  if (hops.length === 0) return undefined;
  const rawTrusted = process.env.TRUSTED_PROXY_HOPS?.trim();
  const parsed =
    rawTrusted !== undefined && rawTrusted !== ""
      ? Number.parseInt(rawTrusted, 10)
      : 1;
  const trustedCount = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  const idx = Math.max(0, hops.length - trustedCount);
  return hops[idx];
}

function applyRuntimeHttpsSecurityHeaders(
  request: NextRequest,
  response: NextResponse
): NextResponse {
  if (process.env.DISABLE_HSTS === "true") {
    return response;
  }

  const forwardedProto = areForwardedHeadersTrusted()
    ? resolveTrustedForwardedProto(request.headers.get("x-forwarded-proto"))
    : undefined;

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
  let isBannedSession = false;
  const trustForwarded = areForwardedHeadersTrusted();
  const isSecureCookie = resolveCookieSecureFlag({
    protocol: request.nextUrl.protocol,
    forwardedProto: trustForwarded
      ? request.headers.get("x-forwarded-proto")
      : null,
    host:
      (trustForwarded ? request.headers.get("x-forwarded-host") : null) ??
      request.headers.get("host") ??
      request.nextUrl.host,
  });

  const env = getPublicSupabaseEnv();
  const incomingCookies = request.cookies.getAll();
  const sessionMode = resolveAuthSessionMode(incomingCookies);
  const hasAuthCookie = hasSupabaseAuthCookie(incomingCookies);

  if (
    (pathname === "/login" || pathname === "/register") &&
    request.nextUrl.searchParams.get("error") === "account_banned" &&
    incomingCookies.some((c) => isSupabaseAuthCookieName(c.name))
  ) {
    for (const cookie of incomingCookies) {
      if (
        isSupabaseAuthCookieName(cookie.name) &&
        typeof request.cookies.delete === "function"
      ) {
        request.cookies.delete(cookie.name);
      }
    }
    supabaseResponse = NextResponse.next({ request });
    expireSupabaseAuthCookies(
      incomingCookies,
      request,
      supabaseResponse,
      isSecureCookie
    );
    return applyRuntimeHttpsSecurityHeaders(
      request,
      applySensitiveRouteHeaders(pathname, supabaseResponse)
    );
  }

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
              hardenSupabaseCookieOptions(options, isSecureCookie, sessionMode)
            );
          }
        },
      },
    });

    const { data, error } = await supabase.auth.getClaims();
    if (isBannedAuthError(error)) {
      isBannedSession = true;
      for (const cookie of incomingCookies) {
        if (
          isSupabaseAuthCookieName(cookie.name) &&
          typeof request.cookies.delete === "function"
        ) {
          request.cookies.delete(cookie.name);
        }
      }
      supabaseResponse = NextResponse.next({ request });
      expireSupabaseAuthCookies(
        incomingCookies,
        request,
        supabaseResponse,
        isSecureCookie
      );
    } else if (!error && data?.claims?.sub) {
      isAuthenticated = true;

      if (
        (pathname === "/login" || pathname === "/register") &&
        !request.nextUrl.searchParams.get("error")
      ) {
        let shouldEvictSession = false;
        if (typeof supabase.from === "function") {
          try {
            const { data: authProf } = await supabase
              .from("profiles")
              .select("is_banned, username, staff_permissions")
              .eq("id", data.claims.sub)
              .maybeSingle();
            if (
              authProf?.is_banned ||
              (authProf && isDeletedTombstoneProfile(authProf))
            ) {
              shouldEvictSession = true;
            }
          } catch {
            // Fall through on transient lookup errors
          }
        }

        if (shouldEvictSession) {
          isAuthenticated = false;
          isBannedSession = true;
          for (const cookie of incomingCookies) {
            if (
              isSupabaseAuthCookieName(cookie.name) &&
              typeof request.cookies.delete === "function"
            ) {
              request.cookies.delete(cookie.name);
            }
          }
          supabaseResponse = NextResponse.next({ request });
          expireSupabaseAuthCookies(
            incomingCookies,
            request,
            supabaseResponse,
            isSecureCookie
          );
        } else {
          const nextTarget = sanitizeNextPath(
            request.nextUrl.searchParams.get("next"),
            "/account"
          );
          const alreadySignedInRedirect = NextResponse.redirect(
            new URL(nextTarget, request.url)
          );
          for (const cookie of supabaseResponse.cookies.getAll()) {
            alreadySignedInRedirect.cookies.set(
              cookie.name,
              cookie.value,
              hardenSupabaseCookieOptions(cookie, isSecureCookie, sessionMode)
            );
          }
          return applyRuntimeHttpsSecurityHeaders(
            request,
            applySensitiveRouteHeaders(pathname, alreadySignedInRedirect)
          );
        }
      }

      if (
        isAuthenticated &&
        (isAdminProxyPath(pathname) || isSellerProxyPath(pathname)) &&
        typeof supabase.from === "function"
      ) {
        try {
          const { data: prof } = await supabase
            .from("profiles")
            .select("role, is_banned, staff_permissions")
            .eq("id", data.claims.sub)
            .maybeSingle();

          const isSellerAccount = Boolean(prof && isSellerProfile(prof));

          if (prof && !prof.is_banned && isSellerAccount && isAdminProxyPath(pathname)) {
            const redirectTarget = resolveSellerAdminRedirect(
              pathname,
              request.nextUrl.searchParams
            );
            if (redirectTarget) {
              const redirectRes = NextResponse.redirect(
                new URL(redirectTarget, request.url)
              );
              for (const cookie of supabaseResponse.cookies.getAll()) {
                redirectRes.cookies.set(
                  cookie.name,
                  cookie.value,
                  hardenSupabaseCookieOptions(cookie, isSecureCookie, sessionMode)
                );
              }
              return applyRuntimeHttpsSecurityHeaders(
                request,
                applySensitiveRouteHeaders(pathname, redirectRes)
              );
            }

            const sellerForbiddenRes = new NextResponse(
              renderSellerForbiddenHtml(),
              {
                status: 403,
                headers: {
                  "Content-Type": "text/html; charset=utf-8",
                  "Cache-Control": SENSITIVE_NO_STORE_CACHE_CONTROL,
                  "X-Robots-Tag": "noindex, nofollow",
                },
              }
            );
            for (const cookie of supabaseResponse.cookies.getAll()) {
              sellerForbiddenRes.cookies.set(
                cookie.name,
                cookie.value,
                hardenSupabaseCookieOptions(cookie, isSecureCookie, sessionMode)
              );
            }
            return applyRuntimeHttpsSecurityHeaders(request, sellerForbiddenRes);
          }

          const isForbiddenRole =
            Boolean(prof) &&
            (Boolean(prof!.is_banned) ||
              (isSellerProxyPath(pathname)
                ? prof!.role !== "admin" && !isSellerAccount
                : (prof!.role !== "admin" && prof!.role !== "staff") ||
                  (prof!.role === "staff" &&
                    !hasScopedStaffAdminSubrouteAccess(
                      pathname,
                      request.nextUrl.searchParams,
                      prof!.staff_permissions
                    ))));

          if (isForbiddenRole) {
            const isActiveScopedStaff =
              prof?.role === "staff" && !isSellerAccount && !prof.is_banned;
            const forbiddenResponse = new NextResponse(
              renderAdminForbiddenHtml(isActiveScopedStaff),
              {
                status: 403,
                headers: {
                  "Content-Type": "text/html; charset=utf-8",
                  "Cache-Control": SENSITIVE_NO_STORE_CACHE_CONTROL,
                  "X-Robots-Tag": "noindex, nofollow",
                },
              }
            );
            if (prof?.is_banned) {
              expireSupabaseAuthCookies(
                incomingCookies,
                request,
                forbiddenResponse,
                isSecureCookie
              );
            } else {
              for (const cookie of supabaseResponse.cookies.getAll()) {
                forbiddenResponse.cookies.set(
                  cookie.name,
                  cookie.value,
                  hardenSupabaseCookieOptions(cookie, isSecureCookie, sessionMode)
                );
              }
            }
            return applyRuntimeHttpsSecurityHeaders(request, forbiddenResponse);
          }
        } catch {
          // Fall through to Server Component RBAC guard on transient PostgREST errors
        }
      }
    } else if (!error && supabaseResponse.cookies.getAll().length === 0) {
      // Purge corrupted or incomplete chunked sb-* auth cookies so subsequent
      // anonymous requests skip unnecessary Supabase SSR client creation.
      for (const cookie of incomingCookies) {
        if (
          isSupabaseAuthCookieName(cookie.name) &&
          typeof request.cookies.delete === "function"
        ) {
          request.cookies.delete(cookie.name);
        }
      }
      supabaseResponse = NextResponse.next({ request });
      expireSupabaseAuthCookies(
        incomingCookies,
        request,
        supabaseResponse,
        isSecureCookie
      );
    }
  }

  if (isProtectedProxyPath(pathname) && !isAuthenticated) {
    const loginUrl = new URL("/login", request.url);
    if (isBannedSession) {
      loginUrl.searchParams.set("error", "account_banned");
    } else {
      loginUrl.searchParams.set("next", `${pathname}${search}`);
    }

    const redirectResponse = NextResponse.redirect(loginUrl);
    if (isBannedSession) {
      expireSupabaseAuthCookies(
        incomingCookies,
        request,
        redirectResponse,
        isSecureCookie
      );
    } else {
      for (const cookie of supabaseResponse.cookies.getAll()) {
        redirectResponse.cookies.set(
          cookie.name,
          cookie.value,
          hardenSupabaseCookieOptions(cookie, isSecureCookie, sessionMode)
        );
      }
    }
    return applyRuntimeHttpsSecurityHeaders(
      request,
      applySensitiveRouteHeaders(pathname, redirectResponse)
    );
  }

  return applyRuntimeHttpsSecurityHeaders(
    request,
    applySensitiveRouteHeaders(pathname, supabaseResponse)
  );
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|health$|api/health$|favicon.ico|manifest\\.webmanifest$|apple-icon|sitemap.xml|robots.txt|llms\\.txt|llms-full\\.txt|opengraph-image|twitter-image|videos/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|woff|woff2|mp4|webm|mp3|ogg|wav|m4a|vtt)$).*)",
  ],
};

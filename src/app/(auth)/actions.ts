"use server";

import crypto from "node:crypto";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  createRecoveryPinMetadata,
  verifyRecoveryPinConstantTime,
} from "@/lib/auth/recovery-pin";
import { isSellerProfile } from "@/lib/auth/roles";
import { verifyTurnstileToken } from "@/lib/auth/turnstile";
import {
  RESERVED_ADMIN_USERNAME,
  usernameToInternalEmail,
} from "@/lib/auth/username";
import {
  inspectConfiguredAdminKeyMetadata,
  tryCreateAdminClient,
} from "@/lib/supabase/admin";
import {
  areForwardedHeadersTrusted,
  buildSessionModeCookieOptions,
  resolveCookieSecureFlag,
  SESSION_MODE_COOKIE_NAME,
  type AuthSessionMode,
} from "@/lib/supabase/cookie-options";
import { tryCreateClient } from "@/lib/supabase/server";
import { getPublicSupabaseEnv } from "@/lib/supabase/url";
import {
  checkRateLimit,
  getClientIp,
  markRateLimitBlocked,
  peekRateLimit,
} from "@/lib/utils/rate-limit";
import { sanitizeNextPath } from "@/lib/utils/redirect";
import {
  RECOVERY_PIN_REGEX,
  loginSchema,
  registerSchema,
  resetPasswordWithPinSchema,
  type LoginInput,
  type RegisterInput,
  type ResetPasswordWithPinInput,
} from "@/lib/validation/auth";

const PIN_RECOVERY_LIMIT = 5;
const PIN_RECOVERY_WINDOW_SECONDS = 30 * 60;

async function syncSessionModeCookie(
  sessionMode: AuthSessionMode
): Promise<void> {
  try {
    const cookieStore = await cookies();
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
      // Fallback when headers() is unavailable
    }
    cookieStore.set(
      SESSION_MODE_COOKIE_NAME,
      sessionMode === "session" ? "session" : "",
      buildSessionModeCookieOptions(isSecureCookie, sessionMode)
    );
  } catch {
    // Non-blocking in isolated unit tests without Next.js cookie context
  }
}

function formatRateLimitWaitSeconds(
  resetAt: Date,
  maxSeconds = 300
): number {
  const diffMs = resetAt.getTime() - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 60;
  return Math.max(1, Math.min(maxSeconds, Math.ceil(diffMs / 1000)));
}

async function consumePinRecoveryQuota(
  acctIdentifier: string,
  adminClient: NonNullable<ReturnType<typeof tryCreateAdminClient>>
): Promise<{ allowed: boolean; remaining: number; resetAt: Date }> {
  const cachedLockout = await peekRateLimit("withdraw_pin", acctIdentifier);
  if (!cachedLockout.allowed) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: cachedLockout.resetAt,
    };
  }

  const nowMs = Date.now();
  const defaultLockoutResetAt = new Date(
    nowMs + PIN_RECOVERY_WINDOW_SECONDS * 1000
  );

  if (typeof (adminClient as { rpc?: unknown }).rpc === "function") {
    try {
      const { data, error } = await adminClient.rpc("consume_rate_limit", {
        p_key: `pin_recovery:${acctIdentifier}`,
        p_limit: PIN_RECOVERY_LIMIT,
        p_window_seconds: PIN_RECOVERY_WINDOW_SECONDS,
      });

      if (!error && data && typeof data === "object" && !Array.isArray(data)) {
        const rec = data as Record<string, unknown>;
        if (typeof rec.allowed === "boolean") {
          const remaining =
            typeof rec.remaining === "number" && Number.isFinite(rec.remaining)
              ? Math.max(0, Math.floor(rec.remaining))
              : rec.allowed
                ? Math.max(0, PIN_RECOVERY_LIMIT - 1)
                : 0;
          const parsedReset =
            typeof rec.reset_at === "string"
              ? new Date(rec.reset_at)
              : defaultLockoutResetAt;
          const resetAt = Number.isFinite(parsedReset.getTime())
            ? parsedReset
            : defaultLockoutResetAt;
          if (!rec.allowed) {
            markRateLimitBlocked("withdraw_pin", acctIdentifier, resetAt);
          }
          return { allowed: rec.allowed, remaining, resetAt };
        }
      }
    } catch {
      // Fall through to shared rate-limit engine (Upstash / Postgres table / L1 fallback)
    }
  }

  const rl = await checkRateLimit("withdraw_pin", acctIdentifier);
  if (!rl.allowed) {
    const extendedResetAt =
      rl.resetAt.getTime() > nowMs + 60_000
        ? rl.resetAt
        : defaultLockoutResetAt;
    markRateLimitBlocked("withdraw_pin", acctIdentifier, extendedResetAt);
    return { allowed: false, remaining: 0, resetAt: extendedResetAt };
  }

  return {
    allowed: true,
    remaining: rl.remaining,
    resetAt:
      rl.resetAt.getTime() > nowMs + 60_000
        ? rl.resetAt
        : defaultLockoutResetAt,
  };
}

async function revokeUserSessionsGloballyAfterPasswordReset(
  adminClient: NonNullable<ReturnType<typeof tryCreateAdminClient>>,
  email: string,
  newPassword: string
): Promise<boolean> {
  if (typeof adminClient.auth.admin.signOut !== "function") {
    return false;
  }

  const env = getPublicSupabaseEnv();
  if (!env) {
    return false;
  }

  try {
    const ephemeralClient = createSupabaseClient(env.url, env.anonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });
    const { data: signInData, error: signInErr } =
      await ephemeralClient.auth.signInWithPassword({
        email,
        password: newPassword,
      });
    const accessToken = signInData?.session?.access_token?.trim() ?? "";
    if (signInErr || !accessToken) {
      return false;
    }

    const signOutRes = await adminClient.auth.admin.signOut(
      accessToken,
      "global"
    );
    return !signOutRes?.error;
  } catch {
    return false;
  }
}

function readConfiguredAdminBootstrapPassword(): string {
  const raw =
    process.env.INITIAL_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD || "";
  let cleaned = raw.trim();
  if (
    cleaned.length >= 2 &&
    ((cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'")))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

function matchesInitialAdminBootstrapPassword(candidate: string): boolean {
  const configured = readConfiguredAdminBootstrapPassword();
  if (!configured || configured.length > 128) {
    return false;
  }

  const candidateDigest = crypto
    .createHash("sha256")
    .update(candidate, "utf8")
    .digest();
  const configuredDigest = crypto
    .createHash("sha256")
    .update(configured, "utf8")
    .digest();

  return crypto.timingSafeEqual(candidateDigest, configuredDigest);
}

interface AdminServiceErrorLike {
  message?: string;
  code?: string;
  status?: number;
}

function isTransientSupabaseGatewayError(
  err: AdminServiceErrorLike | null | undefined
): boolean {
  if (!err) return false;
  const text = `${err.code ?? ""} ${err.message ?? ""}`.toLowerCase();
  return (
    text.includes("pgrst303") ||
    text.includes("jwt issued at future") ||
    text.includes("unrecognized jwt kid")
  );
}

async function runWithTransientGatewayRetry<
  T extends { error?: AdminServiceErrorLike | null; status?: number },
>(op: () => Promise<T>): Promise<T> {
  const retryDelaysMs = process.env.NODE_ENV === "test" ? [0, 0] : [200, 500];
  let result = await op();
  for (const delayMs of retryDelaysMs) {
    if (!result.error || !isTransientSupabaseGatewayError(result.error)) {
      return result;
    }
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    result = await op();
  }
  return result;
}

function attachHttpStatus(
  err: AdminServiceErrorLike,
  httpStatus?: number
): AdminServiceErrorLike {
  if (typeof err.status === "number") return err;
  if (typeof httpStatus === "number" && httpStatus >= 400) {
    return { ...err, status: httpStatus };
  }
  return err;
}

function mapAdminServiceError(
  err: AdminServiceErrorLike,
  stage = "admin_bootstrap"
): string {
  const code = (err.code ?? "").trim();
  const codeLower = code.toLowerCase();
  const message = (err.message ?? "").trim();
  const messageLower = message.toLowerCase();
  const text = `${codeLower} ${messageLower}`;
  const keyMeta = inspectConfiguredAdminKeyMetadata();

  // Structured redacted telemetry only (never logs any key, password, or email)
  console.error("[admin-bootstrap]", {
    stage,
    status: err.status ?? null,
    code: code || null,
    keyKind: keyMeta.kind,
    projectRefMatch: keyMeta.projectRefMatch,
    sameAsAnonKey: keyMeta.sameAsAnonKey,
  });

  // 1. Business guards from bootstrap_default_admin_account RPC
  if (messageLower.includes("admin_already_exists")) {
    return "Hệ thống đã có tài khoản Admin khác nên tự động khởi tạo 'admin' mặc định đã khóa. Hãy đăng nhập bằng tài khoản Admin hiện có.";
  }
  if (messageLower.includes("invalid_default_admin")) {
    return "Hồ sơ khớp email quản trị nội bộ nhưng không có username='admin' nên không thể tự nâng quyền. Hãy kiểm tra bảng public.profiles trên Supabase.";
  }
  if (
    codeLower === "p0002" ||
    messageLower.includes("user_not_found")
  ) {
    return "Không tìm thấy hồ sơ trong public.profiles sau khi tạo tài khoản Admin (mã P0002). Hãy kiểm tra trigger on_auth_user_created và chạy đủ 5 phần SQL cài đặt.";
  }

  // 2. Wrong key format/project explicitly detected from non-secret metadata
  if (keyMeta.kind === "sb_publishable") {
    return "Biến SUPABASE_SERVICE_ROLE_KEY trên Render đang dán nhầm khóa công khai (sb_publishable_...). Hãy thay bằng khóa Secret (sb_secret_...) hoặc Legacy service_role từ Supabase rồi Redeploy.";
  }
  if (keyMeta.kind === "legacy_anon_jwt" || keyMeta.sameAsAnonKey) {
    return "Biến SUPABASE_SERVICE_ROLE_KEY trên Render đang dùng nhầm khóa anon (public). Hãy dán đúng khóa service_role (secret) từ Supabase vào Render rồi Redeploy.";
  }
  if (keyMeta.projectRefMatch === false) {
    return "Khóa SUPABASE_SERVICE_ROLE_KEY đang thuộc một project Supabase khác với NEXT_PUBLIC_SUPABASE_URL. Hãy copy đúng khóa từ đúng project trên Supabase vào Render rồi Redeploy.";
  }

  // 3. Postgres 42501 table/schema/function grant missing on service_role
  //    (e.g. only part-1/2/3 was run on Supabase, missing GRANT ALL ... TO service_role in part-4/5)
  const isPostgresObjectPermissionDenied =
    (codeLower === "42501" && messageLower.includes("permission denied")) ||
    /permission denied for (table|relation|schema|function|sequence|view)/i.test(
      message
    );
  if (isPostgresObjectPermissionDenied) {
    return "Khóa SUPABASE_SERVICE_ROLE_KEY hợp lệ, nhưng database Supabase chưa chạy đủ 5 phần SQL cài đặt nên vai trò service_role bị thiếu quyền truy cập bảng (mã Postgres 42501). Hãy chạy lần lượt đủ part-2.sql → part-3.sql → part-4.sql → part-5.sql trên Supabase SQL Editor (chờ mỗi phần báo Success) rồi đăng nhập lại.";
  }

  // 4. Incomplete SQL schema (missing table, column, or RPC)
  if (
    codeLower === "42p01" ||
    codeLower === "42703" ||
    codeLower === "pgrst202" ||
    codeLower === "pgrst205" ||
    text.includes("42p01") ||
    text.includes("does not exist") ||
    text.includes("could not find the function") ||
    text.includes("schema cache")
  ) {
    return `Cơ sở dữ liệu Supabase chưa chạy đủ 5 phần SQL cài đặt (thiếu bảng/cột/hàm mới nhất${code ? ` · mã ${code}` : ""}). Hãy chạy đủ lần lượt part-1 → part-2 → part-3 → part-4 → part-5.sql trên Supabase SQL Editor rồi thử lại.`;
  }

  // 5. Supabase Auth password strength error
  if (text.includes("password") || text.includes("weak")) {
    return "Mật khẩu trong INITIAL_ADMIN_PASSWORD không đạt yêu cầu của Supabase Auth (cần tối thiểu 6 ký tự; nếu bạn bật kiểm tra mật khẩu mạnh trên Supabase, hãy đặt mật khẩu gồm chữ và số).";
  }

  // 6. Persistent Supabase gateway sb_secret_ clock-skew / kid bug even after retries
  if (isTransientSupabaseGatewayError(err)) {
    return `Supabase Gateway đang trả lỗi token nội bộ cho khóa sb_secret_ (${code || err.status || "gateway"}). Hãy thử đăng nhập lại sau vài giây, hoặc chuyển tạm SUPABASE_SERVICE_ROLE_KEY sang khóa Legacy service_role (eyJ...) trên Supabase Settings → API Keys.`;
  }

  // 7. Genuine API key / Auth Admin authorization failure
  if (
    err.status === 401 ||
    err.status === 403 ||
    text.includes("not_admin") ||
    text.includes("not allowed") ||
    text.includes("invalid api key") ||
    text.includes("invalid jwt") ||
    text.includes("bad_jwt") ||
    text.includes("pgrst301") ||
    text.includes("permission denied")
  ) {
    if (keyMeta.kind === "legacy_service_role_jwt") {
      return `Khóa Legacy service_role (eyJ...) khớp project nhưng bị Supabase từ chối tại bước ${stage}${err.status ? ` (HTTP ${err.status})` : ""}. Hãy vào Supabase → Settings → API Keys kiểm tra xem Legacy keys có đang bị tắt/xoay không, hoặc đổi sang khóa sb_secret_... rồi Redeploy.`;
    }
    return "Khóa SUPABASE_SERVICE_ROLE_KEY trên máy chủ không hợp lệ hoặc đang dùng nhầm anon key. Hãy dán đúng khóa service_role (secret) từ Supabase vào Render rồi Redeploy.";
  }

  return `Không thể khởi tạo/đồng bộ tài khoản Admin trên Supabase (bước ${stage}${code ? ` · mã ${code}` : ""}). Hãy kiểm tra SUPABASE_SERVICE_ROLE_KEY và chạy đủ 5 phần SQL trên Supabase.`;
}

export interface AuthActionResult {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string[]>;
  configured?: boolean;
  requiresManualLogin?: boolean;
  redirectTo?: string;
}

function mapZodIssues(
  issues: { path: PropertyKey[]; message: string }[]
): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "_form");
    const list = fieldErrors[key] ?? [];
    list.push(issue.message);
    fieldErrors[key] = list;
  }
  return fieldErrors;
}

async function findAuthUserIdByEmail(
  adminClient: NonNullable<ReturnType<typeof tryCreateAdminClient>>,
  email: string
): Promise<string | null> {
  const target = email.trim().toLowerCase();
  if (!target) return null;

  // O(1) indexed lookup on public.profiles first (avoids O(N) listUsers scan at 10k+ users)
  try {
    const { data: profileMatch, error: profileErr } = await adminClient
      .from("profiles")
      .select("id")
      .or(`email.eq.${target},username.eq.${RESERVED_ADMIN_USERNAME}`)
      .maybeSingle();

    if (!profileErr && profileMatch?.id) {
      return profileMatch.id;
    }
  } catch {
    // Fall back to bounded single-page GoTrue lookup during initial bootstrap
  }

  const { data, error } = await adminClient.auth.admin.listUsers({
    page: 1,
    perPage: 50,
  });
  if (error) return null;

  const users = data?.users ?? [];
  const match = users.find(
    (u) => (u.email ?? "").trim().toLowerCase() === target
  );
  return match?.id ?? null;
}

async function tryBootstrapOrSyncDefaultAdmin(
  adminClient: NonNullable<ReturnType<typeof tryCreateAdminClient>>,
  internalEmail: string,
  password: string
): Promise<AuthActionResult> {
  if (password.length < 6) {
    return {
      ok: false,
      message:
        "Mật khẩu trong biến INITIAL_ADMIN_PASSWORD quá ngắn (Supabase Auth yêu cầu từ 6 ký tự trở lên).",
    };
  }

  const {
    data: existingAdminProfile,
    error: profileErr,
    status: profileStatus,
  } = await runWithTransientGatewayRetry(async () =>
    adminClient
      .from("profiles")
      .select("id, username, email, role, is_banned")
      .or(
        `username.eq.${RESERVED_ADMIN_USERNAME},email.eq.${internalEmail}`
      )
      .maybeSingle()
  );

  if (profileErr) {
    return {
      ok: false,
      message: mapAdminServiceError(
        attachHttpStatus(profileErr, profileStatus),
        "profiles_lookup"
      ),
    };
  }

  if (existingAdminProfile?.role === "admin") {
    return {
      ok: false,
      message:
        "Sai tên đăng nhập hoặc mật khẩu. (Tài khoản Admin đã kích hoạt — nếu đã đổi mật khẩu, vui lòng dùng mật khẩu mới và gỡ biến INITIAL_ADMIN_PASSWORD trên Render).",
    };
  }

  const {
    count: otherAdminCount,
    error: otherCountErr,
    status: otherCountStatus,
  } = await runWithTransientGatewayRetry(async () =>
    adminClient
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "admin")
      .neq("username", RESERVED_ADMIN_USERNAME)
  );

  if (otherCountErr) {
    return {
      ok: false,
      message: mapAdminServiceError(
        attachHttpStatus(otherCountErr, otherCountStatus),
        "profiles_admin_count"
      ),
    };
  }

  if (!existingAdminProfile && (otherAdminCount ?? 0) > 0) {
    return {
      ok: false,
      message:
        "Hệ thống đã có tài khoản Admin khác nên tự động khởi tạo 'admin' mặc định đã khóa. Hãy đăng nhập bằng tài khoản Admin hiện có.",
    };
  }

  let targetUserId: string | null = existingAdminProfile?.id ?? null;

  if (existingAdminProfile) {
    const { error: syncErr } = await runWithTransientGatewayRetry(async () =>
      adminClient.auth.admin.updateUserById(existingAdminProfile.id, {
        email: existingAdminProfile.email || internalEmail,
        password,
        email_confirm: true,
        ban_duration: "none",
      })
    );

    if (syncErr) {
      const msg = `${syncErr.message ?? ""}`.toLowerCase();
      if (msg.includes("not found")) {
        targetUserId = null;
      } else {
        return {
          ok: false,
          message: mapAdminServiceError(syncErr, "auth_update_user"),
        };
      }
    } else if (existingAdminProfile.is_banned) {
      await adminClient
        .from("profiles")
        .update({ is_banned: false, banned_reason: null })
        .eq("id", existingAdminProfile.id);
    }
  }

  if (!targetUserId) {
    const { data: created, error: createErr } =
      await runWithTransientGatewayRetry(async () =>
        adminClient.auth.admin.createUser({
          email: internalEmail,
          password,
          email_confirm: true,
          user_metadata: {
            username: RESERVED_ADMIN_USERNAME,
            full_name: "Administrator",
          },
        })
      );

    if (!createErr && created?.user?.id) {
      targetUserId = created.user.id;
    } else {
      const foundId = await findAuthUserIdByEmail(adminClient, internalEmail);
      if (foundId) {
        const { error: syncErr } = await runWithTransientGatewayRetry(async () =>
          adminClient.auth.admin.updateUserById(foundId, {
            password,
            email_confirm: true,
            ban_duration: "none",
          })
        );
        if (syncErr) {
          return {
            ok: false,
            message: mapAdminServiceError(syncErr, "auth_resync_user"),
          };
        }
        targetUserId = foundId;
      } else if (createErr) {
        return {
          ok: false,
          message: mapAdminServiceError(createErr, "auth_create_user"),
        };
      }
    }
  }

  if (!targetUserId) {
    return {
      ok: false,
      message:
        "Không thể tạo tài khoản Admin trên Supabase Auth. Hãy kiểm tra SUPABASE_SERVICE_ROLE_KEY.",
    };
  }

  if (!existingAdminProfile) {
    const { error: upsertErr, status: upsertStatus } =
      await runWithTransientGatewayRetry(async () =>
        adminClient.from("profiles").upsert(
          {
            id: targetUserId,
            username: RESERVED_ADMIN_USERNAME,
            email: internalEmail,
            full_name: "Administrator",
            role: "member",
          },
          { onConflict: "id", ignoreDuplicates: true }
        )
      );
    if (upsertErr) {
      return {
        ok: false,
        message: mapAdminServiceError(
          attachHttpStatus(upsertErr, upsertStatus),
          "profiles_upsert"
        ),
      };
    }
  }

  const { error: bootErr, status: bootStatus } =
    await runWithTransientGatewayRetry(async () =>
      adminClient.rpc("bootstrap_default_admin_account", {
        p_user_id: targetUserId,
      })
    );

  if (bootErr) {
    return {
      ok: false,
      message: mapAdminServiceError(
        attachHttpStatus(bootErr, bootStatus),
        "bootstrap_admin_rpc"
      ),
    };
  }

  return { ok: true };
}

async function performLogin(
  input: LoginInput,
  options: { redirectOnSuccess: boolean }
): Promise<AuthActionResult> {
  const ip = await getClientIp();
  const rl = await checkRateLimit("auth_ip", `login:${ip}`);
  if (!rl.allowed) {
    const waitSec = formatRateLimitWaitSeconds(rl.resetAt);
    return {
      ok: false,
      message: `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${waitSec} giây.`,
    };
  }

  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Vui lòng kiểm tra lại tên đăng nhập và mật khẩu.",
      fieldErrors: mapZodIssues(parsed.error.issues),
    };
  }

  // Verify Turnstile BEFORE per-account rate-limit check so 0-CAPTCHA bots cannot lock out 'admin'/VIP accounts
  const turnstile = await verifyTurnstileToken(parsed.data.turnstileToken, ip);
  if (!turnstile.success) {
    return {
      ok: false,
      message: turnstile.errorMessage ?? "Xác minh bảo mật thất bại.",
    };
  }

  const preAcctRl = await peekRateLimit(
    "auth",
    `login:acct:${parsed.data.username}`
  );
  if (!preAcctRl.allowed || preAcctRl.remaining === 0) {
    const waitSec = formatRateLimitWaitSeconds(preAcctRl.resetAt);
    return {
      ok: false,
      message: `Tài khoản này đang có quá nhiều lần thử đăng nhập. Vui lòng thử lại sau ${waitSec} giây.`,
    };
  }

  const sessionMode: AuthSessionMode =
    parsed.data.rememberMe === false ? "session" : "persistent";

  const supabase = await tryCreateClient({ sessionMode });
  if (!supabase) {
    return {
      ok: false,
      configured: false,
      message:
        "Chưa cấu hình Supabase Auth (thiếu NEXT_PUBLIC_SUPABASE_URL hoặc NEXT_PUBLIC_SUPABASE_ANON_KEY).",
    };
  }

  const internalEmail = usernameToInternalEmail(parsed.data.username);
  let signInResult = await supabase.auth.signInWithPassword({
    email: internalEmail,
    password: parsed.data.password,
  });

  // Auto-bootstrap or self-heal default 'admin' using env-configured INITIAL_ADMIN_PASSWORD.
  if (signInResult.error || !signInResult.data.user) {
    const adminClient = tryCreateAdminClient();

    if (parsed.data.username === RESERVED_ADMIN_USERNAME) {
      const configuredBootstrapPw = readConfiguredAdminBootstrapPassword();

      if (matchesInitialAdminBootstrapPassword(parsed.data.password)) {
        if (!adminClient) {
          return {
            ok: false,
            configured: false,
            message:
              "Máy chủ thiếu biến môi trường SUPABASE_SERVICE_ROLE_KEY nên không thể khởi tạo Admin. Hãy thêm khóa service_role (secret) của Supabase trên Render rồi Redeploy.",
          };
        }

        const bootstrapRes = await tryBootstrapOrSyncDefaultAdmin(
          adminClient,
          internalEmail,
          parsed.data.password
        );
        if (!bootstrapRes.ok) {
          return bootstrapRes;
        }

        signInResult = await supabase.auth.signInWithPassword({
          email: internalEmail,
          password: parsed.data.password,
        });
      } else if (!configuredBootstrapPw) {
        if (!adminClient) {
          return {
            ok: false,
            configured: false,
            message:
              "Máy chủ chưa cấu hình SUPABASE_SERVICE_ROLE_KEY và INITIAL_ADMIN_PASSWORD trên Render (hoặc chưa Redeploy sau khi lưu biến).",
          };
        }

        const { count: adminCount, error: countErr } = await adminClient
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .or(`role.eq.admin,username.eq.${RESERVED_ADMIN_USERNAME}`);

        if (!countErr && (adminCount ?? 0) === 0) {
          return {
            ok: false,
            message:
              "Chưa có tài khoản Admin nào và máy chủ chưa nhận được biến INITIAL_ADMIN_PASSWORD (hãy kiểm tra tên biến trên Render và bấm Manual Deploy sau khi lưu).",
          };
        }
      }
    }

    if ((signInResult.error || !signInResult.data.user) && adminClient) {
      // Fallback for legacy pre-v4.2 migrated users whose auth.users email was not @users.hloimods.local
      const { data: legacyProfile } = await adminClient
        .from("profiles")
        .select("email")
        .eq("username", parsed.data.username)
        .maybeSingle();

      if (legacyProfile?.email && legacyProfile.email !== internalEmail) {
        signInResult = await supabase.auth.signInWithPassword({
          email: legacyProfile.email,
          password: parsed.data.password,
        });
      }
    }
  }

  if (signInResult.error || !signInResult.data.user) {
    const failedAcctRl = await checkRateLimit(
      "auth",
      `login:acct:${parsed.data.username}`
    );
    if (!failedAcctRl.allowed || failedAcctRl.remaining === 0) {
      markRateLimitBlocked(
        "auth",
        `login:acct:${parsed.data.username}`,
        failedAcctRl.resetAt
      );
      const waitSec = formatRateLimitWaitSeconds(failedAcctRl.resetAt);
      return {
        ok: false,
        message: `Tài khoản này đang có quá nhiều lần thử đăng nhập. Vui lòng thử lại sau ${waitSec} giây.`,
      };
    }
    return {
      ok: false,
      message: "Tên đăng nhập hoặc mật khẩu không chính xác.",
    };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_banned, staff_permissions")
    .eq("id", signInResult.data.user.id)
    .maybeSingle();

  if (profile?.is_banned) {
    await supabase.auth.signOut();
    await syncSessionModeCookie("persistent");
    return {
      ok: false,
      message: "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ hỗ trợ.",
    };
  }

  await syncSessionModeCookie(sessionMode);

  if (options.redirectOnSuccess) {
    const isSeller = Boolean(profile && isSellerProfile(profile));
    const isStaffOrAdmin = profile?.role === "admin" || profile?.role === "staff";
    const defaultTarget = isSeller
      ? "/seller"
      : isStaffOrAdmin
        ? "/admin"
        : "/account";
    const requestedNext = parsed.data.next?.trim();
    const nextPath = requestedNext
      ? sanitizeNextPath(requestedNext, defaultTarget)
      : defaultTarget;

    redirect(nextPath);
  }

  return {
    ok: true,
    message: "Đăng nhập thành công!",
  };
}

export async function loginAction(
  input: LoginInput
): Promise<AuthActionResult> {
  return performLogin(input, { redirectOnSuccess: true });
}

export async function inlineLoginAction(
  input: LoginInput
): Promise<AuthActionResult> {
  return performLogin(input, { redirectOnSuccess: false });
}

async function performRegister(
  input: RegisterInput,
  options: { redirectOnSuccess: boolean }
): Promise<AuthActionResult> {
  const ip = await getClientIp();
  const rl = await checkRateLimit("auth", `register:${ip}`);
  if (!rl.allowed) {
    return {
      ok: false,
      message: "Bạn thao tác quá nhanh. Vui lòng thử lại sau 1 phút.",
    };
  }

  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "Vui lòng kiểm tra lại thông tin đăng ký.",
      fieldErrors: mapZodIssues(parsed.error.issues),
    };
  }

  const turnstile = await verifyTurnstileToken(parsed.data.turnstileToken, ip);
  if (!turnstile.success) {
    return {
      ok: false,
      message: turnstile.errorMessage ?? "Xác minh bảo mật thất bại.",
    };
  }

  const supabase = await tryCreateClient({ sessionMode: "persistent" });
  const adminClient = tryCreateAdminClient();
  if (!supabase || !adminClient) {
    return {
      ok: false,
      configured: false,
      message:
        "Chưa cấu hình đầy đủ Supabase trên máy chủ (cần NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY và SUPABASE_SERVICE_ROLE_KEY).",
    };
  }

  const { data: existingProfile } = await adminClient
    .from("profiles")
    .select("id")
    .eq("username", parsed.data.username)
    .maybeSingle();

  if (existingProfile) {
    return {
      ok: false,
      message:
        "Không thể tạo tài khoản với tên đăng nhập này. Vui lòng chọn tên khác.",
      fieldErrors: {
        username: ["Tên đăng nhập này không khả dụng."],
      },
    };
  }

  const internalEmail = usernameToInternalEmail(parsed.data.username);
  const rawRecoveryPin = parsed.data.recoveryPin?.trim() ?? "";
  const recoveryPinMeta = RECOVERY_PIN_REGEX.test(rawRecoveryPin)
    ? createRecoveryPinMetadata(rawRecoveryPin)
    : undefined;

  const { data: createdData, error: createError } =
    await adminClient.auth.admin.createUser({
      email: internalEmail,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: {
        username: parsed.data.username,
        full_name: parsed.data.username,
        ...(recoveryPinMeta ? { recovery_pin_v1: recoveryPinMeta } : {}),
      },
    });

  if (createError || !createdData.user) {
    return {
      ok: false,
      message:
        "Không thể tạo tài khoản với tên đăng nhập này. Vui lòng chọn tên khác.",
      fieldErrors: {
        username: ["Tên đăng nhập này không khả dụng."],
      },
    };
  }

  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: internalEmail,
    password: parsed.data.password,
  });

  if (!signInError) {
    await syncSessionModeCookie("persistent");
    if (options.redirectOnSuccess) {
      const requestedNext = parsed.data.next?.trim();
      const targetPath = requestedNext
        ? sanitizeNextPath(requestedNext, "/account")
        : "/account";
      return {
        ok: true,
        redirectTo: targetPath,
        message: "Đăng ký thành công! Đang chuyển sang trang tài khoản...",
      };
    }
    return {
      ok: true,
      message: "Tạo tài khoản và đăng nhập thành công!",
    };
  }

  return {
    ok: true,
    requiresManualLogin: true,
    message:
      "Tạo tài khoản thành công! Vui lòng đăng nhập bằng tên đăng nhập vừa tạo.",
  };
}

export async function registerAction(
  input: RegisterInput
): Promise<AuthActionResult> {
  return performRegister(input, { redirectOnSuccess: true });
}

export async function inlineRegisterAction(
  input: RegisterInput
): Promise<AuthActionResult> {
  return performRegister(input, { redirectOnSuccess: false });
}

export async function resetPasswordWithPinAction(
  input: ResetPasswordWithPinInput
): Promise<AuthActionResult> {
  const ip = await getClientIp();
  const rl = await checkRateLimit("auth_ip", `reset-pw:${ip}`);
  if (!rl.allowed) {
    const waitSec = formatRateLimitWaitSeconds(rl.resetAt);
    return {
      ok: false,
      message: `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${waitSec} giây.`,
    };
  }

  const parsed = resetPasswordWithPinSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "Vui lòng kiểm tra lại thông tin đặt lại mật khẩu.",
      fieldErrors: mapZodIssues(parsed.error.issues),
    };
  }

  const turnstile = await verifyTurnstileToken(parsed.data.turnstileToken, ip);
  if (!turnstile.success) {
    return {
      ok: false,
      message: turnstile.errorMessage ?? "Xác minh bảo mật thất bại.",
    };
  }

  const adminClient = tryCreateAdminClient();
  if (!adminClient) {
    return {
      ok: false,
      configured: false,
      message:
        "Chưa cấu hình đầy đủ Supabase trên máy chủ để tự động đặt lại mật khẩu.",
    };
  }

  const acctIdentifier = `reset:acct:${parsed.data.username}`;
  const acctRl = await consumePinRecoveryQuota(acctIdentifier, adminClient);
  if (!acctRl.allowed) {
    const waitSec = formatRateLimitWaitSeconds(
      acctRl.resetAt,
      PIN_RECOVERY_WINDOW_SECONDS
    );
    return {
      ok: false,
      message: `Tài khoản này đang có quá nhiều yêu cầu đặt lại mật khẩu. Vui lòng thử lại sau ${waitSec} giây.`,
    };
  }

  const { data: profile } = await adminClient
    .from("profiles")
    .select("id, email, is_banned")
    .eq("username", parsed.data.username)
    .maybeSingle();

  let rawPinRecord: unknown = null;
  let authUserEmail: string | null =
    typeof profile?.email === "string" && profile.email.trim().length > 0
      ? profile.email.trim()
      : null;
  if (profile?.id && !profile.is_banned) {
    const { data: userRes, error: userErr } =
      await adminClient.auth.admin.getUserById(profile.id);
    if (!userErr && userRes?.user) {
      rawPinRecord = userRes.user.user_metadata?.recovery_pin_v1 ?? null;
      if (
        typeof userRes.user.email === "string" &&
        userRes.user.email.trim().length > 0
      ) {
        authUserEmail = userRes.user.email.trim();
      }
    }
  }

  // Always execute scrypt + timingSafeEqual even when user is missing, banned, or has no PIN
  const pinMatched = verifyRecoveryPinConstantTime(
    parsed.data.recoveryPin,
    rawPinRecord
  );

  if (!profile?.id || profile.is_banned || !pinMatched) {
    if (acctRl.remaining === 0) {
      markRateLimitBlocked("auth", acctIdentifier, acctRl.resetAt);
    }
    return {
      ok: false,
      message:
        "Tên đăng nhập hoặc Mã PIN khôi phục 6 số không chính xác (hoặc tài khoản chưa thiết lập Mã PIN).",
    };
  }

  const { error: updateErr } = await adminClient.auth.admin.updateUserById(
    profile.id,
    {
      password: parsed.data.newPassword,
      email_confirm: true,
    }
  );

  if (updateErr) {
    return {
      ok: false,
      message:
        "Không thể cập nhật mật khẩu mới. Vui lòng chọn mật khẩu an toàn hơn hoặc thử lại.",
    };
  }

  const targetEmail =
    authUserEmail ?? usernameToInternalEmail(parsed.data.username);
  const sessionsRevoked =
    await revokeUserSessionsGloballyAfterPasswordReset(
      adminClient,
      targetEmail,
      parsed.data.newPassword
    );

  try {
    const ipAnonHash = crypto
      .createHash("sha256")
      .update(`pin-reset:${ip}`, "utf8")
      .digest("hex")
      .slice(0, 16);
    await adminClient.from("admin_audit_logs").insert({
      actor_id: profile.id,
      action: "member_reset_password_with_pin",
      target_type: "profile",
      target_id: profile.id,
      old_data: null,
      new_data: {
        username: parsed.data.username,
        sessions_revoked: sessionsRevoked,
        ip_hash: ipAnonHash,
      },
      reason: "Khôi phục mật khẩu tự phục vụ bằng Mã PIN 6 chữ số",
      ip_address: ip === "unknown" ? null : ip,
    });
  } catch {
    // Non-blocking security audit log for minimal unit-test mocks
  }

  return {
    ok: true,
    message:
      "Đặt lại mật khẩu thành công! Bạn có thể đăng nhập ngay bằng mật khẩu mới.",
  };
}

export async function logoutAction(): Promise<never> {
  const supabase = await tryCreateClient();
  if (supabase) {
    await supabase.auth.signOut();
  }
  await syncSessionModeCookie("persistent");
  redirect("/login");
}

"use server";

import crypto from "node:crypto";
import { redirect } from "next/navigation";
import { verifyTurnstileToken } from "@/lib/auth/turnstile";
import {
  RESERVED_ADMIN_USERNAME,
  usernameToInternalEmail,
} from "@/lib/auth/username";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import {
  checkRateLimit,
  getClientIp,
  peekRateLimit,
} from "@/lib/utils/rate-limit";
import { sanitizeNextPath } from "@/lib/utils/redirect";
import {
  loginSchema,
  registerSchema,
  type LoginInput,
  type RegisterInput,
} from "@/lib/validation/auth";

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

  const candidateBuf = Buffer.from(candidate, "utf8");
  const configuredBuf = Buffer.from(configured, "utf8");
  if (candidateBuf.length !== configuredBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(candidateBuf, configuredBuf);
}

function mapAdminServiceError(err: {
  message?: string;
  code?: string;
  status?: number;
}): string {
  const text = `${err.code ?? ""} ${err.message ?? ""}`.toLowerCase();
  if (
    err.status === 401 ||
    err.status === 403 ||
    text.includes("not_admin") ||
    text.includes("not allowed") ||
    text.includes("invalid api key") ||
    text.includes("invalid jwt") ||
    text.includes("permission denied")
  ) {
    return "Khóa SUPABASE_SERVICE_ROLE_KEY trên máy chủ không hợp lệ hoặc đang dùng nhầm anon key. Hãy dán đúng khóa service_role (secret) từ Supabase vào Render rồi Redeploy.";
  }
  if (text.includes("42p01") || text.includes("does not exist")) {
    return "Cơ sở dữ liệu chưa được khởi tạo đủ bảng (thiếu public.profiles). Hãy chạy lại file supabase/full-setup.sql trên Supabase SQL Editor.";
  }
  if (text.includes("password") || text.includes("weak")) {
    return "Mật khẩu trong INITIAL_ADMIN_PASSWORD không đạt yêu cầu của Supabase Auth (cần tối thiểu 6 ký tự; nếu bạn bật kiểm tra mật khẩu mạnh trên Supabase, hãy đặt mật khẩu gồm chữ và số).";
  }
  return "Không thể khởi tạo/đồng bộ tài khoản Admin trên Supabase. Hãy kiểm tra SUPABASE_SERVICE_ROLE_KEY và database Supabase.";
}

export interface AuthActionResult {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string[]>;
  configured?: boolean;
  requiresManualLogin?: boolean;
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

  const { data: existingAdminProfile, error: profileErr } = await adminClient
    .from("profiles")
    .select("id, username, email, role, is_banned")
    .or(
      `username.eq.${RESERVED_ADMIN_USERNAME},email.eq.${internalEmail}`
    )
    .maybeSingle();

  if (profileErr) {
    return { ok: false, message: mapAdminServiceError(profileErr) };
  }

  if (existingAdminProfile?.role === "admin") {
    return {
      ok: false,
      message:
        "Sai tên đăng nhập hoặc mật khẩu. (Tài khoản Admin đã kích hoạt — nếu đã đổi mật khẩu, vui lòng dùng mật khẩu mới và gỡ biến INITIAL_ADMIN_PASSWORD trên Render).",
    };
  }

  const { count: otherAdminCount, error: otherCountErr } = await adminClient
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("role", "admin")
    .neq("username", RESERVED_ADMIN_USERNAME);

  if (otherCountErr) {
    return { ok: false, message: mapAdminServiceError(otherCountErr) };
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
    const { error: syncErr } = await adminClient.auth.admin.updateUserById(
      existingAdminProfile.id,
      {
        email: existingAdminProfile.email || internalEmail,
        password,
        email_confirm: true,
        ban_duration: "none",
      }
    );

    if (syncErr) {
      const msg = `${syncErr.message ?? ""}`.toLowerCase();
      if (msg.includes("not found")) {
        targetUserId = null;
      } else {
        return { ok: false, message: mapAdminServiceError(syncErr) };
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
      await adminClient.auth.admin.createUser({
        email: internalEmail,
        password,
        email_confirm: true,
        user_metadata: {
          username: RESERVED_ADMIN_USERNAME,
          full_name: "Administrator",
        },
      });

    if (!createErr && created?.user?.id) {
      targetUserId = created.user.id;
    } else {
      const foundId = await findAuthUserIdByEmail(adminClient, internalEmail);
      if (foundId) {
        const { error: syncErr } = await adminClient.auth.admin.updateUserById(
          foundId,
          {
            password,
            email_confirm: true,
            ban_duration: "none",
          }
        );
        if (syncErr) {
          return { ok: false, message: mapAdminServiceError(syncErr) };
        }
        targetUserId = foundId;
      } else if (createErr) {
        return { ok: false, message: mapAdminServiceError(createErr) };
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
    const { error: upsertErr } = await adminClient.from("profiles").upsert(
      {
        id: targetUserId,
        username: RESERVED_ADMIN_USERNAME,
        email: internalEmail,
        full_name: "Administrator",
        role: "member",
      },
      { onConflict: "id", ignoreDuplicates: true }
    );
    if (upsertErr) {
      return { ok: false, message: mapAdminServiceError(upsertErr) };
    }
  }

  const { error: bootErr } = await adminClient.rpc(
    "bootstrap_default_admin_account",
    {
      p_user_id: targetUserId,
    }
  );

  if (bootErr) {
    return { ok: false, message: mapAdminServiceError(bootErr) };
  }

  return { ok: true };
}

async function performLogin(
  input: LoginInput,
  options: { redirectOnSuccess: boolean }
): Promise<AuthActionResult> {
  const ip = await getClientIp();
  const rl = await checkRateLimit("auth", `login:${ip}`);
  if (!rl.allowed) {
    return {
      ok: false,
      message: "Bạn thao tác quá nhanh. Vui lòng thử lại sau 1 phút.",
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
  if (!preAcctRl.allowed) {
    return {
      ok: false,
      message:
        "Tài khoản này đang có quá nhiều lần thử đăng nhập. Vui lòng thử lại sau 1 phút.",
    };
  }

  const supabase = await tryCreateClient();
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
    if (!failedAcctRl.allowed) {
      return {
        ok: false,
        message:
          "Tài khoản này đang có quá nhiều lần thử đăng nhập. Vui lòng thử lại sau 1 phút.",
      };
    }
    return {
      ok: false,
      message: "Tên đăng nhập hoặc mật khẩu không chính xác.",
    };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_banned")
    .eq("id", signInResult.data.user.id)
    .maybeSingle();

  if (profile?.is_banned) {
    await supabase.auth.signOut();
    return {
      ok: false,
      message: "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ hỗ trợ.",
    };
  }

  if (options.redirectOnSuccess) {
    const isStaffOrAdmin = profile?.role === "admin" || profile?.role === "staff";
    const defaultTarget = isStaffOrAdmin ? "/admin" : "/account";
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

  const supabase = await tryCreateClient();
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
      message: "Tên đăng nhập này đã tồn tại. Vui lòng chọn tên khác.",
      fieldErrors: {
        username: ["Tên đăng nhập này đã tồn tại."],
      },
    };
  }

  const internalEmail = usernameToInternalEmail(parsed.data.username);

  const { data: createdData, error: createError } =
    await adminClient.auth.admin.createUser({
      email: internalEmail,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: {
        username: parsed.data.username,
        full_name: parsed.data.username,
      },
    });

  if (createError || !createdData.user) {
    return {
      ok: false,
      message: "Tên đăng nhập này đã tồn tại hoặc không hợp lệ. Vui lòng thử tên khác.",
      fieldErrors: {
        username: ["Tên đăng nhập không khả dụng."],
      },
    };
  }

  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: internalEmail,
    password: parsed.data.password,
  });

  if (!signInError) {
    if (options.redirectOnSuccess) {
      const requestedNext = parsed.data.next?.trim();
      const targetPath = requestedNext
        ? sanitizeNextPath(requestedNext, "/account")
        : "/account";
      redirect(targetPath);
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

export async function logoutAction(): Promise<never> {
  const supabase = await tryCreateClient();
  if (supabase) {
    await supabase.auth.signOut();
  }
  redirect("/login");
}

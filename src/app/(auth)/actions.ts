"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { verifyTurnstileToken } from "@/lib/auth/turnstile";
import {
  RESERVED_ADMIN_USERNAME,
  usernameToInternalEmail,
} from "@/lib/auth/username";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp } from "@/lib/utils/rate-limit";
import { sanitizeNextPath } from "@/lib/utils/redirect";
import {
  isWeakCommonPassword,
  loginSchema,
  registerSchema,
  type LoginInput,
  type RegisterInput,
} from "@/lib/validation/auth";

function matchesInitialAdminBootstrapPassword(candidate: string): boolean {
  const configured = process.env.INITIAL_ADMIN_PASSWORD?.trim() ?? "";
  if (
    configured.length < 8 ||
    configured.length > 128 ||
    isWeakCommonPassword(configured)
  ) {
    return false;
  }

  const candidateBuf = Buffer.from(candidate, "utf8");
  const configuredBuf = Buffer.from(configured, "utf8");
  if (candidateBuf.length !== configuredBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(candidateBuf, configuredBuf);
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
  let page = 1;
  const perPage = 200;
  const target = email.trim().toLowerCase();

  while (true) {
    const { data, error } = await adminClient.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error) return null;

    const users = data?.users ?? [];
    const match = users.find(
      (u) => (u.email ?? "").trim().toLowerCase() === target
    );
    if (match) return match.id;
    if (users.length < perPage) return null;
    page += 1;
  }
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

  const turnstile = await verifyTurnstileToken(parsed.data.turnstileToken, ip);
  if (!turnstile.success) {
    return {
      ok: false,
      message: turnstile.errorMessage ?? "Xác minh bảo mật thất bại.",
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

  // Auto-bootstrap default 'admin' using env-configured INITIAL_ADMIN_PASSWORD ONLY when DB has 0 admins.
  if (signInResult.error || !signInResult.data.user) {
    const adminClient = tryCreateAdminClient();

    if (
      adminClient &&
      parsed.data.username === RESERVED_ADMIN_USERNAME &&
      matchesInitialAdminBootstrapPassword(parsed.data.password)
    ) {
      const { count: existingAdminCount, error: adminCheckErr } =
        await adminClient
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .or(
            `role.eq.admin,username.eq.${RESERVED_ADMIN_USERNAME},email.eq.${internalEmail}`
          );

      if (!adminCheckErr && (existingAdminCount ?? 0) === 0) {
        const { data: created, error: createErr } =
          await adminClient.auth.admin.createUser({
            email: internalEmail,
            password: parsed.data.password,
            email_confirm: true,
            user_metadata: {
              username: RESERVED_ADMIN_USERNAME,
              full_name: "Administrator",
            },
          });

        const targetUserId =
          created?.user?.id ??
          (createErr
            ? await findAuthUserIdByEmail(adminClient, internalEmail)
            : null);

        if (targetUserId) {
          const { error: bootErr } = await adminClient.rpc(
            "bootstrap_default_admin_account",
            {
              p_user_id: targetUserId,
            }
          );

          if (!bootErr) {
            signInResult = await supabase.auth.signInWithPassword({
              email: internalEmail,
              password: parsed.data.password,
            });
          }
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

  try {
    revalidatePath("/", "layout");
  } catch {
    // Ignore outside request scope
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

  try {
    revalidatePath("/", "layout");
  } catch {
    // Ignore outside request scope
  }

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
  try {
    revalidatePath("/", "layout");
  } catch {
    // Ignore outside request scope
  }
  redirect("/login");
}

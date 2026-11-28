"use server";

import { redirect } from "next/navigation";
import { verifyTurnstileToken } from "@/lib/auth/turnstile";
import { tryCreateClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp } from "@/lib/utils/rate-limit";
import { sanitizeNextPath } from "@/lib/utils/redirect";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  type ForgotPasswordInput,
  type LoginInput,
  type RegisterInput,
  type ResetPasswordInput,
} from "@/lib/validation/auth";

export interface AuthActionResult {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string[]>;
  configured?: boolean;
}

function getSiteOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  return "http://localhost:3000";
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

export async function loginAction(
  input: LoginInput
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
      message: "Vui lòng kiểm tra lại thông tin đăng nhập.",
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

  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return {
      ok: false,
      message: "Email hoặc mật khẩu không chính xác.",
    };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_banned")
    .eq("id", data.user.id)
    .maybeSingle();

  if (profile?.is_banned) {
    await supabase.auth.signOut();
    return {
      ok: false,
      message: "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ hỗ trợ.",
    };
  }

  const nextPath = sanitizeNextPath(parsed.data.next, "/account");
  redirect(nextPath);
}

export async function registerAction(
  input: RegisterInput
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
      message: "Vui lòng kiểm tra lại thông tin đăng ký.",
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

  const siteOrigin = getSiteOrigin();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: {
        full_name: parsed.data.fullName,
      },
      emailRedirectTo: `${siteOrigin}/auth/callback?next=/account`,
    },
  });

  if (error) {
    return {
      ok: false,
      message:
        "Không thể hoàn tất đăng ký. Vui lòng kiểm tra thông tin hoặc thử đăng nhập.",
    };
  }

  if (data.session) {
    redirect("/account");
  }

  return {
    ok: true,
    message:
      "Đăng ký thành công! Vui lòng kiểm tra email để xác nhận tài khoản.",
  };
}

export async function forgotPasswordAction(
  input: ForgotPasswordInput
): Promise<AuthActionResult> {
  const ip = await getClientIp();
  const rl = await checkRateLimit("auth", `forgot:${ip}`);
  if (!rl.allowed) {
    return {
      ok: false,
      message: "Bạn thao tác quá nhanh. Vui lòng thử lại sau 1 phút.",
    };
  }

  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Email không hợp lệ.",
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

  const siteOrigin = getSiteOrigin();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${siteOrigin}/auth/callback?next=/reset-password`,
  });

  return {
    ok: true,
    message:
      "Nếu email tồn tại trong hệ thống, liên kết đặt lại mật khẩu đã được gửi.",
  };
}

export async function resetPasswordAction(
  input: ResetPasswordInput
): Promise<AuthActionResult> {
  const ip = await getClientIp();
  const rl = await checkRateLimit("auth", `reset:${ip}`);
  if (!rl.allowed) {
    return {
      ok: false,
      message: "Bạn thao tác quá nhanh. Vui lòng thử lại sau 1 phút.",
    };
  }

  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Vui lòng kiểm tra lại mật khẩu mới.",
      fieldErrors: mapZodIssues(parsed.error.issues),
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

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      ok: false,
      message:
        "Liên kết đặt lại mật khẩu đã hết hạn hoặc không hợp lệ. Vui lòng yêu cầu lại.",
    };
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error) {
    return {
      ok: false,
      message:
        "Không thể cập nhật mật khẩu mới. Vui lòng chọn mật khẩu mạnh hơn.",
    };
  }

  return {
    ok: true,
    message:
      "Đặt lại mật khẩu thành công. Bạn có thể tiếp tục sử dụng tài khoản.",
  };
}

export async function logoutAction(): Promise<never> {
  const supabase = await tryCreateClient();
  if (supabase) {
    await supabase.auth.signOut();
  }
  redirect("/login");
}

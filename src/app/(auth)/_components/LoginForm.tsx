"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, ArrowRight, Lock, User } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { loginAction } from "@/app/(auth)/actions";
import { TurnstileWidget } from "@/components/shared/TurnstileWidget";
import { isPublicSupabaseConfigured as isSupabaseConfigured } from "@/lib/supabase/url";
import { sanitizeNextPath } from "@/lib/utils/redirect";
import { loginSchema, type LoginInput } from "@/lib/validation/auth";

const URL_ERROR_MESSAGES: Record<string, string> = {
  account_banned: "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ hỗ trợ.",
  auth_callback_failed: "Xác thực liên kết thất bại. Vui lòng thử lại.",
  supabase_not_configured: "Hệ thống đăng nhập tạm thời gián đoạn. Vui lòng thử lại sau.",
  invalid_or_expired_link: "Liên kết xác thực không hợp lệ hoặc đã hết hạn.",
};

export function LoginForm() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const explicitNext = rawNext ? sanitizeNextPath(rawNext, "/account") : undefined;
  const registerHref = explicitNext
    ? `/register?next=${encodeURIComponent(explicitNext)}`
    : "/register";
  const urlErrorCode = searchParams.get("error");
  const urlError = urlErrorCode ? URL_ERROR_MESSAGES[urlErrorCode] : undefined;

  const [serverError, setServerError] = useState<string | null>(urlError ?? null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [isPending, startTransition] = useTransition();
  const supabaseReady = isSupabaseConfigured();

  const {
    register,
    handleSubmit,
    clearErrors,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      username: "",
      password: "",
      next: explicitNext,
    },
  });

  useEffect(() => {
    const resetTimer = window.setTimeout(() => {
      clearErrors();
      setServerError(urlError ?? null);
    }, 0);

    return () => {
      window.clearTimeout(resetTimer);
      clearErrors();
    };
  }, [pathname, clearErrors, urlError]);

  const onSubmit = (values: LoginInput) => {
    setServerError(null);
    if (!supabaseReady) {
      setServerError(
        "Hệ thống đăng nhập đang được bảo trì hoặc cập nhật kết nối. Vui lòng thử lại sau."
      );
      return;
    }
    startTransition(async () => {
      const result = await loginAction({
        ...values,
        turnstileToken,
        next: explicitNext,
      });
      if (result && !result.ok) {
        setServerError(result.message ?? "Không thể đăng nhập.");
        setTurnstileToken("");
        setTurnstileResetKey((prev) => prev + 1);
      }
    });
  };

  return (
    <div className="min-h-[480px] space-y-6">
      <div className="space-y-1.5 text-center">
        <h1 className="text-2xl font-bold tracking-tight text-[#FAFAFA]">
          Đăng nhập tài khoản
        </h1>
        <p className="text-sm text-zinc-400">
          Đăng nhập bằng tên đăng nhập để quản lý ví &amp; đơn hàng
        </p>
      </div>

      {serverError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{serverError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <label
            htmlFor="login-username"
            className="block text-sm font-medium text-zinc-200"
          >
            Tên đăng nhập
          </label>
          <div className="relative">
            <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              placeholder="Nhập tên đăng nhập (VD: hloi_user01)"
              className="w-full rounded-xl border border-white/[0.1] bg-[#09090B] py-2.5 pl-10 pr-3.5 text-sm text-[#FAFAFA] placeholder:text-zinc-500 focus:border-[#8B5CF6] focus:outline-none focus:ring-1 focus:ring-[#8B5CF6]"
              {...register("username")}
            />
          </div>
          {errors.username && (
            <p className="text-xs text-red-400">{errors.username.message}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="login-password"
              className="block text-sm font-medium text-zinc-200"
            >
              Mật khẩu
            </label>
            <Link
              href="/forgot-password"
              className="text-xs text-[var(--accent-text)] hover:text-white"
            >
              Quên mật khẩu?
            </Link>
          </div>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              className="w-full rounded-xl border border-white/[0.1] bg-[#09090B] py-2.5 pl-10 pr-3.5 text-sm text-[#FAFAFA] placeholder:text-zinc-500 focus:border-[#8B5CF6] focus:outline-none focus:ring-1 focus:ring-[#8B5CF6]"
              {...register("password")}
            />
          </div>
          {errors.password && (
            <p className="text-xs text-red-400">{errors.password.message}</p>
          )}
        </div>

        <TurnstileWidget
          onTokenChange={setTurnstileToken}
          resetKey={turnstileResetKey}
        />

        <button
          type="submit"
          disabled={isPending}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span>{isPending ? "Đang đăng nhập..." : "Đăng nhập"}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>

      <p className="text-center text-sm text-zinc-400">
        Chưa có tài khoản?{" "}
        <Link
          href={registerHref}
          className="font-medium text-[var(--accent-text)] hover:text-white"
        >
          Đăng ký ngay
        </Link>
      </p>
    </div>
  );
}

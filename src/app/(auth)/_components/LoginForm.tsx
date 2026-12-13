"use client";

import "@/lib/validation/zod-config";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, ArrowRight, Lock, ShieldCheck, User } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { loginAction } from "@/app/(auth)/actions";
import { TurnstileWidget } from "@/components/shared/TurnstileWidget";
import { isPublicSupabaseConfigured as isSupabaseConfigured } from "@/lib/supabase/url";
import {
  isNextRouterSignalError,
  isStaleDeploymentActionError,
  tryRecoverFromStaleDeployment,
} from "@/lib/utils/deployment-skew";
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
      try {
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
      } catch (err) {
        if (isNextRouterSignalError(err)) {
          throw err;
        }
        if (isStaleDeploymentActionError(err)) {
          if (tryRecoverFromStaleDeployment()) {
            return;
          }
          setServerError(
            "Hệ thống vừa cập nhật phiên bản mới. Vui lòng bấm Ctrl + Shift + R tải lại trang rồi đăng nhập lại."
          );
          return;
        }
        throw err;
      }
    });
  };

  return (
    <div className="min-h-[480px] space-y-6">
      <div className="space-y-1.5 text-center">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Đăng nhập tài khoản
        </h1>
        <p className="text-sm text-slate-500">
          Đăng nhập bằng tên đăng nhập để quản lý ví &amp; đơn hàng
        </p>
      </div>

      {serverError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-red-500/10 p-3 text-sm text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <label
            htmlFor="login-username"
            className="block text-sm font-medium text-slate-800"
          >
            Tên đăng nhập
          </label>
          <div className="group relative">
            <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 transition-colors group-focus-within:text-[var(--accent-text)]" aria-hidden="true" />
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="Nhập tên đăng nhập (VD: ket_user01)"
              aria-invalid={Boolean(errors.username)}
              aria-describedby={
                errors.username ? "login-username-error" : undefined
              }
              className="vault-surface w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--text-primary)] placeholder:text-slate-500 transition-[border-color,box-shadow,background-color] duration-150 focus:border-[var(--accent-primary)] focus:bg-[var(--bg-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25"
              {...register("username")}
            />
          </div>
          {errors.username && (
            <p id="login-username-error" className="text-xs text-red-700 dark:text-red-400">
              {errors.username.message}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="login-password"
              className="block text-sm font-medium text-slate-800"
            >
              Mật khẩu
            </label>
            <Link
              href="/forgot-password"
              className="text-xs text-[var(--accent-text)] transition-colors hover:text-slate-900"
            >
              Quên mật khẩu?
            </Link>
          </div>
          <div className="group relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 transition-colors group-focus-within:text-[var(--accent-text)]" aria-hidden="true" />
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="••••••••"
              aria-invalid={Boolean(errors.password)}
              aria-describedby={
                errors.password ? "login-password-error" : undefined
              }
              className="vault-surface w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--text-primary)] placeholder:text-slate-500 transition-[border-color,box-shadow,background-color] duration-150 focus:border-[var(--accent-primary)] focus:bg-[var(--bg-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25"
              {...register("password")}
            />
          </div>
          {errors.password && (
            <p id="login-password-error" className="text-xs text-red-700 dark:text-red-400">
              {errors.password.message}
            </p>
          )}
        </div>

        <TurnstileWidget
          onTokenChange={setTurnstileToken}
          resetKey={turnstileResetKey}
        />

        <button
          type="submit"
          disabled={isPending}
          className="group inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-[var(--accent-solid)] px-4 py-2.5 text-sm font-semibold text-white shadow-[inset_0_1px_0_0_rgba(255,255,255,0.18),0_8px_20px_-8px_rgba(0,0,0,0.65)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span>{isPending ? "Đang đăng nhập..." : "Đăng nhập"}</span>
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </button>
      </form>

      <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
        <div className="vault-surface flex items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
          <span>
            {process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()
              ? "Phiên đăng nhập HttpOnly · Xác minh Turnstile bảo mật"
              : "Phiên đăng nhập HttpOnly · Giới hạn số lần thử tự động"}
          </span>
        </div>

        <p className="text-center text-sm text-slate-500">
          Chưa có tài khoản?{" "}
          <Link
            href={registerHref}
            className="font-medium text-[var(--accent-text)] transition-colors hover:text-slate-900"
          >
            Đăng ký ngay
          </Link>
        </p>
      </div>
    </div>
  );
}

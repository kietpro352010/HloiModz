"use client";

import "@/lib/validation/zod-config";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
  User,
} from "lucide-react";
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
  const [showPassword, setShowPassword] = useState(false);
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
      rememberMe: true,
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
        setServerError(
          "Không thể kết nối máy chủ đăng nhập lúc này. Vui lòng thử lại."
        );
      }
    });
  };

  return (
    <div className="space-y-3 sm:min-h-[470px] sm:space-y-5">
      <div
        role="navigation"
        aria-label="Chuyển đổi Đăng nhập và Đăng ký"
        data-testid="auth-mode-switcher"
        className="vault-surface grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-subtle)] p-1"
      >
        <span
          aria-current="page"
          className="inline-flex h-9 items-center justify-center rounded-lg bg-[var(--accent-solid)] text-xs font-semibold text-white shadow-xs sm:text-[13px]"
        >
          Đăng nhập
        </span>
        <Link
          href={registerHref}
          className="inline-flex h-9 items-center justify-center rounded-lg text-xs font-semibold text-slate-600 transition-colors hover:bg-[var(--bg-secondary)] hover:text-slate-900 sm:text-[13px]"
        >
          Đăng ký mới
        </Link>
      </div>

      <div className="space-y-0.5 text-center sm:space-y-1">
        <h1 className="text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
          Đăng nhập tài khoản
        </h1>
        <p className="text-[11.5px] text-slate-500 sm:text-sm">
          Quản lý số dư ví và xem đơn hàng đã mua
        </p>
      </div>

      {serverError && (
        <div
          role="alert"
          className="ket-pop-in flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 sm:text-sm"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-2.5 sm:space-y-4" noValidate>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="login-username"
              className="block text-xs font-semibold text-slate-800 sm:text-sm"
            >
              Tên đăng nhập
            </label>
            <span className="text-[11px] text-slate-500">Không phân biệt HOA/thường</span>
          </div>
          <div className="group relative">
            <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 transition-colors group-focus-within:text-[var(--accent-text)]" aria-hidden="true" />
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              enterKeyHint="next"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="VD: zerox_user01"
              aria-invalid={Boolean(errors.username)}
              aria-describedby={
                errors.username ? "login-username-error" : undefined
              }
              className="vault-surface w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-3.5 text-xs text-[var(--text-primary)] placeholder:text-slate-500 transition-[border-color,box-shadow,background-color] duration-150 focus:border-[var(--accent-primary)] focus:bg-[var(--bg-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25 sm:text-sm"
              {...register("username")}
            />
          </div>
          {errors.username && (
            <p id="login-username-error" className="text-xs text-rose-700 dark:text-rose-400">
              {errors.username.message}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="login-password"
              className="block text-xs font-semibold text-slate-800 sm:text-sm"
            >
              Mật khẩu
            </label>
            <Link
              href="/forgot-password"
              className="inline-flex min-h-8 items-center py-1 text-[11px] font-semibold text-[var(--accent-text)] transition-colors hover:underline sm:text-xs"
            >
              Quên mật khẩu?
            </Link>
          </div>
          <div className="group relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 transition-colors group-focus-within:text-[var(--accent-text)]" aria-hidden="true" />
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              enterKeyHint="done"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="Nhập mật khẩu của bạn"
              aria-invalid={Boolean(errors.password)}
              aria-describedby={
                errors.password ? "login-password-error" : undefined
              }
              className="vault-surface w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-11 text-xs text-[var(--text-primary)] placeholder:text-slate-500 transition-[border-color,box-shadow,background-color] duration-150 focus:border-[var(--accent-primary)] focus:bg-[var(--bg-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25 sm:text-sm"
              {...register("password")}
            />
            <button
              type="button"
              aria-pressed={showPassword}
              aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute top-1/2 right-1.5 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
          {errors.password && (
            <p id="login-password-error" className="text-xs text-rose-700 dark:text-rose-400">
              {errors.password.message}
            </p>
          )}
        </div>

        <label
          htmlFor="login-remember-me"
          className="vault-surface flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs text-slate-700 transition-colors hover:border-[var(--accent-primary)]/40"
        >
          <span className="inline-flex min-w-0 items-center gap-2 font-medium text-[var(--text-primary)]">
            <input
              id="login-remember-me"
              data-testid="login-remember-me"
              type="checkbox"
              defaultChecked
              className="h-4 w-4 shrink-0 rounded border-slate-300 accent-[#1447E6]"
              {...register("rememberMe")}
            />
            <span className="truncate">Ghi nhớ đăng nhập (30 ngày)</span>
          </span>
          <span className="hidden shrink-0 whitespace-nowrap text-[10.5px] font-medium text-slate-500 sm:inline">
            Tự động giữ phiên
          </span>
        </label>

        <TurnstileWidget
          onTokenChange={setTurnstileToken}
          resetKey={turnstileResetKey}
        />

        <button
          type="submit"
          disabled={isPending}
          className="group inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-transparent bg-[var(--accent-solid)] px-4 py-2.5 text-xs font-semibold text-white shadow-[inset_0_1px_0_0_rgba(255,255,255,0.22),0_10px_22px_-10px_rgba(20,71,230,0.65)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
        >
          {isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Đang đăng nhập...</span>
            </>
          ) : (
            <>
              <span>Đăng nhập</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3 sm:space-y-3 sm:pt-4">
        <div className="vault-surface flex items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-[11px] text-slate-600 sm:text-xs">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
          <span>
            {process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()
              ? "Bảo mật tài khoản · Xác minh tự động"
              : "Bảo mật tài khoản · Giới hạn số lần thử tự động"}
          </span>
        </div>

        <p className="text-center text-xs text-slate-500 sm:text-sm">
          Chưa có tài khoản?{" "}
          <Link
            href={registerHref}
            className="font-semibold text-[var(--accent-text)] transition-colors hover:underline"
          >
            Đăng ký ngay
          </Link>
        </p>
      </div>
    </div>
  );
}

"use client";

import "@/lib/validation/zod-config";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  ArrowRight,
  AtSign,
  CheckCircle2,
  KeyRound,
  Lock,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { registerAction } from "@/app/(auth)/actions";
import { dispatchToast } from "@/components/shared/ToastProvider";
import { TurnstileWidget } from "@/components/shared/TurnstileWidget";
import { isPublicSupabaseConfigured as isSupabaseConfigured } from "@/lib/supabase/url";
import {
  isNextRouterSignalError,
  isStaleDeploymentActionError,
  tryRecoverFromStaleDeployment,
} from "@/lib/utils/deployment-skew";
import { sanitizeNextPath } from "@/lib/utils/redirect";
import { registerSchema, type RegisterInput } from "@/lib/validation/auth";

export function RegisterForm() {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const explicitNext = rawNext ? sanitizeNextPath(rawNext, "/account") : undefined;
  const loginHref = explicitNext
    ? `/login?next=${encodeURIComponent(explicitNext)}`
    : "/login";
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [isPending, startTransition] = useTransition();
  const supabaseReady = isSupabaseConfigured();

  const {
    register,
    handleSubmit,
    clearErrors,
    setError,
    formState: { errors },
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      username: "",
      password: "",
      confirmPassword: "",
      recoveryPin: "",
      next: explicitNext,
    },
  });

  useEffect(() => {
    const resetTimer = window.setTimeout(() => {
      clearErrors();
      setServerError(null);
      setSuccessMessage(null);
    }, 0);

    return () => {
      window.clearTimeout(resetTimer);
      clearErrors();
    };
  }, [pathname, clearErrors]);

  const onSubmit = (values: RegisterInput) => {
    setServerError(null);
    setSuccessMessage(null);
    if (!supabaseReady) {
      setServerError(
        "Hệ thống đăng ký đang được bảo trì hoặc cập nhật kết nối. Vui lòng thử lại sau."
      );
      return;
    }
    startTransition(async () => {
      try {
        const result = await registerAction({
          ...values,
          turnstileToken,
          next: explicitNext,
        });
        if (!result) return;
        if (result.ok) {
          const msg =
            result.message ?? "Đăng ký thành công! Bạn có thể đăng nhập ngay.";
          setSuccessMessage(msg);
          dispatchToast({
            title: "Chào mừng bạn đến với KetStore!",
            description: result.redirectTo
              ? "Tài khoản đã sẵn sàng. Đang chuyển đến trang cá nhân..."
              : msg,
            tone: "success",
          });
          setTurnstileToken("");
          setTurnstileResetKey((prev) => prev + 1);
          if (result.redirectTo) {
            const target = result.redirectTo;
            router.replace(target);
            router.refresh();
            window.setTimeout(() => {
              if (window.location.pathname === "/register") {
                window.location.assign(target);
              }
            }, 600);
          }
        } else {
          setServerError(result.message ?? "Không thể hoàn tất đăng ký.");
          if (result.fieldErrors?.username?.[0]) {
            setError("username", { message: result.fieldErrors.username[0] });
          }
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
            "Hệ thống vừa cập nhật phiên bản mới. Vui lòng bấm Ctrl + Shift + R tải lại trang rồi đăng ký lại."
          );
          return;
        }
        throw err;
      }
    });
  };

  return (
    <div className="min-h-[656px] space-y-6">
      <div className="space-y-1.5 text-center">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Tạo tài khoản mới
        </h1>
        <p className="text-sm text-slate-500">
          Chỉ cần Tên đăng nhập duy nhất &amp; mật khẩu để bắt đầu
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

      {successMessage && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-500/10 p-3 text-sm text-emerald-700"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          <span>{successMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <label
            htmlFor="register-username"
            className="block text-sm font-medium text-slate-800"
          >
            Tên đăng nhập
          </label>
          <div className="group relative">
            <AtSign className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 transition-colors group-focus-within:text-[var(--accent-text)]" aria-hidden="true" />
            <input
              id="register-username"
              type="text"
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="VD: ket_user01 (chữ thường, số, _)"
              aria-invalid={Boolean(errors.username)}
              aria-describedby={
                errors.username ? "register-username-error" : undefined
              }
              className="vault-surface w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--text-primary)] placeholder:text-slate-500 transition-[border-color,box-shadow,background-color] duration-150 focus:border-[var(--accent-primary)] focus:bg-[var(--bg-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25"
              {...register("username")}
            />
          </div>
          {errors.username && (
            <p id="register-username-error" className="text-xs text-red-700 dark:text-red-400">
              {errors.username.message}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="register-password"
            className="block text-sm font-medium text-slate-800"
          >
            Mật khẩu
          </label>
          <div className="group relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 transition-colors group-focus-within:text-[var(--accent-text)]" aria-hidden="true" />
            <input
              id="register-password"
              type="password"
              autoComplete="new-password"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="Trên 6 ký tự, gồm ít nhất 1 chữ và 1 số"
              aria-invalid={Boolean(errors.password)}
              aria-describedby={
                errors.password ? "register-password-error" : undefined
              }
              className="vault-surface w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--text-primary)] placeholder:text-slate-500 transition-[border-color,box-shadow,background-color] duration-150 focus:border-[var(--accent-primary)] focus:bg-[var(--bg-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25"
              {...register("password")}
            />
          </div>
          {errors.password && (
            <p id="register-password-error" className="text-xs text-red-700 dark:text-red-400">
              {errors.password.message}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="register-confirm-password"
            className="block text-sm font-medium text-slate-800"
          >
            Xác nhận mật khẩu
          </label>
          <div className="group relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 transition-colors group-focus-within:text-[var(--accent-text)]" aria-hidden="true" />
            <input
              id="register-confirm-password"
              type="password"
              autoComplete="new-password"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="Nhập lại mật khẩu"
              aria-invalid={Boolean(errors.confirmPassword)}
              aria-describedby={
                errors.confirmPassword
                  ? "register-confirm-password-error"
                  : undefined
              }
              className="vault-surface w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--text-primary)] placeholder:text-slate-500 transition-[border-color,box-shadow,background-color] duration-150 focus:border-[var(--accent-primary)] focus:bg-[var(--bg-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25"
              {...register("confirmPassword")}
            />
          </div>
          {errors.confirmPassword && (
            <p
              id="register-confirm-password-error"
              className="text-xs text-red-700 dark:text-red-400"
            >
              {errors.confirmPassword.message}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="register-recovery-pin"
            className="block text-sm font-medium text-slate-800"
          >
            Mã PIN khôi phục 6 số{" "}
            <span className="font-normal text-slate-500">
              (tùy chọn — dùng khi quên mật khẩu)
            </span>
          </label>
          <div className="group relative">
            <KeyRound
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 transition-colors group-focus-within:text-[var(--accent-text)]"
              aria-hidden="true"
            />
            <input
              id="register-recovery-pin"
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="6 chữ số (0–9) hoặc để trống cài sau"
              aria-invalid={Boolean(errors.recoveryPin)}
              aria-describedby={
                errors.recoveryPin ? "register-recovery-pin-error" : undefined
              }
              className="vault-surface w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-3.5 font-mono text-sm tracking-widest text-[var(--text-primary)] placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500 transition-[border-color,box-shadow,background-color] duration-150 focus:border-[var(--accent-primary)] focus:bg-[var(--bg-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25"
              {...register("recoveryPin")}
            />
          </div>
          {errors.recoveryPin && (
            <p
              id="register-recovery-pin-error"
              className="text-xs text-red-700 dark:text-red-400"
            >
              {errors.recoveryPin.message}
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
          <span>{isPending ? "Đang tạo tài khoản..." : "Đăng ký"}</span>
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </button>
      </form>

      <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
        <div className="vault-surface flex items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
          <span>Không yêu cầu email cá nhân · Mật khẩu băm bảo mật</span>
        </div>

        <p className="text-center text-sm text-slate-500">
          Đã có tài khoản?{" "}
          <Link
            href={loginHref}
            className="font-medium text-[var(--accent-text)] transition-colors hover:text-slate-900"
          >
            Đăng nhập
          </Link>
        </p>
      </div>
    </div>
  );
}

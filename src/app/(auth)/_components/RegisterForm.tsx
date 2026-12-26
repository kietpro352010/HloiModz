"use client";

import "@/lib/validation/zod-config";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  ArrowRight,
  AtSign,
  Check,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { registerAction } from "@/app/(auth)/actions";
import { dispatchToast } from "@/components/shared/ToastProvider";
import { TurnstileWidget } from "@/components/shared/TurnstileWidget";
import { USERNAME_REGEX } from "@/lib/auth/username";
import { isPublicSupabaseConfigured as isSupabaseConfigured } from "@/lib/supabase/url";
import {
  isNextRouterSignalError,
  isStaleDeploymentActionError,
  tryRecoverFromStaleDeployment,
} from "@/lib/utils/deployment-skew";
import { sanitizeNextPath } from "@/lib/utils/redirect";
import {
  isWeakCommonPassword,
  registerSchema,
  type RegisterInput,
} from "@/lib/validation/auth";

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
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [pinDetailsOpen, setPinDetailsOpen] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [isPending, startTransition] = useTransition();
  const supabaseReady = isSupabaseConfigured();

  const {
    control,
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

  const watchedUsername = useWatch({ control, name: "username" }) ?? "";
  const watchedPassword = useWatch({ control, name: "password" }) ?? "";
  const watchedConfirm = useWatch({ control, name: "confirmPassword" }) ?? "";
  const watchedPin = useWatch({ control, name: "recoveryPin" }) ?? "";

  const normalizedUsername = watchedUsername.trim().toLowerCase();
  const usernameFormatValid =
    normalizedUsername.length >= 3 &&
    normalizedUsername.length <= 32 &&
    USERNAME_REGEX.test(normalizedUsername);

  const pwHasMinLen = watchedPassword.length >= 7;
  const pwHasLetter = /\p{L}/u.test(watchedPassword);
  const pwHasDigit = /[0-9]/.test(watchedPassword);
  const pwNotCommon = watchedPassword.length > 0 && !isWeakCommonPassword(watchedPassword);
  const pwMeetsAllRules = pwHasMinLen && pwHasLetter && pwHasDigit && pwNotCommon;
  const pwScore =
    watchedPassword.length === 0
      ? 0
      : !pwNotCommon || (!pwHasLetter && !pwHasDigit)
        ? 1
        : pwMeetsAllRules
          ? 3
          : pwHasLetter && pwHasDigit
            ? 2
            : 1;
  const pwStrengthLabel =
    pwScore === 0
      ? ""
      : pwScore === 1
        ? "Chưa đạt"
        : pwScore === 2
          ? "Khá"
          : watchedPassword.length >= 10
            ? "Rất mạnh"
            : "Mạnh";
  const passwordsMatch =
    watchedConfirm.length > 0 && watchedPassword === watchedConfirm;
  const pinDigitsCount = watchedPin.replace(/[^\d]/g, "").length;
  const effectivePinOpen =
    pinDetailsOpen || Boolean(errors.recoveryPin) || pinDigitsCount > 0;
  const [pendingRedirectUrl, setPendingRedirectUrl] = useState<string | null>(
    null
  );

  useEffect(() => {
    if (!pendingRedirectUrl) return;
    const timer = window.setTimeout(() => {
      if (window.location.pathname === "/register") {
        window.location.assign(pendingRedirectUrl);
      }
    }, 600);
    return () => {
      window.clearTimeout(timer);
    };
  }, [pendingRedirectUrl]);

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
            title: "Chào mừng bạn đến với Shop ZeroxHL!",
            description: result.redirectTo
              ? "Tài khoản đã sẵn sàng. Đang chuyển đến trang cá nhân..."
              : msg,
            tone: "success",
          });
          setTurnstileToken("");
          setTurnstileResetKey((prev) => prev + 1);
          if (result.redirectTo) {
            const target = result.redirectTo;
            setPendingRedirectUrl(target);
            router.replace(target);
            router.refresh();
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
        setServerError(
          "Không thể kết nối máy chủ đăng ký lúc này. Vui lòng thử lại."
        );
      }
    });
  };

  return (
    <div className="space-y-3 sm:min-h-[460px] sm:space-y-5">
      <div
        role="navigation"
        aria-label="Chuyển đổi Đăng nhập và Đăng ký"
        data-testid="auth-mode-switcher"
        className="vault-surface grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-subtle)] p-1"
      >
        <Link
          href={loginHref}
          className="inline-flex h-9 items-center justify-center rounded-lg text-xs font-semibold text-slate-600 transition-colors hover:bg-[var(--bg-secondary)] hover:text-slate-900 sm:text-[13px]"
        >
          Đăng nhập
        </Link>
        <span
          aria-current="page"
          className="inline-flex h-9 items-center justify-center rounded-lg bg-[var(--accent-solid)] text-xs font-semibold text-white shadow-xs sm:text-[13px]"
        >
          Đăng ký mới
        </span>
      </div>

      <div className="space-y-0.5 text-center sm:space-y-1">
        <h1 className="text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
          Tạo tài khoản mới
        </h1>
        <p className="text-[11.5px] text-slate-500 sm:text-sm">
          Chỉ 3 ô đơn giản — xong trong 10 giây, tự động giữ phiên 30 ngày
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

      {successMessage && (
        <div
          role="status"
          className="ket-pop-in flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700 sm:text-sm"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>{successMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-2.5 sm:space-y-4" noValidate>
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <label
              htmlFor="register-username"
              className="block text-xs font-semibold text-slate-800 sm:text-sm"
            >
              Tên đăng nhập
            </label>
            <span
              id="register-username-hint"
              className={`text-[11px] font-medium ${
                usernameFormatValid ? "text-emerald-700" : "text-slate-500"
              }`}
            >
              {usernameFormatValid ? "✓ Hợp lệ" : "3–32 ký tự: a-z, 0-9, _"}
            </span>
          </div>
          <div className="group relative">
            <AtSign className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 transition-colors group-focus-within:text-[var(--accent-text)]" aria-hidden="true" />
            <input
              id="register-username"
              type="text"
              autoComplete="username"
              enterKeyHint="next"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="VD: zerox_user01"
              aria-invalid={Boolean(errors.username)}
              aria-describedby={
                errors.username
                  ? "register-username-error register-username-hint"
                  : "register-username-hint"
              }
              className="vault-surface w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-3.5 text-xs text-[var(--text-primary)] placeholder:text-slate-500 transition-[border-color,box-shadow,background-color] duration-150 focus:border-[var(--accent-primary)] focus:bg-[var(--bg-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25 sm:text-sm"
              {...register("username")}
            />
          </div>
          {errors.username && (
            <p id="register-username-error" className="text-xs text-rose-700 dark:text-rose-400">
              {errors.username.message}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="register-password"
              className="block text-xs font-semibold text-slate-800 sm:text-sm"
            >
              Mật khẩu
            </label>
            {pwStrengthLabel ? (
              <span
                className={`text-[11px] font-semibold ${
                  pwScore >= 3
                    ? "text-emerald-700"
                    : pwScore === 2
                      ? "text-amber-700"
                      : "text-rose-700"
                }`}
              >
                Độ mạnh: {pwStrengthLabel}
              </span>
            ) : (
              <span id="register-password-hint" className="text-[11px] text-slate-500">
                Từ 7 ký tự, có chữ và số
              </span>
            )}
          </div>
          <div className="group relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 transition-colors group-focus-within:text-[var(--accent-text)]" aria-hidden="true" />
            <input
              id="register-password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              enterKeyHint="next"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="Trên 6 ký tự, gồm chữ và số"
              aria-invalid={Boolean(errors.password)}
              aria-describedby={
                errors.password
                  ? "register-password-error register-password-rules"
                  : "register-password-rules"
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

          <div
            id="register-password-rules"
            data-testid="password-strength-meter"
            className="space-y-1.5 pt-0.5"
          >
            <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
              {[1, 2, 3].map((step) => {
                const active = pwScore >= step;
                const barTone =
                  !active
                    ? "bg-slate-200"
                    : pwScore >= 3
                      ? "bg-emerald-500"
                      : pwScore === 2
                        ? "bg-amber-500"
                        : "bg-rose-500";
                return (
                  <span
                    key={step}
                    className={`h-1 rounded-full transition-colors duration-200 ${barTone}`}
                  />
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${
                  pwHasMinLen
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-slate-200 bg-[var(--surface-inset)] text-slate-500"
                }`}
              >
                {pwHasMinLen && <Check className="h-2.5 w-2.5" aria-hidden="true" />}
                <span>≥ 7 ký tự</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${
                  pwHasLetter
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-slate-200 bg-[var(--surface-inset)] text-slate-500"
                }`}
              >
                {pwHasLetter && <Check className="h-2.5 w-2.5" aria-hidden="true" />}
                <span>Có chữ cái</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${
                  pwHasDigit
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-slate-200 bg-[var(--surface-inset)] text-slate-500"
                }`}
              >
                {pwHasDigit && <Check className="h-2.5 w-2.5" aria-hidden="true" />}
                <span>Có chữ số</span>
              </span>
            </div>
          </div>

          {errors.password && (
            <p id="register-password-error" className="text-xs text-rose-700 dark:text-rose-400">
              {errors.password.message}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="register-confirm-password"
              className="block text-xs font-semibold text-slate-800 sm:text-sm"
            >
              Xác nhận mật khẩu
            </label>
            {passwordsMatch && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                <Check className="h-3 w-3" aria-hidden="true" />
                <span>Khớp mật khẩu</span>
              </span>
            )}
          </div>
          <div className="group relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 transition-colors group-focus-within:text-[var(--accent-text)]" aria-hidden="true" />
            <input
              id="register-confirm-password"
              type={showConfirmPassword ? "text" : "password"}
              autoComplete="new-password"
              enterKeyHint="next"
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
              className="vault-surface w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-11 text-xs text-[var(--text-primary)] placeholder:text-slate-500 transition-[border-color,box-shadow,background-color] duration-150 focus:border-[var(--accent-primary)] focus:bg-[var(--bg-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25 sm:text-sm"
              {...register("confirmPassword")}
            />
            <button
              type="button"
              aria-pressed={showConfirmPassword}
              aria-label={
                showConfirmPassword
                  ? "Ẩn mật khẩu xác nhận"
                  : "Hiện mật khẩu xác nhận"
              }
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              className="absolute top-1/2 right-1.5 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
            >
              {showConfirmPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
          {errors.confirmPassword && (
            <p
              id="register-confirm-password-error"
              className="text-xs text-rose-700 dark:text-rose-400"
            >
              {errors.confirmPassword.message}
            </p>
          )}
        </div>

        <details
          open={effectivePinOpen}
          data-testid="register-optional-pin-details"
          className="vault-surface rounded-xl border border-[var(--border-subtle)] px-3 py-2.5"
        >
          <summary
            onClick={(e) => {
              e.preventDefault();
              setPinDetailsOpen((prev) => !prev);
            }}
            className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-slate-700 select-none [&::-webkit-details-marker]:hidden"
          >
            <span className="inline-flex items-center gap-2">
              <KeyRound
                className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]"
                aria-hidden="true"
              />
              <span>
                Thêm mã PIN khôi phục 6 số{" "}
                <span className="font-normal text-slate-500">(tùy chọn)</span>
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              <span
                className={`font-mono text-[11px] font-semibold tabular-nums ${
                  pinDigitsCount === 6 ? "text-emerald-700" : "text-slate-500"
                }`}
              >
                {pinDigitsCount}/6 số
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-150 ${
                  effectivePinOpen ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </span>
          </summary>

          <div className="mt-2.5 space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5">
            <label
              htmlFor="register-recovery-pin"
              className="block text-[11px] font-medium text-slate-600"
            >
              Mã PIN 6 chữ số (dùng tự đặt lại mật khẩu khi quên)
            </label>
            <div className="group relative">
              <KeyRound
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 transition-colors group-focus-within:text-[var(--accent-text)]"
                aria-hidden="true"
              />
              <input
                id="register-recovery-pin"
                type={showPin ? "text" : "password"}
                inputMode="numeric"
                enterKeyHint="done"
                pattern="[0-9]*"
                maxLength={6}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="6 chữ số (0–9) dùng khi quên mật khẩu"
                aria-invalid={Boolean(errors.recoveryPin)}
                aria-describedby={
                  errors.recoveryPin
                    ? "register-recovery-pin-error register-recovery-pin-hint"
                    : "register-recovery-pin-hint"
                }
                className="vault-surface w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-11 font-mono text-xs tracking-widest text-[var(--text-primary)] placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500 transition-[border-color,box-shadow,background-color] duration-150 focus:border-[var(--accent-primary)] focus:bg-[var(--bg-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25 sm:text-sm"
                {...register("recoveryPin")}
              />
              <button
                type="button"
                aria-pressed={showPin}
                aria-label={showPin ? "Ẩn mã PIN khôi phục" : "Hiện mã PIN khôi phục"}
                onClick={() => setShowPin((prev) => !prev)}
                className="absolute top-1/2 right-1.5 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
              >
                {showPin ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <p id="register-recovery-pin-hint" className="text-[11px] text-slate-500">
              Có thể bỏ trống và cài đặt sau trong trang Tài khoản.
            </p>
            {errors.recoveryPin && (
              <p
                id="register-recovery-pin-error"
                className="text-xs text-rose-700 dark:text-rose-400"
              >
                {errors.recoveryPin.message}
              </p>
            )}
          </div>
        </details>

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
              <span>Đang tạo tài khoản...</span>
            </>
          ) : (
            <>
              <span>Đăng ký</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
        <div className="vault-surface flex items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-[11px] text-slate-600 sm:text-xs">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
          <span>Tự động giữ phiên 30 ngày · Không cần email cá nhân</span>
        </div>

        <p className="text-center text-xs text-slate-500 sm:text-sm">
          Đã có tài khoản?{" "}
          <Link
            href={loginHref}
            className="font-semibold text-[var(--accent-text)] transition-colors hover:underline"
          >
            Đăng nhập
          </Link>
        </p>
      </div>
    </div>
  );
}

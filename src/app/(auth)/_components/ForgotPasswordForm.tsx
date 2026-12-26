"use client";

import "@/lib/validation/zod-config";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  KeyRound,
  LifeBuoy,
  Lock,
  Mail,
  MessageCircle,
  ShieldCheck,
  Ticket,
  User,
} from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { resetPasswordWithPinAction } from "@/app/(auth)/actions";
import { TurnstileWidget } from "@/components/shared/TurnstileWidget";
import { isPublicSupabaseConfigured as isSupabaseConfigured } from "@/lib/supabase/url";
import {
  isNextRouterSignalError,
  isStaleDeploymentActionError,
  tryRecoverFromStaleDeployment,
} from "@/lib/utils/deployment-skew";
import {
  resetPasswordWithPinSchema,
  type ResetPasswordWithPinInput,
} from "@/lib/validation/auth";

export interface ForgotPasswordFormProps {
  email?: string;
  discordUrl?: string;
  zaloUrl?: string;
  telegramUrl?: string;
  workingHoursStart?: string;
  workingHoursEnd?: string;
}

function getSafeHttpUrl(raw?: string): string | null {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

export function ForgotPasswordForm({
  email = "",
  discordUrl = "",
  zaloUrl = "",
  telegramUrl = "",
  workingHoursStart = "08:00",
  workingHoursEnd = "23:00",
}: ForgotPasswordFormProps) {
  const safeEmail = email.trim();
  const safeZalo = getSafeHttpUrl(zaloUrl);
  const safeDiscord = getSafeHttpUrl(discordUrl);
  const safeTelegram = getSafeHttpUrl(telegramUrl);

  const verifiedExternalChannels = [
    ...(safeZalo ? [{ label: "Nhắn Admin qua Zalo", href: safeZalo }] : []),
    ...(safeDiscord
      ? [{ label: "Nhắn Admin qua Discord", href: safeDiscord }]
      : []),
    ...(safeTelegram
      ? [{ label: "Nhắn Admin qua Telegram", href: safeTelegram }]
      : []),
  ];

  const hasVerifiedDirectChannel =
    verifiedExternalChannels.length > 0 || Boolean(safeEmail);

  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [isPending, startTransition] = useTransition();
  const supabaseReady = isSupabaseConfigured();

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<ResetPasswordWithPinInput>({
    resolver: zodResolver(resetPasswordWithPinSchema),
    defaultValues: {
      username: "",
      recoveryPin: "",
      newPassword: "",
      confirmPassword: "",
    },
  });

  const onSubmit = (values: ResetPasswordWithPinInput) => {
    setServerError(null);
    setSuccessMessage(null);

    if (!supabaseReady) {
      setServerError(
        "Hệ thống đặt lại mật khẩu đang bảo trì hoặc cập nhật kết nối. Vui lòng thử lại sau."
      );
      return;
    }

    startTransition(async () => {
      try {
        const result = await resetPasswordWithPinAction({
          ...values,
          turnstileToken,
        });

        setTurnstileToken("");
        setTurnstileResetKey((prev) => prev + 1);

        if (result.ok) {
          setSuccessMessage(
            result.message ??
              "Đặt lại mật khẩu thành công! Bạn có thể đăng nhập ngay bằng mật khẩu mới."
          );
          reset();
        } else {
          setServerError(
            result.message ?? "Không thể đặt lại mật khẩu. Vui lòng thử lại."
          );
          if (result.fieldErrors) {
            for (const [field, messages] of Object.entries(result.fieldErrors)) {
              const firstMsg = messages[0];
              if (
                firstMsg &&
                (field === "username" ||
                  field === "recoveryPin" ||
                  field === "newPassword" ||
                  field === "confirmPassword")
              ) {
                setError(field, { message: firstMsg });
              }
            }
          }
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
            "Hệ thống vừa cập nhật phiên bản mới. Vui lòng bấm Ctrl + Shift + R tải lại trang rồi thử lại."
          );
          return;
        }
        setServerError(
          "Không thể kết nối máy chủ đặt lại mật khẩu lúc này. Vui lòng thử lại."
        );
      }
    });
  };

  return (
    <div className="space-y-3.5 sm:space-y-6">
      <div className="space-y-1 text-center sm:space-y-1.5">
        <div className="mx-auto mb-1.5 flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15 sm:mb-2 sm:h-11 sm:w-11 sm:rounded-2xl">
          <ShieldCheck
            className="h-4 w-4 text-[var(--accent-text)] sm:h-5 sm:w-5"
            aria-hidden="true"
          />
        </div>
        <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
          Quên mật khẩu
        </h1>
        <p className="text-xs text-slate-500 sm:text-sm">
          Tự động đặt lại mật khẩu bằng{" "}
          <strong className="text-slate-800">Mã PIN khôi phục 6 số</strong> đã
          thiết lập
        </p>
      </div>

      {serverError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-red-500/10 p-3 text-sm text-rose-700"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-red-400"
            aria-hidden="true"
          />
          <span>{serverError}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-500/10 p-3.5 text-sm text-emerald-700"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
              aria-hidden="true"
            />
            <span>{successMessage}</span>
          </div>
          <Link
            href="/login"
            className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500"
          >
            <span>Đăng nhập ngay bằng mật khẩu mới</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-2.5 sm:space-y-4" noValidate>
        <div className="space-y-1.5">
          <label
            htmlFor="forgot-username"
            className="block text-sm font-medium text-slate-800"
          >
            Tên đăng nhập
          </label>
          <div className="group relative">
            <User
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 transition-colors group-focus-within:text-[var(--accent-text)]"
              aria-hidden="true"
            />
            <input
              id="forgot-username"
              type="text"
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={Boolean(errors.username)}
              aria-describedby={
                errors.username ? "forgot-username-error" : undefined
              }
              placeholder="Nhập tên đăng nhập cần khôi phục"
              className="vault-surface w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--text-primary)] placeholder:text-slate-500 transition-[border-color,box-shadow,background-color] duration-150 focus:border-[var(--accent-primary)] focus:bg-[var(--bg-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25"
              {...register("username")}
            />
          </div>
          {errors.username && (
            <p id="forgot-username-error" className="text-xs text-red-700 dark:text-red-400">
              {errors.username.message}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="forgot-recovery-pin"
            className="block text-sm font-medium text-slate-800"
          >
            Mã PIN khôi phục 6 số
          </label>
          <div className="group relative">
            <KeyRound
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 transition-colors group-focus-within:text-[var(--accent-text)]"
              aria-hidden="true"
            />
            <input
              id="forgot-recovery-pin"
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={Boolean(errors.recoveryPin)}
              aria-describedby={
                errors.recoveryPin ? "forgot-recovery-pin-error" : undefined
              }
              placeholder="Nhập đúng 6 chữ số (0–9)"
              className="vault-surface w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-3.5 font-mono text-sm tracking-widest text-[var(--text-primary)] placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500 transition-[border-color,box-shadow,background-color] duration-150 focus:border-[var(--accent-primary)] focus:bg-[var(--bg-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25"
              {...register("recoveryPin")}
            />
          </div>
          {errors.recoveryPin && (
            <p id="forgot-recovery-pin-error" className="text-xs text-red-700 dark:text-red-400">
              {errors.recoveryPin.message}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="forgot-new-password"
            className="block text-sm font-medium text-slate-800"
          >
            Mật khẩu mới
          </label>
          <div className="group relative">
            <Lock
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 transition-colors group-focus-within:text-[var(--accent-text)]"
              aria-hidden="true"
            />
            <input
              id="forgot-new-password"
              type="password"
              autoComplete="new-password"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={Boolean(errors.newPassword)}
              aria-describedby={
                errors.newPassword ? "forgot-new-password-error" : undefined
              }
              placeholder="Trên 6 ký tự, gồm ít nhất 1 chữ và 1 số"
              className="vault-surface w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--text-primary)] placeholder:text-slate-500 transition-[border-color,box-shadow,background-color] duration-150 focus:border-[var(--accent-primary)] focus:bg-[var(--bg-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25"
              {...register("newPassword")}
            />
          </div>
          {errors.newPassword && (
            <p id="forgot-new-password-error" className="text-xs text-red-700 dark:text-red-400">
              {errors.newPassword.message}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="forgot-confirm-password"
            className="block text-sm font-medium text-slate-800"
          >
            Nhập lại mật khẩu mới
          </label>
          <div className="group relative">
            <Lock
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 transition-colors group-focus-within:text-[var(--accent-text)]"
              aria-hidden="true"
            />
            <input
              id="forgot-confirm-password"
              type="password"
              autoComplete="new-password"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={Boolean(errors.confirmPassword)}
              aria-describedby={
                errors.confirmPassword
                  ? "forgot-confirm-password-error"
                  : undefined
              }
              placeholder="Nhập lại mật khẩu mới"
              className="vault-surface w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--text-primary)] placeholder:text-slate-500 transition-[border-color,box-shadow,background-color] duration-150 focus:border-[var(--accent-primary)] focus:bg-[var(--bg-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25"
              {...register("confirmPassword")}
            />
          </div>
          {errors.confirmPassword && (
            <p
              id="forgot-confirm-password-error"
              className="text-xs text-red-700 dark:text-red-400"
            >
              {errors.confirmPassword.message}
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
          <span>
            {isPending
              ? "Đang xác minh & đặt lại..."
              : "Đặt lại mật khẩu bằng Mã PIN"}
          </span>
          <ArrowRight
            className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </button>
      </form>

      <details className="group vault-surface rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] p-4 text-xs leading-relaxed text-slate-600">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-semibold text-slate-800 select-none">
          <span>Chưa cài đặt Mã PIN 6 số? Nhờ Admin cấp lại mật khẩu</span>
          <ChevronDown
            className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>

        <div className="mt-3 space-y-3 border-t border-[var(--border-subtle)] pt-3">
          <p>
            • Nếu bạn vẫn đang đăng nhập trên một thiết bị khác, hãy vào mục{" "}
            <Link
              href="/account#recovery-pin"
              className="font-semibold text-[var(--accent-text)] underline hover:text-slate-900"
            >
              Tài khoản → Mã PIN &amp; Đổi mật khẩu
            </Link>{" "}
            để cập nhật ngay.
          </p>

          {hasVerifiedDirectChannel ? (
            <p>
              • Đối với tài khoản cũ chưa thiết lập Mã PIN, hãy liên hệ Admin
              qua kênh hỗ trợ đã xác minh bên dưới kèm{" "}
              <strong className="text-slate-900">Tên đăng nhập</strong> và mã
              giao dịch gần nhất để đối soát cấp lại mật khẩu.
            </p>
          ) : (
            <p>
              • Đối với tài khoản cũ chưa thiết lập Mã PIN, hãy tạo nhanh một
              tài khoản phụ để gửi{" "}
              <Link
                href="/tickets"
                className="font-semibold text-[var(--accent-text)] underline hover:text-slate-900"
              >
                Ticket cấp lại mật khẩu
              </Link>{" "}
              hoặc xem kênh hỗ trợ mới nhất tại{" "}
              <Link
                href="/support"
                className="font-semibold text-[var(--accent-text)] underline hover:text-slate-900"
              >
                Trung tâm Hỗ trợ
              </Link>
              , kèm <strong className="text-slate-900">Tên đăng nhập cũ</strong>{" "}
              và ảnh/mã giao dịch đối soát.
            </p>
          )}

          <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <Clock
              className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]"
              aria-hidden="true"
            />
            <span>
              Giờ tiếp nhận &amp; xử lý trực tiếp: {workingHoursStart}–
              {workingHoursEnd} (GMT+7)
            </span>
          </p>

          <div className="space-y-2 pt-1">
            {verifiedExternalChannels.map((channel) => (
              <a
                key={channel.href}
                href={channel.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                <span>{channel.label}</span>
                <ExternalLink
                  className="h-3.5 w-3.5 opacity-80"
                  aria-hidden="true"
                />
              </a>
            ))}

            {safeEmail && (
              <a
                href={`mailto:${safeEmail}?subject=${encodeURIComponent("Yêu cầu cấp lại mật khẩu Shop ZeroxHL")}`}
                className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                  verifiedExternalChannels.length > 0
                    ? "border border-[var(--border-subtle)] bg-[var(--bg-primary)] text-slate-800 hover:border-slate-200 hover:text-slate-900"
                    : "bg-[var(--accent-solid)] text-white hover:brightness-110"
                }`}
              >
                <Mail className="h-4 w-4" aria-hidden="true" />
                <span>Gửi Email: {safeEmail}</span>
              </a>
            )}

            {!hasVerifiedDirectChannel && (
              <Link
                href="/tickets"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
              >
                <Ticket className="h-4 w-4" aria-hidden="true" />
                <span>Gửi Ticket xác minh cấp lại mật khẩu</span>
              </Link>
            )}

            <Link
              href="/support"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-2.5 text-sm font-medium text-slate-800 transition hover:border-slate-200 hover:text-slate-900"
            >
              <LifeBuoy
                className="h-4 w-4 text-[var(--accent-text)]"
                aria-hidden="true"
              />
              <span>Xem Trung tâm Hỗ trợ</span>
            </Link>
          </div>
        </div>
      </details>

      <Link
        href="/login"
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-4 py-2.5 text-sm font-medium text-slate-800 transition hover:border-slate-200 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>Quay lại Đăng nhập</span>
      </Link>
    </div>
  );
}

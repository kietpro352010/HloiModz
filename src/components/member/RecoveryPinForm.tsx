"use client";

import "@/lib/validation/zod-config";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { updateRecoveryPinAction } from "@/app/(member)/account/actions";
import {
  updateRecoveryPinSchema,
  type UpdateRecoveryPinInput,
} from "@/lib/validation/auth";

export interface RecoveryPinFormProps {
  hasRecoveryPin: boolean;
  updatedAt?: string | null;
}

function formatUpdatedAt(iso?: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (!Number.isFinite(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(parsed);
}

export function RecoveryPinForm({
  hasRecoveryPin,
  updatedAt = null,
}: RecoveryPinFormProps) {
  const [configured, setConfigured] = useState(hasRecoveryPin);
  const [lastUpdatedIso, setLastUpdatedIso] = useState<string | null>(
    updatedAt
  );
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<UpdateRecoveryPinInput>({
    resolver: zodResolver(updateRecoveryPinSchema),
    defaultValues: {
      currentPassword: "",
      recoveryPin: "",
      confirmRecoveryPin: "",
    },
  });

  const formattedUpdated = formatUpdatedAt(lastUpdatedIso);

  const onSubmit = (values: UpdateRecoveryPinInput) => {
    setServerError(null);
    setSuccessMessage(null);

    startTransition(async () => {
      try {
        const result = await updateRecoveryPinAction(values);
        if (result.ok) {
          setConfigured(true);
          if (result.updatedAt) {
            setLastUpdatedIso(result.updatedAt);
          }
          setSuccessMessage(result.message);
          reset();
        } else {
          setServerError(result.message);
          if (result.fieldErrors) {
            for (const [field, messages] of Object.entries(result.fieldErrors)) {
              const firstMsg = messages[0];
              if (
                firstMsg &&
                (field === "currentPassword" ||
                  field === "recoveryPin" ||
                  field === "confirmRecoveryPin")
              ) {
                setError(field, { message: firstMsg });
              }
            }
          }
        }
      } catch {
        setServerError(
          "Không thể kết nối máy chủ cập nhật Mã PIN. Vui lòng thử lại."
        );
      }
    });
  };

  return (
    <div className="space-y-5">
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs ${
          configured
            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
        }`}
      >
        <div className="flex items-center gap-2 font-medium">
          {configured ? (
            <>
              <ShieldCheck
                className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              <span>Đã thiết lập Mã PIN khôi phục 6 số</span>
            </>
          ) : (
            <>
              <ShieldAlert
                className="h-4 w-4 shrink-0 text-amber-400"
                aria-hidden="true"
              />
              <span>
                Chưa thiết lập Mã PIN khôi phục — khuyến nghị cài đặt ngay để tự
                đặt lại mật khẩu khi quên
              </span>
            </>
          )}
        </div>
        {configured && formattedUpdated && (
          <span className="text-[11px] text-emerald-700/80">
            Cập nhật: {formattedUpdated}
          </span>
        )}
      </div>

      {serverError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-red-500/10 p-3 text-sm text-rose-700"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
            aria-hidden="true"
          />
          <span>{serverError}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-500/10 p-3 text-sm text-emerald-700"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          <span>{successMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <label
            htmlFor="recovery-pin-current-password"
            className="block text-sm font-medium text-slate-800"
          >
            Mật khẩu hiện tại (xác minh chủ tài khoản)
          </label>
          <div className="relative">
            <Lock
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              id="recovery-pin-current-password"
              type="password"
              autoComplete="current-password"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={Boolean(errors.currentPassword)}
              aria-describedby={
                errors.currentPassword
                  ? "recovery-pin-current-password-error"
                  : undefined
              }
              placeholder="Nhập mật khẩu đang đăng nhập"
              className="w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--text-primary)] placeholder:text-slate-500 focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25"
              {...register("currentPassword")}
            />
          </div>
          {errors.currentPassword && (
            <p
              id="recovery-pin-current-password-error"
              role="alert"
              className="text-xs text-rose-700 dark:text-rose-400"
            >
              {errors.currentPassword.message}
            </p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="recovery-pin-new"
              className="block text-sm font-medium text-slate-800"
            >
              {configured
                ? "Mã PIN khôi phục 6 số mới"
                : "Mã PIN khôi phục 6 số"}
            </label>
            <div className="relative">
              <KeyRound
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                aria-hidden="true"
              />
              <input
                id="recovery-pin-new"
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
                  errors.recoveryPin ? "recovery-pin-new-error" : undefined
                }
                placeholder="Gồm đúng 6 chữ số (0–9)"
                className="w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] py-2.5 pl-10 pr-3.5 font-mono text-sm tracking-widest text-[var(--text-primary)] placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500 focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25"
                {...register("recoveryPin")}
              />
            </div>
            {errors.recoveryPin && (
              <p
                id="recovery-pin-new-error"
                role="alert"
                className="text-xs text-rose-700 dark:text-rose-400"
              >
                {errors.recoveryPin.message}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="recovery-pin-confirm"
              className="block text-sm font-medium text-slate-800"
            >
              Nhập lại Mã PIN 6 số
            </label>
            <div className="relative">
              <KeyRound
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                aria-hidden="true"
              />
              <input
                id="recovery-pin-confirm"
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={Boolean(errors.confirmRecoveryPin)}
                aria-describedby={
                  errors.confirmRecoveryPin
                    ? "recovery-pin-confirm-error"
                    : undefined
                }
                placeholder="Nhập lại 6 chữ số"
                className="w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] py-2.5 pl-10 pr-3.5 font-mono text-sm tracking-widest text-[var(--text-primary)] placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500 focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25"
                {...register("confirmRecoveryPin")}
              />
            </div>
            {errors.confirmRecoveryPin && (
              <p
                id="recovery-pin-confirm-error"
                role="alert"
                className="text-xs text-rose-700 dark:text-rose-400"
              >
                {errors.confirmRecoveryPin.message}
              </p>
            )}
          </div>
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <KeyRound className="h-4 w-4" aria-hidden="true" />
          <span>
            {isPending
              ? "Đang lưu Mã PIN..."
              : configured
                ? "Đổi Mã PIN khôi phục 6 số"
                : "Lưu Mã PIN khôi phục 6 số"}
          </span>
        </button>
      </form>
    </div>
  );
}

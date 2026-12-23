"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
} from "lucide-react";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import {
  changePasswordAction,
  type ChangePasswordInput,
} from "@/app/(member)/account/actions";
import { dispatchToast } from "@/components/shared/ToastProvider";
import {
  isNextRouterSignalError,
  isStaleDeploymentActionError,
  tryRecoverFromStaleDeployment,
} from "@/lib/utils/deployment-skew";
import { strongPasswordSchema } from "@/lib/validation/auth";
import { z } from "@/lib/validation/zod-config";

const changePasswordFormSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Vui lòng nhập mật khẩu hiện tại.")
      .max(128, "Mật khẩu tối đa 128 ký tự."),
    newPassword: strongPasswordSchema,
    confirmPassword: z
      .string()
      .min(1, "Vui lòng nhập lại mật khẩu mới.")
      .max(128, "Mật khẩu tối đa 128 ký tự."),
  })
  .refine((data) => data.confirmPassword === data.newPassword, {
    message: "Mật khẩu xác nhận không khớp.",
    path: ["confirmPassword"],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: "Mật khẩu mới phải khác mật khẩu hiện tại.",
    path: ["newPassword"],
  });

export function ChangePasswordForm() {
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isPending, startTransition] = useTransition();

  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    reset,
    formState: { errors },
  } = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordFormSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
  });

  const onSubmit = (values: ChangePasswordInput) => {
    setStatusMessage(null);
    startTransition(async () => {
      try {
        const result = await changePasswordAction(values);

        if (!result.ok) {
          if (result.fieldErrors) {
            for (const fieldName of [
              "currentPassword",
              "newPassword",
              "confirmPassword",
            ] as const) {
              const firstMsg = result.fieldErrors[fieldName]?.[0];
              if (firstMsg) {
                setError(fieldName, { message: firstMsg });
              }
            }
            if (result.fieldErrors.currentPassword?.[0]) {
              setFocus("currentPassword");
            }
          }
          setStatusMessage({ type: "error", text: result.message });
          dispatchToast({
            title: "Không thể đổi mật khẩu",
            description: result.message,
            tone: "error",
          });
          return;
        }

        reset({
          currentPassword: "",
          newPassword: "",
          confirmPassword: "",
        });
        setShowCurrent(false);
        setShowNew(false);
        setShowConfirm(false);
        setStatusMessage({ type: "success", text: result.message });
        dispatchToast({
          title: "Đổi mật khẩu thành công",
          description: result.message,
          tone: "success",
        });
      } catch (err) {
        if (isNextRouterSignalError(err)) {
          throw err;
        }
        if (isStaleDeploymentActionError(err) && tryRecoverFromStaleDeployment()) {
          return;
        }
        const fallbackMsg =
          "Không thể kết nối máy chủ đổi mật khẩu. Vui lòng thử lại.";
        setStatusMessage({ type: "error", text: fallbackMsg });
        dispatchToast({
          title: "Lỗi đổi mật khẩu",
          description: fallbackMsg,
          tone: "error",
        });
      }
    });
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {statusMessage && (
        <div
          role={statusMessage.type === "error" ? "alert" : "status"}
          className={`flex items-start gap-2.5 rounded-xl border p-3 text-sm ${
            statusMessage.type === "error"
              ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          }`}
        >
          {statusMessage.type === "error" ? (
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
              aria-hidden="true"
            />
          ) : (
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      <div className="space-y-1.5">
        <label
          htmlFor="account-current-password"
          className="block text-sm font-medium text-slate-800"
        >
          Mật khẩu hiện tại
        </label>
        <div className="relative">
          <Lock
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500"
            aria-hidden="true"
          />
          <input
            id="account-current-password"
            type={showCurrent ? "text" : "password"}
            autoComplete="current-password"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={128}
            aria-invalid={Boolean(errors.currentPassword)}
            aria-describedby={
              errors.currentPassword
                ? "account-current-password-error"
                : undefined
            }
            placeholder="Nhập mật khẩu đang sử dụng"
            className={`w-full rounded-xl border bg-[var(--bg-primary)] py-2.5 pr-11 pl-10 text-sm text-[var(--text-primary)] placeholder:text-slate-500 focus:outline-none focus:ring-1 ${
              errors.currentPassword
                ? "border-red-500/70 focus:border-red-400 focus:ring-red-500/30"
                : "border-slate-200 focus:border-[var(--accent-primary)] focus:ring-[var(--accent-primary)]"
            }`}
            {...register("currentPassword")}
          />
          <button
            type="button"
            onClick={() => setShowCurrent((prev) => !prev)}
            aria-label={
              showCurrent ? "Ẩn mật khẩu hiện tại" : "Hiện mật khẩu hiện tại"
            }
            aria-pressed={showCurrent}
            className="absolute top-1/2 right-1 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100/80 hover:text-slate-800 sm:right-1.5 sm:h-9 sm:w-9"
          >
            {showCurrent ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
        {errors.currentPassword && (
          <p
            id="account-current-password-error"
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
            htmlFor="account-new-password"
            className="block text-sm font-medium text-slate-800"
          >
            Mật khẩu mới
          </label>
          <div className="relative">
            <KeyRound
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              id="account-new-password"
              type={showNew ? "text" : "password"}
              autoComplete="new-password"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={128}
              aria-invalid={Boolean(errors.newPassword)}
              aria-describedby={
                errors.newPassword ? "account-new-password-error" : undefined
              }
              placeholder="Trên 6 ký tự, có ít nhất 1 chữ và 1 số"
              className={`w-full rounded-xl border bg-[var(--bg-primary)] py-2.5 pr-11 pl-10 text-sm text-[var(--text-primary)] placeholder:text-slate-500 focus:outline-none focus:ring-1 ${
                errors.newPassword
                  ? "border-red-500/70 focus:border-red-400 focus:ring-red-500/30"
                  : "border-slate-200 focus:border-[var(--accent-primary)] focus:ring-[var(--accent-primary)]"
              }`}
              {...register("newPassword")}
            />
            <button
              type="button"
              onClick={() => setShowNew((prev) => !prev)}
              aria-label={showNew ? "Ẩn mật khẩu mới" : "Hiện mật khẩu mới"}
              aria-pressed={showNew}
              className="absolute top-1/2 right-1 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100/80 hover:text-slate-800 sm:right-1.5 sm:h-9 sm:w-9"
            >
              {showNew ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
          {errors.newPassword && (
            <p
              id="account-new-password-error"
              role="alert"
              className="text-xs text-rose-700 dark:text-rose-400"
            >
              {errors.newPassword.message}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="account-confirm-password"
            className="block text-sm font-medium text-slate-800"
          >
            Nhập lại mật khẩu mới
          </label>
          <div className="relative">
            <KeyRound
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              id="account-confirm-password"
              type={showConfirm ? "text" : "password"}
              autoComplete="new-password"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={128}
              aria-invalid={Boolean(errors.confirmPassword)}
              aria-describedby={
                errors.confirmPassword
                  ? "account-confirm-password-error"
                  : undefined
              }
              placeholder="Nhập lại mật khẩu mới"
              className={`w-full rounded-xl border bg-[var(--bg-primary)] py-2.5 pr-11 pl-10 text-sm text-[var(--text-primary)] placeholder:text-slate-500 focus:outline-none focus:ring-1 ${
                errors.confirmPassword
                  ? "border-red-500/70 focus:border-red-400 focus:ring-red-500/30"
                  : "border-slate-200 focus:border-[var(--accent-primary)] focus:ring-[var(--accent-primary)]"
              }`}
              {...register("confirmPassword")}
            />
            <button
              type="button"
              onClick={() => setShowConfirm((prev) => !prev)}
              aria-label={
                showConfirm
                  ? "Ẩn mật khẩu xác nhận"
                  : "Hiện mật khẩu xác nhận"
              }
              aria-pressed={showConfirm}
              className="absolute top-1/2 right-1 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100/80 hover:text-slate-800 sm:right-1.5 sm:h-9 sm:w-9"
            >
              {showConfirm ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
          {errors.confirmPassword && (
            <p
              id="account-confirm-password-error"
              role="alert"
              className="text-xs text-rose-700 dark:text-rose-400"
            >
              {errors.confirmPassword.message}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center justify-end pt-1">
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent-solid,var(--accent-primary))] px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Đang cập nhật...</span>
            </>
          ) : (
            <>
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>Đổi mật khẩu</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}

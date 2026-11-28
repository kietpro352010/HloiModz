"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, ArrowRight, CheckCircle2, KeyRound, Lock } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { resetPasswordAction } from "@/app/(auth)/actions";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import {
  resetPasswordSchema,
  type ResetPasswordInput,
} from "@/lib/validation/auth";

export function ResetPasswordForm() {
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const supabaseReady = isSupabaseConfigured();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      password: "",
      confirmPassword: "",
    },
  });

  const onSubmit = (values: ResetPasswordInput) => {
    setServerError(null);
    setSuccessMessage(null);
    startTransition(async () => {
      const result = await resetPasswordAction(values);
      if (result.ok) {
        setSuccessMessage(
          result.message ?? "Đặt lại mật khẩu thành công."
        );
      } else {
        setServerError(result.message ?? "Không thể đặt lại mật khẩu.");
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1.5 text-center">
        <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl border border-[#A855F7]/30 bg-[#A855F7]/15">
          <KeyRound className="h-5 w-5 text-[#A855F7]" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
          Đặt lại mật khẩu
        </h1>
        <p className="text-sm text-slate-400">
          Nhập mật khẩu mới cho tài khoản HLoi Mods của bạn
        </p>
      </div>

      {!supabaseReady && (
        <div
          data-testid="supabase-unconfigured"
          className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <span>Chưa cấu hình Supabase Auth</span>
        </div>
      )}

      {serverError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{serverError}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <span>{successMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <label
            htmlFor="reset-password"
            className="block text-sm font-medium text-slate-200"
          >
            Mật khẩu mới
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="reset-password"
              type="password"
              autoComplete="new-password"
              placeholder="Tối thiểu 8 ký tự"
              className="w-full rounded-xl border border-white/10 bg-[#06060A] py-2.5 pl-10 pr-3.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#A855F7] focus:outline-none focus:ring-1 focus:ring-[#A855F7]"
              {...register("password")}
            />
          </div>
          {errors.password && (
            <p className="text-xs text-red-400">{errors.password.message}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="reset-confirm-password"
            className="block text-sm font-medium text-slate-200"
          >
            Xác nhận mật khẩu mới
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="reset-confirm-password"
              type="password"
              autoComplete="new-password"
              placeholder="Nhập lại mật khẩu mới"
              className="w-full rounded-xl border border-white/10 bg-[#06060A] py-2.5 pl-10 pr-3.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#A855F7] focus:outline-none focus:ring-1 focus:ring-[#A855F7]"
              {...register("confirmPassword")}
            />
          </div>
          {errors.confirmPassword && (
            <p className="text-xs text-red-400">
              {errors.confirmPassword.message}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#A855F7] to-[#3B82F6] px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span>{isPending ? "Đang cập nhật..." : "Cập nhật mật khẩu"}</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </form>

      <p className="text-center text-sm text-slate-400">
        <Link
          href="/login"
          className="font-medium text-[#A855F7] hover:text-[#c084fc]"
        >
          Quay lại đăng nhập
        </Link>
      </p>
    </div>
  );
}

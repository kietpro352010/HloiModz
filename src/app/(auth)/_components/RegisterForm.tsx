"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  ArrowRight,
  AtSign,
  CheckCircle2,
  Lock,
  User,
} from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { registerAction } from "@/app/(auth)/actions";
import { TurnstileWidget } from "@/components/shared/TurnstileWidget";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { registerSchema, type RegisterInput } from "@/lib/validation/auth";

export function RegisterForm() {
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [isPending, startTransition] = useTransition();
  const supabaseReady = isSupabaseConfigured();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      username: "",
      fullName: "",
      password: "",
      confirmPassword: "",
    },
  });

  const onSubmit = (values: RegisterInput) => {
    setServerError(null);
    setSuccessMessage(null);
    startTransition(async () => {
      const result = await registerAction({
        ...values,
        turnstileToken,
      });
      if (!result) return;
      if (result.ok) {
        setSuccessMessage(
          result.message ?? "Đăng ký thành công! Bạn có thể đăng nhập ngay."
        );
      } else {
        setServerError(result.message ?? "Không thể hoàn tất đăng ký.");
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1.5 text-center">
        <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
          Tạo tài khoản mới
        </h1>
        <p className="text-sm text-slate-400">
          Chỉ cần Tên đăng nhập duy nhất &amp; mật khẩu — không cần Gmail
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
            htmlFor="register-username"
            className="block text-sm font-medium text-slate-200"
          >
            Tên đăng nhập
          </label>
          <div className="relative">
            <AtSign className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="register-username"
              type="text"
              autoComplete="username"
              placeholder="VD: hloi_user01 (chữ thường, số, _)"
              className="w-full rounded-xl border border-white/10 bg-[#06060A] py-2.5 pl-10 pr-3.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#A855F7] focus:outline-none focus:ring-1 focus:ring-[#A855F7]"
              {...register("username")}
            />
          </div>
          {errors.username && (
            <p className="text-xs text-red-400">{errors.username.message}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="register-fullname"
            className="block text-sm font-medium text-slate-200"
          >
            Tên hiển thị (tùy chọn)
          </label>
          <div className="relative">
            <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="register-fullname"
              type="text"
              autoComplete="name"
              placeholder="Bỏ trống sẽ lấy theo tên đăng nhập"
              className="w-full rounded-xl border border-white/10 bg-[#06060A] py-2.5 pl-10 pr-3.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#A855F7] focus:outline-none focus:ring-1 focus:ring-[#A855F7]"
              {...register("fullName")}
            />
          </div>
          {errors.fullName && (
            <p className="text-xs text-red-400">{errors.fullName.message}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="register-password"
            className="block text-sm font-medium text-slate-200"
          >
            Mật khẩu
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="register-password"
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
            htmlFor="register-confirm-password"
            className="block text-sm font-medium text-slate-200"
          >
            Xác nhận mật khẩu
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="register-confirm-password"
              type="password"
              autoComplete="new-password"
              placeholder="Nhập lại mật khẩu"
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

        <TurnstileWidget onTokenChange={setTurnstileToken} />

        <button
          type="submit"
          disabled={isPending}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#A855F7] to-[#3B82F6] px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span>{isPending ? "Đang tạo tài khoản..." : "Đăng ký"}</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </form>

      <p className="text-center text-sm text-slate-400">
        Đã có tài khoản?{" "}
        <Link
          href="/login"
          className="font-medium text-[#A855F7] hover:text-[#c084fc]"
        >
          Đăng nhập
        </Link>
      </p>
    </div>
  );
}

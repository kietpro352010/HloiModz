"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, CheckCircle2, Image as ImageIcon, Save, User } from "lucide-react";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { updateProfileAction } from "@/app/(member)/account/actions";
import {
  profileUpdateSchema,
  type ProfileUpdateInput,
  type ProfileUpdateOutput,
} from "@/lib/validation/payment";

interface AccountProfileFormProps {
  initialFullName: string;
  initialAvatarUrl: string | null;
}

export function AccountProfileForm({
  initialFullName,
  initialAvatarUrl,
}: AccountProfileFormProps) {
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
    reset,
  } = useForm<ProfileUpdateInput, unknown, ProfileUpdateOutput>({
    resolver: zodResolver(profileUpdateSchema),
    defaultValues: {
      full_name: initialFullName,
      avatar_url: initialAvatarUrl ?? "",
    },
  });

  const onSubmit = (values: ProfileUpdateOutput) => {
    setStatusMessage(null);
    startTransition(async () => {
      try {
        const result = await updateProfileAction({
          full_name: values.full_name,
          avatar_url: values.avatar_url,
        });

        if (!result.ok) {
          setStatusMessage({ type: "error", text: result.message });
          return;
        }

        reset({
          full_name: result.profile?.full_name ?? values.full_name,
          avatar_url: result.profile?.avatar_url ?? "",
        });
        setStatusMessage({ type: "success", text: result.message });
      } catch {
        setStatusMessage({
          type: "error",
          text: "Không thể kết nối máy chủ cập nhật hồ sơ. Vui lòng thử lại.",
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
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      <div className="space-y-1.5">
        <label
          htmlFor="account-full-name"
          className="block text-sm font-medium text-slate-800"
        >
          Họ và tên
        </label>
        <div className="relative">
          <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            id="account-full-name"
            type="text"
            maxLength={100}
            placeholder="Nguyễn Văn A"
            className="w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--text-primary)] placeholder:text-slate-500 focus:border-[var(--accent-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)]"
            {...register("full_name")}
          />
        </div>
        {errors.full_name && (
          <p className="text-xs text-rose-700 dark:text-rose-400">{errors.full_name.message}</p>
        )}
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="account-avatar-url"
          className="block text-sm font-medium text-slate-800"
        >
          URL ảnh đại diện (tùy chọn, HTTPS)
        </label>
        <div className="relative">
          <ImageIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            id="account-avatar-url"
            type="url"
            maxLength={500}
            placeholder="https://example.com/avatar.png"
            className="w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--text-primary)] placeholder:text-slate-500 focus:border-[var(--accent-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)]"
            {...register("avatar_url")}
          />
        </div>
        {errors.avatar_url && (
          <p className="text-xs text-rose-700 dark:text-rose-400">{errors.avatar_url.message}</p>
        )}
        <p className="text-xs text-slate-500">
          Để trống nếu muốn dùng ảnh đại diện mặc định.
        </p>
      </div>

      <div className="flex items-center justify-end pt-1">
        <button
          type="submit"
          disabled={isPending || !isDirty}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent-solid,var(--accent-primary))] px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          <span>{isPending ? "Đang lưu..." : "Lưu thay đổi"}</span>
        </button>
      </div>
    </form>
  );
}

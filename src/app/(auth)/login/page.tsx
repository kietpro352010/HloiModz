import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "../_components/LoginForm";

export const metadata: Metadata = {
  title: "Đăng nhập",
  description: "Đăng nhập tài khoản Shop ZeroxHL để nạp ví và mua sản phẩm.",
};

function LoginFormSkeleton() {
  return (
    <div
      role="status"
      aria-label="Đang tải biểu mẫu đăng nhập..."
      className="flex min-h-[480px] flex-col justify-between space-y-6"
    >
      <span className="visually-hidden">Đang tải biểu mẫu đăng nhập...</span>
      <div className="space-y-2 text-center">
        <div className="mx-auto h-7 w-52 animate-pulse rounded-lg bg-slate-100/80" />
        <div className="mx-auto h-4 w-72 max-w-full animate-pulse rounded-md bg-slate-100/80" />
      </div>

      <div className="space-y-4">
        <div className="space-y-1.5">
          <div className="h-4 w-28 animate-pulse rounded bg-slate-100/80" />
          <div className="vault-surface h-10 w-full animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)]" />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <div className="h-4 w-20 animate-pulse rounded bg-slate-100/80" />
            <div className="h-3.5 w-24 animate-pulse rounded bg-slate-100/80" />
          </div>
          <div className="vault-surface h-10 w-full animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)]" />
        </div>
        <div className="vault-surface h-16 w-full animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)]/70" />
        <div className="h-11 w-full animate-pulse rounded-xl bg-[var(--accent-solid)]/40" />
      </div>

      <div className="mx-auto h-4 w-48 animate-pulse rounded bg-slate-100/80" />
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginFormSkeleton />}>
      <LoginForm />
    </Suspense>
  );
}

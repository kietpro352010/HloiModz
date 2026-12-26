import type { Metadata } from "next";
import { Suspense } from "react";
import { RegisterForm } from "../_components/RegisterForm";

export const metadata: Metadata = {
  title: "Đăng ký",
  description:
    "Tạo tài khoản Shop ZeroxHL để nạp ví VietQR, đặt mua sản phẩm và theo dõi đơn hàng.",
};

function RegisterFormSkeleton() {
  return (
    <div
      role="status"
      aria-label="Đang tải biểu mẫu đăng ký..."
      className="flex min-h-[656px] flex-col justify-between space-y-6"
    >
      <span className="visually-hidden">Đang tải biểu mẫu đăng ký...</span>
      <div className="space-y-2 text-center">
        <div className="mx-auto h-7 w-48 animate-pulse rounded-lg bg-slate-100/80" />
        <div className="mx-auto h-4 w-72 max-w-full animate-pulse rounded-md bg-slate-100/80" />
      </div>

      <div className="space-y-4">
        {[1, 2, 3, 4].map((idx) => (
          <div key={idx} className="space-y-1.5">
            <div className="h-4 w-32 animate-pulse rounded bg-slate-100/80" />
            <div className="vault-surface h-10 w-full animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)]" />
          </div>
        ))}
        <div className="vault-surface h-16 w-full animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)]/60" />
        <div className="h-11 w-full animate-pulse rounded-xl bg-[var(--accent-solid)]/40" />
      </div>

      <div className="mx-auto h-4 w-44 animate-pulse rounded bg-slate-100/80" />
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<RegisterFormSkeleton />}>
      <RegisterForm />
    </Suspense>
  );
}

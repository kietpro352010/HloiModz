import { ShieldAlert } from "lucide-react";
import Link from "next/link";

export default function ForbiddenPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-dvh items-center justify-center bg-[var(--bg-primary)] px-6 py-16 text-[var(--text-primary)] outline-none"
    >
      <div
        role="alert"
        className="w-full max-w-md space-y-5 rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-[0_12px_32px_-12px_rgba(15,23,42,0.12)]"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-200 bg-red-500/10">
          <ShieldAlert className="h-6 w-6 text-red-400" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-widest text-red-400">
            403 · Forbidden
          </p>
          <h1 className="text-xl font-bold text-[var(--text-primary)]">
            Không có quyền truy cập
          </h1>
          <p className="text-sm text-slate-600">
            Khu vực quản trị chỉ dành cho nhân viên được cấp quyền và quản trị viên.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/account"
            className="inline-flex min-h-10 items-center rounded-lg border border-slate-200 bg-[var(--bg-primary)] px-4 py-2 text-xs font-medium text-slate-800 transition hover:border-slate-200"
          >
            Về tài khoản
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-10 items-center rounded-lg bg-[var(--accent-solid,#193CB8)] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110"
          >
            Về trang chủ
          </Link>
        </div>
      </div>
    </main>
  );
}

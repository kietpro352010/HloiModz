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
        className="w-full max-w-md space-y-5 rounded-2xl border border-red-500/30 bg-[var(--bg-secondary)] p-8 text-center shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06),0_16px_36px_-18px_rgba(0,0,0,0.75)]"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-red-500/30 bg-red-500/10">
          <ShieldAlert className="h-6 w-6 text-red-400" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-widest text-red-400">
            403 · Forbidden
          </p>
          <h1 className="text-xl font-bold text-[var(--text-primary)]">
            Không có quyền truy cập
          </h1>
          <p className="text-sm text-zinc-300">
            Khu vực quản trị chỉ dành cho nhân viên được cấp quyền và quản trị viên.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/account"
            className="inline-flex min-h-10 items-center rounded-lg border border-white/10 bg-[var(--bg-primary)] px-4 py-2 text-xs font-medium text-zinc-200 transition hover:border-white/25"
          >
            Về tài khoản
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-10 items-center rounded-lg bg-[var(--accent-solid,#7C3AED)] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110"
          >
            Về trang chủ
          </Link>
        </div>
      </div>
    </main>
  );
}

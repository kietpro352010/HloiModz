import { Compass, Home, Store } from "lucide-react";
import Link from "next/link";

export default function NotFound() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-dvh flex-col items-center justify-center bg-[var(--bg-primary)] px-6 py-16 text-center text-[var(--text-primary)] outline-none"
    >
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-8 shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15">
          <Compass
            className="h-7 w-7 text-[var(--accent-primary)]"
            aria-hidden="true"
          />
        </div>
        <div className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--accent-text)]">
            404 · Không tìm thấy trang
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Trang này không tồn tại
          </h1>
          <p className="text-sm text-slate-500">
            Liên kết bạn truy cập có thể đã thay đổi hoặc không còn khả dụng.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent-solid)] px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 active:scale-[0.98]"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>Trang chủ</span>
          </Link>
          <Link
            href="/store"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-4 py-2.5 text-sm font-medium text-slate-800 transition hover:border-slate-200"
          >
            <Store className="h-4 w-4" aria-hidden="true" />
            <span>Cửa hàng</span>
          </Link>
        </div>
      </div>
    </main>
  );
}

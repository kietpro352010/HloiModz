import { Compass, Home, Store } from "lucide-react";
import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main-content" className="flex min-h-screen flex-col items-center justify-center bg-[#09090B] px-6 py-16 text-center text-[#FAFAFA]">
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-white/[0.08] bg-[#121217] p-8 shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--accent-primary,#8B5CF6)]/30 bg-[var(--accent-primary,#8B5CF6)]/15">
          <Compass className="h-7 w-7 text-[var(--accent-primary,#8B5CF6)]" />
        </div>
        <div className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--accent-primary,#8B5CF6)]">
            404 · Không tìm thấy trang
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[#FAFAFA]">
            Trang này không tồn tại
          </h1>
          <p className="text-sm text-zinc-400">
            Liên kết bạn truy cập có thể đã thay đổi hoặc không còn khả dụng.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-primary,#8B5CF6)] px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 active:scale-[0.98]"
          >
            <Home className="h-4 w-4" />
            <span>Trang chủ</span>
          </Link>
          <Link
            href="/store"
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#09090B] px-4 py-2.5 text-sm font-medium text-zinc-200 transition hover:border-white/25"
          >
            <Store className="h-4 w-4" />
            <span>Cửa hàng</span>
          </Link>
        </div>
      </div>
    </main>
  );
}

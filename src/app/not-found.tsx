import { Compass, Home, Store } from "lucide-react";
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#06060A] px-6 py-16 text-center text-[#F8FAFC]">
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-white/10 bg-[#0F0B1A] p-8 shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#A855F7]/30 bg-[#A855F7]/15">
          <Compass className="h-7 w-7 text-[#A855F7]" />
        </div>
        <div className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-widest text-[#A855F7]">
            404 · Không tìm thấy trang
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
            Trang này không tồn tại
          </h1>
          <p className="text-sm text-slate-400">
            Liên kết bạn truy cập có thể đã thay đổi hoặc không còn khả dụng.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#A855F7] to-[#3B82F6] px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-95"
          >
            <Home className="h-4 w-4" />
            <span>Trang chủ</span>
          </Link>
          <Link
            href="/store"
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#06060A] px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-white/25"
          >
            <Store className="h-4 w-4" />
            <span>Cửa hàng</span>
          </Link>
        </div>
      </div>
    </main>
  );
}

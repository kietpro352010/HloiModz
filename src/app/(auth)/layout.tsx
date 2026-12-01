import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-[#09090B] px-4 py-12 text-[#FAFAFA]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(139,92,246,0.10),transparent_52%)]"
      />
      <div className="relative z-10 w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-[#121217] px-4 py-1.5 text-sm font-semibold tracking-wide text-[#FAFAFA] transition hover:border-[#8B5CF6]/50"
          >
            <ShieldCheck className="h-4 w-4 text-[#8B5CF6]" />
            <span>HLoi Mods</span>
          </Link>
        </div>

        <main
          id="main-content"
          tabIndex={-1}
          className="rounded-2xl border border-white/[0.08] bg-[#121217] p-6 shadow-2xl shadow-black/50 outline-none sm:p-8"
        >
          {children}
        </main>

        <p className="text-center text-xs text-zinc-400">
          Kết nối bảo mật · Mã hóa thông tin tài khoản ·{" "}
          <Link href="/" className="text-zinc-200 underline-offset-4 hover:underline">
            Về trang chủ
          </Link>
        </p>
      </div>
    </div>
  );
}

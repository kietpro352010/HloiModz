import Link from "next/link";
import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#06060A] px-4 py-12 text-[#F8FAFC]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(168,85,247,0.16),transparent_50%),radial-gradient(circle_at_bottom_right,rgba(59,130,246,0.12),transparent_45%)]"
      />
      <div className="relative z-10 w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#0F0B1A] px-4 py-1.5 text-sm font-semibold tracking-wide text-[#F8FAFC] transition hover:border-[#A855F7]/50"
          >
            <ShieldCheck className="h-4 w-4 text-[#A855F7]" />
            <span>HLoi Mods</span>
          </Link>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0F0B1A]/90 p-6 shadow-2xl shadow-black/50 backdrop-blur-sm sm:p-8">
          {children}
        </div>

        <p className="text-center text-xs text-slate-400">
          Bảo vệ bởi Cloudflare Turnstile &amp; Supabase Auth ·{" "}
          <Link href="/" className="text-slate-300 underline-offset-4 hover:underline">
            Về trang chủ
          </Link>
        </p>
      </div>
    </div>
  );
}

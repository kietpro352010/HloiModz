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
    <div className="commercial-grid-bg relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-[var(--bg-primary)] px-4 py-12 text-[var(--text-primary)]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(ellipse 68% 44% at 50% 0%, color-mix(in srgb, var(--accent-primary) 16%, transparent), transparent 72%), radial-gradient(circle at 82% 18%, color-mix(in srgb, var(--accent-secondary) 10%, transparent), transparent 55%)",
        }}
      />
      <div className="relative z-10 w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/90 px-4 py-1.5 text-sm font-semibold tracking-wide text-[var(--text-primary)] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)] backdrop-blur-md transition hover:border-[var(--border-specular)]"
          >
            <ShieldCheck className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
            <span>KetStore</span>
          </Link>
        </div>

        <main
          id="main-content"
          tabIndex={-1}
          className="vault-card relative overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/92 p-6 outline-none backdrop-blur-xl sm:p-8"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-[var(--accent-primary)]/45 to-transparent"
          />
          {children}
        </main>

        <p className="text-center text-xs text-slate-500">
          Kết nối bảo mật · Mã hóa thông tin tài khoản ·{" "}
          <Link href="/" className="text-slate-800 underline-offset-4 transition-colors hover:text-slate-900 hover:underline">
            Về trang chủ
          </Link>
        </p>
      </div>
    </div>
  );
}

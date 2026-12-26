import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeToggleButton } from "@/components/shared/ThemeToggleButton";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="commercial-grid-bg relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-transparent px-3 pt-13 pb-4 text-[var(--text-primary)] sm:px-4 sm:py-11">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(ellipse 72% 46% at 50% -4%, color-mix(in srgb, var(--accent-primary) 18%, transparent), transparent 72%), radial-gradient(circle at 84% 16%, color-mix(in srgb, var(--accent-secondary) 12%, transparent), transparent 54%)",
        }}
      />

      <div className="absolute top-3.5 left-3.5 z-20 sm:top-4 sm:left-4">
        <Link
          href="/"
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-[var(--bg-secondary)] px-3 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Trang chủ</span>
        </Link>
      </div>

      <div className="absolute top-3.5 right-3.5 z-20 sm:top-4 sm:right-4">
        <ThemeToggleButton />
      </div>

      <div className="relative z-10 w-full max-w-[440px] space-y-2.5 sm:space-y-5">
        <div className="flex flex-col items-center gap-1.5 text-center sm:gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full border-[1.5px] border-slate-900/75 bg-[var(--bg-secondary)] px-3.5 py-1.5 text-xs font-bold tracking-wide text-[var(--text-primary)] shadow-xs transition hover:border-[var(--accent-primary)] dark:border dark:border-[#243047] sm:text-sm"
          >
            <span className="relative flex h-6 w-6 shrink-0 overflow-hidden rounded-full border border-purple-500/40 bg-slate-950">
              <Image
                src="/images/brand/zeroxhl-logo.webp"
                alt="Shop ZeroxHL"
                fill
                sizes="24px"
                className="object-cover"
              />
            </span>
            <span>Shop ZeroxHL</span>
          </Link>
        </div>

        <main
          id="main-content"
          tabIndex={-1}
          className="vault-card ket-fade-up relative overflow-hidden rounded-2xl p-3.5 outline-none sm:p-7"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-8 top-0 h-[2px] bg-gradient-to-r from-transparent via-[var(--accent-primary)]/65 to-transparent"
          />
          {children}
        </main>

        <p className="text-center text-[11px] text-slate-500 sm:text-xs">
          Đăng nhập an toàn · Lưu phiên tiện lợi ·{" "}
          <Link href="/" className="font-semibold text-slate-800 underline-offset-4 transition-colors hover:text-[var(--accent-primary)] hover:underline">
            Về trang chủ
          </Link>
        </p>
      </div>
    </div>
  );
}

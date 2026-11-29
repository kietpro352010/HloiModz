import { KeyRound, LogOut, ShieldAlert, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import Loading from "@/app/loading";
import { AdminNav } from "@/components/admin/AdminNav";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";

async function AdminGate({ children }: { children: ReactNode }) {
  const access = await getAdminPageAccessOrRedirect();

  if (!access.allowed) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#06060A] px-6 py-16 text-[#F8FAFC]">
        <div
          role="alert"
          className="w-full max-w-md space-y-5 rounded-2xl border border-red-500/30 bg-[#0F0B1A] p-8 text-center"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-red-500/30 bg-red-500/10">
            <ShieldAlert className="h-6 w-6 text-red-400" />
          </div>
          <div className="space-y-2">
            <p className="font-mono text-xs uppercase tracking-widest text-red-400">
              403 · Forbidden
            </p>
            <h1 className="text-xl font-bold text-[#F8FAFC]">
              Không có quyền truy cập
            </h1>
            <p className="text-sm text-slate-300">
              {access.code === "ACCOUNT_BANNED"
                ? "Tài khoản của bạn hiện đang bị khóa."
                : "Khu vực quản trị chỉ dành cho nhân viên được cấp quyền và quản trị viên."}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/account"
              className="rounded-xl border border-white/10 bg-[#06060A] px-4 py-2 text-xs font-medium text-slate-200 transition hover:border-white/25"
            >
              Về tài khoản
            </Link>
            <Link
              href="/"
              className="rounded-xl bg-gradient-to-r from-[#A855F7] to-[#3B82F6] px-4 py-2 text-xs font-semibold text-white"
            >
              Về trang chủ
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[#06060A] text-[#F8FAFC]">
      <header className="border-b border-white/10 bg-[#0F0B1A]/90 px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <Link href="/admin" className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-[#A855F7]" />
            <span className="font-semibold tracking-tight">
              HLoi Mods Admin
            </span>
            <span className="rounded-full border border-[#A855F7]/30 bg-[#A855F7]/15 px-2 py-0.5 font-mono text-[11px] uppercase text-[#c084fc]">
              {access.ctx.profile.role}
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden font-mono text-xs text-slate-300 sm:inline">
              @{access.ctx.username}
            </span>
            <Link
              href="/account#change-password"
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-slate-300 hover:border-[#A855F7]/40 hover:text-white"
            >
              <KeyRound className="h-3.5 w-3.5 text-[#A855F7]" />
              <span>Đổi MK</span>
            </Link>
            <Link
              href="/"
              className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:border-white/25"
            >
              Trang chủ
            </Link>
            <form action={logoutAction}>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:border-red-500/40 hover:text-red-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Đăng xuất</span>
              </button>
            </form>
          </div>
        </div>
      </header>

      <AdminNav
        role={access.ctx.profile.role}
        email={`@${access.ctx.username}`}
      />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">{children}</div>
    </div>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<Loading />}>
      <AdminGate>{children}</AdminGate>
    </Suspense>
  );
}

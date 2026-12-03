import { ExternalLink, ShieldAlert, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import Loading from "@/app/loading";
import { AdminNav, type AdminNavPendingCounts } from "@/components/admin/AdminNav";
import { evaluateStaffAccess, getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

async function AdminGate({ children }: { children: ReactNode }) {
  const access = await getAdminPageAccessOrRedirect();

  if (!access.allowed) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[#09090B] px-6 py-16 text-[#FAFAFA]">
        <div
          role="alert"
          className="w-full max-w-md space-y-5 rounded-2xl border border-red-500/30 bg-[#121217] p-8 text-center"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-red-500/30 bg-red-500/10">
            <ShieldAlert className="h-6 w-6 text-red-400" />
          </div>
          <div className="space-y-2">
            <p className="font-mono text-xs uppercase tracking-widest text-red-400">
              403 · Forbidden
            </p>
            <h1 className="text-xl font-bold text-[#FAFAFA]">
              Không có quyền truy cập
            </h1>
            <p className="text-sm text-zinc-300">
              {access.code === "ACCOUNT_BANNED"
                ? "Tài khoản của bạn hiện đang bị khóa."
                : "Khu vực quản trị chỉ dành cho nhân viên được cấp quyền và quản trị viên."}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/account"
              className="rounded-lg border border-white/10 bg-[#09090B] px-4 py-2 text-xs font-medium text-zinc-200 transition hover:border-white/25"
            >
              Về tài khoản
            </Link>
            <Link
              href="/"
              className="rounded-lg bg-[#8B5CF6] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110"
            >
              Về trang chủ
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const canOrders = evaluateStaffAccess(access.ctx.profile, "manage_orders").ok;
  const canDeposits = evaluateStaffAccess(
    access.ctx.profile,
    "manage_deposits"
  ).ok;
  const pendingCounts: AdminNavPendingCounts = {
    orders: 0,
    deposits: 0,
    tickets: 0,
  };

  if (canOrders || canDeposits) {
    const supabase = await tryCreateClient();
    if (supabase) {
      const [ordersCountRes, depositsCountRes, ticketsCountRes] =
        await Promise.all([
          canOrders
            ? supabase
                .from("orders")
                .select("id", { count: "exact", head: true })
                .eq("fulfillment_mode", "manual")
                .in("status", ["pending_approval", "in_progress"])
            : Promise.resolve({ count: 0, error: null }),
          canDeposits
            ? supabase
                .from("deposits")
                .select("id", { count: "exact", head: true })
                .eq("status", "pending")
            : Promise.resolve({ count: 0, error: null }),
          canOrders
            ? supabase
                .from("support_tickets")
                .select("id", { count: "exact", head: true })
                .in("status", ["open", "member_replied"])
            : Promise.resolve({ count: 0, error: null }),
        ]);

      pendingCounts.orders = !ordersCountRes.error
        ? (ordersCountRes.count ?? 0)
        : 0;
      pendingCounts.deposits = !depositsCountRes.error
        ? (depositsCountRes.count ?? 0)
        : 0;
      pendingCounts.tickets = !ticketsCountRes.error
        ? (ticketsCountRes.count ?? 0)
        : 0;
    }
  }

  return (
    <div className="min-h-dvh bg-[#09090B] text-[#FAFAFA]">
      <AdminNav
        role={access.ctx.profile.role}
        email={`@${access.ctx.username}`}
        pendingCounts={pendingCounts}
      />

      <div className="min-w-0 lg:pl-64">
        <div className="sticky top-0 z-20 hidden h-14 items-center justify-between border-b border-white/[0.08] bg-[#09090B]/95 px-8 backdrop-blur-md lg:flex">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <ShieldCheck className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
            <span>Bảng điều khiển quản trị hệ thống</span>
          </div>

          <div className="flex items-center gap-2.5 text-xs">
            <span className="font-mono text-zinc-400">
              @{access.ctx.username}
            </span>
            <Link
              href="/"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#121217] px-3 font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
            >
              <span>Xem cửa hàng</span>
              <ExternalLink className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-6 outline-none sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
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

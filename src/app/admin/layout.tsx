import { ExternalLink, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import Loading from "@/app/loading";
import { AdminNav } from "@/components/admin/AdminNav";
import { AdminQuickCommandBar } from "@/components/admin/AdminQuickCommandBar";
import { ThemeToggleButton } from "@/components/shared/ThemeToggleButton";
import { getCachedAdminPendingCounts } from "@/lib/admin/pending-counts";
import { evaluateStaffAccess, getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { isSellerProfile } from "@/lib/auth/roles";
import type { StaffPermissionKey } from "@/lib/supabase/types";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

async function AdminGate({ children }: { children: ReactNode }) {
  const access = await getAdminPageAccessOrRedirect();

  if (!access.allowed) {
    forbidden();
  }

  const isSeller = isSellerProfile(access.ctx.profile);
  const canOrders = evaluateStaffAccess(access.ctx.profile, "manage_orders").ok;
  const canDeposits = evaluateStaffAccess(
    access.ctx.profile,
    "manage_deposits"
  ).ok;
  const canProducts = evaluateStaffAccess(
    access.ctx.profile,
    "manage_products"
  ).ok;
  const pendingCounts = await getCachedAdminPendingCounts(
    canOrders,
    canDeposits,
    isSeller ? access.ctx.userId : null,
    canProducts
  );
  const rawPerms = access.ctx.profile.staff_permissions;
  const staffPermissions: Partial<Record<StaffPermissionKey, boolean>> =
    rawPerms && typeof rawPerms === "object" && !Array.isArray(rawPerms)
      ? (rawPerms as Partial<Record<StaffPermissionKey, boolean>>)
      : {};

  return (
    <div className="min-h-dvh bg-transparent text-[var(--text-primary)]">
      <a
        href="#main-content"
        className="visually-hidden fixed top-3 left-3 z-50 rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-xs font-semibold text-white shadow-lg"
      >
        Chuyển đến nội dung chính
      </a>

      <AdminNav
        role={access.ctx.profile.role}
        email={`@${access.ctx.username}`}
        pendingCounts={pendingCounts}
        staffPermissions={staffPermissions}
        isSeller={isSeller}
      />

      <div className="min-w-0 lg:pl-64">
        <div className="sticky top-0 z-20 hidden h-14 items-center justify-between gap-4 border-b border-slate-200 bg-[var(--bg-primary)] px-8 lg:flex">
          <div className="flex min-w-0 items-center gap-3 text-xs text-slate-500">
            <span className="inline-flex items-center gap-2 truncate">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
              <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                {isSeller
                  ? "Khu vực Đối tác bán hàng (Seller)"
                  : "Bảng điều khiển quản trị"}
              </span>
            </span>
            <AdminQuickCommandBar
              role={access.ctx.profile.role}
              staffPermissions={staffPermissions}
              isSeller={isSeller}
              pendingCounts={pendingCounts}
            />
          </div>

          <div className="flex shrink-0 items-center gap-2.5 text-xs">
            <span className="font-mono text-slate-500">
              @{access.ctx.username}
            </span>
            <ThemeToggleButton className="h-8 w-8 rounded-lg" />
            <Link
              href="/store"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 font-medium text-slate-800 transition-colors hover:border-[var(--accent-primary)] hover:text-slate-900"
            >
              <span>Xem cửa hàng</span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-3 py-3.5 outline-none sm:px-6 sm:py-6 lg:px-8 lg:py-8">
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

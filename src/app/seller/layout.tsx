import { ExternalLink, Store } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { SellerNav } from "@/components/seller/SellerNav";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { getCachedAdminPendingCounts } from "@/lib/admin/pending-counts";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { isSellerProfile } from "@/lib/auth/roles";
import { formatAccountHandle } from "@/lib/auth/username";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

async function SellerLayoutShell({ children }: { children: React.ReactNode }) {
  const access = await getAdminPageAccessOrRedirect();
  if (!access.allowed) {
    forbidden();
  }
  const profile = access.ctx.profile;
  const isOwnerAdmin = profile.role === "admin";
  const isSeller = isSellerProfile(profile);

  if (!isOwnerAdmin && !isSeller) {
    forbidden();
  }

  const pendingCounts = await getCachedAdminPendingCounts(
    true,
    false,
    isOwnerAdmin ? null : access.ctx.userId
  );

  const handle = formatAccountHandle(profile);
  const walletBalance =
    Number(profile.balance ?? 0) + Number(profile.bonus_balance ?? 0);

  return (
    <div className="min-h-dvh bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <a
        href="#main-content"
        className="visually-hidden fixed top-3 left-3 z-50 rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-xs font-semibold text-white shadow-lg"
      >
        Chuyển đến nội dung chính
      </a>

      <SellerNav
        sellerHandle={handle}
        walletBalance={walletBalance}
        pendingOrdersCount={pendingCounts.orders}
        isOwnerAdmin={isOwnerAdmin}
      />

      <div className="min-w-0 lg:pl-64">
        <div className="sticky top-0 z-20 hidden h-14 items-center justify-between border-b border-slate-200 bg-[var(--bg-primary)]/95 px-8 backdrop-blur-md lg:flex">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Store className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
            <span>
              {isOwnerAdmin
                ? "Kênh Đối tác (Admin đang giám sát)"
                : "Kênh Đối tác bán hàng (Seller)"}
            </span>
          </div>

          <div className="flex items-center gap-2.5 text-xs">
            <span className="font-mono text-slate-500">@{handle}</span>
            <Link
              href="/store"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 font-medium text-slate-800 transition-colors hover:border-slate-200 hover:text-slate-900"
            >
              <span>Xem cửa hàng</span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-6xl px-4 py-6 outline-none sm:px-6 lg:px-8 lg:py-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}

export default function SellerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <SellerLayoutShell>{children}</SellerLayoutShell>
    </Suspense>
  );
}

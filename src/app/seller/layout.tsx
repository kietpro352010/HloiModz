import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { SellerNav } from "@/components/seller/SellerNav";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { getCachedAdminPendingCounts } from "@/lib/admin/pending-counts";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { isSellerProfile } from "@/lib/auth/roles";
import { formatAccountHandle } from "@/lib/auth/username";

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

  const walletBalance =
    Number(profile.balance ?? 0) + Number(profile.bonus_balance ?? 0);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] md:flex-row">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[var(--accent-solid)] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Bỏ qua đến nội dung chính
      </a>
      <SellerNav
        sellerHandle={formatAccountHandle(profile)}
        walletBalance={walletBalance}
        pendingOrdersCount={pendingCounts.orders}
        isOwnerAdmin={isOwnerAdmin}
      />
      <main
        id="main-content"
        tabIndex={-1}
        className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8"
      >
        <div className="mx-auto max-w-7xl">{children}</div>
      </main>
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

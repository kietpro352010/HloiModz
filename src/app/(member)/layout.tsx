import { Suspense, type ReactNode } from "react";
import Loading from "@/app/loading";
import { MaintenanceView } from "@/components/shared/MaintenanceView";
import { evaluateStaffAccess, requireUserOrRedirect } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";

async function MemberGate({ children }: { children: ReactNode }) {
  const ctx = await requireUserOrRedirect("/account");
  const settings = await getSiteSettings();

  if (settings.maintenance_mode && !evaluateStaffAccess(ctx.profile).ok) {
    return <MaintenanceView settings={settings} />;
  }

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {children}
    </div>
  );
}

export default function MemberLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<Loading />}>
      <MemberGate>{children}</MemberGate>
    </Suspense>
  );
}

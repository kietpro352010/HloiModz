import { Suspense } from "react";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { DepositClient } from "@/components/member/DepositClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { isZaloPayConfigured } from "@/lib/payments/zalopay";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateClient } from "@/lib/supabase/server";

async function DepositContent() {
  const [ctx, settings, supabase] = await Promise.all([
    requireUserOrRedirect("/deposit"),
    getSiteSettings(),
    tryCreateClient(),
  ]);
  const zalopayConfigured = isZaloPayConfigured();
  if (!supabase) {
    return (
      <main className="space-y-6">
        <ErrorState
          title="Hệ thống tạm thời gián đoạn"
          message="Không thể tải thông tin nạp ví lúc này. Vui lòng thử lại sau."
        />
      </main>
    );
  }

  const { data: deposits, error } = await supabase
    .from("deposits")
    .select("*")
    .eq("user_id", ctx.userId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    return (
      <main className="space-y-6">
        <ErrorState
          title="Không thể tải dữ liệu nạp ví"
          message="Hệ thống không thể truy vấn lịch sử nạp tiền lúc này. Vui lòng thử lại."
        />
      </main>
    );
  }

  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[var(--text-primary)]">
          Nạp tiền vào ví
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Hỗ trợ chuyển khoản ngân hàng VietQR (duyệt nhanh) và thanh toán qua ZaloPay tự động.
        </p>
      </div>

      <DepositClient
        initialBalance={ctx.profile.balance}
        minAmount={settings.deposit_min_vnd}
        maxAmount={settings.deposit_max_vnd}
        zalopayConfigured={zalopayConfigured}
        bankInfo={settings.bank_info}
        initialDeposits={deposits ?? []}
      />
    </main>
  );
}

export default function DepositPage() {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <DepositContent />
    </Suspense>
  );
}

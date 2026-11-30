import { Suspense } from "react";
import { DepositClient } from "@/components/member/DepositClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { isBankWebhookConfigured } from "@/lib/payments/bank-webhook";
import { isZaloPayConfigured } from "@/lib/payments/zalopay";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateClient } from "@/lib/supabase/server";

function parseRequestedAmount(
  rawAmount: string | undefined,
  minAmount: number,
  maxAmount: number
): number | undefined {
  if (!rawAmount) return undefined;
  const parsed = Number.parseInt(rawAmount, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
  return Math.min(maxAmount, Math.max(minAmount, parsed));
}

async function DepositContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ amount?: string; tab?: string }>;
}) {
  const [ctx, settings, supabase, sp] = await Promise.all([
    requireUserOrRedirect("/deposit"),
    getSiteSettings(),
    tryCreateClient(),
    searchParamsPromise,
  ]);
  const zalopayConfigured = isZaloPayConfigured();
  const bankWebhookConfigured = isBankWebhookConfigured();
  const initialRequestedAmount = parseRequestedAmount(
    sp.amount,
    settings.deposit_min_vnd,
    settings.deposit_max_vnd
  );
  const initialWalletSection = sp.tab === "withdraw" ? "withdraw" : "deposit";

  if (!supabase) {
    return (
      <main className="space-y-6">
        <ErrorState
          title="Hệ thống tạm thời gián đoạn"
          message="Không thể tải thông tin ví lúc này. Vui lòng thử lại sau."
        />
      </main>
    );
  }

  const [{ data: deposits, error }, { data: withdrawals }] = await Promise.all([
    supabase
      .from("deposits")
      .select("*")
      .eq("user_id", ctx.userId)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("withdrawal_requests")
      .select("*")
      .eq("user_id", ctx.userId)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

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
          Nạp &amp; Rút tiền Ví
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Nạp tiền nhanh qua VietQR Ngân hàng / ZaloPay hoặc gửi yêu cầu rút số dư ví về tài khoản ngân hàng của bạn.
        </p>
      </div>

      <DepositClient
        initialBalance={ctx.profile.balance}
        minAmount={settings.deposit_min_vnd}
        maxAmount={settings.deposit_max_vnd}
        zalopayConfigured={zalopayConfigured}
        bankWebhookConfigured={bankWebhookConfigured}
        bankInfo={settings.bank_info}
        initialDeposits={deposits ?? []}
        initialWithdrawals={withdrawals ?? []}
        initialWalletSection={initialWalletSection}
        initialRequestedAmount={initialRequestedAmount}
      />
    </main>
  );
}

export default function DepositPage({
  searchParams,
}: {
  searchParams: Promise<{ amount?: string; tab?: string }>;
}) {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <DepositContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}

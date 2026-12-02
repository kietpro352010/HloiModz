import type { Metadata } from "next";
import { Suspense } from "react";
import { DepositClient } from "@/components/member/DepositClient";
import { WalletLedgerSection } from "@/components/member/WalletLedgerSection";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Ví & Nạp tiền",
  description:
    "Quản lý số dư ví, xem lịch sử biến động và nạp tiền mệnh giá chẵn 10k qua VietQR kèm mã đơn ngẫu nhiên.",
};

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
  searchParamsPromise: Promise<{ amount?: string }>;
}) {
  const [ctx, settings, supabase, sp] = await Promise.all([
    requireUserOrRedirect("/deposit"),
    getSiteSettings(),
    tryCreateClient(),
    searchParamsPromise,
  ]);
  const initialRequestedAmount = parseRequestedAmount(
    sp.amount,
    settings.deposit_min_vnd,
    settings.deposit_max_vnd
  );

  if (!supabase) {
    return (
      <div className="space-y-6">
        <ErrorState
          title="Hệ thống tạm thời gián đoạn"
          message="Không thể tải thông tin ví lúc này. Vui lòng thử lại sau."
        />
      </div>
    );
  }

  const [{ data: deposits, error }, { data: walletTransactions }] =
    await Promise.all([
      supabase
        .from("deposits")
        .select("*")
        .eq("user_id", ctx.userId)
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("wallet_transactions")
        .select("*")
        .eq("user_id", ctx.userId)
        .order("seq", { ascending: false })
        .limit(30),
    ]);

  if (error) {
    return (
      <div className="space-y-6">
        <ErrorState
          title="Không thể tải dữ liệu ví"
          message="Hệ thống không thể truy vấn lịch sử ví lúc này. Vui lòng thử lại."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">
            Ví &amp; Nạp tiền
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Theo dõi số dư, nạp tiền mệnh giá chẵn 10k qua VietQR kèm mã số ngẫu nhiên tự động và xem lịch sử biến động ví tại một nơi.
          </p>
        </div>
        <a
          href="#lich-su-vi"
          className="inline-flex min-h-9 items-center rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-[var(--accent-primary)]/40 hover:text-white"
        >
          Lịch sử số dư ↓
        </a>
      </div>

      <DepositClient
        initialBalance={ctx.profile.balance}
        minAmount={settings.deposit_min_vnd}
        maxAmount={settings.deposit_max_vnd}
        bankWebhookConfigured={false}
        bankInfo={settings.bank_info}
        initialDeposits={deposits ?? []}
        initialRequestedAmount={initialRequestedAmount}
      />

      <WalletLedgerSection transactions={walletTransactions ?? []} />
    </div>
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

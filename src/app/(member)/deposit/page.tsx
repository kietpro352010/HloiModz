import type { Metadata } from "next";
import { Suspense } from "react";
import { DepositClient } from "@/components/member/DepositClient";
import { WalletLedgerSection } from "@/components/member/WalletLedgerSection";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { isBankWebhookConfigured } from "@/lib/payments/bank-webhook";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Deposit } from "@/lib/supabase/types";
import { getPaginationRange } from "@/lib/utils/pagination";
import { sanitizeNextPath } from "@/lib/utils/redirect";
import { DEPOSIT_STEP_VND } from "@/lib/validation/payment";

export const metadata: Metadata = {
  title: "Ví, Nạp & Rút tiền",
  description:
    "Quản lý số dư ví, nạp tiền mệnh giá chẵn 10k qua VietQR kèm mã đối soát HLM + 9 số, rút tiền về ngân hàng và theo dõi lịch sử biến động.",
};

const LEDGER_PAGE_SIZE = 20;

export function roundUpRequestedDepositAmount(
  rawAmount: string | undefined,
  minAmount: number,
  maxAmount: number
): {
  roundedAmount?: number;
  roundedFromRaw?: number;
} {
  if (!rawAmount) return {};
  const parsed = Number.parseInt(rawAmount.trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return {};

  const safeMin = Math.max(
    DEPOSIT_STEP_VND,
    Math.ceil(minAmount / DEPOSIT_STEP_VND) * DEPOSIT_STEP_VND
  );
  const safeMax = Math.max(
    safeMin,
    Math.floor(maxAmount / DEPOSIT_STEP_VND) * DEPOSIT_STEP_VND
  );
  const roundedUp = Math.ceil(parsed / DEPOSIT_STEP_VND) * DEPOSIT_STEP_VND;
  const clamped = Math.min(safeMax, Math.max(safeMin, roundedUp));

  return {
    roundedAmount: clamped,
    roundedFromRaw: clamped !== parsed ? parsed : undefined,
  };
}

const SAFE_DEPOSIT_SELECT_COLUMNS =
  "id, user_id, provider, amount, requested_amount, status, app_trans_id, zp_trans_id, order_url, qr_code, error_note, transfer_note, user_note, fulfilled_order_id, fulfilled_batch_code, user_confirmed_at, reviewed_by, reviewed_at, expires_at, paid_at, last_queried_at, created_at, updated_at";

async function fetchServerSnapshotNowMs(): Promise<number> {
  return Date.now();
}

const ALLOWED_DEPOSIT_RETURN_PATH_REGEX =
  /^\/(?:cart|store(?:\/|$)|orders(?:\/|$))/;

export function sanitizeInternalReturnPath(
  raw: string | undefined
): string | undefined {
  if (!raw) return undefined;
  const sanitized = sanitizeNextPath(raw, "");
  if (!sanitized || sanitized.length > 200) return undefined;
  if (!ALLOWED_DEPOSIT_RETURN_PATH_REGEX.test(sanitized)) {
    return undefined;
  }
  return sanitized;
}

async function DepositContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{
    amount?: string;
    shortfall?: string;
    returnTo?: string;
    tab?: string;
    page?: string;
    txPage?: string;
  }>;
}) {
  const [ctx, settings, supabase, sp] = await Promise.all([
    requireUserOrRedirect("/deposit"),
    getSiteSettings(),
    tryCreateClient(),
    searchParamsPromise,
  ]);
  const serverNowMs = await fetchServerSnapshotNowMs();

  const { roundedAmount, roundedFromRaw } = roundUpRequestedDepositAmount(
    sp.amount,
    settings.deposit_min_vnd,
    settings.deposit_max_vnd
  );
  const parsedShortfall = sp.shortfall
    ? Number.parseInt(sp.shortfall.trim(), 10)
    : Number.NaN;
  const shortfallVnd =
    Number.isFinite(parsedShortfall) && parsedShortfall > 0
      ? parsedShortfall
      : undefined;
  const effectiveRoundedFrom =
    roundedFromRaw ??
    (shortfallVnd !== undefined &&
    roundedAmount !== undefined &&
    shortfallVnd < roundedAmount
      ? shortfallVnd
      : undefined);
  const returnToHref = sanitizeInternalReturnPath(sp.returnTo);
  const bankWebhookOn = isBankWebhookConfigured();
  const withdrawalsEnabled =
    (settings as Record<string, unknown>).withdrawals_enabled !== false;
  const initialWalletSection: "deposit" | "card" | "withdraw" =
    sp.tab === "withdraw" && withdrawalsEnabled
      ? "withdraw"
      : sp.tab === "card"
        ? "card"
        : "deposit";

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

  const rawLedgerPage = sp.page ?? sp.txPage;
  const initialTxRange = getPaginationRange(rawLedgerPage, LEDGER_PAGE_SIZE);

  const [depositsRes, ledgerRes, withdrawalsRes] = await Promise.all([
    supabase
      .from("deposits")
      .select(SAFE_DEPOSIT_SELECT_COLUMNS)
      .eq("user_id", ctx.userId)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("wallet_transactions")
      .select("*", { count: "exact" })
      .eq("user_id", ctx.userId)
      .order("seq", { ascending: false })
      .range(initialTxRange.from, initialTxRange.to),
    withdrawalsEnabled
      ? supabase
          .from("withdrawal_requests")
          .select("*")
          .eq("user_id", ctx.userId)
          .order("created_at", { ascending: false })
          .limit(20)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const hasRecoveryPin = Boolean(ctx.hasRecoveryPin);

  if (depositsRes.error) {
    return (
      <div className="space-y-6">
        <ErrorState
          title="Không thể tải dữ liệu ví"
          message="Hệ thống không thể truy vấn lịch sử ví lúc này. Vui lòng thử lại."
        />
      </div>
    );
  }

  const safeDeposits: Deposit[] = (depositsRes.data ?? []).map((row) => ({
    ...row,
    raw_callback: null,
    checkout_intent: null,
  }));

  const totalLedgerItems = ledgerRes.count ?? 0;
  const ledgerPagination = getPaginationRange(
    rawLedgerPage,
    LEDGER_PAGE_SIZE,
    totalLedgerItems
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">
            Ví &amp; Nạp tiền
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Nạp tiền vào ví qua VietQR tự động (bội số 10.000 ₫) hoặc Thẻ cào (duyệt tay nhận 75%), rút số dư và xem lịch sử giao dịch.
          </p>
        </div>
        <a
          href="#lich-su-vi"
          className="inline-flex min-h-10 items-center rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3.5 py-2 text-xs font-medium text-slate-800 transition hover:border-[var(--accent-primary)]/40 hover:text-slate-900"
        >
          Lịch sử số dư ↓
        </a>
      </div>

      <DepositClient
        initialBalance={ctx.profile.balance}
        initialBonusBalance={ctx.profile.bonus_balance ?? 0}
        minAmount={settings.deposit_min_vnd}
        maxAmount={settings.deposit_max_vnd}
        bankWebhookConfigured={bankWebhookOn}
        bankInfo={settings.bank_info}
        storeName={settings.store_name}
        serverNowMs={serverNowMs}
        initialDeposits={safeDeposits}
        initialWithdrawals={withdrawalsRes.data ?? []}
        withdrawalsEnabled={withdrawalsEnabled}
        initialWalletSection={initialWalletSection}
        initialRequestedAmount={roundedAmount}
        requestedAmountRoundedFrom={effectiveRoundedFrom}
        shortfallAmount={shortfallVnd}
        returnToHref={returnToHref}
        hasRecoveryPin={hasRecoveryPin}
      />

      <WalletLedgerSection
        transactions={ledgerRes.data ?? []}
        balance={ctx.profile.balance}
        bonusBalance={ctx.profile.bonus_balance ?? 0}
      />

      {totalLedgerItems > LEDGER_PAGE_SIZE && (
        <PaginationBar
          currentPage={ledgerPagination.page}
          totalPages={ledgerPagination.totalPages ?? 1}
          totalItems={totalLedgerItems}
          pageSize={LEDGER_PAGE_SIZE}
          basePath="/deposit"
          queryParams={{
            tab: initialWalletSection !== "deposit" ? initialWalletSection : undefined,
            amount: sp.amount,
            shortfall: sp.shortfall,
            returnTo: returnToHref,
          }}
        />
      )}
    </div>
  );
}

export default function DepositPage({
  searchParams,
}: {
  searchParams: Promise<{
    amount?: string;
    shortfall?: string;
    returnTo?: string;
    tab?: string;
    page?: string;
    txPage?: string;
  }>;
}) {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <DepositContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}

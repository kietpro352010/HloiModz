import type { Metadata } from "next";
import { Suspense } from "react";
import { DepositClient } from "@/components/member/DepositClient";
import { WalletLedgerSection } from "@/components/member/WalletLedgerSection";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { isBankWebhookConfigured } from "@/lib/payments/bank-webhook";
import { getLiveSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Deposit } from "@/lib/supabase/types";
import { getPaginationRange } from "@/lib/utils/pagination";
import { sanitizeNextPath } from "@/lib/utils/redirect";
import { DEPOSIT_STEP_VND } from "@/lib/validation/payment";

export const metadata: Metadata = {
  title: "Ví & Nạp tiền",
  description:
    "Quản lý số dư ví, nạp tiền qua VietQR tự động (bội số 1.000 ₫) hoặc thẻ cào 75% và theo dõi lịch sử biến động.",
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
    getLiveSiteSettings(),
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
  const initialWalletSection: "deposit" | "card" =
    sp.tab === "card" ? "card" : "deposit";

  let cardGatewayAutoEnabled = false;
  const adminReader = tryCreateAdminClient();
  if (adminReader) {
    try {
      const { data: gwCfg } = await adminReader
        .from("admin_private_settings")
        .select("card_gateway_enabled, card_gateway_url, card_gateway_partner_id")
        .eq("id", 1)
        .maybeSingle();
      cardGatewayAutoEnabled = Boolean(
        gwCfg?.card_gateway_enabled &&
          gwCfg.card_gateway_url?.trim() &&
          gwCfg.card_gateway_partner_id?.trim()
      );
    } catch {
      cardGatewayAutoEnabled = false;
    }
  }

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

  const [depositsRes, ledgerRes] = await Promise.all([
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
  ]);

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
  let ledgerRows = ledgerRes.data ?? [];
  let ledgerLoadError = Boolean(ledgerRes.error);
  if (
    !ledgerLoadError &&
    totalLedgerItems > 0 &&
    ledgerPagination.page < initialTxRange.page
  ) {
    const clampedRes = await supabase
      .from("wallet_transactions")
      .select("*")
      .eq("user_id", ctx.userId)
      .order("seq", { ascending: false })
      .range(ledgerPagination.from, ledgerPagination.to);
    if (clampedRes.error) {
      ledgerLoadError = true;
    } else if (clampedRes.data) {
      ledgerRows = clampedRes.data;
    }
  }

  return (
    <div className="space-y-3.5 sm:space-y-6">
      <div className="flex items-center justify-between gap-2 sm:flex-wrap sm:items-end sm:gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-[var(--text-primary)] sm:text-2xl">
            Ví &amp; Nạp tiền
          </h1>
          <p className="mt-0.5 text-[11px] text-slate-500 sm:mt-1 sm:text-sm">
            Nạp VietQR tự động (bội số 1.000 ₫) hoặc Thẻ cào duyệt tay nhận 75%.
          </p>
        </div>
        <a
          href="#lich-su-vi"
          className="inline-flex min-h-8 shrink-0 items-center whitespace-nowrap rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1.5 text-[11px] font-medium text-slate-800 transition hover:border-[var(--accent-primary)]/40 hover:text-slate-900 sm:min-h-10 sm:rounded-xl sm:px-3.5 sm:py-2 sm:text-xs"
        >
          Lịch sử ↓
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
        initialWalletSection={initialWalletSection}
        initialRequestedAmount={roundedAmount}
        requestedAmountRoundedFrom={effectiveRoundedFrom}
        shortfallAmount={shortfallVnd}
        returnToHref={returnToHref}
        scratchCardRates={settings.scratch_card_rates}
        scratchCardPenaltyPercent={
          settings.scratch_card_wrong_denom_penalty_percent
        }
        cardGatewayAutoEnabled={cardGatewayAutoEnabled}
      />

      {ledgerLoadError ? (
        <ErrorState
          title="Không thể tải biến động số dư ví"
          message="Hệ thống không thể truy vấn lịch sử giao dịch ví lúc này. Vui lòng tải lại trang."
        />
      ) : (
        <WalletLedgerSection
          transactions={ledgerRows}
          balance={ctx.profile.balance}
          bonusBalance={ctx.profile.bonus_balance ?? 0}
        />
      )}

      {!ledgerLoadError && totalLedgerItems > LEDGER_PAGE_SIZE && (
        <PaginationBar
          currentPage={ledgerPagination.page}
          totalPages={ledgerPagination.totalPages ?? 1}
          totalItems={totalLedgerItems}
          pageSize={LEDGER_PAGE_SIZE}
          basePath="/deposit"
          hash="lich-su-vi"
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

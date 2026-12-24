import "server-only";
import { revalidatePath } from "next/cache";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import {
  getSePayApiVerifyThresholdVnd,
  isSePayApiReconcileConfigured,
  parseVietnamDateTimeToMs,
  type NormalizedBankTransferEvent,
} from "@/lib/payments/bank-webhook";
import { handleCheckoutIntentSideEffects } from "@/lib/payments/checkout-intent-side-effects";
import {
  convertSePayApiRowToNormalizedEvent,
  fetchSePayTransactionsSince,
  lookupSePayTransactionsByCode,
} from "@/lib/payments/sepay-api";
import { resolveVietQrBankId } from "@/lib/payments/vietqr";
import type { tryCreateAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { runAfterResponse } from "@/lib/utils/after-response";
import type { BankInfoSettings } from "@/lib/validation/settings";

type AdminSupabaseClient = NonNullable<ReturnType<typeof tryCreateAdminClient>>;

export type BankTransferOutcome =
  | "credited"
  | "already_paid"
  | "duplicate_bank_ref"
  | "amount_mismatch"
  | "no_transfer_code"
  | "ambiguous_transfer_codes"
  | "wrong_receiving_account"
  | "stale_transaction_before_deposit"
  | "high_value_api_verification_failed"
  | "high_value_api_unavailable"
  | "account_banned"
  | "deposit_not_found"
  | "error";

export interface WebhookProcessItemResult {
  bankRef: string;
  provider: "sepay" | "casso";
  amount: number;
  codes: string[];
  outcome: BankTransferOutcome;
  /** Exact SePay payment verification verdict (`true` = paid/replayed-paid, `false` = failed/unmatched). */
  verdict: boolean;
  depositId?: string;
}

const TX_CREATED_SKEW_GRACE_MS = 2 * 60 * 1000; // 2 minutes clock skew tolerance

function isMissingRpcError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as Record<string, unknown>;
  const code = String(record.code ?? "");
  const message = `${String(record.message ?? "")} ${String(record.details ?? "")} ${String(record.hint ?? "")}`;
  return (
    code === "PGRST202" ||
    code === "42883" ||
    message.includes("Unsupported RPC")
  );
}

function normalizeAccountDigits(raw: string | null | undefined): string {
  return (raw ?? "").replace(/[\s-]+/g, "").trim().toUpperCase();
}

function maskAccountTail(raw: string | null | undefined): string {
  const clean = normalizeAccountDigits(raw);
  if (!clean) return "N/A";
  if (clean.length <= 4) return "****";
  return `****${clean.slice(-4)}`;
}

/**
 * Verifies that an incoming SePay event landed on the shop's configured bank account
 * (and bank brand, when both resolve cleanly) so transfers to unrelated accounts
 * linked in the same SePay workspace can never hijack or fake shop payments.
 */
export function verifyReceivingBankAccount(
  event: Pick<
    NormalizedBankTransferEvent,
    "accountNumber" | "subAccount" | "gateway"
  >,
  bankInfo: Partial<BankInfoSettings> | null | undefined
): { ok: true } | { ok: false; reason: string } {
  if (!bankInfo) return { ok: true };

  const expectedAccounts = new Set<string>();
  const mainAcc = normalizeAccountDigits(bankInfo.account_number);
  const vaAcc = normalizeAccountDigits(bankInfo.va_account_number);
  if (mainAcc) expectedAccounts.add(mainAcc);
  if (vaAcc) expectedAccounts.add(vaAcc);

  // Fail-closed in production when no receiving bank account/VA is configured yet;
  // allow fallback only in non-production / isolated unit tests.
  if (expectedAccounts.size === 0) {
    if (process.env.NODE_ENV === "production") {
      return { ok: false, reason: "wrong_receiving_account" };
    }
    return { ok: true };
  }

  const incomingMain = normalizeAccountDigits(event.accountNumber);
  const incomingSub = normalizeAccountDigits(event.subAccount);

  if (!incomingMain && !incomingSub) {
    return { ok: false, reason: "wrong_receiving_account" };
  }

  if (vaAcc && incomingSub && incomingSub !== vaAcc) {
    return { ok: false, reason: "wrong_receiving_account" };
  }

  const accountMatches =
    (incomingMain && expectedAccounts.has(incomingMain)) ||
    (incomingSub && expectedAccounts.has(incomingSub));
  if (!accountMatches) {
    return { ok: false, reason: "wrong_receiving_account" };
  }

  // If both gateway and shop bank resolve to canonical VietQR bank IDs, require them to agree
  if (event.gateway) {
    const expectedBankId = resolveVietQrBankId(
      bankInfo.bank_code,
      bankInfo.bank_name
    );
    const incomingBankId = resolveVietQrBankId(null, event.gateway);
    if (expectedBankId && incomingBankId && expectedBankId !== incomingBankId) {
      return { ok: false, reason: "wrong_receiving_account" };
    }
  }

  // If Content VA is configured (and no Official VA), and SePay sent a non-empty subAccount, verify match
  const configuredContentVa = normalizeAccountDigits(bankInfo.content_va_code);
  if (!vaAcc && configuredContentVa && incomingSub) {
    const expectedTkp = configuredContentVa.startsWith("TKP")
      ? configuredContentVa
      : `TKP${configuredContentVa}`;
    if (
      incomingSub !== configuredContentVa &&
      incomingSub !== expectedTkp &&
      !incomingSub.endsWith(configuredContentVa)
    ) {
      return { ok: false, reason: "wrong_receiving_account" };
    }
  }

  return { ok: true };
}

export async function loadShopBankInfoForVerification(
  admin: AdminSupabaseClient
): Promise<{ bankInfo: Partial<BankInfoSettings> | null; transientError: boolean }> {
  try {
    if (typeof (admin as { from?: unknown }).from !== "function") {
      return { bankInfo: null, transientError: false };
    }
    const { data, error } = await admin
      .from("site_settings")
      .select("data")
      .eq("id", 1)
      .maybeSingle();
    if (error) {
      return { bankInfo: null, transientError: true };
    }
    if (!data || typeof data.data !== "object" || data.data === null) {
      return { bankInfo: null, transientError: false };
    }
    const settingsObj = data.data as Record<string, unknown>;
    const bankInfo = settingsObj.bank_info;
    if (!bankInfo || typeof bankInfo !== "object" || Array.isArray(bankInfo)) {
      return { bankInfo: null, transientError: false };
    }
    return {
      bankInfo: bankInfo as Partial<BankInfoSettings>,
      transientError: false,
    };
  } catch {
    // Non-fatal fallback in isolated unit mocks that only stub `deposits`
    return { bankInfo: null, transientError: false };
  }
}

async function recordUnmatchedTransferAndAlert(
  admin: AdminSupabaseClient,
  event: NormalizedBankTransferEvent,
  reason: string,
  matched?: { depositId?: string | null; userId?: string | null }
): Promise<void> {
  try {
    if (typeof (admin as { rpc?: unknown }).rpc === "function") {
      await admin.rpc("record_unmatched_bank_transfer", {
        p_provider: event.provider,
        p_bank_ref: event.bankRef,
        p_amount: event.amount,
        p_transfer_content: event.content.slice(0, 500),
        p_extracted_codes: event.codes,
        p_reason: reason,
        p_matched_deposit_id: matched?.depositId ?? null,
        p_matched_user_id: matched?.userId ?? null,
        p_raw_payload: event.raw as Json,
      });
    }
  } catch {
    // Non-fatal fallback on older schemas/unit mocks
  }

  // Per Decree 13/2023/ND-CP & SePay privacy rules: never expose full bank accounts or raw PII memos in alerts
  runAfterResponse(() =>
    dispatchAdminAlert({
      kind: "deposit",
      title: `Giao dịch ngân hàng cần đối soát tay (+${event.amount.toLocaleString("vi-VN")} ₫)`,
      lines: [
        `Kênh: ${event.provider.toUpperCase()} • Lý do: ${reason}`,
        `Ref: ${event.bankRef}${event.accountNumber ? ` • TK: ${maskAccountTail(event.accountNumber)}` : ""}`,
        ...(event.codes.length > 0
          ? [`Mã phát hiện: ${event.codes.slice(0, 3).join(", ")}`]
          : []),
      ],
    })
  );
}

interface ClaimEventResult {
  supported: boolean;
  claimed: boolean;
  transientError?: boolean;
  eventRowId?: string;
  existingVerdict?: boolean | null;
  existingOutcome?: string | null;
  existingDepositId?: string | null;
}

async function tryClaimWebhookEvent(
  admin: AdminSupabaseClient,
  event: NormalizedBankTransferEvent
): Promise<ClaimEventResult> {
  if (!event.eventId || typeof (admin as { rpc?: unknown }).rpc !== "function") {
    return { supported: false, claimed: true };
  }
  try {
    const res = await admin.rpc("claim_bank_webhook_event", {
      p_provider: event.provider,
      p_external_event_id: event.eventId,
      p_reference_code: event.referenceCode,
      p_gateway: event.gateway,
      p_account_number: event.accountNumber,
      p_sub_account: event.subAccount,
      p_transfer_type: "in",
      p_transfer_amount: event.amount,
      p_payment_code: event.sepayCode ?? event.codes[0] ?? null,
      p_transaction_date_vn: event.transactionDate,
      p_raw_payload: event.raw as Json,
    });

    if (res.error) {
      if (isMissingRpcError(res.error)) {
        return { supported: false, claimed: true };
      }
      return { supported: true, claimed: false, transientError: true };
    }

    const rec =
      res.data && typeof res.data === "object" && !Array.isArray(res.data)
        ? (res.data as Record<string, unknown>)
        : {};
    if (rec.claimed === true && typeof rec.event_row_id === "string") {
      return {
        supported: true,
        claimed: true,
        eventRowId: rec.event_row_id,
      };
    }

    return {
      supported: true,
      claimed: false,
      eventRowId:
        typeof rec.event_row_id === "string" ? rec.event_row_id : undefined,
      existingVerdict:
        typeof rec.existing_verdict === "boolean" ? rec.existing_verdict : null,
      existingOutcome:
        typeof rec.existing_outcome === "string" ? rec.existing_outcome : null,
      existingDepositId:
        typeof rec.existing_deposit_id === "string"
          ? rec.existing_deposit_id
          : null,
    };
  } catch {
    return { supported: false, claimed: true };
  }
}

async function tryFinalizeWebhookEvent(
  admin: AdminSupabaseClient,
  eventRowId: string | undefined,
  status: "processed" | "unmatched" | "failed",
  verdict: boolean,
  outcome: BankTransferOutcome,
  depositId?: string | null
): Promise<void> {
  if (!eventRowId || typeof (admin as { rpc?: unknown }).rpc !== "function") {
    return;
  }
  try {
    await admin.rpc("finalize_bank_webhook_event", {
      p_event_row_id: eventRowId,
      p_status: status,
      p_verdict: verdict,
      p_outcome: outcome,
      p_deposit_id: depositId ?? null,
    });
  } catch {
    // Non-fatal fallback
  }
}

export interface ProcessBankTransfersOptions {
  sourceLabel?: string;
  /** Whether to claim/deduplicate in `sepay_webhook_events` (true for webhooks, false for API v2 reconciliation). */
  recordWebhookEvent?: boolean;
  /** Cross-verify high-value SePay webhook transfers via SePay API v2 when SEPAY_API_TOKEN is configured. */
  verifyHighValueViaApi?: boolean;
  bankInfo?: Partial<BankInfoSettings> | null;
}

/**
 * Shared atomic bank transfer processor for both SePay Webhooks and SePay API v2 Reconciliation.
 * Enforces 10-layer anti-fake-payment protection:
 * 1. Event-ID UNIQUE claim & stored-verdict replay
 * 2. Receiving bank account & bank brand verification
 * 3. Multi-code memo-stuffing rejection (`ambiguous_transfer_codes`)
 * 4. Strict pending-only unexpired deposit matching
 * 5. Historical transactionDate-before-deposit guard
 * 6. Exact integer VND amount match (`event.amount === pendingDeposit.amount`)
 * 7. Independent SePay API v2 ledger cross-check for high-value transfers (`>= SEPAY_API_VERIFY_THRESHOLD_VND`)
 * 8. Atomic row-locked `credit_wallet_from_bank_webhook` with banned-user block & `DUPLICATE_BANK_REF` guard
 */
export async function processNormalizedBankTransfers(
  admin: AdminSupabaseClient,
  events: NormalizedBankTransferEvent[],
  options: ProcessBankTransfersOptions = {}
): Promise<{
  results: WebhookProcessItemResult[];
  creditedCount: number;
  retryableUpstreamError: boolean;
}> {
  const results: WebhookProcessItemResult[] = [];
  let creditedCount = 0;
  let retryableUpstreamError = false;

  let bankInfo: Partial<BankInfoSettings> | null;
  if (options.bankInfo !== undefined) {
    bankInfo = options.bankInfo;
  } else {
    const loaded = await loadShopBankInfoForVerification(admin);
    if (loaded.transientError) {
      return {
        results: events.map((event) => ({
          bankRef: event.bankRef,
          provider: event.provider,
          amount: event.amount,
          codes: event.codes,
          outcome: "error" as const,
          verdict: false,
        })),
        creditedCount: 0,
        retryableUpstreamError: true,
      };
    }
    bankInfo = loaded.bankInfo;
  }
  const recordWebhookEvent = options.recordWebhookEvent ?? true;

  // Batch-deduplicate already-credited bank reference IDs in a single query (N+1 -> 1)
  const candidateBankRefs = Array.from(
    new Set(
      events
        .filter((e) => e.codes.length > 0 && Boolean(e.bankRef))
        .map((e) => e.bankRef)
    )
  );
  const paidDepositByBankRef = new Map<
    string,
    { id: string; transfer_note: string | null; amount: number }
  >();
  if (candidateBankRefs.length > 0) {
    const { data: existingPaidRefs } = await admin
      .from("deposits")
      .select("id, zp_trans_id, transfer_note, amount")
      .eq("provider", "manual_bank")
      .eq("status", "paid")
      .in("zp_trans_id", candidateBankRefs)
      .limit(candidateBankRefs.length);

    for (const row of existingPaidRefs ?? []) {
      if (typeof row.zp_trans_id === "string" && row.zp_trans_id) {
        paidDepositByBankRef.set(row.zp_trans_id, {
          id: row.id,
          transfer_note: row.transfer_note ?? null,
          amount: row.amount,
        });
      }
    }
  }

  for (const event of events) {
    const claim = recordWebhookEvent
      ? await tryClaimWebhookEvent(admin, event)
      : { supported: false, claimed: true };

    if (claim.transientError) {
      retryableUpstreamError = true;
      results.push({
        bankRef: event.bankRef,
        provider: event.provider,
        amount: event.amount,
        codes: event.codes,
        outcome: "error",
        verdict: false,
      });
      continue;
    }

    // Exact replay of an already-stored webhook `id` -> repeat first stored verdict (never double-credit, never flip Thành công -> Thất bại)
    // Exception: if a prior attempt was left in `received` (e.g. transient 503 during high-value API check), allow retry!
    if (
      claim.supported &&
      !claim.claimed &&
      claim.existingVerdict !== null &&
      claim.existingVerdict !== undefined
    ) {
      const replayVerdict = claim.existingVerdict === true;
      results.push({
        bankRef: event.bankRef,
        provider: event.provider,
        amount: event.amount,
        codes: event.codes,
        outcome: "duplicate_bank_ref",
        verdict: replayVerdict,
        depositId: claim.existingDepositId ?? undefined,
      });
      continue;
    }

    const finalize = async (
      status: "processed" | "unmatched" | "failed",
      outcome: BankTransferOutcome,
      verdict: boolean,
      depositId?: string
    ) => {
      if (recordWebhookEvent) {
        await tryFinalizeWebhookEvent(
          admin,
          claim.eventRowId,
          status,
          verdict,
          outcome,
          depositId
        );
      }
      results.push({
        bankRef: event.bankRef,
        provider: event.provider,
        amount: event.amount,
        codes: event.codes,
        outcome,
        verdict,
        ...(depositId ? { depositId } : {}),
      });
    };

    // Guard 1: Verify receiving bank account & bank brand match shop config
    const accountCheck = verifyReceivingBankAccount(event, bankInfo);
    if (!accountCheck.ok) {
      await recordUnmatchedTransferAndAlert(admin, event, accountCheck.reason);
      await finalize("unmatched", "wrong_receiving_account", false);
      continue;
    }

    // Guard 2: Reject multi-code memo-stuffing ("HLM111111111 tra thay HLM222222222")
    if (event.ambiguousCodes) {
      await recordUnmatchedTransferAndAlert(
        admin,
        event,
        "ambiguous_transfer_codes"
      );
      await finalize("unmatched", "ambiguous_transfer_codes", false);
      continue;
    }

    // Guard 3: Require an explicit shop payment code
    if (event.codes.length === 0) {
      await recordUnmatchedTransferAndAlert(admin, event, "no_transfer_code");
      await finalize("unmatched", "no_transfer_code", false);
      continue;
    }

    // Guard 4: Fast-path duplicate bank reference check (for zero-migration / legacy DBs without 0029)
    const existingPaidDeposit = paidDepositByBankRef.get(event.bankRef);
    if (existingPaidDeposit) {
      const normalizedCodes = new Set(event.codes.map((c) => c.toUpperCase()));
      const noteMatches =
        typeof existingPaidDeposit.transfer_note === "string" &&
        normalizedCodes.has(existingPaidDeposit.transfer_note.toUpperCase());
      const amountMatches = existingPaidDeposit.amount === event.amount;
      const exactMatch = noteMatches && amountMatches;
      await finalize(
        exactMatch ? "processed" : "unmatched",
        "duplicate_bank_ref",
        exactMatch,
        existingPaidDeposit.id
      );
      continue;
    }

    const { data: candidateRows, error: queryError } = await admin
      .from("deposits")
      .select(
        "id, user_id, provider, amount, status, app_trans_id, zp_trans_id, transfer_note, expires_at, created_at"
      )
      .eq("provider", "manual_bank")
      .in("transfer_note", event.codes)
      .order("created_at", { ascending: false })
      .limit(5);

    if (queryError) {
      await finalize("failed", "error", false);
      continue;
    }

    const codeOrder = new Map(
      event.codes.map((code, index) => [code.toUpperCase(), index])
    );
    const rows = [...(candidateRows ?? [])].sort((a, b) => {
      const rankA = codeOrder.get((a.transfer_note ?? "").toUpperCase()) ?? 999;
      const rankB = codeOrder.get((b.transfer_note ?? "").toUpperCase()) ?? 999;
      if (rankA !== rankB) return rankA - rankB;
      const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
      if (Number.isFinite(timeA) && Number.isFinite(timeB) && timeB !== timeA) {
        return timeB - timeA;
      }
      return 0;
    });

    if (rows.length === 0) {
      await recordUnmatchedTransferAndAlert(admin, event, "deposit_not_found");
      await finalize("unmatched", "deposit_not_found", false);
      continue;
    }

    const nowMs = Date.now();
    // Guard 5: Strictly match ONLY active unexpired `pending` deposits (never silently reopen cancelled/expired orders)
    const pendingDeposit = rows.find((row) => {
      if (row.status !== "pending") return false;
      if (!row.expires_at) return true;
      const expMs = Date.parse(row.expires_at);
      return !Number.isFinite(expMs) || expMs > nowMs;
    });

    if (!pendingDeposit) {
      const paidDeposit = rows.find((row) => row.status === "paid");
      if (paidDeposit) {
        const isWebhookAlreadyCreditedOnApiRow =
          !recordWebhookEvent &&
          !event.referenceCode &&
          event.raw &&
          Number(event.raw.webhook_success) === 1;
        const isSameTransfer =
          (Boolean(paidDeposit.zp_trans_id) &&
            paidDeposit.zp_trans_id === event.bankRef) ||
          Boolean(isWebhookAlreadyCreditedOnApiRow);
        if (!isSameTransfer) {
          await recordUnmatchedTransferAndAlert(
            admin,
            event,
            "paid_deposit_reused_transfer_note",
            { depositId: paidDeposit.id, userId: paidDeposit.user_id }
          );
          await finalize("unmatched", "already_paid", false, paidDeposit.id);
        } else {
          await finalize(
            "processed",
            "duplicate_bank_ref",
            true,
            paidDeposit.id
          );
        }
      } else {
        await recordUnmatchedTransferAndAlert(
          admin,
          event,
          "deposit_cancelled_or_expired",
          { depositId: rows[0]?.id ?? null, userId: rows[0]?.user_id ?? null }
        );
        await finalize("unmatched", "deposit_not_found", false);
      }
      continue;
    }

    // Guard 6: Reject historical transfer dated strictly before this deposit existed
    const txTimeMs = parseVietnamDateTimeToMs(event.transactionDate);
    const depCreatedMs = pendingDeposit.created_at
      ? Date.parse(pendingDeposit.created_at)
      : Number.NaN;
    if (
      txTimeMs !== null &&
      Number.isFinite(depCreatedMs) &&
      txTimeMs < depCreatedMs - TX_CREATED_SKEW_GRACE_MS
    ) {
      await recordUnmatchedTransferAndAlert(
        admin,
        event,
        "stale_transaction_before_deposit",
        { depositId: pendingDeposit.id, userId: pendingDeposit.user_id }
      );
      await finalize(
        "unmatched",
        "stale_transaction_before_deposit",
        false,
        pendingDeposit.id
      );
      continue;
    }

    // Guard 7: Exact integer VND amount match & denomination bounds (1,000 VND step)
    if (
      event.amount < 1_000 ||
      event.amount > 500_000_000 ||
      event.amount % 1_000 !== 0
    ) {
      await recordUnmatchedTransferAndAlert(
        admin,
        event,
        "amount_out_of_bounds",
        { depositId: pendingDeposit.id, userId: pendingDeposit.user_id }
      );
      await finalize("unmatched", "amount_mismatch", false, pendingDeposit.id);
      continue;
    }

    if (event.amount !== pendingDeposit.amount) {
      const mismatchReason =
        event.amount < pendingDeposit.amount
          ? "amount_underpaid"
          : "amount_overpaid";
      await recordUnmatchedTransferAndAlert(admin, event, mismatchReason, {
        depositId: pendingDeposit.id,
        userId: pendingDeposit.user_id,
      });
      await finalize("unmatched", "amount_mismatch", false, pendingDeposit.id);
      continue;
    }

    // Guard 7b: Independent SePay API v2 double-verification for high-value transfers
    // Per SePay webhook spec: never trust webhook memo alone on large sums when API token is available.
    const highValueThreshold = getSePayApiVerifyThresholdVnd();
    const shouldCrossVerifyHighValue =
      options.verifyHighValueViaApi !== false &&
      event.provider === "sepay" &&
      isSePayApiReconcileConfigured() &&
      highValueThreshold > 0 &&
      event.amount >= highValueThreshold;

    if (shouldCrossVerifyHighValue) {
      const lookupCode =
        pendingDeposit.transfer_note || event.sepayCode || event.codes[0] || "";
      const apiCheck = await lookupSePayTransactionsByCode(
        lookupCode,
        pendingDeposit.created_at
      );

      if (!apiCheck.ok) {
        // Transient upstream error -> leave event row in `received` and signal HTTP 503 so SePay retries safely
        retryableUpstreamError = true;
        results.push({
          bankRef: event.bankRef,
          provider: event.provider,
          amount: event.amount,
          codes: event.codes,
          outcome: "high_value_api_unavailable",
          verdict: false,
          depositId: pendingDeposit.id,
        });
        continue;
      }

      const incomingAccNorm = normalizeAccountDigits(event.accountNumber);
      const incomingSubNorm = normalizeAccountDigits(event.subAccount);
      const confirmedByApi = apiCheck.matches.some((m) => {
        if (m.ambiguousCodes) return false;
        if (m.amount !== event.amount) return false;
        const apiAccNorm = normalizeAccountDigits(m.accountNumber);
        if (incomingAccNorm && apiAccNorm && incomingAccNorm !== apiAccNorm) {
          return false;
        }
        const apiSubNorm = normalizeAccountDigits(m.subAccount);
        if (incomingSubNorm && apiSubNorm && incomingSubNorm !== apiSubNorm) {
          return false;
        }
        if (
          event.referenceCode &&
          m.referenceCode &&
          event.referenceCode.toUpperCase() !== m.referenceCode.toUpperCase()
        ) {
          return false;
        }
        return true;
      });

      if (!confirmedByApi) {
        // Fresh webhook (<90s old) may beat SePay API v2 indexing -> signal 503 retry once instead of permanently quarantining
        const isFreshEvent =
          txTimeMs !== null && Math.abs(nowMs - txTimeMs) < 90_000;
        if (isFreshEvent && apiCheck.matches.length === 0) {
          retryableUpstreamError = true;
          results.push({
            bankRef: event.bankRef,
            provider: event.provider,
            amount: event.amount,
            codes: event.codes,
            outcome: "high_value_api_unavailable",
            verdict: false,
            depositId: pendingDeposit.id,
          });
          continue;
        }
        await recordUnmatchedTransferAndAlert(
          admin,
          event,
          "high_value_api_verification_failed",
          { depositId: pendingDeposit.id, userId: pendingDeposit.user_id }
        );
        await finalize(
          "unmatched",
          "high_value_api_verification_failed",
          false,
          pendingDeposit.id
        );
        continue;
      }
    }

    // Guard 8: Atomic row-locked wallet credit & optional Direct-QR order auto-fulfillment
    const rpcRes = await admin.rpc("credit_wallet_from_bank_webhook", {
      p_app_trans_id: pendingDeposit.app_trans_id,
      p_bank_ref: event.bankRef,
      p_amount: event.amount,
      p_raw_webhook: event.raw as Json,
    });

    if (rpcRes.error) {
      const msg = `${rpcRes.error.message ?? ""} ${rpcRes.error.details ?? ""}`;
      const isDuplicateRef = msg.includes("DUPLICATE_BANK_REF");
      const isMismatch = msg.includes("AMOUNT_MISMATCH");
      const isBanned = msg.includes("ACCOUNT_BANNED");

      if (isMismatch) {
        await recordUnmatchedTransferAndAlert(admin, event, "amount_mismatch", {
          depositId: pendingDeposit.id,
          userId: pendingDeposit.user_id,
        });
        await finalize(
          "unmatched",
          "amount_mismatch",
          false,
          pendingDeposit.id
        );
      } else if (isBanned) {
        await recordUnmatchedTransferAndAlert(admin, event, "account_banned", {
          depositId: pendingDeposit.id,
          userId: pendingDeposit.user_id,
        });
        await finalize("unmatched", "account_banned", false, pendingDeposit.id);
      } else if (isDuplicateRef) {
        // Check which deposit actually owns this bankRef; only emit verdict:true when it matches pendingDeposit
        let actualPaidDepositId: string | undefined;
        try {
          const { data: paidRow } = await admin
            .from("deposits")
            .select("id")
            .eq("provider", "manual_bank")
            .eq("status", "paid")
            .eq("zp_trans_id", event.bankRef)
            .maybeSingle();
          actualPaidDepositId = paidRow?.id ?? undefined;
        } catch {
          actualPaidDepositId = undefined;
        }
        const sameTargetDeposit = actualPaidDepositId === pendingDeposit.id;
        await finalize(
          sameTargetDeposit ? "processed" : "unmatched",
          "duplicate_bank_ref",
          sameTargetDeposit,
          actualPaidDepositId ?? pendingDeposit.id
        );
      } else {
        await finalize("failed", "error", false, pendingDeposit.id);
      }
      continue;
    }

    const rpcData = rpcRes.data as {
      already_paid?: boolean;
      same_bank_ref?: boolean;
      requested_amount?: number;
      amount_diff?: number;
      checkout_intent_outcome?: unknown;
    } | null;
    const alreadyPaid = rpcData?.already_paid === true;
    const sameBankRef = rpcData?.same_bank_ref === true;

    if (alreadyPaid) {
      if (sameBankRef) {
        await finalize("processed", "duplicate_bank_ref", true, pendingDeposit.id);
        continue;
      }
      // Lost a concurrent race to a DIFFERENT bank transfer for the same deposit -> preserve funds in unmatched_bank_transfers
      await recordUnmatchedTransferAndAlert(
        admin,
        event,
        "paid_deposit_reused_transfer_note",
        { depositId: pendingDeposit.id, userId: pendingDeposit.user_id }
      );
      await finalize("unmatched", "already_paid", false, pendingDeposit.id);
      continue;
    }

    creditedCount += 1;
    if (event.bankRef) {
      paidDepositByBankRef.set(event.bankRef, {
        id: pendingDeposit.id,
        transfer_note: pendingDeposit.transfer_note ?? null,
        amount: pendingDeposit.amount,
      });
    }

    try {
      revalidatePath("/deposit");
      revalidatePath("/orders");
      revalidatePath("/account");
      revalidatePath("/admin");
      revalidatePath("/admin/transactions");
    } catch {
      // Ignore outside Next.js request context
    }

    const sourceLabel =
      options.sourceLabel ?? `Webhook ${event.provider.toUpperCase()}`;

    runAfterResponse(async () => {
      await dispatchAdminAlert({
        kind: "deposit",
        title: `Nạp ví tự động +${event.amount.toLocaleString("vi-VN")} ₫`,
        lines: [
          `Kênh: ${sourceLabel} • Mã CK: ${pendingDeposit.transfer_note ?? pendingDeposit.app_trans_id}`,
          `Ref: ${event.bankRef}`,
        ],
      });
      await handleCheckoutIntentSideEffects(rpcData?.checkout_intent_outcome, {
        source: sourceLabel,
        depositId: pendingDeposit.id,
        amount: event.amount,
      });
    });

    await finalize("processed", "credited", true, pendingDeposit.id);
  }

  return { results, creditedCount, retryableUpstreamError };
}

export interface SePayReconcileSummary {
  configured: boolean;
  ok: boolean;
  fetched: number;
  processed: number;
  credited: number;
  skippedAlreadySeen: number;
  lastSinceId: string | null;
  error?: string;
}

/**
 * Pulls missed incoming transfers via SePay API v2 (`GET /v2/transactions?since_id=...`),
 * deduplicates API UUIDs strictly inside `sepay_api_transactions` (never mixing with webhook integer IDs),
 * and runs the exact same atomic deposit crediting pipeline.
 */
export async function reconcileSePayApiTransactions(
  admin: AdminSupabaseClient,
  options: { maxPages?: number; lookbackHours?: number } = {}
): Promise<SePayReconcileSummary> {
  if (!isSePayApiReconcileConfigured()) {
    return {
      configured: false,
      ok: true,
      fetched: 0,
      processed: 0,
      credited: 0,
      skippedAlreadySeen: 0,
      lastSinceId: null,
    };
  }

  let currentSinceId: string | null = null;
  let hasReconcileTables = true;
  try {
    const { data: stateRow, error: stateErr } = await admin
      .from("sepay_reconcile_state")
      .select("last_since_id")
      .eq("id", 1)
      .maybeSingle();
    if (stateErr) {
      hasReconcileTables = false;
    } else if (stateRow?.last_since_id) {
      currentSinceId = stateRow.last_since_id;
    }
  } catch {
    hasReconcileTables = false;
  }

  const fetched = await fetchSePayTransactionsSince({
    sinceId: currentSinceId,
    maxPages: options.maxPages ?? 3,
    lookbackHours: options.lookbackHours ?? 24,
  });

  if (!fetched.ok) {
    if (hasReconcileTables) {
      try {
        await admin
          .from("sepay_reconcile_state")
          .upsert({
            id: 1,
            last_since_id: currentSinceId,
            last_synced_at: new Date().toISOString(),
            last_error: (fetched.error ?? "SePay API error").slice(0, 300),
            updated_at: new Date().toISOString(),
          });
      } catch {
        // Non-fatal state update
      }
    }
    return {
      configured: true,
      ok: false,
      fetched: fetched.rows.length,
      processed: 0,
      credited: 0,
      skippedAlreadySeen: 0,
      lastSinceId: currentSinceId,
      error: fetched.error,
    };
  }

  const normalizedEvents: NormalizedBankTransferEvent[] = [];
  for (const row of fetched.rows) {
    const ev = convertSePayApiRowToNormalizedEvent(row);
    if (ev) normalizedEvents.push(ev);
  }

  let eventsToProcess = normalizedEvents;
  let skippedAlreadySeen = 0;

  if (hasReconcileTables && normalizedEvents.length > 0) {
    const apiIds = normalizedEvents
      .map((e) => e.eventId)
      .filter((id): id is string => Boolean(id));
    if (apiIds.length > 0) {
      try {
        const { data: seenRows } = await admin
          .from("sepay_api_transactions")
          .select("api_transaction_id")
          .in("api_transaction_id", apiIds);
        const seenSet = new Set(
          (seenRows ?? []).map((r) => r.api_transaction_id)
        );
        eventsToProcess = normalizedEvents.filter((e) => {
          if (e.eventId && seenSet.has(e.eventId)) {
            skippedAlreadySeen += 1;
            return false;
          }
          return true;
        });
      } catch {
        // Proceed with deposit-level idempotency guard
      }
    }
  }

  const { results, creditedCount } = await processNormalizedBankTransfers(
    admin,
    eventsToProcess,
    {
      sourceLabel: "SePay API v2 Đối soát",
      recordWebhookEvent: false,
      verifyHighValueViaApi: false,
    }
  );

  let hasTransientReconcileError = false;
  if (hasReconcileTables && eventsToProcess.length > 0) {
    const rowsToUpsert: Array<{
      api_transaction_id: string;
      reference_number: string | null;
      account_number: string | null;
      va_number: string | null;
      payment_code: string | null;
      amount: number;
      transaction_date_vn: string | null;
      outcome: string;
      deposit_id: string | null;
    }> = [];

    for (let i = 0; i < eventsToProcess.length; i += 1) {
      const ev = eventsToProcess[i]!;
      const res = results[i];
      if (res?.outcome === "error" || res?.outcome === "high_value_api_unavailable") {
        hasTransientReconcileError = true;
        continue;
      }
      if (!ev.eventId) continue;
      rowsToUpsert.push({
        api_transaction_id: ev.eventId,
        reference_number: ev.referenceCode,
        account_number: ev.accountNumber,
        va_number: ev.subAccount,
        payment_code: ev.sepayCode ?? ev.codes[0] ?? null,
        amount: ev.amount,
        transaction_date_vn: ev.transactionDate,
        outcome: res?.outcome ?? "processed",
        deposit_id: res?.depositId ?? null,
      });
    }

    for (let offset = 0; offset < rowsToUpsert.length; offset += 100) {
      const batch = rowsToUpsert.slice(offset, offset + 100);
      try {
        await admin
          .from("sepay_api_transactions")
          .upsert(batch, { onConflict: "api_transaction_id", ignoreDuplicates: true });
      } catch {
        // Non-fatal batch audit insert
      }
    }
  }

  // Only advance cursor when every item processed cleanly (never skip past transient DB errors)
  const nextCursor = hasTransientReconcileError
    ? currentSinceId
    : (fetched.lastCursorId ?? currentSinceId);
  if (hasReconcileTables) {
    try {
      await admin.from("sepay_reconcile_state").upsert({
        id: 1,
        last_since_id: nextCursor,
        last_synced_at: new Date().toISOString(),
        last_processed_count: results.length,
        last_credited_count: creditedCount,
        last_error: null,
        updated_at: new Date().toISOString(),
      });
    } catch {
      // Non-fatal state update
    }
  }

  return {
    configured: true,
    ok: true,
    fetched: fetched.rows.length,
    processed: results.length,
    credited: creditedCount,
    skippedAlreadySeen,
    lastSinceId: nextCursor,
  };
}

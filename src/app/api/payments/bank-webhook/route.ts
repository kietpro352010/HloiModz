import { NextResponse, type NextRequest } from "next/server";
import {
  extractClientIpFromHeaders,
  peekL1AuthFailureShield,
  readBoundedJsonBody,
  recordL1AuthFailure,
} from "@/lib/http/request-guard";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import {
  isBankWebhookConfigured,
  parseBankWebhookPayload,
  verifyBankWebhookAuth,
} from "@/lib/payments/bank-webhook";
import { handleCheckoutIntentSideEffects } from "@/lib/payments/checkout-intent-side-effects";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { runAfterResponse } from "@/lib/utils/after-response";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
} as const;

function jsonNoStore(body: unknown, init?: ResponseInit): NextResponse {
  return NextResponse.json(body, {
    ...init,
    headers: {
      ...NO_STORE_HEADERS,
      ...(init?.headers ?? {}),
    },
  });
}

interface WebhookProcessItemResult {
  bankRef: string;
  provider: "sepay" | "casso";
  amount: number;
  codes: string[];
  outcome:
    | "credited"
    | "already_paid"
    | "duplicate_bank_ref"
    | "amount_mismatch"
    | "no_transfer_code"
    | "deposit_not_found"
    | "error";
  depositId?: string;
}

const EXPIRED_DEPOSIT_WEBHOOK_GRACE_MS = 48 * 60 * 60 * 1000;

function isMissingBankWebhookRpcError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as Record<string, unknown>;
  const code = String(record.code ?? "");
  const message = `${String(record.message ?? "")} ${String(record.details ?? "")} ${String(record.hint ?? "")}`;
  return (
    code === "PGRST202" ||
    code === "42883" ||
    message.includes("credit_wallet_from_bank_webhook")
  );
}

async function recordUnmatchedTransferAndAlert(
  admin: NonNullable<ReturnType<typeof tryCreateAdminClient>>,
  event: {
    provider: "sepay" | "casso";
    bankRef: string;
    amount: number;
    content: string;
    codes: string[];
    raw: Record<string, unknown>;
  },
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

  runAfterResponse(() =>
    dispatchAdminAlert({
      kind: "deposit",
      title: `Giao dịch ngân hàng cần đối soát tay (+${event.amount.toLocaleString("vi-VN")} ₫)`,
      lines: [
        `Kênh: ${event.provider.toUpperCase()} • Lý do: ${reason}`,
        `Ref: ${event.bankRef}`,
        ...(event.content ? [`Nội dung CK: ${event.content.slice(0, 140)}`] : []),
      ],
    })
  );
}

export async function POST(request: NextRequest) {
  if (!isBankWebhookConfigured()) {
    return jsonNoStore(
      { success: false, error: "bank webhook is not configured" },
      { status: 503 }
    );
  }

  const clientIp = extractClientIpFromHeaders(request.headers);
  const preAuthRl = peekL1AuthFailureShield("bank-webhook-auth", clientIp);
  if (!preAuthRl.allowed) {
    return jsonNoStore(
      { success: false, error: "too many unauthorized webhook attempts" },
      {
        status: 429,
        headers: { "Retry-After": String(preAuthRl.retryAfterSeconds) },
      }
    );
  }

  if (!verifyBankWebhookAuth(request.headers)) {
    const failedRl = recordL1AuthFailure("bank-webhook-auth", clientIp);
    if (!failedRl.allowed) {
      return jsonNoStore(
        { success: false, error: "too many unauthorized webhook attempts" },
        {
          status: 429,
          headers: { "Retry-After": String(failedRl.retryAfterSeconds) },
        }
      );
    }
    return jsonNoStore(
      { success: false, error: "unauthorized" },
      { status: 401 }
    );
  }

  const parsedBody = await readBoundedJsonBody(request, 131_072);
  if (!parsedBody.ok) {
    return jsonNoStore(
      {
        success: false,
        error:
          parsedBody.reason === "payload_too_large"
            ? "payload too large"
            : "invalid json payload",
      },
      { status: parsedBody.status }
    );
  }

  const body = parsedBody.data;

  const events = parseBankWebhookPayload(body);
  if (events.length === 0) {
    return jsonNoStore({
      success: true,
      processed: 0,
      credited: 0,
      results: [] as WebhookProcessItemResult[],
    });
  }

  const admin = tryCreateAdminClient();
  if (!admin) {
    return jsonNoStore(
      { success: false, error: "database temporarily unavailable" },
      { status: 503 }
    );
  }

  const results: WebhookProcessItemResult[] = [];
  let creditedCount = 0;

  // Batch-deduplicate already-credited bank reference IDs in a single query (N+1 -> 1)
  const candidateBankRefs = Array.from(
    new Set(
      events
        .filter((e) => e.codes.length > 0 && Boolean(e.bankRef))
        .map((e) => e.bankRef)
    )
  );
  const paidDepositIdByBankRef = new Map<string, string>();
  if (candidateBankRefs.length > 0) {
    const { data: existingPaidRefs } = await admin
      .from("deposits")
      .select("id, zp_trans_id")
      .eq("provider", "manual_bank")
      .eq("status", "paid")
      .in("zp_trans_id", candidateBankRefs)
      .limit(candidateBankRefs.length);

    for (const row of existingPaidRefs ?? []) {
      if (typeof row.zp_trans_id === "string" && row.zp_trans_id) {
        paidDepositIdByBankRef.set(row.zp_trans_id, row.id);
      }
    }
  }

  for (const event of events) {
    if (event.codes.length === 0) {
      await recordUnmatchedTransferAndAlert(admin, event, "no_transfer_code");
      results.push({
        bankRef: event.bankRef,
        provider: event.provider,
        amount: event.amount,
        codes: [],
        outcome: "no_transfer_code",
      });
      continue;
    }

    const existingPaidDepositId = paidDepositIdByBankRef.get(event.bankRef);
    if (existingPaidDepositId) {
      results.push({
        bankRef: event.bankRef,
        provider: event.provider,
        amount: event.amount,
        codes: event.codes,
        outcome: "duplicate_bank_ref",
        depositId: existingPaidDepositId,
      });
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
      results.push({
        bankRef: event.bankRef,
        provider: event.provider,
        amount: event.amount,
        codes: event.codes,
        outcome: "error",
      });
      continue;
    }

    const codeOrder = new Map(
      event.codes.map((code, index) => [code.toUpperCase(), index])
    );
    const rows = [...(candidateRows ?? [])].sort((a, b) => {
      const rankA =
        codeOrder.get((a.transfer_note ?? "").toUpperCase()) ?? 999;
      const rankB =
        codeOrder.get((b.transfer_note ?? "").toUpperCase()) ?? 999;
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
      results.push({
        bankRef: event.bankRef,
        provider: event.provider,
        amount: event.amount,
        codes: event.codes,
        outcome: "deposit_not_found",
      });
      continue;
    }

    const nowMs = Date.now();
    const pendingDeposit =
      rows.find((row) => row.status === "pending") ??
      rows.find(
        (row) =>
          row.status === "expired" &&
          Number.isFinite(new Date(row.expires_at).getTime()) &&
          nowMs - new Date(row.expires_at).getTime() <=
            EXPIRED_DEPOSIT_WEBHOOK_GRACE_MS
      );

    if (!pendingDeposit) {
      const paidDeposit = rows.find((row) => row.status === "paid");
      if (paidDeposit) {
        if (paidDeposit.zp_trans_id !== event.bankRef) {
          await recordUnmatchedTransferAndAlert(
            admin,
            event,
            "paid_deposit_reused_transfer_note",
            { depositId: paidDeposit.id, userId: paidDeposit.user_id }
          );
        }
      } else {
        await recordUnmatchedTransferAndAlert(
          admin,
          event,
          "deposit_cancelled_or_stale",
          { depositId: rows[0]?.id ?? null, userId: rows[0]?.user_id ?? null }
        );
      }
      results.push({
        bankRef: event.bankRef,
        provider: event.provider,
        amount: event.amount,
        codes: event.codes,
        outcome: paidDeposit ? "already_paid" : "deposit_not_found",
        depositId: paidDeposit?.id,
      });
      continue;
    }

    if (event.amount < 1_000 || event.amount > 500_000_000) {
      await recordUnmatchedTransferAndAlert(
        admin,
        event,
        "amount_out_of_bounds",
        { depositId: pendingDeposit.id, userId: pendingDeposit.user_id }
      );
      results.push({
        bankRef: event.bankRef,
        provider: event.provider,
        amount: event.amount,
        codes: event.codes,
        outcome: "amount_mismatch",
        depositId: pendingDeposit.id,
      });
      continue;
    }

    let rpcRes = await admin.rpc("credit_wallet_from_bank_webhook", {
      p_app_trans_id: pendingDeposit.app_trans_id,
      p_bank_ref: event.bankRef,
      p_amount: event.amount,
      p_raw_webhook: event.raw as Json,
    });

    // Zero-migration fallback for databases still on v4.2 schema (0001..0008)
    if (rpcRes.error && isMissingBankWebhookRpcError(rpcRes.error)) {
      if (pendingDeposit.amount !== event.amount) {
        results.push({
          bankRef: event.bankRef,
          provider: event.provider,
          amount: event.amount,
          codes: event.codes,
          outcome: "amount_mismatch",
          depositId: pendingDeposit.id,
        });
        continue;
      }
      rpcRes = await admin.rpc("credit_wallet_from_zalopay", {
        p_app_trans_id: pendingDeposit.app_trans_id,
        p_zp_trans_id: event.bankRef,
        p_amount: event.amount,
        p_raw_callback: event.raw as Json,
      });
    }

    if (rpcRes.error) {
      const msg = `${rpcRes.error.message ?? ""} ${rpcRes.error.details ?? ""}`;
      const isDuplicateRef = msg.includes("DUPLICATE_BANK_REF");
      const isMismatch = msg.includes("AMOUNT_MISMATCH");
      if (isMismatch) {
        await recordUnmatchedTransferAndAlert(admin, event, "amount_mismatch", {
          depositId: pendingDeposit.id,
          userId: pendingDeposit.user_id,
        });
      }
      results.push({
        bankRef: event.bankRef,
        provider: event.provider,
        amount: event.amount,
        codes: event.codes,
        outcome: isDuplicateRef
          ? "duplicate_bank_ref"
          : isMismatch
            ? "amount_mismatch"
            : "error",
        depositId: pendingDeposit.id,
      });
      continue;
    }

    const rpcData = rpcRes.data as {
      already_paid?: boolean;
      requested_amount?: number;
      amount_diff?: number;
      checkout_intent_outcome?: unknown;
    } | null;
    const alreadyPaid = rpcData?.already_paid === true;
    if (!alreadyPaid) {
      creditedCount += 1;
      const diff = typeof rpcData?.amount_diff === "number" ? rpcData.amount_diff : 0;
      const diffTag =
        diff > 0
          ? ` (Chuyển dư +${diff.toLocaleString("vi-VN")} ₫)`
          : diff < 0
            ? ` (Chuyển thiếu ${Math.abs(diff).toLocaleString("vi-VN")} ₫)`
            : "";

      runAfterResponse(async () => {
        await dispatchAdminAlert({
          kind: "deposit",
          title: `Nạp ví tự động +${event.amount.toLocaleString("vi-VN")} ₫${diffTag}`,
          lines: [
            `Kênh: ${event.provider.toUpperCase()} • Mã CK: ${pendingDeposit.transfer_note ?? pendingDeposit.app_trans_id}`,
            `Ref: ${event.bankRef}`,
          ],
        });
        await handleCheckoutIntentSideEffects(
          rpcData?.checkout_intent_outcome,
          {
            source: `Webhook ${event.provider.toUpperCase()}`,
            depositId: pendingDeposit.id,
            amount: event.amount,
          }
        );
      });
    }

    if (event.bankRef) {
      paidDepositIdByBankRef.set(event.bankRef, pendingDeposit.id);
    }

    results.push({
      bankRef: event.bankRef,
      provider: event.provider,
      amount: event.amount,
      codes: event.codes,
      outcome: alreadyPaid ? "already_paid" : "credited",
      depositId: pendingDeposit.id,
    });
  }

  return jsonNoStore({
    success: true,
    processed: results.length,
    credited: creditedCount,
    results,
  });
}

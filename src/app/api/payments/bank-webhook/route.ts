import { NextResponse, type NextRequest } from "next/server";
import { readBoundedJsonBody } from "@/lib/http/request-guard";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import {
  isBankWebhookConfigured,
  parseBankWebhookPayload,
  verifyBankWebhookAuth,
} from "@/lib/payments/bank-webhook";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { runAfterResponse } from "@/lib/utils/after-response";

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

export async function POST(request: NextRequest) {
  if (!isBankWebhookConfigured()) {
    return NextResponse.json(
      { success: false, error: "bank webhook is not configured" },
      { status: 503 }
    );
  }

  if (!verifyBankWebhookAuth(request.headers)) {
    return NextResponse.json(
      { success: false, error: "unauthorized" },
      { status: 401 }
    );
  }

  const parsedBody = await readBoundedJsonBody(request, 131_072);
  if (!parsedBody.ok) {
    return NextResponse.json(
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
    return NextResponse.json({
      success: true,
      processed: 0,
      credited: 0,
      results: [] as WebhookProcessItemResult[],
    });
  }

  const admin = tryCreateAdminClient();
  if (!admin) {
    return NextResponse.json(
      { success: false, error: "database temporarily unavailable" },
      { status: 503 }
    );
  }

  const results: WebhookProcessItemResult[] = [];
  let creditedCount = 0;

  for (const event of events) {
    if (event.codes.length === 0) {
      results.push({
        bankRef: event.bankRef,
        provider: event.provider,
        amount: event.amount,
        codes: [],
        outcome: "no_transfer_code",
      });
      continue;
    }

    // Deduplicate against already-credited bank reference IDs first
    const { data: existingRefRow } = await admin
      .from("deposits")
      .select("id")
      .eq("provider", "manual_bank")
      .eq("status", "paid")
      .eq("zp_trans_id", event.bankRef)
      .limit(1)
      .maybeSingle();

    if (existingRefRow) {
      results.push({
        bankRef: event.bankRef,
        provider: event.provider,
        amount: event.amount,
        codes: event.codes,
        outcome: "duplicate_bank_ref",
        depositId: existingRefRow.id,
      });
      continue;
    }

    const { data: candidateRows, error: queryError } = await admin
      .from("deposits")
      .select("*")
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

    const rows = candidateRows ?? [];
    if (rows.length === 0) {
      results.push({
        bankRef: event.bankRef,
        provider: event.provider,
        amount: event.amount,
        codes: event.codes,
        outcome: "deposit_not_found",
      });
      continue;
    }

    const pendingDeposit = rows.find((row) => row.status === "pending");
    if (!pendingDeposit) {
      const paidDeposit = rows.find((row) => row.status === "paid");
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
      results.push({
        bankRef: event.bankRef,
        provider: event.provider,
        amount: event.amount,
        codes: event.codes,
        outcome: msg.includes("DUPLICATE_BANK_REF")
          ? "duplicate_bank_ref"
          : msg.includes("AMOUNT_MISMATCH")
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

      runAfterResponse(() =>
        dispatchAdminAlert({
          kind: "deposit",
          title: `Nạp ví tự động +${event.amount.toLocaleString("vi-VN")} ₫${diffTag}`,
          lines: [
            `Kênh: ${event.provider.toUpperCase()} • Mã CK: ${pendingDeposit.transfer_note ?? pendingDeposit.app_trans_id}`,
            `Ref: ${event.bankRef}`,
          ],
        })
      );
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

  return NextResponse.json({
    success: true,
    processed: results.length,
    credited: creditedCount,
    results,
  });
}

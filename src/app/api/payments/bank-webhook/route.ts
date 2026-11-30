import { NextResponse, type NextRequest } from "next/server";
import {
  isBankWebhookConfigured,
  parseBankWebhookPayload,
  verifyBankWebhookAuth,
} from "@/lib/payments/bank-webhook";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";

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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: "invalid json payload" },
      { status: 400 }
    );
  }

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

    if (pendingDeposit.amount !== event.amount) {
      try {
        await admin
          .from("deposits")
          .update({
            error_note: `Nhận chuyển khoản tự động nhưng lệch số tiền (nhận ${event.amount.toLocaleString("vi-VN")} ₫ / yêu cầu ${pendingDeposit.amount.toLocaleString("vi-VN")} ₫) — chờ Admin kiểm tra`,
            zp_trans_id: event.bankRef,
            raw_callback: event.raw as Json,
          })
          .eq("id", pendingDeposit.id)
          .eq("status", "pending");
      } catch {
        // Giữ nguyên đơn ở trạng thái pending nếu không thể ghi chú lệch tiền
      }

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

    const rpcData = rpcRes.data as { already_paid?: boolean } | null;
    const alreadyPaid = rpcData?.already_paid === true;
    if (!alreadyPaid) {
      creditedCount += 1;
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

import { NextResponse, type NextRequest } from "next/server";
import {
  extractClientIpFromHeaders,
  peekL1AuthFailureShield,
  readBoundedJsonBody,
  recordL1AuthFailure,
} from "@/lib/http/request-guard";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import { handleCheckoutIntentSideEffects } from "@/lib/payments/checkout-intent-side-effects";
import {
  ZaloPayProvider,
  isZaloPayAmountMismatchError,
} from "@/lib/payments/zalopay";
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

const DETERMINISTIC_BUSINESS_ERRORS = [
  "DEPOSIT_NOT_FOUND",
  "AMOUNT_MISMATCH",
  "DEPOSIT_NOT_PAYABLE",
  "USER_NOT_FOUND",
];

function isDeterministicRpcError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as Record<string, unknown>;
  const text = `${String(record.message ?? "")} ${String(record.details ?? "")}`;
  return DETERMINISTIC_BUSINESS_ERRORS.some((code) => text.includes(code));
}

export async function POST(request: NextRequest) {
  const clientIp = extractClientIpFromHeaders(request.headers);
  const preRl = peekL1AuthFailureShield("zalopay-cb-bad", clientIp);
  if (!preRl.allowed) {
    return jsonNoStore(
      {
        return_code: -1,
        return_message: "too many invalid callbacks",
      },
      {
        status: 429,
        headers: { "Retry-After": String(preRl.retryAfterSeconds) },
      }
    );
  }

  const parsedBody = await readBoundedJsonBody(request, 65_536);
  if (!parsedBody.ok) {
    recordL1AuthFailure("zalopay-cb-bad", clientIp);
    return jsonNoStore({
      return_code: -1,
      return_message:
        parsedBody.reason === "payload_too_large"
          ? "payload too large"
          : "invalid json payload",
    });
  }
  const body = parsedBody.data;

  if (!ZaloPayProvider.isConfigured()) {
    return jsonNoStore({
      return_code: -1,
      return_message: "zalopay is not configured",
    });
  }

  const verified = ZaloPayProvider.verifyCallback(body);
  if (!verified.valid || !verified.data) {
    recordL1AuthFailure("zalopay-cb-bad", clientIp);
    return jsonNoStore({
      return_code: -1,
      return_message:
        verified.reason === "mac_mismatch"
          ? "mac not equal"
          : "invalid callback data",
    });
  }

  const admin = tryCreateAdminClient();
  if (!admin) {
    return jsonNoStore({
      return_code: 0,
      return_message: "database temporarily unavailable",
    });
  }

  try {
    const { data: rpcData, error } = await admin.rpc(
      "credit_wallet_from_zalopay",
      {
        p_app_trans_id: verified.data.appTransId,
        p_zp_trans_id: verified.data.zpTransId,
        p_amount: verified.data.amount,
        p_raw_callback: verified.data.rawData as Json,
      }
    );

    if (error) {
      const errText = `${String(error.message ?? "")} ${String(error.details ?? "")}`;
      const isMismatch = isZaloPayAmountMismatchError(error);
      const isNotPayable = errText.includes("DEPOSIT_NOT_PAYABLE");

      if (isMismatch) {
        try {
          await admin
            .from("deposits")
            .update({
              error_note:
                "Sai lệch số tiền callback/query so với giao dịch gốc (AMOUNT_MISMATCH)",
              raw_callback: verified.data.rawData as Json,
            })
            .eq("app_trans_id", verified.data.appTransId)
            .eq("status", "pending");
        } catch {
          // Không làm gián đoạn mã phản hồi chuẩn ZaloPay khi cập nhật ghi chú
        }
      }

      if (isMismatch || isNotPayable) {
        const appTransId = verified.data.appTransId;
        const zpTransId = verified.data.zpTransId || appTransId;
        const amount = verified.data.amount;
        const reason = isMismatch ? "zalopay_amount_mismatch" : "zalopay_deposit_not_payable";

        let matchedDepositId: string | null = null;
        let matchedUserId: string | null = null;
        try {
          const { data: matchedDep } = await admin
            .from("deposits")
            .select("id, user_id")
            .eq("app_trans_id", appTransId)
            .maybeSingle();
          if (matchedDep) {
            matchedDepositId =
              typeof matchedDep.id === "string" ? matchedDep.id : null;
            matchedUserId =
              typeof matchedDep.user_id === "string"
                ? matchedDep.user_id
                : null;
          }
        } catch {
          // Safe fallback for minimal unit-test mocks
        }

        try {
          if (typeof (admin as { rpc?: unknown }).rpc === "function") {
            await admin.rpc("record_unmatched_bank_transfer", {
              p_provider: "zalopay",
              p_bank_ref: zpTransId,
              p_amount: amount,
              p_transfer_content: `ZaloPay callback ${appTransId}`,
              p_extracted_codes: [appTransId],
              p_reason: reason,
              p_matched_deposit_id: matchedDepositId,
              p_matched_user_id: matchedUserId,
              p_raw_payload: verified.data.rawData as Json,
            });
          }
        } catch {
          // Bỏ qua lỗi ghi inbox phụ trợ để giữ phản hồi chuẩn ZaloPay
        }

        runAfterResponse(() =>
          dispatchAdminAlert({
            kind: "deposit",
            title: `Cảnh báo ZaloPay cần đối soát (+${amount.toLocaleString("vi-VN")} ₫)`,
            lines: [
              `Mã GD: ${appTransId} • Lý do: ${reason}`,
              ...(verified.data?.zpTransId
                ? [`ZaloPay Trans ID: ${verified.data.zpTransId}`]
                : []),
            ],
          })
        );
      }

      if (isDeterministicRpcError(error)) {
        return jsonNoStore({
          return_code: -1,
          return_message: "deposit validation failed",
        });
      }
      return jsonNoStore({
        return_code: 0,
        return_message: "temporary database error",
      });
    }

    const rpcRecord =
      rpcData !== null &&
      typeof rpcData === "object" &&
      !Array.isArray(rpcData)
        ? (rpcData as Record<string, unknown>)
        : null;
    const alreadyPaid = rpcRecord?.already_paid === true;

    if (!alreadyPaid) {
      const appTransId = verified.data.appTransId;
      const zpTransId = verified.data.zpTransId;
      const amount = verified.data.amount;
      const intentOutcome = rpcRecord?.checkout_intent_outcome;
      const depositId =
        typeof rpcRecord?.deposit_id === "string" ? rpcRecord.deposit_id : null;

      runAfterResponse(async () => {
        await dispatchAdminAlert({
          kind: "deposit",
          title: `Nạp ví ZaloPay +${amount.toLocaleString("vi-VN")} ₫`,
          lines: [
            `Mã giao dịch: ${appTransId}`,
            ...(zpTransId ? [`ZaloPay Trans ID: ${zpTransId}`] : []),
          ],
        });
        await handleCheckoutIntentSideEffects(intentOutcome, {
          source: "ZaloPay Callback",
          depositId,
          amount,
        });
      });
    }

    return jsonNoStore({
      return_code: 1,
      return_message: "success",
    });
  } catch {
    return jsonNoStore({
      return_code: 0,
      return_message: "unexpected error",
    });
  }
}

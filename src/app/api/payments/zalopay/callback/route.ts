import { NextResponse, type NextRequest } from "next/server";
import { readBoundedJsonBody } from "@/lib/http/request-guard";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import {
  ZaloPayProvider,
  isZaloPayAmountMismatchError,
} from "@/lib/payments/zalopay";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { runAfterResponse } from "@/lib/utils/after-response";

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
  const parsedBody = await readBoundedJsonBody(request, 65_536);
  if (!parsedBody.ok) {
    return NextResponse.json({
      return_code: -1,
      return_message:
        parsedBody.reason === "payload_too_large"
          ? "payload too large"
          : "invalid json payload",
    });
  }
  const body = parsedBody.data;

  if (!ZaloPayProvider.isConfigured()) {
    return NextResponse.json({
      return_code: -1,
      return_message: "zalopay is not configured",
    });
  }

  const verified = ZaloPayProvider.verifyCallback(body);
  if (!verified.valid || !verified.data) {
    return NextResponse.json({
      return_code: -1,
      return_message:
        verified.reason === "mac_mismatch"
          ? "mac not equal"
          : "invalid callback data",
    });
  }

  const admin = tryCreateAdminClient();
  if (!admin) {
    return NextResponse.json({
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
      if (isZaloPayAmountMismatchError(error)) {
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

      if (isDeterministicRpcError(error)) {
        return NextResponse.json({
          return_code: -1,
          return_message: "deposit validation failed",
        });
      }
      return NextResponse.json({
        return_code: 0,
        return_message: "temporary database error",
      });
    }

    const alreadyPaid =
      rpcData !== null &&
      typeof rpcData === "object" &&
      !Array.isArray(rpcData) &&
      (rpcData as Record<string, unknown>).already_paid === true;

    if (!alreadyPaid) {
      const appTransId = verified.data.appTransId;
      const zpTransId = verified.data.zpTransId;
      const amount = verified.data.amount;
      runAfterResponse(() =>
        dispatchAdminAlert({
          kind: "deposit",
          title: `Nạp ví ZaloPay +${amount.toLocaleString("vi-VN")} ₫`,
          lines: [
            `Mã giao dịch: ${appTransId}`,
            ...(zpTransId ? [`ZaloPay Trans ID: ${zpTransId}`] : []),
          ],
        })
      );
    }

    return NextResponse.json({
      return_code: 1,
      return_message: "success",
    });
  } catch {
    return NextResponse.json({
      return_code: 0,
      return_message: "unexpected error",
    });
  }
}

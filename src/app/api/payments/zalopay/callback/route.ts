import { NextResponse, type NextRequest } from "next/server";
import {
  ZaloPayProvider,
  isZaloPayAmountMismatchError,
} from "@/lib/payments/zalopay";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";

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
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({
      return_code: -1,
      return_message: "invalid json payload",
    });
  }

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
    const { error } = await admin.rpc("credit_wallet_from_zalopay", {
      p_app_trans_id: verified.data.appTransId,
      p_zp_trans_id: verified.data.zpTransId,
      p_amount: verified.data.amount,
      p_raw_callback: verified.data.rawData as Json,
    });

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

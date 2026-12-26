import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { readBoundedJsonBody } from "@/lib/http/request-guard";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import { verifyChargingWsV2CallbackSign } from "@/lib/payments/card-gateway";
import { handleCheckoutIntentSideEffects } from "@/lib/payments/checkout-intent-side-effects";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { runAfterResponse } from "@/lib/utils/after-response";
import { checkRateLimit, getClientIp } from "@/lib/utils/rate-limit";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
} as const;

function jsonNoStore(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

interface ParsedCallbackPayload {
  requestId: string;
  code: string;
  serial: string;
  statusCode: number;
  actualValue: number | null;
  transId: string | null;
  callbackSign: string;
  message: string;
}

function parseCallbackRecord(
  record: Record<string, unknown>
): ParsedCallbackPayload | null {
  const str = (key: string): string => {
    const val = record[key];
    if (typeof val === "string") return val.trim();
    if (typeof val === "number" && Number.isFinite(val)) return String(val);
    return "";
  };

  const requestId = str("request_id");
  const code = str("code");
  const serial = str("serial");
  const callbackSign = str("callback_sign");
  const rawStatus = str("status");
  const statusCode = Number.parseInt(rawStatus, 10);

  if (!requestId || !code || !serial || !callbackSign || !Number.isFinite(statusCode)) {
    return null;
  }

  const rawValue = str("value") || str("declared_value");
  const parsedValue = Number.parseInt(rawValue, 10);
  const actualValue =
    Number.isFinite(parsedValue) && parsedValue > 0 ? parsedValue : null;

  return {
    requestId: requestId.slice(0, 100),
    code: code.slice(0, 40),
    serial: serial.slice(0, 40),
    statusCode,
    actualValue,
    transId: str("trans_id").slice(0, 120) || null,
    callbackSign,
    message: str("message").slice(0, 300),
  };
}

async function handleCardCallback(
  request: NextRequest,
  rawRecord: Record<string, unknown>
): Promise<NextResponse> {
  const ip = await getClientIp();
  const rl = await checkRateLimit("status", `card-cb:${ip}`);
  if (!rl.allowed) {
    return jsonNoStore({ ok: false, error: "Too many requests" }, 429);
  }

  const parsed = parseCallbackRecord(rawRecord);
  if (!parsed) {
    return jsonNoStore(
      { ok: false, error: "Thiếu tham số callback hợp lệ." },
      400
    );
  }

  const admin = tryCreateAdminClient();
  if (!admin) {
    return jsonNoStore(
      { ok: false, error: "Máy chủ chưa cấu hình Supabase service role." },
      503
    );
  }

  const { data: privateSettings, error: cfgError } = await admin
    .from("admin_private_settings")
    .select("card_gateway_enabled, card_gateway_partner_key")
    .eq("id", 1)
    .maybeSingle();

  if (
    cfgError ||
    !privateSettings ||
    !privateSettings.card_gateway_enabled ||
    !privateSettings.card_gateway_partner_key?.trim()
  ) {
    return jsonNoStore(
      { ok: false, error: "Cổng gạch thẻ tự động chưa được kích hoạt." },
      503
    );
  }

  const signValid = verifyChargingWsV2CallbackSign(
    privateSettings.card_gateway_partner_key,
    parsed.code,
    parsed.serial,
    parsed.callbackSign
  );
  if (!signValid) {
    return jsonNoStore({ ok: false, error: "Chữ ký callback không hợp lệ." }, 401);
  }

  // Status 99 = still pending on partner side
  if (parsed.statusCode === 99) {
    return jsonNoStore({ ok: true, settled: false, status: "pending" }, 200);
  }

  let mappedStatus: "approved" | "wrong_denomination" | "rejected";
  if (parsed.statusCode === 1) {
    mappedStatus = "approved";
  } else if (parsed.statusCode === 2) {
    mappedStatus = "wrong_denomination";
  } else {
    mappedStatus = "rejected";
  }

  const sanitizedCallback = {
    request_id: parsed.requestId,
    status: parsed.statusCode,
    value: parsed.actualValue,
    trans_id: parsed.transId,
    message: parsed.message,
  };

  const { data: rpcData, error: rpcError } = await admin.rpc(
    "settle_scratch_card_from_gateway",
    {
      p_app_trans_id: parsed.requestId,
      p_gateway_status: parsed.statusCode,
      p_actual_card_value: parsed.actualValue,
      p_partner_trans_id: parsed.transId,
      p_message: parsed.message || "",
      p_raw_callback: sanitizedCallback,
    }
  );

  if (rpcError) {
    const msg = rpcError.message ?? "";
    if (msg.includes("DEPOSIT_NOT_FOUND") || msg.includes("not found")) {
      return jsonNoStore({ ok: false, error: "Không tìm thấy yêu cầu thẻ." }, 404);
    }
    return jsonNoStore(
      { ok: false, error: "Không thể quyết toán thẻ cào lúc này." },
      500
    );
  }

  const resObj =
    rpcData && typeof rpcData === "object" && !Array.isArray(rpcData)
      ? (rpcData as Record<string, unknown>)
      : {};
  const alreadyProcessed = resObj.already_settled === true;
  const creditedAmount =
    typeof resObj.amount === "number" ? resObj.amount : 0;
  const depositId =
    typeof resObj.deposit_id === "string" ? resObj.deposit_id : null;

  if (!alreadyProcessed) {
    if (
      depositId &&
      (mappedStatus === "approved" || mappedStatus === "wrong_denomination")
    ) {
      await handleCheckoutIntentSideEffects(resObj.checkout_intent_outcome, {
        source: "Cổng gạch thẻ tự động 24/7",
        depositId,
        amount: creditedAmount,
      }).catch(() => null);
    }

    runAfterResponse(() =>
      dispatchAdminAlert({
        kind: "deposit",
        title:
          mappedStatus === "rejected"
            ? `Thẻ cào bị từ chối tự động (${parsed.requestId})`
            : `Gạch thẻ tự động thành công +${creditedAmount.toLocaleString("vi-VN")} ₫`,
        lines: [
          `Cổng: ChargingWS v2 · Mã đơn: ${parsed.requestId}`,
          `Kết quả: ${
            mappedStatus === "approved"
              ? "Đúng mệnh giá"
              : mappedStatus === "wrong_denomination"
                ? `Sai mệnh giá (thực tế: ${parsed.actualValue?.toLocaleString("vi-VN") ?? "?"} ₫)`
                : parsed.message || "Thẻ lỗi / đã sử dụng"
          }`,
        ],
      })
    );

    for (const p of [
      "/deposit",
      "/orders",
      "/account",
      "/admin",
      "/admin/transactions",
    ]) {
      try {
        revalidatePath(p);
      } catch {
        // Ignore outside request context
      }
    }
  }

  return jsonNoStore(
    {
      ok: true,
      settled: !alreadyProcessed,
      alreadyProcessed,
      status: mappedStatus,
      creditedAmount,
    },
    200
  );
}

export async function POST(request: NextRequest) {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (contentType.includes("application/json")) {
    const bodyRes = await readBoundedJsonBody<Record<string, unknown>>(
      request,
      32_768
    );
    if (!bodyRes.ok || !bodyRes.data || typeof bodyRes.data !== "object") {
      return jsonNoStore({ ok: false, error: "Invalid JSON payload." }, 400);
    }
    return handleCardCallback(request, bodyRes.data);
  }

  if (
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data")
  ) {
    try {
      const formData = await request.formData();
      const rec: Record<string, unknown> = {};
      for (const [key, val] of formData.entries()) {
        if (typeof val === "string") {
          rec[key] = val;
        }
      }
      return handleCardCallback(request, rec);
    } catch {
      return jsonNoStore({ ok: false, error: "Invalid form payload." }, 400);
    }
  }

  // Fallback: query string parameters on POST
  const queryRec: Record<string, unknown> = {};
  for (const [k, v] of request.nextUrl.searchParams.entries()) {
    queryRec[k] = v;
  }
  return handleCardCallback(request, queryRec);
}

export async function GET(request: NextRequest) {
  const queryRec: Record<string, unknown> = {};
  for (const [k, v] of request.nextUrl.searchParams.entries()) {
    queryRec[k] = v;
  }
  return handleCardCallback(request, queryRec);
}

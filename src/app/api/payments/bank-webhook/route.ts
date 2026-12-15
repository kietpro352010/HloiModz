import { NextResponse, type NextRequest } from "next/server";
import {
  extractClientIpFromHeaders,
  peekL1AuthFailureShield,
  readBoundedJsonBody,
  recordL1AuthFailure,
} from "@/lib/http/request-guard";
import {
  hasSePayHmacHeaders,
  isBankWebhookConfigured,
  isClientIpAllowedForBankWebhook,
  isSePayHmacRequired,
  parseBankWebhookPayload,
  verifyBankWebhookAuth,
  verifySePayHmacSignature,
} from "@/lib/payments/bank-webhook";
import {
  processNormalizedBankTransfers,
  type WebhookProcessItemResult,
} from "@/lib/payments/process-bank-transfer";
import { tryCreateAdminClient } from "@/lib/supabase/admin";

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

function rejectUnauthorized(clientIp: string): NextResponse {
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

/**
 * Official SePay & Casso Auto-Bank Webhook Endpoint (`/api/payments/bank-webhook`).
 * - Supports SePay HMAC-SHA256 (`X-SePay-Signature` + `X-SePay-Timestamp` over exact raw body bytes)
 *   AND SePay API Key (`Authorization: Apikey <secret>`) / Casso (`secure-token`).
 * - Replies per SePay "Dùng để xác thực thanh toán" verdict spec:
 *   - 503 when webhook secret or DB is unavailable (allows SePay retry)
 *   - 401 / 429 on invalid signature/token or brute-force attempts
 *   - 200 `{ success: true }` ONLY when this transfer paid an order (or replayed an already-verified event)
 *   - 200 `{ success: false }` when unmatched, wrong amount, wrong account, ambiguous memo, or duplicate payment
 */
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

  // Optional config-driven SePay outbound IP allowlist (defense-in-depth, never replaces HMAC)
  const ipCheck = isClientIpAllowedForBankWebhook(clientIp);
  if (ipCheck.enforced && !ipCheck.allowed) {
    return jsonNoStore(
      { success: false, error: "forbidden" },
      { status: 403 }
    );
  }

  const usesHmacHeaders = hasSePayHmacHeaders(request.headers);

  // Strict HMAC-only mode (`SEPAY_REQUIRE_HMAC=true`): reject plain API Key / Bearer / Casso tokens
  if (isSePayHmacRequired() && !usesHmacHeaders) {
    return rejectUnauthorized(clientIp);
  }

  // Fast-reject non-HMAC requests BEFORE reading the body
  if (!usesHmacHeaders && !verifyBankWebhookAuth(request.headers)) {
    return rejectUnauthorized(clientIp);
  }

  const parsedBody = await readBoundedJsonBody(request, 131_072);
  if (!parsedBody.ok) {
    if (usesHmacHeaders) {
      return rejectUnauthorized(clientIp);
    }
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

  // Verify SePay HMAC-SHA256 strictly over exact raw UTF-8 request bytes (never re-serialized JSON)
  if (usesHmacHeaders) {
    const hmacCheck = verifySePayHmacSignature(
      request.headers,
      parsedBody.rawText
    );
    if (!hmacCheck.ok) {
      return rejectUnauthorized(clientIp);
    }
  }

  const events = parseBankWebhookPayload(parsedBody.data);
  if (events.length === 0) {
    return jsonNoStore({
      success: false,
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

  const { results, creditedCount, retryableUpstreamError } =
    await processNormalizedBankTransfers(admin, events, {
      recordWebhookEvent: true,
      verifyHighValueViaApi: true,
    });

  // Transient upstream SePay API v2 verification failure -> reply 503 so SePay safely retries
  if (retryableUpstreamError) {
    return jsonNoStore(
      {
        success: false,
        error: "temporary verification error, please retry",
        processed: results.length,
        credited: creditedCount,
        results,
      },
      { status: 503 }
    );
  }

  // Per official SePay "Dùng để xác thực thanh toán" contract:
  // `success: true` ONLY when a transfer verified/paid a deposit (or replayed an already-verified event).
  const verifiedSuccess = results.some((item) => item.verdict === true);

  return jsonNoStore({
    success: verifiedSuccess,
    processed: results.length,
    credited: creditedCount,
    results,
  });
}

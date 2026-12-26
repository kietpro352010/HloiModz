import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { readBoundedResponseJson } from "@/lib/http/request-guard";

const CARD_GATEWAY_TIMEOUT_MS = 8_000;
const CARD_GATEWAY_MAX_RESPONSE_BYTES = 65_536;

const PRIVATE_IPV4_REGEX =
  /^(?:10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;

/**
 * Strict SSRF guard for admin-configured external ChargingWS v2 card gateway URLs.
 * Allows public HTTPS hosts on default port 443 only; blocks loopback, private CIDRs,
 * metadata endpoints, embedded credentials, and internal suffixes.
 */
export function isSafePublicHttpsUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== "443") return false;

  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes(".")) return false;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".lan") ||
    host.endsWith(".home") ||
    host === "metadata.google.internal"
  ) {
    return false;
  }

  // Block IPv6 literals altogether (bracketed hostnames)
  if (host.startsWith("[") || host.includes(":")) {
    return false;
  }

  // Block decimal/octal/hex numeric-only hosts and private IPv4 ranges
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
    return false;
  }
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    if (PRIVATE_IPV4_REGEX.test(host)) return false;
  }

  return true;
}

/**
 * Computes the standard ChargingWS v2 MD5 signature:
 * `md5(partner_key + code + serial)` (lowercase hex).
 */
export function buildChargingWsV2Sign(
  partnerKey: string,
  code: string,
  serial: string
): string {
  return createHash("md5")
    .update(`${partnerKey}${code}${serial}`, "utf8")
    .digest("hex")
    .toLowerCase();
}

/**
 * Timing-safe verification for ChargingWS v2 webhook callback signatures.
 */
export function verifyChargingWsV2CallbackSign(
  partnerKey: string,
  code: string,
  serial: string,
  providedSign: string
): boolean {
  const cleanKey = partnerKey.trim();
  const cleanCode = code.trim();
  const cleanSerial = serial.trim();
  const cleanProvided = providedSign.trim().toLowerCase();

  if (
    !cleanKey ||
    !cleanCode ||
    !cleanSerial ||
    !/^[a-f0-9]{32}$/.test(cleanProvided)
  ) {
    return false;
  }

  const expected = buildChargingWsV2Sign(cleanKey, cleanCode, cleanSerial);
  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(cleanProvided, "utf8");
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, providedBuf);
}

export interface ChargingWsV2SubmitInput {
  apiUrl: string;
  partnerId: string;
  partnerKey: string;
  telco: string;
  code: string;
  serial: string;
  amount: number;
  requestId: string;
}

export type ChargingWsV2SubmitResult =
  | {
      ok: true;
      outcome: "approved" | "wrong_denomination" | "pending" | "rejected";
      actualValue?: number;
      gatewayTransId: string | null;
      message: string;
      statusCode: number;
    }
  | {
      ok: false;
      fallbackManual: true;
      error: string;
    };

function parseOptionalPositiveInt(val: unknown): number | undefined {
  if (typeof val === "number" && Number.isFinite(val) && val > 0) {
    return Math.floor(val);
  }
  if (typeof val === "string" && /^\d+$/.test(val.trim())) {
    const parsed = Number.parseInt(val.trim(), 10);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
  }
  return undefined;
}

/**
 * Submits a scratch card to a ChargingWS v2-compatible partner API.
 * Never throws: network, timeout, HTTP 5xx, or invalid URL errors return
 * `{ ok: false, fallbackManual: true }` so the deposit stays cleanly in
 * `pending` state for Owner Admin manual verification.
 */
export async function submitCardToChargingWsV2(
  input: ChargingWsV2SubmitInput
): Promise<ChargingWsV2SubmitResult> {
  if (!isSafePublicHttpsUrl(input.apiUrl)) {
    return {
      ok: false,
      fallbackManual: true,
      error: "URL cổng gạch thẻ không hợp lệ hoặc không đạt chuẩn HTTPS công khai.",
    };
  }

  const partnerId = input.partnerId.trim();
  const partnerKey = input.partnerKey.trim();
  if (!partnerId || !partnerKey) {
    return {
      ok: false,
      fallbackManual: true,
      error: "Thiếu Partner ID hoặc Partner Key cổng gạch thẻ.",
    };
  }

  const sign = buildChargingWsV2Sign(partnerKey, input.code, input.serial);
  const payload = {
    telco: input.telco.toUpperCase(),
    code: input.code,
    serial: input.serial,
    amount: input.amount,
    request_id: input.requestId,
    partner_id: partnerId,
    sign,
    command: "charging",
  };

  try {
    const response = await fetch(input.apiUrl.trim(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(CARD_GATEWAY_TIMEOUT_MS),
    });

    if (!response.ok) {
      return {
        ok: false,
        fallbackManual: true,
        error: `Cổng gạch thẻ phản hồi HTTP ${response.status}.`,
      };
    }

    const parsedJson = await readBoundedResponseJson<Record<string, unknown>>(
      response,
      CARD_GATEWAY_MAX_RESPONSE_BYTES
    );
    if (!parsedJson.ok || !parsedJson.data || typeof parsedJson.data !== "object") {
      return {
        ok: false,
        fallbackManual: true,
        error: "Phản hồi từ cổng gạch thẻ không hợp lệ.",
      };
    }

    const body = parsedJson.data;
    const statusCode = Number(body.status);
    const gatewayTransId =
      typeof body.trans_id === "string" || typeof body.trans_id === "number"
        ? String(body.trans_id).trim() || null
        : null;
    const message =
      typeof body.message === "string" && body.message.trim()
        ? body.message.trim().slice(0, 300)
        : "";
    const actualValue =
      parseOptionalPositiveInt(body.value) ??
      parseOptionalPositiveInt(body.declared_value) ??
      input.amount;

    if (statusCode === 1) {
      return {
        ok: true,
        outcome: "approved",
        actualValue,
        gatewayTransId,
        message: message || "Thẻ hợp lệ.",
        statusCode,
      };
    }
    if (statusCode === 2) {
      return {
        ok: true,
        outcome: "wrong_denomination",
        actualValue,
        gatewayTransId,
        message: message || "Thẻ đúng nhưng sai mệnh giá khai báo.",
        statusCode,
      };
    }
    if (statusCode === 99) {
      return {
        ok: true,
        outcome: "pending",
        gatewayTransId,
        message: message || "Thẻ đang được đối tác xử lý.",
        statusCode,
      };
    }
    if (statusCode === 3 || statusCode === 4 || statusCode === 100) {
      return {
        ok: true,
        outcome: "rejected",
        gatewayTransId,
        message: message || "Thẻ không hợp lệ hoặc đã sử dụng.",
        statusCode,
      };
    }

    return {
      ok: false,
      fallbackManual: true,
      error: message || `Trạng thái cổng gạch thẻ chưa xác định (${String(body.status ?? "unknown")}).`,
    };
  } catch {
    return {
      ok: false,
      fallbackManual: true,
      error: "Không thể kết nối cổng gạch thẻ tự động (hết thời gian chờ).",
    };
  }
}

import crypto from "node:crypto";
import {
  buildAbsoluteUrlForBase,
  getSiteBaseUrl,
  resolveRequestBaseUrl,
} from "@/lib/seo/site-url";

export interface NormalizedBankTransferEvent {
  provider: "sepay" | "casso";
  bankRef: string;
  amount: number;
  content: string;
  codes: string[];
  raw: Record<string, unknown>;
}

const MIN_WEBHOOK_SECRET_LENGTH = 8;

export interface BankWebhookSecretConfig {
  secret: string;
  source: "BANK_WEBHOOK_SECRET" | "SEPAY_WEBHOOK_SECRET" | "CASSO_WEBHOOK_SECRET";
}

/**
 * Resolves all configured auto-bank webhook secrets from server environment variables.
 * Supports running SePay and Casso webhooks simultaneously with distinct secrets.
 * Requires at least 8 characters per secret to prevent trivial placeholder secrets.
 */
export function getBankWebhookSecretConfigs(): BankWebhookSecretConfig[] {
  const candidates: Array<{
    source: BankWebhookSecretConfig["source"];
    raw: string | undefined;
  }> = [
    { source: "BANK_WEBHOOK_SECRET", raw: process.env.BANK_WEBHOOK_SECRET },
    { source: "SEPAY_WEBHOOK_SECRET", raw: process.env.SEPAY_WEBHOOK_SECRET },
    { source: "CASSO_WEBHOOK_SECRET", raw: process.env.CASSO_WEBHOOK_SECRET },
  ];

  const configs: BankWebhookSecretConfig[] = [];
  for (const item of candidates) {
    const trimmed = item.raw?.trim() ?? "";
    if (trimmed.length >= MIN_WEBHOOK_SECRET_LENGTH) {
      configs.push({
        secret: trimmed,
        source: item.source,
      });
    }
  }

  return configs;
}

export function getBankWebhookSecretConfig(): BankWebhookSecretConfig | null {
  return getBankWebhookSecretConfigs()[0] ?? null;
}

export function isBankWebhookConfigured(): boolean {
  return getBankWebhookSecretConfigs().length > 0;
}

export function getBankWebhookUrl(
  requestOrBaseUrl?: Request | string
): string {
  if (typeof requestOrBaseUrl === "string") {
    const trimmedBase = requestOrBaseUrl.trim();
    return buildAbsoluteUrlForBase(
      trimmedBase || getSiteBaseUrl(),
      "/api/payments/bank-webhook"
    );
  }
  const baseUrl = requestOrBaseUrl
    ? resolveRequestBaseUrl(requestOrBaseUrl)
    : getSiteBaseUrl();
  return buildAbsoluteUrlForBase(baseUrl, "/api/payments/bank-webhook");
}

function extractCandidateSecret(headers: Headers): string | null {
  const auth = headers.get("authorization")?.trim() ?? "";
  if (auth) {
    const apikeMatch = /^(?:Apikey|Bearer)\s+(.+)$/i.exec(auth);
    if (apikeMatch?.[1]) {
      const token = apikeMatch[1].trim();
      if (token) return token;
    }
  }

  const cassoSecureToken = headers.get("secure-token")?.trim() ?? "";
  if (cassoSecureToken) return cassoSecureToken;

  const customSecret = headers.get("x-webhook-secret")?.trim() ?? "";
  if (customSecret) return customSecret;

  return null;
}

/**
 * Verifies SePay (`Authorization: Apikey <secret>` / `Bearer <secret>`),
 * Casso (`secure-token: <secret>`), or custom (`x-webhook-secret`) headers
 * using constant-time SHA-256 digest comparison.
 */
export function verifyBankWebhookAuth(headers: Headers): boolean {
  const configs = getBankWebhookSecretConfigs();
  if (configs.length === 0) return false;

  const candidate = extractCandidateSecret(headers);
  if (!candidate) return false;

  const actualDigest = crypto.createHash("sha256").update(candidate).digest();
  let matched = false;

  for (const cfg of configs) {
    const expectedDigest = crypto
      .createHash("sha256")
      .update(cfg.secret)
      .digest();
    if (crypto.timingSafeEqual(expectedDigest, actualDigest)) {
      matched = true;
    }
  }

  return matched;
}

/**
 * Extracts normalized `HLM` + 9-digit, legacy `HLOI XXXXXX`, or legacy 9-digit numeric
 * deposit codes from bank transfer descriptions.
 * Tolerates missing/extra whitespace, hyphens, or underscores (e.g. "HLM-123456789", "HLOIAB12CD").
 */
export function extractHloiTransferCodes(text: string): string[] {
  if (!text) return [];
  const seen = new Set<string>();
  const hlmDigitsSeen = new Set<string>();
  const codes: string[] = [];

  for (const match of text.matchAll(/HLM[\s\-_]*([1-9][0-9]{8})(?![0-9])/gi)) {
    const digits = match[1];
    if (!digits) continue;
    hlmDigitsSeen.add(digits);
    const normalized = `HLM${digits}`;
    if (!seen.has(normalized)) {
      seen.add(normalized);
      codes.push(normalized);
    }
  }

  for (const match of text.matchAll(/HLOI[\s\-_]*([A-Z0-9]{6})/gi)) {
    const suffix = match[1]?.toUpperCase();
    if (!suffix) continue;
    const normalized = `HLOI ${suffix}`;
    if (!seen.has(normalized)) {
      seen.add(normalized);
      codes.push(normalized);
    }
  }

  for (const match of text.matchAll(/(?<![A-Za-z0-9])([1-9][0-9]{8})(?![0-9])/g)) {
    const numericCode = match[1];
    if (
      numericCode &&
      !hlmDigitsSeen.has(numericCode) &&
      !seen.has(numericCode)
    ) {
      seen.add(numericCode);
      codes.push(numericCode);
    }
  }

  return codes;
}

function parsePositiveIntegerAmount(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && Number.isInteger(raw) && raw > 0
      ? raw
      : null;
  }
  if (typeof raw === "string") {
    const cleaned = raw.trim();
    if (!/^[0-9]+$/.test(cleaned)) return null;
    const parsed = Number.parseInt(cleaned, 10);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function toStringOrEmpty(raw: unknown): string {
  if (typeof raw === "string") return raw.trim();
  if (typeof raw === "number" && Number.isFinite(raw)) return String(raw);
  return "";
}

/**
 * Normalizes incoming webhook payloads from SePay (single transfer object)
 * or Casso (`{ error: 0, data: [...] }`) into incoming positive-amount events.
 */
export function parseBankWebhookPayload(
  payload: unknown
): NormalizedBankTransferEvent[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return [];
  }

  const record = payload as Record<string, unknown>;

  // Casso batch payload format: { error: 0, data: [...] } (bounded at 50 items per webhook batch)
  if (Array.isArray(record.data)) {
    const events: NormalizedBankTransferEvent[] = [];
    for (const item of record.data.slice(0, 50)) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const row = item as Record<string, unknown>;
      const amount = parsePositiveIntegerAmount(row.amount);
      if (!amount) continue;

      const content = [
        toStringOrEmpty(row.description),
        toStringOrEmpty(row.content),
      ]
        .filter(Boolean)
        .join(" ");

      const tid = toStringOrEmpty(row.tid);
      const id = toStringOrEmpty(row.id);
      const bankRef = tid || (id ? `casso-${id}` : "");
      if (!bankRef) continue;

      events.push({
        provider: "casso",
        bankRef,
        amount,
        content,
        codes: extractHloiTransferCodes(content),
        raw: row,
      });
    }
    return events;
  }

  // SePay single webhook object format
  const transferType = toStringOrEmpty(record.transferType).toLowerCase();
  if (transferType && transferType !== "in") {
    return [];
  }

  const amount = parsePositiveIntegerAmount(record.transferAmount);
  if (!amount) return [];

  const content = [
    toStringOrEmpty(record.content),
    toStringOrEmpty(record.description),
  ]
    .filter(Boolean)
    .join(" ");

  const referenceCode = toStringOrEmpty(record.referenceCode);
  const sepayId = toStringOrEmpty(record.id);
  const bankRef = referenceCode || (sepayId ? `sepay-${sepayId}` : "");
  if (!bankRef) return [];

  return [
    {
      provider: "sepay",
      bankRef,
      amount,
      content,
      codes: extractHloiTransferCodes(content),
      raw: record,
    },
  ];
}

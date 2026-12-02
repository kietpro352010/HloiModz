import crypto from "node:crypto";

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
 * Resolves the configured auto-bank webhook secret from server environment variables.
 * Requires at least 8 characters to prevent trivial placeholder secrets.
 */
export function getBankWebhookSecretConfig(): BankWebhookSecretConfig | null {
  const candidates: Array<{
    source: BankWebhookSecretConfig["source"];
    raw: string | undefined;
  }> = [
    { source: "BANK_WEBHOOK_SECRET", raw: process.env.BANK_WEBHOOK_SECRET },
    { source: "SEPAY_WEBHOOK_SECRET", raw: process.env.SEPAY_WEBHOOK_SECRET },
    { source: "CASSO_WEBHOOK_SECRET", raw: process.env.CASSO_WEBHOOK_SECRET },
  ];

  for (const item of candidates) {
    const trimmed = item.raw?.trim() ?? "";
    if (trimmed.length >= MIN_WEBHOOK_SECRET_LENGTH) {
      return {
        secret: trimmed,
        source: item.source,
      };
    }
  }

  return null;
}

export function isBankWebhookConfigured(): boolean {
  return getBankWebhookSecretConfig() !== null;
}

export function getBankWebhookUrl(): string {
  const baseRaw =
    process.env.APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    "http://localhost:3000";
  return `${baseRaw.replace(/\/+$/, "")}/api/payments/bank-webhook`;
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
  const cfg = getBankWebhookSecretConfig();
  if (!cfg) return false;

  const candidate = extractCandidateSecret(headers);
  if (!candidate) return false;

  const expectedDigest = crypto.createHash("sha256").update(cfg.secret).digest();
  const actualDigest = crypto.createHash("sha256").update(candidate).digest();
  return crypto.timingSafeEqual(expectedDigest, actualDigest);
}

/**
 * Extracts normalized `HLOI XXXXXX` or 9-digit random numeric deposit codes
 * from bank transfer descriptions.
 * Tolerates missing/extra whitespace, hyphens, or underscores (e.g. "HLOIAB12CD").
 */
export function extractHloiTransferCodes(text: string): string[] {
  if (!text) return [];
  const seen = new Set<string>();
  const codes: string[] = [];

  for (const match of text.matchAll(/HLOI[\s\-_]*([A-Z0-9]{6})/gi)) {
    const suffix = match[1]?.toUpperCase();
    if (!suffix) continue;
    const normalized = `HLOI ${suffix}`;
    if (!seen.has(normalized)) {
      seen.add(normalized);
      codes.push(normalized);
    }
  }

  for (const match of text.matchAll(/(?<![0-9])([1-9][0-9]{8})(?![0-9])/g)) {
    const numericCode = match[1];
    if (numericCode && !seen.has(numericCode)) {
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

  // Casso batch payload format: { error: 0, data: [...] }
  if (Array.isArray(record.data)) {
    const events: NormalizedBankTransferEvent[] = [];
    for (const item of record.data) {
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

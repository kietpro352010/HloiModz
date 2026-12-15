import crypto from "node:crypto";
import { normalizeIpCandidate } from "@/lib/http/request-guard";
import {
  buildAbsoluteUrlForBase,
  getSiteBaseUrl,
  resolveRequestBaseUrl,
} from "@/lib/seo/site-url";

export interface NormalizedBankTransferEvent {
  provider: "sepay" | "casso";
  /** Stable provider-assigned event ID (`id` on SePay/Casso) used for UNIQUE deduplication. */
  eventId: string | null;
  /** Bank reference (`referenceCode` on SePay, `tid` on Casso) with fallback to `<provider>-<id>`. */
  bankRef: string;
  referenceCode: string | null;
  gateway: string | null;
  accountNumber: string | null;
  subAccount: string | null;
  /** Raw `YYYY-MM-DD HH:mm:ss` Vietnam time (UTC+7) or ISO string from SePay. */
  transactionDate: string | null;
  /** Official payment code extracted by SePay (`record.code`), if present. */
  sepayCode: string | null;
  amount: number;
  content: string;
  codes: string[];
  /**
   * True when `record.code` was absent and the user-typed transfer memo contained
   * 2+ distinct payment codes (memo-stuffing / hijacking attempt).
   */
  ambiguousCodes: boolean;
  codeSource: "sepay_code" | "memo_prefixed" | "none";
  raw: Record<string, unknown>;
}

const MIN_WEBHOOK_SECRET_LENGTH = 8;
const SEPAY_HMAC_MAX_CLOCK_DRIFT_SECONDS = 300; // 5 minutes replay window per SePay spec
const DEFAULT_SEPAY_API_VERIFY_THRESHOLD_VND = 500_000;

export type BankWebhookSecretSource =
  | "SEPAY_WEBHOOK_HMAC_SECRET"
  | "SEPAY_WEBHOOK_SECRET"
  | "BANK_WEBHOOK_SECRET"
  | "CASSO_WEBHOOK_SECRET";

export interface BankWebhookSecretConfig {
  secret: string;
  source: BankWebhookSecretSource;
}

/**
 * Resolves all configured auto-bank webhook secrets from server environment variables.
 * Supports SePay HMAC-SHA256, SePay API Key, and legacy Casso webhooks simultaneously.
 * Requires at least 8 characters per secret to prevent trivial placeholder secrets (fail-closed).
 */
export function getBankWebhookSecretConfigs(): BankWebhookSecretConfig[] {
  const candidates: Array<{
    source: BankWebhookSecretSource;
    raw: string | undefined;
  }> = [
    {
      source: "SEPAY_WEBHOOK_HMAC_SECRET",
      raw: process.env.SEPAY_WEBHOOK_HMAC_SECRET,
    },
    { source: "SEPAY_WEBHOOK_SECRET", raw: process.env.SEPAY_WEBHOOK_SECRET },
    { source: "BANK_WEBHOOK_SECRET", raw: process.env.BANK_WEBHOOK_SECRET },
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

export function isSePayApiReconcileConfigured(): boolean {
  const token = process.env.SEPAY_API_TOKEN?.trim() ?? "";
  return token.length >= MIN_WEBHOOK_SECRET_LENGTH;
}

export function isSePaySandboxMode(): boolean {
  return process.env.SEPAY_SANDBOX?.trim().toLowerCase() === "true";
}

/**
 * When `SEPAY_REQUIRE_HMAC=true`, `/api/payments/bank-webhook` rejects plain API Key /
 * Bearer / Casso token headers and accepts ONLY cryptographically signed SePay HMAC-SHA256.
 */
export function isSePayHmacRequired(): boolean {
  return process.env.SEPAY_REQUIRE_HMAC?.trim().toLowerCase() === "true";
}

/**
 * Threshold (VND) above which incoming SePay webhooks are independently cross-verified
 * against SePay API v2 (`GET /v2/transactions`) when `SEPAY_API_TOKEN` is configured.
 * Default: 500,000 VND. Set `SEPAY_API_VERIFY_THRESHOLD_VND=0` to disable.
 */
export function getSePayApiVerifyThresholdVnd(): number {
  const raw = process.env.SEPAY_API_VERIFY_THRESHOLD_VND?.trim();
  if (raw === undefined || raw === "") {
    return DEFAULT_SEPAY_API_VERIFY_THRESHOLD_VND;
  }
  if (!/^[0-9]+$/.test(raw)) {
    return DEFAULT_SEPAY_API_VERIFY_THRESHOLD_VND;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    return DEFAULT_SEPAY_API_VERIFY_THRESHOLD_VND;
  }
  return Math.min(parsed, 500_000_000);
}

/**
 * Parses optional comma-separated SePay outbound IPv4/IPv6 allowlist from `SEPAY_ALLOWED_IPS`.
 * Kept strictly config-driven (never hardcoded) per https://developer.sepay.vn/vi/dia-chi-ip.
 */
export function getSePayAllowedIps(): Set<string> {
  const raw = process.env.SEPAY_ALLOWED_IPS?.trim() ?? "";
  if (!raw) return new Set();
  const allowed = new Set<string>();
  for (const entry of raw.split(/[\s,;]+/)) {
    const normalized = normalizeIpCandidate(entry);
    if (normalized) {
      allowed.add(normalized);
    }
  }
  return allowed;
}

export function isClientIpAllowedForBankWebhook(clientIp: string): {
  allowed: boolean;
  enforced: boolean;
} {
  const allowlist = getSePayAllowedIps();
  if (allowlist.size === 0) {
    return { allowed: true, enforced: false };
  }
  const normalized = normalizeIpCandidate(clientIp);
  return {
    allowed: Boolean(normalized && allowlist.has(normalized)),
    enforced: true,
  };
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
 * Returns true when the incoming request presents SePay HMAC-SHA256 headers.
 */
export function hasSePayHmacHeaders(headers: Headers): boolean {
  return Boolean(
    headers.get("x-sepay-signature")?.trim() ||
      headers.get("x-sepay-timestamp")?.trim()
  );
}

/**
 * Verifies official SePay HMAC-SHA256 webhook signature over exact raw UTF-8 body bytes:
 *   HMAC-SHA256(secret, `${X-SePay-Timestamp}.${rawBody}`) === sha256=<hex>
 * Rejects timestamps drifting more than 5 minutes from server UTC time (replay defense).
 * Spec: https://developer.sepay.vn/vi/sepay-webhooks/xac-thuc#hmac-sha256
 */
export function verifySePayHmacSignature(
  headers: Headers,
  rawBody: string,
  nowMs = Date.now()
): { ok: boolean; reason?: "not_configured" | "missing_headers" | "expired_timestamp" | "invalid_signature" } {
  const configs = getBankWebhookSecretConfigs();
  if (configs.length === 0) {
    return { ok: false, reason: "not_configured" };
  }

  const rawSig = headers.get("x-sepay-signature")?.trim() ?? "";
  const rawTs = headers.get("x-sepay-timestamp")?.trim() ?? "";
  if (!rawSig || !rawTs) {
    return { ok: false, reason: "missing_headers" };
  }

  if (!/^[0-9]{9,12}$/.test(rawTs)) {
    return { ok: false, reason: "expired_timestamp" };
  }
  const timestampSec = Number.parseInt(rawTs, 10);
  const nowSec = Math.floor(nowMs / 1000);
  if (
    !Number.isSafeInteger(timestampSec) ||
    Math.abs(nowSec - timestampSec) > SEPAY_HMAC_MAX_CLOCK_DRIFT_SECONDS
  ) {
    return { ok: false, reason: "expired_timestamp" };
  }

  const sigMatch = /^sha256=([0-9a-fA-F]{64})$/.exec(rawSig);
  if (!sigMatch?.[1]) {
    return { ok: false, reason: "invalid_signature" };
  }

  const actualSigBytes = Buffer.from(sigMatch[1], "hex");
  const signedPayload = `${rawTs}.${rawBody}`;
  let matched = false;

  for (const cfg of configs) {
    const expectedSigBytes = crypto
      .createHmac("sha256", cfg.secret)
      .update(signedPayload, "utf8")
      .digest();
    if (
      expectedSigBytes.length === actualSigBytes.length &&
      crypto.timingSafeEqual(expectedSigBytes, actualSigBytes)
    ) {
      matched = true;
    }
  }

  return matched ? { ok: true } : { ok: false, reason: "invalid_signature" };
}

/**
 * Verifies SePay (`Authorization: Apikey <secret>` / `Bearer <secret>`),
 * Casso (`secure-token: <secret>`), or custom (`x-webhook-secret`) headers
 * using constant-time SHA-256 digest comparison.
 */
export function verifyBankWebhookAuth(headers: Headers): boolean {
  // Isolate `SEPAY_WEBHOOK_HMAC_SECRET` strictly to HMAC-SHA256 verification —
  // never allow an HMAC secret to authenticate via static plaintext `Apikey`/`Bearer` headers.
  const configs = getBankWebhookSecretConfigs().filter(
    (cfg) => cfg.source !== "SEPAY_WEBHOOK_HMAC_SECRET"
  );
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
 * Unified fail-closed webhook authenticator:
 * - If SePay HMAC headers (`X-SePay-Signature` / `X-SePay-Timestamp`) are present,
 *   MUST pass HMAC-SHA256 verification over exact raw bytes (never downgrades to API key).
 * - Otherwise verifies API Key / Bearer / Casso secure-token headers in constant time.
 */
export function verifyBankWebhookRequestAuth(
  headers: Headers,
  rawBody: string,
  nowMs = Date.now()
): { ok: boolean; authMethod: "hmac_sha256" | "apikey" | "none" } {
  if (hasSePayHmacHeaders(headers)) {
    const hmac = verifySePayHmacSignature(headers, rawBody, nowMs);
    return { ok: hmac.ok, authMethod: hmac.ok ? "hmac_sha256" : "none" };
  }

  const ok = verifyBankWebhookAuth(headers);
  return { ok, authMethod: ok ? "apikey" : "none" };
}

/**
 * Normalizes a single official payment code (`record.code` from SePay) into the
 * shop's canonical `transfer_note` format (`HLM123456789` or legacy `HLOI AB12CD`).
 */
export function normalizeSinglePaymentCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return null;

  const hlm = /^HLM[\s\-_]*([1-9][0-9]{8})$/i.exec(trimmed);
  if (hlm?.[1]) {
    return `HLM${hlm[1]}`;
  }

  const legacyHloi = /^HLOI[\s\-_]*([A-Z0-9]{6})$/i.exec(trimmed);
  if (legacyHloi?.[1]) {
    return `HLOI ${legacyHloi[1].toUpperCase()}`;
  }

  // Allow exact uppercase alphanumeric codes if merchant configured a custom prefix
  if (/^[A-Za-z]{2,8}[0-9]{6,12}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }

  return null;
}

/**
 * Extracts ONLY strictly-prefixed shop deposit codes (`HLM` + 9 digits or legacy `HLOI` + 6 chars).
 * Deliberately ignores bare unprefixed 9-digit numbers (such as bank FT trace numbers or phone numbers)
 * to prevent false-positive or spoofed memo collisions.
 */
export function extractPrefixedShopTransferCodes(text: string): string[] {
  if (!text) return [];
  const seen = new Set<string>();
  const codes: string[] = [];

  for (const match of text.matchAll(/(?<![A-Za-z0-9])HLM[\s\-_]*([1-9][0-9]{8})(?![0-9])/gi)) {
    const digits = match[1];
    if (!digits) continue;
    const normalized = `HLM${digits}`;
    if (!seen.has(normalized)) {
      seen.add(normalized);
      codes.push(normalized);
    }
  }

  for (const match of text.matchAll(/(?<![A-Za-z0-9])HLOI[\s\-_]*([A-Z0-9]{6})(?![A-Za-z0-9])/gi)) {
    const suffix = match[1]?.toUpperCase();
    if (!suffix) continue;
    const normalized = `HLOI ${suffix}`;
    if (!seen.has(normalized)) {
      seen.add(normalized);
      codes.push(normalized);
    }
  }

  return codes;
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

/**
 * Parses SePay's `YYYY-MM-DD HH:mm:ss` (Vietnam UTC+7) or ISO 8601 datetime into UTC epoch ms.
 */
export function parseVietnamDateTimeToMs(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const vnLocalMatch =
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?$/.exec(
      trimmed
    );
  if (vnLocalMatch) {
    const isoWithTz = `${vnLocalMatch[1]}-${vnLocalMatch[2]}-${vnLocalMatch[3]}T${vnLocalMatch[4]}:${vnLocalMatch[5]}:${vnLocalMatch[6]}+07:00`;
    const parsed = Date.parse(isoWithTz);
    return Number.isFinite(parsed) ? parsed : null;
  }

  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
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

export function resolveTransferCodes(
  rawSepayCode: string,
  content: string
): {
  codes: string[];
  sepayCode: string | null;
  ambiguousCodes: boolean;
  codeSource: "sepay_code" | "memo_prefixed" | "none";
} {
  const extractedFromContent = extractPrefixedShopTransferCodes(content);

  if (rawSepayCode) {
    const normalized = normalizeSinglePaymentCode(rawSepayCode);
    const isShopFormat = Boolean(
      normalized &&
        (/^HLM[1-9][0-9]{8}$/.test(normalized) ||
          /^HLOI [A-Z0-9]{6}$/.test(normalized))
    );

    if (isShopFormat && normalized) {
      // Even when SePay parsed `record.code`, reject memo-stuffing when content carries 2+ distinct shop codes
      if (
        extractedFromContent.length > 1 ||
        (extractedFromContent.length === 1 &&
          extractedFromContent[0] !== normalized)
      ) {
        const merged = Array.from(
          new Set([normalized, ...extractedFromContent])
        );
        return {
          codes: merged,
          sepayCode: normalized,
          ambiguousCodes: merged.length > 1,
          codeSource: "sepay_code",
        };
      }
      return {
        codes: [normalized],
        sepayCode: normalized,
        ambiguousCodes: false,
        codeSource: "sepay_code",
      };
    }

    // If SePay extracted a non-shop token (e.g. `SEVQR` / `TKP...`), fall back to prefixed shop codes in `content`
    if (extractedFromContent.length > 0) {
      return {
        codes: extractedFromContent,
        sepayCode: null,
        ambiguousCodes: extractedFromContent.length > 1,
        codeSource: "memo_prefixed",
      };
    }

    const fallbackCode = normalized ?? rawSepayCode.toUpperCase();
    return {
      codes: [fallbackCode],
      sepayCode: fallbackCode,
      ambiguousCodes: false,
      codeSource: "sepay_code",
    };
  }

  if (extractedFromContent.length === 0) {
    return {
      codes: [],
      sepayCode: null,
      ambiguousCodes: false,
      codeSource: "none",
    };
  }

  return {
    codes: extractedFromContent,
    sepayCode: null,
    ambiguousCodes: extractedFromContent.length > 1,
    codeSource: "memo_prefixed",
  };
}

/**
 * Normalizes incoming webhook payloads from SePay (single transfer object)
 * or Casso (`{ error: 0, data: [...] }`) into incoming positive-amount events.
 * Enforces anti-fake-memo rules:
 * - Strict `transferType === "in"` on SePay payloads
 * - Prioritizes SePay's server-parsed `code` field over user-typed memo regex
 * - Flags multi-code memo stuffing (`ambiguousCodes: true`) so payment is never guessed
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

      const resolved = resolveTransferCodes("", content);
      events.push({
        provider: "casso",
        eventId: id || bankRef,
        bankRef,
        referenceCode: tid || null,
        gateway: toStringOrEmpty(row.bankName) || null,
        accountNumber: toStringOrEmpty(row.bankSubAccId) || null,
        subAccount: null,
        transactionDate: toStringOrEmpty(row.when) || null,
        sepayCode: null,
        amount,
        content,
        codes: resolved.codes,
        ambiguousCodes: resolved.ambiguousCodes,
        codeSource: resolved.codeSource,
        raw: row,
      });
    }
    return events;
  }

  // SePay single webhook object format — strictly accept incoming money (`transferType === "in"`)
  const transferType = toStringOrEmpty(record.transferType).toLowerCase();
  if (transferType !== "in") {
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

  const rawSepayCode = toStringOrEmpty(record.code);
  const resolved = resolveTransferCodes(rawSepayCode, content);

  return [
    {
      provider: "sepay",
      eventId: sepayId || bankRef,
      bankRef,
      referenceCode: referenceCode || null,
      gateway: toStringOrEmpty(record.gateway) || null,
      accountNumber: toStringOrEmpty(record.accountNumber) || null,
      subAccount: toStringOrEmpty(record.subAccount) || null,
      transactionDate: toStringOrEmpty(record.transactionDate) || null,
      sepayCode: resolved.sepayCode,
      amount,
      content,
      codes: resolved.codes,
      ambiguousCodes: resolved.ambiguousCodes,
      codeSource: resolved.codeSource,
      raw: record,
    },
  ];
}

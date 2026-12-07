import "server-only";
import crypto from "node:crypto";
import { z } from "zod";

export const verifyLicenseRequestSchema = z.object({
  license_key: z
    .string()
    .trim()
    .min(4, "License key không hợp lệ.")
    .max(256, "License key vượt quá độ dài cho phép."),
  product_slug: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9-]+$/i, "product_slug không hợp lệ.")
    .optional(),
  product_id: z.string().trim().uuid("product_id không hợp lệ.").optional(),
  hwid_hash: z
    .string()
    .trim()
    .min(8, "hwid_hash phải có ít nhất 8 ký tự.")
    .max(128, "hwid_hash tối đa 128 ký tự.")
    .regex(/^[A-Za-z0-9._:-]+$/, "hwid_hash chứa ký tự không hợp lệ.")
    .optional(),
});

export type VerifyLicenseRequest = z.infer<typeof verifyLicenseRequestSchema>;

/**
 * Returns true when `/api/v1/license/verify` requires `hwid_hash` on initial activation:
 * either `require_hwid === true`, OR `isProductHwidLockEnabled(specs)` is true and
 * `require_hwid` is not explicitly set to `false`.
 */
export function isProductHwidRequiredOnVerify(productSpecs: unknown): boolean {
  if (
    !productSpecs ||
    typeof productSpecs !== "object" ||
    Array.isArray(productSpecs)
  ) {
    return false;
  }

  const rec = productSpecs as Record<string, unknown>;
  if (rec.require_hwid === true) {
    return true;
  }

  return isProductHwidLockEnabled(rec) && rec.require_hwid !== false;
}

/**
 * Determines whether a product enforces single-device HWID binding based on
 * explicit `product_specs` flags (`hwid_lock`, `require_hwid`) or single-device `device_limit`.
 */
export function isProductHwidLockEnabled(productSpecs: unknown): boolean {
  if (
    !productSpecs ||
    typeof productSpecs !== "object" ||
    Array.isArray(productSpecs)
  ) {
    return false;
  }

  const rec = productSpecs as Record<string, unknown>;
  if (rec.hwid_lock === true || rec.require_hwid === true) {
    return true;
  }
  if (rec.hwid_lock === false) {
    return false;
  }

  const rawDeviceLimit =
    typeof rec.device_limit === "string"
      ? rec.device_limit.trim()
      : typeof rec.device_limit === "number"
        ? String(rec.device_limit)
        : "";

  if (!rawDeviceLimit) return false;
  if (rawDeviceLimit === "1") return true;

  return /^(?:1|một|mot)\s*(?:thiết bị|thiet bi|pc|máy|may|device|hwid)(?=$|[^\p{L}\p{N}_])/iu.test(
    rawDeviceLimit
  );
}

export function hashLegacyHwidHex(rawHwid: string): string {
  const salt = process.env.LICENSE_HWID_SALT?.trim() || "hloi-mods-hwid-v12";
  return crypto
    .createHmac("sha256", salt)
    .update(rawHwid.trim().toLowerCase(), "utf8")
    .digest("hex");
}

export function hashHwidIdentifier(rawHwid: string): string {
  return `hmac256:${hashLegacyHwidHex(rawHwid)}`;
}

export function hashLicenseRateKey(rawLicenseKey: string): string {
  return crypto
    .createHash("sha256")
    .update(rawLicenseKey.trim(), "utf8")
    .digest("hex")
    .slice(0, 24);
}

export const MAX_LOADER_TIMESTAMP_SKEW_SECONDS = 300;

export function isValidLoaderTimestamp(
  rawTimestamp: string | number | null | undefined,
  nowMs = Date.now(),
  maxSkewSeconds = MAX_LOADER_TIMESTAMP_SKEW_SECONDS
): boolean {
  if (rawTimestamp === null || rawTimestamp === undefined) {
    return true;
  }

  let numericValue: number;
  if (typeof rawTimestamp === "number") {
    numericValue = rawTimestamp;
  } else {
    const trimmed = rawTimestamp.trim();
    if (!trimmed) {
      return true;
    }
    if (!/^\d+(?:\.\d+)?$/.test(trimmed)) {
      return false;
    }
    numericValue = Number(trimmed);
  }

  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return false;
  }

  // Auto-normalize Unix milliseconds (>= 1e11) vs Unix seconds
  const tsSeconds = numericValue >= 1e11 ? numericValue / 1000 : numericValue;
  const nowSeconds = nowMs / 1000;
  return Math.abs(nowSeconds - tsSeconds) <= maxSkewSeconds;
}

function hasFreshEmbeddedJsonTimestamp(rawBody: string, nowMs = Date.now()): boolean {
  if (!rawBody.includes('"timestamp"')) {
    return true;
  }
  try {
    const parsed = JSON.parse(rawBody) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return true;
    }
    const rec = parsed as Record<string, unknown>;
    if (!("timestamp" in rec) || rec.timestamp === null || rec.timestamp === undefined) {
      return true;
    }
    if (typeof rec.timestamp !== "number" && typeof rec.timestamp !== "string") {
      return false;
    }
    return isValidLoaderTimestamp(rec.timestamp, nowMs);
  } catch {
    return true;
  }
}

export function verifyOptionalLoaderSignature(
  rawBody: string,
  signatureHeader: string | null,
  timestampHeader?: string | null
): boolean {
  const nowMs = Date.now();
  if (
    timestampHeader !== undefined &&
    timestampHeader !== null &&
    timestampHeader.trim() !== "" &&
    !isValidLoaderTimestamp(timestampHeader, nowMs)
  ) {
    return false;
  }

  if (!hasFreshEmbeddedJsonTimestamp(rawBody, nowMs)) {
    return false;
  }

  const secret = process.env.LICENSE_API_SECRET?.trim() ?? "";
  if (!secret) {
    return true;
  }
  if (!signatureHeader) {
    return false;
  }

  const normalizedHeader = signatureHeader
    .trim()
    .replace(/^sha256=/i, "")
    .toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalizedHeader)) {
    return false;
  }

  const actualBuf = Buffer.from(normalizedHeader, "hex");
  const expectedBodyHex = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");
  const expectedBodyBuf = Buffer.from(expectedBodyHex, "hex");

  if (
    expectedBodyBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBodyBuf, actualBuf)
  ) {
    return true;
  }

  const cleanTimestamp = timestampHeader?.trim() ?? "";
  if (cleanTimestamp) {
    const expectedTsBoundHex = crypto
      .createHmac("sha256", secret)
      .update(`${cleanTimestamp}.${rawBody}`, "utf8")
      .digest("hex");
    const expectedTsBoundBuf = Buffer.from(expectedTsBoundHex, "hex");
    if (
      expectedTsBoundBuf.length === actualBuf.length &&
      crypto.timingSafeEqual(expectedTsBoundBuf, actualBuf)
    ) {
      return true;
    }
  }

  return false;
}

export function timingSafeHexEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash("sha256").update(a, "utf8").digest();
  const digestB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

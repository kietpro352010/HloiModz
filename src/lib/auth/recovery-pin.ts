import "server-only";
import crypto from "node:crypto";

export interface RecoveryPinMetadataV1 {
  salt: string;
  hash: string;
  updated_at: string;
}

const DUMMY_PIN_SALT = Buffer.from(
  "686c6f696d6f64735f7265636f766572",
  "hex"
);
const DUMMY_PIN_HASH = crypto.scryptSync("000000", DUMMY_PIN_SALT, 32);

export function createRecoveryPinMetadata(pin: string): RecoveryPinMetadataV1 {
  const saltBuf = crypto.randomBytes(16);
  const hashBuf = crypto.scryptSync(pin, saltBuf, 32);
  return {
    salt: saltBuf.toString("hex"),
    hash: hashBuf.toString("hex"),
    updated_at: new Date().toISOString(),
  };
}

export function verifyRecoveryPinConstantTime(
  candidatePin: string,
  rawRecord: unknown
): boolean {
  const rec =
    rawRecord && typeof rawRecord === "object" && !Array.isArray(rawRecord)
      ? (rawRecord as Record<string, unknown>)
      : null;
  const saltHex = typeof rec?.salt === "string" ? rec.salt.trim() : "";
  const hashHex = typeof rec?.hash === "string" ? rec.hash.trim() : "";

  const hasValidRecord =
    /^[0-9a-f]{16,128}$/i.test(saltHex) &&
    saltHex.length % 2 === 0 &&
    /^[0-9a-f]{64}$/i.test(hashHex);

  const saltBuf = hasValidRecord
    ? Buffer.from(saltHex, "hex")
    : DUMMY_PIN_SALT;
  const expectedBuf = hasValidRecord
    ? Buffer.from(hashHex, "hex")
    : DUMMY_PIN_HASH;

  const derivedBuf = crypto.scryptSync(candidatePin, saltBuf, 32);
  const hashesMatch =
    derivedBuf.length === expectedBuf.length &&
    crypto.timingSafeEqual(derivedBuf, expectedBuf);

  return hasValidRecord && hashesMatch;
}

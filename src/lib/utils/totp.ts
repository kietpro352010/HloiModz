const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/**
 * Extract a valid RFC 4648 Base32 TOTP secret from either a raw secret string
 * (e.g. `JBSWY3DPEHPK3PXP` or `JBSW Y3DP EHPK 3PXP`) or an `otpauth://totp/...` URI.
 * Returns null for regular backup codes, passwords, or non-Base32 strings.
 */
export function extractBase32TotpSecret(
  rawInput: string | null | undefined
): string | null {
  if (!rawInput) return null;
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (/^otpauth:\/\/totp\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      candidate = parsed.searchParams.get("secret") ?? "";
    } catch {
      return null;
    }
  }

  const normalized = candidate
    .replace(/[\s\-]+/g, "")
    .replace(/=+$/g, "")
    .toUpperCase();

  if (normalized.length < 16 || normalized.length > 128) {
    return null;
  }

  if (!/^[A-Z2-7]+$/.test(normalized)) {
    return null;
  }

  return normalized;
}

export function decodeBase32ToBytes(base32Secret: string): Uint8Array | null {
  const clean = extractBase32TotpSecret(base32Secret);
  if (!clean) return null;

  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (let i = 0; i < clean.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]!);
    if (idx === -1) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return output.length > 0 ? new Uint8Array(output) : null;
}

export interface TotpCodeSnapshot {
  code: string;
  remainingSec: number;
  periodSec: number;
}

/**
 * Zero-dependency RFC 6238 TOTP 6-digit code generator using native Web Crypto HMAC-SHA1.
 * Runs 100% in the browser (or Node 20+ WebCrypto) with 0KB extra bundle weight.
 */
export async function generateTotpCode(
  rawSecret: string,
  nowMs = Date.now(),
  periodSec = 30,
  digits = 6
): Promise<TotpCodeSnapshot | null> {
  const keyBytes = decodeBase32ToBytes(rawSecret);
  if (!keyBytes || keyBytes.length === 0) return null;

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;

  const epochSec = Math.max(0, Math.floor(nowMs / 1000));
  const counter = Math.floor(epochSec / periodSec);
  const remainingSec = periodSec - (epochSec % periodSec);

  const counterBuffer = new ArrayBuffer(8);
  const view = new DataView(counterBuffer);
  view.setUint32(0, Math.floor(counter / 0x100000000), false);
  view.setUint32(4, counter >>> 0, false);

  try {
    const keyBuffer = keyBytes.buffer.slice(
      keyBytes.byteOffset,
      keyBytes.byteOffset + keyBytes.byteLength
    ) as ArrayBuffer;
    const cryptoKey = await subtle.importKey(
      "raw",
      keyBuffer,
      { name: "HMAC", hash: "SHA-1" },
      false,
      ["sign"]
    );
    const sig = new Uint8Array(await subtle.sign("HMAC", cryptoKey, counterBuffer));
    if (sig.length < 20) return null;

    const offset = sig[sig.length - 1]! & 0x0f;
    const binary =
      ((sig[offset]! & 0x7f) << 24) |
      ((sig[offset + 1]! & 0xff) << 16) |
      ((sig[offset + 2]! & 0xff) << 8) |
      (sig[offset + 3]! & 0xff);

    const mod = 10 ** digits;
    const code = String(binary % mod).padStart(digits, "0");
    return { code, remainingSec, periodSec };
  } catch {
    return null;
  }
}

import "server-only";
import { isIP } from "node:net";

export type BoundedJsonResult<T = unknown> =
  | {
      ok: true;
      data: T;
      rawText: string;
    }
  | {
      ok: false;
      status: 400 | 413;
      reason: "payload_too_large" | "invalid_json";
    };

interface HeaderReader {
  get(name: string): string | null;
}

export interface ExtractClientIpOptions {
  trustCloudflareHeaders?: boolean;
  trustedProxyHops?: number;
}

export function normalizeIpCandidate(rawIp: string): string | null {
  const trimmed = rawIp.trim();
  if (!trimmed || trimmed.length > 128) return null;

  let candidate = trimmed;

  // Unwrap bracketed IPv6 with optional :port (`[2001:db8::1]:443` or `[2001:db8::1]`)
  if (candidate.startsWith("[")) {
    const closeIdx = candidate.indexOf("]");
    if (closeIdx <= 1) return null;
    const after = candidate.slice(closeIdx + 1);
    if (after && !/^:\d{1,5}$/.test(after)) return null;
    candidate = candidate.slice(1, closeIdx);
  } else {
    // Strip IPv4 `:port` (`198.51.100.77:54321`) without mangling IPv6 colons
    const firstColon = candidate.indexOf(":");
    const lastColon = candidate.lastIndexOf(":");
    if (firstColon > 0 && firstColon === lastColon) {
      const portPart = candidate.slice(firstColon + 1);
      if (/^\d{1,5}$/.test(portPart)) {
        candidate = candidate.slice(0, firstColon);
      }
    }
  }

  // Strip IPv6 zone index (`fe80::1%eth0`) before validation
  const zoneIdx = candidate.indexOf("%");
  if (zoneIdx > 0) {
    candidate = candidate.slice(0, zoneIdx);
  }

  const lower = candidate.toLowerCase();
  const unwrapped = lower.startsWith("::ffff:") ? lower.slice(7) : lower;
  const family = isIP(unwrapped);
  if (family === 0) {
    return null;
  }

  return unwrapped;
}

export function isPrivateOrReservedIp(validIp: string): boolean {
  const family = isIP(validIp);
  if (family === 4) {
    const parts = validIp.split(".").map((n) => Number.parseInt(n, 10));
    const [a = -1, b = -1, c = -1] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // RFC 6598 CGNAT
    if (a === 169 && b === 254) return true; // RFC 3927 Link-local
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC 1918
    if (a === 192 && b === 168) return true; // RFC 1918
    if (a === 192 && b === 0 && c === 0) return true; // IETF Protocol Assignments
    if (a === 198 && (b === 18 || b === 19)) return true; // RFC 2544 Benchmarking
    if (a >= 224) return true; // Multicast & Reserved/Broadcast
    return false;
  }

  if (family === 6) {
    if (validIp === "::1" || validIp === "::") return true;
    if (validIp.startsWith("fc") || validIp.startsWith("fd")) return true; // fc00::/7 ULA
    if (/^fe[89ab][0-9a-f]?:/.test(validIp) || validIp.startsWith("fe80:")) {
      return true; // fe80::/10 Link-local
    }
    if (validIp.startsWith("ff")) return true; // ff00::/8 Multicast
    return false;
  }

  return true;
}

/**
 * Verifies that an outbound HTTPS hostname is not a loopback, link-local,
 * RFC1918 private, CGNAT, multicast, or internal `.local`/`.internal` target.
 */
export function isSafeExternalUpstreamHost(rawHostname: string): boolean {
  const trimmed = rawHostname.trim().toLowerCase();
  if (!trimmed) return false;

  const unwrapped =
    trimmed.startsWith("[") && trimmed.endsWith("]")
      ? trimmed.slice(1, -1)
      : trimmed;

  if (
    unwrapped === "localhost" ||
    unwrapped.endsWith(".localhost") ||
    unwrapped.endsWith(".local") ||
    unwrapped.endsWith(".internal")
  ) {
    return false;
  }

  const normalizedIp = normalizeIpCandidate(unwrapped);
  if (normalizedIp) {
    return !isPrivateOrReservedIp(normalizedIp);
  }

  return unwrapped.includes(".");
}

function resolveTrustedProxyHops(override?: number): number {
  if (
    typeof override === "number" &&
    Number.isInteger(override) &&
    override >= 0
  ) {
    return Math.min(override, 16);
  }

  const rawEnv = process.env.TRUSTED_PROXY_HOPS?.trim() ?? "";
  if (/^\d+$/.test(rawEnv)) {
    const parsed = Number.parseInt(rawEnv, 10);
    if (parsed >= 0 && parsed <= 16) {
      return parsed;
    }
  }

  return 1;
}

/**
 * Extracts and validates the requester IP address using `node:net` `isIP`.
 * - Ignores spoofable `True-Client-IP` and `X-Real-IP` headers unconditionally.
 * - Reads `CF-Connecting-IP` ONLY when `TRUST_CLOUDFLARE_HEADERS=true`.
 * - Traverses `X-Forwarded-For` from right to left using `TRUSTED_PROXY_HOPS` (default 1)
 *   after stripping trailing internal private load-balancer hops.
 */
export function extractClientIpFromHeaders(
  headerSource: HeaderReader,
  options?: ExtractClientIpOptions
): string {
  const trustCloudflare =
    options?.trustCloudflareHeaders ??
    process.env.TRUST_CLOUDFLARE_HEADERS?.trim().toLowerCase() === "true";

  if (trustCloudflare) {
    const cfRaw = headerSource.get("cf-connecting-ip");
    if (cfRaw) {
      const validCfIp = normalizeIpCandidate(cfRaw);
      if (validCfIp) {
        return validCfIp;
      }
    }
  }

  const xff = headerSource.get("x-forwarded-for");
  if (xff) {
    const validHops: string[] = [];
    for (const rawEntry of xff.split(",")) {
      const parsedIp = normalizeIpCandidate(rawEntry);
      if (parsedIp) {
        validHops.push(parsedIp);
      }
    }

    if (validHops.length === 0) {
      return "unknown";
    }

    // Strip internal private/loopback reverse-proxy hops appended at the tail (e.g., 10.x.x.x)
    let publicTailEnd = validHops.length;
    while (
      publicTailEnd > 0 &&
      isPrivateOrReservedIp(validHops[publicTailEnd - 1]!)
    ) {
      publicTailEnd -= 1;
    }

    if (publicTailEnd === 0) {
      // Local/loopback-only request (e.g. 127.0.0.1 in dev/tests)
      return validHops[validHops.length - 1]!;
    }

    const trustedHops = resolveTrustedProxyHops(options?.trustedProxyHops);
    if (trustedHops === 0) {
      return "unknown";
    }
    const startIdx = Math.max(0, publicTailEnd - trustedHops);

    for (let idx = startIdx; idx < publicTailEnd; idx += 1) {
      const candidate = validHops[idx]!;
      if (!isPrivateOrReservedIp(candidate)) {
        return candidate;
      }
    }

    return validHops[publicTailEnd - 1]!;
  }

  return "unknown";
}

/**
 * Reads and parses a JSON request body while strictly enforcing a UTF-8 byte cap
 * against both oversized Content-Length headers and chunked streaming floods.
 */
export async function readBoundedJsonBody<T = unknown>(
  request: Request,
  maxBytes = 65_536
): Promise<BoundedJsonResult<T>> {
  const contentLengthRaw = request.headers.get("content-length")?.trim();
  if (contentLengthRaw && /^[0-9]+$/.test(contentLengthRaw)) {
    const declaredLength = Number.parseInt(contentLengthRaw, 10);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return {
        ok: false,
        status: 413,
        reason: "payload_too_large",
      };
    }
  }

  let rawText = "";
  try {
    if (request.body && typeof request.body.getReader === "function") {
      const reader = request.body.getReader();
      const chunks: Uint8Array[] = [];
      let receivedBytes = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;

          receivedBytes += value.byteLength;
          if (receivedBytes > maxBytes) {
            try {
              await reader.cancel();
            } catch {
              // Ignore stream cancel errors on early size rejection
            }
            return {
              ok: false,
              status: 413,
              reason: "payload_too_large",
            };
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }

      const merged = new Uint8Array(receivedBytes);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      rawText = new TextDecoder("utf-8", { fatal: false }).decode(merged);
    } else {
      rawText = await request.text();
      if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
        return {
          ok: false,
          status: 413,
          reason: "payload_too_large",
        };
      }
    }
  } catch {
    return {
      ok: false,
      status: 400,
      reason: "invalid_json",
    };
  }

  if (!rawText.trim()) {
    return {
      ok: false,
      status: 400,
      reason: "invalid_json",
    };
  }

  try {
    const data = JSON.parse(rawText) as T;
    return { ok: true, data, rawText };
  } catch {
    return {
      ok: false,
      status: 400,
      reason: "invalid_json",
    };
  }
}

/**
 * Reads and parses a third-party `fetch()` JSON response while enforcing a strict
 * byte ceiling (default 32KB) to protect the 384MB Node heap against oversized upstream bodies.
 */
export async function readBoundedResponseJson<T = unknown>(
  response: Response,
  maxBytes = 32_768
): Promise<BoundedJsonResult<T>> {
  const contentLengthRaw =
    typeof response.headers?.get === "function"
      ? response.headers.get("content-length")?.trim()
      : undefined;
  if (contentLengthRaw && /^[0-9]+$/.test(contentLengthRaw)) {
    const declaredLength = Number.parseInt(contentLengthRaw, 10);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      try {
        await response.body?.cancel();
      } catch {
        // Ignore stream cancel errors
      }
      return {
        ok: false,
        status: 413,
        reason: "payload_too_large",
      };
    }
  }

  try {
    if (response.body && typeof response.body.getReader === "function") {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let receivedBytes = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;

          receivedBytes += value.byteLength;
          if (receivedBytes > maxBytes) {
            try {
              await reader.cancel();
            } catch {
              // Ignore stream cancel errors
            }
            return {
              ok: false,
              status: 413,
              reason: "payload_too_large",
            };
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }

      const merged = new Uint8Array(receivedBytes);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      const rawText = new TextDecoder("utf-8", { fatal: false }).decode(merged);
      if (!rawText.trim()) {
        return { ok: false, status: 400, reason: "invalid_json" };
      }
      return { ok: true, data: JSON.parse(rawText) as T, rawText };
    }

    if (typeof response.text === "function") {
      const rawText = await response.text();
      if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
        return { ok: false, status: 413, reason: "payload_too_large" };
      }
      if (!rawText.trim()) {
        return { ok: false, status: 400, reason: "invalid_json" };
      }
      return { ok: true, data: JSON.parse(rawText) as T, rawText };
    }

    if (typeof response.json === "function") {
      const data = (await response.json()) as T;
      const serialized = JSON.stringify(data) ?? "";
      if (Buffer.byteLength(serialized, "utf8") > maxBytes) {
        return { ok: false, status: 413, reason: "payload_too_large" };
      }
      return { ok: true, data, rawText: serialized };
    }
  } catch {
    return {
      ok: false,
      status: 400,
      reason: "invalid_json",
    };
  }

  return {
    ok: false,
    status: 400,
    reason: "invalid_json",
  };
}

interface L1AuthFailureBucket {
  count: number;
  resetAtMs: number;
}

const MAX_L1_AUTH_SHIELD_KEYS = 2_000;
const DEFAULT_L1_AUTH_FAILURE_LIMIT = 12;
const DEFAULT_L1_AUTH_WINDOW_MS = 60_000;
const l1AuthFailureMap = new Map<string, L1AuthFailureBucket>();

export interface L1AuthShieldStatus {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  resetAt: Date;
}

export function resetL1AuthFailureShield(): void {
  l1AuthFailureMap.clear();
}

function computeRetryAfterSeconds(resetAtMs: number, nowMs: number): number {
  return Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000));
}

/**
 * Zero-DB, O(1) bounded L1 LRU shield for unauthenticated webhook/callback/Bearer
 * endpoints so spoofed signature/token floods never trigger Supabase/Postgres queries.
 */
export function peekL1AuthFailureShield(
  scope: string,
  ip: string,
  limit = DEFAULT_L1_AUTH_FAILURE_LIMIT,
  windowMs = DEFAULT_L1_AUTH_WINDOW_MS,
  nowMs = Date.now()
): L1AuthShieldStatus {
  const key = `${scope}:${ip}`;
  const entry = l1AuthFailureMap.get(key);
  if (!entry || nowMs >= entry.resetAtMs) {
    if (entry) l1AuthFailureMap.delete(key);
    const resetAtMs = nowMs + windowMs;
    return {
      allowed: true,
      remaining: limit,
      retryAfterSeconds: computeRetryAfterSeconds(resetAtMs, nowMs),
      resetAt: new Date(resetAtMs),
    };
  }

  l1AuthFailureMap.delete(key);
  l1AuthFailureMap.set(key, entry);
  const allowed = entry.count < limit;
  return {
    allowed,
    remaining: Math.max(0, limit - entry.count),
    retryAfterSeconds: computeRetryAfterSeconds(entry.resetAtMs, nowMs),
    resetAt: new Date(entry.resetAtMs),
  };
}

export function recordL1AuthFailure(
  scope: string,
  ip: string,
  limit = DEFAULT_L1_AUTH_FAILURE_LIMIT,
  windowMs = DEFAULT_L1_AUTH_WINDOW_MS,
  nowMs = Date.now()
): L1AuthShieldStatus {
  const key = `${scope}:${ip}`;
  const existing = l1AuthFailureMap.get(key);
  const resetAtMs =
    existing && nowMs < existing.resetAtMs
      ? existing.resetAtMs
      : nowMs + windowMs;
  const nextCount =
    existing && nowMs < existing.resetAtMs ? existing.count + 1 : 1;

  if (l1AuthFailureMap.has(key)) {
    l1AuthFailureMap.delete(key);
  } else if (l1AuthFailureMap.size >= MAX_L1_AUTH_SHIELD_KEYS) {
    for (const [k, v] of l1AuthFailureMap) {
      if (nowMs >= v.resetAtMs) {
        l1AuthFailureMap.delete(k);
      }
      if (l1AuthFailureMap.size < MAX_L1_AUTH_SHIELD_KEYS) {
        break;
      }
    }
    if (l1AuthFailureMap.size >= MAX_L1_AUTH_SHIELD_KEYS) {
      const oldest = l1AuthFailureMap.keys().next().value;
      if (typeof oldest === "string") {
        l1AuthFailureMap.delete(oldest);
      }
    }
  }

  l1AuthFailureMap.set(key, { count: nextCount, resetAtMs });
  const allowed = nextCount <= limit;
  return {
    allowed,
    remaining: Math.max(0, limit - nextCount),
    retryAfterSeconds: computeRetryAfterSeconds(resetAtMs, nowMs),
    resetAt: new Date(resetAtMs),
  };
}

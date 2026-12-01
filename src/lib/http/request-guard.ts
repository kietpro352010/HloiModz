import "server-only";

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

/**
 * Extracts and normalizes the requester IP address from standard proxy headers.
 */
export function extractClientIpFromHeaders(headerSource: HeaderReader): string {
  const xff = headerSource.get("x-forwarded-for");
  if (xff) {
    const firstIp = xff.split(",")[0]?.trim();
    if (firstIp) return firstIp.slice(0, 64);
  }

  const realIp = headerSource.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);

  const cfIp = headerSource.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp.slice(0, 64);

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

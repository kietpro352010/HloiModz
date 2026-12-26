import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { extractClientIpFromHeaders } from "@/lib/http/request-guard";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";

export type RateLimitPresetName =
  | "auth"
  | "auth_ip"
  | "withdraw_pin"
  | "deposit"
  | "purchase"
  | "status"
  | "search"
  | "coupon"
  | "roblox_lookup";

export interface RateLimitPreset {
  limit: number;
  windowSeconds: number;
}

export const RATE_LIMIT_PRESETS: Record<RateLimitPresetName, RateLimitPreset> = {
  auth: { limit: 5, windowSeconds: 60 },
  auth_ip: { limit: 12, windowSeconds: 60 },
  withdraw_pin: { limit: 5, windowSeconds: 1800 },
  deposit: { limit: 5, windowSeconds: 60 },
  purchase: { limit: 10, windowSeconds: 60 },
  status: { limit: 30, windowSeconds: 60 },
  search: { limit: 45, windowSeconds: 60 },
  coupon: { limit: 15, windowSeconds: 60 },
  roblox_lookup: { limit: 20, windowSeconds: 60 },
};

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
  source: "memory" | "upstash" | "postgres" | "unconfigured";
}

export interface RateLimitStoreRow {
  key: string;
  window_start: string;
  count: number;
}

export interface PostgresRateLimitAdapter {
  getRow(key: string): Promise<RateLimitStoreRow | null>;
  insertRow(key: string, windowStartIso: string, count: number): Promise<boolean>;
  resetWindow(
    key: string,
    previousWindowStartIso: string,
    newWindowStartIso: string
  ): Promise<boolean>;
  incrementCount(
    key: string,
    expectedWindowStartIso: string,
    expectedCount: number
  ): Promise<boolean>;
}

interface L1RateLimitEntry {
  count: number;
  resetAtMs: number;
  blocked: boolean;
}

export const MAX_L1_RATE_LIMIT_KEYS = 2_000;
const l1RateLimitCache = new Map<string, L1RateLimitEntry>();

interface UpstashCredentials {
  url: string;
  token: string;
}

let cachedRedis: Redis | null = null;
let cachedRedisFingerprint = "";
const cachedLimiters = new Map<string, Ratelimit>();
const upstashEphemeralCache = new Map<string, number>();

export function resetRateLimitL1Cache(): void {
  l1RateLimitCache.clear();
  upstashEphemeralCache.clear();
}

export function markRateLimitBlocked(
  presetName: RateLimitPresetName,
  identifier: string,
  resetAt?: Date
): void {
  const preset = RATE_LIMIT_PRESETS[presetName];
  const scopedKey = `${presetName}:${identifier}`;
  const nowMs = Date.now();
  const parsedResetMs = resetAt ? resetAt.getTime() : NaN;
  const resetAtMs =
    Number.isFinite(parsedResetMs) && parsedResetMs > nowMs
      ? parsedResetMs
      : nowMs + preset.windowSeconds * 1000;

  setL1Entry(
    scopedKey,
    {
      count: preset.limit,
      resetAtMs,
      blocked: true,
    },
    nowMs
  );
}

function getL1Entry(key: string, nowMs: number): L1RateLimitEntry | null {
  const entry = l1RateLimitCache.get(key);
  if (!entry) return null;
  if (nowMs >= entry.resetAtMs) {
    l1RateLimitCache.delete(key);
    return null;
  }
  // Refresh LRU recency order
  l1RateLimitCache.delete(key);
  l1RateLimitCache.set(key, entry);
  return entry;
}

function setL1Entry(
  key: string,
  entry: L1RateLimitEntry,
  nowMs: number
): void {
  if (l1RateLimitCache.has(key)) {
    l1RateLimitCache.delete(key);
  } else if (l1RateLimitCache.size >= MAX_L1_RATE_LIMIT_KEYS) {
    for (const [k, v] of l1RateLimitCache) {
      if (nowMs >= v.resetAtMs) {
        l1RateLimitCache.delete(k);
      }
      if (l1RateLimitCache.size < MAX_L1_RATE_LIMIT_KEYS) {
        break;
      }
    }
    if (l1RateLimitCache.size >= MAX_L1_RATE_LIMIT_KEYS) {
      const oldestKey = l1RateLimitCache.keys().next().value;
      if (typeof oldestKey === "string") {
        l1RateLimitCache.delete(oldestKey);
      }
    }
  }
  l1RateLimitCache.set(key, entry);
}

function syncL2ResultToL1(
  scopedKey: string,
  preset: RateLimitPreset,
  result: RateLimitResult,
  nowMs: number
): RateLimitResult {
  const resetAtMs = result.resetAt.getTime();
  if (Number.isFinite(resetAtMs) && resetAtMs > nowMs) {
    setL1Entry(
      scopedKey,
      {
        count: Math.max(0, preset.limit - result.remaining),
        resetAtMs,
        blocked: !result.allowed,
      },
      nowMs
    );
  }
  return result;
}

function consumeL1FallbackRateLimit(
  scopedKey: string,
  preset: RateLimitPreset,
  nowMs: number
): RateLimitResult {
  const existing = getL1Entry(scopedKey, nowMs);
  const resetAtMs = existing
    ? existing.resetAtMs
    : nowMs + preset.windowSeconds * 1000;
  const nextCount = (existing?.count ?? 0) + 1;
  const allowed = nextCount <= preset.limit;

  setL1Entry(
    scopedKey,
    {
      count: nextCount,
      resetAtMs,
      blocked: !allowed,
    },
    nowMs
  );

  return {
    allowed,
    remaining: allowed ? Math.max(0, preset.limit - nextCount) : 0,
    resetAt: new Date(resetAtMs),
    source: allowed ? "unconfigured" : "memory",
  };
}

function resolveUpstashCredentials(): UpstashCredentials | null {
  const url =
    process.env.UPSTASH_REDIS_REST_URL?.trim() ||
    process.env.KV_REST_API_URL?.trim() ||
    "";
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ||
    process.env.KV_REST_API_TOKEN?.trim() ||
    "";
  if (!url || !token) {
    return null;
  }
  return { url, token };
}

function getUpstashLimiter(
  preset: RateLimitPreset,
  creds: UpstashCredentials
): Ratelimit {
  const fingerprint = `${creds.url}|${creds.token}`;
  if (!cachedRedis || cachedRedisFingerprint !== fingerprint) {
    cachedRedis = new Redis({
      url: creds.url,
      token: creds.token,
    });
    cachedRedisFingerprint = fingerprint;
    cachedLimiters.clear();
    upstashEphemeralCache.clear();
  }

  if (upstashEphemeralCache.size >= MAX_L1_RATE_LIMIT_KEYS) {
    upstashEphemeralCache.clear();
  }

  const cacheKey = `${preset.limit}:${preset.windowSeconds}`;
  const existing = cachedLimiters.get(cacheKey);
  if (existing) {
    return existing;
  }

  const limiter = new Ratelimit({
    redis: cachedRedis,
    limiter: Ratelimit.slidingWindow(preset.limit, `${preset.windowSeconds} s`),
    prefix: "hloi:rl",
    ephemeralCache: upstashEphemeralCache,
  });

  cachedLimiters.set(cacheKey, limiter);
  return limiter;
}

function createSupabaseRateLimitAdapter(
  existingAdmin?: SupabaseClient<Database> | null
): PostgresRateLimitAdapter | null {
  const admin = existingAdmin ?? tryCreateAdminClient();
  if (!admin) return null;

  return {
    async getRow(key) {
      const { data, error } = await admin
        .from("rate_limits")
        .select("key, window_start, count")
        .eq("key", key)
        .maybeSingle();

      if (error) {
        throw new Error(
          `rate_limits getRow failed: ${error.code ?? error.message}`
        );
      }
      return data ?? null;
    },
    async insertRow(key, windowStartIso, count) {
      const { error } = await admin.from("rate_limits").insert({
        key,
        window_start: windowStartIso,
        count,
      });
      if (!error) return true;
      if (error.code === "23505") return false;
      throw new Error(
        `rate_limits insertRow failed: ${error.code ?? error.message}`
      );
    },
    async resetWindow(key, previousWindowStartIso, newWindowStartIso) {
      const { data, error } = await admin
        .from("rate_limits")
        .update({
          window_start: newWindowStartIso,
          count: 1,
        })
        .eq("key", key)
        .eq("window_start", previousWindowStartIso)
        .select("key");

      if (error) {
        throw new Error(
          `rate_limits resetWindow failed: ${error.code ?? error.message}`
        );
      }
      return Array.isArray(data) && data.length > 0;
    },
    async incrementCount(key, expectedWindowStartIso, expectedCount) {
      const { data, error } = await admin
        .from("rate_limits")
        .update({
          count: expectedCount + 1,
        })
        .eq("key", key)
        .eq("window_start", expectedWindowStartIso)
        .eq("count", expectedCount)
        .select("key");

      if (error) {
        throw new Error(
          `rate_limits incrementCount failed: ${error.code ?? error.message}`
        );
      }
      return Array.isArray(data) && data.length > 0;
    },
  };
}

export async function checkPostgresRateLimit(
  adapter: PostgresRateLimitAdapter,
  key: string,
  preset: RateLimitPreset,
  now = new Date()
): Promise<RateLimitResult> {
  const windowMs = preset.windowSeconds * 1000;
  const nowIso = now.toISOString();

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const row = await adapter.getRow(key);

    if (!row) {
      const inserted = await adapter.insertRow(key, nowIso, 1);
      if (inserted) {
        return {
          allowed: true,
          remaining: Math.max(0, preset.limit - 1),
          resetAt: new Date(now.getTime() + windowMs),
          source: "postgres",
        };
      }
      continue;
    }

    const windowStartMs = new Date(row.window_start).getTime();
    if (!Number.isFinite(windowStartMs) || now.getTime() - windowStartMs >= windowMs) {
      const resetOk = await adapter.resetWindow(key, row.window_start, nowIso);
      if (resetOk) {
        return {
          allowed: true,
          remaining: Math.max(0, preset.limit - 1),
          resetAt: new Date(now.getTime() + windowMs),
          source: "postgres",
        };
      }
      continue;
    }

    const resetAt = new Date(windowStartMs + windowMs);
    if (row.count >= preset.limit) {
      return {
        allowed: false,
        remaining: 0,
        resetAt,
        source: "postgres",
      };
    }

    const incremented = await adapter.incrementCount(
      key,
      row.window_start,
      row.count
    );
    if (incremented) {
      return {
        allowed: true,
        remaining: Math.max(0, preset.limit - (row.count + 1)),
        resetAt,
        source: "postgres",
      };
    }
  }

  return {
    allowed: false,
    remaining: 0,
    resetAt: new Date(now.getTime() + windowMs),
    source: "postgres",
  };
}

/**
 * Read-only rate-limit inspection (checks L1 blocked cache and Postgres window state
 * without consuming/incrementing quota). Used before credential checks to block already
 * locked-out accounts while only incrementing failed attempts on bad credentials.
 */
export async function peekRateLimit(
  presetName: RateLimitPresetName,
  identifier: string
): Promise<RateLimitResult> {
  const preset = RATE_LIMIT_PRESETS[presetName];
  const scopedKey = `${presetName}:${identifier}`;
  const nowMs = Date.now();
  const fallbackReset = new Date(nowMs + preset.windowSeconds * 1000);

  const l1 = getL1Entry(scopedKey, nowMs);
  if (l1 && (l1.blocked || l1.count >= preset.limit)) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: new Date(l1.resetAtMs),
      source: "memory",
    };
  }

  const upstashCreds = resolveUpstashCredentials();
  if (upstashCreds) {
    try {
      const limiter = getUpstashLimiter(preset, upstashCreds);
      if (typeof limiter.getRemaining === "function") {
        const rem = await limiter.getRemaining(scopedKey);
        const remaining = Math.max(0, Math.floor(rem.remaining));
        const effectiveLimit =
          typeof rem.limit === "number" && rem.limit > 0
            ? rem.limit
            : preset.limit;
        const allowed = remaining > 0;
        const resetAt =
          typeof rem.reset === "number" && Number.isFinite(rem.reset)
            ? new Date(rem.reset)
            : fallbackReset;
        return syncL2ResultToL1(
          scopedKey,
          { limit: effectiveLimit, windowSeconds: preset.windowSeconds },
          {
            allowed,
            remaining,
            resetAt,
            source: "upstash",
          },
          nowMs
        );
      }
    } catch {
      // Fall through to Postgres / L1 fallback if Upstash is temporarily unreachable
    }
  }

  const admin = tryCreateAdminClient();
  if (admin && typeof admin.from === "function") {
    try {
      const pgAdapter = createSupabaseRateLimitAdapter(admin);
      if (pgAdapter) {
        const row = await pgAdapter.getRow(scopedKey);
        if (row) {
          const windowStartMs = new Date(row.window_start).getTime();
          const windowMs = preset.windowSeconds * 1000;
          if (Number.isFinite(windowStartMs) && nowMs - windowStartMs < windowMs) {
            const resetAt = new Date(windowStartMs + windowMs);
            const allowed = row.count < preset.limit;
            if (!allowed) {
              setL1Entry(
                scopedKey,
                { count: row.count, resetAtMs: resetAt.getTime(), blocked: true },
                nowMs
              );
            }
            return {
              allowed,
              remaining: Math.max(0, preset.limit - row.count),
              resetAt,
              source: "postgres",
            };
          }
        }
      }
    } catch {
      // Fall back to L1 state when read-only probe is unavailable
    }
  }

  return {
    allowed: true,
    remaining: l1 ? Math.max(0, preset.limit - l1.count) : preset.limit,
    resetAt: l1 ? new Date(l1.resetAtMs) : fallbackReset,
    source: l1 ? "memory" : "unconfigured",
  };
}

export async function checkRateLimit(
  presetName: RateLimitPresetName,
  identifier: string
): Promise<RateLimitResult> {
  const preset = RATE_LIMIT_PRESETS[presetName];
  const scopedKey = `${presetName}:${identifier}`;
  const nowMs = Date.now();
  const fallbackReset = new Date(nowMs + preset.windowSeconds * 1000);

  // L1 Bounded LRU Fast-Reject Shield (<= 2,000 keys, zero DB/Redis IOPS on flood)
  const cachedBlocked = getL1Entry(scopedKey, nowMs);
  if (cachedBlocked?.blocked) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: new Date(cachedBlocked.resetAtMs),
      source: "memory",
    };
  }

  const upstashCreds = resolveUpstashCredentials();
  if (upstashCreds) {
    try {
      const limiter = getUpstashLimiter(preset, upstashCreds);
      const res = await limiter.limit(scopedKey);
      return syncL2ResultToL1(
        scopedKey,
        preset,
        {
          allowed: res.success,
          remaining: res.remaining,
          resetAt: new Date(res.reset),
          source: "upstash",
        },
        nowMs
      );
    } catch {
      // Fall through to Postgres / L1 fallback if Upstash is temporarily unavailable
    }
  }

  const admin = tryCreateAdminClient();
  if (admin) {
    if (typeof admin.rpc === "function") {
      try {
        const { data, error } = await admin.rpc("consume_rate_limit", {
          p_key: scopedKey,
          p_limit: preset.limit,
          p_window_seconds: preset.windowSeconds,
        });

        if (!error && data && typeof data === "object" && !Array.isArray(data)) {
          const record = data as Record<string, unknown>;
          if (typeof record.allowed === "boolean") {
            const remaining =
              typeof record.remaining === "number" &&
              Number.isFinite(record.remaining)
                ? Math.max(0, Math.floor(record.remaining))
                : record.allowed
                  ? Math.max(0, preset.limit - 1)
                  : 0;
            const parsedReset =
              typeof record.reset_at === "string"
                ? new Date(record.reset_at)
                : fallbackReset;
            const resetAt = Number.isFinite(parsedReset.getTime())
              ? parsedReset
              : fallbackReset;

            return syncL2ResultToL1(
              scopedKey,
              preset,
              {
                allowed: record.allowed,
                remaining,
                resetAt,
                source: "postgres",
              },
              nowMs
            );
          }
        }
      } catch {
        // Fallback to multi-query adapter if RPC is unavailable
      }
    }

    if (typeof admin.from === "function") {
      const pgAdapter = createSupabaseRateLimitAdapter(admin);
      if (pgAdapter) {
        try {
          const pgRes = await checkPostgresRateLimit(
            pgAdapter,
            scopedKey,
            preset
          );
          return syncL2ResultToL1(scopedKey, preset, pgRes, nowMs);
        } catch {
          return consumeL1FallbackRateLimit(scopedKey, preset, nowMs);
        }
      }
    }
  }

  return consumeL1FallbackRateLimit(scopedKey, preset, nowMs);
}

export async function getClientIp(): Promise<string> {
  try {
    const headerStore = await headers();
    return extractClientIpFromHeaders(headerStore);
  } catch {
    // Called outside a Next.js request context
  }
  return "unknown";
}

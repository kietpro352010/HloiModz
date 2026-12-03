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
  | "deposit"
  | "purchase"
  | "status"
  | "search"
  | "coupon";

export interface RateLimitPreset {
  limit: number;
  windowSeconds: number;
}

export const RATE_LIMIT_PRESETS: Record<RateLimitPresetName, RateLimitPreset> = {
  auth: { limit: 5, windowSeconds: 60 },
  deposit: { limit: 5, windowSeconds: 60 },
  purchase: { limit: 10, windowSeconds: 60 },
  status: { limit: 30, windowSeconds: 60 },
  search: { limit: 45, windowSeconds: 60 },
  coupon: { limit: 15, windowSeconds: 60 },
};

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
  source: "upstash" | "postgres" | "unconfigured";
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

let cachedRedis: Redis | null = null;
const cachedLimiters = new Map<string, Ratelimit>();

function isUpstashConfigured(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL &&
      process.env.UPSTASH_REDIS_REST_TOKEN
  );
}

function getUpstashLimiter(preset: RateLimitPreset): Ratelimit {
  const cacheKey = `${preset.limit}:${preset.windowSeconds}`;
  const existing = cachedLimiters.get(cacheKey);
  if (existing) {
    return existing;
  }

  if (!cachedRedis) {
    cachedRedis = new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL!,
      token: process.env.UPSTASH_REDIS_REST_TOKEN!,
    });
  }

  const limiter = new Ratelimit({
    redis: cachedRedis,
    limiter: Ratelimit.slidingWindow(preset.limit, `${preset.windowSeconds} s`),
    prefix: "hloi:rl",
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

export async function checkRateLimit(
  presetName: RateLimitPresetName,
  identifier: string
): Promise<RateLimitResult> {
  const preset = RATE_LIMIT_PRESETS[presetName];
  const scopedKey = `${presetName}:${identifier}`;
  const fallbackReset = new Date(Date.now() + preset.windowSeconds * 1000);

  if (isUpstashConfigured()) {
    try {
      const limiter = getUpstashLimiter(preset);
      const res = await limiter.limit(scopedKey);
      return {
        allowed: res.success,
        remaining: res.remaining,
        resetAt: new Date(res.reset),
        source: "upstash",
      };
    } catch {
      // Fall through to Postgres fallback if Upstash is temporarily unavailable
    }
  }

  const admin = tryCreateAdminClient();
  if (admin) {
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

          return {
            allowed: record.allowed,
            remaining,
            resetAt,
            source: "postgres",
          };
        }
      }
    } catch {
      // Fallback to multi-query adapter if RPC is unavailable
    }

    const pgAdapter = createSupabaseRateLimitAdapter(admin);
    if (pgAdapter) {
      try {
        return await checkPostgresRateLimit(pgAdapter, scopedKey, preset);
      } catch {
        return {
          allowed: true,
          remaining: preset.limit,
          resetAt: fallbackReset,
          source: "unconfigured",
        };
      }
    }
  }

  return {
    allowed: true,
    remaining: preset.limit,
    resetAt: fallbackReset,
    source: "unconfigured",
  };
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

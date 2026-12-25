import "server-only";
import crypto from "node:crypto";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import { normalizeSupabaseKey, normalizeSupabaseUrl } from "./url";

export type SupabaseAdminKeyKind =
  | "missing"
  | "sb_secret"
  | "sb_publishable"
  | "legacy_service_role_jwt"
  | "legacy_anon_jwt"
  | "legacy_other_jwt"
  | "unknown";

export interface SupabaseAdminKeyMetadata {
  kind: SupabaseAdminKeyKind;
  projectRefMatch: boolean | null;
  sameAsAnonKey: boolean;
  hasNonAscii: boolean;
}

function getAdminSupabaseEnv(): { url: string; serviceRoleKey: string } | null {
  const url = normalizeSupabaseUrl(
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL
  );
  const serviceRoleKey = normalizeSupabaseKey(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
  );
  if (!url || !serviceRoleKey) return null;
  return { url, serviceRoleKey };
}

function extractProjectRefFromUrl(url: string): string | null {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    const match = hostname.match(/^([a-z0-9-]+)\.supabase\.(co|in)$/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

function decodeJwtPayloadSafe(
  token: string
): { role?: string; ref?: string; iss?: string } | null {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return null;
  }
  try {
    const raw = Buffer.from(parts[1], "base64url").toString("utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const rec = parsed as Record<string, unknown>;
    return {
      role: typeof rec.role === "string" ? rec.role : undefined,
      ref: typeof rec.ref === "string" ? rec.ref : undefined,
      iss: typeof rec.iss === "string" ? rec.iss : undefined,
    };
  } catch {
    return null;
  }
}

function equalSha256ConstantTime(a: string, b: string): boolean {
  const da = crypto.createHash("sha256").update(a, "utf8").digest();
  const db = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(da, db);
}

/**
 * Inspects ONLY non-secret structural metadata of the configured admin key
 * (never returns or logs any portion of the secret key itself).
 */
export function inspectConfiguredAdminKeyMetadata(): SupabaseAdminKeyMetadata {
  const env = getAdminSupabaseEnv();
  if (!env) {
    return {
      kind: "missing",
      projectRefMatch: null,
      sameAsAnonKey: false,
      hasNonAscii: false,
    };
  }

  const { url, serviceRoleKey } = env;
  const anonKey = normalizeSupabaseKey(
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  const sameAsAnonKey = Boolean(
    anonKey && equalSha256ConstantTime(serviceRoleKey, anonKey)
  );
  const hasNonAscii = /[^\x20-\x7E]/.test(serviceRoleKey);

  if (serviceRoleKey.startsWith("sb_secret_")) {
    return {
      kind: "sb_secret",
      projectRefMatch: null,
      sameAsAnonKey,
      hasNonAscii,
    };
  }
  if (serviceRoleKey.startsWith("sb_publishable_")) {
    return {
      kind: "sb_publishable",
      projectRefMatch: null,
      sameAsAnonKey,
      hasNonAscii,
    };
  }

  const jwtPayload = decodeJwtPayloadSafe(serviceRoleKey);
  if (jwtPayload) {
    const urlRef = extractProjectRefFromUrl(url);
    const projectRefMatch =
      urlRef && jwtPayload.ref
        ? urlRef === jwtPayload.ref.toLowerCase()
        : null;
    const role = (jwtPayload.role ?? "").toLowerCase();
    const kind: SupabaseAdminKeyKind =
      role === "service_role"
        ? "legacy_service_role_jwt"
        : role === "anon"
          ? "legacy_anon_jwt"
          : "legacy_other_jwt";
    return {
      kind,
      projectRefMatch,
      sameAsAnonKey,
      hasNonAscii,
    };
  }

  return {
    kind: "unknown",
    projectRefMatch: null,
    sameAsAnonKey,
    hasNonAscii,
  };
}

export function isSupabaseAdminConfigured(): boolean {
  return getAdminSupabaseEnv() !== null;
}

let cachedAdminClient: {
  key: string;
  client: SupabaseClient<Database>;
} | null = null;

export function createAdminClient(): SupabaseClient<Database> {
  const env = getAdminSupabaseEnv();

  if (!env) {
    throw new Error(
      "Chưa cấu hình hoặc URL Supabase Admin không hợp lệ (cần NEXT_PUBLIC_SUPABASE_URL dạng https://<project>.supabase.co và SUPABASE_SERVICE_ROLE_KEY)."
    );
  }

  const cacheKey = `${env.url}::${env.serviceRoleKey}`;
  if (cachedAdminClient && cachedAdminClient.key === cacheKey) {
    return cachedAdminClient.client;
  }

  const client = createSupabaseClient<Database>(env.url, env.serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  cachedAdminClient = { key: cacheKey, client };
  return client;
}

export function tryCreateAdminClient(): SupabaseClient<Database> | null {
  if (!isSupabaseAdminConfigured()) {
    return null;
  }
  return createAdminClient();
}

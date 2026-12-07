import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  extractClientIpFromHeaders,
  peekL1AuthFailureShield,
  recordL1AuthFailure,
} from "@/lib/http/request-guard";
import { isBankWebhookConfigured } from "@/lib/payments/bank-webhook";
import {
  isPublicSupabaseConfigured,
  normalizeSupabaseKey,
  normalizeSupabaseUrl,
} from "@/lib/supabase/url";

function hasValidDiagnosticBearer(request?: Request): boolean {
  if (!request) return false;
  const cronSecret = process.env.CRON_SECRET?.trim() ?? "";
  if (!cronSecret) return false;

  const authHeader = request.headers.get("authorization");
  if (!authHeader) return false;

  const expectedDigest = crypto
    .createHash("sha256")
    .update(`Bearer ${cronSecret}`, "utf8")
    .digest();
  const actualDigest = crypto
    .createHash("sha256")
    .update(authHeader, "utf8")
    .digest();

  return crypto.timingSafeEqual(expectedDigest, actualDigest);
}

export async function GET(request?: Request): Promise<Response> {
  if (request) {
    try {
      const url = new URL(request.url);
      if (
        url.searchParams.get("204") === "1" ||
        url.searchParams.get("empty") === "1"
      ) {
        return new Response(null, {
          status: 204,
          headers: {
            "Cache-Control": "no-store",
          },
        });
      }
      if (url.searchParams.get("lite") === "1") {
        return new Response("ok", {
          status: 200,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store",
          },
        });
      }
    } catch {
      // Fallback to minimal JSON health response
    }
  }

  const hasAuthHeader = Boolean(request?.headers.get("authorization")?.trim());
  if (request && hasAuthHeader) {
    const clientIp = extractClientIpFromHeaders(request.headers);
    const preRl = peekL1AuthFailureShield("health-auth", clientIp);
    if (!preRl.allowed) {
      return NextResponse.json(
        { status: "error", error: "Too many diagnostic attempts." },
        {
          status: 429,
          headers: {
            "Cache-Control": "private, no-store, max-age=0",
            "Retry-After": String(preRl.retryAfterSeconds),
          },
        }
      );
    }

    if (hasValidDiagnosticBearer(request)) {
      return NextResponse.json(
        {
          status: "ok",
          service: "hloi-mods",
          version: "14.0.0",
          uptimeSeconds: Math.floor(process.uptime()),
          supabaseConfigured: isPublicSupabaseConfigured(),
          supabaseUrlValid:
            normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL) !== null,
          supabaseAdminConfigured: Boolean(
            normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
              normalizeSupabaseKey(process.env.SUPABASE_SERVICE_ROLE_KEY)
          ),
          initialAdminPasswordConfigured: Boolean(
            (process.env.INITIAL_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD)?.trim()
          ),
          bankWebhookConfigured: isBankWebhookConfigured(),
          timestamp: new Date().toISOString(),
        },
        {
          status: 200,
          headers: {
            "Cache-Control": "private, no-store, max-age=0",
          },
        }
      );
    }

    const failedRl = recordL1AuthFailure("health-auth", clientIp);
    if (!failedRl.allowed) {
      return NextResponse.json(
        { status: "error", error: "Too many diagnostic attempts." },
        {
          status: 429,
          headers: {
            "Cache-Control": "private, no-store, max-age=0",
            "Retry-After": String(failedRl.retryAfterSeconds),
          },
        }
      );
    }
  }

  return NextResponse.json(
    {
      status: "ok",
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

export async function HEAD(): Promise<Response> {
  return new Response(null, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

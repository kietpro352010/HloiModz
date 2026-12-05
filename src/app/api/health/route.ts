import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { isBankWebhookConfigured } from "@/lib/payments/bank-webhook";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import {
  normalizeSupabaseKey,
  normalizeSupabaseUrl,
} from "@/lib/supabase/url";

function hasValidDiagnosticBearer(request?: Request): boolean {
  if (!request) return false;
  const cronSecret = process.env.CRON_SECRET?.trim() ?? "";
  if (!cronSecret) return false;

  const authHeader = request.headers.get("authorization");
  if (!authHeader) return false;

  const expectedBuf = Buffer.from(`Bearer ${cronSecret}`, "utf8");
  const actualBuf = Buffer.from(authHeader, "utf8");
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, actualBuf);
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

  if (hasValidDiagnosticBearer(request)) {
    return NextResponse.json(
      {
        status: "ok",
        service: "hloi-mods",
        version: "12.2.0",
        uptimeSeconds: Math.floor(process.uptime()),
        supabaseConfigured: isSupabaseConfigured(),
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
          "Cache-Control": "no-store",
        },
      }
    );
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

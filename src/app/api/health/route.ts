import { NextResponse } from "next/server";
import { isBankWebhookConfigured } from "@/lib/payments/bank-webhook";
import { isZaloPayConfigured } from "@/lib/payments/zalopay";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { normalizeSupabaseUrl } from "@/lib/supabase/url";

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    {
      status: "ok",
      service: "hloi-mods",
      version: "8.0.0",
      uptimeSeconds: Math.floor(process.uptime()),
      supabaseConfigured: isSupabaseConfigured(),
      supabaseUrlValid:
        normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL) !== null,
      zalopayConfigured: isZaloPayConfigured(),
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

import { NextResponse } from "next/server";
import { isZaloPayConfigured } from "@/lib/payments/zalopay";
import { isSupabaseConfigured } from "@/lib/supabase/client";

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    {
      status: "ok",
      service: "hloi-mods",
      supabaseConfigured: isSupabaseConfigured(),
      zalopayConfigured: isZaloPayConfigured(),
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

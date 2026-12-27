import { NextResponse, type NextRequest } from "next/server";
import { getCachedRecentAnonymizedSales } from "@/lib/catalog/store-catalog";
import { extractClientIpFromHeaders } from "@/lib/http/request-guard";
import { checkRateLimit } from "@/lib/utils/rate-limit";

export async function GET(request: NextRequest) {
  const ip = extractClientIpFromHeaders(request.headers);
  const rl = await checkRateLimit("status", ip);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, items: [], updatedAtMs: Date.now() },
      {
        status: 429,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  const limitParam = Number.parseInt(
    request.nextUrl.searchParams.get("limit") ?? "12",
    10
  );
  const safeLimit = Number.isFinite(limitParam)
    ? Math.max(1, Math.min(20, limitParam))
    : 12;

  const items = await getCachedRecentAnonymizedSales(safeLimit);

  return NextResponse.json(
    {
      ok: true,
      items,
      updatedAtMs: Date.now(),
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
      },
    }
  );
}

import { NextResponse, type NextRequest } from "next/server";
import { searchQuickProducts } from "@/lib/catalog/store-catalog";
import { checkRateLimit } from "@/lib/utils/rate-limit";

function readClientIp(request: NextRequest): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return (
    request.headers.get("x-real-ip")?.trim() ||
    request.headers.get("cf-connecting-ip")?.trim() ||
    "unknown"
  );
}

export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);

  if (q.length < 2) {
    return NextResponse.json(
      { items: [] },
      {
        headers: {
          "Cache-Control":
            "public, max-age=30, s-maxage=60, stale-while-revalidate=300",
        },
      }
    );
  }

  const rl = await checkRateLimit("search", readClientIp(request));
  if (!rl.allowed) {
    const retryAfter = Math.max(
      1,
      Math.ceil((rl.resetAt.getTime() - Date.now()) / 1000)
    );
    return NextResponse.json(
      {
        items: [],
        error: "Quá nhiều yêu cầu tìm kiếm. Vui lòng thử lại sau giây lát.",
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(retryAfter),
          "Cache-Control": "no-store",
        },
      }
    );
  }

  const items = await searchQuickProducts(q);

  return NextResponse.json(
    { items },
    {
      headers: {
        "Cache-Control":
          "public, max-age=30, s-maxage=60, stale-while-revalidate=300",
      },
    }
  );
}

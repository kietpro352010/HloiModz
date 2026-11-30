import { NextResponse, type NextRequest } from "next/server";
import { searchQuickProducts } from "@/lib/catalog/store-catalog";

export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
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

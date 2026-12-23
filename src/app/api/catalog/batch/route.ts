import { NextResponse, type NextRequest } from "next/server";
import {
  extractClientIpFromHeaders,
  readBoundedJsonBody,
} from "@/lib/http/request-guard";
import {
  extractAccountCode,
  extractExplicitGameServiceType,
} from "@/lib/game/presets";
import { tryCreatePublicAnonClient } from "@/lib/supabase/public";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";
import { checkRateLimit } from "@/lib/utils/rate-limit";

const MAX_BATCH_SLUGS = 12;
const MAX_POST_BODY_BYTES = 8_192;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,119}$/i;

function normalizeBatchSlugs(rawList: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const cleanSlugs: string[] = [];

  for (const item of rawList) {
    if (typeof item !== "string") continue;
    for (const part of item.split(",")) {
      const trimmed = part.trim().toLowerCase();
      if (!trimmed || !SLUG_RE.test(trimmed) || seen.has(trimmed)) continue;
      seen.add(trimmed);
      cleanSlugs.push(trimmed);
      if (cleanSlugs.length >= MAX_BATCH_SLUGS) return cleanSlugs;
    }
  }

  return cleanSlugs;
}

async function enforceCatalogBatchRateLimit(
  request: NextRequest
): Promise<NextResponse | null> {
  const rl = await checkRateLimit(
    "search",
    `batch:${extractClientIpFromHeaders(request.headers)}`
  );
  if (rl.allowed) return null;

  const retryAfter = Math.max(
    1,
    Math.ceil((rl.resetAt.getTime() - Date.now()) / 1000)
  );
  return NextResponse.json(
    {
      items: [],
      error:
        "Quá nhiều yêu cầu đồng bộ sản phẩm. Vui lòng thử lại sau giây lát.",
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

function buildDegradedResponse(): NextResponse {
  return NextResponse.json(
    { items: [], degraded: true },
    {
      status: 503,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

async function handleCatalogBatch(
  request: NextRequest,
  cleanSlugs: string[],
  isGet: boolean,
  alreadyRateLimited: boolean
) {
  const cacheHeader = isGet
    ? "public, max-age=15, s-maxage=30, stale-while-revalidate=120"
    : "no-store";

  if (cleanSlugs.length === 0) {
    return NextResponse.json(
      { items: [] },
      {
        headers: {
          "Cache-Control": cacheHeader,
        },
      }
    );
  }

  if (!alreadyRateLimited) {
    const rlResponse = await enforceCatalogBatchRateLimit(request);
    if (rlResponse) return rlResponse;
  }

  const supabase = tryCreatePublicAnonClient();
  if (!supabase) {
    return buildDegradedResponse();
  }

  try {
    let { data, error } = await supabase
      .from("products_public")
      .select(
        "id, slug, name, price, product_mode, operational_status, is_on_sale, available_keys, in_stock, badge_text, flash_sale_price, flash_sale_ends_at, allow_preorder, is_visible, product_specs"
      )
      .in("slug", cleanSlugs);

    if (
      error &&
      (error.code === "42703" ||
        String(error.message ?? "").toLowerCase().includes("product_specs"))
    ) {
      const legacyRes = await supabase
        .from("products_public")
        .select(
          "id, slug, name, price, product_mode, operational_status, is_on_sale, available_keys, in_stock, badge_text, flash_sale_price, flash_sale_ends_at, allow_preorder, is_visible"
        )
        .in("slug", cleanSlugs);
      data = legacyRes.data as typeof data;
      error = legacyRes.error;
    }

    if (error || !Array.isArray(data)) {
      return buildDegradedResponse();
    }

    const nowMs = Date.now();
    const items = data
      .filter((row) => row.is_visible !== false && Boolean(row.id && row.slug))
      .map((row) => {
        const mode = row.product_mode ?? "paid_auto";
        const isFree = mode === "free_link" || mode === "free_direct";
        const basePrice = Number(row.price ?? 0);
        const effectivePrice = isFree
          ? 0
          : resolveEffectiveUnitPriceClient(
              {
                price: basePrice,
                flash_sale_price: row.flash_sale_price ?? null,
                flash_sale_ends_at: row.flash_sale_ends_at ?? null,
                volume_tiers: [],
              },
              1,
              nowMs
            ).unitPrice;

        return {
          id: row.id!,
          slug: row.slug!,
          name: row.name ?? row.slug!,
          price: basePrice,
          effective_price: effectivePrice,
          flash_sale_price: row.flash_sale_price ?? null,
          flash_sale_ends_at: row.flash_sale_ends_at ?? null,
          product_mode: mode,
          operational_status: row.operational_status ?? "working",
          is_on_sale: row.is_on_sale !== false,
          available_keys: Number(row.available_keys ?? 0),
          in_stock: Boolean(row.in_stock),
          allow_preorder: Boolean(row.allow_preorder),
          badge_text: row.badge_text ?? null,
          account_code: extractAccountCode(row),
          game_service_type: extractExplicitGameServiceType(row),
        };
      });

    return NextResponse.json(
      { items },
      {
        headers: {
          "Cache-Control": cacheHeader,
        },
      }
    );
  } catch {
    return buildDegradedResponse();
  }
}

export async function GET(request: NextRequest) {
  const rawSlugs = request.nextUrl.searchParams.get("slugs") ?? "";
  return handleCatalogBatch(
    request,
    normalizeBatchSlugs([rawSlugs]),
    true,
    false
  );
}

export async function POST(request: NextRequest) {
  const rlResponse = await enforceCatalogBatchRateLimit(request);
  if (rlResponse) return rlResponse;

  const parsedBody = await readBoundedJsonBody<{ slugs?: unknown }>(
    request,
    MAX_POST_BODY_BYTES
  );
  if (!parsedBody.ok) {
    return NextResponse.json(
      {
        items: [],
        error:
          parsedBody.status === 413
            ? "Dữ liệu yêu cầu vượt quá giới hạn 8KB."
            : "Dữ liệu JSON không hợp lệ.",
      },
      {
        status: parsedBody.status,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }

  const body = parsedBody.data;
  const list =
    body && typeof body === "object" && Array.isArray(body.slugs)
      ? body.slugs
      : [];
  return handleCatalogBatch(request, normalizeBatchSlugs(list), false, true);
}

import { NextResponse, type NextRequest } from "next/server";
import { extractClientIpFromHeaders } from "@/lib/http/request-guard";
import {
  buildRobloxGamePassUrl,
  extractRobloxGamePassId,
  type RobloxScannedGamePass,
} from "@/lib/roblox/gamepass";
import { checkRateLimit } from "@/lib/utils/rate-limit";

const ROBLOX_USERS_ENDPOINT = "https://users.roblox.com/v1/usernames/users";
const ROBLOX_USERNAME_REGEX = /^[A-Za-z0-9_]{3,20}$/;
const UPSTREAM_TIMEOUT_MS = 4_500;
const MAX_UNIVERSES_TO_SCAN = 6;
const CACHE_TTL_MS = 2 * 60 * 1_000;
const MAX_CACHE_ENTRIES = 600;

interface ScanCacheEntry {
  gamesCount: number;
  passes: RobloxScannedGamePass[];
  expiresAtMs: number;
}

interface VerifyCacheEntry {
  pass: RobloxScannedGamePass | null;
  expiresAtMs: number;
}

const scanCache = new Map<number, ScanCacheEntry>();
const verifyCache = new Map<number, VerifyCacheEntry>();

export function resetRobloxGamepassCaches(): void {
  scanCache.clear();
  verifyCache.clear();
}

function getCachedScan(userId: number, nowMs: number): ScanCacheEntry | null {
  const entry = scanCache.get(userId);
  if (!entry) return null;
  if (nowMs >= entry.expiresAtMs) {
    scanCache.delete(userId);
    return null;
  }
  scanCache.delete(userId);
  scanCache.set(userId, entry);
  return entry;
}

function setCachedScan(
  userId: number,
  entry: ScanCacheEntry,
  nowMs: number
): void {
  if (scanCache.has(userId)) {
    scanCache.delete(userId);
  } else if (scanCache.size >= MAX_CACHE_ENTRIES) {
    for (const [k, v] of scanCache) {
      if (nowMs >= v.expiresAtMs) scanCache.delete(k);
      if (scanCache.size < MAX_CACHE_ENTRIES) break;
    }
    if (scanCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = scanCache.keys().next().value;
      if (typeof oldest === "number") scanCache.delete(oldest);
    }
  }
  scanCache.set(userId, entry);
}

function getCachedVerify(
  gamePassId: number,
  nowMs: number
): VerifyCacheEntry | null {
  const entry = verifyCache.get(gamePassId);
  if (!entry) return null;
  if (nowMs >= entry.expiresAtMs) {
    verifyCache.delete(gamePassId);
    return null;
  }
  verifyCache.delete(gamePassId);
  verifyCache.set(gamePassId, entry);
  return entry;
}

function setCachedVerify(
  gamePassId: number,
  entry: VerifyCacheEntry
): void {
  if (verifyCache.has(gamePassId)) {
    verifyCache.delete(gamePassId);
  } else if (verifyCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = verifyCache.keys().next().value;
    if (typeof oldest === "number") verifyCache.delete(oldest);
  }
  verifyCache.set(gamePassId, entry);
}

interface RobloxUserGameRaw {
  id?: unknown;
  name?: unknown;
}

interface RobloxUniversePassRaw {
  id?: unknown;
  name?: unknown;
  displayName?: unknown;
  price?: unknown;
  isForSale?: unknown;
  creator?: {
    creatorId?: unknown;
    name?: unknown;
  };
}

interface RobloxDirectPassInfoRaw {
  TargetId?: unknown;
  Name?: unknown;
  PriceInRobux?: unknown;
  IsForSale?: unknown;
  Creator?: {
    Id?: unknown;
    Name?: unknown;
    CreatorTargetId?: unknown;
  };
}

async function resolveUserIdByUsername(username: string): Promise<number | null> {
  const clean = username.trim().replace(/^@+/, "");
  if (!ROBLOX_USERNAME_REGEX.test(clean)) return null;
  try {
    const res = await fetch(ROBLOX_USERS_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        usernames: [clean],
        excludeBannedUsers: false,
      }),
      redirect: "error",
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: Array<{ id?: unknown }> };
    const id = json?.data?.[0]?.id;
    return typeof id === "number" && Number.isSafeInteger(id) && id > 0
      ? id
      : null;
  } catch {
    return null;
  }
}

function sortPassesForExpectedPrice(
  passes: readonly RobloxScannedGamePass[],
  expectedPrice: number | null
): RobloxScannedGamePass[] {
  return passes.slice().sort((a, b) => {
    const aExact =
      expectedPrice !== null && a.isForSale && a.price === expectedPrice ? 0 : 1;
    const bExact =
      expectedPrice !== null && b.isForSale && b.price === expectedPrice ? 0 : 1;
    if (aExact !== bExact) return aExact - bExact;
    if (a.isForSale !== b.isForSale) return a.isForSale ? -1 : 1;
    if (expectedPrice !== null && a.price !== null && b.price !== null) {
      const aDiff = Math.abs(a.price - expectedPrice);
      const bDiff = Math.abs(b.price - expectedPrice);
      if (aDiff !== bDiff) return aDiff - bDiff;
    }
    return (a.price ?? 0) - (b.price ?? 0);
  });
}

async function scanUserGamePasses(
  userId: number,
  nowMs: number
): Promise<{ gamesCount: number; passes: RobloxScannedGamePass[]; cached: boolean }> {
  const cached = getCachedScan(userId, nowMs);
  if (cached) {
    return {
      gamesCount: cached.gamesCount,
      passes: cached.passes,
      cached: true,
    };
  }

  const gamesUrl = `https://games.roblox.com/v2/users/${userId}/games?accessFilter=2&limit=10`;
  const gamesRes = await fetch(gamesUrl, {
    method: "GET",
    headers: { Accept: "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    cache: "no-store",
  });

  if (!gamesRes.ok) {
    throw new Error(`UPSTREAM_GAMES_${gamesRes.status}`);
  }

  const gamesJson = (await gamesRes.json()) as { data?: unknown };
  const rawGames = Array.isArray(gamesJson?.data)
    ? (gamesJson.data as RobloxUserGameRaw[])
    : [];

  const validUniverses = rawGames
    .filter(
      (g): g is { id: number; name?: string } =>
        typeof g?.id === "number" && Number.isSafeInteger(g.id) && g.id > 0
    )
    .slice(0, MAX_UNIVERSES_TO_SCAN);

  if (validUniverses.length === 0) {
    setCachedScan(
      userId,
      { gamesCount: 0, passes: [], expiresAtMs: nowMs + 60_000 },
      nowMs
    );
    return { gamesCount: 0, passes: [], cached: false };
  }

  const settled = await Promise.allSettled(
    validUniverses.map(async (universe) => {
      const gpUrl = `https://apis.roblox.com/game-passes/v1/universes/${universe.id}/game-passes?passView=Full&pageSize=50`;
      const gpRes = await fetch(gpUrl, {
        method: "GET",
        headers: { Accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        cache: "no-store",
      });
      if (!gpRes.ok) return [] as RobloxScannedGamePass[];
      const gpJson = (await gpRes.json()) as { gamePasses?: unknown };
      const rawPasses = Array.isArray(gpJson?.gamePasses)
        ? (gpJson.gamePasses as RobloxUniversePassRaw[])
        : [];
      const gameName =
        typeof universe.name === "string" && universe.name.trim()
          ? universe.name.trim()
          : `Experience #${universe.id}`;

      const parsed: RobloxScannedGamePass[] = [];
      for (const item of rawPasses) {
        if (
          typeof item?.id !== "number" ||
          !Number.isSafeInteger(item.id) ||
          item.id <= 0
        ) {
          continue;
        }
        const name =
          typeof item.displayName === "string" && item.displayName.trim()
            ? item.displayName.trim()
            : typeof item.name === "string" && item.name.trim()
              ? item.name.trim()
              : `GamePass #${item.id}`;
        const price =
          typeof item.price === "number" &&
          Number.isFinite(item.price) &&
          item.price >= 0
            ? Math.floor(item.price)
            : null;
        const creatorId =
          typeof item.creator?.creatorId === "number" &&
          Number.isSafeInteger(item.creator.creatorId)
            ? item.creator.creatorId
            : null;
        const creatorName =
          typeof item.creator?.name === "string" && item.creator.name.trim()
            ? item.creator.name.trim()
            : null;

        parsed.push({
          id: item.id,
          name,
          price,
          isForSale: item.isForSale === true && price !== null && price > 0,
          universeId: universe.id,
          gameName,
          creatorId,
          creatorName,
          url: buildRobloxGamePassUrl(item.id),
        });
      }
      return parsed;
    })
  );

  const deduped = new Map<number, RobloxScannedGamePass>();
  for (const res of settled) {
    if (res.status !== "fulfilled") continue;
    for (const gp of res.value) {
      if (!deduped.has(gp.id)) {
        deduped.set(gp.id, gp);
      }
    }
  }

  const passes = Array.from(deduped.values());
  setCachedScan(
    userId,
    {
      gamesCount: validUniverses.length,
      passes,
      expiresAtMs: nowMs + CACHE_TTL_MS,
    },
    nowMs
  );

  return { gamesCount: validUniverses.length, passes, cached: false };
}

async function verifyDirectGamePass(
  gamePassId: number,
  nowMs: number
): Promise<{ pass: RobloxScannedGamePass | null; cached: boolean }> {
  const cached = getCachedVerify(gamePassId, nowMs);
  if (cached) {
    return { pass: cached.pass, cached: true };
  }

  const infoUrl = `https://apis.roblox.com/game-passes/v1/game-passes/${gamePassId}/product-info`;
  const res = await fetch(infoUrl, {
    method: "GET",
    headers: { Accept: "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    cache: "no-store",
  });

  if (res.status === 404 || res.status === 400) {
    setCachedVerify(gamePassId, { pass: null, expiresAtMs: nowMs + 60_000 });
    return { pass: null, cached: false };
  }

  if (!res.ok) {
    throw new Error(`UPSTREAM_GP_${res.status}`);
  }

  const raw = (await res.json()) as RobloxDirectPassInfoRaw;
  const resolvedId =
    typeof raw.TargetId === "number" &&
    Number.isSafeInteger(raw.TargetId) &&
    raw.TargetId > 0
      ? raw.TargetId
      : gamePassId;
  const price =
    typeof raw.PriceInRobux === "number" &&
    Number.isFinite(raw.PriceInRobux) &&
    raw.PriceInRobux >= 0
      ? Math.floor(raw.PriceInRobux)
      : null;
  const creatorIdRaw = raw.Creator?.Id ?? raw.Creator?.CreatorTargetId;
  const creatorId =
    typeof creatorIdRaw === "number" && Number.isSafeInteger(creatorIdRaw)
      ? creatorIdRaw
      : null;
  const creatorName =
    typeof raw.Creator?.Name === "string" && raw.Creator.Name.trim()
      ? raw.Creator.Name.trim()
      : null;

  const pass: RobloxScannedGamePass = {
    id: resolvedId,
    name:
      typeof raw.Name === "string" && raw.Name.trim()
        ? raw.Name.trim()
        : `GamePass #${resolvedId}`,
    price,
    isForSale: raw.IsForSale === true && price !== null && price > 0,
    universeId: null,
    gameName: null,
    creatorId,
    creatorName,
    url: buildRobloxGamePassUrl(resolvedId),
  };

  setCachedVerify(gamePassId, {
    pass,
    expiresAtMs: nowMs + CACHE_TTL_MS,
  });
  return { pass, cached: false };
}

export async function POST(request: NextRequest) {
  const ip = extractClientIpFromHeaders(request.headers);
  const rl = await checkRateLimit("roblox_lookup", ip);
  if (!rl.allowed) {
    const retryAfter = Math.max(
      1,
      Math.ceil((rl.resetAt.getTime() - Date.now()) / 1_000)
    );
    return NextResponse.json(
      {
        ok: false,
        transient: true,
        error: "Bạn quét GamePass quá nhanh. Chờ vài giây rồi thử lại nhé.",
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Dữ liệu yêu cầu không hợp lệ." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { ok: false, error: "Thiếu tham số quét GamePass." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const record = body as Record<string, unknown>;
  const mode = record.mode === "verify" ? "verify" : "scan";
  const expectedPriceRaw =
    typeof record.expectedPrice === "number" &&
    Number.isFinite(record.expectedPrice) &&
    record.expectedPrice > 0
      ? Math.floor(record.expectedPrice)
      : null;

  const nowMs = Date.now();

  if (mode === "verify") {
    const gpId = extractRobloxGamePassId(
      record.gamePassUrl ?? record.gamePassId ?? record.url
    );
    if (!gpId) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Link hoặc ID GamePass không hợp lệ. Dán dạng https://www.roblox.com/game-pass/123456...",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    try {
      const result = await verifyDirectGamePass(gpId, nowMs);
      if (!result.pass) {
        return NextResponse.json(
          {
            ok: false,
            found: false,
            error:
              "Không tìm thấy GamePass này trên Roblox. Kiểm tra lại đường dẫn GamePass của bạn.",
          },
          { headers: { "Cache-Control": "private, max-age=30" } }
        );
      }

      const matchesExpectedPrice =
        expectedPriceRaw === null
          ? null
          : result.pass.isForSale && result.pass.price === expectedPriceRaw;

      return NextResponse.json(
        {
          ok: true,
          found: true,
          cached: result.cached,
          gamePass: result.pass,
          expectedPrice: expectedPriceRaw,
          matchesExpectedPrice,
        },
        { headers: { "Cache-Control": "private, max-age=30" } }
      );
    } catch {
      return NextResponse.json(
        {
          ok: false,
          transient: true,
          error:
            "Roblox đang phản hồi chậm — bạn vẫn có thể dán link GamePass và đặt đơn bình thường.",
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  // Mode: scan user's public experiences & gamepasses
  let userId =
    typeof record.userId === "number" &&
    Number.isSafeInteger(record.userId) &&
    record.userId > 0
      ? record.userId
      : null;

  if (!userId && typeof record.username === "string" && record.username.trim()) {
    userId = await resolveUserIdByUsername(record.username);
  }

  if (!userId) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Vui lòng nhập đúng Username Roblox (hoặc bấm Kiểm tra nick) trước khi quét GamePass.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const result = await scanUserGamePasses(userId, nowMs);
    const sorted = sortPassesForExpectedPrice(result.passes, expectedPriceRaw);
    return NextResponse.json(
      {
        ok: true,
        cached: result.cached,
        userId,
        gamesCount: result.gamesCount,
        expectedPrice: expectedPriceRaw,
        gamePasses: sorted,
      },
      { headers: { "Cache-Control": "private, max-age=30" } }
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        transient: true,
        error:
          "Không thể quét danh sách GamePass từ Roblox lúc này — bạn có thể dán link trực tiếp để kiểm tra nhanh.",
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
}

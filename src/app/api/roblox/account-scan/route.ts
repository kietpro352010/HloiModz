import { NextResponse, type NextRequest } from "next/server";
import { extractClientIpFromHeaders } from "@/lib/http/request-guard";
import {
  buildRobloxGamePassUrl,
  type RobloxScannedGamePass,
} from "@/lib/roblox/gamepass";
import {
  parseRobloxAccountQuery,
  type RobloxAccountPresence,
  type RobloxAccountScanResult,
} from "@/lib/roblox/utilities";
import { checkRateLimit } from "@/lib/utils/rate-limit";

const ROBLOX_USERNAMES_ENDPOINT = "https://users.roblox.com/v1/usernames/users";
const UPSTREAM_TIMEOUT_MS = 4_500;
const AVATAR_TIMEOUT_MS = 3_500;
const MAX_HEADSHOT_BYTES = 80_000;
const MAX_FULL_AVATAR_BYTES = 220_000;
const MAX_UNIVERSES_TO_SCAN = 6;
const CACHE_TTL_FOUND_MS = 2 * 60 * 1_000;
const CACHE_TTL_NOT_FOUND_MS = 60 * 1_000;
const MAX_CACHE_ENTRIES = 500;

interface AccountScanCacheEntry {
  found: boolean;
  result: RobloxAccountScanResult | null;
  expiresAtMs: number;
}

const accountScanCache = new Map<string, AccountScanCacheEntry>();

export function resetRobloxAccountScanCache(): void {
  accountScanCache.clear();
}

function getCachedScan(
  cacheKey: string,
  nowMs: number
): AccountScanCacheEntry | null {
  const entry = accountScanCache.get(cacheKey);
  if (!entry) return null;
  if (nowMs >= entry.expiresAtMs) {
    accountScanCache.delete(cacheKey);
    return null;
  }
  accountScanCache.delete(cacheKey);
  accountScanCache.set(cacheKey, entry);
  return entry;
}

function setCachedScan(
  cacheKey: string,
  entry: AccountScanCacheEntry,
  nowMs: number
): void {
  if (accountScanCache.has(cacheKey)) {
    accountScanCache.delete(cacheKey);
  } else if (accountScanCache.size >= MAX_CACHE_ENTRIES) {
    for (const [k, v] of accountScanCache) {
      if (nowMs >= v.expiresAtMs) accountScanCache.delete(k);
      if (accountScanCache.size < MAX_CACHE_ENTRIES) break;
    }
    if (accountScanCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = accountScanCache.keys().next().value;
      if (typeof oldest === "string") accountScanCache.delete(oldest);
    }
  }
  accountScanCache.set(cacheKey, entry);
}

function isSafeRobloxCdnUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    return host === "rbxcdn.com" || host.endsWith(".rbxcdn.com");
  } catch {
    return false;
  }
}

function detectImageMime(buf: Uint8Array): string | null {
  if (buf.length < 12) return null;
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return "image/png";
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

async function fetchImageDataUrl(
  url: string,
  maxBytes: number
): Promise<string | null> {
  if (!isSafeRobloxCdnUrl(url)) return null;
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "image/png,image/webp,image/jpeg" },
      redirect: "error",
      signal: AbortSignal.timeout(AVATAR_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const len = Number(res.headers.get("content-length") ?? "0");
    if (Number.isFinite(len) && len > maxBytes) return null;
    const arr = await res.arrayBuffer();
    if (arr.byteLength === 0 || arr.byteLength > maxBytes) return null;
    const bytes = new Uint8Array(arr);
    const mime = detectImageMime(bytes);
    if (!mime) return null;
    return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
  } catch {
    return null;
  }
}

async function fetchJsonSafe(
  url: string,
  init?: RequestInit
): Promise<{ status: number; ok: boolean; data: unknown }> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.headers ?? {}),
    },
    redirect: "error",
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    cache: "no-store",
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, ok: res.ok, data };
}

async function fetchThumbnailPair(
  endpointUrl: string,
  maxBytes: number
): Promise<{ url: string | null; dataUrl: string | null }> {
  try {
    const res = await fetchJsonSafe(endpointUrl);
    if (!res.ok || !res.data || typeof res.data !== "object") {
      return { url: null, dataUrl: null };
    }
    const list = (res.data as { data?: Array<{ imageUrl?: unknown }> }).data;
    const imageUrl = list?.[0]?.imageUrl;
    if (!isSafeRobloxCdnUrl(imageUrl)) {
      return { url: null, dataUrl: null };
    }
    const cleanUrl = imageUrl.trim();
    const dataUrl = await fetchImageDataUrl(cleanUrl, maxBytes);
    return { url: cleanUrl, dataUrl };
  } catch {
    return { url: null, dataUrl: null };
  }
}

async function fetchCountSafe(url: string): Promise<number | null> {
  try {
    const res = await fetchJsonSafe(url);
    if (!res.ok || !res.data || typeof res.data !== "object") return null;
    const count = (res.data as { count?: unknown }).count;
    return typeof count === "number" && Number.isFinite(count) && count >= 0
      ? Math.floor(count)
      : null;
  } catch {
    return null;
  }
}

async function fetchCanViewInventory(userId: number): Promise<boolean | null> {
  try {
    const res = await fetchJsonSafe(
      `https://inventory.roblox.com/v1/users/${userId}/can-view-inventory`
    );
    if (!res.ok || !res.data || typeof res.data !== "object") return null;
    const canView = (res.data as { canView?: unknown }).canView;
    return typeof canView === "boolean" ? canView : null;
  } catch {
    return null;
  }
}

async function fetchPresence(userId: number): Promise<RobloxAccountPresence> {
  try {
    const res = await fetchJsonSafe(
      "https://presence.roblox.com/v1/presence/users",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userIds: [userId] }),
      }
    );
    if (!res.ok || !res.data || typeof res.data !== "object") {
      return { status: "unknown", lastLocation: null };
    }
    const first = (
      res.data as {
        userPresences?: Array<{
          userPresenceType?: unknown;
          lastLocation?: unknown;
        }>;
      }
    ).userPresences?.[0];
    if (!first) return { status: "unknown", lastLocation: null };

    const typeCode = first.userPresenceType;
    const status: RobloxAccountPresence["status"] =
      typeCode === 0
        ? "offline"
        : typeCode === 1
          ? "online"
          : typeCode === 2
            ? "in_game"
            : typeCode === 3
              ? "in_studio"
              : "unknown";
    const lastLocation =
      typeof first.lastLocation === "string" && first.lastLocation.trim()
        ? first.lastLocation.trim().slice(0, 120)
        : null;
    return { status, lastLocation };
  } catch {
    return { status: "unknown", lastLocation: null };
  }
}

async function fetchPublicGamePasses(
  userId: number
): Promise<{ gamesCount: number; passes: RobloxScannedGamePass[] }> {
  try {
    const gamesRes = await fetchJsonSafe(
      `https://games.roblox.com/v2/users/${userId}/games?accessFilter=2&limit=10`
    );
    if (!gamesRes.ok || !gamesRes.data || typeof gamesRes.data !== "object") {
      return { gamesCount: 0, passes: [] };
    }
    const rawGames = (
      gamesRes.data as { data?: Array<{ id?: unknown; name?: unknown }> }
    ).data;
    if (!Array.isArray(rawGames)) return { gamesCount: 0, passes: [] };

    const validUniverses = rawGames
      .filter(
        (g): g is { id: number; name?: string } =>
          typeof g?.id === "number" && Number.isSafeInteger(g.id) && g.id > 0
      )
      .slice(0, MAX_UNIVERSES_TO_SCAN);

    if (validUniverses.length === 0) {
      return { gamesCount: 0, passes: [] };
    }

    const settled = await Promise.allSettled(
      validUniverses.map(async (universe) => {
        const gpRes = await fetchJsonSafe(
          `https://apis.roblox.com/game-passes/v1/universes/${universe.id}/game-passes?passView=Full&pageSize=50`
        );
        if (!gpRes.ok || !gpRes.data || typeof gpRes.data !== "object") {
          return [] as RobloxScannedGamePass[];
        }
        const rawPasses = (
          gpRes.data as {
            gamePasses?: Array<{
              id?: unknown;
              name?: unknown;
              displayName?: unknown;
              price?: unknown;
              isForSale?: unknown;
              creator?: { creatorId?: unknown; name?: unknown };
            }>;
          }
        ).gamePasses;
        if (!Array.isArray(rawPasses)) return [] as RobloxScannedGamePass[];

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
          parsed.push({
            id: item.id,
            name,
            price,
            isForSale: item.isForSale === true && price !== null && price > 0,
            universeId: universe.id,
            gameName,
            creatorId:
              typeof item.creator?.creatorId === "number" &&
              Number.isSafeInteger(item.creator.creatorId)
                ? item.creator.creatorId
                : null,
            creatorName:
              typeof item.creator?.name === "string" && item.creator.name.trim()
                ? item.creator.name.trim()
                : null,
            url: buildRobloxGamePassUrl(item.id),
          });
        }
        return parsed;
      })
    );

    const deduped = new Map<number, RobloxScannedGamePass>();
    for (const r of settled) {
      if (r.status !== "fulfilled") continue;
      for (const gp of r.value) {
        if (!deduped.has(gp.id)) deduped.set(gp.id, gp);
      }
    }

    const passes = Array.from(deduped.values()).sort((a, b) => {
      if (a.isForSale !== b.isForSale) return a.isForSale ? -1 : 1;
      return (a.price ?? 0) - (b.price ?? 0);
    });

    return { gamesCount: validUniverses.length, passes };
  } catch {
    return { gamesCount: 0, passes: [] };
  }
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
        error: "Bạn quét quá nhanh. Vui lòng chờ vài giây rồi thử lại.",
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

  const rawQuery =
    body && typeof body === "object"
      ? ((body as Record<string, unknown>).query ??
        (body as Record<string, unknown>).username ??
        (body as Record<string, unknown>).userId)
      : "";

  const parsed = parseRobloxAccountQuery(rawQuery);
  if (!parsed) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Nhập Username Roblox (3–20 ký tự chữ/số/_), User ID dạng số hoặc dán link hồ sơ roblox.com/users/...",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const nowMs = Date.now();
  const cacheKey =
    parsed.kind === "id"
      ? `id:${parsed.userId}`
      : `u:${parsed.username.toLowerCase()}`;
  const cached = getCachedScan(cacheKey, nowMs);
  if (cached) {
    if (cached.found && cached.result) {
      return NextResponse.json(
        { ok: true, found: true, ...cached.result, cached: true },
        { headers: { "Cache-Control": "private, max-age=60" } }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        found: false,
        cached: true,
        error:
          "Không tìm thấy tài khoản Roblox này. Hãy kiểm tra lại Username (không phải Tên hiển thị) hoặc User ID.",
      },
      { headers: { "Cache-Control": "private, max-age=30" } }
    );
  }

  try {
    let userId: number | null = parsed.kind === "id" ? parsed.userId : null;
    let fallbackUsername = parsed.kind === "username" ? parsed.username : "";
    let fallbackDisplayName = fallbackUsername;
    let fallbackVerified = false;

    if (parsed.kind === "username") {
      const resolveRes = await fetchJsonSafe(ROBLOX_USERNAMES_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          usernames: [parsed.username],
          excludeBannedUsers: false,
        }),
      });
      if (!resolveRes.ok) {
        return NextResponse.json(
          {
            ok: false,
            transient: true,
            error:
              "Máy chủ Roblox đang phản hồi chậm — hãy thử lại sau vài giây.",
          },
          { headers: { "Cache-Control": "no-store" } }
        );
      }
      const hit = (
        resolveRes.data as {
          data?: Array<{
            id?: unknown;
            name?: unknown;
            displayName?: unknown;
            hasVerifiedBadge?: unknown;
          }>;
        }
      )?.data?.[0];

      if (
        !hit ||
        typeof hit.id !== "number" ||
        !Number.isSafeInteger(hit.id) ||
        hit.id <= 0
      ) {
        setCachedScan(
          cacheKey,
          { found: false, result: null, expiresAtMs: nowMs + CACHE_TTL_NOT_FOUND_MS },
          nowMs
        );
        return NextResponse.json(
          {
            ok: false,
            found: false,
            error:
              "Không tìm thấy tài khoản Roblox này. Hãy nhập đúng Tên đăng nhập (Username), không nhập Tên hiển thị.",
          },
          { headers: { "Cache-Control": "private, max-age=30" } }
        );
      }

      userId = hit.id;
      fallbackUsername =
        typeof hit.name === "string" && hit.name.trim()
          ? hit.name.trim()
          : parsed.username;
      fallbackDisplayName =
        typeof hit.displayName === "string" && hit.displayName.trim()
          ? hit.displayName.trim()
          : fallbackUsername;
      fallbackVerified = hit.hasVerifiedBadge === true;
    }

    if (!userId) {
      return NextResponse.json(
        { ok: false, found: false, error: "Không xác định được User ID Roblox." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const [
      detailSettled,
      headshotSettled,
      fullAvatarSettled,
      friendsSettled,
      followersSettled,
      followingsSettled,
      inventorySettled,
      presenceSettled,
      gamePassesSettled,
    ] = await Promise.allSettled([
      fetchJsonSafe(`https://users.roblox.com/v1/users/${userId}`),
      fetchThumbnailPair(
        `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${userId}&size=150x150&format=Png&isCircular=true`,
        MAX_HEADSHOT_BYTES
      ),
      fetchThumbnailPair(
        `https://thumbnails.roblox.com/v1/users/avatar?userIds=${userId}&size=352x352&format=Png&isCircular=false`,
        MAX_FULL_AVATAR_BYTES
      ),
      fetchCountSafe(
        `https://friends.roblox.com/v1/users/${userId}/friends/count`
      ),
      fetchCountSafe(
        `https://friends.roblox.com/v1/users/${userId}/followers/count`
      ),
      fetchCountSafe(
        `https://friends.roblox.com/v1/users/${userId}/followings/count`
      ),
      fetchCanViewInventory(userId),
      fetchPresence(userId),
      fetchPublicGamePasses(userId),
    ]);

    const detailRes =
      detailSettled.status === "fulfilled" ? detailSettled.value : null;

    if (
      parsed.kind === "id" &&
      detailRes &&
      (detailRes.status === 404 || detailRes.status === 400)
    ) {
      setCachedScan(
        cacheKey,
        { found: false, result: null, expiresAtMs: nowMs + CACHE_TTL_NOT_FOUND_MS },
        nowMs
      );
      return NextResponse.json(
        {
          ok: false,
          found: false,
          error: `Không tìm thấy tài khoản Roblox với User ID #${userId}.`,
        },
        { headers: { "Cache-Control": "private, max-age=30" } }
      );
    }

    const detailObj =
      detailRes?.ok && detailRes.data && typeof detailRes.data === "object"
        ? (detailRes.data as Record<string, unknown>)
        : null;

    const resolvedUsername =
      typeof detailObj?.name === "string" && detailObj.name.trim()
        ? detailObj.name.trim()
        : fallbackUsername;

    if (!resolvedUsername) {
      return NextResponse.json(
        {
          ok: false,
          transient: true,
          error: "Không thể tải hồ sơ Roblox lúc này — vui lòng thử lại.",
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const headshot =
      headshotSettled.status === "fulfilled"
        ? headshotSettled.value
        : { url: null, dataUrl: null };
    const fullAvatar =
      fullAvatarSettled.status === "fulfilled"
        ? fullAvatarSettled.value
        : { url: null, dataUrl: null };
    const gpData =
      gamePassesSettled.status === "fulfilled"
        ? gamePassesSettled.value
        : { gamesCount: 0, passes: [] };

    const result: RobloxAccountScanResult = {
      profile: {
        id: userId,
        username: resolvedUsername,
        displayName:
          typeof detailObj?.displayName === "string" &&
          detailObj.displayName.trim()
            ? detailObj.displayName.trim()
            : fallbackDisplayName || resolvedUsername,
        description:
          typeof detailObj?.description === "string"
            ? detailObj.description.trim().slice(0, 400)
            : "",
        created:
          typeof detailObj?.created === "string" ? detailObj.created : null,
        isBanned: detailObj?.isBanned === true,
        hasVerifiedBadge:
          detailObj?.hasVerifiedBadge === true || fallbackVerified,
        profileUrl: `https://www.roblox.com/users/${userId}/profile`,
        avatarHeadshotUrl: headshot.url,
        avatarHeadshotDataUrl: headshot.dataUrl,
        avatarFullUrl: fullAvatar.url,
        avatarFullDataUrl: fullAvatar.dataUrl,
      },
      stats: {
        friendsCount:
          friendsSettled.status === "fulfilled" ? friendsSettled.value : null,
        followersCount:
          followersSettled.status === "fulfilled" ? followersSettled.value : null,
        followingsCount:
          followingsSettled.status === "fulfilled"
            ? followingsSettled.value
            : null,
        canViewInventory:
          inventorySettled.status === "fulfilled" ? inventorySettled.value : null,
      },
      presence:
        presenceSettled.status === "fulfilled"
          ? presenceSettled.value
          : { status: "unknown", lastLocation: null },
      gamesCount: gpData.gamesCount,
      gamePasses: gpData.passes,
    };

    setCachedScan(
      cacheKey,
      { found: true, result, expiresAtMs: nowMs + CACHE_TTL_FOUND_MS },
      nowMs
    );

    return NextResponse.json(
      { ok: true, found: true, ...result },
      { headers: { "Cache-Control": "private, max-age=60" } }
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        transient: true,
        error:
          "Kết nối đến máy chủ Roblox đang chậm — vui lòng thử lại sau vài giây.",
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
}

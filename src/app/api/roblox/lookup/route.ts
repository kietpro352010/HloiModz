import { NextResponse, type NextRequest } from "next/server";
import { extractClientIpFromHeaders } from "@/lib/http/request-guard";
import { checkRateLimit } from "@/lib/utils/rate-limit";

const ROBLOX_USERNAME_REGEX = /^[A-Za-z0-9_]{3,20}$/;
const ROBLOX_USERS_ENDPOINT = "https://users.roblox.com/v1/usernames/users";
const ROBLOX_THUMBNAILS_ENDPOINT =
  "https://thumbnails.roblox.com/v1/users/avatar-headshot";
const UPSTREAM_TIMEOUT_MS = 4_500;
const CACHE_TTL_FOUND_MS = 5 * 60 * 1_000;
const CACHE_TTL_NOT_FOUND_MS = 90 * 1_000;
const MAX_CACHE_ENTRIES = 1_000;

export interface RobloxLookupUser {
  id: number;
  username: string;
  displayName: string;
  hasVerifiedBadge: boolean;
  avatarUrl: string | null;
}

interface RobloxLookupCacheEntry {
  found: boolean;
  user: RobloxLookupUser | null;
  expiresAtMs: number;
}

const lookupCache = new Map<string, RobloxLookupCacheEntry>();

export function resetRobloxLookupCache(): void {
  lookupCache.clear();
}

export function sanitizeRobloxUsername(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().replace(/^@+/, "");
}

export function isValidRobloxUsername(username: string): boolean {
  return ROBLOX_USERNAME_REGEX.test(username);
}

export function isSafeRobloxAvatarUrl(rawUrl: unknown): rawUrl is string {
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

function getCachedEntry(
  cacheKey: string,
  nowMs: number
): RobloxLookupCacheEntry | null {
  const entry = lookupCache.get(cacheKey);
  if (!entry) return null;
  if (nowMs >= entry.expiresAtMs) {
    lookupCache.delete(cacheKey);
    return null;
  }
  lookupCache.delete(cacheKey);
  lookupCache.set(cacheKey, entry);
  return entry;
}

function setCachedEntry(
  cacheKey: string,
  entry: RobloxLookupCacheEntry,
  nowMs: number
): void {
  if (lookupCache.has(cacheKey)) {
    lookupCache.delete(cacheKey);
  } else if (lookupCache.size >= MAX_CACHE_ENTRIES) {
    for (const [key, val] of lookupCache) {
      if (nowMs >= val.expiresAtMs) {
        lookupCache.delete(key);
      }
      if (lookupCache.size < MAX_CACHE_ENTRIES) break;
    }
    if (lookupCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = lookupCache.keys().next().value;
      if (typeof oldest === "string") {
        lookupCache.delete(oldest);
      }
    }
  }
  lookupCache.set(cacheKey, entry);
}

interface RobloxUsersApiItem {
  id?: unknown;
  name?: unknown;
  displayName?: unknown;
  hasVerifiedBadge?: unknown;
}

interface RobloxThumbnailsApiItem {
  imageUrl?: unknown;
  state?: unknown;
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
        error: "Bạn kiểm tra quá nhanh. Vui lòng chờ vài giây rồi thử lại.",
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
      {
        ok: false,
        error: "Dữ liệu yêu cầu không hợp lệ.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const rawUsername =
    body && typeof body === "object" && "username" in body
      ? (body as { username?: unknown }).username
      : "";
  const cleanUsername = sanitizeRobloxUsername(rawUsername);

  if (!isValidRobloxUsername(cleanUsername)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Tên đăng nhập Roblox chỉ gồm 3–20 ký tự chữ, số hoặc dấu gạch dưới (_).",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const nowMs = Date.now();
  const cacheKey = cleanUsername.toLowerCase();
  const cached = getCachedEntry(cacheKey, nowMs);
  if (cached) {
    if (cached.found && cached.user) {
      return NextResponse.json(
        { ok: true, found: true, cached: true, user: cached.user },
        { headers: { "Cache-Control": "private, max-age=60" } }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        found: false,
        cached: true,
        error:
          "Không tìm thấy tài khoản Roblox này. Hãy nhập đúng Tên đăng nhập (Username), không nhập Tên hiển thị.",
      },
      { headers: { "Cache-Control": "private, max-age=30" } }
    );
  }

  try {
    const userRes = await fetch(ROBLOX_USERS_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        usernames: [cleanUsername],
        excludeBannedUsers: false,
      }),
      redirect: "error",
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      cache: "no-store",
    });

    if (!userRes.ok) {
      return NextResponse.json(
        {
          ok: false,
          transient: true,
          error:
            "Máy chủ Roblox đang phản hồi chậm — bạn vẫn có thể tự kiểm tra kỹ tên và đặt đơn bình thường.",
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const userJson = (await userRes.json()) as { data?: unknown };
    const list = Array.isArray(userJson?.data)
      ? (userJson.data as RobloxUsersApiItem[])
      : [];
    const hit = list[0];

    if (
      !hit ||
      typeof hit.id !== "number" ||
      !Number.isSafeInteger(hit.id) ||
      hit.id <= 0 ||
      typeof hit.name !== "string" ||
      !hit.name.trim()
    ) {
      setCachedEntry(
        cacheKey,
        {
          found: false,
          user: null,
          expiresAtMs: nowMs + CACHE_TTL_NOT_FOUND_MS,
        },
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

    let avatarUrl: string | null = null;
    try {
      const thumbUrl = `${ROBLOX_THUMBNAILS_ENDPOINT}?userIds=${hit.id}&size=150x150&format=Png&isCircular=true`;
      const thumbRes = await fetch(thumbUrl, {
        method: "GET",
        headers: { Accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        cache: "no-store",
      });
      if (thumbRes.ok) {
        const thumbJson = (await thumbRes.json()) as { data?: unknown };
        const thumbList = Array.isArray(thumbJson?.data)
          ? (thumbJson.data as RobloxThumbnailsApiItem[])
          : [];
        const firstThumb = thumbList[0];
        if (firstThumb && isSafeRobloxAvatarUrl(firstThumb.imageUrl)) {
          avatarUrl = firstThumb.imageUrl.trim();
        }
      }
    } catch {
      // Avatar fetch is best-effort; user identity is already verified
      avatarUrl = null;
    }

    const resolvedUser: RobloxLookupUser = {
      id: hit.id,
      username: hit.name.trim(),
      displayName:
        typeof hit.displayName === "string" && hit.displayName.trim()
          ? hit.displayName.trim()
          : hit.name.trim(),
      hasVerifiedBadge: hit.hasVerifiedBadge === true,
      avatarUrl,
    };

    setCachedEntry(
      cacheKey,
      {
        found: true,
        user: resolvedUser,
        expiresAtMs: nowMs + CACHE_TTL_FOUND_MS,
      },
      nowMs
    );

    return NextResponse.json(
      { ok: true, found: true, user: resolvedUser },
      { headers: { "Cache-Control": "private, max-age=60" } }
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        transient: true,
        error:
          "Không thể kết nối Roblox lúc này — bạn vẫn có thể tự kiểm tra kỹ tên đăng nhập và đặt đơn bình thường.",
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
}

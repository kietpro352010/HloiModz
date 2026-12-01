import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

import { previewCartCouponAction } from "@/app/(store)/cart/actions";
import { GET as getSearchRoute } from "@/app/api/catalog/search/route";
import { GET as getLlmsTxtRoute } from "@/app/llms.txt/route";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { isBypassedProxyPath } from "@/lib/auth/routes";
import * as optionalAuth from "@/lib/auth/optional-auth";
import * as storeCatalog from "@/lib/catalog/store-catalog";
import {
  buildAbsoluteUrl,
  getSiteBaseUrl,
  serializeJsonLd,
} from "@/lib/seo/site-url";
import {
  MAX_RECENTLY_VIEWED,
  RECENTLY_VIEWED_STORAGE_KEY,
  clearRecentlyViewed,
  readRecentlyViewed,
  recordRecentlyViewed,
} from "@/lib/store/recently-viewed";
import * as supabaseAdmin from "@/lib/supabase/admin";
import { runAfterResponse } from "@/lib/utils/after-response";
import * as rateLimit from "@/lib/utils/rate-limit";

describe("v7.2 Multi-Skill Upgrades — SEO/GEO, Performance, Security & UX", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  describe("SEO, Canonical Helpers, robots.txt, sitemap.xml & /llms.txt", () => {
    it("normalizes base URLs safely and escapes JSON-LD script-breaking tokens", () => {
      vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://hloimods.vn///");
      expect(getSiteBaseUrl()).toBe("https://hloimods.vn");
      expect(buildAbsoluteUrl("/store")).toBe("https://hloimods.vn/store");
      expect(buildAbsoluteUrl("/")).toBe("https://hloimods.vn/");

      vi.stubEnv("NEXT_PUBLIC_SITE_URL", "javascript:alert(1)");
      vi.stubEnv("APP_URL", "");
      expect(getSiteBaseUrl()).toBe("http://localhost:3000");

      const serialized = serializeJsonLd({
        name: "</script><script>alert(1)</script> & Co",
      });
      expect(serialized).not.toContain("<");
      expect(serialized).not.toContain(">");
      expect(serialized).toContain("\\u003c/script\\u003e");
      expect(serialized).toContain("\\u0026 Co");
    });

    it("serves /llms.txt with cached store overview, allows /store & /llms.txt in robots, excludes /status, and bypasses proxy", async () => {
      vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://store.example");
      expect(isBypassedProxyPath("/llms.txt")).toBe(true);

      const robotsConfig = robots();
      const rule = Array.isArray(robotsConfig.rules)
        ? robotsConfig.rules[0]
        : robotsConfig.rules;
      expect(rule?.allow).toContain("/store");
      expect(rule?.allow).toContain("/support");
      expect(rule?.allow).toContain("/llms.txt");
      expect(rule?.allow).not.toContain("/status");
      expect(rule?.disallow).toContain("/library");
      expect(rule?.disallow).toContain("/cart");
      expect(rule?.disallow).toContain("/login");
      expect(robotsConfig.sitemap).toBe("https://store.example/sitemap.xml");

      const sitemapEntries = await sitemap();
      const urls = sitemapEntries.map((e) => e.url);
      expect(urls).toContain("https://store.example/store");
      expect(urls).not.toContain("https://store.example/status");

      const res = await getLlmsTxtRoute();
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/plain");
      const body = await res.text();
      expect(body).toContain("# HLoi Mods");
      expect(body).toContain("https://store.example/store");
      expect(body).not.toContain("https://store.example/status");
      expect(body).toContain("https://store.example/refund-policy");
    });
  });

  describe("Security & Rate Limiting — Search API & Coupon Preview", () => {
    it("short-circuits short queries on /api/catalog/search without hitting rate limit or DB", async () => {
      const rlSpy = vi.spyOn(rateLimit, "checkRateLimit");
      const searchSpy = vi.spyOn(storeCatalog, "searchQuickProducts");

      const res = await getSearchRoute(
        new NextRequest("http://localhost:3000/api/catalog/search?q=a")
      );
      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual({ items: [] });
      expect(rlSpy).not.toHaveBeenCalled();
      expect(searchSpy).not.toHaveBeenCalled();
    });

    it("returns HTTP 429 with Retry-After when /api/catalog/search exceeds search rate limit", async () => {
      const resetAt = new Date(Date.now() + 25_000);
      vi.spyOn(rateLimit, "checkRateLimit").mockResolvedValue({
        allowed: false,
        remaining: 0,
        resetAt,
        source: "postgres",
      });
      const searchSpy = vi.spyOn(storeCatalog, "searchQuickProducts");

      const res = await getSearchRoute(
        new NextRequest("http://localhost:3000/api/catalog/search?q=neon")
      );
      expect(res.status).toBe(429);
      expect(res.headers.get("cache-control")).toBe("no-store");
      const retryAfter = Number(res.headers.get("retry-after"));
      expect(retryAfter).toBeGreaterThanOrEqual(1);
      expect(searchSpy).not.toHaveBeenCalled();
    });

    it("rate-limits previewCartCouponAction and escapes SQL LIKE wildcards before .ilike()", async () => {
      vi.spyOn(optionalAuth, "getOptionalAuthContextFast").mockResolvedValue(null);
      vi.spyOn(rateLimit, "getClientIp").mockResolvedValue("127.0.0.1");

      const rlSpy = vi.spyOn(rateLimit, "checkRateLimit").mockResolvedValue({
        allowed: false,
        remaining: 0,
        resetAt: new Date(Date.now() + 60_000),
        source: "postgres",
      });

      const blockedRes = await previewCartCouponAction({
        couponCode: "VIP10",
        items: [{ productId: "11111111-1111-4111-8111-111111111111", quantity: 1 }],
      });
      expect(blockedRes.ok).toBe(false);
      if (!blockedRes.ok) {
        expect(blockedRes.error).toContain("quá nhanh");
      }
      expect(rlSpy).toHaveBeenCalledWith("coupon", "cart:ip:127.0.0.1");

      rlSpy.mockResolvedValue({
        allowed: true,
        remaining: 14,
        resetAt: new Date(Date.now() + 60_000),
        source: "postgres",
      });

      const capturedIlike: Array<[string, string]> = [];
      const mockCouponChain = {
        select: () => mockCouponChain,
        ilike: (col: string, pat: string) => {
          capturedIlike.push([col, pat]);
          return mockCouponChain;
        },
        maybeSingle: async () => ({ data: null, error: null }),
      };
      const mockProductsChain = {
        select: () => mockProductsChain,
        in: async () => ({ data: [], error: null }),
      };

      vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue({
        from: (table: string) =>
          table === "coupons" ? mockCouponChain : mockProductsChain,
      } as unknown as ReturnType<typeof supabaseAdmin.tryCreateAdminClient>);

      const wildcardRes = await previewCartCouponAction({
        couponCode: "%VIP_10%",
        items: [{ productId: "11111111-1111-4111-8111-111111111111", quantity: 1 }],
      });
      expect(wildcardRes.ok).toBe(false);
      expect(capturedIlike).toEqual([["code", "\\%VIP\\_10\\%"]]);
    });
  });

  describe("Zero-Egress Recently Viewed & Non-Blocking runAfterResponse", () => {
    it("records, deduplicates, caps at 8, and clears recently viewed products in localStorage", () => {
      const store = new Map<string, string>();
      vi.stubGlobal("window", {
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => {
            store.set(k, v);
          },
          removeItem: (k: string) => {
            store.delete(k);
          },
        },
        dispatchEvent: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      });

      clearRecentlyViewed();
      expect(readRecentlyViewed()).toEqual([]);

      for (let i = 1; i <= 10; i += 1) {
        recordRecentlyViewed({
          id: `id-${i}`,
          slug: `product-${i}`,
          name: `Product ${i}`,
          price: i * 10_000,
          product_mode: "paid_auto",
          badge_text: null,
        });
      }

      const items = readRecentlyViewed();
      expect(items).toHaveLength(MAX_RECENTLY_VIEWED);
      expect(items[0]?.slug).toBe("product-10");
      expect(items.some((x) => x.slug === "product-1")).toBe(false);

      // Re-visiting an older product moves it to the top without duplicating
      recordRecentlyViewed({
        id: "id-5",
        slug: "product-5",
        name: "Product 5 Updated",
        price: 50_000,
        product_mode: "paid_auto",
        badge_text: "HOT",
      });
      const afterRevisit = readRecentlyViewed();
      expect(afterRevisit).toHaveLength(MAX_RECENTLY_VIEWED);
      expect(afterRevisit[0]?.slug).toBe("product-5");
      expect(
        afterRevisit.filter((x) => x.slug === "product-5")
      ).toHaveLength(1);
      expect(store.get(RECENTLY_VIEWED_STORAGE_KEY)).toContain("product-5");

      clearRecentlyViewed();
      expect(readRecentlyViewed()).toEqual([]);
    });

    it("executes runAfterResponse callbacks safely outside Next.js request context", async () => {
      const fn = vi.fn(async () => {
        throw new Error("Non-fatal alert failure");
      });

      expect(() => runAfterResponse(fn)).not.toThrow();
      await Promise.resolve();
      expect(fn).toHaveBeenCalledTimes(1);
    });
  });
});

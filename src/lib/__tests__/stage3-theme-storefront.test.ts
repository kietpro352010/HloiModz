import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarkdownContent, sanitizeMarkdownHref } from "@/components/shared/MarkdownContent";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { StoreFooter } from "@/components/shared/StoreFooter";
import { StoreHeader } from "@/components/shared/StoreHeader";
import { HeroShowcase } from "@/components/store/HeroShowcase";
import {
  MUSIC_PREFS_STORAGE_KEY,
  MusicWidget,
  type PublicMusicTrack,
  readMusicPrefs,
  resolveAudioSrc,
  writeMusicPrefs,
} from "@/components/store/MusicWidget";
import {
  MOBILE_PARTICLE_CAP,
  NeonParticles,
  getParticleCountForWidth,
} from "@/components/store/NeonParticles";
import { ProductCard } from "@/components/store/ProductCard";
import { getSafeThemeCssVars } from "@/lib/settings/site-settings";
import type { ProductPublic } from "@/lib/supabase/types";
import {
  buildStoreSearchOrFilter,
  escapeIlikePattern,
} from "@/lib/utils/store-search";
import { DEFAULT_SITE_SETTINGS } from "@/lib/validation/settings";

const el = React.createElement;

const SAMPLE_TRACKS: PublicMusicTrack[] = [
  {
    id: "33333333-3333-4333-8333-333333333301",
    title: "Ambient Synth Test",
    artist: "HLoi Studio",
    audio_url: "https://example.supabase.co/storage/v1/object/public/music/ambient.mp3",
    cover_url: null,
  },
  {
    id: "33333333-3333-4333-8333-333333333302",
    title: "Cyber Pulse Test",
    artist: "HLoi Studio",
    audio_url: "https://example.supabase.co/storage/v1/object/public/music/pulse.mp3",
    cover_url: null,
  },
];

const SAMPLE_PRODUCT: ProductPublic = {
  id: "22222222-2222-4222-8222-222222222201",
  category_id: "11111111-1111-4111-8111-111111111101",
  name: "[Sample] HLoi Mod Pro — 30 Ngày",
  slug: "sample-hloi-mod-pro-30d",
  short_description: "License Key mẫu 30 ngày",
  description: "### Hướng dẫn\n\n- Kích hoạt tự động",
  price: 150000,
  original_price: 200000,
  thumbnail_url: null,
  gallery_urls: [],
  badge_text: "SAMPLE",
  is_featured: true,
  is_visible: true,
  is_on_sale: true,
  is_demo: true,
  sort_order: 1,
  sold_count: 12,
  available_keys: 5,
  in_stock: true,
  created_at: "2026-11-28T00:00:00Z",
  updated_at: "2026-11-28T00:00:00Z",
  avg_rating: 5,
  review_count: 2,
  product_mode: "paid_auto",
  bypass_url: null,
  free_instruction: "",
  free_direct_code: null,
  operational_status: "working",
  version_label: "",
  download_visibility: "buyers_only",
  public_download_url: null,
  warranty_label: "",
  pre_purchase_note: "",
  variant_group: null,
  variant_label: "",
  variant_sort_order: 0,
  hide_from_store_grid: false,
  service_fields: [],
  sla_hours: null,
  sla_label: "",
  volume_tiers: [],
  allow_preorder: false,
  flash_sale_price: null,
  flash_sale_ends_at: null,
  low_stock_threshold: 3,
};

describe("Stage 3 — Theme Engine, Music Widget & Storefront Components", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("Theme Engine (getSafeThemeCssVars)", () => {
    it("emits exact default theme hex CSS variables and safely accepts valid overrides", () => {
      expect(getSafeThemeCssVars(DEFAULT_SITE_SETTINGS)).toEqual({
        "--bg-primary": "#09090B",
        "--bg-secondary": "#121217",
        "--accent-primary": "#8B5CF6",
        "--accent-solid": "#7C3AED",
        "--accent-text": "#A78BFA",
        "--accent-secondary": "#6366F1",
        "--text-primary": "#FAFAFA",
      });

      const custom = {
        ...DEFAULT_SITE_SETTINGS,
        theme: {
          ...DEFAULT_SITE_SETTINGS.theme,
          accent_primary: "#10B981",
        },
      };
      expect(getSafeThemeCssVars(custom)["--accent-primary"]).toBe("#10B981");
    });

    it("falls back to safe defaults when malicious CSS injection strings are passed", () => {
      const injected = {
        ...DEFAULT_SITE_SETTINGS,
        theme: {
          bg_primary: "#06060A; background-image: url(https://evil.test)",
          bg_secondary: "red",
          accent_primary: "expression(alert(1))",
          accent_secondary: "#GGGGGG",
          text_primary: "</style><script>alert(1)</script>",
        },
      };

      expect(getSafeThemeCssVars(injected)).toEqual({
        "--bg-primary": "#09090B",
        "--bg-secondary": "#121217",
        "--accent-primary": "#8B5CF6",
        "--accent-solid": "#7C3AED",
        "--accent-text": "#A78BFA",
        "--accent-secondary": "#6366F1",
        "--text-primary": "#FAFAFA",
      });
    });
  });

  describe("MarkdownContent XSS Safety (no rehype-raw)", () => {
    it("renders safe markdown and neutralizes raw HTML tags & javascript: links", () => {
      const payload = [
        "## Chính sách an toàn",
        "",
        "Nội dung **hợp lệ** với [link nội bộ](/store) và [link xấu](javascript:alert(1)).",
        "",
        '<script>alert("xss")</script>',
        "",
        '<img src="x" onerror="alert(1)" />',
        "",
        '<iframe src="https://evil.test"></iframe>',
      ].join("\n");

      const html = renderToStaticMarkup(el(MarkdownContent, { content: payload }));

      expect(html).toContain("Chính sách an toàn");
      expect(html).toContain('href="/store"');
      expect(html).not.toContain("<script");
      expect(html).not.toContain("<img");
      expect(html).not.toContain("<iframe");
      expect(html).not.toContain("javascript:");
      expect(html).toContain("&lt;script&gt;");
      expect(html).toContain("&lt;img");
      expect(sanitizeMarkdownHref("javascript:alert(1)")).toBeNull();
      expect(sanitizeMarkdownHref("https://hloimods.vn/guide")).toBe(
        "https://hloimods.vn/guide"
      );

      // Unsafe markdown image syntax must NOT emit <img src="">
      const unsafeImgHtml = renderToStaticMarkup(
        el(MarkdownContent, { content: "![avatar](javascript:alert(1))" })
      );
      expect(unsafeImgHtml).not.toContain("<img");
      expect(unsafeImgHtml).not.toContain('src=""');
      expect(unsafeImgHtml).toContain("avatar");
    });
  });

  describe("Store Search PostgREST Filter Builder (store-search.ts)", () => {
    it("returns null on blank input and wraps patterns in PostgREST double quotes", () => {
      expect(buildStoreSearchOrFilter("")).toBeNull();
      expect(buildStoreSearchOrFilter("   ")).toBeNull();
      expect(buildStoreSearchOrFilter("  neon  ")).toBe(
        'name.ilike."%neon%",short_description.ilike."%neon%"'
      );
    });

    it("preserves commas and parentheses inside quotes while escaping %, _, \\, and quotes", () => {
      expect(buildStoreSearchOrFilter("Mod, v2")).toBe(
        'name.ilike."%Mod, v2%",short_description.ilike."%Mod, v2%"'
      );
      expect(buildStoreSearchOrFilter("Key (Pro)")).toBe(
        'name.ilike."%Key (Pro)%",short_description.ilike."%Key (Pro)%"'
      );
      expect(buildStoreSearchOrFilter("a,id.neq.0")).toBe(
        'name.ilike."%a,id.neq.0%",short_description.ilike."%a,id.neq.0%"'
      );
      expect(escapeIlikePattern('100%_off "Pro" \\ v2')).toBe(
        '100\\%\\_off \\"Pro\\" \\\\ v2'
      );
      expect(buildStoreSearchOrFilter('100%_off "Pro" \\ v2')).toBe(
        'name.ilike."%100\\%\\_off \\"Pro\\" \\\\ v2%",short_description.ilike."%100\\%\\_off \\"Pro\\" \\\\ v2%"'
      );
    });
  });

  describe("MusicWidget (No Autoplay, Lazy src, Hidden when empty/disabled, localStorage)", () => {
    it("renders nothing (null) when disabled in settings or when active tracks list is empty", () => {
      const disabledHtml = renderToStaticMarkup(
        el(MusicWidget, { tracks: SAMPLE_TRACKS, settingsEnabled: false })
      );
      expect(disabledHtml).toBe("");

      const emptyTracksHtml = renderToStaticMarkup(
        el(MusicWidget, { tracks: [], settingsEnabled: true })
      );
      expect(emptyTracksHtml).toBe("");
    });

    it("renders <audio preload='none'> without src or autoplay before user clicks Play", () => {
      const html = renderToStaticMarkup(
        el(MusicWidget, { tracks: SAMPLE_TRACKS, settingsEnabled: true })
      );

      expect(html).toContain('data-testid="music-widget"');
      expect(html).toContain("<audio");
      expect(html).toContain('preload="none"');
      expect(html).not.toContain("autoplay");
      expect(html).not.toContain("autoPlay");
      expect(html).not.toContain("src=");
      expect(html).toContain("Ambient Synth Test");
    });

    it("resolves audio src only after explicit Play click and rejects unsafe URLs", () => {
      expect(resolveAudioSrc(SAMPLE_TRACKS, 0, false)).toBeUndefined();
      expect(resolveAudioSrc(SAMPLE_TRACKS, 0, true)).toBe(
        SAMPLE_TRACKS[0]!.audio_url
      );
      expect(resolveAudioSrc(SAMPLE_TRACKS, 1, true)).toBe(
        SAMPLE_TRACKS[1]!.audio_url
      );

      const unsafeTracks: PublicMusicTrack[] = [
        {
          id: "unsafe-1",
          title: "Bad Track",
          artist: "Bad",
          audio_url: "javascript:alert(1)",
          cover_url: null,
        },
      ];
      expect(resolveAudioSrc(unsafeTracks, 0, true)).toBeUndefined();
    });

    it("persists and clamps { enabled, volume, trackIndex } in localStorage", () => {
      const store = new Map<string, string>();
      vi.stubGlobal("window", {
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => {
            store.set(k, v);
          },
        },
      });

      writeMusicPrefs({ enabled: true, volume: 0.75, trackIndex: 1 });
      expect(store.get(MUSIC_PREFS_STORAGE_KEY)).toBe(
        JSON.stringify({ enabled: true, volume: 0.75, trackIndex: 1 })
      );

      expect(readMusicPrefs(false, SAMPLE_TRACKS.length)).toEqual({
        enabled: true,
        volume: 0.75,
        trackIndex: 1,
      });

      store.set(
        MUSIC_PREFS_STORAGE_KEY,
        JSON.stringify({ enabled: false, volume: 9.5, trackIndex: 99 })
      );
      expect(readMusicPrefs(true, SAMPLE_TRACKS.length)).toEqual({
        enabled: false,
        volume: 1,
        trackIndex: 1,
      });
    });
  });

  describe("NeonParticles & HeroShowcase (Reduced Motion, Mobile Cap, Zero Copyrighted Assets)", () => {
    it("caps mobile particles at 30 and disables particles under prefers-reduced-motion", () => {
      expect(getParticleCountForWidth(375, false)).toBeLessThanOrEqual(
        MOBILE_PARTICLE_CAP
      );
      expect(getParticleCountForWidth(375, false)).toBeGreaterThan(0);
      expect(getParticleCountForWidth(767, false)).toBeLessThanOrEqual(30);
      expect(getParticleCountForWidth(375, true)).toBe(0);
      expect(getParticleCountForWidth(1440, true)).toBe(0);

      const html = renderToStaticMarkup(el(NeonParticles));
      expect(html).toContain('data-testid="neon-particles"');
      expect(html).toContain('aria-hidden="true"');
    });

    it("renders Gojo/Sukuna/Leon fallback SVG artwork without copyrighted external media", () => {
      const html = renderToStaticMarkup(
        el(HeroShowcase, { slots: DEFAULT_SITE_SETTINGS.character_slots })
      );

      expect(html).toContain('data-testid="slot-fallback-gojo"');
      expect(html).toContain('data-testid="slot-fallback-sukuna"');
      expect(html).toContain('data-testid="slot-fallback-leon"');
      expect(html).not.toContain("<img");
      expect(html).not.toContain("<video");
    });

    it("does not autoplay slot videos on SSR/mobile snapshot", () => {
      const slotsWithVideo = {
        ...DEFAULT_SITE_SETTINGS.character_slots,
        gojo: {
          label: "Custom Video Slot",
          media_url: "https://example.supabase.co/storage/v1/object/public/public-media/hero.mp4",
          media_type: "video" as const,
        },
      };

      const html = renderToStaticMarkup(el(HeroShowcase, { slots: slotsWithVideo }));
      expect(html).toContain("slot-gojo-poster.png");
      expect(html).not.toContain("<video");
    });
  });

  describe("Storefront Chrome, ProductCard & PaginationBar", () => {
    it("renders focused StoreHeader links for guests and account dropdown + admin link for staff", () => {
      const guestHtml = renderToStaticMarkup(
        el(StoreHeader, { storeName: "HLoi Mods" })
      );
      expect(guestHtml).toContain('href="/"');
      expect(guestHtml).toContain('href="/store"');
      expect(guestHtml).toContain('href="/orders"');
      expect(guestHtml).toContain('href="/deposit"');
      expect(guestHtml).toContain('href="/support"');
      expect(guestHtml).toContain('href="/account"');
      expect(guestHtml).toContain('href="/cart"');
      expect(guestHtml).toContain('href="/login"');
      expect(guestHtml).not.toContain('href="/library"');
      expect(guestHtml).not.toContain('href="/admin"');

      const staffHtml = renderToStaticMarkup(
        el(StoreHeader, {
          storeName: "HLoi Mods",
          isAuthenticated: true,
          userEmail: "admin@hloimods.vn",
          balance: 250000,
          isStaff: true,
        })
      );
      expect(staffHtml).toContain('data-testid="account-menu-trigger"');
      expect(staffHtml).toContain('data-testid="account-dropdown-menu"');
      expect(staffHtml).toContain('href="/deposit"');
      expect(staffHtml).not.toContain('href="/library"');
      expect(staffHtml).toContain('href="/orders"');
      expect(staffHtml).toContain('href="/account"');
      expect(staffHtml).toContain('href="/admin"');
      expect(staffHtml).toContain("250.000");
    });

    it("renders StoreFooter policy links and conditional music re-open control", () => {
      const withoutMusic = renderToStaticMarkup(
        el(StoreFooter, {
          storeName: "HLoi Mods",
          storeTagline: "Tagline",
          supportEmail: "support@hloimods.example",
          discordUrl: "",
          telegramUrl: "",
          hasActiveMusicTracks: false,
          musicWidgetEnabled: true,
        })
      );
      expect(withoutMusic).toContain('href="/terms"');
      expect(withoutMusic).toContain('href="/privacy"');
      expect(withoutMusic).toContain('href="/refund-policy"');
      expect(withoutMusic).not.toContain("Mở trình phát nhạc");

      const withMusic = renderToStaticMarkup(
        el(StoreFooter, {
          storeName: "HLoi Mods",
          storeTagline: "Tagline",
          supportEmail: "support@hloimods.example",
          discordUrl: "https://discord.gg/example",
          telegramUrl: "",
          hasActiveMusicTracks: true,
          musicWidgetEnabled: true,
        })
      );
      expect(withMusic).toContain("Mở trình phát nhạc");
      expect(withMusic).toContain('href="https://discord.gg/example"');
    });

    it("renders ProductCard stock badge, discount, and PaginationBar preserved query params", () => {
      const cardHtml = renderToStaticMarkup(
        el(ProductCard, {
          product: SAMPLE_PRODUCT,
          categoryName: "Mod & Tiện Ích Game",
        })
      );
      expect(cardHtml).toContain("Còn 5 key");
      expect(cardHtml).toContain("150.000");
      expect(cardHtml).toContain("200.000");
      expect(cardHtml).toContain("-25%");
      expect(cardHtml).toContain('href="/store/sample-hloi-mod-pro-30d"');

      const paginationHtml = renderToStaticMarkup(
        el(PaginationBar, {
          currentPage: 2,
          totalPages: 4,
          totalItems: 75,
          pageSize: 20,
          basePath: "/store",
          queryParams: { q: "neon", sort: "price_asc", in_stock: "1" },
        })
      );
      expect(paginationHtml).toContain("21");
      expect(paginationHtml).toContain("40");
      expect(paginationHtml).toContain("q=neon");
      expect(paginationHtml).toContain("sort=price_asc");
      expect(paginationHtml).toContain("in_stock=1");
    });
  });

  describe("Bundle Isolation Audit (Zero Recharts/Admin in Storefront)", () => {
    it("verifies no storefront file imports recharts or src/components/admin", () => {
      const storefrontRoots = [
        "src/app/layout.tsx",
        "src/app/(store)",
        "src/components/shared",
        "src/components/store",
      ];

      const collectTsFiles = (targetPath: string): string[] => {
        const abs = path.join(process.cwd(), targetPath);
        if (!fs.existsSync(abs)) return [];
        const stat = fs.statSync(abs);
        if (stat.isFile()) return [abs];
        const out: string[] = [];
        for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
          const full = path.join(abs, entry.name);
          if (entry.isDirectory()) {
            out.push(...collectTsFiles(path.relative(process.cwd(), full)));
          } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
            out.push(full);
          }
        }
        return out;
      };

      const files = storefrontRoots.flatMap(collectTsFiles);
      expect(files.length).toBeGreaterThan(10);

      for (const file of files) {
        const content = fs.readFileSync(file, "utf8");
        expect(content).not.toMatch(/from\s+["']recharts["']/);
        expect(content).not.toMatch(/components\/admin/);
      }
    });
  });
});

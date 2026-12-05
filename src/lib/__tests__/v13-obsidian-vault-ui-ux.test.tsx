import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/login",
  useSearchParams: () => new URLSearchParams(),
}));

import { LoginForm } from "@/app/(auth)/_components/LoginForm";
import { RegisterForm } from "@/app/(auth)/_components/RegisterForm";
import AuthLayout from "@/app/(auth)/layout";
import LoginPage from "@/app/(auth)/login/page";
import { SpotlightSurface } from "@/components/motion/MotionPrimitives";
import {
  HeroLivePreview,
  HeroWorkflowVideoPanel,
} from "@/components/store/HeroLivePreview";
import { ProductCard } from "@/components/store/ProductCard";
import { StoreFilterBar } from "@/components/store/StoreFilterBar";
import type { ProductPublic } from "@/lib/supabase/types";
import {
  DEFAULT_SITE_SETTINGS,
  parseSiteSettingsWithFallback,
} from "@/lib/validation/settings";

const ROOT = process.cwd();

const SAMPLE_PRODUCT: ProductPublic = {
  id: "00000000-0000-4000-8000-000000000130",
  category_id: "00000000-0000-4000-8000-000000000199",
  name: "HLoi Vault Flagship Suite",
  slug: "hloi-vault-flagship-suite",
  short_description: "Gói bản quyền chính chủ cấp phát tức thì 24/7.",
  description: "Chi tiết sản phẩm chuẩn Obsidian Digital Vault.",
  price: 129_000,
  original_price: 199_000,
  thumbnail_url: null,
  gallery_urls: [],
  badge_text: "PRO",
  is_featured: true,
  is_visible: true,
  is_on_sale: true,
  is_demo: false,
  sort_order: 1,
  sold_count: 48,
  available_keys: 12,
  in_stock: true,
  created_at: "2026-12-05T00:00:00.000Z",
  updated_at: "2026-12-05T00:00:00.000Z",
  avg_rating: 4.9,
  review_count: 19,
  product_mode: "paid_auto",
  bypass_url: null,
  free_instruction: "",
  free_direct_code: null,
  operational_status: "working",
  version_label: "v13.0",
  download_visibility: "buyers_only",
  public_download_url: null,
  warranty_label: "Bảo hành 1-đổi-1 suốt thời hạn",
  pre_purchase_note: "",
  variant_group: "vault-suite",
  variant_label: "1 Năm",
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
  product_specs: {},
};

describe("v13.0 Precision Obsidian Digital Vault UI/UX & Motion Contract", () => {
  it("enforces OKLCH surface hierarchy, masked grid, spotlight, discrete dialog transitions, and scroll-timeline ordering in globals.css", () => {
    const css = fs.readFileSync(
      path.join(ROOT, "src/app/globals.css"),
      "utf8"
    );

    // 1. Dynamic OKLCH surface hierarchy derived from Admin Appearance CMS vars + safe fallbacks
    expect(css).toContain("--surface-elevated:");
    expect(css).toContain("--surface-inset:");
    expect(css).toContain("--border-subtle:");
    expect(css).toContain("--border-specular:");
    expect(css).toMatch(
      /@supports\s*\(\s*color:\s*color-mix\(in oklch,[\s\S]*?--surface-elevated:\s*color-mix\(in oklch,\s*var\(--bg-secondary\)/
    );
    expect(css).toMatch(
      /--surface-inset:\s*color-mix\(in oklch,\s*var\(--bg-primary\)/
    );
    expect(css).toMatch(
      /--border-specular:\s*color-mix\(in oklch,\s*var\(--accent-primary\)/
    );

    // 2. Focus-outline-safe masked grid pseudo-element (.commercial-grid-bg::before)
    expect(css).toMatch(
      /\.commercial-grid-bg\s*\{[\s\S]*?position:\s*relative;/
    );
    expect(css).toMatch(
      /\.commercial-grid-bg::before\s*\{[\s\S]*?pointer-events:\s*none;[\s\S]*?mask-image:\s*radial-gradient\(/
    );

    // 3. Vault elevation surfaces, cursor spotlight & marquee horizontal edge fade
    expect(css).toContain(".vault-card");
    expect(css).toContain(".vault-surface");
    expect(css).toMatch(
      /@media\s*\(hover:\s*hover\)\s*and\s*\(pointer:\s*fine\)[\s\S]*?\[data-spotlight="true"\]:hover[\s\S]*?--spot-x[\s\S]*?--spot-y/
    );
    expect(css).toMatch(
      /\.marquee-edge-fade\s*\{[\s\S]*?mask-image:\s*linear-gradient\(/
    );

    // 4. Top-layer <dialog:modal> discrete transitions with @starting-style, overlay, and standalone transition-behavior
    expect(css).toMatch(
      /dialog:modal\s*\{[\s\S]*?transition-property:\s*[^;]*\boverlay\b[^;]*;[\s\S]*?transition-behavior:\s*allow-discrete;/
    );
    expect(css).toMatch(
      /@starting-style\s*\{[\s\S]*?dialog:modal\[open\]/
    );

    const transitionShorthandLines = css
      .split(/\r?\n/)
      .filter((line) => /^\s*transition\s*:/.test(line));
    for (const line of transitionShorthandLines) {
      expect(line).not.toContain("allow-discrete");
    }

    // 5. Scroll-driven .home-scroll-entry declares `animation` strictly BEFORE `animation-timeline: view()` & `animation-range: entry`
    const scrollSupportsMatch = css.match(
      /@supports\s*\(\(animation-timeline:\s*view\(\)\)\s*and\s*\(animation-range:\s*entry\)\)\s*\{([\s\S]*?\.home-scroll-entry\s*\{[\s\S]*?\})/
    );
    expect(scrollSupportsMatch).not.toBeNull();
    const scrollEntryRule = scrollSupportsMatch![1]!;
    const animShorthandIdx = scrollEntryRule.indexOf("animation:");
    const animTimelineIdx = scrollEntryRule.indexOf("animation-timeline: view()");
    const animRangeIdx = scrollEntryRule.indexOf("animation-range: entry");

    expect(animShorthandIdx).toBeGreaterThanOrEqual(0);
    expect(animTimelineIdx).toBeGreaterThan(animShorthandIdx);
    expect(animRangeIdx).toBeGreaterThan(animShorthandIdx);
  });

  it("sets DEFAULT_SITE_SETTINGS.announcement.badge to 'TỰ ĐỘNG 24/7' and upgrades legacy v12.1 default badge while preserving custom admin badges", () => {
    expect(DEFAULT_SITE_SETTINGS.announcement.badge).toBe("TỰ ĐỘNG 24/7");

    const upgraded = parseSiteSettingsWithFallback({
      ...DEFAULT_SITE_SETTINGS,
      announcement: {
        ...DEFAULT_SITE_SETTINGS.announcement,
        badge: "TỰ ĐỘNG 24/7 · DỊCH VỤ 08:00–23:00",
      },
    });
    expect(upgraded.announcement.badge).toBe("TỰ ĐỘNG 24/7");

    const customAdmin = parseSiteSettingsWithFallback({
      ...DEFAULT_SITE_SETTINGS,
      announcement: {
        ...DEFAULT_SITE_SETTINGS.announcement,
        badge: "ƯU ĐÃI ĐẶC BIỆT",
      },
    });
    expect(customAdmin.announcement.badge).toBe("ƯU ĐÃI ĐẶC BIỆT");
  });

  it("renders HeroLivePreview with strictly one role='tabpanel', studio status header, and 3 workflow tabs without dev jargon", () => {
    const previewHtml = renderToStaticMarkup(
      React.createElement(HeroLivePreview)
    );

    const tabpanelMatches = previewHtml.match(/role="tabpanel"/g) ?? [];
    expect(tabpanelMatches).toHaveLength(1);

    const tabMatches = previewHtml.match(/role="tab"/g) ?? [];
    expect(tabMatches).toHaveLength(3);

    expect(previewHtml).toContain("Trải nghiệm mua &amp; nhận License Key");
    expect(previewHtml).toContain("Xem video");
    expect(previewHtml).toContain("01 · Nạp ví nhanh");
    expect(previewHtml).toContain("02 · Duyệt &amp; Giao Key");
    expect(previewHtml).toContain("03 · Hóa đơn &amp; Bảo hành");
    expect(previewHtml).toContain("vault-card");
    expect(previewHtml).toContain("vault-surface");
    expect(previewHtml).not.toContain("Video Loop");
    expect(previewHtml).not.toContain("Studio Loop");

    const videoHtml = renderToStaticMarkup(
      React.createElement(HeroWorkflowVideoPanel, {
        onSwitchInteractive: () => {},
      })
    );
    expect(videoHtml).toContain('data-testid="hero-workflow-video-panel"');
    expect(videoHtml).toContain("Xem 3 bước");
    expect(videoHtml).not.toContain("Video Loop");
    expect(videoHtml).not.toContain("Studio Loop");
  });

  it("eliminates hardcoded colors (#09090B/#121217/#8B5CF6) and @/lib/supabase/client imports across AuthLayout, LoginForm, and RegisterForm", () => {
    const authFiles = [
      "src/app/(auth)/layout.tsx",
      "src/app/(auth)/login/page.tsx",
      "src/app/(auth)/_components/LoginForm.tsx",
      "src/app/(auth)/_components/RegisterForm.tsx",
    ];

    for (const relPath of authFiles) {
      const source = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(source, `${relPath} must not hardcode legacy hex tokens`).not.toMatch(
        /#(?:09090b|121217|8b5cf6)\b/i
      );
      expect(
        source,
        `${relPath} must not import heavy @/lib/supabase/client`
      ).not.toContain("@/lib/supabase/client");
      expect(
        source,
        `${relPath} must keep auth bundle free of motion/react`
      ).not.toContain("motion/react");
    }

    const loginMarkup = renderToStaticMarkup(
      React.createElement(
        AuthLayout,
        null,
        React.createElement(LoginPage, null)
      )
    );
    expect(loginMarkup).toContain("commercial-grid-bg");
    expect(loginMarkup).toContain("vault-card");
    expect(loginMarkup).toContain("vault-surface");
    expect(loginMarkup).toContain('id="main-content"');
    expect(loginMarkup).toContain("Đăng nhập tài khoản");

    const directLoginFormHtml = renderToStaticMarkup(<LoginForm />);
    expect(directLoginFormHtml).toContain('id="login-username"');
    expect(directLoginFormHtml).toContain('id="login-password"');
    expect(directLoginFormHtml).toContain("vault-surface");

    const registerMarkup = renderToStaticMarkup(
      React.createElement(
        AuthLayout,
        null,
        React.createElement(RegisterForm, null)
      )
    );
    expect(registerMarkup).toContain("Tạo tài khoản mới");
    expect(registerMarkup).toContain("vault-surface");
  });

  it("wires SpotlightSurface, ProductCard spotlight without nested button-in-anchor, and StoreFilterBar '/' keyboard hint", () => {
    const spotlightHtml = renderToStaticMarkup(
      <SpotlightSurface className="vault-card p-4">
        Vault Content
      </SpotlightSurface>
    );
    expect(spotlightHtml).toContain('data-spotlight="true"');
    expect(spotlightHtml).toContain("vault-card");

    const cardHtml = renderToStaticMarkup(
      React.createElement(ProductCard, { product: SAMPLE_PRODUCT })
    );
    expect(cardHtml).toContain('data-spotlight="true"');
    expect(cardHtml).toContain("vault-card");
    expect(cardHtml).toContain("Chọn gói");
    // Ensure zero <button> elements nested inside <a> tags
    const anchors = cardHtml.match(/<a\b[\s\S]*?<\/a>/g) ?? [];
    expect(anchors.length).toBeGreaterThan(0);
    for (const anchorHtml of anchors) {
      expect(anchorHtml).not.toMatch(/<button\b/i);
    }

    const filterHtml = renderToStaticMarkup(
      <StoreFilterBar
        categories={[
          { id: "cat-1", name: "Ứng dụng Pro", slug: "ung-dung-pro" },
          { id: "cat-2", name: "Giải trí", slug: "giai-tri" },
        ]}
        initialQuery=""
        initialCategory=""
        initialSort="featured"
        initialInStock={false}
        initialMode="all"
        totalCount={12}
      />
    );
    expect(filterHtml).toContain('id="store-search-q"');
    expect(filterHtml).toContain(">/<");
  });
});

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AdminNav } from "@/components/admin/AdminNav";
import { MemberSidebar } from "@/components/member/MemberSidebar";
import { TurnstileWidget } from "@/components/shared/TurnstileWidget";
import { HeroLivePreview } from "@/components/store/HeroLivePreview";
import { HeroShowcase } from "@/components/store/HeroShowcase";
import { StoreFilterBar } from "@/components/store/StoreFilterBar";
import { DEFAULT_SITE_SETTINGS } from "@/lib/validation/settings";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/account",
}));

vi.mock("@/app/(auth)/actions", () => ({
  logoutAction: vi.fn(),
}));

const el = React.createElement;

describe("v5.0 — Quiet Dark Commercial Layout, E-Commerce Sidebar, Unified Member & Admin Shell", () => {
  it("uses quiet-dark defaults and clean commercial copy without developer jargon", () => {
    expect(DEFAULT_SITE_SETTINGS.theme).toEqual({
      bg_primary: "#09090B",
      bg_secondary: "#121217",
      accent_primary: "#8B5CF6",
      accent_secondary: "#6366F1",
      text_primary: "#FAFAFA",
    });
    expect(DEFAULT_SITE_SETTINGS.homepage_sections.show_neon_particles).toBe(
      false
    );

    const customerFacingBlob = JSON.stringify({
      announcement: DEFAULT_SITE_SETTINGS.announcement,
      hero: DEFAULT_SITE_SETTINGS.hero,
      slot_labels: Object.values(DEFAULT_SITE_SETTINGS.character_slots).map(
        (s) => `${s.label} ${s.subtitle ?? ""}`
      ),
      storefront_content: DEFAULT_SITE_SETTINGS.storefront_content,
      faq_items: DEFAULT_SITE_SETTINGS.faq_items,
    });

    expect(customerFacingBlob).not.toMatch(
      /HMAC|SKIP LOCKED|Fallback|Row-Level Security|Proxy session/i
    );
  });

  it("renders HeroShowcase without visible FALLBACK badge and HeroLivePreview cleanly", () => {
    const showcaseHtml = renderToStaticMarkup(
      el(HeroShowcase, { slots: DEFAULT_SITE_SETTINGS.character_slots })
    );
    expect(showcaseHtml).toContain('data-testid="slot-fallback-gojo"');
    expect(showcaseHtml).not.toContain("FALLBACK");
    expect(showcaseHtml).not.toContain(">fallback<");

    const previewHtml = renderToStaticMarkup(el(HeroLivePreview));
    expect(previewHtml).toContain("01 · Nạp ví nhanh");
    expect(previewHtml).toContain("02 · Duyệt &amp; Giao Key");
    expect(previewHtml).toContain("03 · Hóa đơn &amp; Bảo hành");
    expect(previewHtml).not.toMatch(/HMAC|SKIP LOCKED|FOR UPDATE/);
  });

  it("hides TurnstileWidget dev warning banner when site key is unset", () => {
    const prev = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    try {
      const html = renderToStaticMarkup(
        el(TurnstileWidget, { onTokenChange: () => {} })
      );
      expect(html).toBe("");
    } finally {
      if (prev !== undefined) {
        process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = prev;
      }
    }
  });

  it("renders StoreFilterBar 2-column E-Commerce sidebar + toolbar cleanly", () => {
    const html = renderToStaticMarkup(
      el(StoreFilterBar, {
        categories: [
          { id: "c1", name: "Mod Game", slug: "mod-game" },
          { id: "c2", name: "Tiện ích", slug: "tien-ich" },
        ],
        initialQuery: "",
        initialCategory: "mod-game",
        initialSort: "featured",
        initialInStock: false,
        totalCount: 12,
        children: el("div", { "data-testid": "catalog-grid" }, "Products"),
      })
    );

    expect(html).toContain('aria-label="Thanh lọc danh mục và giá"');
    expect(html).toContain("Tìm kiếm License Key");
    expect(html).toContain("Sắp xếp");
    expect(html).toContain("Tất cả danh mục");
    expect(html).toContain("Mod Game");
    expect(html).toContain('data-testid="catalog-grid"');
  });

  it("renders MemberSidebar and grouped AdminNav left sidebar cleanly", () => {
    const memberHtml = renderToStaticMarkup(
      el(MemberSidebar, {
        username: "kiet_vip",
        fullName: "Kiệt Test",
        role: "member",
        balance: 350000,
        isStaff: false,
      })
    );
    expect(memberHtml).toContain("@kiet_vip");
    expect(memberHtml).toContain("350.000");
    expect(memberHtml).toContain('href="/deposit"');
    expect(memberHtml).toContain('href="/orders"');
    expect(memberHtml).toContain('href="/tickets"');
    expect(memberHtml).not.toContain('href="/library"');
    expect(memberHtml).not.toContain('href="/transactions"');
    expect(memberHtml).not.toContain('href="/admin"');

    const adminHtml = renderToStaticMarkup(
      el(AdminNav, { role: "admin", email: "@admin" })
    );
    expect(adminHtml).toContain("HLoi Admin");
    expect(adminHtml).toContain("Tổng quan");
    expect(adminHtml).toContain("Lịch sử");
    expect(adminHtml).toContain("Hỗ trợ");
    expect(adminHtml).toContain("Sản phẩm");
    expect(adminHtml).toContain("Khách hàng");
    expect(adminHtml).toContain("Giao diện");
    expect(adminHtml).toContain("Cài đặt");
    expect(adminHtml).toContain('href="/admin/appearance"');
    expect(adminHtml).toContain('href="/admin/settings"');
  });
});

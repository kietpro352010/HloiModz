import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ForgotPasswordForm } from "@/app/(auth)/_components/ForgotPasswordForm";
import { DepositClient } from "@/components/member/DepositClient";
import { BreadcrumbNav } from "@/components/shared/BreadcrumbNav";
import { CommandPalette } from "@/components/shared/CommandPalette";
import { FloatingSocialDock } from "@/components/shared/FloatingSocialDock";
import { StoreFooter } from "@/components/shared/StoreFooter";
import { StoreHeader } from "@/components/shared/StoreHeader";
import { HeroLivePreview, HeroWorkflowVideoPanel } from "@/components/store/HeroLivePreview";
import { HeroShowcase } from "@/components/store/HeroShowcase";
import { PurchaseModal } from "@/components/store/PurchaseModal";
import { buildVietQrImageUrl, resolveVietQrBankId } from "@/lib/payments/vietqr";
import { getSiteBaseUrl, resolveRequestBaseUrl } from "@/lib/seo/site-url";
import { isWeakCommonPassword, registerSchema, resetPasswordSchema } from "@/lib/validation/auth";
import {
  DEFAULT_SITE_SETTINGS,
  parseSiteSettingsWithFallback,
} from "@/lib/validation/settings";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/store",
}));

const el = React.createElement;

describe("Zaka Audit Remediation — SEO URLs, Weak Passwords, Policies, Mobile Header & Copy", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("resolves canonical site base URL from RENDER_EXTERNAL_URL and VERCEL envs without falling back to localhost:3000", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.APP_URL;
    process.env.RENDER_EXTERNAL_URL = "https://hloimodz.onrender.com/";
    expect(getSiteBaseUrl()).toBe("https://hloimodz.onrender.com");

    delete process.env.RENDER_EXTERNAL_URL;
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "hloimods.vn";
    expect(getSiteBaseUrl()).toBe("https://hloimods.vn");

    process.env.NEXT_PUBLIC_SITE_URL = "https://custom.hloimods.vn";
    expect(getSiteBaseUrl()).toBe("https://custom.hloimods.vn");

    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    delete process.env.VERCEL_URL;
    expect(getSiteBaseUrl()).toBe("http://localhost:3000");

    // Audit #3 regression: accidental NEXT_PUBLIC_SITE_URL=http://localhost:3000 on Render
    // must not shadow non-local RENDER_EXTERNAL_URL.
    process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
    process.env.RENDER_EXTERNAL_URL = "https://hloimodz.onrender.com";
    expect(getSiteBaseUrl()).toBe("https://hloimodz.onrender.com");

    // Request fallback resolves non-local host headers / URL when env vars are unset.
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.RENDER_EXTERNAL_URL;
    expect(
      resolveRequestBaseUrl(new Request("https://hloimodz.onrender.com/llms.txt"))
    ).toBe("https://hloimodz.onrender.com");
    expect(
      resolveRequestBaseUrl(
        new Request("http://127.0.0.1:3000/llms.txt", {
          headers: {
            "x-forwarded-host": "hloimodz.onrender.com",
            "x-forwarded-proto": "https",
          },
        })
      )
    ).toBe("https://hloimodz.onrender.com");
  });

  it("enforces >6 char alphanumeric password rule on register and reset schemas (case-sensitive & special chars allowed)", () => {
    for (const weak of [
      "12345678",
      "123456789",
      "matkhau123",
      "password",
      "Password123",
      "qwerty123",
      "aaaaaaaa",
    ]) {
      expect(isWeakCommonPassword(weak)).toBe(true);
    }

    for (const invalidPw of ["12345678", "123456789", "password", "aaaaaaaa", "Ab1234", "abcdefg"]) {
      expect(
        registerSchema.safeParse({
          username: "clean_member_1",
          password: invalidPw,
          confirmPassword: invalidPw,
        }).success
      ).toBe(false);
      expect(
        resetPasswordSchema.safeParse({
          password: invalidPw,
          confirmPassword: invalidPw,
        }).success
      ).toBe(false);
    }

    for (const validPw of ["Abc1234", "hloi99!", "KietMod#2026!"]) {
      expect(
        registerSchema.safeParse({
          username: "clean_member_1",
          password: validPw,
          confirmPassword: validPw,
        }).success
      ).toBe(true);
    }
  });

  it("auto-upgrades untouched legacy seed placeholders and short policies while keeping custom admin copy", () => {
    const legacyDbRow = {
      ...DEFAULT_SITE_SETTINGS,
      store_tagline: "License Key & Sản phẩm số tự động 24/7",
      hero: {
        ...DEFAULT_SITE_SETTINGS.hero,
        badge: "Giao Key Tự Động 24/7",
        subtitle:
          "Nạp ví nhanh chóng qua QR Ngân hàng hoặc ZaloPay, thanh toán bằng số dư ví và nhận key ngay sau 1 giây.",
      },
      character_slots: {
        ...DEFAULT_SITE_SETTINGS.character_slots,
        gojo: {
          ...DEFAULT_SITE_SETTINGS.character_slots.gojo,
          label: "Bộ sưu tập nổi bật 01",
          subtitle: "Tối ưu hiệu năng & Trải nghiệm",
        },
        sukuna: {
          ...DEFAULT_SITE_SETTINGS.character_slots.sukuna,
          label: "Bộ sưu tập nổi bật 02",
          subtitle: "Công cụ hỗ trợ & Tiện ích",
        },
      },
      policies: {
        terms_md:
          "## Điều khoản sử dụng\n\nKhách hàng vui lòng tuân thủ quy định sử dụng License Key hợp lệ trên đúng thiết bị/tài khoản được cấp phép.",
        privacy_md:
          "## Chính sách bảo mật (Nghị định 13/2023/NĐ-CP)\n\nHLoi Mods chỉ lưu trữ tên đăng nhập, lịch sử giao dịch ví và đơn hàng để cung cấp dịch vụ và đối soát thanh toán.",
        refund_md:
          "## Chính sách hoàn tiền\n\nHỗ trợ hoàn tiền vào số dư ví trong trường hợp License Key phát sinh lỗi kỹ thuật từ nhà cung cấp và chưa thể thay thế.",
      },
    };

    const upgraded = parseSiteSettingsWithFallback(legacyDbRow);
    expect(upgraded.character_slots.gojo.label).not.toContain("Bộ sưu tập nổi bật");
    expect(upgraded.character_slots.sukuna.label).not.toContain("Bộ sưu tập nổi bật");
    expect(upgraded.policies.terms_md.length).toBeGreaterThan(1500);
    expect(upgraded.policies.privacy_md.length).toBeGreaterThan(1500);
    expect(upgraded.policies.refund_md.length).toBeGreaterThan(1500);

    const customized = parseSiteSettingsWithFallback({
      ...legacyDbRow,
      character_slots: {
        ...legacyDbRow.character_slots,
        gojo: {
          ...legacyDbRow.character_slots.gojo,
          label: "Danh mục riêng của Admin",
        },
      },
      policies: {
        ...legacyDbRow.policies,
        terms_md: "## Điều khoản tùy chỉnh của riêng shop",
      },
    });
    expect(customized.character_slots.gojo.label).toBe("Danh mục riêng của Admin");
    expect(customized.policies.terms_md).toBe("## Điều khoản tùy chỉnh của riêng shop");
  });

  it("removes dev jargon from HeroLivePreview/HeroShowcase and guarantees BreadcrumbNav, mobile Header CTA & Footer support links", () => {
    const previewHtml = renderToStaticMarkup(el(HeroLivePreview));
    expect(previewHtml).not.toContain("Video Loop");
    expect(previewHtml).not.toContain("Studio Loop");
    expect(previewHtml).toContain("Xem video");

    const videoPanelHtml = renderToStaticMarkup(
      el(HeroWorkflowVideoPanel, { onSwitchInteractive: () => {} })
    );
    expect(videoPanelHtml).not.toContain("Studio Loop");
    expect(videoPanelHtml).toContain("Xem 3 bước");

    const showcaseHtml = renderToStaticMarkup(
      el(HeroShowcase, { slots: DEFAULT_SITE_SETTINGS.character_slots })
    );
    expect(showcaseHtml).not.toContain(">Tạm dừng<");
    expect(showcaseHtml).not.toContain("Bộ sưu tập nổi bật 01");
    expect(showcaseHtml).toContain("Từ 29.000");

    const breadcrumbHtml = renderToStaticMarkup(
      el(BreadcrumbNav, {
        items: [
          { label: "Trang chủ", href: "/" },
          { label: "Cửa hàng", href: "/store" },
          { label: "Mod PC" },
        ],
        includeJsonLd: true,
      })
    );
    expect(breadcrumbHtml).toContain("BreadcrumbList");
    expect(breadcrumbHtml).toContain("Cửa hàng");
    expect(breadcrumbHtml).toContain("Mod PC");

    const headerGuestHtml = renderToStaticMarkup(
      el(StoreHeader, { storeName: "HLoi Mods", isAuthenticated: false })
    );
    expect(headerGuestHtml).toContain("sm:hidden");
    expect(headerGuestHtml).toContain("h-11 w-11");
    expect(headerGuestHtml).not.toContain('href="/support" class="hidden xl:inline-flex');

    const footerHtml = renderToStaticMarkup(
      el(StoreFooter, {
        storeName: "HLoi Mods",
        storeTagline: "Test",
        supportEmail: "",
        discordUrl: "",
        telegramUrl: "",
      })
    );
    expect(footerHtml).toContain('href="/support"');
    expect(footerHtml).toContain('href="/tickets"');
    expect(footerHtml).toContain("Trung tâm hỗ trợ (08:00–23:00)");
    expect(footerHtml).not.toContain("llms.txt");
    expect(footerHtml).not.toContain("llms-full.txt");

    const dockHtml = renderToStaticMarkup(
      el(FloatingSocialDock, {
        discordUrl: "",
        zaloUrl: "",
        tiktokUrl: "",
      })
    );
    expect(dockHtml).toContain('data-testid="floating-social-dock"');
    expect(dockHtml).not.toContain(">Cộng đồng<");
    expect(dockHtml).toContain("Hỗ trợ");
  });

  it("renders honest pre-launch empty-catalog showcase and verified forgot-password channels", () => {
    const emptyShowcaseHtml = renderToStaticMarkup(
      el(HeroShowcase, {
        slots: DEFAULT_SITE_SETTINGS.character_slots,
        isCatalogEmpty: true,
      })
    );
    expect(emptyShowcaseHtml).toContain("Sắp mở bán");
    expect(emptyShowcaseHtml).not.toContain("Từ 29.000");
    expect(emptyShowcaseHtml).not.toContain("Từ 49.000");
    expect(emptyShowcaseHtml).not.toContain("Từ 99.000");
    expect(emptyShowcaseHtml).toContain('href="/support"');

    const unconfiguredForgotHtml = renderToStaticMarkup(el(ForgotPasswordForm));
    expect(unconfiguredForgotHtml).not.toContain("Zalo hoặc Discord");
    expect(unconfiguredForgotHtml).toContain('href="/tickets"');
    expect(unconfiguredForgotHtml).toContain('href="/support"');

    const verifiedForgotHtml = renderToStaticMarkup(
      el(ForgotPasswordForm, {
        zaloUrl: "https://zalo.me/0900000000",
        email: "support@hloimods.vn",
      })
    );
    expect(verifiedForgotHtml).toContain("https://zalo.me/0900000000");
    expect(verifiedForgotHtml).toContain("mailto:support@hloimods.vn");
  });

  it("enforces wallet-only VietQR deposit with order code and removes ZaloPay from UI/settings", () => {
    expect(resolveVietQrBankId("CAKE", "")).toBe("CAKE");
    expect(
      buildVietQrImageUrl({
        bankCode: "TIMO",
        accountNumber: "9001234567",
        amount: 100_000,
        transferNote: "HLOI ABC123",
      })
    ).toBe(
      "https://img.vietqr.io/image/TIMO-9001234567-compact2.png?amount=100000&addInfo=HLOI+ABC123"
    );

    const depositWithOrderHtml = renderToStaticMarkup(
      el(DepositClient, {
        initialBalance: 0,
        minAmount: 10_000,
        maxAmount: 10_000_000,
        bankWebhookConfigured: false,
        bankInfo: {
          enabled: true,
          bank_code: "MB",
          bank_name: "MB Bank",
          account_number: "0123456789",
          account_holder: "NGUYEN VAN A",
          qr_image_url: null,
          note: "Chuyển đúng nội dung.",
        },
        initialDeposits: [
          {
            id: "dep-1",
            user_id: "user-1",
            provider: "manual_bank",
            amount: 50_000,
            requested_amount: 50_000,
            status: "pending",
            app_trans_id: "MANUAL_261202_ABCDEF12",
            zp_trans_id: null,
            order_url: null,
            qr_code: null,
            raw_callback: null,
            error_note: null,
            transfer_note: "HLOI 998877",
            user_note: null,
            reviewed_by: null,
            reviewed_at: null,
            expires_at: new Date(Date.now() + 3_600_000).toISOString(),
            paid_at: null,
            last_queried_at: null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ],
      })
    );
    expect(depositWithOrderHtml).toContain("MB-0123456789-compact2.png");
    expect(depositWithOrderHtml).toContain("amount=50000");
    expect(depositWithOrderHtml).toContain("addInfo=HLOI+998877");
    expect(depositWithOrderHtml).toContain("MANUAL_261202_ABCDEF12");
    expect(depositWithOrderHtml).toContain("HLOI 998877");
    expect(depositWithOrderHtml).not.toMatch(/zalopay/i);

    const previewHtml = renderToStaticMarkup(el(HeroLivePreview));
    expect(previewHtml).not.toMatch(/zalopay/i);

    const paletteHtml = renderToStaticMarkup(
      el(CommandPalette, { storeName: "HLoi Mods" })
    );
    expect(paletteHtml).not.toMatch(/zalopay/i);

    const purchaseHtml = renderToStaticMarkup(
      el(PurchaseModal, {
        productId: "prod-1",
        productName: "Key Pro",
        productSlug: "key-pro",
        unitPrice: 50_000,
        availableKeys: 10,
        currentBalance: 10_000,
        isAuthenticated: true,
      })
    );
    expect(purchaseHtml).not.toMatch(/zalopay/i);

    expect(JSON.stringify(DEFAULT_SITE_SETTINGS)).not.toMatch(/zalopay/i);
  });
});

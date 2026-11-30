import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { FloatingSocialDock } from "@/components/shared/FloatingSocialDock";
import { PurchaseModal } from "@/components/store/PurchaseModal";
import { isBypassedProxyPath } from "@/lib/auth/routes";
import { buildVietQrImageUrl, resolveVietQrBankId } from "@/lib/payments/vietqr";
import { analyzeRawKeyBatch, escapeCsvCell } from "@/lib/utils/admin-tools";
import { BankInfoSettingsSchema } from "@/lib/validation/settings";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock("@/app/(store)/store/[slug]/purchase-actions", () => ({
  purchaseProductAction: vi.fn(),
}));

describe("HLoi Mods v5.1 Upgrades", () => {
  it("resolves VietQR bank identifiers from explicit code or bank name aliases", () => {
    expect(resolveVietQrBankId("", "Vietcombank")).toBe("VCB");
    expect(resolveVietQrBankId("", "Ngân hàng TMCP Quân Đội MB Bank")).toBe("MB");
    expect(resolveVietQrBankId("", "Techcombank")).toBe("TCB");
    expect(resolveVietQrBankId("ACB", "Custom text")).toBe("ACB");
    expect(resolveVietQrBankId("", "Ngân hàng lạ không xác định")).toBeNull();
  });

  it("builds dynamic VietQR QuickLink URL with prefilled amount and transfer note", () => {
    const url = buildVietQrImageUrl({
      bankName: "MB Bank",
      accountNumber: "0123-456 789",
      accountHolder: "NGUYEN VAN A",
      amount: 150_000,
      transferNote: "HLOI ABC123",
    });

    expect(url).not.toBeNull();
    expect(url).toContain("https://img.vietqr.io/image/MB-0123456789-compact2.png");
    expect(url).toContain("amount=150000");
    expect(url).toContain("addInfo=HLOI+ABC123");
    expect(url).toContain("accountName=NGUYEN+VAN+A");

    expect(
      buildVietQrImageUrl({
        bankName: "Vietcombank",
        accountNumber: "bad!",
        amount: 50_000,
      })
    ).toBeNull();
  });

  it("keeps BankInfoSettingsSchema backwards-compatible when bank_code is omitted", () => {
    const parsed = BankInfoSettingsSchema.parse({
      enabled: true,
      bank_name: "MB Bank",
      account_number: "9988776655",
      account_holder: "TEST USER",
      qr_image_url: null,
      note: "Ghi rõ mã đơn",
    });

    expect(parsed.bank_code).toBe("");
    expect(parsed.bank_name).toBe("MB Bank");
  });

  it("analyzes key import batches (dedupe + blank count) and escapes CSV cells against formula injection", () => {
    const batch = analyzeRawKeyBatch(
      "  HLOI-001  \n\nHLOI-002\nHLOI-001\n   \nHLOI-003\n"
    );
    expect(batch.totalNonEmptyLines).toBe(4);
    expect(batch.validUniqueKeys).toEqual(["HLOI-001", "HLOI-002", "HLOI-003"]);
    expect(batch.duplicateCount).toBe(1);
    expect(batch.blankLineCount).toBe(3);

    expect(escapeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(escapeCsvCell("+1234")).toBe('"\'+1234"');
    expect(escapeCsvCell("HLOI-ORDER-1")).toBe('"HLOI-ORDER-1"');
  });

  it("marks /api/catalog/search as a public proxy-bypass route", () => {
    expect(isBypassedProxyPath("/api/catalog/search")).toBe(true);
  });

  it("renders FloatingSocialDock as a compact horizontal capsule dock with all 3 accessible channels", () => {
    const html = renderToStaticMarkup(
      <FloatingSocialDock
        discordUrl="https://discord.gg/hloimods"
        zaloUrl=""
        tiktokUrl="https://www.tiktok.com/@hloimods"
      />
    );

    expect(html).toContain('data-testid="floating-social-dock"');
    expect(html).toContain("h-10");
    expect(html).toContain("Tham gia Discord cộng đồng");
    expect(html).toContain("Tham gia nhóm Zalo");
    expect(html).toContain("Theo dõi kênh TikTok");
    expect(html).not.toContain("/admin/");
  });

  it("renders solid CTA button in PurchaseModal without gradient utility", () => {
    const html = renderToStaticMarkup(
      <PurchaseModal
        productId="prod-1"
        productName="Key Pro"
        productSlug="key-pro"
        unitPrice={50_000}
        availableKeys={10}
        currentBalance={100_000}
      />
    );

    expect(html).toContain("Mua ngay");
    expect(html).not.toContain("bg-gradient-to-r");
  });
});

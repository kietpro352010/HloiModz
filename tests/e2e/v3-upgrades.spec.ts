import { expect, test, type Page } from "@playwright/test";

const VIEWPORTS = [
  { name: "mobile-375", width: 375, height: 812 },
  { name: "desktop-1440", width: 1440, height: 900 },
] as const;

async function dismissBroadcastDialogIfOpen(page: Page): Promise<void> {
  const broadcastDialog = page.getByTestId("daily-announcement-dialog");
  try {
    await broadcastDialog.waitFor({ state: "visible", timeout: 3_000 });
    await page.getByTestId("daily-announcement-ack").click();
    await expect(broadcastDialog).toBeHidden();
  } catch {
    // Already dismissed in this browser context or disabled in settings
  }
}

test.describe("v3 Upgrades — Storefront Commercial UI, Command Palette, Filters & SEO", () => {
  for (const vp of VIEWPORTS) {
    test(`renders v3 home & store cleanly at ${vp.name} with visible HeroShowcase, HeroLivePreview tabs, AnnouncementBar & FAQ`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      const consoleErrors: string[] = [];
      const pageErrors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });
      page.on("pageerror", (err) => {
        pageErrors.push(err.message);
      });

      const homeRes = await page.goto("/", { waitUntil: "load" });
      expect(homeRes?.status()).toBe(200);
      await expect(page.getByText("Đang tải dữ liệu...")).toBeHidden({
        timeout: 15_000,
      });
      await dismissBroadcastDialogIfOpen(page);

      // 1. AnnouncementBar hiển thị ở đầu trang
      const announcement = page.getByRole("region", {
        name: "Thông báo cửa hàng",
      });
      await expect(announcement).toBeVisible();
      await expect(announcement).toContainText("TỰ ĐỘNG 24/7");

      // 2. HeroShowcase hiển thị ngay với opacity = "1" mà không cần cuộn xuống
      for (const slotTestId of [
        "slot-fallback-gojo",
        "slot-fallback-sukuna",
        "slot-fallback-leon",
      ] as const) {
        const slotEl = page.getByTestId(slotTestId);
        await expect(slotEl).toBeAttached();
        const opacities = await slotEl.evaluate((el) => {
          const card = el.closest("article");
          return {
            slotOpacity: getComputedStyle(el).opacity,
            cardOpacity: card ? getComputedStyle(card).opacity : "1",
          };
        });
        expect(opacities.slotOpacity).toBe("1");
        expect(opacities.cardOpacity).toBe("1");
      }

      // 3. Split Hero + HeroLivePreview chuyển tab tương tác
      const tablist = page.getByRole("tablist", {
        name: "Các bước quy trình cấp phát Key",
      });
      await expect(tablist).toBeVisible();
      const tabZaloPay = tablist.getByRole("tab").nth(0);
      const tabAtomic = tablist.getByRole("tab").nth(1);
      const tabInvoice = tablist.getByRole("tab").nth(2);

      await expect(tabZaloPay).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("tabpanel")).toContainText(
        "Nạp số dư ví rõ ràng, 0₫ phụ phí"
      );

      await tabAtomic.click();
      await expect(tabAtomic).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("tabpanel")).toContainText(
        "Thanh toán 1 chạm bằng số dư ví"
      );

      await tabInvoice.click();
      await expect(tabInvoice).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("tabpanel")).toContainText(
        "HLOI-DEMO-PREVIEW"
      );

      // 4. Bấm mở câu hỏi FAQ trên trang chủ
      const firstFaq = page
        .locator('section[aria-labelledby="faq-heading"] details')
        .first();
      await expect(firstFaq).toBeVisible();
      await expect(firstFaq).toHaveJSProperty("open", false);
      await firstFaq.locator("summary").click();
      await expect(firstFaq).toHaveJSProperty("open", true);
      await expect(firstFaq).toContainText(
        "Với sản phẩm giao tự động, hệ thống cấp License Key tức thì 24/7"
      );

      // Kiểm tra không tràn ngang trên trang chủ
      const homeOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        homeOverflow.scrollWidth,
        `/ at ${vp.name} overflowed horizontally`
      ).toBeLessThanOrEqual(homeOverflow.innerWidth);

      // Kiểm tra không tràn ngang trên /store
      const storeRes = await page.goto("/store", { waitUntil: "load" });
      expect(storeRes?.status()).toBe(200);
      await expect(page.getByText("Đang tải dữ liệu...")).toBeHidden({
        timeout: 15_000,
      });

      const storeOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        storeOverflow.scrollWidth,
        `/store at ${vp.name} overflowed horizontally`
      ).toBeLessThanOrEqual(storeOverflow.innerWidth);

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });
  }

  test("opens Command Palette via header button and Control+k, searches 'Pro', and navigates to /store?q=Pro", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.goto("/", { waitUntil: "load" });
    await expect(page.getByText("Đang tải dữ liệu...")).toBeHidden({
      timeout: 15_000,
    });
    await dismissBroadcastDialogIfOpen(page);

    // Mở qua nút trên Header rồi đóng lại
    await page.getByRole("button", { name: "Tìm kiếm nhanh (Ctrl+K)" }).click();
    const dialog = page.getByRole("dialog", { name: /Tìm kiếm nhanh/i });
    await expect(dialog).toBeVisible();
    await page
      .getByRole("button", { name: "Đóng hộp thoại tìm kiếm nhanh" })
      .click();
    await expect(dialog).toBeHidden();

    // Mở lại bằng phím tắt Control+k, kiểm tra ArrowDown điều hướng rồi nhập "Pro" và Enter
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible();

    const searchInput = dialog.getByRole("combobox");
    await searchInput.press("ArrowDown");
    await expect(searchInput).toHaveAttribute("aria-activedescendant", /.+/);

    await searchInput.fill("Pro");
    await expect(searchInput).not.toHaveAttribute("aria-activedescendant");
    await searchInput.press("Enter");

    await page.waitForURL(/\/store\?q=Pro/);
    const currentUrl = new URL(page.url());
    expect(currentUrl.pathname).toBe("/store");
    expect(currentUrl.searchParams.get("q")).toBe("Pro");
    await expect(page.getByLabel("Tìm kiếm License Key")).toHaveValue("Pro");

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("filters /store by min_price & max_price and renders active filter chip", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.goto("/store", { waitUntil: "load" });
    await expect(page.getByText("Đang tải dữ liệu...")).toBeHidden({
      timeout: 15_000,
    });

    await page.getByLabel("Giá từ (₫)").fill("50000");
    await page.getByLabel("Đến (₫)").fill("250000");
    await page.getByRole("button", { name: "Lọc" }).click();

    await page.waitForURL(
      (url) =>
        url.pathname === "/store" &&
        url.searchParams.get("min_price") === "50000" &&
        url.searchParams.get("max_price") === "250000"
    );

    const priceChip = page.getByRole("button", { name: "Xóa khoảng giá" });
    await expect(priceChip).toBeVisible();
    await expect(priceChip).toContainText("Giá:");
    await expect(page.getByText("Đang lọc:")).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("serves /robots.txt, /sitemap.xml, /llms.txt and emits homepage JSON-LD with HTTP 200", async ({
    request,
  }) => {
    const robotsRes = await request.get("/robots.txt", { maxRedirects: 0 });
    expect(robotsRes.status()).toBe(200);
    const robotsBody = await robotsRes.text();
    expect(robotsBody).toContain("Allow: /llms.txt");
    expect(robotsBody).toContain("Disallow: /admin");
    expect(robotsBody).toContain("Sitemap:");

    const sitemapRes = await request.get("/sitemap.xml", { maxRedirects: 0 });
    expect(sitemapRes.status()).toBe(200);
    const sitemapBody = await sitemapRes.text();
    expect(sitemapBody).toContain("<urlset");
    expect(sitemapBody).toContain("/store");
    expect(sitemapBody).toContain("/support");

    const llmsRes = await request.get("/llms.txt", { maxRedirects: 0 });
    expect(llmsRes.status()).toBe(200);
    expect(llmsRes.headers()["content-type"]).toContain("text/plain");
    const llmsBody = await llmsRes.text();
    expect(llmsBody).toContain("HLoi Mods");
    expect(llmsBody).toContain("/store");

    const homeHtmlRes = await request.get("/", { maxRedirects: 0 });
    expect(homeHtmlRes.status()).toBe(200);
    const homeHtml = await homeHtmlRes.text();
    expect(homeHtml).toContain('type="application/ld+json"');
    expect(homeHtml).toContain("WebSite");
    expect(homeHtml).toContain("FAQPage");
  });
});

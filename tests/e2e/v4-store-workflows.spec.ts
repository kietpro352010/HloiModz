import { expect, test } from "@playwright/test";

test.describe("v4 Store Workflows — Pricing Mode Filters, Public /free Route & Member Gate", () => {
  test("renders 3 commercial mode filter buttons on /store and toggles mode filters without runtime errors", async ({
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

    const storeRes = await page.goto("/store", { waitUntil: "load" });
    expect(storeRes?.status()).toBe(200);
    await expect(page.getByText("Đang tải dữ liệu...")).toBeHidden({
      timeout: 15_000,
    });

    const modeGroup = page.getByRole("group", { name: "Phân loại sản phẩm" });
    await expect(modeGroup).toBeVisible();

    const allBtn = modeGroup.getByRole("button", { name: "Tất cả sản phẩm" });
    const paidBtn = modeGroup.getByRole("button", { name: "Sản phẩm & License Key" });
    const serviceBtn = modeGroup.getByRole("button", {
      name: "Dịch vụ theo yêu cầu",
    });
    const freeBtn = modeGroup.getByRole("button", { name: "Miễn phí (0 ₫)" });

    await expect(allBtn).toBeVisible();
    await expect(paidBtn).toBeVisible();
    await expect(serviceBtn).toBeVisible();
    await expect(freeBtn).toBeVisible();
    await expect(
      modeGroup.getByRole("button", { name: "Key Free" })
    ).toHaveCount(0);
    await expect(allBtn).toHaveAttribute("aria-pressed", "true");

    await serviceBtn.click();
    await page.waitForURL(
      (url) =>
        url.pathname === "/store" && url.searchParams.get("mode") === "service"
    );
    await expect(serviceBtn).toHaveAttribute("aria-pressed", "true");

    await paidBtn.click();
    await page.waitForURL(
      (url) =>
        url.pathname === "/store" && url.searchParams.get("mode") === "paid"
    );
    await expect(paidBtn).toHaveAttribute("aria-pressed", "true");

    // v13.1 P2-2: Bidirectional reset between mode=free and positive price range
    await freeBtn.click();
    await page.waitForURL(
      (url) =>
        url.pathname === "/store" && url.searchParams.get("mode") === "free"
    );
    await expect(freeBtn).toHaveAttribute("aria-pressed", "true");

    const desktopFilterAside = page.getByRole("complementary", {
      name: "Thanh lọc danh mục và giá",
    });
    await desktopFilterAside.getByRole("button", { name: "Dưới 100k" }).click();
    await page.waitForURL(
      (url) =>
        url.pathname === "/store" &&
        url.searchParams.get("max_price") === "100000" &&
        url.searchParams.get("mode") === null
    );
    await expect(allBtn).toHaveAttribute("aria-pressed", "true");

    await freeBtn.click();
    await page.waitForURL(
      (url) =>
        url.pathname === "/store" &&
        url.searchParams.get("mode") === "free" &&
        url.searchParams.get("max_price") === null
    );

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("redirects deprecated /status and /free/non-existent-demo routes cleanly to /store without login gate", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.goto("/status", { waitUntil: "load" });
    await page.waitForURL((url) => url.pathname === "/store");
    await expect(page.getByText("Đang tải dữ liệu...")).toBeHidden({
      timeout: 15_000,
    });
    await expect(page.getByRole("heading").first()).toBeVisible();

    const freeRedirectRes = await page.goto("/free/non-existent-demo", {
      waitUntil: "load",
    });
    expect(new URL(page.url()).pathname).toBe("/store/non-existent-demo");
    expect(freeRedirectRes?.status()).not.toBe(500);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("redirects unauthenticated guests from member routes to /login?next=...", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    for (const protectedPath of [
      "/account",
      "/deposit",
      "/orders",
      "/transactions",
    ] as const) {
      await page.goto(protectedPath, { waitUntil: "load" });
      await page.waitForURL(/\/login\?next=/);
      const url = new URL(page.url());
      expect(url.pathname).toBe("/login");
      expect(url.searchParams.get("next")).toBe(protectedPath);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("renders bottom-right floating support dock on desktop and mobile and toggles quick-help launcher cleanly", async ({
    page,
  }) => {
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 375, height: 812 },
    ] as const) {
      await page.setViewportSize(viewport);
      await page.goto("/", { waitUntil: "load" });
      await expect(page.getByText("Đang tải dữ liệu...")).toBeHidden({
        timeout: 15_000,
      });

      const broadcastDialog = page.getByTestId("daily-announcement-dialog");
      try {
        await broadcastDialog.waitFor({ state: "visible", timeout: 2_500 });
        await page.getByTestId("daily-announcement-ack").click();
        await expect(broadcastDialog).toBeHidden();
      } catch {
        // Already dismissed in this browser context
      }

      const dock = page.getByTestId("floating-social-dock");
      await expect(dock).toBeVisible();

      const box = await dock.boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
        expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
        expect(box.x).toBeGreaterThan(viewport.width / 2);
      }

      const launcherTrigger = dock.getByRole("button", {
        name: /Mở bảng hỗ trợ trực tuyến/i,
      });
      await expect(launcherTrigger).toBeVisible();
      await launcherTrigger.click();

      const supportDialog = dock.getByRole("dialog", {
        name: /Hỗ trợ khách hàng & Giờ trực/i,
      });
      await expect(supportDialog).toBeVisible();
      await expect(
        supportDialog.getByRole("link", { name: /Gửi Ticket Bảo hành/i })
      ).toBeVisible();
      await expect(
        supportDialog.getByRole("link", { name: /Trung tâm hỗ trợ/i })
      ).toBeVisible();
      await expect(
        supportDialog.getByRole("link", { name: /Xem toàn bộ Cửa hàng/i })
      ).toBeVisible();

      await page.keyboard.press("Escape");
      await expect(supportDialog).toBeHidden();
    }
  });
});

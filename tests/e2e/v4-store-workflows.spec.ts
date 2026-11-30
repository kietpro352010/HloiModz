import { expect, test } from "@playwright/test";

test.describe("v4 Store Workflows — Pricing Mode Filters, Public /free Route & Member Gate", () => {
  test("renders mode filter bar on /store and toggles ?mode=free -> ?mode=paid without runtime errors", async ({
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

    const allBtn = modeGroup.getByRole("button", { name: "Tất cả" });
    const paidBtn = modeGroup.getByRole("button", { name: "Trả phí & Dịch vụ" });
    const serviceBtn = modeGroup.getByRole("button", { name: "Dịch vụ (SLA)" });
    const freeBtn = modeGroup.getByRole("button", { name: "Key Free" });

    await expect(allBtn).toBeVisible();
    await expect(paidBtn).toBeVisible();
    await expect(serviceBtn).toBeVisible();
    await expect(freeBtn).toBeVisible();
    await expect(allBtn).toHaveAttribute("aria-pressed", "true");

    await freeBtn.click();
    await page.waitForURL(
      (url) =>
        url.pathname === "/store" && url.searchParams.get("mode") === "free"
    );
    await expect(freeBtn).toHaveAttribute("aria-pressed", "true");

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

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("serves /free/non-existent-demo publicly without redirecting to /login or throwing runtime errors", async ({
    page,
    request,
  }) => {
    const rawRes = await request.get("/free/non-existent-demo", {
      maxRedirects: 0,
    });
    expect([200, 404]).toContain(rawRes.status());
    expect(rawRes.headers().location ?? "").not.toContain("/login");

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    const pageRes = await page.goto("/free/non-existent-demo", {
      waitUntil: "load",
    });
    const status = pageRes?.status() ?? 0;
    expect([200, 404]).toContain(status);

    await expect(page.getByText("Đang tải dữ liệu...")).toBeHidden({
      timeout: 15_000,
    });

    const currentUrl = new URL(page.url());
    expect(currentUrl.pathname).toBe("/free/non-existent-demo");
    await expect(page.getByRole("heading").first()).toBeVisible();

    const unexpectedConsoleErrors =
      status === 404
        ? consoleErrors.filter((msg) => !msg.includes("status of 404"))
        : consoleErrors;

    expect(unexpectedConsoleErrors).toEqual([]);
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

  test("renders bottom-right Discord, Zalo, and TikTok floating dock on desktop and mobile", async ({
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

      const dock = page.getByTestId("floating-social-dock");
      await expect(dock).toBeVisible();
      await expect(dock.getByRole("link", { name: /Discord/i })).toBeVisible();
      await expect(dock.getByRole("link", { name: /Zalo/i })).toBeVisible();
      await expect(dock.getByRole("link", { name: /TikTok/i })).toBeVisible();

      const box = await dock.boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
        expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
        expect(box.x).toBeGreaterThan(viewport.width / 2);
      }
    }
  });
});

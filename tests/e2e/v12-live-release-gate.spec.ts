import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const SCREENSHOT_DIR = path.resolve(
  "C:/Users/kietp/.gemini/antigravity/brain/3b7ff659-4583-4de3-81e7-10f35ad4dd59/screenshots"
);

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

async function measureVisibleHeaderControls(page: Page) {
  return page.evaluate(() => {
    const header = document.querySelector("header");
    if (!header) return [];
    const candidates = Array.from(
      header.querySelectorAll<HTMLElement>("button, a")
    );
    return candidates
      .filter((el) => {
        if (el.classList.contains("visually-hidden")) return false;
        const style = window.getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") {
          return false;
        }
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      })
      .map((el) => {
        const rect = el.getBoundingClientRect();
        return {
          tag: el.tagName.toLowerCase(),
          label:
            el.getAttribute("aria-label") ||
            el.textContent?.trim() ||
            el.getAttribute("href") ||
            "control",
          left: Math.round(rect.left * 100) / 100,
          right: Math.round(rect.right * 100) / 100,
          width: Math.round(rect.width * 100) / 100,
          height: Math.round(rect.height * 100) / 100,
        };
      });
  });
}

test.describe("HLoi Mods v12.0 — Live msedge Release Gate (HTTP Security, 375px Bounding-Box & 1440px ARIA/A11y)", () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test("1. enforces minimal /api/health, GEO Vary:Host + 24/7 + HLM, API guards, and CSP/XFO/nosniff headers", async ({
    request,
  }) => {
    const healthRes = await request.get("/api/health", { maxRedirects: 0 });
    expect(healthRes.status()).toBe(200);
    expect(healthRes.headers()["cache-control"]).toContain("no-store");
    const healthJson = (await healthRes.json()) as Record<string, unknown>;
    expect(healthJson).toEqual({ status: "ok" });
    expect(healthJson.initialAdminPasswordConfigured).toBeUndefined();
    expect(healthJson.uptimeSeconds).toBeUndefined();
    expect(healthJson.supabaseConfigured).toBeUndefined();

    for (const geoPath of ["/llms.txt", "/llms-full.txt"] as const) {
      const geoRes = await request.get(geoPath, { maxRedirects: 0 });
      expect(geoRes.status()).toBe(200);
      expect(geoRes.headers()["content-type"]).toContain("text/plain");
      expect(geoRes.headers()["vary"] ?? "").toMatch(/host/i);
      const geoBody = await geoRes.text();
      expect(geoBody).toContain("24/7");
      expect(geoBody).toContain("HLM");
    }

    const sitemapRes = await request.get("/sitemap.xml", { maxRedirects: 0 });
    expect(sitemapRes.status()).toBe(200);
    expect(await sitemapRes.text()).toContain("<urlset");

    const robotsRes = await request.get("/robots.txt", { maxRedirects: 0 });
    expect(robotsRes.status()).toBe(200);
    const robotsText = await robotsRes.text();
    expect(robotsText).toContain("Allow: /llms.txt");
    expect(robotsText).toContain("Disallow: /admin");

    const licenseRes = await request.post("/api/v1/license/verify", {
      maxRedirects: 0,
      data: {},
    });
    expect([400, 503]).toContain(licenseRes.status());
    expect(licenseRes.headers()["cache-control"]).toContain("no-store");
    expect(licenseRes.headers()["content-type"]).toContain("application/json");
    const licenseJson = (await licenseRes.json()) as { ok?: boolean };
    expect(licenseJson.ok).toBe(false);

    const webhookRes = await request.post("/api/payments/bank-webhook", {
      maxRedirects: 0,
      data: { transferAmount: 50_000, content: "HLM123456789" },
    });
    expect([401, 503]).toContain(webhookRes.status());

    const storeRes = await request.get("/store", { maxRedirects: 0 });
    expect(storeRes.status()).toBe(200);
    const headers = storeRes.headers();
    expect(headers["content-security-policy"]).toContain("default-src 'self'");
    expect(headers["content-security-policy"]).toContain(
      "frame-ancestors 'none'"
    );
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");

    const httpsForwardedRes = await request.get("/store", {
      maxRedirects: 0,
      headers: { "x-forwarded-proto": "https" },
    });
    expect(httpsForwardedRes.headers()["strict-transport-security"]).toContain(
      "max-age=63072000"
    );
  });

  test("2. guarantees 375x812 header bounding-boxes within [0, 375], mobile menu shortcuts, and non-closing filter dialog", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });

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

    const homeControls = await measureVisibleHeaderControls(page);
    expect(homeControls.length).toBeGreaterThanOrEqual(4);
    for (const ctrl of homeControls) {
      expect(
        ctrl.left,
        `Header control "${ctrl.label}" left (${ctrl.left}) < 0 on /`
      ).toBeGreaterThanOrEqual(0);
      expect(
        ctrl.right,
        `Header control "${ctrl.label}" right (${ctrl.right}) > 375 on /`
      ).toBeLessThanOrEqual(375);
    }

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "v12-home-375.png"),
    });

    await page.getByRole("button", { name: "Mở menu điều hướng" }).click();
    const mobileNav = page.locator("#store-mobile-nav");
    await expect(mobileNav).toBeVisible();
    await expect(
      mobileNav.getByRole("button", { name: /Thông báo hằng ngày/i })
    ).toBeVisible();
    await expect(
      mobileNav.getByRole("button", { name: /Sản phẩm đã lưu/i })
    ).toBeVisible();
    await page.getByRole("button", { name: "Đóng menu điều hướng" }).click();
    await expect(mobileNav).toBeHidden();

    const storeRes = await page.goto("/store", { waitUntil: "load" });
    expect(storeRes?.status()).toBe(200);
    await expect(page.getByText("Đang tải dữ liệu...")).toBeHidden({
      timeout: 15_000,
    });
    // Broadcast modal must NOT auto-open on /store
    await expect(page.locator("dialog[open]")).toHaveCount(0);

    const storeControls = await measureVisibleHeaderControls(page);
    expect(storeControls.length).toBeGreaterThanOrEqual(4);
    for (const ctrl of storeControls) {
      expect(
        ctrl.left,
        `Header control "${ctrl.label}" left (${ctrl.left}) < 0 on /store`
      ).toBeGreaterThanOrEqual(0);
      expect(
        ctrl.right,
        `Header control "${ctrl.label}" right (${ctrl.right}) > 375 on /store`
      ).toBeLessThanOrEqual(375);
    }

    await page.getByRole("button", { name: "Bộ lọc" }).click();
    const filterDialog = page.getByRole("dialog", {
      name: "Bộ lọc sản phẩm di động",
    });
    await expect(filterDialog).toBeVisible();

    const serviceModeBtn = filterDialog.getByRole("button", {
      name: "Dịch vụ theo yêu cầu",
    });
    await serviceModeBtn.click();
    // Dialog MUST remain open after selecting a filter criterion on mobile!
    await expect(filterDialog).toBeVisible();
    await expect(serviceModeBtn).toHaveAttribute("aria-pressed", "true");

    const under100kBtn = filterDialog.getByRole("button", {
      name: "Dưới 100k",
    });
    await under100kBtn.click();
    await expect(filterDialog).toBeVisible();
    await expect(under100kBtn).toHaveAttribute("aria-pressed", "true");

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "v12-store-mobile-375.png"),
    });

    await filterDialog.getByRole("button", { name: "Xem kết quả" }).click();
    await expect(filterDialog).toBeHidden();
    await page.waitForURL(
      (url) =>
        url.pathname === "/store" &&
        url.searchParams.get("mode") === "service" &&
        url.searchParams.get("max_price") === "100000"
    );

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("3. verifies 1440x900 zero nested <a button>, CommandPalette WAI-ARIA + #HLOI jump, labeled auth inputs, and login redirects", async ({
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

    const desktopRoutes = [
      "/",
      "/store",
      "/store?mode=free",
      "/cart",
      "/login",
      "/register",
    ] as const;

    for (const route of desktopRoutes) {
      const res = await page.goto(route, { waitUntil: "load" });
      expect(res?.status()).toBe(200);
      await expect(page.getByText("Đang tải dữ liệu...")).toBeHidden({
        timeout: 15_000,
      });

      if (route === "/") {
        await dismissBroadcastDialogIfOpen(page);
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, "v12-home-1440.png"),
        });
      }

      const nestedButtonsInLinks = await page.evaluate(
        () => document.querySelectorAll("a button").length
      );
      expect(
        nestedButtonsInLinks,
        `Route ${route} has illegal <button> nested inside <a>`
      ).toBe(0);

      if (route === "/login" || route === "/register") {
        const unlabeledInputs = await page.evaluate(() => {
          const inputs = Array.from(
            document.querySelectorAll<HTMLInputElement>("main input")
          ).filter((el) => {
            if (el.type === "hidden") return false;
            const style = window.getComputedStyle(el);
            if (style.display === "none" || style.visibility === "hidden") {
              return false;
            }
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
          });

          return inputs
            .filter((el) => {
              const hasLabelElement = (el.labels?.length ?? 0) > 0;
              const hasAriaLabel = Boolean(
                el.getAttribute("aria-label")?.trim() ||
                  el.getAttribute("aria-labelledby")?.trim()
              );
              return !hasLabelElement && !hasAriaLabel;
            })
            .map((el) => el.id || el.name || el.type);
        });
        expect(
          unlabeledInputs,
          `Unlabeled visible inputs on ${route}`
        ).toEqual([]);
      }
    }

    await page.goto("/store", { waitUntil: "load" });
    await expect(page.getByText("Đang tải dữ liệu...")).toBeHidden({
      timeout: 15_000,
    });

    await page.keyboard.press("Control+k");
    const paletteDialog = page.getByRole("dialog", { name: /Tìm kiếm nhanh/i });
    await expect(paletteDialog).toBeVisible();

    const combobox = paletteDialog.getByRole("combobox");
    await expect(combobox).toBeVisible();
    await expect(combobox).toHaveAttribute("aria-expanded", "true");
    const listboxId = await combobox.getAttribute("aria-controls");
    expect(listboxId).toBeTruthy();
    await expect(paletteDialog.getByRole("listbox")).toBeVisible();

    await combobox.fill("#HLOI-20261204-TEST01");
    const jumpOption = paletteDialog.getByRole("option", {
      name: /Mở hóa đơn HLOI-20261204-TEST01/i,
    });
    await expect(jumpOption).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "v12-command-palette-1440.png"),
    });

    await page.keyboard.press("Escape");
    await expect(paletteDialog).toBeHidden();

    for (const protectedPath of ["/admin", "/deposit", "/orders"] as const) {
      await page.goto(protectedPath, { waitUntil: "load" });
      await page.waitForURL(/\/login\?next=/);
      const redirected = new URL(page.url());
      expect(redirected.pathname).toBe("/login");
      expect(redirected.searchParams.get("next")).toBe(protectedPath);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});

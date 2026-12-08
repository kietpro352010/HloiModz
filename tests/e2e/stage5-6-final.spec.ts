import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR = process.env.PLAYWRIGHT_SCREENSHOT_DIR
  ? path.resolve(process.env.PLAYWRIGHT_SCREENSHOT_DIR)
  : path.resolve(process.cwd(), "test-results", "screenshots");

const SCREENSHOT_TARGETS = [
  { name: "home", route: "/" },
  { name: "store", route: "/store" },
  { name: "cart", route: "/cart" },
  { name: "support", route: "/support" },
  { name: "store-slug", route: "/store/sample-hloi-mod-pro-30d" },
  { name: "deposit", route: "/deposit" },
  { name: "order-invoice", route: "/orders/HLOI-20261128-DEMO01" },
  { name: "admin", route: "/admin" },
] as const;

test.describe("Stage 5 & 6 — Final Acceptance E2E, Render Health, Guards & Responsive Screenshots", () => {
  test("exposes /api/health without auth redirect and enforces callback & cron protections", async ({
    request,
  }) => {
    const healthRes = await request.get("/api/health", { maxRedirects: 0 });
    expect(healthRes.status()).toBe(200);
    const healthJson = (await healthRes.json()) as {
      status?: string;
    };
    expect(healthJson).toEqual({ status: "ok" });

    const badCallback = await request.post("/api/payments/zalopay/callback", {
      maxRedirects: 0,
      data: { data: "{}", mac: "0".repeat(64) },
    });
    expect(badCallback.status()).toBe(200);
    const cbJson = (await badCallback.json()) as { return_code?: number };
    expect(cbJson.return_code).toBe(-1);

    const bankWebhookRes = await request.post("/api/payments/bank-webhook", {
      maxRedirects: 0,
      data: { transferAmount: 50_000, content: "HLOI ABC123" },
    });
    expect([401, 503]).toContain(bankWebhookRes.status());

    const cronRes = await request.get("/api/cron/reconcile-deposits", {
      maxRedirects: 0,
    });
    expect([401, 503]).toContain(cronRes.status());
  });

  test("redirects unauthenticated access on Stage 5/6 member and all 7 admin routes to /login", async ({
    page,
  }) => {
    const protectedRoutes = [
      "/library",
      "/orders",
      "/orders/HLOI-20261128-DEMO01",
      "/tickets",
      "/admin",
      "/admin/products",
      "/admin/coupons",
      "/admin/tickets",
      "/admin/users",
      "/admin/orders",
      "/admin/transactions",
      "/admin/appearance",
      "/admin/settings",
    ];

    for (const targetPath of protectedRoutes) {
      await page.goto(targetPath);
      await page.waitForURL(/\/login\?next=/);
      const url = new URL(page.url());
      expect(url.pathname).toBe("/login");
      expect(url.searchParams.get("next")).toBe(targetPath);
    }
  });

  test("captures 375px and 1440px screenshots for key routes with zero horizontal overflow or runtime errors", async ({
    page,
  }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    for (const vp of [
      { label: "375", width: 375, height: 812 },
      { label: "1440", width: 1440, height: 900 },
    ] as const) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const target of SCREENSHOT_TARGETS) {
        const res = await page.goto(target.route, { waitUntil: "load" });
        const allowedStatuses =
          target.name === "store-slug" &&
          Boolean(process.env.PLAYWRIGHT_SUPABASE_URL?.trim())
            ? [200, 404]
            : [200];
        expect(allowedStatuses).toContain(res?.status());
        await expect(page.getByText("Đang tải dữ liệu...")).toBeHidden({
          timeout: 15_000,
        });
        if (target.route === "/") {
          const broadcastDialog = page.getByTestId("daily-announcement-dialog");
          try {
            await broadcastDialog.waitFor({ state: "visible", timeout: 2_500 });
            await page.getByTestId("daily-announcement-ack").click();
            await expect(broadcastDialog).toBeHidden();
          } catch {
            // Already dismissed in this browser context
          }
        }
        if (target.route === "/store") {
          await expect(
            page.getByRole("form", { name: "Bộ lọc sản phẩm" })
          ).toBeVisible({ timeout: 15_000 });
        }
        await page.waitForTimeout(200);

        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(
          overflow.scrollWidth,
          `${target.route} at ${vp.label}px overflowed horizontally`
        ).toBeLessThanOrEqual(overflow.innerWidth);

        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, `${target.name}-${vp.label}.png`),
          fullPage: true,
        });
      }
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});

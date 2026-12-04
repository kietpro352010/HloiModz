import { expect, test } from "@playwright/test";

const PUBLIC_STOREFRONT_ROUTES = [
  "/",
  "/store",
  "/support",
  "/terms",
  "/privacy",
  "/refund-policy",
] as const;

const VIEWPORTS = [
  { name: "mobile-375", width: 375, height: 812 },
  { name: "desktop-1440", width: 1440, height: 900 },
] as const;

test.describe("Stage 3 — Theme Engine, Music Widget & Public Storefront Pages", () => {
  for (const vp of VIEWPORTS) {
    test(`renders public storefront routes cleanly at ${vp.name} without horizontal overflow or console errors`, async ({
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

      for (const route of PUBLIC_STOREFRONT_ROUTES) {
        const res = await page.goto(route, { waitUntil: "domcontentloaded" });
        expect(res?.status()).toBe(200);

        const metrics = await page.evaluate(() => {
          const doc = document.documentElement;
          const styles = getComputedStyle(doc);
          const audios = Array.from(document.querySelectorAll("audio"));
          return {
            scrollWidth: doc.scrollWidth,
            innerWidth: window.innerWidth,
            bgPrimary: styles.getPropertyValue("--bg-primary").trim(),
            accentPrimary: styles.getPropertyValue("--accent-primary").trim(),
            textPrimary: styles.getPropertyValue("--text-primary").trim(),
            audioCount: audios.length,
            anyAutoplay: audios.some((a) => a.hasAttribute("autoplay")),
            anyPlaying: audios.some((a) => !a.paused),
            anySrcBeforePlay: audios.some((a) => Boolean(a.getAttribute("src"))),
          };
        });

        expect(
          metrics.scrollWidth,
          `${route} at ${vp.name} overflowed horizontally`
        ).toBeLessThanOrEqual(metrics.innerWidth);
        expect(metrics.bgPrimary).toMatch(/^#[0-9A-Fa-f]{6}$/);
        expect(metrics.accentPrimary).toMatch(/^#[0-9A-Fa-f]{6}$/);
        expect(metrics.textPrimary).toMatch(/^#[0-9A-Fa-f]{6}$/);
        expect(metrics.anyAutoplay).toBe(false);
        expect(metrics.anyPlaying).toBe(false);
        expect(metrics.anySrcBeforePlay).toBe(false);
      }

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });
  }

  test("syncs /store filter controls with URL search params", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/store");

    await page.getByLabel("Tìm kiếm License Key").fill("neon");
    await page.getByLabel("Sắp xếp").selectOption("price_asc");
    await page.getByRole("button", { name: "Lọc" }).click();

    await page.waitForURL(
      (url) =>
        url.pathname === "/store" &&
        url.searchParams.get("q") === "neon" &&
        url.searchParams.get("sort") === "price_asc"
    );
    const currentUrl = new URL(page.url());
    expect(currentUrl.pathname).toBe("/store");
    expect(currentUrl.searchParams.get("q")).toBe("neon");
    expect(currentUrl.searchParams.get("sort")).toBe("price_asc");

    await page.getByRole("button", { name: "Đặt lại" }).click();
    await page.waitForURL((url) => url.pathname === "/store" && url.search === "");
    await expect(page.getByLabel("Tìm kiếm License Key")).toHaveValue("");
  });
});

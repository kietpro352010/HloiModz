import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "mobile-375", width: 375, height: 812 },
] as const;

const ROUTES = ["/", "/store", "/support", "/login"] as const;

test.describe("v8.0 Motion, Video Loops, GEO & Landmark Resilience", () => {
  for (const vp of VIEWPORTS) {
    test(`renders key routes with single <main>, zero overflow, and zero console/page errors at ${vp.name}`, async ({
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

      for (const route of ROUTES) {
        const res = await page.goto(route, { waitUntil: "domcontentloaded" });
        expect(res?.status()).toBe(200);

        const metrics = await page.evaluate(() => {
          const doc = document.documentElement;
          const mains = document.querySelectorAll("main");
          return {
            scrollWidth: doc.scrollWidth,
            innerWidth: window.innerWidth,
            mainCount: mains.length,
          };
        });

        expect(metrics.mainCount, `${route} should have 1 <main>`).toBe(1);
        expect(
          metrics.scrollWidth,
          `${route} at ${vp.name} overflowed horizontally`
        ).toBeLessThanOrEqual(metrics.innerWidth);

        if (route === "/store") {
          const hasCollectionJsonLd = await page.evaluate(() =>
            Array.from(
              document.querySelectorAll('script[type="application/ld+json"]')
            ).some((s) => s.textContent?.includes('"CollectionPage"'))
          );
          expect(hasCollectionJsonLd).toBe(true);
        }
      }

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });
  }

  test("serves /llms-full.txt, /opengraph-image PNG, and /videos MP4 assets cleanly", async ({
    request,
  }) => {
    const llmsRes = await request.get("/llms-full.txt");
    expect(llmsRes.status()).toBe(200);
    expect(llmsRes.headers()["content-type"]).toContain("text/plain");
    const llmsBody = await llmsRes.text();
    expect(llmsBody).toContain("Full AI Catalog");

    const ogRes = await request.get("/opengraph-image");
    expect(ogRes.status()).toBe(200);
    expect(ogRes.headers()["content-type"]).toContain("image/png");
    expect((await ogRes.body()).byteLength).toBeGreaterThan(1000);

    const videoRes = await request.get("/videos/hero-workflow-loop.mp4");
    expect(videoRes.status()).toBe(200);
    expect((await videoRes.body()).byteLength).toBeGreaterThan(1000);
  });

  test("respects prefers-reduced-motion: reduce and supports CommandPalette keyboard navigation", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });

    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/", { waitUntil: "load" });
    await expect(page.getByText("Đang tải dữ liệu...")).toBeHidden({
      timeout: 15_000,
    });
    const broadcastDialog = page.getByTestId("daily-announcement-dialog");
    try {
      await broadcastDialog.waitFor({ state: "visible", timeout: 3_000 });
      await page.getByTestId("daily-announcement-ack").click();
      await expect(broadcastDialog).toBeHidden();
    } catch {
      // Already dismissed or disabled
    }
    const particleAttrs = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="neon-particles"]');
      return el ? el.getAttribute("data-reduced-motion") : null;
    });
    if (particleAttrs !== null) {
      expect(particleAttrs).toBe("true");
    }

    await page.getByRole("button", { name: "Xem video" }).click();
    const videoPanel = page.getByTestId("hero-workflow-video-panel");
    await expect(videoPanel).toBeVisible();
    const videoEl = videoPanel.locator("video");
    await expect(videoEl).toHaveCount(1);
    await expect(videoEl).toHaveJSProperty("paused", true);
    await expect(videoEl).toHaveJSProperty("controls", true);

    await page.getByRole("button", { name: "Tìm kiếm nhanh (Ctrl+K)" }).click();
    const dialog = page.getByRole("dialog", { name: /Tìm kiếm nhanh/i });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    expect(consoleErrors).toEqual([]);
  });
});

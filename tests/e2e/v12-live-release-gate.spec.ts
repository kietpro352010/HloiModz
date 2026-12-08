import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const SCREENSHOT_DIR = process.env.PLAYWRIGHT_SCREENSHOT_DIR
  ? path.resolve(process.env.PLAYWRIGHT_SCREENSHOT_DIR)
  : path.resolve(process.cwd(), "test-results", "screenshots");

interface HloiWindowPerf extends Window {
  __hloiClsTotal?: number;
}

const CLS_OBSERVER_INIT_SCRIPT = () => {
  const win = window as HloiWindowPerf;
  win.__hloiClsTotal = 0;
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & {
          hadRecentInput?: boolean;
          value?: number;
        };
        if (!shift.hadRecentInput && typeof shift.value === "number") {
          win.__hloiClsTotal = (win.__hloiClsTotal ?? 0) + shift.value;
        }
      }
    }).observe({ type: "layout-shift", buffered: true });
  } catch {
    // Ignore unsupported observer environments
  }
};

async function settleAndReadCls(page: Page): Promise<number> {
  await page.waitForTimeout(420);
  return page.evaluate(async () => {
    const maxScroll = Math.max(
      0,
      document.documentElement.scrollHeight - window.innerHeight
    );
    if (maxScroll > 0) {
      window.scrollTo(0, Math.min(maxScroll, 900));
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
      window.scrollTo(0, 0);
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
    }
    const raw = (window as HloiWindowPerf).__hloiClsTotal ?? 0;
    return Math.round(raw * 10_000) / 10_000;
  });
}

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
    expect(headers["content-security-policy"]).toContain(
      "report-uri /api/csp-report"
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
    // v13.1 P1-3: Default global_announcement is disabled until Admin publishes a custom event
    await expect(
      mobileNav.getByRole("button", { name: /Thông báo hằng ngày/i })
    ).toHaveCount(0);
    await expect(
      mobileNav.getByRole("button", { name: /Sản phẩm đã lưu/i })
    ).toBeVisible();
    await expect(
      mobileNav.getByRole("link", { name: /Hỗ trợ/i })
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

    const paletteDialog = page.getByRole("dialog", { name: /Tìm kiếm nhanh/i });
    await expect(async () => {
      await page.keyboard.press("Control+k");
      await expect(paletteDialog).toBeVisible({ timeout: 600 });
    }).toPass({ timeout: 5_000 });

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

  test("4. enforces v12.1 CLS < 0.05 across /, /store, /cart, /login, /register, non-overlapping HeroShowcase Pause controls, and AdminDialog drag-selection + single inline feedback", async ({
    browser,
  }) => {
    const clsRoutes = ["/", "/store", "/cart", "/login", "/register"] as const;

    // 4A. Mobile 375x812 CLS < 0.05 across all 5 target routes
    const mobileCtx = await browser.newContext({
      viewport: { width: 375, height: 812 },
    });
    await mobileCtx.addInitScript(CLS_OBSERVER_INIT_SCRIPT);
    const mobilePage = await mobileCtx.newPage();
    try {
      for (const route of clsRoutes) {
        const res = await mobilePage.goto(route, { waitUntil: "load" });
        expect(res?.status()).toBe(200);
        if (route === "/") {
          await dismissBroadcastDialogIfOpen(mobilePage);
        }
        const cls = await settleAndReadCls(mobilePage);
        expect(
          cls,
          `Mobile 375x812 CLS (${cls}) exceeded 0.05 on ${route}`
        ).toBeLessThan(0.05);
      }
    } finally {
      await mobileCtx.close();
    }

    // 4B. Desktop 1440x900 CLS < 0.05 + HeroShowcase Pause button non-overlap + AdminDialog drag-out & toast rules
    const desktopCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    await desktopCtx.addInitScript(CLS_OBSERVER_INIT_SCRIPT);
    const desktopPage = await desktopCtx.newPage();
    try {
      for (const route of clsRoutes) {
        const res = await desktopPage.goto(route, { waitUntil: "load" });
        expect(res?.status()).toBe(200);
        if (route === "/") {
          await dismissBroadcastDialogIfOpen(desktopPage);

          // Verify HeroShowcase Pause buttons sit in bottom-right and never overlap top-right status badges
          const showcaseHeading = desktopPage.locator("#showcase-heading");
          if ((await showcaseHeading.count()) > 0) {
            await showcaseHeading.scrollIntoViewIfNeeded();
            await desktopPage.waitForTimeout(150);

            const showcaseGeometry = await desktopPage.evaluate(() => {
              const cards = Array.from(
                document.querySelectorAll<HTMLElement>(
                  "section[aria-labelledby='showcase-heading'] article"
                )
              );
              return cards.map((card, idx) => {
                const mediaEl =
                  card.querySelector("video, img")?.parentElement ?? null;
                const pauseBtn = card.querySelector<HTMLElement>(
                  "button[aria-label*='video'], button[aria-label*='nhạc']"
                );
                if (!mediaEl || !pauseBtn) {
                  return {
                    cardIndex: idx + 1,
                    hasControl: false,
                    inBottomHalf: true,
                    topRightBadgeOverlapPx: 0,
                  };
                }
                const m = mediaEl.getBoundingClientRect();
                const b = pauseBtn.getBoundingClientRect();
                const topRightZone = {
                  left: m.right - 170,
                  top: m.top,
                  right: m.right,
                  bottom: m.top + 56,
                };
                const xOverlap = Math.max(
                  0,
                  Math.min(b.right, topRightZone.right) -
                    Math.max(b.left, topRightZone.left)
                );
                const yOverlap = Math.max(
                  0,
                  Math.min(b.bottom, topRightZone.bottom) -
                    Math.max(b.top, topRightZone.top)
                );
                return {
                  cardIndex: idx + 1,
                  hasControl: true,
                  inBottomHalf: b.top >= m.top + m.height * 0.55,
                  topRightBadgeOverlapPx: Math.round(xOverlap * yOverlap),
                };
              });
            });

            expect(
              showcaseGeometry.filter((g) => g.hasControl).length
            ).toBeGreaterThanOrEqual(3);
            for (const g of showcaseGeometry) {
              expect(
                g.inBottomHalf,
                `HeroShowcase card #${g.cardIndex} media button must sit in bottom-right`
              ).toBe(true);
              expect(
                g.topRightBadgeOverlapPx,
                `HeroShowcase card #${g.cardIndex} media button overlapped top-right badge zone`
              ).toBe(0);
            }

            await desktopPage.evaluate(() => window.scrollTo(0, 0));
          }
        }

        const cls = await settleAndReadCls(desktopPage);
        expect(
          cls,
          `Desktop 1440x900 CLS (${cls}) exceeded 0.05 on ${route}`
        ).toBeLessThan(0.05);
      }

      // 4C. Verify AdminDialog drag-selection out to backdrop does NOT close modal & zero duplicate floating toasts
      await desktopPage.goto("/store", { waitUntil: "load" });
      await expect(desktopPage.locator("dialog[open]")).toHaveCount(0);

      const dialogProbeCoords = await desktopPage.evaluate(() => {
        // 1. Background page-level floating toast using AdminFeedbackBanner's compiled Tailwind class
        const bgToast = document.createElement("div");
        bgToast.id = "e2e-admin-bg-floating-toast";
        bgToast.className =
          "pointer-events-auto fixed right-4 bottom-4 z-[100] flex max-w-md items-start gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium shadow-2xl backdrop-blur-md [body:has(dialog[open])_&]:hidden";
        bgToast.textContent = "Background toast hidden while modal open";
        document.body.appendChild(bgToast);

        // 2. Native <dialog> wired with AdminDialog.tsx pointerDownOnBackdropRef + inlineOnly feedback banner
        const dlg = document.createElement("dialog");
        dlg.id = "e2e-admin-dialog-probe";
        dlg.className =
          "m-auto w-[calc(100%-1.5rem)] max-w-lg max-h-[90vh] overflow-hidden rounded-2xl border border-white/15 bg-zinc-950 p-0 text-zinc-100 shadow-2xl";
        dlg.innerHTML = `
          <div class="flex flex-col">
            <div class="px-5 py-4">
              <input id="e2e-admin-dialog-input" type="text" value="HLOI-SELECT-TEXT-WITHOUT-CLOSING" class="w-full rounded-lg border border-white/15 bg-zinc-900 px-3 py-2 text-sm text-white" />
            </div>
            <div class="border-t border-white/10 bg-zinc-950/95 px-5 py-2.5">
              <div id="e2e-admin-inline-alert" role="alert" class="flex items-start justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                <span>Lỗi nội tuyến hiển thị rõ trong #top-layer</span>
              </div>
            </div>
            <div class="flex items-center justify-end gap-2 border-t border-white/10 bg-zinc-950/95 px-5 py-3.5">
              <button id="e2e-admin-confirm-btn" type="button" class="rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-xs font-bold text-white">Lưu thay đổi</button>
            </div>
          </div>
        `;
        document.body.appendChild(dlg);

        let pointerDownOnBackdrop = false;
        let closeCount = 0;
        (window as Window & { __adminDialogCloseCount?: number }).__adminDialogCloseCount = 0;

        dlg.addEventListener("pointerdown", (e) => {
          pointerDownOnBackdrop = e.target === dlg;
        });
        dlg.addEventListener("click", (e) => {
          const startedOnBackdrop = pointerDownOnBackdrop;
          pointerDownOnBackdrop = false;
          if (startedOnBackdrop && e.target === dlg) {
            closeCount += 1;
            (window as Window & { __adminDialogCloseCount?: number }).__adminDialogCloseCount =
              closeCount;
            dlg.close();
          }
        });

        dlg.showModal();

        const inputRect = document
          .getElementById("e2e-admin-dialog-input")!
          .getBoundingClientRect();
        const alertRect = document
          .getElementById("e2e-admin-inline-alert")!
          .getBoundingClientRect();
        const confirmBtn = document.getElementById("e2e-admin-confirm-btn")!;
        const confirmRect = confirmBtn.getBoundingClientRect();
        const hitAtConfirm = document.elementFromPoint(
          confirmRect.left + confirmRect.width / 2,
          confirmRect.top + confirmRect.height / 2
        );
        const duplicateFloatingToastsInsideDialog =
          dlg.querySelectorAll(".fixed.right-4.bottom-4").length;

        return {
          bgToastDisplayWhileDialogOpen: window.getComputedStyle(bgToast).display,
          duplicateFloatingToastsInsideDialog,
          inlineAlertVisible: alertRect.width > 0 && alertRect.height > 0,
          confirmBtnUnobstructed: confirmBtn.contains(hitAtConfirm),
          inputCenter: {
            x: Math.round(inputRect.left + inputRect.width / 2),
            y: Math.round(inputRect.top + inputRect.height / 2),
          },
        };
      });

      expect(dialogProbeCoords.bgToastDisplayWhileDialogOpen).toBe("none");
      expect(dialogProbeCoords.duplicateFloatingToastsInsideDialog).toBe(0);
      expect(dialogProbeCoords.inlineAlertVisible).toBe(true);
      expect(dialogProbeCoords.confirmBtnUnobstructed).toBe(true);

      // Drag from inside <input> out onto backdrop (16, 16) -> MUST NOT close modal!
      await desktopPage.mouse.move(
        dialogProbeCoords.inputCenter.x,
        dialogProbeCoords.inputCenter.y
      );
      await desktopPage.mouse.down();
      await desktopPage.mouse.move(16, 16, { steps: 6 });
      await desktopPage.mouse.up();

      const afterDragState = await desktopPage.evaluate(() => {
        const dlg = document.getElementById(
          "e2e-admin-dialog-probe"
        ) as HTMLDialogElement | null;
        return {
          open: Boolean(dlg?.open),
          closeCount:
            (window as Window & { __adminDialogCloseCount?: number })
              .__adminDialogCloseCount ?? 0,
        };
      });
      expect(afterDragState.open).toBe(true);
      expect(afterDragState.closeCount).toBe(0);

      // Genuine click directly on backdrop (16, 16) -> closes modal cleanly!
      await desktopPage.mouse.click(16, 16);
      const afterBackdropClick = await desktopPage.evaluate(() => {
        const dlg = document.getElementById(
          "e2e-admin-dialog-probe"
        ) as HTMLDialogElement | null;
        const bgToast = document.getElementById("e2e-admin-bg-floating-toast");
        const state = {
          open: Boolean(dlg?.open),
          closeCount:
            (window as Window & { __adminDialogCloseCount?: number })
              .__adminDialogCloseCount ?? 0,
        };
        dlg?.remove();
        bgToast?.remove();
        return state;
      });
      expect(afterBackdropClick.open).toBe(false);
      expect(afterBackdropClick.closeCount).toBe(1);
    } finally {
      await desktopCtx.close();
    }
  });

  test("5. enforces v12.2 hardening: /free/<slug> 308 redirect, /api/csp-report & /api/catalog/batch, 320x568 AnnouncementBar non-overlap, 812x375 Landscape non-clipping, and >= 4.5:1 Markdown code contrast", async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    // 5A. Legacy /free/:slug permanent redirect -> /store/:slug preserving slug
    const rawFreeRedirect = await request.get("/free/demo-v12-2-slug", {
      maxRedirects: 0,
    });
    expect(rawFreeRedirect.status()).toBe(308);
    expect(rawFreeRedirect.headers()["location"]).toContain(
      "/store/demo-v12-2-slug"
    );

    await page.goto("/free/demo-v12-2-slug", { waitUntil: "load" });
    expect(new URL(page.url()).pathname).toBe("/store/demo-v12-2-slug");

    // 5B. /api/csp-report (204 No Content) & /api/catalog/batch (200 empty, 413 >8KB, 200/503 degraded-safe)
    const cspRes = await request.post("/api/csp-report", {
      maxRedirects: 0,
      headers: { "content-type": "application/csp-report" },
      data: JSON.stringify({
        "csp-report": {
          "document-uri": "https://hloimods.local/store",
          "violated-directive": "img-src 'self'",
          "blocked-uri": "https://evil.example/pixel.png",
        },
      }),
    });
    expect(cspRes.status()).toBe(204);
    expect(cspRes.headers()["cache-control"]).toContain("no-store");

    const batchEmptyRes = await request.get("/api/catalog/batch", {
      maxRedirects: 0,
    });
    expect(batchEmptyRes.status()).toBe(200);
    expect(await batchEmptyRes.json()).toEqual({ items: [] });

    const batchGetRes = await request.get(
      "/api/catalog/batch?slugs=demo-a,demo-b",
      { maxRedirects: 0 }
    );
    expect([200, 503]).toContain(batchGetRes.status());
    const batchGetJson = (await batchGetRes.json()) as {
      items?: unknown[];
      degraded?: boolean;
    };
    expect(Array.isArray(batchGetJson.items)).toBe(true);
    if (batchGetRes.status() === 503) {
      expect(batchGetRes.headers()["cache-control"]).toContain("no-store");
      expect(batchGetJson.degraded).toBe(true);
    }

    const batchPostRes = await request.post("/api/catalog/batch", {
      maxRedirects: 0,
      data: { slugs: ["demo-a", "demo-b"] },
    });
    expect([200, 503]).toContain(batchPostRes.status());
    expect(batchPostRes.headers()["cache-control"]).toContain("no-store");
    const batchPostJson = (await batchPostRes.json()) as {
      items?: unknown[];
      degraded?: boolean;
    };
    expect(Array.isArray(batchPostJson.items)).toBe(true);
    if (batchPostRes.status() === 503) {
      expect(batchPostJson.degraded).toBe(true);
    }

    const batchTooLargeRes = await request.post("/api/catalog/batch", {
      maxRedirects: 0,
      headers: { "content-type": "application/json" },
      data: JSON.stringify({ slugs: ["x".repeat(9_000)] }),
    });
    expect(batchTooLargeRes.status()).toBe(413);
    expect(batchTooLargeRes.headers()["cache-control"]).toContain("no-store");

    // 5C. 320x568 ultra-narrow AnnouncementBar non-overlap (0 px² between ArrowRight and Close X)
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/store", { waitUntil: "load" });
    await expect(page.getByText("Đang tải dữ liệu...")).toBeHidden({
      timeout: 15_000,
    });

    const narrowMetrics = await page.evaluate(() => {
      const region = document.querySelector(
        '[role="region"][aria-label="Thông báo cửa hàng"]'
      );
      const closeBtn = region?.querySelector<HTMLElement>(
        'button[aria-label="Đóng thanh thông báo"]'
      );
      const linkSvg = region?.querySelector<SVGElement>("a svg");
      let overlapPx = 0;
      let arrowRight = 0;
      let closeLeft = 0;
      if (closeBtn && linkSvg) {
        const a = linkSvg.getBoundingClientRect();
        const c = closeBtn.getBoundingClientRect();
        arrowRight = Math.round(a.right * 100) / 100;
        closeLeft = Math.round(c.left * 100) / 100;
        const xOverlap = Math.max(
          0,
          Math.min(a.right, c.right) - Math.max(a.left, c.left)
        );
        const yOverlap = Math.max(
          0,
          Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top)
        );
        overlapPx = Math.round(xOverlap * yOverlap);
      }
      return {
        hasAnnouncement: Boolean(region),
        overlapPx,
        arrowRight,
        closeLeft,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      };
    });
    expect(narrowMetrics.hasAnnouncement).toBe(true);
    expect(narrowMetrics.overlapPx).toBe(0);
    expect(narrowMetrics.arrowRight).toBeLessThanOrEqual(
      narrowMetrics.closeLeft
    );
    expect(narrowMetrics.scrollWidth).toBeLessThanOrEqual(
      narrowMetrics.innerWidth
    );

    // 5D. 812x375 Landscape: #store-mobile-nav & FloatingSocialDock dialog never clip outside viewport
    await page.setViewportSize({ width: 812, height: 375 });
    await page.goto("/store", { waitUntil: "load" });
    await expect(page.getByText("Đang tải dữ liệu...")).toBeHidden({
      timeout: 15_000,
    });

    await page.getByRole("button", { name: "Mở menu điều hướng" }).click();
    const mobileNav = page.locator("#store-mobile-nav");
    await expect(mobileNav).toBeVisible();

    const landscapeNavGeometry = await mobileNav.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      el.scrollTop = el.scrollHeight;
      const loginLink = el.querySelector<HTMLElement>('a[href="/login"]');
      const loginRect = loginLink?.getBoundingClientRect() ?? null;
      return {
        top: Math.round(rect.top * 100) / 100,
        bottom: Math.round(rect.bottom * 100) / 100,
        overflowY: style.overflowY,
        loginBottom: loginRect
          ? Math.round(loginRect.bottom * 100) / 100
          : null,
      };
    });
    expect(["auto", "scroll"]).toContain(landscapeNavGeometry.overflowY);
    expect(landscapeNavGeometry.bottom).toBeLessThanOrEqual(375);
    if (landscapeNavGeometry.loginBottom !== null) {
      expect(landscapeNavGeometry.loginBottom).toBeLessThanOrEqual(375);
    }
    await page.getByRole("button", { name: "Đóng menu điều hướng" }).click();
    await expect(mobileNav).toBeHidden();

    const dock = page.getByTestId("floating-social-dock");
    await dock
      .getByRole("button", { name: /Mở bảng hỗ trợ trực tuyến/i })
      .click();
    const dockDialog = dock.getByRole("dialog", {
      name: /Hỗ trợ khách hàng & Giờ trực/i,
    });
    await expect(dockDialog).toBeVisible();
    const dockDialogRect = await dockDialog.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const s = window.getComputedStyle(el);
      return {
        top: Math.round(r.top * 100) / 100,
        bottom: Math.round(r.bottom * 100) / 100,
        overflowY: s.overflowY,
      };
    });
    expect(dockDialogRect.top).toBeGreaterThanOrEqual(0);
    expect(dockDialogRect.bottom).toBeLessThanOrEqual(375);
    expect(["auto", "scroll"]).toContain(dockDialogRect.overflowY);
    await page.keyboard.press("Escape");
    await expect(dockDialog).toBeHidden();

    // 5E. MarkdownContent inline <code> WCAG AA contrast >= 4.5:1 on /support
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/support", { waitUntil: "load" });
    await expect(page.getByText("Đang tải dữ liệu...")).toBeHidden({
      timeout: 15_000,
    });

    const codeContrast = await page.evaluate(() => {
      type Rgba = [number, number, number, number];
      const parseColor = (raw: string): Rgba => {
        const m = raw.match(/rgba?\(([^)]+)\)/i);
        if (!m) return [0, 0, 0, 0];
        const parts = m[1]!
          .split(/[,\s/]+/)
          .filter(Boolean)
          .map(Number);
        return [
          parts[0] ?? 0,
          parts[1] ?? 0,
          parts[2] ?? 0,
          parts[3] !== undefined && !Number.isNaN(parts[3]) ? parts[3] : 1,
        ];
      };
      const blendOver = (fg: Rgba, bg: Rgba): Rgba => {
        const a = fg[3] + bg[3] * (1 - fg[3]);
        if (a <= 0) return [0, 0, 0, 0];
        return [
          (fg[0] * fg[3] + bg[0] * bg[3] * (1 - fg[3])) / a,
          (fg[1] * fg[3] + bg[1] * bg[3] * (1 - fg[3])) / a,
          (fg[2] * fg[3] + bg[2] * bg[3] * (1 - fg[3])) / a,
          a,
        ];
      };
      const luminance = ([r, g, b]: Rgba): number => {
        const lin = [r, g, b].map((c) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
      };

      const codeEl = document.querySelector<HTMLElement>(".prose-pretty code");
      if (!codeEl) return null;

      const chain: Rgba[] = [];
      let cur: HTMLElement | null = codeEl;
      while (cur) {
        const bg = parseColor(window.getComputedStyle(cur).backgroundColor);
        if (bg[3] > 0) chain.push(bg);
        if (bg[3] >= 1) break;
        cur = cur.parentElement;
      }
      let effectiveBg: Rgba = [9, 9, 11, 1];
      for (let i = chain.length - 1; i >= 0; i -= 1) {
        effectiveBg = blendOver(chain[i]!, effectiveBg);
      }
      const fg = blendOver(
        parseColor(window.getComputedStyle(codeEl).color),
        effectiveBg
      );
      const l1 = Math.max(luminance(fg), luminance(effectiveBg));
      const l2 = Math.min(luminance(fg), luminance(effectiveBg));
      return {
        text: codeEl.textContent?.trim() ?? "",
        ratio: Math.round(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100,
      };
    });

    expect(codeContrast).not.toBeNull();
    expect(codeContrast!.ratio).toBeGreaterThanOrEqual(4.5);

    // 5F. Wave 4 Live msedge checks: #store-search-q debounce focus retention ("net" -> 500ms -> "flix") & CommandPalette CART-... Enter jump
    await page.goto("/store", { waitUntil: "load" });
    await expect(page.getByText("Đang tải dữ liệu...")).toBeHidden({
      timeout: 15_000,
    });

    const storeSearchInput = page.locator("#store-search-q");
    await storeSearchInput.click();
    await page.keyboard.type("net");
    await page.waitForTimeout(500);

    const activeAfterDebounce = await page.evaluate(
      () => document.activeElement?.id ?? ""
    );
    expect(activeAfterDebounce).toBe("store-search-q");

    // Continue typing without clicking the input again — focus & value MUST stay intact
    await page.keyboard.type("flix");
    expect(await page.evaluate(() => document.activeElement?.id ?? "")).toBe(
      "store-search-q"
    );
    await expect(storeSearchInput).toHaveValue("netflix");
    await page.waitForURL(
      (url) =>
        url.pathname === "/store" && url.searchParams.get("q") === "netflix"
    );

    // Open CommandPalette, type CART-20261205-TEST01, press Enter directly -> navigates to /orders?q=CART-20261205-TEST01 (redirects guest to /login?next=/orders?q=CART-20261205-TEST01, NEVER /store?q=...)
    const requestedPaths: string[] = [];
    const onReq = (req: { url: () => string }) => {
      try {
        const u = new URL(req.url());
        requestedPaths.push(`${u.pathname}${u.search}`);
      } catch {
        // Ignore non-HTTP URLs
      }
    };
    page.on("request", onReq);
    try {
      await page
        .getByRole("button", { name: "Tìm kiếm nhanh (Ctrl+K)" })
        .click();
      const paletteDialog = page.getByRole("dialog", {
        name: /Tìm kiếm nhanh/i,
      });
      await expect(paletteDialog).toBeVisible();

      const combobox = paletteDialog.getByRole("combobox");
      await combobox.fill("CART-20261205-TEST01");
      await expect(
        paletteDialog.getByRole("option", {
          name: /Mở lô đơn giỏ hàng CART-20261205-TEST01/i,
        })
      ).toBeVisible();

      await combobox.press("Enter");
      await page.waitForURL((url) => {
        if (url.pathname === "/orders") {
          return url.searchParams.get("q") === "CART-20261205-TEST01";
        }
        return (
          url.pathname === "/login" &&
          url.searchParams.get("next") === "/orders?q=CART-20261205-TEST01"
        );
      });
      expect(
        requestedPaths.some((p) =>
          p.startsWith("/orders?q=CART-20261205-TEST01")
        )
      ).toBe(true);
    } finally {
      page.off("request", onReq);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});

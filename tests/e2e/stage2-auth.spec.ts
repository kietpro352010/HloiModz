import { expect, test } from "@playwright/test";

test.describe("Stage 2 — Auth Routes, Proxy Gating & System Pages", () => {
  test("redirects unauthenticated visitors on protected routes to /login?next=...", async ({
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
      "/transactions",
      "/orders",
      "/admin",
    ]) {
      await page.goto(protectedPath);
      await page.waitForURL(/\/login\?next=/);
      const url = new URL(page.url());
      expect(url.pathname).toBe("/login");
      expect(url.searchParams.get("next")).toBe(protectedPath);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("renders /login, /register, /forgot-password, /reset-password and 404 without errors", async ({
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

    await page.goto("/login");
    await expect(
      page.getByRole("heading", { name: "Đăng nhập tài khoản" })
    ).toBeVisible();
    await expect(page.getByTestId("turnstile-unconfigured")).toContainText(
      "Chưa cấu hình Cloudflare Turnstile"
    );
    await expect(page.getByTestId("supabase-unconfigured")).toContainText(
      "Chưa cấu hình Supabase Auth"
    );

    // Client Zod validation on invalid username
    await page.getByLabel("Tên đăng nhập").fill("!!invalid");
    await page.getByLabel("Mật khẩu").fill("secret123");
    await page.getByRole("button", { name: "Đăng nhập" }).click();
    await expect(
      page.getByText(
        "Tên đăng nhập chỉ gồm chữ thường, số và dấu gạch dưới (a-z, 0-9, _)."
      )
    ).toBeVisible();

    await page.goto("/register");
    await expect(
      page.getByRole("heading", { name: "Tạo tài khoản mới" })
    ).toBeVisible();

    await page.goto("/forgot-password");
    await expect(
      page.getByRole("heading", { name: "Quên mật khẩu" })
    ).toBeVisible();

    await page.goto("/reset-password");
    await expect(
      page.getByRole("heading", { name: "Đặt lại mật khẩu" })
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);

    const notFoundRes = await page.goto("/route-khong-ton-tai-stage2");
    expect(notFoundRes?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: "Trang này không tồn tại" })
    ).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test("bypasses proxy login redirect for ZaloPay callback and Cron reconcile endpoints", async ({
    request,
  }) => {
    const callbackRes = await request.post("/api/payments/zalopay/callback", {
      maxRedirects: 0,
      data: {},
    });
    expect(callbackRes.status()).not.toBe(307);
    expect(callbackRes.headers().location).toBeUndefined();

    const cronRes = await request.get("/api/cron/reconcile-deposits", {
      maxRedirects: 0,
    });
    expect(cronRes.status()).not.toBe(307);
    expect(cronRes.headers().location).toBeUndefined();
  });
});

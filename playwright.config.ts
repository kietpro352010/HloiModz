import { defineConfig } from "@playwright/test";

const E2E_PORT = process.env.PLAYWRIGHT_PORT ?? "3120";
const BASE_URL = `http://127.0.0.1:${E2E_PORT}`;
const E2E_CHANNEL =
  process.env.PLAYWRIGHT_CHANNEL?.trim() ||
  (process.platform === "win32" ? "msedge" : undefined);

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: BASE_URL,
    ...(E2E_CHANNEL ? { channel: E2E_CHANNEL } : {}),
    headless: true,
    trace: "on-first-retry",
  },
  webServer: {
    command: "node index.js",
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...process.env,
      PORT: E2E_PORT,
      HOSTNAME: "127.0.0.1",
      NODE_ENV: "production",
      NEXT_PUBLIC_SUPABASE_URL: process.env.PLAYWRIGHT_SUPABASE_URL ?? "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY:
        process.env.PLAYWRIGHT_SUPABASE_ANON_KEY ?? "",
      SUPABASE_SERVICE_ROLE_KEY:
        process.env.PLAYWRIGHT_SUPABASE_SERVICE_ROLE_KEY ?? "",
    },
  },
});

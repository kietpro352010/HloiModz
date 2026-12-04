import { defineConfig } from "@playwright/test";

const E2E_PORT = process.env.PLAYWRIGHT_PORT ?? "3120";
const BASE_URL = `http://127.0.0.1:${E2E_PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: BASE_URL,
    channel: "msedge",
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
    },
  },
});

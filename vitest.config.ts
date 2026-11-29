import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    testTimeout: 25_000,
    hookTimeout: 25_000,
    include: [
      "src/**/*.test.ts",
      "src/**/*.test.tsx",
      "supabase/tests/**/*.test.ts",
    ],
  },
});

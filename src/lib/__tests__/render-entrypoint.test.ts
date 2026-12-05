import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getPublicSupabaseEnv,
  hasSupabaseAuthCookie,
  normalizeSupabaseKey,
  normalizeSupabaseUrl,
} from "@/lib/supabase/url";
import { proxy } from "@/proxy";

const require = createRequire(import.meta.url);
const ROOT = process.cwd();

interface RenderEntrypointModule {
  resolveRenderRuntimeConfig: (
    env?: Record<string, string | undefined>,
    rootDir?: string
  ) => {
    port: string;
    host: string;
    nextBin: string;
    buildIdPath: string;
    needsBuild: boolean;
  };
}

describe("Render root entrypoint (index.js) & Supabase URL Resilience", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("declares main: index.js in package.json and ships index.js at repository root", () => {
    const pkgRaw = fs.readFileSync(path.join(ROOT, "package.json"), "utf8");
    const pkg = JSON.parse(pkgRaw) as {
      main?: string;
      scripts?: Record<string, string>;
    };

    expect(pkg.main).toBe("index.js");
    expect(pkg.scripts?.start).toBe("node --max-old-space-size=384 index.js");
    expect(pkg.scripts?.typecheck).toBe("next typegen && tsc --noEmit");
    expect(fs.existsSync(path.join(ROOT, "index.js"))).toBe(true);

    const rootLayoutSrc = fs.readFileSync(
      path.join(ROOT, "src", "app", "layout.tsx"),
      "utf8"
    );
    expect(rootLayoutSrc).not.toMatch(/\bLayoutProps\s*</);
  });

  it("resolves Render defaults (PORT=10000, HOSTNAME=0.0.0.0) and custom env overrides", () => {
    const { resolveRenderRuntimeConfig } = require(
      path.join(ROOT, "index.js")
    ) as RenderEntrypointModule;

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "hloi-render-"));
    try {
      const defaults = resolveRenderRuntimeConfig({}, tempDir);
      expect(defaults.port).toBe("10000");
      expect(defaults.host).toBe("0.0.0.0");
      expect(defaults.needsBuild).toBe(true);
      expect(defaults.nextBin).toBe(
        path.join(tempDir, "node_modules", "next", "dist", "bin", "next")
      );

      const invalidPort = resolveRenderRuntimeConfig(
        { PORT: "not-a-port", HOSTNAME: "  " },
        tempDir
      );
      expect(invalidPort.port).toBe("10000");
      expect(invalidPort.host).toBe("0.0.0.0");

      fs.mkdirSync(path.join(tempDir, ".next"), { recursive: true });
      fs.writeFileSync(path.join(tempDir, ".next", "BUILD_ID"), "build-123");

      const custom = resolveRenderRuntimeConfig(
        { PORT: "8080", HOSTNAME: "127.0.0.1" },
        tempDir
      );
      expect(custom.port).toBe("8080");
      expect(custom.host).toBe("127.0.0.1");
      expect(custom.needsBuild).toBe(false);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("sanitizes NEXT_PUBLIC_SUPABASE_URL safely and never crashes on invalid strings", () => {
    expect(normalizeSupabaseUrl("https://myproj.supabase.co/")).toBe(
      "https://myproj.supabase.co"
    );
    expect(normalizeSupabaseUrl('"https://myproj.supabase.co/rest/v1"')).toBe(
      "https://myproj.supabase.co"
    );
    expect(normalizeSupabaseUrl("myproj.supabase.co")).toBe(
      "https://myproj.supabase.co"
    );
    expect(normalizeSupabaseUrl("http://localhost:54321")).toBe(
      "http://localhost:54321"
    );

    expect(normalizeSupabaseUrl("")).toBeNull();
    expect(normalizeSupabaseUrl("not-a-url")).toBeNull();
    expect(normalizeSupabaseUrl("abcdefghijklm")).toBeNull();
    expect(normalizeSupabaseUrl("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc")).toBeNull();
    expect(normalizeSupabaseUrl("sb_publishable_123456")).toBeNull();
    expect(normalizeSupabaseUrl("ftp://invalid.supabase.co")).toBeNull();

    expect(normalizeSupabaseKey(' "anon-key-123" ')).toBe("anon-key-123");
    expect(normalizeSupabaseKey("bad key with space")).toBeNull();

    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "invalid_not_a_url");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "some-key");
    expect(getPublicSupabaseEnv()).toBeNull();
  });

  it("detects sb-* cookies accurately and skips Supabase Auth RPC for anonymous proxy requests", async () => {
    expect(hasSupabaseAuthCookie([])).toBe(false);
    expect(hasSupabaseAuthCookie([{ name: "_ga" }])).toBe(false);
    expect(
      hasSupabaseAuthCookie([{ name: "sb-myproj-auth-token" }])
    ).toBe(true);

    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://myproj.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key-placeholder");

    const storeRes = await proxy(new NextRequest("http://localhost:3000/store"));
    expect(storeRes.status).toBe(200);
    expect(storeRes.headers.get("location")).toBeNull();

    const accountRes = await proxy(
      new NextRequest("http://localhost:3000/account")
    );
    expect(accountRes.status).toBe(307);
    expect(accountRes.headers.get("location")).toBe(
      "http://localhost:3000/login?next=%2Faccount"
    );
  });
});

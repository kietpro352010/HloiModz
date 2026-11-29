import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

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

describe("Render root entrypoint (index.js)", () => {
  it("declares main: index.js in package.json and ships index.js at repository root", () => {
    const pkgRaw = fs.readFileSync(path.join(ROOT, "package.json"), "utf8");
    const pkg = JSON.parse(pkgRaw) as {
      main?: string;
      scripts?: Record<string, string>;
    };

    expect(pkg.main).toBe("index.js");
    expect(pkg.scripts?.start).toBe("next start");
    expect(fs.existsSync(path.join(ROOT, "index.js"))).toBe(true);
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
});

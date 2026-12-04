"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

/**
 * Resolve runtime configuration for Render / Node entrypoint (`node index.js`).
 * Defaults to port 10000 and 0.0.0.0 to match Render Web Service expectations.
 */
function resolveRenderRuntimeConfig(env = process.env, rootDir = __dirname) {
  const rawPort = typeof env.PORT === "string" ? env.PORT.trim() : "";
  const parsedPort = Number.parseInt(rawPort, 10);
  const port =
    Number.isInteger(parsedPort) &&
    parsedPort >= 1 &&
    parsedPort <= 65535 &&
    String(parsedPort) === rawPort
      ? String(parsedPort)
      : "10000";

  const rawHost = typeof env.HOSTNAME === "string" ? env.HOSTNAME.trim() : "";
  const host = rawHost.length > 0 ? rawHost : "0.0.0.0";

  const nextBin = path.join(rootDir, "node_modules", "next", "dist", "bin", "next");
  const standaloneDir = path.join(rootDir, ".next", "standalone");
  const standaloneServerPath = path.join(standaloneDir, "server.js");
  const buildIdPath = path.join(rootDir, ".next", "BUILD_ID");
  const needsBuild =
    !fs.existsSync(buildIdPath) && !fs.existsSync(standaloneServerPath);

  return {
    port,
    host,
    nextBin,
    standaloneDir,
    standaloneServerPath,
    buildIdPath,
    needsBuild,
  };
}

function buildRuntimeEnv(baseEnv = process.env) {
  const existingOptions =
    typeof baseEnv.NODE_OPTIONS === "string" ? baseEnv.NODE_OPTIONS.trim() : "";
  const nodeOptions = existingOptions.includes("--max-old-space-size")
    ? existingOptions
    : [existingOptions, "--max-old-space-size=384"].filter(Boolean).join(" ");

  return {
    ...baseEnv,
    NODE_OPTIONS: nodeOptions,
    UV_THREADPOOL_SIZE:
      typeof baseEnv.UV_THREADPOOL_SIZE === "string" &&
      baseEnv.UV_THREADPOOL_SIZE.trim().length > 0
        ? baseEnv.UV_THREADPOOL_SIZE
        : "4",
  };
}

function ensureStandaloneStaticAssets(rootDir, standaloneDir) {
  const buildIdPath = path.join(rootDir, ".next", "BUILD_ID");
  let currentBuildId = "";
  if (fs.existsSync(buildIdPath)) {
    try {
      currentBuildId = fs.readFileSync(buildIdPath, "utf8").trim();
    } catch {
      currentBuildId = "";
    }
  }

  const sentinelPath = path.join(standaloneDir, ".copied-build-id");
  const publicSrc = path.join(rootDir, "public");
  const publicDest = path.join(standaloneDir, "public");
  const staticSrc = path.join(rootDir, ".next", "static");
  const staticDest = path.join(standaloneDir, ".next", "static");

  if (
    currentBuildId.length > 0 &&
    fs.existsSync(sentinelPath) &&
    (!fs.existsSync(publicSrc) || fs.existsSync(publicDest)) &&
    (!fs.existsSync(staticSrc) || fs.existsSync(staticDest))
  ) {
    try {
      const syncedBuildId = fs.readFileSync(sentinelPath, "utf8").trim();
      if (syncedBuildId === currentBuildId) {
        return { skipped: true, buildId: currentBuildId, sentinelPath };
      }
    } catch {
      // Proceed with copy if sentinel cannot be read
    }
  }

  if (fs.existsSync(publicSrc)) {
    fs.mkdirSync(path.dirname(publicDest), { recursive: true });
    fs.cpSync(publicSrc, publicDest, { recursive: true, force: true });
  }

  if (fs.existsSync(staticSrc)) {
    fs.mkdirSync(path.dirname(staticDest), { recursive: true });
    fs.cpSync(staticSrc, staticDest, { recursive: true, force: true });
  }

  if (currentBuildId.length > 0) {
    try {
      fs.mkdirSync(standaloneDir, { recursive: true });
      fs.writeFileSync(sentinelPath, `${currentBuildId}\n`, "utf8");
    } catch {
      // Non-fatal on read-only container root filesystems
    }
  }

  return { skipped: false, buildId: currentBuildId, sentinelPath };
}

/**
 * Single-process server launcher: boots Next.js standalone `server.js` (or Next CLI)
 * directly inside the current Node process without spawning a duplicate child V8 process,
 * saving ~60-70MB RSS on Render Free 512MB containers.
 */
function startServer() {
  const rootDir = __dirname;
  let config = resolveRenderRuntimeConfig(process.env, rootDir);
  const runtimeEnv = buildRuntimeEnv(process.env);

  process.env.PORT = config.port;
  process.env.HOSTNAME = config.host;
  process.env.NODE_OPTIONS = runtimeEnv.NODE_OPTIONS;
  process.env.UV_THREADPOOL_SIZE = runtimeEnv.UV_THREADPOOL_SIZE;
  if (!process.env.NODE_ENV) {
    process.env.NODE_ENV = "production";
  }

  if (config.needsBuild) {
    if (!fs.existsSync(config.nextBin)) {
      console.error(
        `[hloi-mods] Next.js CLI binary not found at ${config.nextBin}. Run "npm install" first.`
      );
      process.exit(1);
    }

    console.log(
      "[hloi-mods] .next/BUILD_ID not found — running production build first..."
    );
    const buildResult = spawnSync(
      process.execPath,
      [config.nextBin, "build"],
      {
        cwd: rootDir,
        stdio: "inherit",
        env: runtimeEnv,
      }
    );

    if (buildResult.error || (buildResult.status ?? 1) !== 0) {
      if (buildResult.error) {
        console.error("[hloi-mods] Build failed:", buildResult.error);
      }
      process.exit(buildResult.status ?? 1);
    }

    config = resolveRenderRuntimeConfig(process.env, rootDir);
  }

  console.log(
    `[hloi-mods] Starting Next.js single-process server on http://${config.host}:${config.port}`
  );

  if (fs.existsSync(config.standaloneServerPath)) {
    ensureStandaloneStaticAssets(rootDir, config.standaloneDir);
    process.chdir(config.standaloneDir);
    return require(config.standaloneServerPath);
  }

  if (!fs.existsSync(config.nextBin)) {
    console.error(
      `[hloi-mods] Next.js CLI binary not found at ${config.nextBin}. Run "npm install" first.`
    );
    process.exit(1);
  }

  process.argv = [
    process.execPath,
    config.nextBin,
    "start",
    "-p",
    config.port,
    "-H",
    config.host,
  ];
  return require(config.nextBin);
}

if (require.main === module) {
  startServer();
}

module.exports = {
  resolveRenderRuntimeConfig,
  buildRuntimeEnv,
  ensureStandaloneStaticAssets,
  startServer,
};

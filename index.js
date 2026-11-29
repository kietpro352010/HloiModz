"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");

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
  const buildIdPath = path.join(rootDir, ".next", "BUILD_ID");
  const needsBuild = !fs.existsSync(buildIdPath);

  return {
    port,
    host,
    nextBin,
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

function startServer() {
  const rootDir = __dirname;
  const config = resolveRenderRuntimeConfig(process.env, rootDir);
  const runtimeEnv = buildRuntimeEnv(process.env);

  if (!fs.existsSync(config.nextBin)) {
    console.error(
      `[hloi-mods] Next.js CLI binary not found at ${config.nextBin}. Run "npm install" first.`
    );
    process.exit(1);
  }

  if (config.needsBuild) {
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
  }

  console.log(
    `[hloi-mods] Starting Next.js production server on http://${config.host}:${config.port}`
  );

  const child = spawn(
    process.execPath,
    [config.nextBin, "start", "-p", config.port, "-H", config.host],
    {
      cwd: rootDir,
      stdio: "inherit",
      env: runtimeEnv,
    }
  );

  const forwardSignal = (signal) => {
    if (!child.killed) {
      child.kill(signal);
    }
  };

  process.on("SIGTERM", () => forwardSignal("SIGTERM"));
  process.on("SIGINT", () => forwardSignal("SIGINT"));

  child.on("error", (err) => {
    console.error("[hloi-mods] Failed to launch Next.js server:", err);
    process.exit(1);
  });

  child.on("exit", (code) => {
    process.exit(code ?? 0);
  });

  return child;
}

if (require.main === module) {
  startServer();
}

module.exports = {
  resolveRenderRuntimeConfig,
  startServer,
};

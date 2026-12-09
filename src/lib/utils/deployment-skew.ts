"use client";

const DEFAULT_SKEW_RELOAD_STORAGE_KEY = "hloi:skew-reload-ts";
const DEFAULT_SKEW_RELOAD_COOLDOWN_MS = 15_000;

const STALE_DEPLOYMENT_ERROR_RE =
  /Failed to find Server Action|was not found on the server|older or newer deployment|ChunkLoadError|Loading chunk [^\s]+ failed/i;

let lastInMemorySkewReloadMs = 0;

/**
 * Returns true for Next.js App Router control-flow signals (`redirect()`,
 * `notFound()`, `forbidden()`, `unauthorized()`) so client `try/catch` guards
 * around Server Actions always re-throw them unchanged.
 */
export function isNextRouterSignalError(error: unknown): boolean {
  if (!error || typeof error !== "object" || !("digest" in error)) {
    return false;
  }
  const digest = (error as { digest?: unknown }).digest;
  return (
    typeof digest === "string" &&
    (digest.startsWith("NEXT_REDIRECT") ||
      digest.startsWith("NEXT_HTTP_ERROR_FALLBACK"))
  );
}

/**
 * Detects Next.js Server Action / JS chunk skew thrown when a browser tab from
 * an older build submits against a freshly deployed Render container.
 */
export function isStaleDeploymentActionError(error: unknown): boolean {
  if (typeof error === "string") {
    return STALE_DEPLOYMENT_ERROR_RE.test(error);
  }
  if (!error || typeof error !== "object") {
    return false;
  }
  const record = error as { name?: unknown; message?: unknown };
  const name = typeof record.name === "string" ? record.name : "";
  const message = typeof record.message === "string" ? record.message : "";
  return (
    name === "UnrecognizedActionError" ||
    STALE_DEPLOYMENT_ERROR_RE.test(message)
  );
}

export interface StaleDeploymentRecoveryOptions {
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  reload?: () => void;
  nowMs?: number;
  cooldownMs?: number;
  storageKey?: string;
}

/**
 * Triggers at most one hard page reload within `cooldownMs` (default 15s) to
 * replace stale client bundles without risking an infinite reload loop.
 */
export function tryRecoverFromStaleDeployment(
  options: StaleDeploymentRecoveryOptions = {}
): boolean {
  const nowMs = options.nowMs ?? Date.now();
  const cooldownMs = options.cooldownMs ?? DEFAULT_SKEW_RELOAD_COOLDOWN_MS;
  const storageKey = options.storageKey ?? DEFAULT_SKEW_RELOAD_STORAGE_KEY;

  if (
    lastInMemorySkewReloadMs > 0 &&
    nowMs - lastInMemorySkewReloadMs >= 0 &&
    nowMs - lastInMemorySkewReloadMs < cooldownMs &&
    !options.storage
  ) {
    return false;
  }

  let storage: Pick<Storage, "getItem" | "setItem"> | null = null;
  if (options.storage !== undefined) {
    storage = options.storage;
  } else if (typeof window !== "undefined") {
    try {
      storage = window.sessionStorage;
    } catch {
      storage = null;
    }
  }

  if (storage) {
    try {
      const rawPrev = storage.getItem(storageKey);
      const prevTs = rawPrev ? Number(rawPrev) : NaN;
      if (
        Number.isFinite(prevTs) &&
        prevTs > 0 &&
        nowMs - prevTs >= 0 &&
        nowMs - prevTs < cooldownMs
      ) {
        return false;
      }
      storage.setItem(storageKey, String(nowMs));
    } catch {
      // Fall through if sessionStorage is disabled by privacy settings
    }
  }

  const reloadFn =
    options.reload ??
    (typeof window !== "undefined" ? () => window.location.reload() : undefined);

  if (!reloadFn) {
    return false;
  }

  lastInMemorySkewReloadMs = nowMs;
  reloadFn();
  return true;
}

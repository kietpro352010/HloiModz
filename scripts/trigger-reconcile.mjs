const LOCAL_HOSTNAMES = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "[::1]",
]);

function normalizeCandidateBaseUrl(raw) {
  const trimmed = (raw ?? "").trim().replace(/^['"]+|['"]+$/g, "").trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  const isLocalHost =
    lower.startsWith("localhost") ||
    lower.startsWith("127.0.0.1") ||
    lower.startsWith("0.0.0.0") ||
    lower.startsWith("[::1]");
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `${isLocalHost ? "http" : "https"}://${trimmed}`;

  try {
    const parsed = new URL(withScheme);
    if (
      (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
      parsed.username ||
      parsed.password
    ) {
      return null;
    }
    return parsed.origin.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

function resolveReconcileBaseUrl() {
  const candidates = [
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.RENDER_EXTERNAL_URL,
    process.env.RENDER_EXTERNAL_HOSTNAME,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
  ];

  let firstLocalFallback = null;
  for (const candidate of candidates) {
    const resolved = normalizeCandidateBaseUrl(candidate);
    if (!resolved) continue;

    try {
      const parsed = new URL(resolved);
      if (!LOCAL_HOSTNAMES.has(parsed.hostname.toLowerCase())) {
        return resolved;
      }
      if (!firstLocalFallback) {
        firstLocalFallback = resolved;
      }
    } catch {
      // Ignore malformed candidate
    }
  }

  return firstLocalFallback ?? "";
}

const baseUrl = resolveReconcileBaseUrl();
const cronSecret = process.env.CRON_SECRET?.trim() || "";

if (!baseUrl) {
  console.error(
    "[trigger-reconcile] Missing valid APP_URL, NEXT_PUBLIC_SITE_URL, or RENDER_EXTERNAL_URL environment variable."
  );
  process.exit(1);
}

if (!cronSecret) {
  console.error("[trigger-reconcile] Missing CRON_SECRET environment variable.");
  process.exit(1);
}

function shouldRequestDailySummary(now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);

    const hour = Number.parseInt(
      parts.find((p) => p.type === "hour")?.value ?? "-1",
      10
    );
    const minute = Number.parseInt(
      parts.find((p) => p.type === "minute")?.value ?? "-1",
      10
    );

    return hour === 0 && minute >= 0 && minute <= 9;
  } catch {
    return false;
  }
}

const dailyQuery = shouldRequestDailySummary() ? "?dailySummary=1" : "";
const targetUrl = `${baseUrl}/api/cron/reconcile-deposits${dailyQuery}`;

async function main() {
  const response = await fetch(targetUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cronSecret}`,
      "Content-Type": "application/json",
    },
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });

  const bodyText = await response.text();
  if (!response.ok) {
    console.error(
      `[trigger-reconcile] HTTP ${response.status}: ${bodyText.slice(0, 500)}`
    );
    process.exit(1);
  }

  console.log(`[trigger-reconcile] OK (${response.status}): ${bodyText}`);
}

main().catch((err) => {
  console.error(
    `[trigger-reconcile] Failed: ${err instanceof Error ? err.message : String(err)}`
  );
  process.exit(1);
});

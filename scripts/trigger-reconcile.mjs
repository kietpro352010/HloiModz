const rawBaseUrl =
  process.env.APP_URL?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim() || "";
const cronSecret = process.env.CRON_SECRET?.trim() || "";

if (!rawBaseUrl) {
  console.error(
    "[trigger-reconcile] Missing APP_URL or NEXT_PUBLIC_SITE_URL environment variable."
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

const baseUrl = rawBaseUrl.replace(/\/+$/, "");
const dailyQuery = shouldRequestDailySummary() ? "?dailySummary=1" : "";
const targetUrl = `${baseUrl}/api/cron/reconcile-deposits${dailyQuery}`;

async function main() {
  const response = await fetch(targetUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cronSecret}`,
      "Content-Type": "application/json",
    },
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

import "server-only";
import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import {
  extractClientIpFromHeaders,
  peekL1AuthFailureShield,
  recordL1AuthFailure,
} from "@/lib/http/request-guard";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import {
  ZALOPAY_QUERY_THROTTLE_MS,
  reconcilePendingDeposits,
} from "@/lib/payments/zalopay";
import { tryCreateAdminClient } from "@/lib/supabase/admin";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
} as const;

function jsonNoStore(body: unknown, init?: ResponseInit): NextResponse {
  return NextResponse.json(body, {
    ...init,
    headers: {
      ...NO_STORE_HEADERS,
      ...(init?.headers ?? {}),
    },
  });
}

function verifyCronAuthorization(authHeader: string | null): {
  ok: boolean;
  status: 200 | 401 | 503;
  error?: string;
} {
  const cronSecret = process.env.CRON_SECRET?.trim() ?? "";
  if (!cronSecret) {
    return {
      ok: false,
      status: 503,
      error: "CRON_SECRET is not configured.",
    };
  }

  if (!authHeader) {
    return {
      ok: false,
      status: 401,
      error: "Unauthorized.",
    };
  }

  const expectedDigest = crypto
    .createHash("sha256")
    .update(`Bearer ${cronSecret}`, "utf8")
    .digest();
  const actualDigest = crypto
    .createHash("sha256")
    .update(authHeader, "utf8")
    .digest();

  if (!crypto.timingSafeEqual(expectedDigest, actualDigest)) {
    return {
      ok: false,
      status: 401,
      error: "Unauthorized.",
    };
  }

  return { ok: true, status: 200 };
}

function getVietnamDateKey(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value ?? "0000";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

type UntypedRpcCaller = (
  fn: string,
  args: Record<string, unknown>
) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;

async function acquireDailySummaryLock(
  admin: NonNullable<ReturnType<typeof tryCreateAdminClient>>,
  vnDateKey: string
): Promise<boolean> {
  const lockArgs = {
    p_key: `daily_summary:${vnDateKey}`,
    p_limit: 1,
    p_window_seconds: 72_000,
  };

  const callRpc = admin.rpc.bind(admin) as unknown as UntypedRpcCaller;

  // Try `check_rate_limit` if defined/mocked, falling back seamlessly to `consume_rate_limit`
  let res = await callRpc("check_rate_limit", lockArgs);
  if (res.error) {
    res = await admin.rpc("consume_rate_limit", lockArgs);
  }

  if (res.error) {
    return true;
  }

  if (typeof res.data === "boolean") {
    return res.data;
  }

  if (res.data && typeof res.data === "object" && !Array.isArray(res.data)) {
    const rec = res.data as Record<string, unknown>;
    if (typeof rec.allowed === "boolean") {
      return rec.allowed;
    }
  }

  return true;
}

async function handleReconcile(request: NextRequest) {
  const clientIp = extractClientIpFromHeaders(request.headers);
  const preRl = peekL1AuthFailureShield("cron-auth", clientIp);
  if (!preRl.allowed) {
    return jsonNoStore(
      { error: "Too many unauthorized attempts." },
      { status: 429, headers: { "Retry-After": String(preRl.retryAfterSeconds) } }
    );
  }

  const auth = verifyCronAuthorization(request.headers.get("authorization"));
  if (!auth.ok) {
    if (auth.status === 401) {
      const failedRl = recordL1AuthFailure("cron-auth", clientIp);
      if (!failedRl.allowed) {
        return jsonNoStore(
          { error: "Too many unauthorized attempts." },
          {
            status: 429,
            headers: { "Retry-After": String(failedRl.retryAfterSeconds) },
          }
        );
      }
    }
    return jsonNoStore({ error: auth.error }, { status: auth.status });
  }

  const summary = await reconcilePendingDeposits({
    throttleMs: ZALOPAY_QUERY_THROTTLE_MS,
    limit: 50,
    providerFilter: "zalopay",
  });

  const isDailySummary =
    request.nextUrl.searchParams.get("dailySummary") === "1";
  let dailySummarySent = false;
  const admin = tryCreateAdminClient();
  if (admin && typeof admin.rpc === "function") {
    try {
      await admin.rpc("prune_lean_free_tier_data", {
        p_user_id: null,
        p_include_global: true,
      });
    } catch {
      // Non-fatal maintenance pruning during scheduled cron
    }

    try {
      const { data: integrityIssues } = await admin
        .from("wallet_integrity")
        .select("user_id, email, discrepancy, has_chain_break")
        .limit(5);

      if (integrityIssues && integrityIssues.length > 0) {
        await dispatchAdminAlert({
          kind: "deposit",
          title: `CẢNH BÁO SỔ CÁI VÍ: phát hiện ${integrityIssues.length} tài khoản lệch đối soát`,
          lines: integrityIssues.map(
            (row) =>
              `User ${row.user_id.slice(0, 8)} • Lệch: ${row.discrepancy.toLocaleString("vi-VN")} ₫ • Đứt chuỗi: ${row.has_chain_break ? "Có" : "Không"}`
          ),
        });
      }
    } catch {
      // Non-fatal ledger integrity watchdog
    }

    if (isDailySummary) {
      try {
        const vnDateKey = getVietnamDateKey();
        const allowedToSend = await acquireDailySummaryLock(admin, vnDateKey);
        if (allowedToSend) {
          const { data: metrics } = await admin.rpc(
            "get_admin_dashboard_metrics"
          );
          if (metrics && typeof metrics === "object" && !Array.isArray(metrics)) {
            const rec = metrics as Record<string, unknown>;
            await dispatchAdminAlert({
              kind: "order",
              title: `Báo cáo tổng kết tài chính HLoi Mods (${vnDateKey})`,
              lines: [
                `Doanh thu lũy kế: ${Number(rec.total_revenue ?? 0).toLocaleString("vi-VN")} ₫ • Lợi nhuận ròng: ${Number(rec.net_profit ?? 0).toLocaleString("vi-VN")} ₫`,
                `Đơn chờ duyệt: ${Number(rec.pending_approval_orders_count ?? 0)} • Nạp chờ: ${Number(rec.pending_deposits_count ?? 0)} • CK treo: ${Number(rec.unmatched_transfers_count ?? 0)}`,
              ],
            });
            dailySummarySent = true;
          }
        }
      } catch {
        // Non-fatal daily digest
      }
    }
  }

  return jsonNoStore({
    ok: true,
    ...summary,
    ...(isDailySummary ? { dailySummarySent } : {}),
  });
}

export async function GET(request: NextRequest) {
  return handleReconcile(request);
}

export async function POST(request: NextRequest) {
  return handleReconcile(request);
}

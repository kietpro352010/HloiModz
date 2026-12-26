import "server-only";
import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import {
  extractClientIpFromHeaders,
  peekL1AuthFailureShield,
  recordL1AuthFailure,
} from "@/lib/http/request-guard";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import { reconcileSePayApiTransactions } from "@/lib/payments/process-bank-transfer";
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

const DAILY_SUMMARY_LOCK_WINDOW_SECONDS = 172_800;
const DAILY_SUMMARY_AUDIT_ACTION = "system_daily_financial_summary";

async function acquireDailySummaryLock(
  admin: NonNullable<ReturnType<typeof tryCreateAdminClient>>,
  vnDateKey: string
): Promise<boolean> {
  const res = await admin.rpc("consume_rate_limit", {
    p_key: `daily_summary:${vnDateKey}`,
    p_limit: 1,
    p_window_seconds: DAILY_SUMMARY_LOCK_WINDOW_SECONDS,
  });

  if (res.error) {
    return false;
  }

  let allowed = false;
  if (typeof res.data === "boolean") {
    allowed = res.data;
  } else if (
    res.data &&
    typeof res.data === "object" &&
    !Array.isArray(res.data)
  ) {
    const rec = res.data as Record<string, unknown>;
    if (typeof rec.allowed === "boolean") {
      allowed = rec.allowed;
    }
  }

  if (!allowed) {
    return false;
  }

  // Secondary durable guard in `admin_audit_logs` so `prune_lean_free_tier_data`
  // (which sweeps `rate_limits` rows older than 2 hours) cannot re-open the same Vietnam date.
  if (typeof (admin as { from?: unknown }).from === "function") {
    const auditTable = admin.from("admin_audit_logs") as unknown as {
      select?: (cols: string) => {
        eq: (c1: string, v1: string) => {
          eq: (c2: string, v2: string) => {
            eq: (c3: string, v3: string) => {
              limit: (n: number) => Promise<{
                data: unknown[] | null;
                error: { message?: string } | null;
              }>;
            };
          };
        };
      };
      insert?: (row: Record<string, unknown>) => Promise<{
        error: { message?: string } | null;
      }>;
    };

    if (auditTable && typeof auditTable.select === "function") {
      const { data: existingLogs, error: logCheckErr } = await auditTable
        .select("id")
        .eq("action", DAILY_SUMMARY_AUDIT_ACTION)
        .eq("target_type", "daily_summary")
        .eq("target_id", vnDateKey)
        .limit(1);

      if (logCheckErr) {
        return false;
      }
      if (Array.isArray(existingLogs) && existingLogs.length > 0) {
        return false;
      }

      if (typeof auditTable.insert === "function") {
        const { error: logInsertErr } = await auditTable.insert({
          actor_id: null,
          action: DAILY_SUMMARY_AUDIT_ACTION,
          target_type: "daily_summary",
          target_id: vnDateKey,
          old_data: null,
          new_data: { date: vnDateKey },
          reason: `Khóa chống gửi trùng báo cáo tổng kết tài chính (${vnDateKey})`,
        });
        if (logInsertErr) {
          return false;
        }
      }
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

  const isDailySummary =
    request.nextUrl.searchParams.get("dailySummary") === "1";
  let dailySummarySent = false;
  let expired = 0;
  let sepayReconciled: {
    configured: boolean;
    ok: boolean;
    fetched: number;
    credited: number;
    error?: string;
  } | null = null;
  const admin = tryCreateAdminClient();
  if (admin && typeof admin.rpc === "function") {
    if (typeof (admin as { from?: unknown }).from === "function") {
      // Run SePay API v2 reconciliation BEFORE expiring pending deposits so valid transfers
      // made just before `expires_at` are credited instead of shunted to unmatched transfers.
      try {
        const sync = await reconcileSePayApiTransactions(admin, {
          maxPages: 3,
          lookbackHours: 24,
        });
        if (sync.configured) {
          sepayReconciled = {
            configured: true,
            ok: sync.ok,
            fetched: sync.fetched,
            credited: sync.credited,
            ...(sync.error ? { error: sync.error } : {}),
          };
        }
      } catch (syncErr) {
        sepayReconciled = {
          configured: true,
          ok: false,
          fetched: 0,
          credited: 0,
          error:
            syncErr instanceof Error
              ? syncErr.message
              : "Lỗi không xác định khi đối soát SePay API.",
        };
      }

      try {
        const { data: expiredRows } = await admin
          .from("deposits")
          .update({ status: "expired", checkout_intent: null })
          .eq("status", "pending")
          .lt("expires_at", new Date().toISOString())
          .select("id, provider");
        expired = Array.isArray(expiredRows) ? expiredRows.length : 0;
        if (Array.isArray(expiredRows)) {
          const expiredCardIds = expiredRows
            .filter((row) => row.provider === "scratch_card")
            .map((row) => row.id);
          if (expiredCardIds.length > 0) {
            await admin
              .from("scratch_card_secrets")
              .delete()
              .in("deposit_id", expiredCardIds);
          }
        }
      } catch {
        // Non-fatal stale deposit expiry sweep
      }
    }

    try {
      await admin.rpc("prune_lean_free_tier_data", {
        p_user_id: null,
        p_include_global: true,
      });
    } catch {
      // Non-fatal maintenance pruning during scheduled cron
    }

    try {
      await admin.rpc("prune_sepay_webhook_retention");
    } catch {
      // Non-fatal 90-day webhook retention sweep (optional before migration 0029)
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
              title: `Báo cáo tổng kết tài chính Shop ZeroxHL (${vnDateKey})`,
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
    expired,
    ...(sepayReconciled ? { sepayReconciled } : {}),
    ...(isDailySummary ? { dailySummarySent } : {}),
  });
}

export async function GET(request: NextRequest) {
  return handleReconcile(request);
}

export async function POST(request: NextRequest) {
  return handleReconcile(request);
}

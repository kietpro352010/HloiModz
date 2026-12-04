import "server-only";
import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import {
  ZALOPAY_QUERY_THROTTLE_MS,
  reconcilePendingDeposits,
} from "@/lib/payments/zalopay";
import { tryCreateAdminClient } from "@/lib/supabase/admin";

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

  const expectedHeader = `Bearer ${cronSecret}`;
  const expectedBuf = Buffer.from(expectedHeader, "utf8");
  const actualBuf = Buffer.from(authHeader, "utf8");

  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return {
      ok: false,
      status: 401,
      error: "Unauthorized.",
    };
  }

  return { ok: true, status: 200 };
}

async function handleReconcile(request: NextRequest) {
  const auth = verifyCronAuthorization(request.headers.get("authorization"));
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const summary = await reconcilePendingDeposits({
    throttleMs: ZALOPAY_QUERY_THROTTLE_MS,
    limit: 50,
    providerFilter: "zalopay",
  });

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

    if (request.nextUrl.searchParams.get("dailySummary") === "1") {
      try {
        const { data: metrics } = await admin.rpc("get_admin_dashboard_metrics");
        if (metrics && typeof metrics === "object" && !Array.isArray(metrics)) {
          const rec = metrics as Record<string, unknown>;
          await dispatchAdminAlert({
            kind: "order",
            title: "Báo cáo tổng kết tài chính HLoi Mods",
            lines: [
              `Doanh thu lũy kế: ${Number(rec.total_revenue ?? 0).toLocaleString("vi-VN")} ₫ • Lợi nhuận ròng: ${Number(rec.net_profit ?? 0).toLocaleString("vi-VN")} ₫`,
              `Đơn chờ duyệt: ${Number(rec.pending_approval_orders_count ?? 0)} • Nạp chờ: ${Number(rec.pending_deposits_count ?? 0)} • CK treo: ${Number(rec.unmatched_transfers_count ?? 0)}`,
            ],
          });
        }
      } catch {
        // Non-fatal daily digest
      }
    }
  }

  return NextResponse.json({
    ok: true,
    ...summary,
  });
}

export async function GET(request: NextRequest) {
  return handleReconcile(request);
}

export async function POST(request: NextRequest) {
  return handleReconcile(request);
}

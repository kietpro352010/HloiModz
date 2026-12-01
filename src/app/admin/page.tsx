import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  LifeBuoy,
  Megaphone,
  Package,
  Palette,
  PiggyBank,
  Settings,
  ShieldCheck,
  ShoppingBag,
  TicketPercent,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { AnimatedMetricValue } from "@/components/motion/MotionPrimitives";
import type { DailyRevenuePoint } from "@/components/admin/RevenueChart";
import { RevenueChartLoader } from "@/components/admin/RevenueChartLoader";
import { ErrorState } from "@/components/shared/ErrorState";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { formatAccountHandle } from "@/lib/auth/username";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";

interface AdminDashboardMetrics {
  totalRevenue: number;
  totalCost: number;
  netProfit: number;
  completedOrdersCount: number;
  pendingApprovalOrdersCount: number;
  inProgressOrdersCount: number;
  refundedOrdersCount: number;
  totalDepositsPaid: number;
  pendingDepositsCount: number;
  pendingWithdrawalsCount: number;
  failedDepositsCount: number;
  activeProductsCount: number;
  outOfStockProductsCount: number;
  lowStockProductsCount: number;
  registeredUsersCount: number;
  bannedUsersCount: number;
  series: DailyRevenuePoint[];
}

function getVnDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function buildEmptyLast14DaysSeries(nowMs: number): DailyRevenuePoint[] {
  const points: DailyRevenuePoint[] = [];

  for (let offset = 13; offset >= 0; offset -= 1) {
    const dayDate = new Date(nowMs - offset * 24 * 60 * 60 * 1000);
    const dateKey = getVnDateKey(dayDate);
    const [, mm = "01", dd = "01"] = dateKey.split("-");
    points.push({
      dateKey,
      label: `${dd}/${mm}`,
      revenue: 0,
      deposits: 0,
    });
  }

  return points;
}

function toSafeInt(value: unknown): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? Math.max(0, Math.trunc(num)) : 0;
}

function toSignedSafeInt(value: unknown): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? Math.trunc(num) : 0;
}

function parseDailySeries(
  rawSeries: unknown,
  fallbackNowMs: number
): DailyRevenuePoint[] {
  if (!Array.isArray(rawSeries) || rawSeries.length === 0) {
    return buildEmptyLast14DaysSeries(fallbackNowMs);
  }

  const parsed: DailyRevenuePoint[] = [];
  for (const entry of rawSeries) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      return buildEmptyLast14DaysSeries(fallbackNowMs);
    }
    const rec = entry as Record<string, unknown>;
    if (typeof rec.dateKey !== "string" || typeof rec.label !== "string") {
      return buildEmptyLast14DaysSeries(fallbackNowMs);
    }
    parsed.push({
      dateKey: rec.dateKey,
      label: rec.label,
      revenue: toSafeInt(rec.revenue),
      deposits: toSafeInt(rec.deposits),
    });
  }

  return parsed;
}

function parseDashboardMetrics(
  raw: unknown,
  nowMs: number
): AdminDashboardMetrics {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      totalRevenue: 0,
      totalCost: 0,
      netProfit: 0,
      completedOrdersCount: 0,
      pendingApprovalOrdersCount: 0,
      inProgressOrdersCount: 0,
      refundedOrdersCount: 0,
      totalDepositsPaid: 0,
      pendingDepositsCount: 0,
      pendingWithdrawalsCount: 0,
      failedDepositsCount: 0,
      activeProductsCount: 0,
      outOfStockProductsCount: 0,
      lowStockProductsCount: 0,
      registeredUsersCount: 0,
      bannedUsersCount: 0,
      series: buildEmptyLast14DaysSeries(nowMs),
    };
  }

  const rec = raw as Record<string, unknown>;
  const totalRevenue = toSafeInt(rec.total_revenue);
  const totalCost = toSafeInt(rec.total_cost);
  const netProfit =
    rec.net_profit !== undefined && rec.net_profit !== null
      ? toSignedSafeInt(rec.net_profit)
      : totalRevenue - totalCost;

  return {
    totalRevenue,
    totalCost,
    netProfit,
    completedOrdersCount: toSafeInt(rec.completed_orders_count),
    pendingApprovalOrdersCount: toSafeInt(rec.pending_approval_orders_count),
    inProgressOrdersCount: toSafeInt(rec.in_progress_orders_count),
    refundedOrdersCount: toSafeInt(rec.refunded_orders_count),
    totalDepositsPaid: toSafeInt(rec.total_deposits_paid),
    pendingDepositsCount: toSafeInt(rec.pending_deposits_count),
    pendingWithdrawalsCount: toSafeInt(rec.pending_withdrawals_count),
    failedDepositsCount: toSafeInt(rec.failed_deposits_count),
    activeProductsCount: toSafeInt(rec.active_products_count),
    outOfStockProductsCount: toSafeInt(rec.out_of_stock_products_count),
    lowStockProductsCount: toSafeInt(rec.low_stock_products_count),
    registeredUsersCount: toSafeInt(rec.registered_users_count),
    bannedUsersCount: toSafeInt(rec.banned_users_count),
    series: parseDailySeries(rec.daily_series, nowMs),
  };
}

async function fetchDashboardSnapshot(supabase: SupabaseClient<Database>) {
  const nowMs = Date.now();
  const [integrityRes, metricsRes, openTicketsRes] = await Promise.all([
    supabase.from("wallet_integrity").select("*"),
    supabase.rpc("get_admin_dashboard_metrics"),
    supabase
      .from("support_tickets")
      .select("id", { count: "exact", head: true })
      .in("status", ["open", "member_replied"]),
  ]);

  const discrepancies = integrityRes.data ?? [];
  const metrics = parseDashboardMetrics(
    metricsRes.error ? null : metricsRes.data,
    nowMs
  );
  const openTicketsCount = !openTicketsRes.error
    ? (openTicketsRes.count ?? 0)
    : 0;

  return {
    discrepancies,
    metricsError: Boolean(metricsRes.error),
    openTicketsCount,
    ...metrics,
  };
}

async function AdminDashboardContent() {
  const [access, supabase] = await Promise.all([
    getAdminPageAccessOrRedirect(),
    tryCreateClient(),
  ]);
  if (!access.allowed) {
    return null;
  }

  if (!supabase) {
    return (
      <ErrorState
        title="Chưa cấu hình cơ sở dữ liệu"
        message="Không thể tải số liệu quản trị do thiếu biến môi trường Supabase."
      />
    );
  }

  const {
    discrepancies,
    metricsError,
    openTicketsCount,
    totalRevenue,
    totalCost,
    netProfit,
    completedOrdersCount,
    pendingApprovalOrdersCount,
    inProgressOrdersCount,
    refundedOrdersCount,
    totalDepositsPaid,
    pendingDepositsCount,
    pendingWithdrawalsCount,
    activeProductsCount,
    outOfStockProductsCount,
    lowStockProductsCount,
    registeredUsersCount,
    bannedUsersCount,
    series,
  } = await fetchDashboardSnapshot(supabase);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#8B5CF6]/30 bg-[#8B5CF6]/15">
            <ShieldCheck className="h-5 w-5 text-[#8B5CF6]" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#FAFAFA]">
              Tổng quan quản trị
            </h1>
            <p className="text-xs text-zinc-400">
              Hàng đợi cần duyệt, chỉ số doanh thu và tình trạng vận hành cửa hàng.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {discrepancies.length === 0 && (
            <span
              data-testid="wallet-integrity-ok"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-medium text-emerald-300"
            >
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span>Sổ cái ví khớp 100%</span>
            </span>
          )}
          <Link
            href="/admin/transactions?tab=audit"
            className="inline-flex h-9 items-center rounded-lg border border-white/[0.08] bg-[#121217] px-3.5 text-xs font-medium text-zinc-200 transition hover:border-white/25 hover:text-white"
          >
            Xem nhật ký Audit
          </Link>
        </div>
      </div>

      {/* Critical Wallet Discrepancy Alert (only shown when > 0) */}
      {discrepancies.length > 0 && (
        <section
          role="alert"
          className="space-y-3 rounded-2xl border border-red-500/40 bg-red-500/10 p-5 text-red-100"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0 text-red-400" />
            <h2 className="text-base font-bold text-red-200">
              Cảnh báo sai lệch sổ cái ví ({discrepancies.length} tài khoản)
            </h2>
          </div>
          <p className="text-xs text-red-200/90">
            Phát hiện sự chênh lệch giữa số dư hồ sơ (`profiles.balance`) và tổng
            biến động (`wallet_transactions`) hoặc đứt chuỗi số dư:
          </p>
          <div className="overflow-x-auto rounded-xl border border-red-500/25 bg-[#09090B]/85">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-red-500/20 text-red-300">
                  <th className="px-3 py-2 font-medium">Người dùng</th>
                  <th className="px-3 py-2 font-medium">Số dư hồ sơ</th>
                  <th className="px-3 py-2 font-medium">Số dư sổ cái</th>
                  <th className="px-3 py-2 font-medium">Sai lệch</th>
                  <th className="px-3 py-2 font-medium">Chuỗi seq</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-red-500/10">
                {discrepancies.map((row) => (
                  <tr key={row.user_id}>
                    <td className="px-3 py-2 font-mono">
                      <div>@{formatAccountHandle({ email: row.email })}</div>
                      <div className="text-[11px] text-red-300/70">{row.user_id}</div>
                    </td>
                    <td className="px-3 py-2 font-mono tabular-nums">
                      {row.profile_balance.toLocaleString("vi-VN")} ₫
                    </td>
                    <td className="px-3 py-2 font-mono tabular-nums">
                      {row.ledger_balance.toLocaleString("vi-VN")} ₫
                    </td>
                    <td className="px-3 py-2 font-mono font-bold text-red-300 tabular-nums">
                      {row.discrepancy > 0 ? "+" : ""}
                      {row.discrepancy.toLocaleString("vi-VN")} ₫
                    </td>
                    <td className="px-3 py-2">
                      {row.has_chain_break ? "Đứt chuỗi" : "Khớp chuỗi"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 1. Action Queue (Pending/In-Progress Orders, Pending Deposits, Pending Withdrawals, Stock Warnings, Open Tickets) */}
      <section aria-label="Hàng đợi cần xử lý" className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        <Link
          href="/admin/orders?status=pending_approval"
          className={`flex items-center justify-between gap-3 rounded-2xl border p-4 text-xs transition ${
            pendingApprovalOrdersCount + inProgressOrdersCount > 0
              ? "border-[#8B5CF6]/45 bg-[#8B5CF6]/12 text-violet-100 hover:border-[#8B5CF6]/70"
              : "border-white/[0.08] bg-[#121217] text-zinc-300 hover:border-white/20"
          }`}
        >
          <div className="flex items-start gap-2.5">
            <Clock
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                pendingApprovalOrdersCount + inProgressOrdersCount > 0
                  ? "text-[#8B5CF6]"
                  : "text-zinc-500"
              }`}
            />
            <div>
              <p className="font-semibold text-[#FAFAFA]">
                {pendingApprovalOrdersCount.toLocaleString("vi-VN")} đơn chờ duyệt
                {inProgressOrdersCount > 0
                  ? ` · ${inProgressOrdersCount.toLocaleString("vi-VN")} đang xử lý`
                  : ""}
              </p>
              <p className="mt-0.5 text-zinc-400">
                {pendingApprovalOrdersCount + inProgressOrdersCount > 0
                  ? "Nhận xử lý đơn dịch vụ & giao key cho khách."
                  : "Không có đơn hàng thủ công đang chờ."}
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-zinc-400" />
        </Link>

        <Link
          href="/admin/transactions?tab=deposits&status=pending"
          className={`flex items-center justify-between gap-3 rounded-2xl border p-4 text-xs transition ${
            pendingDepositsCount > 0
              ? "border-amber-500/40 bg-amber-500/10 text-amber-100 hover:border-amber-400/70"
              : "border-white/[0.08] bg-[#121217] text-zinc-300 hover:border-white/20"
          }`}
        >
          <div className="flex items-start gap-2.5">
            <Wallet
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                pendingDepositsCount > 0 ? "text-amber-400" : "text-zinc-500"
              }`}
            />
            <div>
              <p className="font-semibold text-[#FAFAFA]">
                {pendingDepositsCount.toLocaleString("vi-VN")} yêu cầu nạp chờ duyệt
              </p>
              <p className="mt-0.5 text-zinc-400">
                {pendingDepositsCount > 0
                  ? "Đối soát chuyển khoản ngân hàng & cộng ví."
                  : "Tất cả yêu cầu nạp ví đã được xử lý."}
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-zinc-400" />
        </Link>

        <Link
          href="/admin/transactions?tab=withdrawals"
          className={`flex items-center justify-between gap-3 rounded-2xl border p-4 text-xs transition ${
            pendingWithdrawalsCount > 0
              ? "border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-100 hover:border-fuchsia-400/70"
              : "border-white/[0.08] bg-[#121217] text-zinc-300 hover:border-white/20"
          }`}
        >
          <div className="flex items-start gap-2.5">
            <PiggyBank
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                pendingWithdrawalsCount > 0 ? "text-fuchsia-400" : "text-zinc-500"
              }`}
            />
            <div>
              <p className="font-semibold text-[#FAFAFA]">
                {pendingWithdrawalsCount.toLocaleString("vi-VN")} yêu cầu rút tiền chờ duyệt
              </p>
              <p className="mt-0.5 text-zinc-400">
                {pendingWithdrawalsCount > 0
                  ? "Kiểm tra số tài khoản ngân hàng & chuyển khoản."
                  : "Không có lệnh rút ví chờ giải ngân."}
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-zinc-400" />
        </Link>

        <Link
          href="/admin/products"
          className={`flex items-center justify-between gap-3 rounded-2xl border p-4 text-xs transition ${
            outOfStockProductsCount + lowStockProductsCount > 0
              ? "border-rose-500/40 bg-rose-500/10 text-rose-100 hover:border-rose-400/70"
              : "border-white/[0.08] bg-[#121217] text-zinc-300 hover:border-white/20"
          }`}
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                outOfStockProductsCount + lowStockProductsCount > 0
                  ? "text-rose-400"
                  : "text-emerald-400"
              }`}
            />
            <div>
              <p className="font-semibold text-[#FAFAFA]">
                {outOfStockProductsCount.toLocaleString("vi-VN")} hết hàng
                {lowStockProductsCount > 0
                  ? ` · ${lowStockProductsCount.toLocaleString("vi-VN")} sắp hết`
                  : ""}
              </p>
              <p className="mt-0.5 text-zinc-400">
                {outOfStockProductsCount + lowStockProductsCount > 0
                  ? `${lowStockProductsCount.toLocaleString("vi-VN")} sản phẩm chạm ngưỡng cảnh báo tồn kho.`
                  : "Kho License Key các gói đang sẵn sàng."}
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-zinc-400" />
        </Link>

        <Link
          href="/admin/tickets"
          className={`flex items-center justify-between gap-3 rounded-2xl border p-4 text-xs transition ${
            openTicketsCount > 0
              ? "border-cyan-500/40 bg-cyan-500/10 text-cyan-100 hover:border-cyan-400/70"
              : "border-white/[0.08] bg-[#121217] text-zinc-300 hover:border-white/20"
          }`}
        >
          <div className="flex items-start gap-2.5">
            <LifeBuoy
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                openTicketsCount > 0 ? "text-cyan-400" : "text-zinc-500"
              }`}
            />
            <div>
              <p className="font-semibold text-[#FAFAFA]">
                {openTicketsCount.toLocaleString("vi-VN")} ticket chờ phản hồi
              </p>
              <p className="mt-0.5 text-zinc-400">
                {openTicketsCount > 0
                  ? "Kiểm tra yêu cầu bảo hành & hỗ trợ khách."
                  : "Không có ticket bảo hành chưa xử lý."}
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-zinc-400" />
        </Link>
      </section>

      {metricsError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200">
          Không thể tải đầy đủ thống kê tổng hợp (get_admin_dashboard_metrics). Đang hiển thị số liệu dự phòng.
        </div>
      )}

      {/* 2. KPI Summary Cards */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-2xl border border-white/[0.08] bg-[#121217] p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Tổng doanh thu</span>
            <TrendingUp className="h-4 w-4 text-[#8B5CF6]" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[#FAFAFA] tabular-nums">
            <AnimatedMetricValue value={totalRevenue} suffix=" ₫" />
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-500/25 bg-[#121217] p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Lợi nhuận ròng ước tính</span>
            <PiggyBank className="h-4 w-4 text-emerald-400" />
          </div>
          <p
            className={`mt-2 font-mono text-xl font-bold tabular-nums ${
              netProfit >= 0 ? "text-emerald-300" : "text-rose-300"
            }`}
          >
            {netProfit < 0 ? "-" : ""}
            <AnimatedMetricValue value={Math.abs(netProfit)} suffix=" ₫" />
          </p>
          <p className="mt-1 font-mono text-[11px] text-zinc-400 tabular-nums">
            Giá vốn đã xuất: {totalCost.toLocaleString("vi-VN")} ₫
          </p>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#121217] p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Đơn hàng hoàn tất</span>
            <ShoppingBag className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[#FAFAFA] tabular-nums">
            <AnimatedMetricValue value={completedOrdersCount} />
          </p>
          {refundedOrdersCount > 0 && (
            <p className="mt-1 text-[11px] text-zinc-400">
              Đã hoàn tiền: {refundedOrdersCount.toLocaleString("vi-VN")}
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#121217] p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Tổng tiền đã nạp ví</span>
            <Wallet className="h-4 w-4 text-indigo-400" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[#FAFAFA] tabular-nums">
            <AnimatedMetricValue value={totalDepositsPaid} suffix=" ₫" />
          </p>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#121217] p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Sản phẩm đang bán</span>
            <Package className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[#FAFAFA] tabular-nums">
            <AnimatedMetricValue value={activeProductsCount} />
          </p>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#121217] p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Người dùng đã đăng ký</span>
            <Users className="h-4 w-4 text-violet-300" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[#FAFAFA] tabular-nums">
            <AnimatedMetricValue value={registeredUsersCount} />
          </p>
          {bannedUsersCount > 0 && (
            <p className="mt-1 text-[11px] text-red-300">
              Đang khóa: {bannedUsersCount.toLocaleString("vi-VN")}
            </p>
          )}
        </div>
      </section>

      {/* 3. Lower Grid: Revenue Chart + Compact Quick Shortcuts */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-white/[0.08] bg-[#121217] p-5 sm:p-6 lg:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#FAFAFA]">
                Doanh thu &amp; Nạp ví 14 ngày gần nhất
              </h2>
              <p className="text-xs text-zinc-400">
                Thống kê theo múi giờ Việt Nam (UTC+7), đơn vị VND.
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-zinc-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#8B5CF6]" />
                Doanh thu đơn hàng
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
                Nạp ví
              </span>
            </div>
          </div>

          <RevenueChartLoader data={series} />
        </section>

        <section
          aria-label="Lối tắt quản trị nhanh"
          className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#121217] p-5 sm:p-6 lg:col-span-4"
        >
          <div className="border-b border-white/[0.08] pb-3">
            <h2 className="text-sm font-bold text-[#FAFAFA]">
              Thao tác nhanh
            </h2>
            <p className="text-[11px] text-zinc-400">
              Truy cập nhanh các khu vực quản trị thường dùng
            </p>
          </div>

          <div className="space-y-2 text-xs">
            {[
              {
                href: "/admin/products",
                label: "Quản lý Sản phẩm & Kho Key",
                icon: Package,
                iconClass: "text-amber-400",
              },
              {
                href: "/admin/appearance",
                label: "Chỉnh Giao diện, Hero & Banner",
                icon: Palette,
                iconClass: "text-[#8B5CF6]",
              },
              {
                href: "/admin/settings",
                label: "Logo, QR Ngân hàng & Chính sách",
                icon: Settings,
                iconClass: "text-indigo-400",
              },
              {
                href: "/admin/users",
                label: "Quản lý Thành viên & Số dư ví",
                icon: Users,
                iconClass: "text-sky-400",
              },
              {
                href: "/admin/orders",
                label: "Xử lý Đơn hàng & Bảo hành Key",
                icon: ShoppingBag,
                iconClass: "text-emerald-400",
              },
              {
                href: "/admin/tickets",
                label: "Hộp thư Ticket bảo hành",
                icon: LifeBuoy,
                iconClass: "text-cyan-400",
              },
              {
                href: "/admin/coupons",
                label: "Tạo & Quản lý Mã giảm giá",
                icon: TicketPercent,
                iconClass: "text-violet-300",
              },
              {
                href: "/admin/appearance#global-broadcast",
                label: "Thông báo tổng & Link MXH",
                icon: Megaphone,
                iconClass: "text-violet-300",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#09090B] px-3.5 py-2.5 transition-colors hover:border-white/20 hover:text-white"
                >
                  <span className="flex items-center gap-2.5 font-medium text-zinc-200">
                    <Icon className={`h-4 w-4 shrink-0 ${item.iconClass}`} />
                    <span>{item.label}</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

export default function AdminHomePage() {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <AdminDashboardContent />
    </Suspense>
  );
}

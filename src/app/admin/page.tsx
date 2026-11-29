import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Megaphone,
  Package,
  Palette,
  Settings,
  Share2,
  ShieldCheck,
  ShoppingBag,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import type { DailyRevenuePoint } from "@/components/admin/RevenueChart";
import { RevenueChartLoader } from "@/components/admin/RevenueChartLoader";
import { ErrorState } from "@/components/shared/ErrorState";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";

interface AdminDashboardMetrics {
  totalRevenue: number;
  completedOrdersCount: number;
  pendingApprovalOrdersCount: number;
  refundedOrdersCount: number;
  totalDepositsPaid: number;
  pendingDepositsCount: number;
  failedDepositsCount: number;
  activeProductsCount: number;
  outOfStockProductsCount: number;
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
      completedOrdersCount: 0,
      pendingApprovalOrdersCount: 0,
      refundedOrdersCount: 0,
      totalDepositsPaid: 0,
      pendingDepositsCount: 0,
      failedDepositsCount: 0,
      activeProductsCount: 0,
      outOfStockProductsCount: 0,
      registeredUsersCount: 0,
      bannedUsersCount: 0,
      series: buildEmptyLast14DaysSeries(nowMs),
    };
  }

  const rec = raw as Record<string, unknown>;
  return {
    totalRevenue: toSafeInt(rec.total_revenue),
    completedOrdersCount: toSafeInt(rec.completed_orders_count),
    pendingApprovalOrdersCount: toSafeInt(rec.pending_approval_orders_count),
    refundedOrdersCount: toSafeInt(rec.refunded_orders_count),
    totalDepositsPaid: toSafeInt(rec.total_deposits_paid),
    pendingDepositsCount: toSafeInt(rec.pending_deposits_count),
    failedDepositsCount: toSafeInt(rec.failed_deposits_count),
    activeProductsCount: toSafeInt(rec.active_products_count),
    outOfStockProductsCount: toSafeInt(rec.out_of_stock_products_count),
    registeredUsersCount: toSafeInt(rec.registered_users_count),
    bannedUsersCount: toSafeInt(rec.banned_users_count),
    series: parseDailySeries(rec.daily_series, nowMs),
  };
}

async function fetchDashboardSnapshot(supabase: SupabaseClient<Database>) {
  const nowMs = Date.now();
  const [integrityRes, metricsRes] = await Promise.all([
    supabase.from("wallet_integrity").select("*"),
    supabase.rpc("get_admin_dashboard_metrics"),
  ]);

  const discrepancies = integrityRes.data ?? [];
  const metrics = parseDashboardMetrics(
    metricsRes.error ? null : metricsRes.data,
    nowMs
  );

  return {
    discrepancies,
    metricsError: Boolean(metricsRes.error),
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
    totalRevenue,
    completedOrdersCount,
    pendingApprovalOrdersCount,
    refundedOrdersCount,
    totalDepositsPaid,
    pendingDepositsCount,
    activeProductsCount,
    outOfStockProductsCount,
    registeredUsersCount,
    bannedUsersCount,
    series,
  } = await fetchDashboardSnapshot(supabase);

  return (
    <main className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#A855F7]/30 bg-[#A855F7]/15">
            <ShieldCheck className="h-5 w-5 text-[#A855F7]" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#F8FAFC]">
              Tổng quan quản trị
            </h1>
            <p className="text-xs text-slate-400">
              Theo dõi doanh thu, nạp ví (ZaloPay &amp; chuyển khoản), đơn duyệt tay và tính toàn vẹn sổ cái ví.
            </p>
          </div>
        </div>

        <Link
          href="/admin/transactions?tab=audit"
          className="rounded-xl border border-white/10 bg-[#0F0B1A] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-[#A855F7]/40"
        >
          Xem nhật ký Audit
        </Link>
      </div>

      {/* Wallet Integrity Banner */}
      {discrepancies.length > 0 ? (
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
          <div className="overflow-x-auto rounded-xl border border-red-500/25 bg-[#06060A]/80">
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
                      <div>{row.email}</div>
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
      ) : (
        <div
          data-testid="wallet-integrity-ok"
          className="flex items-center gap-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-200"
        >
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
          <span>Sổ cái ví khớp 100% — 0 sai lệch</span>
        </div>
      )}

      {/* Operational Alerts (Pending Approval Orders / Out-of-stock / Pending Deposits / RPC fallback) */}
      {(metricsError ||
        pendingApprovalOrdersCount > 0 ||
        outOfStockProductsCount > 0 ||
        pendingDepositsCount > 0) && (
        <section
          aria-label="Cảnh báo vận hành"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          {pendingApprovalOrdersCount > 0 && (
            <Link
              href="/admin/orders?status=pending_approval"
              className="flex items-center justify-between gap-3 rounded-2xl border border-[#A855F7]/40 bg-[#A855F7]/15 p-4 text-xs text-purple-100 transition hover:border-[#A855F7]/70"
            >
              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#c084fc]" />
                <div>
                  <p className="font-semibold text-white">
                    {pendingApprovalOrdersCount.toLocaleString("vi-VN")} đơn hàng
                    đang chờ Admin duyệt
                  </p>
                  <p className="mt-0.5 text-purple-200/80">
                    Kiểm tra ghi chú khách hàng và bàn giao License Key ngay.
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-[#c084fc]" />
            </Link>
          )}

          {outOfStockProductsCount > 0 && (
            <Link
              href="/admin/products"
              className="flex items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-100 transition hover:border-amber-400/60"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div>
                  <p className="font-semibold text-amber-200">
                    {outOfStockProductsCount.toLocaleString("vi-VN")} sản phẩm
                    đang bán đã hết kho key
                  </p>
                  <p className="mt-0.5 text-amber-200/80">
                    Nhập thêm License Key để khách hàng có thể tiếp tục mua tự
                    động.
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-amber-300" />
            </Link>
          )}

          {pendingDepositsCount > 0 && (
            <Link
              href="/admin/transactions?status=pending"
              className="flex items-center justify-between gap-3 rounded-2xl border border-blue-500/35 bg-blue-500/10 p-4 text-xs text-blue-100 transition hover:border-blue-400/60"
            >
              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
                <div>
                  <p className="font-semibold text-blue-200">
                    {pendingDepositsCount.toLocaleString("vi-VN")} giao dịch nạp
                    tiền đang chờ xử lý
                  </p>
                  <p className="mt-0.5 text-blue-200/80">
                    Duyệt chuyển khoản ngân hàng hoặc đối soát ZaloPay tại mục
                    Giao dịch &amp; Audit.
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-blue-300" />
            </Link>
          )}

          {metricsError && (
            <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200 sm:col-span-2 lg:col-span-3">
              Không thể tải đầy đủ thống kê tổng hợp (get_admin_dashboard_metrics).
              Đang hiển thị số liệu dự phòng.
            </div>
          )}
        </section>
      )}

      {/* Quick Admin Shortcuts */}
      <section
        aria-label="Lối tắt quản trị nhanh"
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        <Link
          href="/admin/appearance#hero-content"
          className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0F0B1A] px-4 py-3.5 text-xs transition hover:border-[#A855F7]/50"
        >
          <div className="flex items-center gap-2.5">
            <Palette className="h-4 w-4 text-[#A855F7]" />
            <span className="font-semibold text-[#F8FAFC]">
              Ảnh, Tiêu đề &amp; Nội dung Hero
            </span>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>

        <Link
          href="/admin/appearance#social-support"
          className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0F0B1A] px-4 py-3.5 text-xs transition hover:border-[#A855F7]/50"
        >
          <div className="flex items-center gap-2.5">
            <Share2 className="h-4 w-4 text-cyan-400" />
            <span className="font-semibold text-[#F8FAFC]">
              Zalo · TikTok · Discord &amp; Hỗ trợ
            </span>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>

        <Link
          href="/admin/appearance#global-broadcast"
          className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0F0B1A] px-4 py-3.5 text-xs transition hover:border-[#A855F7]/50"
        >
          <div className="flex items-center gap-2.5">
            <Megaphone className="h-4 w-4 text-emerald-400" />
            <span className="font-semibold text-[#F8FAFC]">
              Thông báo tổng (Broadcast)
            </span>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>

        <Link
          href="/admin/products"
          className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0F0B1A] px-4 py-3.5 text-xs transition hover:border-[#A855F7]/50"
        >
          <div className="flex items-center gap-2.5">
            <Package className="h-4 w-4 text-amber-400" />
            <span className="font-semibold text-[#F8FAFC]">
              Sản phẩm, Kho Key &amp; Vượt link
            </span>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>

        <Link
          href="/admin/orders"
          className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0F0B1A] px-4 py-3.5 text-xs transition hover:border-[#A855F7]/50"
        >
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="h-4 w-4 text-purple-300" />
            <span className="font-semibold text-[#F8FAFC]">
              Quản lý Đơn hàng &amp; Duyệt Key
            </span>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>

        <Link
          href="/admin/users"
          className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0F0B1A] px-4 py-3.5 text-xs transition hover:border-[#A855F7]/50"
        >
          <div className="flex items-center gap-2.5">
            <Users className="h-4 w-4 text-sky-400" />
            <span className="font-semibold text-[#F8FAFC]">
              Quản lý User, Khóa &amp; Cộng/Trừ Ví
            </span>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>

        <Link
          href="/admin/transactions"
          className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0F0B1A] px-4 py-3.5 text-xs transition hover:border-[#A855F7]/50"
        >
          <div className="flex items-center gap-2.5">
            <Wallet className="h-4 w-4 text-emerald-300" />
            <span className="font-semibold text-[#F8FAFC]">
              Duyệt Nạp Ngân hàng &amp; Sổ cái
            </span>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>

        <Link
          href="/admin/settings"
          className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0F0B1A] px-4 py-3.5 text-xs transition hover:border-[#A855F7]/50"
        >
          <div className="flex items-center gap-2.5">
            <Settings className="h-4 w-4 text-[#3B82F6]" />
            <span className="font-semibold text-[#F8FAFC]">
              Logo, QR Ngân hàng &amp; Chính sách
            </span>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>
      </section>

      {/* KPI Summary Cards */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-white/10 bg-[#0F0B1A] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Tổng doanh thu</span>
            <TrendingUp className="h-4 w-4 text-[#A855F7]" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[#F8FAFC] tabular-nums">
            {totalRevenue.toLocaleString("vi-VN")} ₫
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0F0B1A] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Đơn hàng hoàn tất</span>
            <ShoppingBag className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[#F8FAFC] tabular-nums">
            {completedOrdersCount.toLocaleString("vi-VN")}
          </p>
          {pendingApprovalOrdersCount > 0 && (
            <p className="mt-1 text-[11px] text-amber-300">
              Chờ duyệt: {pendingApprovalOrdersCount.toLocaleString("vi-VN")}
            </p>
          )}
          {refundedOrdersCount > 0 && (
            <p className="mt-1 text-[11px] text-slate-400">
              Đã hoàn tiền: {refundedOrdersCount.toLocaleString("vi-VN")}
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0F0B1A] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Tổng tiền đã nạp ví</span>
            <Wallet className="h-4 w-4 text-[#3B82F6]" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[#F8FAFC] tabular-nums">
            {totalDepositsPaid.toLocaleString("vi-VN")} ₫
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0F0B1A] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Sản phẩm đang bán</span>
            <Package className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[#F8FAFC] tabular-nums">
            {activeProductsCount.toLocaleString("vi-VN")}
          </p>
          {outOfStockProductsCount > 0 && (
            <p className="mt-1 text-[11px] text-amber-300">
              Hết key: {outOfStockProductsCount.toLocaleString("vi-VN")}
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0F0B1A] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Người dùng đã đăng ký</span>
            <Users className="h-4 w-4 text-purple-300" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[#F8FAFC] tabular-nums">
            {registeredUsersCount.toLocaleString("vi-VN")}
          </p>
          {bannedUsersCount > 0 && (
            <p className="mt-1 text-[11px] text-red-300">
              Đang khóa: {bannedUsersCount.toLocaleString("vi-VN")}
            </p>
          )}
        </div>
      </section>

      {/* 14-day Revenue & Deposit Time-Series Chart */}
      <section className="rounded-2xl border border-white/10 bg-[#0F0B1A] p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#F8FAFC]">
              Doanh thu &amp; Nạp ví 14 ngày gần nhất
            </h2>
            <p className="text-xs text-slate-400">
              Thống kê theo múi giờ Việt Nam (UTC+7), đơn vị VND.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#A855F7]" />
              Doanh thu đơn hàng
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#3B82F6]" />
              Nạp ví ZaloPay
            </span>
          </div>
        </div>

        <RevenueChartLoader data={series} />
      </section>
    </main>
  );
}

export default function AdminHomePage() {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <AdminDashboardContent />
    </Suspense>
  );
}

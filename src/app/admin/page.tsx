import {
  AlertTriangle,
  CheckCircle2,
  Package,
  ShieldCheck,
  ShoppingBag,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import Loading from "@/app/loading";
import type { DailyRevenuePoint } from "@/components/admin/RevenueChart";
import { RevenueChartLoader } from "@/components/admin/RevenueChartLoader";
import { ErrorState } from "@/components/shared/ErrorState";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";

function getVnDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function buildLast14DaysSeries(
  orders: { total_amount: number; created_at: string }[],
  deposits: { amount: number; created_at: string }[],
  nowMs: number
): DailyRevenuePoint[] {
  const points: DailyRevenuePoint[] = [];
  const byKey = new Map<string, DailyRevenuePoint>();

  for (let offset = 13; offset >= 0; offset -= 1) {
    const dayDate = new Date(nowMs - offset * 24 * 60 * 60 * 1000);
    const dateKey = getVnDateKey(dayDate);
    const [, mm = "01", dd = "01"] = dateKey.split("-");
    const point: DailyRevenuePoint = {
      dateKey,
      label: `${dd}/${mm}`,
      revenue: 0,
      deposits: 0,
    };
    points.push(point);
    byKey.set(dateKey, point);
  }

  for (const order of orders) {
    const key = getVnDateKey(new Date(order.created_at));
    const target = byKey.get(key);
    if (target) {
      target.revenue += order.total_amount;
    }
  }

  for (const dep of deposits) {
    const key = getVnDateKey(new Date(dep.created_at));
    const target = byKey.get(key);
    if (target) {
      target.deposits += dep.amount;
    }
  }

  return points;
}

async function fetchDashboardSnapshot(supabase: SupabaseClient<Database>) {
  const nowMs = Date.now();
  const fourteenDaysAgoIso = new Date(
    nowMs - 15 * 24 * 60 * 60 * 1000
  ).toISOString();

  const [
    integrityRes,
    completedOrdersRes,
    paidDepositsRes,
    activeProductsRes,
    usersCountRes,
  ] = await Promise.all([
    supabase.from("wallet_integrity").select("*"),
    supabase
      .from("orders")
      .select("total_amount, created_at")
      .eq("status", "completed"),
    supabase
      .from("deposits")
      .select("amount, created_at")
      .eq("status", "paid"),
    supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("is_visible", true)
      .eq("is_on_sale", true),
    supabase.from("profiles").select("id", { count: "exact", head: true }),
  ]);

  const discrepancies = integrityRes.data ?? [];
  const completedOrders = completedOrdersRes.data ?? [];
  const paidDeposits = paidDepositsRes.data ?? [];

  const totalRevenue = completedOrders.reduce(
    (sum, row) => sum + row.total_amount,
    0
  );
  const completedOrdersCount = completedOrders.length;
  const totalDepositsPaid = paidDeposits.reduce(
    (sum, row) => sum + row.amount,
    0
  );
  const activeProductsCount = activeProductsRes.count ?? 0;
  const registeredUsersCount = usersCountRes.count ?? 0;

  const recentOrders = completedOrders.filter(
    (o) => o.created_at >= fourteenDaysAgoIso
  );
  const recentDeposits = paidDeposits.filter(
    (d) => d.created_at >= fourteenDaysAgoIso
  );
  const series = buildLast14DaysSeries(recentOrders, recentDeposits, nowMs);

  return {
    discrepancies,
    totalRevenue,
    completedOrdersCount,
    totalDepositsPaid,
    activeProductsCount,
    registeredUsersCount,
    series,
  };
}

async function AdminDashboardContent() {
  const access = await getAdminPageAccessOrRedirect();
  if (!access.allowed) {
    return null;
  }

  const supabase = await tryCreateClient();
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
    totalRevenue,
    completedOrdersCount,
    totalDepositsPaid,
    activeProductsCount,
    registeredUsersCount,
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
              Theo dõi doanh thu, nạp ví ZaloPay, sản phẩm và tính toàn vẹn sổ cái ví.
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
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0F0B1A] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Tổng nạp ZaloPay</span>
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
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0F0B1A] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Người dùng đã đăng ký</span>
            <Users className="h-4 w-4 text-purple-300" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[#F8FAFC] tabular-nums">
            {registeredUsersCount.toLocaleString("vi-VN")}
          </p>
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
    <Suspense fallback={<Loading />}>
      <AdminDashboardContent />
    </Suspense>
  );
}

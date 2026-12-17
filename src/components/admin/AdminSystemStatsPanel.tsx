import {
  Activity,
  ArrowRight,
  Bell,
  CheckCircle2,
  Cpu,
  Database,
  Landmark,
  Server,
  ShieldAlert,
  ShieldCheck,
  Store,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { formatUptimeVi } from "@/lib/admin/product-analytics";

export interface AdminSystemStatsData {
  // Tài chính & Hiệu suất đơn hàng
  totalRevenue: number;
  totalCost: number;
  netProfit: number;
  grossMarginPercent: number | null;
  averageOrderValue: number;
  orderCompletionRate: number | null;
  completedOrdersCount: number;
  refundedOrdersCount: number;
  // Nghĩa vụ Ví & Dòng tiền
  totalMemberRealBalance: number;
  totalMemberBonusBalance: number;
  totalDepositsPaid: number;
  totalWithdrawnCompleted: number;
  pendingWithdrawalAmount: number;
  netCashFlow: number;
  // Phân bổ kênh bán (30 ngày gần nhất)
  shopRevenue: number;
  shopOrdersCount: number;
  sellerRevenue: number;
  sellerOrdersCount: number;
  // Quy mô tài khoản & hỗ trợ
  totalUsers: number;
  activeSellersCount: number;
  staffCount: number;
  bannedUsersCount: number;
  openTicketsCount: number;
  // Hạ tầng & Tích hợp (chỉ boolean/enum an toàn, 0 secret)
  walletDiscrepancyCount: number;
  heapUsedMb: number;
  rssMb: number;
  memoryBudgetMb: number;
  uptimeSeconds: number;
  bankWebhookConfigured: boolean;
  bankWebhookProvider: string | null;
  turnstileConfigured: boolean;
  telegramAlertEnabled: boolean;
  discordAlertEnabled: boolean;
  redisConfigured: boolean;
}

export function AdminSystemStatsPanel({
  data,
}: {
  data: AdminSystemStatsData;
}) {
  const totalChannelRevenue = data.shopRevenue + data.sellerRevenue;
  const shopPercent =
    totalChannelRevenue > 0
      ? Math.round((data.shopRevenue / totalChannelRevenue) * 1000) / 10
      : 0;
  const sellerPercent =
    totalChannelRevenue > 0
      ? Math.max(0, Math.round((100 - shopPercent) * 10) / 10)
      : 0;

  const totalCustodiedWallet =
    data.totalMemberRealBalance + data.totalMemberBonusBalance;

  const rssPercent =
    data.memoryBudgetMb > 0
      ? Math.min(100, Math.round((data.rssMb / data.memoryBudgetMb) * 100))
      : 0;
  const memBarTone =
    rssPercent >= 85
      ? "bg-rose-500"
      : rssPercent >= 70
        ? "bg-amber-400"
        : "bg-emerald-400";

  const alertChannelsLabel =
    data.telegramAlertEnabled && data.discordAlertEnabled
      ? "Telegram + Discord"
      : data.telegramAlertEnabled
        ? "Telegram"
        : data.discordAlertEnabled
          ? "Discord"
          : "Chưa bật";

  const alertConfigured = data.telegramAlertEnabled || data.discordAlertEnabled;

  return (
    <section
      aria-label="Thống kê Hệ thống & Tài chính Quản trị"
      className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#1447E6]/35 bg-[#1447E6]/15">
            <Server className="h-4 w-4 text-[#1447E6]" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 sm:text-base">
              Tài chính &amp; Tình trạng Hệ thống
            </h2>
            <p className="text-[11px] text-slate-500">
              Tóm tắt lợi nhuận, số dư ví khách hàng, doanh thu theo kênh và tình trạng máy chủ.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link
            href="/admin/settings"
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-800 transition hover:border-slate-200 hover:text-slate-900"
          >
            <span>Cấu hình tích hợp</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* 1. 4 Financial & Custody Telemetry Cards */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Biên lợi nhuận &amp; Giá vốn</span>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-lg font-bold text-emerald-700 tabular-nums">
            {data.grossMarginPercent !== null ? `${data.grossMarginPercent}%` : "—"}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            Lãi ròng:{" "}
            <span className="text-slate-800">
              {data.netProfit.toLocaleString("vi-VN")} ₫
            </span>{" "}
            · Vốn: {data.totalCost.toLocaleString("vi-VN")} ₫
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Giá trị đơn trung bình</span>
            <Activity className="h-4 w-4 text-slate-500" />
          </div>
          <p className="mt-2 font-mono text-lg font-bold text-slate-900 tabular-nums">
            {data.averageOrderValue.toLocaleString("vi-VN")} ₫
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            Tỷ lệ hoàn tất:{" "}
            <span className="text-emerald-700">
              {data.orderCompletionRate !== null
                ? `${data.orderCompletionRate}%`
                : "—"}
            </span>{" "}
            ({data.completedOrdersCount}/{data.completedOrdersCount + data.refundedOrdersCount})
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Tổng số dư ví khách hàng</span>
            <Wallet className="h-4 w-4 text-[#1447E6]" />
          </div>
          <p className="mt-2 font-mono text-lg font-bold text-slate-900 tabular-nums">
            {totalCustodiedWallet.toLocaleString("vi-VN")} ₫
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            Ví thực: {data.totalMemberRealBalance.toLocaleString("vi-VN")} ₫ · Thưởng:{" "}
            {data.totalMemberBonusBalance.toLocaleString("vi-VN")} ₫
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Chênh lệch Nạp / Rút</span>
            <Landmark className="h-4 w-4 text-slate-500" />
          </div>
          <p
            className={`mt-2 font-mono text-lg font-bold tabular-nums ${
              data.netCashFlow >= 0 ? "text-slate-900" : "text-rose-700 dark:text-rose-300"
            }`}
          >
            {data.netCashFlow >= 0 ? "+" : ""}
            {data.netCashFlow.toLocaleString("vi-VN")} ₫
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            Đã rút: {data.totalWithdrawnCompleted.toLocaleString("vi-VN")} ₫
            {data.pendingWithdrawalAmount > 0
              ? ` · Chờ duyệt: ${data.pendingWithdrawalAmount.toLocaleString("vi-VN")} ₫`
              : ""}
          </p>
        </div>
      </div>

      {/* 2. Channel Revenue Share + Account Ecosystem */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <Store className="h-4 w-4 text-[#1447E6]" />
              <span>Doanh thu Shop vs Đối tác (30 ngày)</span>
            </div>
            <Link
              href="/admin/sellers"
              className="text-[11px] font-medium text-[#1447E6] hover:underline"
            >
              Mở Trung tâm Seller →
            </Link>
          </div>

          <div
            role="img"
            aria-label={
              totalChannelRevenue > 0
                ? `Tỷ trọng doanh thu: Shop ${shopPercent}%, Đối tác Seller ${sellerPercent}%`
                : "Chưa có doanh thu 30 ngày"
            }
            className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#272D3D]"
          >
            <div className="flex h-full w-full">
              {shopPercent > 0 && (
                <div
                  style={{ width: `${shopPercent}%` }}
                  className="h-full bg-[#1447E6] transition-all"
                />
              )}
              {sellerPercent > 0 && (
                <div
                  style={{ width: `${sellerPercent}%` }}
                  className="h-full bg-cyan-400 transition-all"
                />
              )}
            </div>
          </div>

          <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
              <span className="flex items-center gap-2 text-slate-600">
                <span className="h-2.5 w-2.5 rounded-full bg-[#1447E6]" />
                <span>Shop chính chủ ({shopPercent}%)</span>
              </span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {data.shopRevenue.toLocaleString("vi-VN")} ₫ ({data.shopOrdersCount} đơn)
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
              <span className="flex items-center gap-2 text-slate-600">
                <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" />
                <span>Đối tác Seller ({sellerPercent}%)</span>
              </span>
              <span className="font-mono font-semibold text-sky-700 tabular-nums">
                {data.sellerRevenue.toLocaleString("vi-VN")} ₫ ({data.sellerOrdersCount} đơn)
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 lg:col-span-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
            <span className="flex items-center gap-2">
              <Users className="h-4 w-4 text-sky-400" />
              <span>Tài khoản &amp; Hỗ trợ</span>
            </span>
            <Link
              href="/admin/users"
              className="text-[11px] font-medium text-[#1447E6] hover:underline"
            >
              Quản lý User →
            </Link>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
              <p className="text-[11px] text-slate-500">Tổng tài khoản</p>
              <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                {data.totalUsers.toLocaleString("vi-VN")}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
              <p className="text-[11px] text-slate-500">Seller hoạt động</p>
              <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                {data.activeSellersCount}
                <span className="ml-1 text-[10px] font-normal text-slate-500">
                  · {data.staffCount} staff
                </span>
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
              <p className="text-[11px] text-slate-500">Tài khoản bị khóa</p>
              <p
                className={`font-mono text-sm font-bold tabular-nums ${
                  data.bannedUsersCount > 0 ? "text-rose-700 dark:text-rose-300" : "text-slate-800"
                }`}
              >
                {data.bannedUsersCount}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
              <p className="text-[11px] text-slate-500">Ticket đang mở</p>
              <p
                className={`font-mono text-sm font-bold tabular-nums ${
                  data.openTicketsCount > 0 ? "text-amber-800 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300"
                }`}
              >
                {data.openTicketsCount}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Runtime Memory, Ledger Integrity & Integration Health */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="grid gap-4 lg:grid-cols-12 lg:items-center">
          <div className="space-y-2 lg:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-2 font-semibold text-slate-900">
                <Cpu className="h-4 w-4 text-[#1447E6]" />
                <span>Bộ nhớ máy chủ (Giới hạn {data.memoryBudgetMb} MB)</span>
              </span>
              <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                Hoạt động: {formatUptimeVi(data.uptimeSeconds)}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#272D3D]">
              <div
                style={{ width: `${rssPercent}%` }}
                className={`h-full transition-all ${memBarTone}`}
              />
            </div>
            <p className="font-mono text-[11px] text-slate-500 tabular-nums">
              Đang dùng: <strong className="text-slate-900">{data.rssMb} MB</strong> ({rssPercent}%) ·
              Ứng dụng: <strong className="text-slate-800">{data.heapUsedMb} MB</strong>
            </p>
          </div>

          <div className="grid gap-2 text-[11px] sm:grid-cols-3 lg:col-span-7">
            <div
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
                data.walletDiscrepancyCount === 0
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
              }`}
            >
              {data.walletDiscrepancyCount === 0 ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              )}
              <div className="min-w-0">
                <p className="font-semibold">Sổ cái ví</p>
                <p className="truncate text-[10px] opacity-85">
                  {data.walletDiscrepancyCount === 0
                    ? "Khớp 100%"
                    : `${data.walletDiscrepancyCount} sai lệch`}
                </p>
              </div>
            </div>

            <div
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
                data.bankWebhookConfigured
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-300"
              }`}
            >
              <Landmark className="h-3.5 w-3.5 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold">Nạp ngân hàng tự động</p>
                <p className="truncate text-[10px] opacity-85">
                  {data.bankWebhookConfigured
                    ? data.bankWebhookProvider?.startsWith("SEPAY")
                      ? "Đang bật (SePay)"
                      : data.bankWebhookProvider?.startsWith("CASSO")
                        ? "Đang bật (Casso)"
                        : "Đang bật"
                    : "Duyệt thủ công"}
                </p>
              </div>
            </div>

            <div
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
                data.turnstileConfigured
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-300"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold">Chống Bot đăng nhập</p>
                <p className="truncate text-[10px] opacity-85">
                  {data.turnstileConfigured ? "Đang bật" : "Mặc định"}
                </p>
              </div>
            </div>

            <div
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
                alertConfigured
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-slate-200 bg-white text-slate-600"
              }`}
            >
              <Bell className="h-3.5 w-3.5 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold">Thông báo tự động</p>
                <p className="truncate text-[10px] opacity-85">
                  {alertChannelsLabel}
                </p>
              </div>
            </div>

            <div
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
                data.redisConfigured
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-slate-200 bg-white text-slate-600"
              }`}
            >
              <Database className="h-3.5 w-3.5 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold">Bộ nhớ đệm &amp; Chống spam</p>
                <p className="truncate text-[10px] opacity-85">
                  {data.redisConfigured ? "Đã kết nối Redis" : "Chạy mặc định"}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

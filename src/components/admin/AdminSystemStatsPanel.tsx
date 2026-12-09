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
  zaloPayConfigured: boolean;
  zaloPayEnvironment: "production" | "sandbox" | "unconfigured";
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
      className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121217] p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#8B5CF6]/35 bg-[#8B5CF6]/15">
            <Server className="h-4 w-4 text-[#c084fc]" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#FAFAFA] sm:text-base">
              Thống kê Hệ thống, Tài chính &amp; Hạ tầng (Chỉ Admin)
            </h2>
            <p className="text-[11px] text-zinc-400">
              Toàn cảnh biên lợi nhuận, nghĩa vụ ví lưu ký, tỷ trọng Shop vs Đối tác và sức khỏe runtime Render.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link
            href="/admin/settings"
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-white/10 bg-[#09090B] px-3 py-1.5 font-medium text-zinc-200 transition hover:border-white/25 hover:text-white"
          >
            <span>Cấu hình tích hợp</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* 1. 4 Financial & Custody Telemetry Cards */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-white/[0.07] bg-[#09090B] p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Biên lợi nhuận &amp; Giá vốn</span>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-lg font-bold text-emerald-300 tabular-nums">
            {data.grossMarginPercent !== null ? `${data.grossMarginPercent}%` : "—"}
          </p>
          <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
            Lãi ròng:{" "}
            <span className="text-zinc-200">
              {data.netProfit.toLocaleString("vi-VN")} ₫
            </span>{" "}
            · Vốn: {data.totalCost.toLocaleString("vi-VN")} ₫
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#09090B] p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Giá trị đơn TB (AOV)</span>
            <Activity className="h-4 w-4 text-cyan-400" />
          </div>
          <p className="mt-2 font-mono text-lg font-bold text-[#FAFAFA] tabular-nums">
            {data.averageOrderValue.toLocaleString("vi-VN")} ₫
          </p>
          <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
            Tỷ lệ hoàn tất:{" "}
            <span className="text-emerald-300">
              {data.orderCompletionRate !== null
                ? `${data.orderCompletionRate}%`
                : "—"}
            </span>{" "}
            ({data.completedOrdersCount}/{data.completedOrdersCount + data.refundedOrdersCount})
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#09090B] p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Tổng ví khách đang lưu ký</span>
            <Wallet className="h-4 w-4 text-[#c084fc]" />
          </div>
          <p className="mt-2 font-mono text-lg font-bold text-[#c084fc] tabular-nums">
            {totalCustodiedWallet.toLocaleString("vi-VN")} ₫
          </p>
          <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
            Ví thực: {data.totalMemberRealBalance.toLocaleString("vi-VN")} ₫ · Thưởng:{" "}
            {data.totalMemberBonusBalance.toLocaleString("vi-VN")} ₫
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#09090B] p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Lưu chuyển Nạp / Rút ròng</span>
            <Landmark className="h-4 w-4 text-amber-300" />
          </div>
          <p
            className={`mt-2 font-mono text-lg font-bold tabular-nums ${
              data.netCashFlow >= 0 ? "text-emerald-300" : "text-rose-300"
            }`}
          >
            {data.netCashFlow >= 0 ? "+" : ""}
            {data.netCashFlow.toLocaleString("vi-VN")} ₫
          </p>
          <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
            Đã rút: {data.totalWithdrawnCompleted.toLocaleString("vi-VN")} ₫
            {data.pendingWithdrawalAmount > 0
              ? ` · Chờ duyệt: ${data.pendingWithdrawalAmount.toLocaleString("vi-VN")} ₫`
              : ""}
          </p>
        </div>
      </div>

      {/* 2. Channel Revenue Share + Account Ecosystem */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-white/[0.07] bg-[#09090B] p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#FAFAFA]">
              <Store className="h-4 w-4 text-indigo-300" />
              <span>Tỷ trọng doanh thu Shop vs Đối tác Seller (30 ngày)</span>
            </div>
            <Link
              href="/admin/sellers"
              className="text-[11px] font-medium text-[#c084fc] hover:underline"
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
            className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]"
          >
            <div className="flex h-full w-full">
              {shopPercent > 0 && (
                <div
                  style={{ width: `${shopPercent}%` }}
                  className="h-full bg-[#8B5CF6] transition-all"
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
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#121217] px-3 py-2">
              <span className="flex items-center gap-2 text-zinc-300">
                <span className="h-2.5 w-2.5 rounded-full bg-[#8B5CF6]" />
                <span>Shop chính chủ ({shopPercent}%)</span>
              </span>
              <span className="font-mono font-semibold text-white tabular-nums">
                {data.shopRevenue.toLocaleString("vi-VN")} ₫ ({data.shopOrdersCount} đơn)
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#121217] px-3 py-2">
              <span className="flex items-center gap-2 text-zinc-300">
                <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" />
                <span>Đối tác Seller ({sellerPercent}%)</span>
              </span>
              <span className="font-mono font-semibold text-cyan-200 tabular-nums">
                {data.sellerRevenue.toLocaleString("vi-VN")} ₫ ({data.sellerOrdersCount} đơn)
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#09090B] p-4 lg:col-span-5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#FAFAFA]">
            <span className="flex items-center gap-2">
              <Users className="h-4 w-4 text-sky-400" />
              <span>Hệ sinh thái tài khoản &amp; Hỗ trợ</span>
            </span>
            <Link
              href="/admin/users"
              className="text-[11px] font-medium text-[#c084fc] hover:underline"
            >
              Quản lý User →
            </Link>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4 lg:grid-cols-2">
            <div className="rounded-lg border border-white/[0.06] bg-[#121217] px-3 py-2">
              <p className="text-[11px] text-zinc-400">Tổng tài khoản</p>
              <p className="font-mono text-sm font-bold text-white tabular-nums">
                {data.totalUsers.toLocaleString("vi-VN")}
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-[#121217] px-3 py-2">
              <p className="text-[11px] text-zinc-400">Seller hoạt động</p>
              <p className="font-mono text-sm font-bold text-cyan-300 tabular-nums">
                {data.activeSellersCount}
                <span className="ml-1 text-[10px] font-normal text-zinc-400">
                  · {data.staffCount} staff
                </span>
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-[#121217] px-3 py-2">
              <p className="text-[11px] text-zinc-400">Tài khoản bị khóa</p>
              <p
                className={`font-mono text-sm font-bold tabular-nums ${
                  data.bannedUsersCount > 0 ? "text-rose-300" : "text-zinc-200"
                }`}
              >
                {data.bannedUsersCount}
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-[#121217] px-3 py-2">
              <p className="text-[11px] text-zinc-400">Ticket đang mở</p>
              <p
                className={`font-mono text-sm font-bold tabular-nums ${
                  data.openTicketsCount > 0 ? "text-amber-300" : "text-emerald-300"
                }`}
              >
                {data.openTicketsCount}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Runtime Memory, Ledger Integrity & Integration Health */}
      <div className="rounded-xl border border-white/[0.07] bg-[#09090B] p-4">
        <div className="grid gap-4 lg:grid-cols-12 lg:items-center">
          <div className="space-y-2 lg:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-2 font-semibold text-[#FAFAFA]">
                <Cpu className="h-4 w-4 text-violet-300" />
                <span>Tài nguyên Node.js (Render Limit {data.memoryBudgetMb} MB)</span>
              </span>
              <span className="font-mono text-[11px] text-zinc-300 tabular-nums">
                Uptime: {formatUptimeVi(data.uptimeSeconds)}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                style={{ width: `${rssPercent}%` }}
                className={`h-full transition-all ${memBarTone}`}
              />
            </div>
            <p className="font-mono text-[11px] text-zinc-400 tabular-nums">
              RSS: <strong className="text-white">{data.rssMb} MB</strong> ({rssPercent}%) ·
              Heap: <strong className="text-zinc-200">{data.heapUsedMb} MB</strong>
            </p>
          </div>

          <div className="grid gap-2 text-[11px] sm:grid-cols-3 lg:col-span-7">
            <div
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
                data.walletDiscrepancyCount === 0
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-200"
                  : "border-rose-500/35 bg-rose-500/10 text-rose-200"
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
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-200"
                  : "border-amber-500/25 bg-amber-500/10 text-amber-200"
              }`}
            >
              <Landmark className="h-3.5 w-3.5 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold">Bank Webhook</p>
                <p className="truncate text-[10px] opacity-85">
                  {data.bankWebhookConfigured
                    ? data.bankWebhookProvider ?? "Đã kích hoạt"
                    : "Duyệt nạp thủ công"}
                </p>
              </div>
            </div>

            <div
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
                data.zaloPayConfigured
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-200"
                  : "border-white/10 bg-[#121217] text-zinc-300"
              }`}
            >
              <Wallet className="h-3.5 w-3.5 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold">ZaloPay API</p>
                <p className="truncate text-[10px] opacity-85">
                  {data.zaloPayEnvironment === "production"
                    ? "Production"
                    : data.zaloPayEnvironment === "sandbox"
                      ? "Sandbox"
                      : "Chưa gắn key"}
                </p>
              </div>
            </div>

            <div
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
                data.turnstileConfigured
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-200"
                  : "border-amber-500/25 bg-amber-500/10 text-amber-200"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold">Turnstile Anti-Bot</p>
                <p className="truncate text-[10px] opacity-85">
                  {data.turnstileConfigured ? "Đang bật" : "Fallback Rate-limit"}
                </p>
              </div>
            </div>

            <div
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
                alertConfigured
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-200"
                  : "border-white/10 bg-[#121217] text-zinc-300"
              }`}
            >
              <Bell className="h-3.5 w-3.5 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold">Bot cảnh báo</p>
                <p className="truncate text-[10px] opacity-85">
                  {alertChannelsLabel}
                </p>
              </div>
            </div>

            <div
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
                data.redisConfigured
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-200"
                  : "border-white/10 bg-[#121217] text-zinc-300"
              }`}
            >
              <Database className="h-3.5 w-3.5 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold">Upstash Redis</p>
                <p className="truncate text-[10px] opacity-85">
                  {data.redisConfigured ? "Distributed Limit" : "In-Memory Fallback"}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Package,
  Palette,
  Settings,
  ShieldCheck,
  ShoppingBag,
  TicketPercent,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import {
  AdminQuickApprovalHub,
  type HubOpenTicket,
  type HubPendingDeposit,
  type HubPendingOrder,
} from "@/components/admin/AdminQuickApprovalHub";
import { AdminDailyAnnouncementCard } from "@/components/admin/AdminDailyAnnouncementCard";
import type { DailyRevenuePoint } from "@/components/admin/RevenueChart";
import { RevenueChartLoader } from "@/components/admin/RevenueChartLoader";
import { AnimatedMetricValue } from "@/components/motion/MotionPrimitives";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { getCachedAdminPendingCounts } from "@/lib/admin/pending-counts";
import { evaluateStaffAccess, getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { formatAccountHandle } from "@/lib/auth/username";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import { parseProductSnapshot } from "@/lib/validation/order";
import type { SupabaseClient } from "@supabase/supabase-js";

export const metadata: Metadata = {
  title: "Tổng quan Quản trị | Admin",
};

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
  unmatchedTransfersCount: number;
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
      unmatchedTransfersCount: 0,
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
    unmatchedTransfersCount: toSafeInt(rec.unmatched_transfers_count),
    failedDepositsCount: toSafeInt(rec.failed_deposits_count),
    activeProductsCount: toSafeInt(rec.active_products_count),
    outOfStockProductsCount: toSafeInt(rec.out_of_stock_products_count),
    lowStockProductsCount: toSafeInt(rec.low_stock_products_count),
    registeredUsersCount: toSafeInt(rec.registered_users_count),
    bannedUsersCount: toSafeInt(rec.banned_users_count),
    series: parseDailySeries(rec.daily_series, nowMs),
  };
}

function extractStringRecord(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: Record<string, string> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof val === "string" && val.trim()) {
      result[key] = val.trim();
    }
  }
  return result;
}

type RawDashboardSearchParams = Record<string, string | string[] | undefined>;

function readDashParam(params: RawDashboardSearchParams, key: string): string {
  const val = params[key];
  if (typeof val === "string") return val.trim();
  if (Array.isArray(val) && typeof val[0] === "string") return val[0].trim();
  return "";
}

async function fetchDashboardSnapshot(
  supabase: SupabaseClient<Database>,
  perms: {
    isOwnerAdmin: boolean;
    canOrders: boolean;
    canDeposits: boolean;
  },
  deepLinks?: {
    approveDepositId?: string;
    deliverOrderId?: string;
  }
) {
  const nowMs = Date.now();
  const [
    integrityRes,
    metricsRes,
    sharedPendingCounts,
    pendingOrdersRes,
    pendingDepositsRes,
    openTicketsListRes,
    deepOrderRes,
    deepDepositRes,
  ] = await Promise.all([
    perms.isOwnerAdmin
      ? supabase.from("wallet_integrity").select("*")
      : Promise.resolve({ data: [], error: null }),
    supabase.rpc("get_admin_dashboard_metrics"),
    getCachedAdminPendingCounts(perms.canOrders, perms.canDeposits),
    perms.canOrders
      ? supabase
          .from("orders")
          .select(
            "id, order_code, user_id, product_id, quantity, total_amount, status, customer_note, service_inputs, product_snapshot, created_at"
          )
          .eq("fulfillment_mode", "manual")
          .in("status", ["pending_approval", "in_progress"])
          .order("created_at", { ascending: false })
          .limit(8)
      : Promise.resolve({ data: [], error: null }),
    perms.canDeposits
      ? supabase
          .from("deposits")
          .select(
            "id, user_id, amount, transfer_note, user_note, app_trans_id, created_at"
          )
          .eq("status", "pending")
          .order("created_at", { ascending: false })
          .limit(8)
      : Promise.resolve({ data: [], error: null }),
    perms.canOrders
      ? supabase
          .from("support_tickets")
          .select("id, ticket_code, user_id, subject, category, status, last_message_at")
          .in("status", ["open", "member_replied"])
          .order("last_message_at", { ascending: false })
          .limit(6)
      : Promise.resolve({ data: [], error: null }),
    perms.canOrders && deepLinks?.deliverOrderId
      ? supabase
          .from("orders")
          .select(
            "id, order_code, user_id, product_id, quantity, total_amount, status, customer_note, service_inputs, product_snapshot, created_at"
          )
          .eq("id", deepLinks.deliverOrderId)
          .in("status", ["pending_approval", "in_progress"])
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    perms.canDeposits && deepLinks?.approveDepositId
      ? supabase
          .from("deposits")
          .select(
            "id, user_id, amount, transfer_note, user_note, app_trans_id, created_at"
          )
          .eq("id", deepLinks.approveDepositId)
          .eq("status", "pending")
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  const rawOrdersBase = pendingOrdersRes.data ?? [];
  const rawOrders =
    deepOrderRes.data && !rawOrdersBase.some((o) => o.id === deepOrderRes.data!.id)
      ? [deepOrderRes.data, ...rawOrdersBase]
      : rawOrdersBase;

  const rawDepositsBase = pendingDepositsRes.data ?? [];
  const rawDeposits =
    deepDepositRes.data &&
    !rawDepositsBase.some((d) => d.id === deepDepositRes.data!.id)
      ? [deepDepositRes.data, ...rawDepositsBase]
      : rawDepositsBase;

  const rawTickets = openTicketsListRes.data ?? [];

  const userIds = Array.from(
    new Set([
      ...rawOrders.map((o) => o.user_id),
      ...rawDeposits.map((d) => d.user_id),
      ...rawTickets.map((t) => t.user_id),
    ])
  );
  const productIds = Array.from(new Set(rawOrders.map((o) => o.product_id)));

  const [profilesRes, productsRes] = await Promise.all([
    userIds.length > 0
      ? supabase
          .from("profiles")
          .select("id, username, email")
          .in("id", userIds)
      : Promise.resolve({ data: [], error: null }),
    productIds.length > 0
      ? supabase.from("products").select("id, name").in("id", productIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const handleMap = new Map(
    (profilesRes.data ?? []).map((p) => [p.id, formatAccountHandle(p)])
  );
  const productMap = new Map(
    (productsRes.data ?? []).map((p) => [p.id, p.name])
  );

  const pendingOrders: HubPendingOrder[] = rawOrders.map((o) => {
    const snap = parseProductSnapshot(o.product_snapshot);
    const serviceFromCol = extractStringRecord(o.service_inputs);
    const serviceFromSnap = extractStringRecord(snap.service_inputs);
    return {
      id: o.id,
      order_code: o.order_code,
      buyerHandle: handleMap.get(o.user_id) ?? "member",
      productName: productMap.get(o.product_id) ?? snap.name ?? "Sản phẩm số",
      quantity: o.quantity,
      total_amount: o.total_amount,
      status: o.status,
      customer_note: o.customer_note ?? null,
      service_inputs:
        Object.keys(serviceFromCol).length > 0
          ? serviceFromCol
          : serviceFromSnap,
      created_at: o.created_at,
    };
  });

  const pendingDeposits: HubPendingDeposit[] = rawDeposits.map((d) => ({
    id: d.id,
    buyerHandle: handleMap.get(d.user_id) ?? "member",
    amount: d.amount,
    transfer_note: d.transfer_note ?? null,
    user_note: d.user_note ?? null,
    app_trans_id: d.app_trans_id,
    created_at: d.created_at,
  }));

  const openTickets: HubOpenTicket[] = rawTickets.map((t) => ({
    id: t.id,
    ticket_code: t.ticket_code,
    buyerHandle: handleMap.get(t.user_id) ?? "member",
    subject: t.subject,
    category: t.category,
    status: t.status,
    last_message_at: t.last_message_at,
  }));

  const discrepancies = integrityRes.data ?? [];
  const metrics = parseDashboardMetrics(
    metricsRes.error ? null : metricsRes.data,
    nowMs
  );
  const openTicketsCount = sharedPendingCounts.tickets;
  const pendingManualOrdersCount = sharedPendingCounts.orders;

  return {
    discrepancies,
    metricsError: Boolean(metricsRes.error),
    openTicketsCount,
    pendingManualOrdersCount,
    pendingOrders,
    pendingDeposits,
    openTickets,
    ...metrics,
  };
}

async function AdminDashboardContent({
  searchParamsPromise,
}: {
  searchParamsPromise?: Promise<RawDashboardSearchParams>;
}) {
  const [access, supabase, rawParams] = await Promise.all([
    getAdminPageAccessOrRedirect(),
    tryCreateClient(),
    searchParamsPromise ?? Promise.resolve({} as RawDashboardSearchParams),
  ]);
  if (!access.allowed) {
    forbidden();
  }

  if (!supabase) {
    return (
      <ErrorState
        title="Chưa cấu hình cơ sở dữ liệu"
        message="Không thể tải số liệu quản trị do thiếu biến môi trường Supabase."
      />
    );
  }

  const isOwnerAdmin = access.ctx.profile.role === "admin";
  const canOrders = evaluateStaffAccess(
    access.ctx.profile,
    "manage_orders"
  ).ok;
  const canDeposits = evaluateStaffAccess(
    access.ctx.profile,
    "manage_deposits"
  ).ok;
  const canProducts = evaluateStaffAccess(
    access.ctx.profile,
    "manage_products"
  ).ok;
  const canKeys = evaluateStaffAccess(access.ctx.profile, "manage_keys").ok;
  const canReviews = evaluateStaffAccess(
    access.ctx.profile,
    "manage_reviews"
  ).ok;
  const canUsers = evaluateStaffAccess(access.ctx.profile, "manage_users").ok;
  const canTheme = evaluateStaffAccess(
    access.ctx.profile,
    "manage_theme"
  ).ok;
  const canMusic = evaluateStaffAccess(access.ctx.profile, "manage_music").ok;
  const canSettings = evaluateStaffAccess(
    access.ctx.profile,
    "manage_settings"
  ).ok;

  const approveDepositParam = readDashParam(rawParams, "approveDeposit");
  const deliverOrderParam = readDashParam(rawParams, "deliverOrder");

  const [snapshot, siteSettings] = await Promise.all([
    fetchDashboardSnapshot(
      supabase,
      {
        isOwnerAdmin,
        canOrders,
        canDeposits,
      },
      {
        approveDepositId: approveDepositParam || undefined,
        deliverOrderId: deliverOrderParam || undefined,
      }
    ),
    getSiteSettings(),
  ]);

  const {
    discrepancies,
    metricsError,
    openTicketsCount,
    pendingManualOrdersCount,
    pendingOrders,
    pendingDeposits,
    openTickets,
    totalRevenue,
    netProfit,
    completedOrdersCount,
    refundedOrdersCount,
    totalDepositsPaid,
    pendingDepositsCount,
    pendingWithdrawalsCount,
    unmatchedTransfersCount,
    activeProductsCount,
    outOfStockProductsCount,
    lowStockProductsCount,
    registeredUsersCount,
    bannedUsersCount,
    series,
  } = snapshot;

  const shortcutItems = [
    {
      href: "/admin/transactions?tab=orders",
      label: "Lịch sử đơn hàng & hoàn tiền",
      icon: ShoppingBag,
      iconClass: "text-emerald-400",
      allowed: canOrders,
    },
    {
      href: "/admin/transactions?tab=deposits",
      label: "Duyệt nạp ví & Đối soát VietQR",
      icon: Wallet,
      iconClass: "text-amber-300",
      allowed: canDeposits,
    },
    {
      href: "/admin/products",
      label: "Sản phẩm & Kho Key",
      icon: Package,
      iconClass: "text-amber-400",
      allowed: canProducts || canKeys || canReviews,
    },
    {
      href: "/admin/coupons",
      label: "Mã giảm giá",
      icon: TicketPercent,
      iconClass: "text-violet-300",
      allowed: canProducts,
    },
    {
      href: "/admin/users",
      label: "Khách hàng & Ví thành viên",
      icon: Users,
      iconClass: "text-sky-400",
      allowed: canUsers,
    },
    {
      href: "/admin/appearance",
      label: "Giao diện, Banner & Nhạc nền",
      icon: Palette,
      iconClass: "text-[var(--accent-text)]",
      allowed: canTheme || canMusic,
    },
    {
      href: "/admin/settings",
      label: "Cài đặt cửa hàng & Ngân hàng",
      icon: Settings,
      iconClass: "text-indigo-400",
      allowed: canSettings,
    },
  ].filter((item) => item.allowed);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15">
            <ShieldCheck className="h-5 w-5 text-[var(--accent-text)]" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Tổng quan
            </h1>
            <p className="text-xs text-zinc-400">
              {isOwnerAdmin
                ? "Thống kê doanh thu, dòng tiền nạp ví và hàng đợi duyệt nạp / xử lý đơn cần tay."
                : "Trung tâm vận hành hàng đợi đơn hàng, nạp ví và hỗ trợ khách hàng."}
            </p>
          </div>
        </div>

        {isOwnerAdmin && (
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
              className="inline-flex h-9 items-center rounded-lg border border-white/[0.08] bg-[var(--bg-secondary)] px-3.5 text-xs font-medium text-zinc-200 transition hover:border-white/25 hover:text-white"
            >
              Nhật ký hệ thống
            </Link>
          </div>
        )}
      </div>

      {/* Critical Wallet Discrepancy Alert (Owner Admin only, shown when > 0) */}
      {isOwnerAdmin && discrepancies.length > 0 && (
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
          <div className="overflow-x-auto rounded-xl border border-red-500/25 bg-[var(--bg-primary)]/85">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-red-500/20 text-red-300">
                  <th scope="col" className="px-3 py-2 font-medium">Người dùng</th>
                  <th scope="col" className="px-3 py-2 font-medium">Số dư hồ sơ</th>
                  <th scope="col" className="px-3 py-2 font-medium">Số dư sổ cái</th>
                  <th scope="col" className="px-3 py-2 font-medium">Sai lệch</th>
                  <th scope="col" className="px-3 py-2 font-medium">Chuỗi seq</th>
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

      {metricsError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200">
          Không thể tải đầy đủ thống kê tổng hợp (get_admin_dashboard_metrics). Đang hiển thị số liệu dự phòng.
        </div>
      )}

      {/* 1. 4-Card KPI Overview (Financial totals strictly gated to Owner Admin) */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {isOwnerAdmin ? (
          <>
            <div className="vault-card rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Tổng doanh thu</span>
                <TrendingUp className="h-4 w-4 text-[var(--accent-text)]" />
              </div>
              <p className="mt-2 font-mono text-xl font-bold text-[var(--text-primary)] tabular-nums">
                <AnimatedMetricValue value={totalRevenue} suffix={"\u00A0₫"} />
              </p>
              <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
                Lợi nhuận ròng: {netProfit.toLocaleString("vi-VN")} ₫
              </p>
            </div>

            <div className="vault-card rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Tổng tiền đã nạp ví</span>
                <Wallet className="h-4 w-4 text-indigo-400" />
              </div>
              <p className="mt-2 font-mono text-xl font-bold text-[var(--text-primary)] tabular-nums">
                <AnimatedMetricValue value={totalDepositsPaid} suffix={"\u00A0₫"} />
              </p>
              <p className="mt-1 text-[11px] text-amber-300 tabular-nums">
                Chờ nạp: {pendingDepositsCount} · Chờ rút: {pendingWithdrawalsCount}
                {unmatchedTransfersCount > 0 ? ` · Treo: ${unmatchedTransfersCount}` : ""}
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="vault-card rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Hàng đợi đơn &amp; Ticket</span>
                <ShoppingBag className="h-4 w-4 text-[var(--accent-text)]" />
              </div>
              <p className="mt-2 font-mono text-xl font-bold text-[var(--text-primary)] tabular-nums">
                <AnimatedMetricValue value={pendingManualOrdersCount + openTicketsCount} />
              </p>
              <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
                Đơn chờ: {pendingManualOrdersCount} · Ticket mở: {openTicketsCount}
              </p>
            </div>

            <div className="vault-card rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Hàng đợi nạp / rút ví</span>
                <Wallet className="h-4 w-4 text-indigo-400" />
              </div>
              <p className="mt-2 font-mono text-xl font-bold text-[var(--text-primary)] tabular-nums">
                <AnimatedMetricValue
                  value={pendingDepositsCount + pendingWithdrawalsCount + unmatchedTransfersCount}
                />
              </p>
              <p className="mt-1 text-[11px] text-amber-300 tabular-nums">
                Nạp: {pendingDepositsCount} · Rút: {pendingWithdrawalsCount}
                {unmatchedTransfersCount > 0 ? ` · Treo: ${unmatchedTransfersCount}` : ""}
              </p>
            </div>
          </>
        )}

        <div className="vault-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Đơn hàng hoàn tất</span>
            <ShoppingBag className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[var(--text-primary)] tabular-nums">
            <AnimatedMetricValue value={completedOrdersCount} />
          </p>
          <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
            Chờ tay: {pendingManualOrdersCount} · Hoàn tiền: {refundedOrdersCount}
          </p>
        </div>

        <div className="vault-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Khách hàng &amp; Kho hàng</span>
            <Users className="h-4 w-4 text-violet-300" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[var(--text-primary)] tabular-nums">
            <AnimatedMetricValue value={registeredUsersCount} />{" "}
            <span className="text-xs font-normal text-zinc-400">khách</span>
          </p>
          <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
            {activeProductsCount} SP đang bán
            {outOfStockProductsCount > 0 ? ` · ${outOfStockProductsCount} hết hàng` : ""}
            {lowStockProductsCount > 0 ? ` · ${lowStockProductsCount} sắp hết` : ""}
            {bannedUsersCount > 0 ? ` · ${bannedUsersCount} đang khóa` : ""}
          </p>
        </div>
      </section>

      {/* 2. Compact Queue: Manual Deposits, Manual Orders, Unread Support */}
      <AdminQuickApprovalHub
        pendingOrders={pendingOrders}
        pendingDeposits={pendingDeposits}
        openTickets={openTickets}
        totalPendingOrdersCount={pendingManualOrdersCount}
        totalPendingDepositsCount={pendingDepositsCount}
        totalOpenTicketsCount={openTicketsCount}
        pendingWithdrawalsCount={pendingWithdrawalsCount}
        unmatchedTransfersCount={unmatchedTransfersCount}
        initialApproveDepositId={approveDepositParam || undefined}
        initialDeliverOrderId={deliverOrderParam || undefined}
        isOwnerAdmin={isOwnerAdmin}
        permissions={{
          canOrders,
          canDeposits,
          canTickets: canOrders,
          canProducts,
          canKeys,
        }}
      />

      {/* Daily Announcement Quick Editor for Admin */}
      {(canTheme || canSettings) && (
        <AdminDailyAnnouncementCard
          initialAnnouncement={siteSettings.global_announcement}
        />
      )}

      {/* 3. Lower Grid: Revenue Chart (Owner Admin) + Authorized Quick Shortcuts */}
      <div className="grid gap-6 lg:grid-cols-12">
        {isOwnerAdmin && (
          <section className="vault-card rounded-2xl p-5 sm:p-6 lg:col-span-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Doanh thu &amp; Nạp ví 14 ngày gần nhất
                </h2>
                <p className="text-xs text-zinc-400">
                  Thống kê theo múi giờ Việt Nam (UTC+7), đơn vị VND.
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-zinc-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent-primary)]" />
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
        )}

        {shortcutItems.length > 0 && (
          <section
            aria-label="Lối tắt quản trị nhanh"
            className={`vault-card space-y-3 rounded-2xl p-5 sm:p-6 ${
              isOwnerAdmin ? "lg:col-span-4" : "lg:col-span-12"
            }`}
          >
            <div className="border-b border-white/[0.08] pb-3">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Lối tắt quản lý
              </h2>
              <p className="text-[11px] text-zinc-400">
                Các phân hệ vận hành được cấp quyền cho tài khoản của bạn
              </p>
            </div>

            <div
              className={`grid gap-2 text-xs ${
                isOwnerAdmin ? "grid-cols-1" : "sm:grid-cols-2 lg:grid-cols-3"
              }`}
            >
              {shortcutItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[var(--bg-primary)] px-3.5 py-2.5 transition-colors hover:border-white/20 hover:text-white"
                  >
                    <span className="flex items-center gap-2.5 font-medium text-zinc-200">
                      <Icon className={`h-4 w-4 shrink-0 ${item.iconClass}`} />
                      <span>{item.label}</span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export default function AdminHomePage({
  searchParams,
}: {
  searchParams: Promise<RawDashboardSearchParams>;
}) {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <AdminDashboardContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}

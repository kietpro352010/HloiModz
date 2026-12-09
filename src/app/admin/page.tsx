import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Package,
  Palette,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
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
import {
  AdminSystemStatsPanel,
  type AdminSystemStatsData,
} from "@/components/admin/AdminSystemStatsPanel";
import {
  AdminSellerPayoutsCard,
  type AdminSellerPayoutRow,
} from "@/components/admin/AdminSellerPayoutsCard";
import {
  AdminSellerProductApprovalsCard,
  type PendingSellerProductItem,
} from "@/components/admin/AdminSellerProductApprovalsCard";
import type {
  OrderStatusChartPoint,
  TopProductChartPoint,
} from "@/components/admin/DashboardBreakdownCharts";
import { DashboardBreakdownChartsLoader } from "@/components/admin/DashboardBreakdownChartsLoader";
import type { DailyRevenuePoint } from "@/components/admin/RevenueChart";
import { RevenueChartLoader } from "@/components/admin/RevenueChartLoader";
import { AnimatedMetricValue } from "@/components/motion/MotionPrimitives";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import {
  getMaskedBankWebhookStatus,
  getMaskedZaloPayStatus,
} from "@/lib/admin/audit";
import { getCachedAdminPendingCounts } from "@/lib/admin/pending-counts";
import {
  classifyProductStockHealth,
  computeProductCatalogSummary,
  computeProductMargin,
  type ProductStockHealth,
} from "@/lib/admin/product-analytics";
import { evaluateStaffAccess, getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import {
  getProductSellerApproval,
  getProductSellerInfo,
  isDeletedTombstoneProfile,
  isProductOwnedBySeller,
  isSellerProfile,
  parseOrderSellerSettlement,
} from "@/lib/auth/roles";
import { isTurnstileConfigured } from "@/lib/auth/turnstile";
import { formatAccountHandle } from "@/lib/auth/username";
import { getCachedPrivateAlertSettings } from "@/lib/notifications/admin-alerts";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import { parseServiceFields, parseVolumeTiers } from "@/lib/utils/credential-format";
import {
  getRemainingStockLimit,
  isFixedAutoProduct,
  resolveConfiguredProductSpecs,
} from "@/lib/utils/product-media";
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

interface LowStockAlertRow {
  id: string;
  name: string;
  slug: string;
  health: Extract<ProductStockHealth, "out_of_stock" | "low_stock">;
  remaining: number;
  threshold: number;
  isKeyPool: boolean;
  sellerHandle: string | null;
  isActive: boolean;
}

interface ProductProfitBreakdownRow {
  id: string;
  name: string;
  slug: string;
  sellerHandle: string | null;
  units: number;
  revenue: number;
  cost: number;
  profit: number;
  marginPercent: number | null;
  stockHealth: ProductStockHealth;
  remainingStock: number | null;
  isKeyPool: boolean;
}

async function fetchAdminAnalytics30d(
  analyticsDb: SupabaseClient<Database>,
  isOwnerAdmin: boolean,
  includeCatalogHealth: boolean
): Promise<{
  series30d: DailyRevenuePoint[] | null;
  topProducts: TopProductChartPoint[];
  shopRevenue: number;
  shopOrdersCount: number;
  sellerRevenue: number;
  sellerOrdersCount: number;
  topProductProfitRows: ProductProfitBreakdownRow[];
  lowStockAlerts: LowStockAlertRow[];
  sellerProductIds: string[];
}> {
  const nowMs = Date.now();
  const firstDayKey = getVnDateKey(new Date(nowMs - 29 * 24 * 60 * 60 * 1000));
  const thirtyDaysAgoIso = new Date(`${firstDayKey}T00:00:00+07:00`).toISOString();

  const [orders30Res, deposits30Res, catalogRes] = await Promise.all([
    analyticsDb
      .from("orders")
      .select(
        "id, product_id, quantity, total_amount, status, created_at, approved_at, product_snapshot"
      )
      .eq("status", "completed")
      .gte("created_at", thirtyDaysAgoIso)
      .order("created_at", { ascending: false })
      .limit(500),
    isOwnerAdmin
      ? analyticsDb
          .from("deposits")
          .select("amount, paid_at, created_at")
          .eq("status", "paid")
          .gte("created_at", thirtyDaysAgoIso)
          .limit(500)
      : Promise.resolve({ data: [] }),
    isOwnerAdmin || includeCatalogHealth
      ? analyticsDb
          .from("products_public")
          .select(
            "id, name, slug, price, product_mode, available_keys, stock_limit, low_stock_threshold, sold_count, is_visible, is_on_sale, product_specs"
          )
          .order("sold_count", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);

  const completedOrders = orders30Res.data ?? [];
  const orderIds = completedOrders.map((o) => o.id);

  const [orderCostsRes, privateCostsRes] = isOwnerAdmin
    ? await Promise.all([
        orderIds.length > 0
          ? analyticsDb
              .from("order_costs")
              .select("order_id, total_cost")
              .in("order_id", orderIds)
          : Promise.resolve({ data: [] }),
        analyticsDb.from("products").select("id, cost_price"),
      ])
    : [{ data: [] }, { data: [] }];

  const orderCostMap = new Map(
    (orderCostsRes.data ?? []).map((c) => [c.order_id, toSafeInt(c.total_cost)])
  );
  const productUnitCostMap = new Map(
    (privateCostsRes.data ?? []).map((p) => [p.id, toSafeInt(p.cost_price)])
  );
  const catalogRows = catalogRes.data ?? [];
  const catalogMap = new Map(catalogRows.map((p) => [p.id, p]));

  const buckets = new Map<string, DailyRevenuePoint>();
  for (let offset = 29; offset >= 0; offset -= 1) {
    const dayDate = new Date(nowMs - offset * 24 * 60 * 60 * 1000);
    const dateKey = getVnDateKey(dayDate);
    const [, mm = "01", dd = "01"] = dateKey.split("-");
    buckets.set(dateKey, {
      dateKey,
      label: `${dd}/${mm}`,
      revenue: 0,
      deposits: 0,
    });
  }

  let shopRevenue = 0;
  let shopOrdersCount = 0;
  let sellerRevenue = 0;
  let sellerOrdersCount = 0;

  const prodRevMap = new Map<
    string,
    {
      id: string;
      name: string;
      slug: string;
      sellerHandle: string | null;
      revenue: number;
      cost: number;
      units: number;
    }
  >();

  for (const ord of completedOrders) {
    const key = getVnDateKey(new Date(ord.approved_at || ord.created_at));
    const b = buckets.get(key);
    if (b) b.revenue += ord.total_amount;

    const prod = catalogMap.get(ord.product_id);
    const prodSeller = getProductSellerInfo(prod?.product_specs);
    const settlement = parseOrderSellerSettlement(ord.product_snapshot);
    const sellerId = settlement?.seller_id ?? prodSeller.sellerId;
    const sellerHandle =
      settlement?.seller_handle ?? prodSeller.sellerHandle ?? (sellerId ? "seller" : null);

    if (sellerId) {
      sellerRevenue += ord.total_amount;
      sellerOrdersCount += 1;
    } else {
      shopRevenue += ord.total_amount;
      shopOrdersCount += 1;
    }

    const snap = parseProductSnapshot(ord.product_snapshot);
    const resolvedCost =
      orderCostMap.get(ord.id) ??
      (productUnitCostMap.get(ord.product_id) ?? 0) * ord.quantity;

    const existing = prodRevMap.get(ord.product_id) ?? {
      id: ord.product_id,
      name: prod?.name ?? snap.name ?? "Sản phẩm",
      slug: prod?.slug ?? "",
      sellerHandle,
      revenue: 0,
      cost: 0,
      units: 0,
    };
    existing.revenue += ord.total_amount;
    existing.cost += resolvedCost;
    existing.units += ord.quantity;
    if (!existing.sellerHandle && sellerHandle) {
      existing.sellerHandle = sellerHandle;
    }
    prodRevMap.set(ord.product_id, existing);
  }

  for (const dep of deposits30Res.data ?? []) {
    const key = getVnDateKey(new Date(dep.paid_at || dep.created_at));
    const b = buckets.get(key);
    if (b) b.deposits += dep.amount;
  }

  const sortedByRevenue = Array.from(prodRevMap.values()).sort(
    (a, b) => b.revenue - a.revenue
  );

  const topProducts = sortedByRevenue.slice(0, 6).map((item) => ({
    name: item.name,
    revenue: item.revenue,
    units: item.units,
  }));

  const topProductProfitRows: ProductProfitBreakdownRow[] = isOwnerAdmin
    ? sortedByRevenue.slice(0, 8).map((item) => {
        const prod = catalogMap.get(item.id);
        const stock = prod
          ? classifyProductStockHealth(prod)
          : {
              health: "unlimited" as ProductStockHealth,
              remaining: null,
              threshold: 0,
              isKeyPool: false,
              label: "—",
            };
        const { profit, marginPercent } = computeProductMargin(
          item.revenue,
          item.cost
        );
        return {
          id: item.id,
          name: item.name,
          slug: item.slug,
          sellerHandle: item.sellerHandle,
          units: item.units,
          revenue: item.revenue,
          cost: item.cost,
          profit,
          marginPercent,
          stockHealth: stock.health,
          remainingStock: stock.remaining,
          isKeyPool: stock.isKeyPool,
        };
      })
    : [];

  const lowStockAlerts: LowStockAlertRow[] = [];
  if (isOwnerAdmin || includeCatalogHealth) {
    for (const prod of catalogRows) {
      const approval = getProductSellerApproval(prod);
      if (approval.isSellerProduct && approval.status === "rejected") {
        continue;
      }
      const stock = classifyProductStockHealth(prod);
      if (stock.health !== "out_of_stock" && stock.health !== "low_stock") {
        continue;
      }
      const seller = getProductSellerInfo(prod.product_specs);
      lowStockAlerts.push({
        id: prod.id,
        name: prod.name,
        slug: prod.slug,
        health: stock.health,
        remaining: stock.remaining ?? 0,
        threshold: stock.threshold,
        isKeyPool: stock.isKeyPool,
        sellerHandle: seller.sellerHandle,
        isActive: Boolean(prod.is_visible && prod.is_on_sale),
      });
    }
    lowStockAlerts.sort((a, b) => {
      if (a.health !== b.health) {
        return a.health === "out_of_stock" ? -1 : 1;
      }
      return a.remaining - b.remaining;
    });
  }

  const sellerProductIds: string[] = [];
  for (const p of catalogRows) {
    if (getProductSellerInfo(p.product_specs).sellerId) {
      sellerProductIds.push(p.id);
    }
  }

  return {
    series30d: isOwnerAdmin ? Array.from(buckets.values()) : null,
    topProducts,
    shopRevenue,
    shopOrdersCount,
    sellerRevenue,
    sellerOrdersCount,
    topProductProfitRows,
    lowStockAlerts: lowStockAlerts.slice(0, 12),
    sellerProductIds,
  };
}

const TELEMETRY_PAGE_SIZE = 1000;
const TELEMETRY_MAX_PAGES = 10;

async function fetchAdminSystemTelemetry(
  adminDb: SupabaseClient<Database>,
  input: {
    totalRevenue: number;
    totalCost: number;
    netProfit: number;
    completedOrdersCount: number;
    pendingApprovalOrdersCount: number;
    inProgressOrdersCount: number;
    refundedOrdersCount: number;
    totalDepositsPaid: number;
    registeredUsersCount: number;
    bannedUsersCount: number;
    openTicketsCount: number;
    walletDiscrepancyCount: number;
    shopRevenue: number;
    shopOrdersCount: number;
    sellerRevenue: number;
    sellerOrdersCount: number;
  }
): Promise<AdminSystemStatsData> {
  const aggregatePositiveBalances = async () => {
    let realTotal = 0;
    let bonusTotal = 0;
    for (let page = 0; page < TELEMETRY_MAX_PAGES; page += 1) {
      const from = page * TELEMETRY_PAGE_SIZE;
      const to = from + TELEMETRY_PAGE_SIZE - 1;
      const { data } = await adminDb
        .from("profiles")
        .select("balance, bonus_balance")
        .or("balance.gt.0,bonus_balance.gt.0")
        .range(from, to);
      const rows = data ?? [];
      for (const row of rows) {
        realTotal += toSafeInt(row.balance);
        bonusTotal += toSafeInt(row.bonus_balance);
      }
      if (rows.length < TELEMETRY_PAGE_SIZE) break;
    }
    return { realTotal, bonusTotal };
  };

  const aggregateWithdrawals = async () => {
    let completedTotal = 0;
    let pendingTotal = 0;
    for (let page = 0; page < TELEMETRY_MAX_PAGES; page += 1) {
      const from = page * TELEMETRY_PAGE_SIZE;
      const to = from + TELEMETRY_PAGE_SIZE - 1;
      const { data } = await adminDb
        .from("withdrawal_requests")
        .select("amount, status")
        .in("status", ["completed", "pending"])
        .range(from, to);
      const rows = data ?? [];
      for (const req of rows) {
        if (req.status === "completed") {
          completedTotal += toSafeInt(req.amount);
        } else if (req.status === "pending") {
          pendingTotal += toSafeInt(req.amount);
        }
      }
      if (rows.length < TELEMETRY_PAGE_SIZE) break;
    }
    return { completedTotal, pendingTotal };
  };

  const [staffRes, walletBalances, withdrawalTotals, alertSettings] =
    await Promise.all([
      adminDb
        .from("profiles")
        .select("role, staff_permissions, is_banned, username, email")
        .eq("role", "staff")
        .limit(TELEMETRY_PAGE_SIZE),
      aggregatePositiveBalances(),
      aggregateWithdrawals(),
      getCachedPrivateAlertSettings(),
    ]);

  let activeSellersCount = 0;
  let staffCount = 0;
  for (const prof of staffRes.data ?? []) {
    if (isDeletedTombstoneProfile(prof) || prof.is_banned) continue;
    if (isSellerProfile(prof)) {
      activeSellersCount += 1;
    } else {
      staffCount += 1;
    }
  }

  const mem = process.memoryUsage();
  const heapUsedMb = Math.max(1, Math.round(mem.heapUsed / (1024 * 1024)));
  const rssMb = Math.max(1, Math.round(mem.rss / (1024 * 1024)));
  const uptimeSeconds = process.uptime();

  const bankStatus = getMaskedBankWebhookStatus();
  const zaloStatus = getMaskedZaloPayStatus();
  const margin = computeProductMargin(input.totalRevenue, input.totalCost);
  const terminalOrders = input.completedOrdersCount + input.refundedOrdersCount;
  const orderCompletionRate =
    terminalOrders > 0
      ? Math.round((input.completedOrdersCount / terminalOrders) * 1000) / 10
      : null;
  const grossRevenueOrderCount =
    input.completedOrdersCount +
    input.pendingApprovalOrdersCount +
    input.inProgressOrdersCount;
  const averageOrderValue =
    grossRevenueOrderCount > 0
      ? Math.round(input.totalRevenue / grossRevenueOrderCount)
      : 0;

  return {
    totalRevenue: input.totalRevenue,
    totalCost: input.totalCost,
    netProfit: input.netProfit,
    grossMarginPercent: margin.marginPercent,
    averageOrderValue,
    orderCompletionRate,
    completedOrdersCount: input.completedOrdersCount,
    refundedOrdersCount: input.refundedOrdersCount,
    totalMemberRealBalance: walletBalances.realTotal,
    totalMemberBonusBalance: walletBalances.bonusTotal,
    totalDepositsPaid: input.totalDepositsPaid,
    totalWithdrawnCompleted: withdrawalTotals.completedTotal,
    pendingWithdrawalAmount: withdrawalTotals.pendingTotal,
    netCashFlow: input.totalDepositsPaid - withdrawalTotals.completedTotal,
    shopRevenue: input.shopRevenue,
    shopOrdersCount: input.shopOrdersCount,
    sellerRevenue: input.sellerRevenue,
    sellerOrdersCount: input.sellerOrdersCount,
    totalUsers: input.registeredUsersCount,
    activeSellersCount,
    staffCount,
    bannedUsersCount: input.bannedUsersCount,
    openTicketsCount: input.openTicketsCount,
    walletDiscrepancyCount: input.walletDiscrepancyCount,
    heapUsedMb,
    rssMb,
    memoryBudgetMb: 384,
    uptimeSeconds,
    bankWebhookConfigured: bankStatus.configured,
    bankWebhookProvider: bankStatus.providerSource,
    zaloPayConfigured: zaloStatus.configured,
    zaloPayEnvironment: zaloStatus.environment,
    turnstileConfigured: isTurnstileConfigured(),
    telegramAlertEnabled: Boolean(
      alertSettings?.telegram_enabled &&
        alertSettings.telegram_bot_token.trim() &&
        alertSettings.telegram_chat_id.trim()
    ),
    discordAlertEnabled: Boolean(
      alertSettings?.discord_enabled &&
        alertSettings.discord_webhook_url.trim()
    ),
    redisConfigured: Boolean(
      process.env.UPSTASH_REDIS_REST_URL &&
        process.env.UPSTASH_REDIS_REST_TOKEN
    ),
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

  if (isSellerProfile(access.ctx.profile)) {
    const db = tryCreateAdminClient() ?? supabase;
    const { data: sellerProductsRaw } = await db
      .from("products_public")
      .select("id, name, slug, price, is_visible, is_on_sale, product_mode, available_keys, stock_limit, low_stock_threshold, sold_count, product_specs")
      .contains("product_specs", { seller_id: access.ctx.userId })
      .order("created_at", { ascending: false });

    const sellerProducts = (sellerProductsRaw ?? []).filter((p) =>
      isProductOwnedBySeller(p, access.ctx.userId)
    );
    const sellerProductIds = sellerProducts.map((p) => p.id);

    const [recentOrdersRes, pendingManualCountRes, completedCountRes] =
      sellerProductIds.length > 0
        ? await Promise.all([
            db
              .from("orders")
              .select("id, order_code, product_id, product_snapshot, quantity, total_amount, status, fulfillment_mode, created_at")
              .in("product_id", sellerProductIds)
              .order("created_at", { ascending: false })
              .limit(8),
            db
              .from("orders")
              .select("id", { count: "exact", head: true })
              .in("product_id", sellerProductIds)
              .eq("fulfillment_mode", "manual")
              .in("status", ["pending_approval", "in_progress"]),
            db
              .from("orders")
              .select("id", { count: "exact", head: true })
              .in("product_id", sellerProductIds)
              .eq("status", "completed"),
          ])
        : [
            { data: [], error: null },
            { count: 0, error: null },
            { count: 0, error: null },
          ];

    const sellerCatalogSummary = computeProductCatalogSummary(sellerProducts);
    const activeSellingCount = sellerCatalogSummary.active;
    const lowOrEmptyCount = sellerCatalogSummary.stockAlertCount;
    const pendingManualCount = !pendingManualCountRes.error
      ? (pendingManualCountRes.count ?? 0)
      : 0;
    const completedOrders = !completedCountRes.error
      ? (completedCountRes.count ?? 0)
      : 0;
    const recentOrders = recentOrdersRes.data ?? [];

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/15">
              <Package className="h-5 w-5 text-cyan-300" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                Tổng quan Đối tác (Seller)
              </h1>
              <p className="text-xs text-zinc-400">
                Quản lý sản phẩm của riêng bạn (@{access.ctx.username}), nạp kho tự động &amp; xử lý đơn hàng thủ công thuộc gian hàng của bạn.
              </p>
            </div>
          </div>
          <Link
            href="/admin/products"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent-solid,#7C3AED)] px-4 text-xs font-semibold text-white transition hover:brightness-110"
          >
            <Package className="h-4 w-4" />
            <span>Đăng &amp; Quản lý sản phẩm</span>
          </Link>
        </div>

        <div className="rounded-2xl border border-cyan-500/25 bg-cyan-500/10 p-4 text-xs leading-relaxed text-cyan-100">
          <strong className="font-semibold text-white">Cơ chế phân quyền Đối tác:</strong>{" "}
          Bạn chỉ có quyền xem và thao tác trên sản phẩm, kho tự động, mã giảm giá và đơn hàng thuộc về chính bạn. Mọi dòng tiền, nạp/rút ví khách hàng, hoàn tiền và cài đặt hệ thống đều đi qua Quản trị viên (Admin).
        </div>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="vault-card rounded-2xl p-4">
            <p className="text-xs text-zinc-400">Sản phẩm của bạn</p>
            <p className="mt-2 font-mono text-xl font-bold text-[var(--text-primary)] tabular-nums">
              {sellerProducts.length}
            </p>
            <p className="mt-1 text-[11px] text-emerald-300 tabular-nums">
              {activeSellingCount} đang mở bán
            </p>
          </div>
          <div className="vault-card rounded-2xl p-4">
            <p className="text-xs text-zinc-400">Đơn thủ công chờ giao</p>
            <p className="mt-2 font-mono text-xl font-bold text-amber-300 tabular-nums">
              {pendingManualCount}
            </p>
            <p className="mt-1 text-[11px] text-zinc-400">
              Thuộc sản phẩm của bạn
            </p>
          </div>
          <div className="vault-card rounded-2xl p-4">
            <p className="text-xs text-zinc-400">Đơn đã hoàn tất</p>
            <p className="mt-2 font-mono text-xl font-bold text-emerald-300 tabular-nums">
              {completedOrders}
            </p>
            <p className="mt-1 text-[11px] text-zinc-400">
              Tính trên sản phẩm của bạn
            </p>
          </div>
          <div className="vault-card rounded-2xl p-4">
            <p className="text-xs text-zinc-400">Cảnh báo tồn kho</p>
            <p className="mt-2 font-mono text-xl font-bold text-[var(--text-primary)] tabular-nums">
              {lowOrEmptyCount}
            </p>
            <p className="mt-1 text-[11px] text-zinc-400">
              SP sắp hết hoặc hết hàng
            </p>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-3 text-xs">
          <Link
            href="/admin/products"
            className="vault-card flex items-center justify-between rounded-2xl p-4 transition hover:border-white/25"
          >
            <span className="flex items-center gap-2.5 font-semibold text-zinc-100">
              <Package className="h-4 w-4 text-amber-400" />
              <span>Sản phẩm &amp; Kho hàng</span>
            </span>
            <ArrowRight className="h-4 w-4 text-zinc-400" />
          </Link>
          <Link
            href="/admin/coupons"
            className="vault-card flex items-center justify-between rounded-2xl p-4 transition hover:border-white/25"
          >
            <span className="flex items-center gap-2.5 font-semibold text-zinc-100">
              <TicketPercent className="h-4 w-4 text-violet-300" />
              <span>Mã giảm giá sản phẩm</span>
            </span>
            <ArrowRight className="h-4 w-4 text-zinc-400" />
          </Link>
          <Link
            href="/admin/transactions?tab=orders"
            className="vault-card flex items-center justify-between rounded-2xl p-4 transition hover:border-white/25"
          >
            <span className="flex items-center gap-2.5 font-semibold text-zinc-100">
              <ShoppingBag className="h-4 w-4 text-emerald-400" />
              <span>Đơn hàng sản phẩm của tôi</span>
            </span>
            <ArrowRight className="h-4 w-4 text-zinc-400" />
          </Link>
        </section>

        <section className="vault-card space-y-3 rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#FAFAFA]">
              Đơn hàng gần đây cho sản phẩm của bạn
            </h2>
            <Link
              href="/admin/transactions?tab=orders"
              className="text-xs text-[#c084fc] hover:underline"
            >
              Xem tất cả →
            </Link>
          </div>
          {recentOrders.length === 0 ? (
            <p className="py-6 text-center text-xs text-zinc-400">
              Chưa có đơn hàng nào phát sinh trên các sản phẩm của bạn.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 uppercase text-zinc-400">
                    <th scope="col" className="py-2 pr-4 font-medium">Mã đơn</th>
                    <th scope="col" className="py-2 pr-4 font-medium">Sản phẩm</th>
                    <th scope="col" className="py-2 pr-4 font-medium">SL</th>
                    <th scope="col" className="py-2 pr-4 font-medium">Giá trị đơn</th>
                    <th scope="col" className="py-2 text-right font-medium">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {recentOrders.map((ord) => {
                    const snapName = parseProductSnapshot(ord.product_snapshot).name || "Sản phẩm";
                    const statusLabel =
                      ord.status === "completed"
                        ? "Hoàn tất"
                        : ord.status === "in_progress"
                          ? "Đang xử lý"
                          : ord.status === "pending_approval"
                            ? "Chờ giao tay"
                            : "Đã hoàn tiền";
                    return (
                      <tr key={ord.id} className="text-zinc-200">
                        <td className="py-2.5 pr-4 font-mono font-semibold text-white">
                          {ord.order_code}
                        </td>
                        <td className="py-2.5 pr-4">{snapName}</td>
                        <td className="py-2.5 pr-4 font-mono tabular-nums">×{ord.quantity}</td>
                        <td className="py-2.5 pr-4 font-mono text-[#c084fc] tabular-nums">
                          {ord.total_amount.toLocaleString("vi-VN")} ₫
                        </td>
                        <td className="py-2.5 text-right text-[11px] text-zinc-300">
                          {statusLabel}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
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

  const [snapshot, siteSettings, pendingSellerProducts, analytics30d] =
    await Promise.all([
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
    canProducts
      ? (async (): Promise<PendingSellerProductItem[]> => {
          const prodDb = tryCreateAdminClient() ?? supabase;
          const [prodsRes, catsRes] = await Promise.all([
            prodDb
              .from("products_public")
              .select("*")
              .contains("product_specs", { seller_approval_status: "pending" })
              .order("created_at", { ascending: false })
              .limit(40),
            prodDb.from("categories").select("id, name"),
          ]);
          const catMap = new Map(
            (catsRes.data ?? []).map((c) => [c.id, c.name])
          );
          const pendingList: PendingSellerProductItem[] = [];
          for (const prod of prodsRes.data ?? []) {
            const approval = getProductSellerApproval(prod);
            if (!approval.isSellerProduct || approval.status !== "pending") {
              continue;
            }
            const sellerInfo = getProductSellerInfo(prod.product_specs);
            const galleryUrls = Array.isArray(prod.gallery_urls)
              ? prod.gallery_urls.filter((u): u is string => typeof u === "string")
              : [];
            pendingList.push({
              id: prod.id,
              name: prod.name,
              slug: prod.slug,
              price: prod.price,
              productMode: prod.product_mode ?? "paid_auto",
              isFixedAuto: isFixedAutoProduct(prod),
              sellerHandle: sellerInfo.sellerHandle ?? "seller",
              submittedAt: approval.submittedAt ?? prod.created_at,
              preview: {
                name: prod.name,
                slug: prod.slug,
                categoryName: prod.category_id
                  ? catMap.get(prod.category_id) ?? null
                  : null,
                shortDescription: prod.short_description,
                description: prod.description,
                productMode: prod.product_mode ?? "paid_auto",
                isFixedAuto: isFixedAutoProduct(prod),
                price: prod.price,
                originalPrice: prod.original_price,
                flashSalePrice: prod.flash_sale_price,
                flashSaleEndsAt: prod.flash_sale_ends_at,
                badgeText: prod.badge_text,
                thumbnailUrl: prod.thumbnail_url,
                galleryUrls,
                availableKeys: prod.available_keys,
                stockLimit: getRemainingStockLimit(prod),
                operationalStatus: prod.operational_status,
                slaLabel: prod.sla_label,
                customSpecs: resolveConfiguredProductSpecs(prod),
                volumeTiers: parseVolumeTiers(prod.volume_tiers),
                serviceFields: parseServiceFields(prod.service_fields),
                sellerHandle: sellerInfo.sellerHandle ?? "seller",
                approvalStatus: "pending",
              },
            });
          }
          return pendingList.slice(0, 20);
        })()
      : Promise.resolve([]),
    isOwnerAdmin || canOrders || canProducts || canKeys
      ? fetchAdminAnalytics30d(
          tryCreateAdminClient() ?? supabase,
          isOwnerAdmin,
          canProducts || canKeys
        )
      : Promise.resolve({
          series30d: null,
          topProducts: [],
          shopRevenue: 0,
          shopOrdersCount: 0,
          sellerRevenue: 0,
          sellerOrdersCount: 0,
          topProductProfitRows: [],
          lowStockAlerts: [],
          sellerProductIds: [],
        }),
  ]);

  const sellerPayoutQueues =
    isOwnerAdmin && analytics30d.sellerProductIds.length > 0
      ? await (async (): Promise<{
          pendingRows: AdminSellerPayoutRow[];
          settledRows: AdminSellerPayoutRow[];
        }> => {
          const payoutDb = tryCreateAdminClient() ?? supabase;
          const { data: completedRows } = await payoutDb
            .from("orders")
            .select(
              "id, order_code, user_id, product_id, quantity, total_amount, fulfillment_mode, approved_at, created_at, product_snapshot"
            )
            .eq("status", "completed")
            .in("product_id", analytics30d.sellerProductIds)
            .order("approved_at", { ascending: false, nullsFirst: false })
            .limit(200);

          const ordersList = completedRows ?? [];
          if (ordersList.length === 0) {
            return { pendingRows: [], settledRows: [] };
          }

          const prodIds = Array.from(new Set(ordersList.map((o) => o.product_id)));
          const buyerIds = Array.from(new Set(ordersList.map((o) => o.user_id)));

          const [prodsRes, buyersRes] = await Promise.all([
            prodIds.length > 0
              ? payoutDb
                  .from("products")
                  .select("id, name, product_specs")
                  .in("id", prodIds)
              : Promise.resolve({ data: [] }),
            buyerIds.length > 0
              ? payoutDb
                  .from("profiles")
                  .select("id, username, email")
                  .in("id", buyerIds)
              : Promise.resolve({ data: [] }),
          ]);

          const prodMap = new Map((prodsRes.data ?? []).map((p) => [p.id, p]));
          const buyerMap = new Map(
            (buyersRes.data ?? []).map((u) => [u.id, formatAccountHandle(u)])
          );

          const pendingRows: AdminSellerPayoutRow[] = [];
          const settledRows: AdminSellerPayoutRow[] = [];

          for (const ord of ordersList) {
            const prod = prodMap.get(ord.product_id);
            const prodSeller = getProductSellerInfo(prod?.product_specs);
            const settlement = parseOrderSellerSettlement(ord.product_snapshot);
            const sellerId = settlement?.seller_id ?? prodSeller.sellerId;
            if (!sellerId) continue;

            const snapName = parseProductSnapshot(ord.product_snapshot).name;
            const row: AdminSellerPayoutRow = {
              orderId: ord.id,
              orderCode: ord.order_code,
              productName: prod?.name ?? snapName ?? ord.product_id,
              quantity: ord.quantity,
              totalAmount: ord.total_amount,
              buyerHandle: buyerMap.get(ord.user_id) ?? "member",
              sellerId,
              sellerHandle:
                settlement?.seller_handle ?? prodSeller.sellerHandle ?? "seller",
              fulfillmentMode: ord.fulfillment_mode,
              completedAt: ord.approved_at ?? ord.created_at,
              settlementStatus:
                settlement?.status === "settled"
                  ? "settled"
                  : "pending_admin_review",
              payoutAmount: settlement?.settled_amount ?? null,
              settledAt: settlement?.settled_at ?? null,
              note: settlement?.settlement_note ?? null,
            };

            if (row.settlementStatus === "settled") {
              settledRows.push(row);
            } else {
              pendingRows.push(row);
            }
          }

          return {
            pendingRows: pendingRows.slice(0, 20),
            settledRows: settledRows.slice(0, 10),
          };
        })()
      : { pendingRows: [], settledRows: [] };

  const {
    discrepancies,
    metricsError,
    openTicketsCount,
    pendingManualOrdersCount,
    pendingOrders,
    pendingDeposits,
    openTickets,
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
    unmatchedTransfersCount,
    activeProductsCount,
    outOfStockProductsCount,
    lowStockProductsCount,
    registeredUsersCount,
    bannedUsersCount,
    series,
  } = snapshot;

  const systemStats = isOwnerAdmin
    ? await fetchAdminSystemTelemetry(tryCreateAdminClient() ?? supabase, {
        totalRevenue,
        totalCost,
        netProfit,
        completedOrdersCount,
        pendingApprovalOrdersCount,
        inProgressOrdersCount,
        refundedOrdersCount,
        totalDepositsPaid,
        registeredUsersCount,
        bannedUsersCount,
        openTicketsCount,
        walletDiscrepancyCount: discrepancies.length,
        shopRevenue: analytics30d.shopRevenue,
        shopOrdersCount: analytics30d.shopOrdersCount,
        sellerRevenue: analytics30d.sellerRevenue,
        sellerOrdersCount: analytics30d.sellerOrdersCount,
      })
    : null;

  const chartSeries = analytics30d.series30d ?? series;
  const orderStatusBreakdown: OrderStatusChartPoint[] = [
    { name: "Hoàn tất", count: completedOrdersCount, color: "#10B981" },
    { name: "Đang xử lý", count: inProgressOrdersCount, color: "#06B6D4" },
    { name: "Chờ tiếp nhận", count: pendingApprovalOrdersCount, color: "#F59E0B" },
    { name: "Đã hoàn tiền", count: refundedOrdersCount, color: "#F43F5E" },
  ];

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
      href: "/admin/sellers",
      label: "Quản lý Đối tác (Seller)",
      icon: Store,
      iconClass: "text-indigo-300",
      allowed: canProducts || canOrders || canUsers,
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

      {canProducts && (
        <AdminSellerProductApprovalsCard
          pendingProducts={pendingSellerProducts}
        />
      )}

      {isOwnerAdmin && (
        <AdminSellerPayoutsCard
          pendingRows={sellerPayoutQueues.pendingRows}
          settledRows={sellerPayoutQueues.settledRows}
        />
      )}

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
                  Biểu đồ Doanh thu &amp; Nạp ví (7 / 14 / 30 ngày)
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

            <RevenueChartLoader data={chartSeries} />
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

      {/* 4. Breakdown Analytics Charts (Order Status Donut + Top Revenue Products) */}
      {(isOwnerAdmin || canOrders) && (
        <DashboardBreakdownChartsLoader
          statusBreakdown={orderStatusBreakdown}
          topProducts={analytics30d.topProducts}
          statusTitle="Tỷ lệ trạng thái đơn hàng toàn hệ thống"
          topProductsTitle="Top sản phẩm doanh thu cao (30 ngày)"
        />
      )}

      {/* 5. Owner Admin Only: System Telemetry, Custody, Channel Split & Infrastructure */}
      {isOwnerAdmin && systemStats && <AdminSystemStatsPanel data={systemStats} />}

      {/* 6. Low-Stock & Out-of-Stock Actionable Product Alerts */}
      {(isOwnerAdmin || canProducts || canKeys) &&
        analytics30d.lowStockAlerts.length > 0 && (
          <section
            aria-label="Cảnh báo tồn kho sản phẩm"
            className="vault-card space-y-3 rounded-2xl p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
              <div>
                <h2 className="text-sm font-bold text-[#FAFAFA]">
                  Cảnh báo kho hàng cần nhập ({analytics30d.lowStockAlerts.length})
                </h2>
                <p className="text-[11px] text-zinc-400">
                  Sản phẩm thương mại đang hết hàng hoặc chạm ngưỡng sắp hết — thao tác nạp kho trực tiếp.
                </p>
              </div>
              <Link
                href="/admin/products?mode=stock_alert"
                className="text-xs font-medium text-[#c084fc] hover:underline"
              >
                Lọc toàn bộ kho yếu →
              </Link>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 uppercase text-zinc-400">
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Sản phẩm
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Chủ sở hữu
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Tình trạng kho
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Còn lại
                    </th>
                    <th scope="col" className="py-2 text-right font-medium">
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {analytics30d.lowStockAlerts.map((item) => (
                    <tr key={item.id} className="text-zinc-200">
                      <td className="py-2.5 pr-4">
                        <p className="font-medium text-white">{item.name}</p>
                        <p className="font-mono text-[10px] text-zinc-400">
                          /{item.slug}
                          {!item.isActive ? " · Đang tạm ẩn" : ""}
                        </p>
                      </td>
                      <td className="py-2.5 pr-4">
                        {item.sellerHandle ? (
                          <span className="inline-flex rounded-full border border-cyan-500/35 bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] text-cyan-200">
                            @{item.sellerHandle}
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full border border-violet-500/35 bg-violet-500/15 px-2 py-0.5 text-[10px] text-violet-200">
                            Shop
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            item.health === "out_of_stock"
                              ? "border-rose-500/35 bg-rose-500/15 text-rose-200"
                              : "border-amber-500/35 bg-amber-500/15 text-amber-200"
                          }`}
                        >
                          {item.health === "out_of_stock" ? "Hết hàng" : "Sắp hết"}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 font-mono tabular-nums">
                        {item.remaining} {item.isKeyPool ? "key" : "suất"}
                        <span className="ml-1 text-[10px] text-zinc-400">
                          (ngưỡng ≤{item.threshold})
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        {item.isKeyPool && canKeys ? (
                          <Link
                            href={`/admin/products?tab=keys&productId=${encodeURIComponent(item.id)}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 font-medium text-emerald-200 hover:bg-emerald-500/25"
                          >
                            <KeyRound className="h-3 w-3" />
                            <span>Nạp kho</span>
                          </Link>
                        ) : (
                          <Link
                            href={`/admin/products?q=${encodeURIComponent(item.slug)}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1 font-medium text-zinc-200 hover:border-white/25"
                          >
                            <span>Cập nhật</span>
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

      {/* 7. Owner Admin Only: 30-Day Product Revenue, COGS & Gross Margin Breakdown */}
      {isOwnerAdmin && analytics30d.topProductProfitRows.length > 0 && (
        <section
          aria-label="Hiệu suất và biên lợi nhuận sản phẩm 30 ngày"
          className="vault-card space-y-3 rounded-2xl p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
            <div>
              <h2 className="text-sm font-bold text-[#FAFAFA]">
                Hiệu suất &amp; Biên lợi nhuận Sản phẩm (30 ngày)
              </h2>
              <p className="text-[11px] text-zinc-400">
                Tổng hợp doanh thu, giá vốn ghi nhận (COGS), lợi nhuận và tình trạng tồn kho theo từng sản phẩm.
              </p>
            </div>
            <Link
              href="/admin/products"
              className="text-xs font-medium text-[#c084fc] hover:underline"
            >
              Quản lý toàn bộ SP →
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 uppercase text-zinc-400">
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Sản phẩm
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Tồn kho
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Đã bán
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Doanh thu
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Giá vốn
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Lợi nhuận
                  </th>
                  <th scope="col" className="py-2 text-right font-medium">
                    Biên LN
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {analytics30d.topProductProfitRows.map((row) => (
                  <tr key={row.id} className="text-zinc-200">
                    <td className="py-2.5 pr-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-white">{row.name}</span>
                        {row.sellerHandle ? (
                          <span className="inline-flex rounded-full border border-cyan-500/35 bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] text-cyan-200">
                            @{row.sellerHandle}
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full border border-violet-500/35 bg-violet-500/15 px-2 py-0.5 text-[10px] text-violet-200">
                            Shop
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums">
                      <span
                        className={
                          row.stockHealth === "out_of_stock"
                            ? "text-rose-300"
                            : row.stockHealth === "low_stock"
                              ? "text-amber-300"
                              : "text-emerald-300"
                        }
                      >
                        {row.remainingStock === null
                          ? "Không GH"
                          : `${row.remainingStock} ${row.isKeyPool ? "key" : "suất"}`}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums">
                      {row.units.toLocaleString("vi-VN")}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-[#c084fc] tabular-nums">
                      {row.revenue.toLocaleString("vi-VN")} ₫
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-zinc-400 tabular-nums">
                      {row.cost.toLocaleString("vi-VN")} ₫
                    </td>
                    <td
                      className={`py-2.5 pr-4 font-mono font-semibold tabular-nums ${
                        row.profit >= 0 ? "text-emerald-300" : "text-rose-300"
                      }`}
                    >
                      {row.profit.toLocaleString("vi-VN")} ₫
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums">
                      {row.marginPercent !== null ? `${row.marginPercent}%` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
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

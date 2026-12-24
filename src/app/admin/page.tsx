import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  KeyRound,
  Package,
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
import { forbidden, redirect } from "next/navigation";
import { Suspense } from "react";
import {
  AdminQuickApprovalHub,
  type HubOpenTicket,
  type HubPendingDeposit,
  type HubPendingOrder,
} from "@/components/admin/AdminQuickApprovalHub";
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
import {
  DashboardViewTabs,
  type DashboardTabItem,
} from "@/components/admin/DashboardViewTabs";
import type { DailyRevenuePoint } from "@/components/admin/RevenueChart";
import { RevenueChartLoader } from "@/components/admin/RevenueChartLoader";
import { AnimatedMetricValue } from "@/components/motion/MotionPrimitives";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { getMaskedBankWebhookStatus } from "@/lib/admin/audit";
import { getCachedAdminPendingCounts } from "@/lib/admin/pending-counts";
import {
  classifyProductStockHealth,
  computeProductMargin,
  type ProductStockHealth,
} from "@/lib/admin/product-analytics";
import { evaluateStaffAccess, getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import {
  getProductSellerApproval,
  getProductSellerInfo,
  isDeletedTombstoneProfile,
  isSellerProfile,
  parseOrderSellerSettlement,
} from "@/lib/auth/roles";
import { isTurnstileConfigured } from "@/lib/auth/turnstile";
import { formatAccountHandle } from "@/lib/auth/username";
import { getCachedPrivateAlertSettings } from "@/lib/notifications/admin-alerts";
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
  totalMemberRealBalance: number | null;
  totalMemberBonusBalance: number | null;
  totalWithdrawnCompleted: number | null;
  pendingWithdrawalAmount: number | null;
  activeSellersCount: number | null;
  staffCount: number | null;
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
      totalMemberRealBalance: null,
      totalMemberBonusBalance: null,
      totalWithdrawnCompleted: null,
      pendingWithdrawalAmount: null,
      activeSellersCount: null,
      staffCount: null,
      series: buildEmptyLast14DaysSeries(nowMs),
    };
  }

  const rec = raw as Record<string, unknown>;
  const hasSqlTelemetry =
    rec.total_member_real_balance !== undefined &&
    rec.total_member_real_balance !== null;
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
    totalMemberRealBalance: hasSqlTelemetry
      ? toSafeInt(rec.total_member_real_balance)
      : null,
    totalMemberBonusBalance: hasSqlTelemetry
      ? toSafeInt(rec.total_member_bonus_balance)
      : null,
    totalWithdrawnCompleted: hasSqlTelemetry
      ? toSafeInt(rec.total_withdrawn_completed)
      : null,
    pendingWithdrawalAmount: hasSqlTelemetry
      ? toSafeInt(rec.pending_withdrawal_amount)
      : null,
    activeSellersCount: hasSqlTelemetry
      ? toSafeInt(rec.active_sellers_count)
      : null,
    staffCount: hasSqlTelemetry ? toSafeInt(rec.staff_count) : null,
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
    canProducts: boolean;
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
    getCachedAdminPendingCounts(
      perms.canOrders,
      perms.canDeposits,
      null,
      perms.canProducts
    ),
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
            "id, user_id, provider, amount, requested_amount, transfer_note, user_note, app_trans_id, created_at"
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
            "id, user_id, provider, amount, requested_amount, transfer_note, user_note, app_trans_id, created_at"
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

  const scratchHubIds = rawDeposits
    .filter((d) => d.provider === "scratch_card")
    .map((d) => d.id);

  const [profilesRes, productsRes, hubCardSecretsRes] = await Promise.all([
    userIds.length > 0
      ? supabase
          .from("profiles")
          .select("id, username, email")
          .in("id", userIds)
      : Promise.resolve({ data: [], error: null }),
    productIds.length > 0
      ? supabase.from("products").select("id, name").in("id", productIds)
      : Promise.resolve({ data: [], error: null }),
    scratchHubIds.length > 0
      ? supabase
          .from("scratch_card_secrets")
          .select("deposit_id, telco, card_value, credit_amount, serial_number, card_pin")
          .in("deposit_id", scratchHubIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const hubCardSecretMap = new Map(
    (hubCardSecretsRes.data ?? []).map((c) => [c.deposit_id, c])
  );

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
    provider: d.provider,
    amount: d.amount,
    requested_amount: d.requested_amount ?? null,
    transfer_note: d.transfer_note ?? null,
    user_note: d.user_note ?? null,
    app_trans_id: d.app_trans_id,
    created_at: d.created_at,
    scratchCard: hubCardSecretMap.get(d.id) ?? null,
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
    integrityError: Boolean(integrityRes.error),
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
  includeCatalogHealth: boolean,
  includeOrders = true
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
  catalogMap: Map<string, { id: string; name: string; product_specs: unknown }>;
}> {
  const nowMs = Date.now();
  const firstDayKey = getVnDateKey(new Date(nowMs - 29 * 24 * 60 * 60 * 1000));
  const thirtyDaysAgoIso = new Date(`${firstDayKey}T00:00:00+07:00`).toISOString();

  const [orders30Res, deposits30Res, catalogRes] = await Promise.all([
    includeOrders
      ? analyticsDb
          .from("orders")
          .select(
            "id, product_id, quantity, total_amount, status, created_at, approved_at, product_snapshot"
          )
          .eq("status", "completed")
          .gte("created_at", thirtyDaysAgoIso)
          .order("created_at", { ascending: false })
          .limit(500)
      : Promise.resolve({ data: [] }),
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
          .limit(500)
      : Promise.resolve({ data: [] }),
  ]);

  const completedOrders = orders30Res.data ?? [];
  const orderIds = completedOrders.map((o) => o.id);
  const completedOrderProductIds = Array.from(
    new Set(completedOrders.map((o) => o.product_id).filter(Boolean))
  );

  const IN_CHUNK_SIZE = 100;
  const fetchChunkedOrderCosts = async () => {
    if (orderIds.length === 0) return [] as Array<{ order_id: string; total_cost: number }>;
    const chunks: string[][] = [];
    for (let i = 0; i < orderIds.length; i += IN_CHUNK_SIZE) {
      chunks.push(orderIds.slice(i, i + IN_CHUNK_SIZE));
    }
    const results = await Promise.all(
      chunks.map((chunk) =>
        analyticsDb
          .from("order_costs")
          .select("order_id, total_cost")
          .in("order_id", chunk)
      )
    );
    return results.flatMap((r) => r.data ?? []);
  };
  const fetchChunkedProductCosts = async () => {
    if (completedOrderProductIds.length === 0) {
      return [] as Array<{ id: string; cost_price: number | null }>;
    }
    const chunks: string[][] = [];
    for (let i = 0; i < completedOrderProductIds.length; i += IN_CHUNK_SIZE) {
      chunks.push(completedOrderProductIds.slice(i, i + IN_CHUNK_SIZE));
    }
    const results = await Promise.all(
      chunks.map((chunk) =>
        analyticsDb
          .from("products")
          .select("id, cost_price")
          .in("id", chunk)
      )
    );
    return results.flatMap((r) => r.data ?? []);
  };

  const [orderCostRows, privateCostRows] = isOwnerAdmin
    ? await Promise.all([fetchChunkedOrderCosts(), fetchChunkedProductCosts()])
    : [[], []];

  const orderCostMap = new Map(
    orderCostRows.map((c) => [c.order_id, toSafeInt(c.total_cost)])
  );
  const productUnitCostMap = new Map(
    privateCostRows.map((p) => [p.id, toSafeInt(p.cost_price)])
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
    catalogMap,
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
    sqlTelemetry: {
      totalMemberRealBalance: number | null;
      totalMemberBonusBalance: number | null;
      totalWithdrawnCompleted: number | null;
      pendingWithdrawalAmount: number | null;
      activeSellersCount: number | null;
      staffCount: number | null;
    };
  }
): Promise<AdminSystemStatsData> {
  const hasSqlAggregates = input.sqlTelemetry.totalMemberRealBalance !== null;

  let walletRealTotal = input.sqlTelemetry.totalMemberRealBalance ?? 0;
  let walletBonusTotal = input.sqlTelemetry.totalMemberBonusBalance ?? 0;
  let withdrawnCompleted = input.sqlTelemetry.totalWithdrawnCompleted ?? 0;
  let withdrawalPending = input.sqlTelemetry.pendingWithdrawalAmount ?? 0;
  let activeSellersCount = input.sqlTelemetry.activeSellersCount ?? 0;
  let staffCount = input.sqlTelemetry.staffCount ?? 0;

  let alertSettings: Awaited<ReturnType<typeof getCachedPrivateAlertSettings>>;

  if (hasSqlAggregates) {
    alertSettings = await getCachedPrivateAlertSettings();
  } else {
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
          const totalBal = toSafeInt(row.balance);
          const bonusBal = toSafeInt(row.bonus_balance);
          realTotal += Math.max(0, totalBal - bonusBal);
          bonusTotal += bonusBal;
        }
        if (rows.length < TELEMETRY_PAGE_SIZE) break;
      }
      return { realTotal, bonusTotal };
    };

    const [staffRes, walletBalances, fetchedAlertSettings] =
      await Promise.all([
        adminDb
          .from("profiles")
          .select("role, staff_permissions, is_banned, username, email")
          .eq("role", "staff")
          .limit(TELEMETRY_PAGE_SIZE),
        aggregatePositiveBalances(),
        getCachedPrivateAlertSettings(),
      ]);

    walletRealTotal = walletBalances.realTotal;
    walletBonusTotal = walletBalances.bonusTotal;
    withdrawnCompleted = 0;
    withdrawalPending = 0;
    alertSettings = fetchedAlertSettings;

    for (const prof of staffRes.data ?? []) {
      if (isDeletedTombstoneProfile(prof) || prof.is_banned) continue;
      if (isSellerProfile(prof)) {
        activeSellersCount += 1;
      } else {
        staffCount += 1;
      }
    }
  }

  const mem = process.memoryUsage();
  const heapUsedMb = Math.max(1, Math.round(mem.heapUsed / (1024 * 1024)));
  const rssMb = Math.max(1, Math.round(mem.rss / (1024 * 1024)));
  const uptimeSeconds = process.uptime();

  const bankStatus = getMaskedBankWebhookStatus();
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
    totalMemberRealBalance: walletRealTotal,
    totalMemberBonusBalance: walletBonusTotal,
    totalDepositsPaid: input.totalDepositsPaid,
    totalWithdrawnCompleted: withdrawnCompleted,
    pendingWithdrawalAmount: withdrawalPending,
    netCashFlow: input.totalDepositsPaid - withdrawnCompleted,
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
    redirect("/seller");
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
  const canTheme = evaluateStaffAccess(
    access.ctx.profile,
    "manage_theme"
  ).ok;

  const approveDepositParam = readDashParam(rawParams, "approveDeposit");
  const deliverOrderParam = readDashParam(rawParams, "deliverOrder");
  const tabParam = readDashParam(rawParams, "tab");

  const [snapshot, pendingSellerProducts, analytics30d] =
    await Promise.all([
    fetchDashboardSnapshot(
      supabase,
      {
        isOwnerAdmin,
        canOrders,
        canDeposits,
        canProducts,
      },
      {
        approveDepositId: approveDepositParam || undefined,
        deliverOrderId: deliverOrderParam || undefined,
      }
    ),
    canProducts
      ? (async (): Promise<PendingSellerProductItem[]> => {
          const prodDb = tryCreateAdminClient() ?? supabase;
          const [prodsRes, catsRes] = await Promise.all([
            prodDb
              .from("products_public")
              .select(
                "id, name, slug, category_id, short_description, description, product_mode, price, original_price, flash_sale_price, flash_sale_ends_at, badge_text, thumbnail_url, gallery_urls, available_keys, stock_limit, operational_status, sla_label, product_specs, volume_tiers, service_fields, created_at"
              )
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
          canProducts || canKeys,
          isOwnerAdmin || canOrders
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
          catalogMap: new Map<
            string,
            { id: string; name: string; product_specs: unknown }
          >(),
        }),
  ]);

  const {
    discrepancies,
    integrityError,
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

  const [sellerPayoutQueues, systemStats] = await Promise.all([
    isOwnerAdmin && analytics30d.sellerProductIds.length > 0
      ? (async (): Promise<{
          pendingRows: AdminSellerPayoutRow[];
          settledRows: AdminSellerPayoutRow[];
        }> => {
          const payoutDb = tryCreateAdminClient() ?? supabase;
          const CHUNK_SIZE = 100;
          const sellerIdChunks: string[][] = [];
          for (
            let i = 0;
            i < analytics30d.sellerProductIds.length;
            i += CHUNK_SIZE
          ) {
            sellerIdChunks.push(
              analytics30d.sellerProductIds.slice(i, i + CHUNK_SIZE)
            );
          }
          const completedChunkResults = await Promise.all(
            sellerIdChunks.map((chunk) =>
              payoutDb
                .from("orders")
                .select(
                  "id, order_code, user_id, product_id, quantity, total_amount, cash_paid, bonus_paid, fulfillment_mode, approved_at, created_at, product_snapshot"
                )
                .eq("status", "completed")
                .in("product_id", chunk)
                .order("approved_at", { ascending: false, nullsFirst: false })
                .limit(200)
            )
          );
          const ordersList = completedChunkResults
            .flatMap((r) => r.data ?? [])
            .sort((a, b) =>
              String(b.approved_at ?? b.created_at).localeCompare(
                String(a.approved_at ?? a.created_at)
              )
            )
            .slice(0, 200);
          if (ordersList.length === 0) {
            return { pendingRows: [], settledRows: [] };
          }

          const buyerIds = Array.from(new Set(ordersList.map((o) => o.user_id)));
          const missingProdIds = Array.from(
            new Set(
              ordersList
                .map((o) => o.product_id)
                .filter((id) => !analytics30d.catalogMap.has(id))
            )
          );

          const [prodsRes, buyersRes] = await Promise.all([
            missingProdIds.length > 0
              ? payoutDb
                  .from("products")
                  .select("id, name, product_specs")
                  .in("id", missingProdIds)
              : Promise.resolve({ data: [] }),
            buyerIds.length > 0
              ? payoutDb
                  .from("profiles")
                  .select("id, username, email")
                  .in("id", buyerIds)
              : Promise.resolve({ data: [] }),
          ]);

          const prodMap = new Map<
            string,
            { id: string; name: string; product_specs: unknown }
          >();
          for (const [id, p] of analytics30d.catalogMap.entries()) {
            prodMap.set(id, p);
          }
          for (const p of prodsRes.data ?? []) {
            prodMap.set(p.id, p);
          }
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
              cashPaid: ord.cash_paid ?? ord.total_amount,
              bonusPaid: ord.bonus_paid ?? 0,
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
      : Promise.resolve({ pendingRows: [], settledRows: [] }),
    isOwnerAdmin
      ? fetchAdminSystemTelemetry(tryCreateAdminClient() ?? supabase, {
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
          sqlTelemetry: {
            totalMemberRealBalance: snapshot.totalMemberRealBalance,
            totalMemberBonusBalance: snapshot.totalMemberBonusBalance,
            totalWithdrawnCompleted: snapshot.totalWithdrawnCompleted,
            pendingWithdrawalAmount: snapshot.pendingWithdrawalAmount,
            activeSellersCount: snapshot.activeSellersCount,
            staffCount: snapshot.staffCount,
          },
        })
      : Promise.resolve(null),
  ]);

  const chartSeries = analytics30d.series30d ?? series;
  const orderStatusBreakdown: OrderStatusChartPoint[] = [
    { name: "Hoàn tất", count: completedOrdersCount, color: "#10B981" },
    { name: "Đang xử lý", count: inProgressOrdersCount, color: "#06B6D4" },
    { name: "Chờ tiếp nhận", count: pendingApprovalOrdersCount, color: "#F59E0B" },
    { name: "Đã hoàn tiền", count: refundedOrdersCount, color: "#F43F5E" },
  ];

  const opsQueueCount =
    pendingManualOrdersCount +
    pendingDepositsCount +
    unmatchedTransfersCount +
    openTicketsCount +
    pendingSellerProducts.length +
    sellerPayoutQueues.pendingRows.length;
  const totalOpsBadgeCount = opsQueueCount + analytics30d.lowStockAlerts.length;
  const pendingWalletQueue =
    pendingDepositsCount + unmatchedTransfersCount;
  void pendingWithdrawalsCount;
  const hasStockAlert = outOfStockProductsCount > 0 || lowStockProductsCount > 0;
  const grossMarginDisplay = systemStats?.grossMarginPercent ?? null;

  const hasDeepLinkQueue = Boolean(approveDepositParam || deliverOrderParam);
  const resolvedInitialTab = hasDeepLinkQueue
    ? "ops"
    : tabParam === "ops" || tabParam === "analytics" || tabParam === "system"
      ? tabParam
      : !isOwnerAdmin || totalOpsBadgeCount > 0
        ? "ops"
        : "analytics";

  const operationsTabContent = (
    <>
      <AdminQuickApprovalHub
        key={`${approveDepositParam}|${deliverOrderParam}`}
        pendingOrders={pendingOrders}
        pendingDeposits={pendingDeposits}
        openTickets={openTickets}
        totalPendingOrdersCount={pendingManualOrdersCount}
        totalPendingDepositsCount={pendingDepositsCount}
        totalOpenTicketsCount={openTicketsCount}
        pendingWithdrawalsCount={0}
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

      {(isOwnerAdmin || canProducts || canKeys) &&
        analytics30d.lowStockAlerts.length > 0 && (
          <section
            aria-label="Cảnh báo tồn kho sản phẩm"
            className="vault-card space-y-3 rounded-2xl p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Cảnh báo kho hàng cần nhập ({analytics30d.lowStockAlerts.length})
                </h2>
                <p className="text-[11px] text-slate-500">
                  Sản phẩm đang hết hàng hoặc chạm ngưỡng sắp hết — thao tác nạp kho trực tiếp.
                </p>
              </div>
              <Link
                href="/admin/products?mode=stock_alert"
                className="text-xs font-medium text-[#1447E6] hover:underline"
              >
                Lọc toàn bộ kho yếu →
              </Link>
            </div>

            {/* Mobile Cards */}
            <div className="grid gap-2.5 md:hidden">
              {analytics30d.lowStockAlerts.map((item) => (
                <div
                  key={`mob-low-${item.id}`}
                  className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">{item.name}</p>
                      <p className="mt-0.5 font-mono text-[10px] text-slate-500">
                        /{item.slug}
                        {!item.isActive ? " · Đang ẩn" : ""}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                        item.health === "out_of_stock"
                          ? "border-rose-500/35 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                          : "border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                      }`}
                    >
                      {item.health === "out_of_stock" ? "Hết hàng" : "Sắp hết"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2">
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="font-mono text-slate-800 tabular-nums">
                        Còn {item.remaining} {item.isKeyPool ? "mục" : "suất"}
                      </span>
                      <span className="text-zinc-500">
                        (≤{item.threshold})
                      </span>
                      {item.sellerHandle ? (
                        <span className="font-mono text-[10px] text-slate-500">
                          @{item.sellerHandle}
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-500">Shop</span>
                      )}
                    </div>
                    {item.isKeyPool && canKeys ? (
                      <Link
                        href={`/admin/products?tab=keys&productId=${encodeURIComponent(item.id)}`}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-500/15 px-2.5 py-1 font-medium text-emerald-700"
                      >
                        <KeyRound className="h-3 w-3" />
                        <span>Nạp kho</span>
                      </Link>
                    ) : (
                      <Link
                        href={`/admin/products?q=${encodeURIComponent(item.slug)}`}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-800"
                      >
                        <span>Cập nhật</span>
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 uppercase text-slate-500">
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
                <tbody className="divide-y divide-slate-200">
                  {analytics30d.lowStockAlerts.map((item) => (
                    <tr key={item.id} className="text-slate-800">
                      <td className="py-2.5 pr-4">
                        <p className="font-medium text-slate-900">{item.name}</p>
                        <p className="font-mono text-[10px] text-slate-500">
                          /{item.slug}
                          {!item.isActive ? " · Đang tạm ẩn" : ""}
                        </p>
                      </td>
                      <td className="py-2.5 pr-4">
                        {item.sellerHandle ? (
                          <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] text-slate-800">
                            @{item.sellerHandle}
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full border border-[#1447E6]/35 bg-[#1447E6]/15 px-2 py-0.5 text-[10px] text-[#1447E6]">
                            Shop
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            item.health === "out_of_stock"
                              ? "border-rose-500/35 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                              : "border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                          }`}
                        >
                          {item.health === "out_of_stock" ? "Hết hàng" : "Sắp hết"}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 font-mono tabular-nums">
                        {item.remaining} {item.isKeyPool ? "mục" : "suất"}
                        <span className="ml-1 text-[10px] text-slate-500">
                          (mức báo ≤{item.threshold})
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        {item.isKeyPool && canKeys ? (
                          <Link
                            href={`/admin/products?tab=keys&productId=${encodeURIComponent(item.id)}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-500/15 px-2.5 py-1 font-medium text-emerald-700 hover:bg-emerald-500/25"
                          >
                            <KeyRound className="h-3 w-3" />
                            <span>Nạp kho</span>
                          </Link>
                        ) : (
                          <Link
                            href={`/admin/products?q=${encodeURIComponent(item.slug)}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-800 hover:border-slate-200"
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
    </>
  );

  const analyticsTabContent = (
    <>
      {isOwnerAdmin && (
        <section className="vault-card rounded-2xl p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Biểu đồ Doanh thu &amp; Nạp ví (7 / 14 / 30 ngày)
              </h2>
              <p className="text-xs text-slate-500">
                Thống kê theo múi giờ Việt Nam (UTC+7), đơn vị VND.
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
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

      {(isOwnerAdmin || canOrders) && (
        <DashboardBreakdownChartsLoader
          statusBreakdown={orderStatusBreakdown}
          topProducts={analytics30d.topProducts}
          statusTitle="Tỷ lệ trạng thái đơn hàng toàn hệ thống"
          topProductsTitle="Top sản phẩm doanh thu cao (30 ngày)"
        />
      )}

      {isOwnerAdmin && analytics30d.topProductProfitRows.length > 0 && (
        <section
          aria-label="Hiệu suất và biên lợi nhuận sản phẩm 30 ngày"
          className="vault-card space-y-3 rounded-2xl p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Hiệu suất &amp; Biên lợi nhuận Sản phẩm (30 ngày)
              </h2>
              <p className="text-[11px] text-slate-500">
                Doanh thu, giá vốn, lợi nhuận và tồn kho của từng sản phẩm.
              </p>
            </div>
            <Link
              href="/admin/products"
              className="text-xs font-medium text-[#1447E6] hover:underline"
            >
              Quản lý toàn bộ SP →
            </Link>
          </div>

          {/* Mobile Cards */}
          <div className="grid gap-2.5 md:hidden">
            {analytics30d.topProductProfitRows.map((row) => (
              <div
                key={`mob-profit-${row.id}`}
                className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{row.name}</span>
                  {row.sellerHandle ? (
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] text-slate-800">
                      @{row.sellerHandle}
                    </span>
                  ) : (
                    <span className="rounded-full border border-[#1447E6]/35 bg-[#1447E6]/15 px-2 py-0.5 text-[10px] text-[#1447E6]">
                      Shop
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-2 text-[11px]">
                  <div>
                    <p className="text-zinc-500">Doanh thu ({row.units} lượt)</p>
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">
                      {row.revenue.toLocaleString("vi-VN")} ₫
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-zinc-500">
                      Lợi nhuận ({row.marginPercent !== null ? `${row.marginPercent}%` : "—"})
                    </p>
                    <p
                      className={`font-mono font-semibold tabular-nums ${
                        row.profit >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"
                      }`}
                    >
                      {row.profit.toLocaleString("vi-VN")} ₫
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between border-t border-slate-200 pt-1.5 text-[11px] text-slate-500">
                  <span>Vốn: {row.cost.toLocaleString("vi-VN")} ₫</span>
                  <span
                    className={`font-mono tabular-nums ${
                      row.stockHealth === "out_of_stock"
                        ? "text-rose-700 dark:text-rose-300"
                        : row.stockHealth === "low_stock"
                          ? "text-amber-800 dark:text-amber-300"
                          : "text-slate-600"
                    }`}
                  >
                    Kho:{" "}
                    {row.remainingStock === null
                      ? "Không GH"
                      : `${row.remainingStock} ${row.isKeyPool ? "mục" : "suất"}`}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 uppercase text-slate-500">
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
              <tbody className="divide-y divide-slate-200">
                {analytics30d.topProductProfitRows.map((row) => (
                  <tr key={row.id} className="text-slate-800">
                    <td className="py-2.5 pr-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-slate-900">{row.name}</span>
                        {row.sellerHandle ? (
                          <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] text-slate-800">
                            @{row.sellerHandle}
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full border border-[#1447E6]/35 bg-[#1447E6]/15 px-2 py-0.5 text-[10px] text-[#1447E6]">
                            Shop
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums">
                      <span
                        className={
                          row.stockHealth === "out_of_stock"
                            ? "text-rose-700"
                            : row.stockHealth === "low_stock"
                              ? "text-amber-800"
                              : "text-slate-800"
                        }
                      >
                        {row.remainingStock === null
                          ? "Không GH"
                          : `${row.remainingStock} ${row.isKeyPool ? "mục" : "suất"}`}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums">
                      {row.units.toLocaleString("vi-VN")}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-slate-900 tabular-nums">
                      {row.revenue.toLocaleString("vi-VN")} ₫
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-slate-500 tabular-nums">
                      {row.cost.toLocaleString("vi-VN")} ₫
                    </td>
                    <td
                      className={`py-2.5 pr-4 font-mono font-semibold tabular-nums ${
                        row.profit >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"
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
    </>
  );

  const dashboardTabs: DashboardTabItem[] = [
    {
      id: "ops",
      label: "Vận hành & Hàng đợi",
      badge: totalOpsBadgeCount,
      badgeTone:
        outOfStockProductsCount > 0 || discrepancies.length > 0
          ? "rose"
          : "amber",
      content: operationsTabContent,
    },
    ...(isOwnerAdmin || canOrders
      ? [
          {
            id: "analytics",
            label: "Thống kê & Sản phẩm",
            content: analyticsTabContent,
          } satisfies DashboardTabItem,
        ]
      : []),
    ...(isOwnerAdmin && systemStats
      ? [
          {
            id: "system",
            label: "Hệ thống & Tài chính",
            badge: discrepancies.length > 0 ? discrepancies.length : 0,
            badgeTone: "rose" as const,
            content: <AdminSystemStatsPanel data={systemStats} />,
          } satisfies DashboardTabItem,
        ]
      : []),
  ];

  return (
    <div className="space-y-3.5 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-4">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <div className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15 sm:h-10 sm:w-10">
            <ShieldCheck className="h-4 w-4 text-[var(--accent-text)] sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              Tổng quan Quản trị
            </h1>
            <p className="hidden text-xs text-slate-500 sm:block">
              {isOwnerAdmin
                ? "Theo dõi vận hành hằng ngày, thống kê doanh thu sản phẩm và sức khỏe hạ tầng."
                : "Trung tâm xử lý hàng đợi đơn hàng, nạp ví và hỗ trợ khách hàng."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {isOwnerAdmin && !integrityError && discrepancies.length === 0 && (
            <span
              data-testid="wallet-integrity-ok"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-500/10 px-2.5 text-[11px] font-medium text-emerald-700 sm:h-9 sm:px-3 sm:text-xs"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 sm:h-4 sm:w-4" />
              <span>Sổ cái ví khớp 100%</span>
            </span>
          )}
          {isOwnerAdmin && integrityError && (
            <span
              data-testid="wallet-integrity-error"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-500/10 px-2.5 text-[11px] font-medium text-amber-800 dark:text-amber-300 sm:h-9 sm:px-3 sm:text-xs"
            >
              <span>Chưa kiểm tra được sổ cái ví</span>
            </span>
          )}
          {canTheme && (
            <Link
              href="/admin/appearance"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 text-[11px] font-medium text-slate-800 transition hover:border-[var(--accent-primary)]/45 hover:text-[var(--accent-primary)] sm:h-9 sm:px-3 sm:text-xs"
            >
              <Bell className="h-3.5 w-3.5 text-[#1447E6]" />
              <span>Thông báo Popup</span>
            </Link>
          )}
          {isOwnerAdmin && (
            <Link
              href="/admin/transactions?tab=audit"
              className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 text-[11px] font-medium text-slate-800 transition hover:border-[var(--accent-primary)]/45 hover:text-[var(--accent-primary)] sm:h-9 sm:px-3.5 sm:text-xs"
            >
              Nhật ký hệ thống
            </Link>
          )}
        </div>
      </div>

      {/* Critical Wallet Discrepancy Alert (Owner Admin only, shown when > 0) */}
      {isOwnerAdmin && discrepancies.length > 0 && (
        <section
          role="alert"
          className="space-y-3 rounded-2xl border border-rose-200 bg-red-500/10 p-5 text-rose-700"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0 text-red-400" />
            <h2 className="text-base font-bold text-rose-700">
              Cảnh báo sai lệch sổ cái ví ({discrepancies.length} tài khoản)
            </h2>
          </div>
          <p className="text-xs text-rose-700/90">
            Phát hiện chênh lệch giữa số dư ví hiện tại và lịch sử giao dịch của các tài khoản sau:
          </p>
          <div className="overflow-x-auto rounded-xl border border-rose-200 bg-[var(--bg-primary)]/85">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-rose-200 text-rose-700">
                  <th scope="col" className="px-3 py-2 font-medium">Người dùng</th>
                  <th scope="col" className="px-3 py-2 font-medium">Số dư hiện tại</th>
                  <th scope="col" className="px-3 py-2 font-medium">Tổng lịch sử ví</th>
                  <th scope="col" className="px-3 py-2 font-medium">Chênh lệch</th>
                  <th scope="col" className="px-3 py-2 font-medium">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-red-500/10">
                {discrepancies.map((row) => (
                  <tr key={row.user_id}>
                    <td className="px-3 py-2 font-mono">
                      <div>@{formatAccountHandle({ email: row.email })}</div>
                      <div className="text-[11px] text-rose-700/70">{row.user_id}</div>
                    </td>
                    <td className="px-3 py-2 font-mono tabular-nums">
                      {row.profile_balance.toLocaleString("vi-VN")} ₫
                    </td>
                    <td className="px-3 py-2 font-mono tabular-nums">
                      {row.ledger_balance.toLocaleString("vi-VN")} ₫
                    </td>
                    <td className="px-3 py-2 font-mono font-bold text-rose-700 tabular-nums">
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
        <div className="rounded-xl border border-rose-200 bg-red-500/10 p-4 text-xs text-rose-700">
          Kết nối thống kê tạm chậm, đang hiển thị số liệu dự phòng.
        </div>
      )}

      {/* 1. 4-Card KPI Overview (2x2 compact grid on mobile, 4-col on desktop) */}
      <section className="grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-4">
        {isOwnerAdmin ? (
          <>
            <div className="vault-card min-w-0 rounded-xl p-2.5 sm:rounded-2xl sm:p-4">
              <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 sm:text-xs">
                <span className="truncate">Tổng doanh thu</span>
                <TrendingUp className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)] sm:h-4 sm:w-4" />
              </div>
              <p className="mt-1 truncate font-mono text-base font-bold text-[var(--text-primary)] tabular-nums sm:mt-2 sm:text-xl">
                <AnimatedMetricValue value={totalRevenue} suffix={"\u00A0₫"} />
              </p>
              <p className="mt-0.5 text-[10px] leading-snug text-slate-500 tabular-nums sm:mt-1 sm:text-[11px]">
                Lãi ròng:{" "}
                <span className="text-emerald-700">
                  {netProfit.toLocaleString("vi-VN")} ₫
                </span>
                {grossMarginDisplay !== null ? ` · ${grossMarginDisplay}%` : ""}
              </p>
            </div>

            <div className="vault-card min-w-0 rounded-xl p-2.5 sm:rounded-2xl sm:p-4">
              <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 sm:text-xs">
                <span className="truncate">Tổng tiền nạp ví</span>
                <Wallet className="h-3.5 w-3.5 shrink-0 text-slate-500 sm:h-4 sm:w-4" />
              </div>
              <p className="mt-1 truncate font-mono text-base font-bold text-[var(--text-primary)] tabular-nums sm:mt-2 sm:text-xl">
                <AnimatedMetricValue value={totalDepositsPaid} suffix={"\u00A0₫"} />
              </p>
              <p
                className={`mt-0.5 text-[10px] leading-snug tabular-nums sm:mt-1 sm:text-[11px] ${
                  pendingWalletQueue > 0 ? "text-amber-800 dark:text-amber-300" : "text-zinc-400"
                }`}
              >
                {pendingWalletQueue > 0
                  ? `Chờ nạp: ${pendingDepositsCount}${unmatchedTransfersCount > 0 ? ` · Lệch: ${unmatchedTransfersCount}` : ""}`
                  : "Không có lệnh tồn"}
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="vault-card min-w-0 rounded-xl p-2.5 sm:rounded-2xl sm:p-4">
              <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 sm:text-xs">
                <span className="truncate">Đơn &amp; Ticket</span>
                <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)] sm:h-4 sm:w-4" />
              </div>
              <p className="mt-1 font-mono text-base font-bold text-[var(--text-primary)] tabular-nums sm:mt-2 sm:text-xl">
                <AnimatedMetricValue value={pendingManualOrdersCount + openTicketsCount} />
              </p>
              <p className="mt-0.5 text-[10px] leading-snug text-slate-500 tabular-nums sm:mt-1 sm:text-[11px]">
                Đơn: {pendingManualOrdersCount} · Ticket: {openTicketsCount}
              </p>
            </div>

            <div className="vault-card min-w-0 rounded-xl p-2.5 sm:rounded-2xl sm:p-4">
              <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 sm:text-xs">
                <span className="truncate">Hàng đợi nạp ví</span>
                <Wallet className="h-3.5 w-3.5 shrink-0 text-slate-500 sm:h-4 sm:w-4" />
              </div>
              <p className="mt-1 font-mono text-base font-bold text-[var(--text-primary)] tabular-nums sm:mt-2 sm:text-xl">
                <AnimatedMetricValue value={pendingWalletQueue} />
              </p>
              <p
                className={`mt-0.5 text-[10px] leading-snug tabular-nums sm:mt-1 sm:text-[11px] ${
                  pendingWalletQueue > 0 ? "text-amber-800 dark:text-amber-300" : "text-zinc-400"
                }`}
              >
                Chờ nạp: {pendingDepositsCount}
                {unmatchedTransfersCount > 0 ? ` · Lệch: ${unmatchedTransfersCount}` : ""}
              </p>
            </div>
          </>
        )}

        <div className="vault-card min-w-0 rounded-xl p-2.5 sm:rounded-2xl sm:p-4">
          <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 sm:text-xs">
            <span className="truncate">Đơn hoàn tất</span>
            <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-slate-500 sm:h-4 sm:w-4" />
          </div>
          <p className="mt-1 font-mono text-base font-bold text-[var(--text-primary)] tabular-nums sm:mt-2 sm:text-xl">
            <AnimatedMetricValue value={completedOrdersCount} />
          </p>
          <p className="mt-0.5 text-[10px] leading-snug text-slate-500 tabular-nums sm:mt-1 sm:text-[11px]">
            <span className={pendingManualOrdersCount > 0 ? "text-amber-800" : ""}>
              Chờ: {pendingManualOrdersCount}
            </span>{" "}
            · Hoàn: {refundedOrdersCount}
          </p>
        </div>

        <div className="vault-card min-w-0 rounded-xl p-2.5 sm:rounded-2xl sm:p-4">
          <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 sm:text-xs">
            <span className="truncate">Khách &amp; Kho hàng</span>
            <Users className="h-3.5 w-3.5 shrink-0 text-slate-500 sm:h-4 sm:w-4" />
          </div>
          <p className="mt-1 font-mono text-base font-bold text-[var(--text-primary)] tabular-nums sm:mt-2 sm:text-xl">
            <AnimatedMetricValue value={registeredUsersCount} />{" "}
            <span className="text-[11px] font-normal text-slate-500 sm:text-xs">khách</span>
          </p>
          <p className="mt-0.5 text-[10px] leading-snug text-slate-500 tabular-nums sm:mt-1 sm:text-[11px]">
            {activeProductsCount} SP
            {hasStockAlert ? (
              <span
                className={
                  outOfStockProductsCount > 0 ? " text-rose-700" : " text-amber-800"
                }
              >
                {outOfStockProductsCount > 0
                  ? ` · ${outOfStockProductsCount} hết`
                  : ""}
                {lowStockProductsCount > 0
                  ? ` · ${lowStockProductsCount} sắp hết`
                  : ""}
              </span>
            ) : (
              " · Kho ổn"
            )}
            {bannedUsersCount > 0 ? ` · ${bannedUsersCount} khóa` : ""}
          </p>
        </div>
      </section>

      {/* 1B. Quick Management Action Strip */}
      <nav
        aria-label="Lối tắt quản trị nhanh"
        data-testid="admin-dashboard-quick-actions"
        className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {(isOwnerAdmin || canProducts) && (
          <Link
            href="/admin/products"
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 text-xs font-semibold text-slate-800 transition hover:border-[var(--accent-primary)]/50 hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:text-slate-100"
          >
            <Package className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Sản phẩm &amp; Kho</span>
          </Link>
        )}
        {(isOwnerAdmin || canOrders || canDeposits) && (
          <Link
            href="/admin/transactions"
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 text-xs font-semibold text-slate-800 transition hover:border-[var(--accent-primary)]/50 hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:text-slate-100"
          >
            <ShoppingBag className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Đơn &amp; Nạp ví</span>
          </Link>
        )}
        {(isOwnerAdmin || canProducts || canOrders) && (
          <Link
            href="/admin/sellers"
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 text-xs font-semibold text-slate-800 transition hover:border-[var(--accent-primary)]/50 hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:text-slate-100"
          >
            <Store className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Đối tác Seller</span>
            {pendingSellerProducts.length + sellerPayoutQueues.pendingRows.length > 0 && (
              <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-800 tabular-nums dark:text-amber-300">
                {pendingSellerProducts.length + sellerPayoutQueues.pendingRows.length}
              </span>
            )}
          </Link>
        )}
        {(isOwnerAdmin || canProducts) && (
          <Link
            href="/admin/coupons"
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 text-xs font-semibold text-slate-800 transition hover:border-[var(--accent-primary)]/50 hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:text-slate-100"
          >
            <TicketPercent className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Mã giảm giá</span>
          </Link>
        )}
        {isOwnerAdmin && (
          <Link
            href="/admin/settings"
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 text-xs font-semibold text-slate-800 transition hover:border-[var(--accent-primary)]/50 hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:text-slate-100"
          >
            <Settings className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>VietQR &amp; Cài đặt</span>
          </Link>
        )}
      </nav>

      {/* 2. Organized 3-Tab Dashboard Body */}
      <DashboardViewTabs
        tabs={dashboardTabs}
        initialTabId={resolvedInitialTab}
        ariaLabel="Phân nhóm bảng điều khiển Quản trị"
      />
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

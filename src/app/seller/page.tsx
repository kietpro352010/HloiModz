import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Clock,
  Coins,
  Plus,
  ShoppingBag,
  Store,
  TrendingUp,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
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
import { SellerNotificationsCard } from "@/components/seller/SellerNotificationsCard";
import {
  SellerSettlementsPanel,
  type SellerSettlementOrderItem,
} from "@/components/seller/SellerSettlementsPanel";
import { AnimatedMetricValue } from "@/components/motion/MotionPrimitives";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import {
  classifyProductStockHealth,
  computeProductCatalogSummary,
  type ProductStockHealth,
} from "@/lib/admin/product-analytics";
import {
  getProductSellerApproval,
  getProductSellerInfo,
  isProductOwnedBySeller,
  isSellerProfile,
  parseOrderSellerSettlement,
} from "@/lib/auth/roles";
import { formatAccountHandle } from "@/lib/auth/username";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Json, ProductMode } from "@/lib/supabase/types";
import { isFixedAutoProduct } from "@/lib/utils/product-media";
import { parseProductSnapshot } from "@/lib/validation/order";

export const metadata: Metadata = {
  title: "Tổng quan Kênh Seller | Đối tác",
};

type RawSearchParams = Record<string, string | string[] | undefined>;

function readParam(params: RawSearchParams, key: string): string {
  const val = params[key];
  if (typeof val === "string") return val.trim();
  if (Array.isArray(val) && typeof val[0] === "string") return val[0].trim();
  return "";
}

function getVnDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function formatShortVnTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

interface SellerOwnedProductRow {
  id: string;
  name: string;
  slug: string;
  price: number;
  product_mode: ProductMode;
  available_keys: number;
  stock_limit: number | null;
  low_stock_threshold: number;
  sold_count: number;
  is_visible: boolean;
  is_on_sale: boolean;
  product_specs: Json | undefined;
}

interface SellerOrderSummaryRow {
  id: string;
  order_code: string;
  product_id: string;
  quantity: number;
  total_amount: number;
  fulfillment_mode: string;
  status: string;
  created_at: string;
  approved_at: string | null;
  product_snapshot: Json;
}

interface SellerStockAlertItem {
  id: string;
  name: string;
  slug: string;
  health: Extract<ProductStockHealth, "out_of_stock" | "low_stock">;
  remaining: number;
  threshold: number;
  isKeyPool: boolean;
  isActive: boolean;
}

function buildSellerDashboardAnalytics(
  ownedProducts: readonly SellerOwnedProductRow[],
  orders: readonly SellerOrderSummaryRow[]
) {
  let totalCompletedRevenue = 0;
  let completedCount = 0;
  let inProgressCount = 0;
  let pendingApprovalCount = 0;
  let refundedCount = 0;
  let settledPayoutTotal = 0;
  let settledCount = 0;
  let pendingSettlementTotal = 0;
  let pendingSettlementCount = 0;
  let pendingManualCount = 0;

  const dayBuckets = new Map<string, DailyRevenuePoint>();
  const nowMs = Date.now();
  for (let offset = 29; offset >= 0; offset -= 1) {
    const d = new Date(nowMs - offset * 86_400_000);
    const key = getVnDateKey(d);
    const [, month, day] = key.split("-");
    dayBuckets.set(key, {
      dateKey: key,
      label: `${day}/${month}`,
      revenue: 0,
      deposits: 0,
    });
  }

  const productStatsMap = new Map<
    string,
    { completedUnits: number; revenue: number; pendingManual: number }
  >();

  for (const ord of orders) {
    const stats = productStatsMap.get(ord.product_id) ?? {
      completedUnits: 0,
      revenue: 0,
      pendingManual: 0,
    };

    if (ord.status === "completed") {
      completedCount += 1;
      totalCompletedRevenue += ord.total_amount;
      stats.completedUnits += ord.quantity;
      stats.revenue += ord.total_amount;

      const completedDayKey = getVnDateKey(
        new Date(ord.approved_at || ord.created_at)
      );
      const revBucket = dayBuckets.get(completedDayKey);
      if (revBucket) {
        revBucket.revenue += ord.total_amount;
      }

      const settlement = parseOrderSellerSettlement(ord.product_snapshot);
      if (settlement?.status === "settled") {
        const creditedAmount = settlement.settled_amount ?? ord.total_amount;
        settledCount += 1;
        settledPayoutTotal += creditedAmount;

        const settledDayKey = getVnDateKey(
          new Date(settlement.settled_at || ord.approved_at || ord.created_at)
        );
        const payoutBucket = dayBuckets.get(settledDayKey);
        if (payoutBucket) {
          payoutBucket.deposits += creditedAmount;
        }
      } else {
        pendingSettlementCount += 1;
        pendingSettlementTotal += ord.total_amount;
      }
    } else if (ord.status === "refunded") {
      refundedCount += 1;
    } else {
      if (ord.status === "in_progress") {
        inProgressCount += 1;
      } else if (ord.status === "pending_approval") {
        pendingApprovalCount += 1;
      }
      if (
        ord.fulfillment_mode === "manual" &&
        (ord.status === "pending_approval" || ord.status === "in_progress")
      ) {
        pendingManualCount += 1;
        stats.pendingManual += 1;
      }
    }

    productStatsMap.set(ord.product_id, stats);
  }

  const series = Array.from(dayBuckets.values());
  const sellerStatusBreakdown: OrderStatusChartPoint[] = [
    { name: "Hoàn tất", count: completedCount, color: "#10B981" },
    { name: "Đang xử lý", count: inProgressCount, color: "#06B6D4" },
    { name: "Chờ giao tay", count: pendingApprovalCount, color: "#F59E0B" },
    { name: "Đã hoàn tiền", count: refundedCount, color: "#F43F5E" },
  ];

  const sellerTopProducts: TopProductChartPoint[] = ownedProducts
    .map((p) => {
      const st = productStatsMap.get(p.id);
      return {
        name: p.name,
        revenue: st?.revenue ?? 0,
        units: st?.completedUnits ?? 0,
      };
    })
    .filter((p) => p.revenue > 0)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 6);

  const enrichedProducts = ownedProducts;
  const catalogSummary = computeProductCatalogSummary(enrichedProducts);

  const stockAlerts: SellerStockAlertItem[] = [];
  for (const prod of enrichedProducts) {
    const approval = getProductSellerApproval(prod);
    if (approval.status === "rejected") continue;
    const stock = classifyProductStockHealth(prod);
    if (stock.health !== "out_of_stock" && stock.health !== "low_stock") {
      continue;
    }
    stockAlerts.push({
      id: prod.id,
      name: prod.name,
      slug: prod.slug,
      health: stock.health,
      remaining: stock.remaining ?? 0,
      threshold: stock.threshold,
      isKeyPool: stock.isKeyPool,
      isActive: Boolean(prod.is_visible && prod.is_on_sale),
    });
  }
  stockAlerts.sort((a, b) => {
    if (a.health !== b.health) {
      return a.health === "out_of_stock" ? -1 : 1;
    }
    return a.remaining - b.remaining;
  });

  const sortedProducts = [...enrichedProducts].sort((a, b) => {
    const revDiff =
      (productStatsMap.get(b.id)?.revenue ?? 0) -
      (productStatsMap.get(a.id)?.revenue ?? 0);
    if (revDiff !== 0) return revDiff;
    return (
      (productStatsMap.get(b.id)?.completedUnits ?? 0) -
      (productStatsMap.get(a.id)?.completedUnits ?? 0)
    );
  });

  const averageOrderValue =
    completedCount > 0 ? Math.round(totalCompletedRevenue / completedCount) : 0;
  const terminalOrders = completedCount + refundedCount;
  const completionRate =
    terminalOrders > 0
      ? Math.round((completedCount / terminalOrders) * 1000) / 10
      : null;
  const settlementRatio =
    totalCompletedRevenue > 0
      ? Math.min(
          100,
          Math.round((settledPayoutTotal / totalCompletedRevenue) * 1000) / 10
        )
      : null;

  return {
    totalCompletedRevenue,
    completedCount,
    inProgressCount,
    pendingApprovalCount,
    refundedCount,
    settledPayoutTotal,
    settledCount,
    pendingSettlementTotal,
    pendingSettlementCount,
    pendingManualCount,
    series,
    sellerStatusBreakdown,
    sellerTopProducts,
    productStatsMap,
    catalogSummary,
    stockAlerts,
    sortedProducts,
    averageOrderValue,
    completionRate,
    settlementRatio,
  };
}

async function SellerDashboardContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<RawSearchParams>;
}) {
  const [access, supabase, rawParams] = await Promise.all([
    getAdminPageAccessOrRedirect(),
    tryCreateClient(),
    searchParamsPromise,
  ]);
  if (!access.allowed) {
    forbidden();
  }

  const profile = access.ctx.profile;
  const isOwnerAdmin = profile.role === "admin";
  const isSeller = isSellerProfile(profile);

  if (!isOwnerAdmin && !isSeller) {
    forbidden();
  }

  const db = tryCreateAdminClient() ?? supabase;
  if (!db) {
    return <ErrorState message="Chưa cấu hình kết nối Supabase." />;
  }

  const rawSellerId = isOwnerAdmin ? readParam(rawParams, "sellerId") : "";
  const validSellerId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    rawSellerId
  )
    ? rawSellerId
    : "";
  const scopedSellerId = isOwnerAdmin ? validSellerId || null : access.ctx.userId;
  const withSellerScope = (href: string): string => {
    if (!isOwnerAdmin || !validSellerId) return href;
    const sep = href.includes("?") ? "&" : "?";
    return `${href}${sep}sellerId=${encodeURIComponent(validSellerId)}`;
  };

  let productsQuery = db
    .from("products_public")
    .select(
      "id, name, slug, price, product_mode, available_keys, stock_limit, low_stock_threshold, sold_count, is_visible, is_on_sale, product_specs"
    )
    .order("created_at", { ascending: false });

  if (scopedSellerId) {
    productsQuery = productsQuery.contains("product_specs", {
      seller_id: scopedSellerId,
    });
  }

  const [productsRes, scopedProfileRes] = await Promise.all([
    productsQuery,
    isOwnerAdmin && validSellerId
      ? db
          .from("profiles")
          .select("id, username, email, balance, bonus_balance")
          .eq("id", validSellerId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const ownedProducts = (productsRes.data ?? []).filter((p) => {
    if (scopedSellerId) {
      return isProductOwnedBySeller(p.product_specs, scopedSellerId);
    }
    return Boolean(getProductSellerInfo(p.product_specs).sellerId);
  }) as SellerOwnedProductRow[];

  const ownedProductIds = ownedProducts.map((p) => p.id);
  const ownedProductMap = new Map(ownedProducts.map((p) => [p.id, p]));

  const [ordersRes, notificationsRes] = await Promise.all([
    ownedProductIds.length > 0
      ? db
          .from("orders")
          .select(
            "id, order_code, product_id, quantity, total_amount, fulfillment_mode, status, created_at, approved_at, product_snapshot"
          )
          .in("product_id", ownedProductIds)
          .order("created_at", { ascending: false })
          .limit(300)
      : Promise.resolve({ data: [] }),
    scopedSellerId
      ? db
          .from("user_notifications")
          .select("*")
          .eq("user_id", scopedSellerId)
          .order("created_at", { ascending: false })
          .limit(10)
      : Promise.resolve({ data: [] }),
  ]);

  const orders = (ordersRes.data ?? []) as SellerOrderSummaryRow[];
  const {
    totalCompletedRevenue,
    completedCount,
    refundedCount,
    settledPayoutTotal,
    settledCount,
    pendingSettlementTotal,
    pendingSettlementCount,
    pendingManualCount,
    series,
    sellerStatusBreakdown,
    sellerTopProducts,
    productStatsMap,
    catalogSummary,
    stockAlerts,
    sortedProducts,
    averageOrderValue,
    completionRate,
    settlementRatio,
  } = buildSellerDashboardAnalytics(ownedProducts, orders);

  const approvedProductCount = catalogSummary.sellerApprovedCount;
  const pendingProductApprovalCount = catalogSummary.sellerPendingCount;
  const rejectedProductCount = catalogSummary.sellerRejectedCount;
  const outOfStockCount = catalogSummary.outOfStockCount;

  const pendingManualOrders = orders
    .filter(
      (o) =>
        o.fulfillment_mode === "manual" &&
        (o.status === "pending_approval" || o.status === "in_progress")
    )
    .slice(0, 6);

  const inspectedSellerHandle =
    isOwnerAdmin && scopedProfileRes.data
      ? formatAccountHandle(scopedProfileRes.data)
      : validSellerId
        ? "seller"
        : null;
  const walletSource =
    isOwnerAdmin && scopedProfileRes.data ? scopedProfileRes.data : profile;
  const walletBalance = Number(walletSource.balance ?? 0);
  const walletBonusBalance = Number(walletSource.bonus_balance ?? 0);
  const withdrawableCash = Math.max(0, walletBalance - walletBonusBalance);

  const rejectedProducts = ownedProducts
    .map((prod) => ({
      prod,
      approval: getProductSellerApproval(prod),
    }))
    .filter((entry) => entry.approval.status === "rejected");

  const settlementOrderItems: SellerSettlementOrderItem[] = orders.map((ord) => {
    const prodName =
      ownedProductMap.get(ord.product_id)?.name ??
      parseProductSnapshot(ord.product_snapshot).name ??
      "Sản phẩm";
    const settlement = parseOrderSellerSettlement(ord.product_snapshot);
    const settlementStatus: SellerSettlementOrderItem["settlementStatus"] =
      ord.status === "completed"
        ? settlement?.status === "settled"
          ? "settled"
          : "pending_admin_review"
        : "not_applicable";
    return {
      id: ord.id,
      orderCode: ord.order_code,
      productName: prodName,
      quantity: ord.quantity,
      totalAmount: ord.total_amount,
      fulfillmentMode: ord.fulfillment_mode,
      status: ord.status,
      createdAt: ord.created_at,
      completedAt: ord.approved_at,
      settlementStatus,
      settledAmount: settlement?.settled_amount ?? null,
      settledAt: settlement?.settled_at ?? null,
      settlementNote: settlement?.settlement_note ?? null,
    };
  });

  const tabParam = readParam(rawParams, "tab");
  const opsBadgeCount =
    pendingManualCount +
    stockAlerts.length +
    pendingProductApprovalCount +
    rejectedProductCount;
  const resolvedInitialTab =
    tabParam === "ops" || tabParam === "analytics" || tabParam === "settlements"
      ? tabParam
      : pendingManualCount > 0 || stockAlerts.length > 0 || rejectedProductCount > 0
        ? "ops"
        : "analytics";

  const analyticsTabContent = (
    <>
      {/* 30-Day Chart */}
      <section className="vault-card rounded-2xl p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Doanh thu &amp; Tiền Admin đã cộng (7 / 14 / 30 ngày)
            </h2>
            <p className="text-xs text-slate-500">
              Thống kê theo múi giờ Việt Nam (UTC+7), đơn vị VND.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent-primary)]" />
              Doanh thu đơn Seller
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
              Tiền Admin đã cộng
            </span>
          </div>
        </div>
        <RevenueChartLoader
          data={series}
          primaryLabel="Doanh thu đơn Seller"
          secondaryLabel="Tiền Admin đã cộng"
        />
      </section>

      {/* Seller Breakdown Analytics */}
      <DashboardBreakdownChartsLoader
        statusBreakdown={sellerStatusBreakdown}
        topProducts={sellerTopProducts}
        statusTitle="Phân bổ trạng thái đơn hàng của bạn"
        topProductsTitle="Top sản phẩm bán chạy nhất của bạn"
      />

      {/* Per-Product Breakdown */}
      <section className="vault-card space-y-3 rounded-2xl p-5">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Hiệu suất theo từng sản phẩm ({ownedProducts.length})
            </h2>
            <p className="text-[11px] text-slate-500">
              Tồn kho, lượt bán và tỷ trọng doanh thu từng mặt hàng của gian hàng.
            </p>
          </div>
          <Link
            href={withSellerScope("/seller/products")}
            className="text-xs font-medium text-[#1447E6] hover:underline"
          >
            Quản lý SP →
          </Link>
        </div>

        {ownedProducts.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            Bạn chưa đăng sản phẩm nào. Vào mục Sản phẩm &amp; Kho hàng để tạo sản phẩm đầu tiên.
          </p>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="grid gap-2.5 md:hidden">
              {sortedProducts.map((prod) => {
                const st = productStatsMap.get(prod.id) ?? {
                  completedUnits: 0,
                  revenue: 0,
                  pendingManual: 0,
                };
                const keyCount = prod.available_keys ?? 0;
                const fixedAuto = isFixedAutoProduct(prod);
                const stockDisplay =
                  prod.product_mode === "paid_auto"
                    ? fixedAuto
                      ? prod.stock_limit === null
                        ? "Không GH"
                        : `${prod.stock_limit} lượt`
                      : `${keyCount} mục`
                    : prod.stock_limit === null
                      ? "Không GH"
                      : `${prod.stock_limit} lượt`;
                const stockStatus = classifyProductStockHealth(prod);
                const revenueShare =
                  totalCompletedRevenue > 0
                    ? Math.min(
                        100,
                        Math.round((st.revenue / totalCompletedRevenue) * 1000) / 10
                      )
                    : 0;
                const approval = getProductSellerApproval(prod);

                return (
                  <div
                    key={`mob-prod-${prod.id}`}
                    className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">{prod.name}</p>
                        <p className="mt-0.5 text-[10px] text-slate-500">
                          {approval.status === "pending"
                            ? "Chờ Admin duyệt"
                            : approval.status === "rejected"
                              ? "Admin từ chối"
                              : prod.is_visible && prod.is_on_sale
                                ? "Đang mở bán"
                                : "Đang tạm ẩn"}
                          {st.pendingManual > 0
                            ? ` · ${st.pendingManual} đơn chờ giao`
                            : ""}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-[11px] tabular-nums ${
                          stockStatus.health === "out_of_stock"
                            ? "text-rose-700 dark:text-rose-300"
                            : stockStatus.health === "low_stock"
                              ? "text-amber-800 dark:text-amber-300"
                              : "text-slate-600"
                        }`}
                      >
                        Kho: {stockDisplay}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-[11px]">
                      <div>
                        <span className="text-slate-500">
                          {prod.price.toLocaleString("vi-VN")} ₫ · Đã bán {st.completedUnits}
                        </span>
                        <p className="font-mono font-semibold text-slate-900 tabular-nums">
                          {st.revenue.toLocaleString("vi-VN")} ₫
                          {totalCompletedRevenue > 0 ? ` (${revenueShare}%)` : ""}
                        </p>
                      </div>
                      <Link
                        href={withSellerScope(
                          stockStatus.isKeyPool
                            ? `/seller/products?tab=keys&productId=${encodeURIComponent(prod.id)}`
                            : `/seller/products?q=${encodeURIComponent(prod.slug)}`
                        )}
                        className="inline-flex min-h-8 items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-800"
                      >
                        {stockStatus.isKeyPool ? "Nạp kho" : "Quản lý"}
                      </Link>
                    </div>
                  </div>
                );
              })}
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
                      Hình thức
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Đơn giá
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
                    <th scope="col" className="py-2 text-right font-medium">
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sortedProducts.map((prod) => {
                    const st = productStatsMap.get(prod.id) ?? {
                      completedUnits: 0,
                      revenue: 0,
                      pendingManual: 0,
                    };
                    const keyCount = prod.available_keys ?? 0;
                    const fixedAuto = isFixedAutoProduct(prod);
                    const stockDisplay =
                      prod.product_mode === "paid_auto"
                        ? fixedAuto
                          ? prod.stock_limit === null
                            ? "Không giới hạn"
                            : `${prod.stock_limit} lượt`
                          : `${keyCount} mục`
                        : prod.stock_limit === null
                          ? "Không giới hạn"
                          : `${prod.stock_limit} lượt`;

                    const stockStatus = classifyProductStockHealth(prod);
                    const revenueShare =
                      totalCompletedRevenue > 0
                        ? Math.min(
                            100,
                            Math.round((st.revenue / totalCompletedRevenue) * 1000) / 10
                          )
                        : 0;

                    const modeLabel =
                      prod.product_mode === "paid_auto"
                        ? "Tự động"
                        : prod.product_mode === "paid_manual" ||
                            prod.product_mode === "service"
                          ? "Thủ công"
                          : "Miễn phí";

                    const approval = getProductSellerApproval(prod);

                    return (
                      <tr key={prod.id} className="text-slate-800">
                        <td className="py-2.5 pr-4">
                          <p className="font-medium text-slate-900">{prod.name}</p>
                          <p className="font-mono text-[10px] text-slate-500">
                            {approval.status === "pending"
                              ? "Chờ Admin duyệt lên shop"
                              : approval.status === "rejected"
                                ? `Admin từ chối${approval.rejectionReason ? `: ${approval.rejectionReason}` : ""}`
                                : prod.is_visible && prod.is_on_sale
                                  ? "Đã duyệt · Đang mở bán"
                                  : "Đã duyệt · Đang tạm ẩn"}
                            {st.pendingManual > 0
                              ? ` · ${st.pendingManual} đơn chờ giao`
                              : ""}
                          </p>
                        </td>
                        <td className="py-2.5 pr-4">{modeLabel}</td>
                        <td className="py-2.5 pr-4 font-mono tabular-nums">
                          {prod.price.toLocaleString("vi-VN")} ₫
                        </td>
                        <td className="py-2.5 pr-4 font-mono tabular-nums">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={
                                stockStatus.health === "out_of_stock"
                                  ? "text-rose-700"
                                  : stockStatus.health === "low_stock"
                                    ? "text-amber-800"
                                    : "text-slate-800"
                              }
                            >
                              {stockDisplay}
                            </span>
                            {(stockStatus.health === "out_of_stock" ||
                              stockStatus.health === "low_stock") && (
                              <span
                                className={`rounded-full border px-1.5 py-0.5 text-[10px] ${
                                  stockStatus.health === "out_of_stock"
                                    ? "border-rose-500/35 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                    : "border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                                }`}
                              >
                                {stockStatus.label}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 pr-4 font-mono tabular-nums">
                          {st.completedUnits}
                        </td>
                        <td className="py-2.5 pr-4">
                          <p className="font-mono font-semibold text-slate-900 tabular-nums">
                            {st.revenue.toLocaleString("vi-VN")} ₫
                          </p>
                          {totalCompletedRevenue > 0 && (
                            <div className="mt-1 flex items-center gap-1.5">
                              <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-50">
                                <div
                                  style={{ width: `${revenueShare}%` }}
                                  className="h-full bg-[#1447E6]"
                                />
                              </div>
                              <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                                {revenueShare}%
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 text-right">
                          <Link
                            href={withSellerScope(
                              stockStatus.isKeyPool
                                ? `/seller/products?tab=keys&productId=${encodeURIComponent(prod.id)}`
                                : `/seller/products?q=${encodeURIComponent(prod.slug)}`
                            )}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-800 hover:border-slate-200 hover:text-slate-900"
                          >
                            {stockStatus.isKeyPool ? "Nạp kho" : "Quản lý"}
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </>
  );

  const opsTabContent = (
    <>
      {stockAlerts.length > 0 && (
        <section
          aria-label="Cảnh báo tồn kho sản phẩm Seller"
          className="rounded-2xl border border-rose-200 bg-rose-500/10 p-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
            <div className="flex items-center gap-2 font-semibold text-rose-700">
              <AlertTriangle className="h-4 w-4 text-rose-400" />
              <span>Cảnh báo kho hàng sắp hết / hết hàng ({stockAlerts.length})</span>
            </div>
            <Link
              href={withSellerScope("/seller/products?mode=stock_alert")}
              className="text-xs font-medium text-rose-700 hover:text-slate-900 hover:underline"
            >
              Lọc tất cả trên Quản lý SP →
            </Link>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {stockAlerts.slice(0, 6).map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">{item.name}</p>
                  <p className="mt-0.5 font-mono text-[10px] text-slate-500">
                    {item.health === "out_of_stock"
                      ? "Hết hàng (0)"
                      : `Còn ${item.remaining} (mức báo ≤${item.threshold})`}
                    {!item.isActive ? " · Đang ẩn" : ""}
                  </p>
                </div>
                <Link
                  href={withSellerScope(
                    item.isKeyPool
                      ? `/seller/products?tab=keys&productId=${encodeURIComponent(item.id)}`
                      : `/seller/products?q=${encodeURIComponent(item.slug)}`
                  )}
                  className="shrink-0 rounded-lg border border-emerald-200 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-500/25"
                >
                  {item.isKeyPool ? "Nạp kho" : "Cập nhật"}
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {(pendingProductApprovalCount > 0 || rejectedProductCount > 0) && (
        <section className="space-y-3 rounded-2xl border border-amber-200 bg-amber-500/10 p-4 text-xs text-amber-800">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-slate-900">
                Trạng thái kiểm duyệt sản phẩm Seller lên Cửa hàng
              </p>
              <p className="mt-0.5 text-[11px] text-amber-800/85">
                Hiện có{" "}
                <strong className="font-mono text-slate-900">{pendingProductApprovalCount}</strong>{" "}
                sản phẩm đang chờ Admin phê duyệt
                {rejectedProductCount > 0
                  ? ` và ${rejectedProductCount} sản phẩm cần chỉnh sửa lại theo góp ý Admin`
                  : ""}
                . Sản phẩm chỉ xuất hiện công khai sau khi Admin bấm duyệt.
              </p>
            </div>
            <Link
              href={withSellerScope("/seller/products")}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-amber-200 bg-white px-3 py-1.5 font-semibold text-amber-800 hover:text-slate-900"
            >
              <span>Kiểm tra &amp; Xem trước SP</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {rejectedProducts.length > 0 && (
            <div className="space-y-2 border-t border-amber-200/70 pt-2.5">
              <p className="text-[11px] font-semibold text-rose-700">
                Cần chỉnh sửa &amp; gửi duyệt lại ({rejectedProducts.length}):
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {rejectedProducts.slice(0, 6).map(({ prod, approval }) => (
                  <div
                    key={`rej-${prod.id}`}
                    className="flex items-start justify-between gap-2 rounded-xl border border-rose-200 bg-white p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">{prod.name}</p>
                      <p className="mt-0.5 text-[11px] text-rose-700">
                        Lý do Admin: {approval.rejectionReason || "Vui lòng cập nhật lại nội dung & ảnh minh họa."}
                      </p>
                    </div>
                    <Link
                      href={withSellerScope(
                        `/seller/products?mode=seller_rejected&q=${encodeURIComponent(prod.slug)}`
                      )}
                      className="shrink-0 rounded-lg border border-rose-200 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-500/20"
                    >
                      Sửa ngay
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {scopedSellerId && (
        <SellerNotificationsCard
          key={scopedSellerId}
          notifications={notificationsRes.data ?? []}
          readOnly={Boolean(isOwnerAdmin && scopedSellerId !== access.ctx.userId)}
        />
      )}

      {/* Pending Manual Fulfillment Queue (Full Width — sidebar already carries navigation) */}
      <section className="vault-card space-y-3 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Hàng đợi đơn thủ công cần Seller giao ({pendingManualCount})
            </h2>
            <p className="text-[11px] text-slate-500">
              Sau khi bạn giao đơn thành công, hệ thống tự động báo Admin để kiểm tra và cộng tiền vào ví của bạn.
            </p>
          </div>
          <Link
            href={withSellerScope("/seller/orders?status=actionable")}
            className="text-xs font-medium text-[#1447E6] hover:underline"
          >
            Xử lý tất cả →
          </Link>
        </div>

        {pendingManualOrders.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            Tuyệt vời! Hiện không có đơn thủ công nào đang chờ giao.
          </p>
        ) : (
          <div className="space-y-2 text-xs">
            {pendingManualOrders.map((ord) => {
              const prodName =
                ownedProductMap.get(ord.product_id)?.name ??
                parseProductSnapshot(ord.product_snapshot).name ??
                "Sản phẩm";
              return (
                <div
                  key={ord.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-slate-50 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-slate-900">
                        {ord.order_code}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                          ord.status === "in_progress"
                            ? "border-cyan-500/35 bg-cyan-500/15 text-sky-700 dark:text-sky-300"
                            : "border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                        }`}
                      >
                        {ord.status === "in_progress"
                          ? "Đang xử lý"
                          : "Chờ tiếp nhận"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-slate-600">
                      {prodName} ×{ord.quantity} ·{" "}
                      <span className="font-mono text-slate-900">
                        {ord.total_amount.toLocaleString("vi-VN")} ₫
                      </span>
                    </p>
                  </div>
                  <Link
                    href={withSellerScope(
                      `/seller/orders?q=${encodeURIComponent(ord.order_code)}`
                    )}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-[var(--accent-solid)] px-3 py-1.5 font-semibold text-white hover:brightness-110"
                  >
                    <span>Mở giao đơn</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Settlement Tracker Table + Mobile Cards */}
      <section className="vault-card space-y-3 rounded-2xl p-5">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Đối soát đơn hàng &amp; Xác nhận cộng tiền gần đây
            </h2>
            <p className="text-[11px] text-slate-500">
              Tiến độ đối soát: {settlementRatio !== null ? `${settlementRatio}%` : "—"} ({settledCount} đã cộng · {pendingSettlementCount} chờ xác nhận)
            </p>
          </div>
          <Link
            href={withSellerScope("/seller/orders")}
            className="text-xs font-medium text-[#1447E6] hover:underline"
          >
            Xem tất cả →
          </Link>
        </div>

        {orders.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            Chưa có đơn hàng nào phát sinh cho sản phẩm của bạn.
          </p>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="grid gap-2.5 md:hidden">
              {orders.slice(0, 12).map((ord) => {
                const snapName =
                  ownedProductMap.get(ord.product_id)?.name ??
                  parseProductSnapshot(ord.product_snapshot).name ??
                  "Sản phẩm";
                const settlement = parseOrderSellerSettlement(ord.product_snapshot);
                const statusLabel =
                  ord.status === "completed"
                    ? "Hoàn tất"
                    : ord.status === "in_progress"
                      ? "Đang xử lý"
                      : ord.status === "pending_approval"
                        ? "Chờ giao tay"
                        : "Đã hoàn tiền";

                return (
                  <div
                    key={`mob-settle-${ord.id}`}
                    className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-900">
                        {ord.order_code}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {formatShortVnTime(ord.approved_at ?? ord.created_at)}
                      </span>
                    </div>
                    <p className="text-slate-800">
                      {snapName} ×{ord.quantity}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {ord.total_amount.toLocaleString("vi-VN")} ₫ · {statusLabel}
                      </span>
                      {ord.status === "completed" ? (
                        settlement?.status === "settled" ? (
                          <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                            Đã cộng +
                            {(settlement.settled_amount ?? ord.total_amount).toLocaleString("vi-VN")} ₫
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full border border-amber-200 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                            Chờ Admin cộng
                          </span>
                        )
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 uppercase text-slate-500">
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Mã đơn
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Sản phẩm
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Giá trị đơn
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Trạng thái đơn
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Đối soát Admin
                    </th>
                    <th scope="col" className="py-2 text-right font-medium">
                      Thời gian
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {orders.slice(0, 12).map((ord) => {
                    const snapName =
                      ownedProductMap.get(ord.product_id)?.name ??
                      parseProductSnapshot(ord.product_snapshot).name ??
                      "Sản phẩm";
                    const settlement = parseOrderSellerSettlement(
                      ord.product_snapshot
                    );
                    const statusLabel =
                      ord.status === "completed"
                        ? "Hoàn tất"
                        : ord.status === "in_progress"
                          ? "Đang xử lý"
                          : ord.status === "pending_approval"
                            ? "Chờ giao tay"
                            : "Đã hoàn tiền";

                    return (
                      <tr key={ord.id} className="text-slate-800">
                        <td className="py-2.5 pr-4 font-mono font-semibold text-slate-900">
                          {ord.order_code}
                        </td>
                        <td className="py-2.5 pr-4">
                          {snapName} ×{ord.quantity}
                        </td>
                        <td className="py-2.5 pr-4 font-mono text-slate-900 tabular-nums">
                          {ord.total_amount.toLocaleString("vi-VN")} ₫
                        </td>
                        <td className="py-2.5 pr-4">{statusLabel}</td>
                        <td className="py-2.5 pr-4">
                          {ord.status === "completed" ? (
                            settlement?.status === "settled" ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                                Admin đã cộng +
                                {(settlement.settled_amount ?? ord.total_amount).toLocaleString("vi-VN")}{" "}
                                ₫
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                                Chờ Admin xác nhận
                              </span>
                            )
                          ) : (
                            <span className="text-zinc-500">—</span>
                          )}
                        </td>
                        <td className="py-2.5 text-right text-[11px] text-slate-500">
                          {formatShortVnTime(ord.approved_at ?? ord.created_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </>
  );

  const settlementsTabContent = (
    <SellerSettlementsPanel
      orders={settlementOrderItems}
      totalCompletedRevenue={totalCompletedRevenue}
      settledPayoutTotal={settledPayoutTotal}
      pendingSettlementTotal={pendingSettlementTotal}
      settledCount={settledCount}
      pendingSettlementCount={pendingSettlementCount}
      settlementRatio={settlementRatio}
      walletBalance={walletBalance}
      withdrawableCash={withdrawableCash}
      isOwnerInspecting={isOwnerAdmin}
      sellerOrdersBaseHref={withSellerScope("/seller/orders")}
    />
  );

  const sellerTabs: DashboardTabItem[] = [
    {
      id: "analytics",
      label: "Thống kê & Hiệu suất SP",
      content: analyticsTabContent,
    },
    {
      id: "ops",
      label: "Vận hành & Đơn cần giao",
      badge: opsBadgeCount,
      badgeTone: outOfStockCount > 0 || rejectedProductCount > 0 ? "rose" : "amber",
      content: opsTabContent,
    },
    {
      id: "settlements",
      label: "Đối soát & Thu nhập",
      badge: pendingSettlementCount,
      badgeTone: "amber",
      content: settlementsTabContent,
    },
  ];

  return (
    <div className="space-y-3.5 sm:space-y-6">
      {isOwnerAdmin && inspectedSellerHandle && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-[#1447E6]">
          <span>
            Chế độ Admin giám sát kênh Đối tác{" "}
            <strong className="font-mono text-slate-900">@{inspectedSellerHandle}</strong>
            {" · "}
            Ví hiện tại:{" "}
            <strong className="font-mono text-emerald-700 tabular-nums">
              {walletBalance.toLocaleString("vi-VN")} ₫
            </strong>
          </span>
          <div className="flex items-center gap-3">
            <Link
              href="/admin/sellers"
              className="text-[#1447E6] hover:text-slate-900 hover:underline"
            >
              Về Quản lý Seller
            </Link>
            <Link
              href="/seller"
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-900 hover:border-slate-200"
            >
              Xem tổng hợp tất cả Seller
            </Link>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-4">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <div className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15 sm:h-10 sm:w-10">
            <Store className="h-4 w-4 text-[var(--accent-text)] sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              Tổng quan Kênh Seller
            </h1>
            <p className="hidden text-xs text-slate-500 sm:block">
              {isOwnerAdmin && !scopedSellerId
                ? "Tổng hợp gian hàng của tất cả Đối tác. Chọn từng Seller từ mục Đối tác để xem riêng."
                : "Quản lý sản phẩm, kho tự động, giao đơn thủ công và theo dõi thanh toán từ Admin."}
            </p>
          </div>
        </div>

        <div className="grid w-full grid-cols-2 gap-2 text-xs sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          <Link
            href={withSellerScope("/seller/orders?status=actionable")}
            className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3 py-1.5 font-semibold text-white hover:brightness-110 sm:px-3.5 sm:py-2"
          >
            <ShoppingBag className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span className="truncate">Xử lý đơn ({pendingManualCount})</span>
          </Link>
          <Link
            href={withSellerScope("/seller/products")}
            className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-800 hover:border-blue-300 sm:px-3.5 sm:py-2"
          >
            <Plus className="h-3.5 w-3.5 shrink-0 text-[#1447E6] sm:h-4 sm:w-4" />
            <span className="truncate">Đăng SP / Nạp kho</span>
          </Link>
        </div>
      </div>

      {!isOwnerAdmin && (
        <details className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs">
          <summary className="cursor-pointer font-semibold text-slate-800 hover:text-[#1447E6]">
            Hướng dẫn nhanh quy trình bán hàng &amp; nhận tiền cho Đối tác Seller (4 bước)
          </summary>
          <ol className="mt-2.5 grid gap-2 border-t border-slate-200 pt-2.5 sm:grid-cols-2 lg:grid-cols-4 text-[11px] text-slate-600">
            <li className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
              <strong className="text-slate-900">1. Đăng SP &amp; Nạp kho</strong>
              <p className="mt-0.5">Tạo sản phẩm Tự động (nạp kho) hoặc Thủ công tại mục Sản phẩm.</p>
            </li>
            <li className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
              <strong className="text-slate-900">2. Chờ Admin duyệt</strong>
              <p className="mt-0.5">Admin xem trước &amp; phê duyệt trước khi hiển thị công khai trên shop.</p>
            </li>
            <li className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
              <strong className="text-slate-900">3. Giao đơn cho khách</strong>
              <p className="mt-0.5">Đơn tự động giao tức thì; đơn thủ công bạn xử lý tại mục Đơn hàng.</p>
            </li>
            <li className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
              <strong className="text-slate-900">4. Đối soát &amp; Nhận tiền</strong>
              <p className="mt-0.5">Admin đối soát đơn hoàn tất và quyết toán cộng thu nhập vào ví Seller.</p>
            </li>
          </ol>
        </details>
      )}

      {/* Unified 4-Card KPI Overview (2x2 compact grid on mobile, 4-col on desktop) */}
      <section
        aria-label="Chỉ số tổng quan kênh Seller"
        className="grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-4"
      >
        <div className="vault-card min-w-0 rounded-xl p-2.5 sm:rounded-2xl sm:p-4">
          <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 sm:text-xs">
            <span className="truncate">Doanh thu hoàn tất</span>
            <TrendingUp className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)] sm:h-4 sm:w-4" />
          </div>
          <p className="mt-1 truncate font-mono text-base font-bold text-slate-900 tabular-nums sm:mt-2 sm:text-xl">
            <AnimatedMetricValue value={totalCompletedRevenue} suffix={"\u00A0₫"} />
          </p>
          <p className="mt-0.5 text-[10px] leading-snug text-slate-500 tabular-nums sm:mt-1 sm:text-[11px]">
            {completedCount} đơn
            <span className="hidden sm:inline">
              {" "}
              (TB {averageOrderValue.toLocaleString("vi-VN")} ₫)
            </span>
            {completionRate !== null ? ` · ${completionRate}%` : ""}
            {refundedCount > 0 ? ` · ${refundedCount} hoàn` : ""}
          </p>
        </div>

        <div className="vault-card min-w-0 rounded-xl p-2.5 sm:rounded-2xl sm:p-4">
          <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 sm:text-xs">
            <span className="truncate">Admin đã cộng</span>
            <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400 sm:h-4 sm:w-4" />
          </div>
          <p className="mt-1 truncate font-mono text-base font-bold text-emerald-700 tabular-nums sm:mt-2 sm:text-xl">
            <AnimatedMetricValue value={settledPayoutTotal} suffix={"\u00A0₫"} />
          </p>
          <p className="mt-0.5 text-[10px] leading-snug text-slate-500 tabular-nums sm:mt-1 sm:text-[11px]">
            {settlementRatio !== null ? `${settlementRatio}%` : `${settledCount} đơn`}
            {" · "}Ví: {walletBalance.toLocaleString("vi-VN")} ₫
          </p>
        </div>

        <div className="vault-card min-w-0 rounded-xl p-2.5 sm:rounded-2xl sm:p-4">
          <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 sm:text-xs">
            <span className="truncate">Chờ cộng tiền</span>
            <Coins className="h-3.5 w-3.5 shrink-0 text-slate-500 sm:h-4 sm:w-4" />
          </div>
          <p
            className={`mt-1 truncate font-mono text-base font-bold tabular-nums sm:mt-2 sm:text-xl ${
              pendingSettlementTotal > 0 ? "text-amber-800 dark:text-amber-300" : "text-slate-900"
            }`}
          >
            <AnimatedMetricValue value={pendingSettlementTotal} suffix={"\u00A0₫"} />
          </p>
          <p className="mt-0.5 text-[10px] leading-snug text-slate-500 tabular-nums sm:mt-1 sm:text-[11px]">
            {pendingSettlementCount > 0
              ? `${pendingSettlementCount} đơn chờ xác nhận`
              : "Đã đối soát đủ"}
          </p>
        </div>

        <div className="vault-card min-w-0 rounded-xl p-2.5 sm:rounded-2xl sm:p-4">
          <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 sm:text-xs">
            <span className="truncate">Đơn &amp; Kho hàng</span>
            <Clock className="h-3.5 w-3.5 shrink-0 text-slate-500 sm:h-4 sm:w-4" />
          </div>
          <p
            className={`mt-1 font-mono text-base font-bold tabular-nums sm:mt-2 sm:text-xl ${
              pendingManualCount > 0 ? "text-amber-800 dark:text-amber-300" : "text-slate-900"
            }`}
          >
            <AnimatedMetricValue value={pendingManualCount} />{" "}
            <span className="text-[11px] font-normal text-slate-500 sm:text-xs">chờ</span>
          </p>
          <p className="mt-0.5 text-[10px] leading-snug text-slate-500 tabular-nums sm:mt-1 sm:text-[11px]">
            {approvedProductCount}/{catalogSummary.total} SP ·{" "}
            {catalogSummary.totalAvailableKeys.toLocaleString("vi-VN")} kho
            {stockAlerts.length > 0 ? (
              <span className={outOfStockCount > 0 ? " text-rose-700" : " text-amber-800"}>
                {` · ${stockAlerts.length} yếu`}
              </span>
            ) : null}
          </p>
        </div>
      </section>

      {/* Organized 2-Tab Seller Body */}
      <DashboardViewTabs
        tabs={sellerTabs}
        initialTabId={resolvedInitialTab}
        ariaLabel="Phân nhóm bảng điều khiển Kênh Seller"
      />
    </div>
  );
}

export default function SellerOverviewPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <SellerDashboardContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}

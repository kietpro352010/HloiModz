import {
  ArrowRight,
  BadgeCheck,
  Clock,
  Coins,
  Package,
  ShoppingBag,
  Store,
  TicketPercent,
  TrendingUp,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import type { DailyRevenuePoint } from "@/components/admin/RevenueChart";
import { RevenueChartLoader } from "@/components/admin/RevenueChartLoader";
import { AnimatedMetricValue } from "@/components/motion/MotionPrimitives";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import {
  getProductSellerInfo,
  isProductOwnedBySeller,
  isSellerProfile,
  parseOrderSellerSettlement,
} from "@/lib/auth/roles";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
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

  const requestedSellerId = isOwnerAdmin ? readParam(rawParams, "sellerId") : "";
  const scopedSellerId = isOwnerAdmin ? requestedSellerId || null : access.ctx.userId;

  const { data: allProducts } = await db
    .from("products")
    .select(
      "id, name, slug, price, product_mode, stock_limit, is_visible, is_on_sale, product_specs"
    )
    .order("created_at", { ascending: false });

  const ownedProducts = (allProducts ?? []).filter((p) => {
    if (scopedSellerId) {
      return isProductOwnedBySeller(p.product_specs, scopedSellerId);
    }
    return Boolean(getProductSellerInfo(p.product_specs).sellerId);
  });

  const ownedProductIds = ownedProducts.map((p) => p.id);
  const ownedProductMap = new Map(ownedProducts.map((p) => [p.id, p]));

  const [keysRes, ordersRes] = await Promise.all([
    ownedProductIds.length > 0
      ? db
          .from("product_keys")
          .select("id, product_id, status")
          .in("product_id", ownedProductIds)
      : Promise.resolve({ data: [] }),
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
  ]);

  const availableKeysByProduct = new Map<string, number>();
  for (const key of keysRes.data ?? []) {
    if (key.status === "available") {
      availableKeysByProduct.set(
        key.product_id,
        (availableKeysByProduct.get(key.product_id) ?? 0) + 1
      );
    }
  }

  const orders = ordersRes.data ?? [];

  let totalCompletedRevenue = 0;
  let completedCount = 0;
  let refundedCount = 0;
  let settledPayoutTotal = 0;
  let settledCount = 0;
  let pendingSettlementTotal = 0;
  let pendingSettlementCount = 0;
  let pendingManualCount = 0;

  // Build 14-day chart series (revenue = Seller sales, deposits = Admin settled payouts)
  const dayBuckets = new Map<string, DailyRevenuePoint>();
  const now = new Date();
  for (let offset = 13; offset >= 0; offset -= 1) {
    const d = new Date(now.getTime() - offset * 86_400_000);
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
    } else if (
      ord.fulfillment_mode === "manual" &&
      (ord.status === "pending_approval" || ord.status === "in_progress")
    ) {
      pendingManualCount += 1;
      stats.pendingManual += 1;
    }

    productStatsMap.set(ord.product_id, stats);
  }

  const series = Array.from(dayBuckets.values());

  const pendingManualOrders = orders
    .filter(
      (o) =>
        o.fulfillment_mode === "manual" &&
        (o.status === "pending_approval" || o.status === "in_progress")
    )
    .slice(0, 6);

  const activeProductsCount = ownedProducts.filter(
    (p) => p.is_visible && p.is_on_sale
  ).length;
  const outOfStockCount = ownedProducts.filter((p) => {
    if (
      !p.is_visible ||
      !p.is_on_sale ||
      p.product_mode === "free_link" ||
      p.product_mode === "free_direct"
    ) {
      return false;
    }
    if (p.product_mode === "paid_auto") {
      if (isFixedAutoProduct(p)) {
        return typeof p.stock_limit === "number" && p.stock_limit <= 0;
      }
      return (availableKeysByProduct.get(p.id) ?? 0) <= 0;
    }
    return typeof p.stock_limit === "number" && p.stock_limit <= 0;
  }).length;

  const walletBalance =
    Number(profile.balance ?? 0) + Number(profile.bonus_balance ?? 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-500/35 bg-indigo-500/15">
            <Store className="h-5 w-5 text-indigo-300" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Tổng quan Kênh Seller
            </h1>
            <p className="text-xs text-zinc-400">
              {isOwnerAdmin && !scopedSellerId
                ? "Chế độ xem tổng hợp toàn bộ sản phẩm Đối tác (Seller). Dùng ?sellerId=<id> để lọc riêng từng Seller."
                : "Quản lý sản phẩm, kho key, tự giao đơn thủ công và theo dõi xác nhận cộng tiền từ Admin."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link
            href="/seller/orders?status=actionable"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3.5 py-2 font-semibold text-white hover:brightness-110"
          >
            <ShoppingBag className="h-4 w-4" />
            <span>Xử lý đơn ({pendingManualCount})</span>
          </Link>
          <Link
            href="/seller/products"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-[#121217] px-3.5 py-2 font-medium text-zinc-200 hover:border-white/25"
          >
            <Package className="h-4 w-4 text-amber-400" />
            <span>Kho sản phẩm</span>
          </Link>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="vault-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Doanh thu đơn hoàn tất</span>
            <TrendingUp className="h-4 w-4 text-[var(--accent-text)]" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[#c084fc] tabular-nums">
            <AnimatedMetricValue value={totalCompletedRevenue} suffix={"\u00A0₫"} />
          </p>
          <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
            {completedCount} đơn hoàn tất · {refundedCount} hoàn tiền
          </p>
        </div>

        <div className="vault-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Đã được Admin cộng</span>
            <BadgeCheck className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-emerald-400 tabular-nums">
            <AnimatedMetricValue value={settledPayoutTotal} suffix={"\u00A0₫"} />
          </p>
          <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
            {settledCount} đơn đã đối soát · Ví: {walletBalance.toLocaleString("vi-VN")} ₫
          </p>
        </div>

        <div className="vault-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Chờ Admin xác nhận cộng tiền</span>
            <Coins className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-amber-300 tabular-nums">
            <AnimatedMetricValue value={pendingSettlementTotal} suffix={"\u00A0₫"} />
          </p>
          <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
            {pendingSettlementCount} đơn hoàn tất đang chờ Admin cộng
          </p>
        </div>

        <div className="vault-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Đơn thủ công cần giao</span>
            <Clock className="h-4 w-4 text-cyan-400" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[#FAFAFA] tabular-nums">
            <AnimatedMetricValue value={pendingManualCount} />
          </p>
          <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
            {activeProductsCount} SP đang bán · {outOfStockCount} hết hàng
          </p>
        </div>
      </section>

      {/* Pending Manual Fulfillment Queue + Quick Shortcuts */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="vault-card space-y-3 rounded-2xl p-5 lg:col-span-8">
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
            <div>
              <h2 className="text-sm font-bold text-[#FAFAFA]">
                Hàng đợi đơn thủ công cần Seller giao
              </h2>
              <p className="text-[11px] text-zinc-400">
                Sau khi bạn giao đơn thành công, hệ thống tự động báo Admin để kiểm tra và cộng tiền vào ví của bạn.
              </p>
            </div>
            <Link
              href="/seller/orders?status=actionable"
              className="text-xs text-[#c084fc] hover:underline"
            >
              Xử lý tất cả →
            </Link>
          </div>

          {pendingManualOrders.length === 0 ? (
            <p className="py-6 text-center text-xs text-zinc-400">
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
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/20 bg-[#09090B] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-white">
                          {ord.order_code}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            ord.status === "in_progress"
                              ? "border-cyan-500/35 bg-cyan-500/15 text-cyan-200"
                              : "border-amber-500/35 bg-amber-500/15 text-amber-200"
                          }`}
                        >
                          {ord.status === "in_progress"
                            ? "Đang xử lý"
                            : "Chờ nhận SLA"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-zinc-300">
                        {prodName} ×{ord.quantity} ·{" "}
                        <span className="font-mono text-[#c084fc]">
                          {ord.total_amount.toLocaleString("vi-VN")} ₫
                        </span>
                      </p>
                    </div>
                    <Link
                      href={`/seller/orders?q=${encodeURIComponent(ord.order_code)}`}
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

        <section
          aria-label="Lối tắt Seller"
          className="vault-card space-y-3 rounded-2xl p-5 lg:col-span-4"
        >
          <div className="border-b border-white/[0.08] pb-3">
            <h2 className="text-sm font-bold text-[#FAFAFA]">
              Công cụ Đối tác
            </h2>
            <p className="text-[11px] text-zinc-400">
              Phạm vi quyền hạn riêng cho gian hàng của bạn
            </p>
          </div>
          <div className="space-y-2 text-xs">
            <Link
              href="/seller/products"
              className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[var(--bg-primary)] px-3.5 py-2.5 text-zinc-200 hover:border-white/20"
            >
              <span className="flex items-center gap-2 font-medium">
                <Package className="h-4 w-4 text-amber-400" />
                <span>Đăng bán SP &amp; Nạp Key FIFO</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
            </Link>
            <Link
              href="/seller/orders"
              className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[var(--bg-primary)] px-3.5 py-2.5 text-zinc-200 hover:border-white/20"
            >
              <span className="flex items-center gap-2 font-medium">
                <ShoppingBag className="h-4 w-4 text-emerald-400" />
                <span>Quản lý đơn &amp; Đổi key BH</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
            </Link>
            <Link
              href="/seller/coupons"
              className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[var(--bg-primary)] px-3.5 py-2.5 text-zinc-200 hover:border-white/20"
            >
              <span className="flex items-center gap-2 font-medium">
                <TicketPercent className="h-4 w-4 text-violet-300" />
                <span>Mã giảm giá riêng của tôi</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
            </Link>
          </div>
        </section>
      </div>

      {/* 14-Day Chart */}
      <section className="vault-card rounded-2xl p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Doanh thu &amp; Tiền Admin đã cộng (14 ngày gần nhất)
            </h2>
            <p className="text-xs text-zinc-400">
              Thống kê theo múi giờ Việt Nam (UTC+7), đơn vị VND.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-zinc-300">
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
        <RevenueChartLoader data={series} />
      </section>

      {/* Per-Product Breakdown */}
      <section className="vault-card space-y-3 rounded-2xl p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#FAFAFA]">
            Hiệu suất theo từng sản phẩm ({ownedProducts.length})
          </h2>
          <Link
            href="/seller/products"
            className="text-xs text-[#c084fc] hover:underline"
          >
            Quản lý SP →
          </Link>
        </div>

        {ownedProducts.length === 0 ? (
          <p className="py-6 text-center text-xs text-zinc-400">
            Bạn chưa đăng sản phẩm nào. Vào mục Sản phẩm &amp; Kho Key để tạo sản phẩm đầu tiên.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 uppercase text-zinc-400">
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
                  <th scope="col" className="py-2 text-right font-medium">
                    Doanh thu
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {ownedProducts.map((prod) => {
                  const st = productStatsMap.get(prod.id) ?? {
                    completedUnits: 0,
                    revenue: 0,
                    pendingManual: 0,
                  };
                  const keyCount = availableKeysByProduct.get(prod.id) ?? 0;
                  const fixedAuto = isFixedAutoProduct(prod);
                  const stockDisplay =
                    prod.product_mode === "paid_auto"
                      ? fixedAuto
                        ? prod.stock_limit === null
                          ? "Không giới hạn"
                          : `${prod.stock_limit} lượt`
                        : `${keyCount} key`
                      : prod.stock_limit === null
                        ? "Không giới hạn"
                        : `${prod.stock_limit} lượt`;

                  const modeLabel =
                    prod.product_mode === "paid_auto"
                      ? "Tự động"
                      : prod.product_mode === "paid_manual" ||
                          prod.product_mode === "service"
                        ? "Thủ công"
                        : "Miễn phí";

                  return (
                    <tr key={prod.id} className="text-zinc-200">
                      <td className="py-2.5 pr-4">
                        <p className="font-medium text-white">{prod.name}</p>
                        <p className="font-mono text-[10px] text-zinc-500">
                          {prod.is_visible && prod.is_on_sale
                            ? "Đang mở bán"
                            : "Đang tạm ẩn"}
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
                        {stockDisplay}
                      </td>
                      <td className="py-2.5 pr-4 font-mono tabular-nums">
                        {st.completedUnits}
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold text-[#c084fc] tabular-nums">
                        {st.revenue.toLocaleString("vi-VN")} ₫
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Settlement Tracker Table */}
      <section className="vault-card space-y-3 rounded-2xl p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#FAFAFA]">
            Đối soát đơn hàng &amp; Xác nhận cộng tiền gần đây
          </h2>
          <Link
            href="/seller/orders"
            className="text-xs text-[#c084fc] hover:underline"
          >
            Xem tất cả →
          </Link>
        </div>

        {orders.length === 0 ? (
          <p className="py-6 text-center text-xs text-zinc-400">
            Chưa có đơn hàng nào phát sinh cho sản phẩm của bạn.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 uppercase text-zinc-400">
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
              <tbody className="divide-y divide-white/5">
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
                    <tr key={ord.id} className="text-zinc-200">
                      <td className="py-2.5 pr-4 font-mono font-semibold text-white">
                        {ord.order_code}
                      </td>
                      <td className="py-2.5 pr-4">
                        {snapName} ×{ord.quantity}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-[#c084fc] tabular-nums">
                        {ord.total_amount.toLocaleString("vi-VN")} ₫
                      </td>
                      <td className="py-2.5 pr-4">{statusLabel}</td>
                      <td className="py-2.5 pr-4">
                        {ord.status === "completed" ? (
                          settlement?.status === "settled" ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                              Admin đã cộng +
                              {(settlement.settled_amount ?? ord.total_amount).toLocaleString("vi-VN")}{" "}
                              ₫
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-200">
                              Chờ Admin xác nhận
                            </span>
                          )
                        ) : (
                          <span className="text-zinc-500">—</span>
                        )}
                      </td>
                      <td className="py-2.5 text-right text-[11px] text-zinc-400">
                        {formatShortVnTime(ord.approved_at ?? ord.created_at)}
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

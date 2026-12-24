import {
  BadgeCheck,
  Clock,
  Coins,
  Package,
  Store,
  TrendingUp,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import {
  AdminSellerPayoutsCard,
  type AdminSellerPayoutRow,
} from "@/components/admin/AdminSellerPayoutsCard";
import {
  AdminSellerProductApprovalsCard,
  type PendingSellerProductItem,
} from "@/components/admin/AdminSellerProductApprovalsCard";
import {
  AdminSellersClient,
  type AdminSellerDirectoryRow,
} from "@/components/admin/AdminSellersClient";
import { AnimatedMetricValue } from "@/components/motion/MotionPrimitives";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import {
  evaluateStaffAccess,
  getAdminPageAccessOrRedirect,
} from "@/lib/auth/guards";
import {
  getProductSellerApproval,
  getProductSellerInfo,
  isDeletedTombstoneProfile,
  isSellerProfile,
  parseOrderSellerSettlement,
} from "@/lib/auth/roles";
import { formatAccountHandle } from "@/lib/auth/username";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/types";
import { parseServiceFields, parseVolumeTiers } from "@/lib/utils/credential-format";
import {
  getRemainingStockLimit,
  isFixedAutoProduct,
  resolveConfiguredProductSpecs,
} from "@/lib/utils/product-media";
import { parseProductSnapshot } from "@/lib/validation/order";

export const metadata: Metadata = {
  title: "Quản lý Đối tác (Seller) | Admin",
};

async function AdminSellersContent() {
  const [access, supabase] = await Promise.all([
    getAdminPageAccessOrRedirect(),
    tryCreateClient(),
  ]);
  if (!access.allowed || isSellerProfile(access.ctx.profile)) {
    forbidden();
  }

  const profile = access.ctx.profile;
  const isOwnerAdmin = profile.role === "admin";
  const canProducts = evaluateStaffAccess(profile, "manage_products").ok;
  const canOrders = evaluateStaffAccess(profile, "manage_orders").ok;
  const canUsers = evaluateStaffAccess(profile, "manage_users").ok;

  if (!isOwnerAdmin && !canProducts && !canOrders && !canUsers) {
    forbidden();
  }

  const db = tryCreateAdminClient() ?? supabase;
  if (!db) {
    return <ErrorState message="Chưa cấu hình kết nối Supabase." />;
  }

  const [profilesRes, productsRes, catsRes, couponsRes] = await Promise.all([
    db
      .from("profiles")
      .select("id, username, email, full_name, role, staff_permissions, balance, bonus_balance, is_banned")
      .eq("role", "staff")
      .order("created_at", { ascending: false })
      .limit(500),
    db
      .from("products_public")
      .select(
        "id, name, slug, price, product_mode, available_keys, stock_limit, product_specs, category_id, short_description, description, original_price, flash_sale_price, flash_sale_ends_at, badge_text, thumbnail_url, gallery_urls, operational_status, sla_label, volume_tiers, service_fields, created_at"
      )
      .not("product_specs->seller_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(1000),
    canProducts
      ? db.from("categories").select("id, name")
      : Promise.resolve({ data: [] }),
    isOwnerAdmin || canProducts
      ? db.from("coupons").select("id, created_by").limit(500)
      : Promise.resolve({ data: [] }),
  ]);

  const staffProfiles = profilesRes.data ?? [];
  const profileMap = new Map(staffProfiles.map((p) => [p.id, p]));
  const catMap = new Map((catsRes.data ?? []).map((c) => [c.id, c.name]));

  // Backfill any historical seller profile referenced on products that wasn't in the staff slice
  const productSellerIds = Array.from(
    new Set(
      (productsRes.data ?? [])
        .map((p) => getProductSellerInfo(p.product_specs).sellerId)
        .filter((id): id is string => Boolean(id && !profileMap.has(id)))
    )
  );
  if (productSellerIds.length > 0) {
    const { data: missingSellerProfs } = await db
      .from("profiles")
      .select(
        "id, username, email, full_name, role, staff_permissions, balance, bonus_balance, is_banned"
      )
      .in("id", productSellerIds);
    for (const mp of missingSellerProfs ?? []) {
      profileMap.set(mp.id, mp);
    }
  }
  const allProfiles = Array.from(profileMap.values());

  const sellerMap = new Map<string, AdminSellerDirectoryRow>();

  const ensureSellerEntry = (
    sellerId: string,
    fallbackHandle?: string | null
  ): AdminSellerDirectoryRow => {
    const existing = sellerMap.get(sellerId);
    if (existing) return existing;
    const prof = profileMap.get(sellerId);
    const created: AdminSellerDirectoryRow = {
      id: sellerId,
      handle: prof ? formatAccountHandle(prof) : fallbackHandle || "seller",
      fullName: prof?.full_name ?? null,
      isBanned: Boolean(prof?.is_banned),
      isActiveSellerRole: Boolean(prof && isSellerProfile(prof)),
      walletBalance:
        isOwnerAdmin && prof ? Number(prof.balance ?? 0) : 0,
      totalProducts: 0,
      approvedProducts: 0,
      pendingApprovalProducts: 0,
      rejectedProducts: 0,
      totalOrders: 0,
      completedOrders: 0,
      pendingManualOrders: 0,
      totalRevenue: 0,
      pendingSettlementAmount: 0,
      settledPayoutAmount: 0,
      couponCount: 0,
    };
    sellerMap.set(sellerId, created);
    return created;
  };

  for (const prof of allProfiles) {
    if (!isDeletedTombstoneProfile(prof) && isSellerProfile(prof)) {
      ensureSellerEntry(prof.id);
    }
  }

  const pendingSellerProducts: PendingSellerProductItem[] = [];
  const sellerProductOwnerMap = new Map<
    string,
    { sellerId: string; sellerHandle: string; productName: string }
  >();

  for (const prod of productsRes.data ?? []) {
    const sellerInfo = getProductSellerInfo(prod.product_specs);
    if (!sellerInfo.sellerId) continue;

    const entry = ensureSellerEntry(sellerInfo.sellerId, sellerInfo.sellerHandle);
    const approval = getProductSellerApproval(prod);
    entry.totalProducts += 1;
    if (approval.status === "approved") entry.approvedProducts += 1;
    else if (approval.status === "rejected") entry.rejectedProducts += 1;
    else {
      entry.pendingApprovalProducts += 1;
      const galleryUrls = Array.isArray(prod.gallery_urls)
        ? prod.gallery_urls.filter((u): u is string => typeof u === "string")
        : [];
      pendingSellerProducts.push({
        id: prod.id,
        name: prod.name,
        slug: prod.slug,
        price: prod.price,
        productMode: prod.product_mode ?? "paid_auto",
        isFixedAuto: isFixedAutoProduct(prod),
        sellerHandle: entry.handle,
        submittedAt: approval.submittedAt ?? prod.created_at,
        preview: {
          name: prod.name,
          slug: prod.slug,
          categoryName: prod.category_id ? catMap.get(prod.category_id) ?? null : null,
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
          sellerHandle: entry.handle,
          approvalStatus: "pending",
        },
      });
    }

    sellerProductOwnerMap.set(prod.id, {
      sellerId: sellerInfo.sellerId,
      sellerHandle: entry.handle,
      productName: prod.name,
    });
  }

  for (const coupon of couponsRes.data ?? []) {
    if (coupon.created_by && sellerMap.has(coupon.created_by)) {
      const entry = sellerMap.get(coupon.created_by);
      if (entry) entry.couponCount += 1;
    }
  }

  const sellerProductIds = Array.from(sellerProductOwnerMap.keys());
  const CHUNK_SIZE = 100;
  let sellerOrdersRaw: Array<{
    id: string;
    order_code: string;
    user_id: string;
    product_id: string;
    quantity: number;
    total_amount: number;
    cash_paid?: number | null;
    bonus_paid?: number | null;
    fulfillment_mode: "auto" | "manual";
    status: string;
    created_at: string;
    approved_at: string | null;
    product_snapshot: Json;
  }> = [];

  if ((isOwnerAdmin || canOrders) && sellerProductIds.length > 0) {
    const prodChunks: string[][] = [];
    for (let i = 0; i < sellerProductIds.length; i += CHUNK_SIZE) {
      prodChunks.push(sellerProductIds.slice(i, i + CHUNK_SIZE));
    }
    const orderChunkRes = await Promise.all(
      prodChunks.map((chunk) =>
        db
          .from("orders")
          .select(
            "id, order_code, user_id, product_id, quantity, total_amount, cash_paid, bonus_paid, fulfillment_mode, status, created_at, approved_at, product_snapshot"
          )
          .in("product_id", chunk)
          .order("created_at", { ascending: false })
          .limit(500)
      )
    );
    sellerOrdersRaw = orderChunkRes
      .flatMap((r) => r.data ?? [])
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .slice(0, 500);
  }

  const buyerIds = isOwnerAdmin
    ? Array.from(
        new Set(
          sellerOrdersRaw
            .map((o) => o.user_id)
            .filter((id): id is string => Boolean(id && !profileMap.has(id)))
        )
      )
    : [];
  const buyerProfiles: Array<{
    id: string;
    username: string | null;
    email: string | null;
  }> = [];
  if (isOwnerAdmin && buyerIds.length > 0) {
    const buyerChunks: string[][] = [];
    for (let i = 0; i < buyerIds.length; i += CHUNK_SIZE) {
      buyerChunks.push(buyerIds.slice(i, i + CHUNK_SIZE));
    }
    const buyerRes = await Promise.all(
      buyerChunks.map((chunk) =>
        db
          .from("profiles")
          .select("id, username, email")
          .in("id", chunk)
      )
    );
    for (const r of buyerRes) {
      for (const row of r.data ?? []) buyerProfiles.push(row);
    }
  }
  const buyerHandleMap = new Map(allProfiles.map((p) => [p.id, formatAccountHandle(p)]));
  for (const bp of buyerProfiles) {
    buyerHandleMap.set(bp.id, formatAccountHandle(bp));
  }

  const pendingPayoutRows: AdminSellerPayoutRow[] = [];
  const settledPayoutRows: AdminSellerPayoutRow[] = [];

  for (const ord of sellerOrdersRaw ?? []) {
    const owner = sellerProductOwnerMap.get(ord.product_id);
    if (!owner) continue;
    const entry = ensureSellerEntry(owner.sellerId, owner.sellerHandle);
    entry.totalOrders += 1;

    if (ord.status === "completed") {
      entry.completedOrders += 1;

      if (isOwnerAdmin) {
        entry.totalRevenue += ord.total_amount;
        const settlement = parseOrderSellerSettlement(ord.product_snapshot);
        if (settlement?.status === "settled") {
          entry.settledPayoutAmount +=
            settlement.settled_amount ?? ord.total_amount;
        } else {
          entry.pendingSettlementAmount += ord.total_amount;
        }

        const snapName = parseProductSnapshot(ord.product_snapshot).name;
        const payoutRow: AdminSellerPayoutRow = {
          orderId: ord.id,
          orderCode: ord.order_code,
          productName: owner.productName || snapName || ord.product_id,
          quantity: ord.quantity,
          totalAmount: ord.total_amount,
          cashPaid: ord.cash_paid ?? ord.total_amount,
          bonusPaid: ord.bonus_paid ?? 0,
          buyerHandle: buyerHandleMap.get(ord.user_id) ?? "member",
          sellerId: owner.sellerId,
          sellerHandle: entry.handle,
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
        if (payoutRow.settlementStatus === "settled") {
          settledPayoutRows.push(payoutRow);
        } else {
          pendingPayoutRows.push(payoutRow);
        }
      }
    } else if (
      ord.fulfillment_mode === "manual" &&
      (ord.status === "pending_approval" || ord.status === "in_progress")
    ) {
      entry.pendingManualOrders += 1;
    }
  }

  const sellerRows = Array.from(sellerMap.values()).sort(
    (a, b) =>
      b.pendingApprovalProducts - a.pendingApprovalProducts ||
      b.pendingSettlementAmount - a.pendingSettlementAmount ||
      b.totalRevenue - a.totalRevenue
  );

  const totalPendingProducts = sellerRows.reduce(
    (sum, s) => sum + s.pendingApprovalProducts,
    0
  );
  const totalSellerProducts = sellerRows.reduce(
    (sum, s) => sum + s.totalProducts,
    0
  );
  const totalPendingManualOrders = sellerRows.reduce(
    (sum, s) => sum + s.pendingManualOrders,
    0
  );
  const totalSellerRevenue = isOwnerAdmin
    ? sellerRows.reduce((sum, s) => sum + s.totalRevenue, 0)
    : 0;
  const totalPendingSettlement = isOwnerAdmin
    ? sellerRows.reduce((sum, s) => sum + s.pendingSettlementAmount, 0)
    : 0;
  const totalSettledPayout = isOwnerAdmin
    ? sellerRows.reduce((sum, s) => sum + s.settledPayoutAmount, 0)
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-blue-200 bg-blue-50">
            <Store className="h-5 w-5 text-[#1447E6]" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Quản lý Đối tác (Seller)
            </h1>
            <p className="text-xs text-slate-500">
              Trung tâm kiểm soát toàn bộ Seller: duyệt sản phẩm lên shop, giám sát đơn hàng, mã giảm giá và xác nhận cộng tiền.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {canProducts && (
            <Link
              href="/admin/products?mode=seller_pending"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3.5 py-2 font-semibold text-white hover:brightness-110"
            >
              <Package className="h-4 w-4" aria-hidden="true" />
              <span>SP chờ duyệt ({totalPendingProducts})</span>
            </Link>
          )}
        </div>
      </div>

      {/* 4 Global Seller KPIs */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="vault-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Tổng Đối tác Seller</span>
            <Store className="h-4 w-4 text-[#1447E6]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums">
            <AnimatedMetricValue value={sellerRows.length} />
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {sellerRows.filter((s) => !s.isBanned).length} đang hoạt động
          </p>
        </div>

        <div className="vault-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>SP Seller chờ duyệt</span>
            <Clock className="h-4 w-4 text-amber-400" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-amber-800 tabular-nums">
            <AnimatedMetricValue value={totalPendingProducts} />
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Cần Admin xem trước &amp; phê duyệt
          </p>
        </div>

        {isOwnerAdmin ? (
          <>
            <div className="vault-card rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Tổng doanh thu Seller</span>
                <TrendingUp className="h-4 w-4 text-[#1447E6]" aria-hidden="true" />
              </div>
              <p className="mt-2 font-mono text-xl font-bold text-[#1447E6] tabular-nums">
                <AnimatedMetricValue value={totalSellerRevenue} suffix={"\u00A0₫"} />
              </p>
              <p className="mt-1 text-[11px] text-emerald-700 tabular-nums">
                Đã cộng ví: {totalSettledPayout.toLocaleString("vi-VN")} ₫
              </p>
            </div>

            <div className="vault-card rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Chờ Admin cộng tiền</span>
                {totalPendingSettlement > 0 ? (
                  <Coins className="h-4 w-4 text-amber-400" aria-hidden="true" />
                ) : (
                  <BadgeCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                )}
              </div>
              <p className="mt-2 font-mono text-xl font-bold text-amber-800 tabular-nums">
                <AnimatedMetricValue value={totalPendingSettlement} suffix={"\u00A0₫"} />
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                {pendingPayoutRows.length} đơn hoàn tất chưa cộng
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="vault-card rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Tổng sản phẩm Seller</span>
                <Package className="h-4 w-4 text-[#1447E6]" aria-hidden="true" />
              </div>
              <p className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums">
                <AnimatedMetricValue value={totalSellerProducts} />
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                Trên {sellerRows.length} gian hàng đối tác
              </p>
            </div>

            <div className="vault-card rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Đơn thủ công chờ giao</span>
                <Clock className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              </div>
              <p className="mt-2 font-mono text-xl font-bold text-sky-700 tabular-nums">
                <AnimatedMetricValue value={totalPendingManualOrders} />
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Đơn thuộc sản phẩm Seller cần xử lý
              </p>
            </div>
          </>
        )}
      </section>

      {canProducts && (
        <AdminSellerProductApprovalsCard
          pendingProducts={pendingSellerProducts.slice(0, 20)}
        />
      )}

      {isOwnerAdmin && (
        <AdminSellerPayoutsCard
          pendingRows={pendingPayoutRows.slice(0, 100)}
          settledRows={settledPayoutRows.slice(0, 20)}
        />
      )}

      <AdminSellersClient
        sellers={sellerRows}
        isOwnerAdmin={isOwnerAdmin}
        canProducts={canProducts}
        canOrders={canOrders}
        canUsers={canUsers}
      />
    </div>
  );
}

export default function AdminSellersPage() {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <AdminSellersContent />
    </Suspense>
  );
}

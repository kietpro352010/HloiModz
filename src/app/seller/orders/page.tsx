import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import {
  OrdersAdminClient,
  type AdminOrderListItem,
} from "@/components/admin/OrdersAdminClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import {
  getProductSellerInfo,
  isProductOwnedBySeller,
  isSellerProfile,
  parseOrderSellerSettlement,
} from "@/lib/auth/roles";
import { formatAccountHandle } from "@/lib/auth/username";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { OrderStatus } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import { escapePostgrestQuotedIlikePattern } from "@/lib/utils/store-search";

export const metadata: Metadata = {
  title: "Đơn hàng Seller | Kênh Đối tác",
};

type RawSearchParams = Record<string, string | string[] | undefined>;

function readParam(params: RawSearchParams, key: string): string {
  const val = params[key];
  if (typeof val === "string") return val.trim();
  if (Array.isArray(val) && typeof val[0] === "string") return val[0].trim();
  return "";
}

async function SellerOrdersContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<RawSearchParams>;
}) {
  const [access, supabase, rawParams] = await Promise.all([
    getAdminPageAccessOrRedirect("manage_orders"),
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

  const searchQuery = (readParam(rawParams, "q") || readParam(rawParams, "search")).slice(
    0,
    100
  );
  const statusFilter = readParam(rawParams, "status");
  const requestedPage = readParam(rawParams, "page") || "1";
  const initialPage = getPaginationRange(requestedPage, DEFAULT_PAGE_SIZE);

  const rawSellerId = isOwnerAdmin ? readParam(rawParams, "sellerId") : "";
  const requestedSellerId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    rawSellerId
  )
    ? rawSellerId
    : "";
  const scopedSellerId = isOwnerAdmin ? requestedSellerId || null : access.ctx.userId;

  let productsQuery = db
    .from("products")
    .select("id, name, product_specs");
  if (scopedSellerId) {
    productsQuery = productsQuery.contains("product_specs", {
      seller_id: scopedSellerId,
    });
  }
  const { data: allProducts } = await productsQuery;

  const ownedProducts = (allProducts ?? []).filter((p) => {
    if (scopedSellerId) {
      return isProductOwnedBySeller(p.product_specs, scopedSellerId);
    }
    return Boolean(getProductSellerInfo(p.product_specs).sellerId);
  });

  const ownedProductIds = ownedProducts.map((p) => p.id);
  const ownedProductMap = new Map(ownedProducts.map((p) => [p.id, p]));

  let orders: AdminOrderListItem[] = [];
  let totalItems = 0;
  let currentPage = initialPage.page;
  let totalPages = 1;

  if (ownedProductIds.length > 0) {
    const buildOrdersQuery = (withCount: boolean) => {
      let query = db
        .from("orders")
        .select("*", withCount ? { count: "exact" } : undefined)
        .in("product_id", ownedProductIds)
        .order("created_at", { ascending: false });

      if (statusFilter === "actionable") {
        query = query
          .eq("fulfillment_mode", "manual")
          .in("status", ["pending_approval", "in_progress"]);
      } else if (
        statusFilter === "pending_approval" ||
        statusFilter === "in_progress" ||
        statusFilter === "completed" ||
        statusFilter === "refunded"
      ) {
        query = query.eq("status", statusFilter as OrderStatus);
      }

      if (searchQuery) {
        const escaped = `"%${escapePostgrestQuotedIlikePattern(searchQuery)}%"`;
        query = query.or(
          `order_code.ilike.${escaped},batch_code.ilike.${escaped}`
        );
      }
      return query;
    };

    const initialOrdersRes = await buildOrdersQuery(true).range(
      initialPage.from,
      initialPage.to
    );
    totalItems = initialOrdersRes.count ?? (initialOrdersRes.data ?? []).length;
    const clamped = getPaginationRange(
      requestedPage,
      DEFAULT_PAGE_SIZE,
      totalItems
    );
    currentPage = clamped.page;
    totalPages = clamped.totalPages ?? 1;

    const rowsRes =
      totalItems > 0 && clamped.page < initialPage.page
        ? await buildOrdersQuery(false).range(clamped.from, clamped.to)
        : initialOrdersRes;
    const rows = rowsRes.data ?? [];

    const userIds = Array.from(new Set(rows.map((r) => r.user_id)));
    const { data: profilesData } =
      userIds.length > 0
        ? await db.from("profiles").select("id, username, email").in("id", userIds)
        : { data: [] };

    const buyerMap = new Map(
      (profilesData ?? []).map((p) => [p.id, `@${formatAccountHandle(p)}`])
    );

    orders = rows.map((row) => {
      const snapName =
        row.product_snapshot &&
        typeof row.product_snapshot === "object" &&
        !Array.isArray(row.product_snapshot) &&
        typeof (row.product_snapshot as Record<string, unknown>).name === "string"
          ? ((row.product_snapshot as Record<string, unknown>).name as string)
          : null;
      const prod = ownedProductMap.get(row.product_id);
      const sellerInfo = getProductSellerInfo(prod?.product_specs);
      const sellerSettlement = parseOrderSellerSettlement(row.product_snapshot);

      return {
        ...row,
        idempotency_key: isOwnerAdmin ? row.idempotency_key : "",
        cash_paid: isOwnerAdmin ? row.cash_paid : 0,
        bonus_paid: isOwnerAdmin ? row.bonus_paid : 0,
        coupon_id: isOwnerAdmin ? row.coupon_id : null,
        buyerEmail: buyerMap.get(row.user_id) ?? row.user_id,
        productName: prod?.name ?? snapName ?? row.product_id,
        sellerId: sellerSettlement?.seller_id ?? sellerInfo.sellerId,
        sellerHandle: sellerSettlement?.seller_handle ?? sellerInfo.sellerHandle,
        sellerSettlement,
      };
    });
  }

  return (
    <OrdersAdminClient
      key={`${searchQuery}|${statusFilter}|${scopedSellerId ?? ""}|${currentPage}`}
      orders={orders}
      searchQuery={searchQuery}
      statusFilter={statusFilter}
      filterSellerId={isOwnerAdmin && requestedSellerId ? requestedSellerId : ""}
      currentPage={currentPage}
      totalPages={totalPages}
      totalItems={totalItems}
      isOwnerAdmin={false}
      isSeller
      canUsers={false}
      canTickets={false}
      canManageKeys
      basePath="/seller/orders"
    />
  );
}

export default function SellerOrdersPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <SellerOrdersContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}

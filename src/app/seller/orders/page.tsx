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
import { escapeIlikePattern } from "@/lib/utils/store-search";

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

  const searchQuery = readParam(rawParams, "q") || readParam(rawParams, "search");
  const statusFilter = readParam(rawParams, "status");
  const requestedPageRaw = Number.parseInt(readParam(rawParams, "page") || "1", 10);
  const currentPage =
    Number.isFinite(requestedPageRaw) && requestedPageRaw > 0
      ? requestedPageRaw
      : 1;

  const { data: allProducts } = await db
    .from("products")
    .select("id, name, product_specs");

  const ownedProducts = (allProducts ?? []).filter((p) => {
    if (isOwnerAdmin) {
      return Boolean(getProductSellerInfo(p.product_specs).sellerId);
    }
    return isProductOwnedBySeller(p.product_specs, access.ctx.userId);
  });

  const ownedProductIds = ownedProducts.map((p) => p.id);
  const ownedProductMap = new Map(ownedProducts.map((p) => [p.id, p]));

  let orders: AdminOrderListItem[] = [];
  let totalItems = 0;

  if (ownedProductIds.length > 0) {
    const { from, to } = getPaginationRange(currentPage, DEFAULT_PAGE_SIZE);
    let query = db
      .from("orders")
      .select("*", { count: "exact" })
      .in("product_id", ownedProductIds)
      .order("created_at", { ascending: false })
      .range(from, to);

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
      const escaped = escapeIlikePattern(searchQuery);
      query = query.or(
        `order_code.ilike.%${escaped}%,batch_code.ilike.%${escaped}%`
      );
    }

    const { data: rowsData, count } = await query;
    const rows = rowsData ?? [];
    totalItems = count ?? rows.length;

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
        buyerEmail: buyerMap.get(row.user_id) ?? row.user_id,
        productName: prod?.name ?? snapName ?? row.product_id,
        sellerId: sellerSettlement?.seller_id ?? sellerInfo.sellerId,
        sellerHandle: sellerSettlement?.seller_handle ?? sellerInfo.sellerHandle,
        sellerSettlement,
      };
    });
  }

  const totalPages = Math.max(1, Math.ceil(totalItems / DEFAULT_PAGE_SIZE));

  return (
    <OrdersAdminClient
      orders={orders}
      searchQuery={searchQuery}
      statusFilter={statusFilter}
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

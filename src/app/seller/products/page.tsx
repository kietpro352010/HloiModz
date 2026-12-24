import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import {
  ProductsAdminClient,
  type AdminKeyListItem,
  type ProductsAdminTab,
} from "@/components/admin/ProductsAdminClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import {
  classifyProductStockHealth,
  computeProductCatalogSummary,
} from "@/lib/admin/product-analytics";
import { loadAdminKeyPoolsContext } from "@/lib/admin/key-pools-loader";
import {
  extractAccountCode,
  stripAccountCodePrefix,
} from "@/lib/game/presets";
import {
  getProductSellerApproval,
  getProductSellerInfo,
  isProductOwnedBySeller,
  isSellerProfile,
} from "@/lib/auth/roles";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { ProductKey, ProductPublic } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import { isFixedAutoProduct } from "@/lib/utils/product-media";
import { escapeIlikePattern } from "@/lib/utils/store-search";

export const metadata: Metadata = {
  title: "Sản phẩm & Kho hàng Seller | Kênh Đối tác",
};

const SAFE_ADMIN_PRODUCT_KEY_SELECT =
  "id, seq, product_id, pool_id, key_value, status, order_id, sold_to, sold_at, revoked_at, hwid_bound_at, hwid_reset_count, hwid_last_reset_at, created_by, created_at, updated_at" as const;

const LEGACY_ADMIN_PRODUCT_KEY_SELECT =
  "id, seq, product_id, key_value, status, order_id, sold_to, sold_at, revoked_at, hwid_bound_at, hwid_reset_count, hwid_last_reset_at, created_by, created_at, updated_at" as const;

type RawSearchParams = Record<string, string | string[] | undefined>;

function readParam(params: RawSearchParams, key: string): string {
  const val = params[key];
  if (typeof val === "string") return val.trim();
  if (Array.isArray(val) && typeof val[0] === "string") return val[0].trim();
  return "";
}

async function SellerProductsContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<RawSearchParams>;
}) {
  const [access, supabase, rawParams] = await Promise.all([
    getAdminPageAccessOrRedirect("manage_products"),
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

  const requestedTab = readParam(rawParams, "tab");
  const activeTab: ProductsAdminTab = requestedTab === "keys" ? "keys" : "products";
  const searchQuery = (readParam(rawParams, "q") || readParam(rawParams, "search")).slice(
    0,
    100
  );
  const modeFilter = readParam(rawParams, "mode");
  const rawCategoryFilter = readParam(rawParams, "category");
  const categoryFilter =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      rawCategoryFilter
    )
      ? rawCategoryFilter
      : "";
  const rawGridFilter = readParam(rawParams, "grid");
  const gridFilter =
    rawGridFilter === "primary" || rawGridFilter === "variant"
      ? rawGridFilter
      : "";
  const rawSortFilter = readParam(rawParams, "sort");
  const sortFilter =
    rawSortFilter === "price_asc" ||
    rawSortFilter === "price_desc" ||
    rawSortFilter === "best_selling" ||
    rawSortFilter === "newest"
      ? rawSortFilter
      : "";
  const selectedProductId = readParam(rawParams, "productId");
  const rawPoolId = readParam(rawParams, "poolId");
  const selectedPoolId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    rawPoolId
  )
    ? rawPoolId
    : "";
  const rawKeyStatus = readParam(rawParams, "keyStatus");
  const keyStatusFilter =
    rawKeyStatus === "available" ||
    rawKeyStatus === "sold" ||
    rawKeyStatus === "revoked"
      ? rawKeyStatus
      : "";
  const rawSellerId = isOwnerAdmin ? readParam(rawParams, "sellerId") : "";
  const validSellerId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    rawSellerId
  )
    ? rawSellerId
    : "";
  const scopedSellerId = isOwnerAdmin ? validSellerId || null : access.ctx.userId;
  const pageParam = readParam(rawParams, "page") || "1";

  let publicProductsQuery = db
    .from("products_public")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  if (scopedSellerId) {
    publicProductsQuery = publicProductsQuery.contains("product_specs", {
      seller_id: scopedSellerId,
    });
  }

  const [categoriesRes, publicProductsRes, keyPoolsCtx] = await Promise.all([
    db.from("categories").select("*").order("sort_order", { ascending: true }),
    publicProductsQuery,
    loadAdminKeyPoolsContext(db, {
      isOwnerAdmin,
      isSeller,
      sellerScopeId: scopedSellerId,
      onlySellerOwned: isOwnerAdmin && !scopedSellerId,
    }),
  ]);

  const allCategories = categoriesRes.data ?? [];
  const allPublicProducts = (publicProductsRes.data ?? []) as ProductPublic[];

  const ownedPublicProducts = allPublicProducts.filter((p) => {
    if (scopedSellerId) {
      return isProductOwnedBySeller(p.product_specs, scopedSellerId);
    }
    return Boolean(getProductSellerInfo(p.product_specs).sellerId);
  });

  const ownedProductMap = new Map(ownedPublicProducts.map((p) => [p.id, p]));
  const ownedProductIds = ownedPublicProducts.map((p) => p.id);
  const catalogSummary = computeProductCatalogSummary(
    ownedPublicProducts,
    keyPoolsCtx.productPoolMap
  );

  const categoryProductCounts: Record<string, number> = {};
  for (const prod of ownedPublicProducts) {
    if (prod.category_id) {
      categoryProductCounts[prod.category_id] =
        (categoryProductCounts[prod.category_id] ?? 0) + 1;
    }
  }

  const productOptions = [...ownedPublicProducts]
    .sort((a, b) => a.name.localeCompare(b.name, "vi"))
    .map((p) => ({
      id: p.id,
      name: p.name,
      product_mode: p.product_mode,
      is_fixed_auto: isFixedAutoProduct(p),
      seller_id: getProductSellerInfo(p.product_specs).sellerId,
    }));

  let pagedProducts: ProductPublic[] = [];
  let keys: AdminKeyListItem[] = [];
  let totalItems = 0;
  let currentPage = 1;
  let totalPages = 1;

  if (activeTab === "products") {
    const normalizedQuery = searchQuery.toLowerCase();
    const filtered = ownedPublicProducts.filter((p) => {
      if (modeFilter === "paid_manual") {
        if (p.product_mode !== "paid_manual" && p.product_mode !== "service") {
          return false;
        }
      } else if (modeFilter === "free") {
        if (p.product_mode !== "free_link" && p.product_mode !== "free_direct") {
          return false;
        }
      } else if (modeFilter === "stock_alert") {
        const approval = getProductSellerApproval(p);
        if (approval.isSellerProduct && approval.status === "rejected") {
          return false;
        }
        const stock = classifyProductStockHealth(p);
        if (stock.health !== "out_of_stock" && stock.health !== "low_stock") {
          return false;
        }
      } else if (modeFilter === "inactive") {
        if (p.is_visible && p.is_on_sale) {
          return false;
        }
      } else if (modeFilter === "seller_pending") {
        if (getProductSellerApproval(p).status !== "pending") {
          return false;
        }
      } else if (modeFilter === "seller_rejected") {
        if (getProductSellerApproval(p).status !== "rejected") {
          return false;
        }
      } else if (modeFilter && p.product_mode !== modeFilter) {
        return false;
      }

      if (categoryFilter && p.category_id !== categoryFilter) {
        return false;
      }
      if (gridFilter === "primary" && p.hide_from_store_grid) {
        return false;
      }
      if (gridFilter === "variant" && !p.hide_from_store_grid) {
        return false;
      }

      if (!normalizedQuery) return true;
      const accountCode = (extractAccountCode(p) ?? "").toLowerCase();
      const strippedCodeQuery = stripAccountCodePrefix(searchQuery).toLowerCase();
      return (
        p.name.toLowerCase().includes(normalizedQuery) ||
        p.slug.toLowerCase().includes(normalizedQuery) ||
        (Boolean(accountCode) &&
          (accountCode.includes(normalizedQuery) ||
            (Boolean(strippedCodeQuery) &&
              accountCode.includes(strippedCodeQuery))))
      );
    });

    if (sortFilter === "price_asc") {
      filtered.sort(
        (a, b) => a.price - b.price || b.created_at.localeCompare(a.created_at)
      );
    } else if (sortFilter === "price_desc") {
      filtered.sort(
        (a, b) => b.price - a.price || b.created_at.localeCompare(a.created_at)
      );
    } else if (sortFilter === "best_selling") {
      filtered.sort(
        (a, b) =>
          (b.sold_count ?? 0) - (a.sold_count ?? 0) ||
          b.created_at.localeCompare(a.created_at)
      );
    } else if (sortFilter === "newest") {
      filtered.sort((a, b) => b.created_at.localeCompare(a.created_at));
    }

    totalItems = filtered.length;
    const clamped = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE, totalItems);
    currentPage = clamped.page;
    totalPages = clamped.totalPages ?? 1;
    pagedProducts = filtered.slice(clamped.from, clamped.to + 1);
  } else if (ownedProductIds.length > 0 || keyPoolsCtx.scopedPoolIds.length > 0) {
    const validSelectedProductId =
      selectedProductId && ownedProductMap.has(selectedProductId)
        ? selectedProductId
        : "";
    const validSelectedPoolId =
      selectedPoolId && keyPoolsCtx.scopedPoolIds.includes(selectedPoolId)
        ? selectedPoolId
        : "";
    const initialRange = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE);

    const runKeyQuery = async (
      selectCols: string,
      withCount: boolean,
      from: number,
      to: number
    ) => {
      let keyQuery = db
        .from("product_keys")
        .select(
          selectCols as unknown as typeof SAFE_ADMIN_PRODUCT_KEY_SELECT,
          withCount ? { count: "exact" } : undefined
        )
        .order("created_at", { ascending: false });

      if (validSelectedPoolId && selectCols === SAFE_ADMIN_PRODUCT_KEY_SELECT) {
        keyQuery = keyQuery.eq("pool_id", validSelectedPoolId);
      } else if (validSelectedProductId) {
        const linkedPoolId = keyPoolsCtx.productPoolMap[validSelectedProductId];
        if (linkedPoolId && selectCols === SAFE_ADMIN_PRODUCT_KEY_SELECT) {
          keyQuery = keyQuery.or(
            `pool_id.eq.${linkedPoolId},product_id.eq.${validSelectedProductId}`
          );
        } else {
          keyQuery = keyQuery.eq("product_id", validSelectedProductId);
        }
      } else if (
        keyPoolsCtx.scopedPoolIds.length > 0 &&
        ownedProductIds.length > 0 &&
        selectCols === SAFE_ADMIN_PRODUCT_KEY_SELECT
      ) {
        keyQuery = keyQuery.or(
          `pool_id.in.(${keyPoolsCtx.scopedPoolIds.join(",")}),product_id.in.(${ownedProductIds.join(",")})`
        );
      } else if (
        keyPoolsCtx.scopedPoolIds.length > 0 &&
        selectCols === SAFE_ADMIN_PRODUCT_KEY_SELECT
      ) {
        keyQuery = keyQuery.in("pool_id", keyPoolsCtx.scopedPoolIds);
      } else {
        keyQuery = keyQuery.in("product_id", ownedProductIds);
      }

      if (keyStatusFilter) {
        keyQuery = keyQuery.eq("status", keyStatusFilter);
      }
      if (searchQuery) {
        const escaped = escapeIlikePattern(searchQuery);
        keyQuery = keyQuery.ilike("key_value", `%${escaped}%`);
      }
      return keyQuery.range(from, to);
    };

    const runWithFallback = async (
      withCount: boolean,
      from: number,
      to: number
    ) => {
      const res = await runKeyQuery(
        SAFE_ADMIN_PRODUCT_KEY_SELECT,
        withCount,
        from,
        to
      );
      if (
        res.error &&
        (res.error.code === "42703" ||
          res.error.code === "PGRST204" ||
          res.error.message?.includes("pool_id"))
      ) {
        if (ownedProductIds.length === 0) {
          return { data: [], count: 0, error: null };
        }
        return runKeyQuery(LEGACY_ADMIN_PRODUCT_KEY_SELECT, withCount, from, to);
      }
      return res;
    };

    const initialKeysRes = await runWithFallback(
      true,
      initialRange.from,
      initialRange.to
    );
    totalItems = initialKeysRes.count ?? (initialKeysRes.data ?? []).length;
    const clamped = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE, totalItems);
    currentPage = clamped.page;
    totalPages = clamped.totalPages ?? 1;

    const finalKeysRes =
      totalItems > 0 && clamped.page < initialRange.page
        ? await runWithFallback(false, clamped.from, clamped.to)
        : initialKeysRes;

    keys = ((finalKeysRes.data ?? []) as ProductKey[]).map((row) => {
      const poolName = row.pool_id
        ? keyPoolsCtx.poolNameMap.get(row.pool_id) ?? "Kho tạo sẵn"
        : null;
      const productName = row.product_id
        ? ownedProductMap.get(row.product_id)?.name ?? row.product_id
        : poolName
          ? `Kho: ${poolName}`
          : "Kho tạo sẵn";
      return {
        ...row,
        poolName,
        productName,
      };
    });
  }

  return (
    <ProductsAdminClient
      key={`${activeTab}|${searchQuery}|${modeFilter}|${categoryFilter}|${gridFilter}|${sortFilter}|${selectedProductId}|${selectedPoolId}|${keyStatusFilter}|${validSellerId}|${currentPage}`}
      activeTab={activeTab}
      searchQuery={searchQuery}
      modeFilter={modeFilter}
      categoryFilter={categoryFilter}
      gridFilter={gridFilter}
      sortFilter={sortFilter}
      selectedProductId={selectedProductId}
      selectedPoolId={selectedPoolId}
      keyStatusFilter={keyStatusFilter}
      currentPage={currentPage}
      totalPages={totalPages}
      totalItems={totalItems}
      isOwnerAdmin={false}
      isSeller
      pendingSellerProductsCount={catalogSummary.sellerPendingCount}
      catalogSummary={catalogSummary}
      filterSellerId={isOwnerAdmin && validSellerId ? validSellerId : ""}
      basePath="/seller/products"
      couponsHref={
        isOwnerAdmin && validSellerId
          ? `/seller/coupons?sellerId=${encodeURIComponent(validSellerId)}`
          : "/seller/coupons"
      }
      permissions={{
        canProducts: true,
        canKeys: true,
        canReviews: false,
      }}
      categories={allCategories}
      allCategories={allCategories}
      categoryProductCounts={categoryProductCounts}
      products={pagedProducts}
      productOptions={productOptions}
      keyPools={keyPoolsCtx.keyPools}
      productPoolMap={keyPoolsCtx.productPoolMap}
      keys={keys}
      reviews={[]}
    />
  );
}

export default function SellerProductsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <SellerProductsContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}

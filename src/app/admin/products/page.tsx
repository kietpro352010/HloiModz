import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import {
  ProductsAdminClient,
  type AdminKeyListItem,
  type AdminReviewListItem,
  type ProductsAdminTab,
} from "@/components/admin/ProductsAdminClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { evaluateStaffAccess, getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import {
  classifyProductStockHealth,
  computeProductCatalogSummary,
} from "@/lib/admin/product-analytics";
import { computeBloxFruitsTemplateStatuses } from "@/lib/game/blox-fruits-catalog";
import { loadAdminKeyPoolsContext } from "@/lib/admin/key-pools-loader";
import {
  getProductSellerApproval,
  getProductSellerInfo,
  isProductOwnedBySeller,
  isSellerProfile,
} from "@/lib/auth/roles";
import { formatAccountHandle } from "@/lib/auth/username";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Category, ProductPublic } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import {
  buildStoreSearchOrFilter,
  escapeIlikePattern,
  escapePostgrestQuotedIlikePattern,
} from "@/lib/utils/store-search";

export const metadata: Metadata = {
  title: "Sản phẩm & Kho hàng | Admin",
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

async function ProductsAdminContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<RawSearchParams>;
}) {
  const [access, supabase, params] = await Promise.all([
    getAdminPageAccessOrRedirect(),
    tryCreateClient(),
    searchParamsPromise,
  ]);
  if (!access.allowed) {
    forbidden();
  }

  const isOwnerAdmin = access.ctx.profile.role === "admin";
  const isSeller = isSellerProfile(access.ctx.profile);
  const canProducts = evaluateStaffAccess(access.ctx.profile, "manage_products").ok;
  const canKeys = evaluateStaffAccess(access.ctx.profile, "manage_keys").ok;
  const canReviews =
    !isSeller && evaluateStaffAccess(access.ctx.profile, "manage_reviews").ok;

  if (!canProducts && !canKeys && !canReviews) {
    forbidden();
  }

  if (!supabase) {
    return (
      <ErrorState
        title="Chưa cấu hình cơ sở dữ liệu"
        message="Không thể tải dữ liệu sản phẩm do thiếu cấu hình Supabase."
      />
    );
  }

  const db = isSeller ? (tryCreateAdminClient() ?? supabase) : supabase;

  const rawTab = readParam(params, "tab");
  if (
    (rawTab === "products" && !canProducts) ||
    (rawTab === "categories" && (!canProducts || isSeller)) ||
    (rawTab === "keys" && !canKeys) ||
    (rawTab === "reviews" && !canReviews)
  ) {
    forbidden();
  }

  const defaultTab: ProductsAdminTab = canProducts
    ? "products"
    : canKeys
      ? "keys"
      : "reviews";

  let activeTab: ProductsAdminTab = defaultTab;
  if (rawTab === "products" && canProducts) activeTab = "products";
  else if (rawTab === "categories" && canProducts) activeTab = "categories";
  else if (rawTab === "keys" && canKeys) activeTab = "keys";
  else if (rawTab === "reviews" && canReviews) activeTab = "reviews";

  const q = readParam(params, "q").slice(0, 100);
  const rawSellerId = !isSeller ? readParam(params, "sellerId") : "";
  const filterSellerId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    rawSellerId
  )
    ? rawSellerId
    : "";
  const effectiveSellerScopeId = isSeller ? access.ctx.userId : filterSellerId;
  const rawMode = readParam(params, "mode");
  const modeFilter =
    rawMode === "paid_manual" ||
    rawMode === "paid_auto" ||
    rawMode === "service" ||
    rawMode === "free" ||
    rawMode === "free_link" ||
    rawMode === "free_direct" ||
    rawMode === "stock_alert" ||
    rawMode === "inactive" ||
    rawMode === "seller_pending" ||
    rawMode === "seller_rejected"
      ? rawMode
      : "";
  const rawCategoryId = readParam(params, "category");
  const categoryFilter = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    rawCategoryId
  )
    ? rawCategoryId
    : "";
  const rawGrid = readParam(params, "grid");
  const gridFilter =
    rawGrid === "primary" || rawGrid === "variant" ? rawGrid : "";
  const rawSort = readParam(params, "sort");
  const sortFilter =
    rawSort === "price_asc" ||
    rawSort === "price_desc" ||
    rawSort === "best_selling" ||
    rawSort === "newest"
      ? rawSort
      : "default";
  const pageParam = readParam(params, "page");
  const selectedProductId = readParam(params, "productId");
  const rawPoolId = readParam(params, "poolId");
  const selectedPoolId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    rawPoolId
  )
    ? rawPoolId
    : "";
  const rawKeyStatus = readParam(params, "keyStatus");
  const keyStatusFilter =
    rawKeyStatus === "available" ||
    rawKeyStatus === "sold" ||
    rawKeyStatus === "revoked"
      ? rawKeyStatus
      : "";

  const initialPage = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE);

  const categoriesQuery = db
    .from("categories")
    .select("*")
    .order("sort_order", { ascending: true });
  let productOptionsQuery = db
    .from("products_public")
    .select(
      "id, name, slug, price, variant_group, product_mode, product_specs, category_id, is_visible, is_on_sale, available_keys, stock_limit, low_stock_threshold, sold_count"
    )
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });

  if (effectiveSellerScopeId) {
    productOptionsQuery = productOptionsQuery.contains("product_specs", {
      seller_id: effectiveSellerScopeId,
    });
  }

  const needsKeyPools =
    canKeys && (activeTab === "products" || activeTab === "keys");

  const adminProfileDb = tryCreateAdminClient() ?? db;
  const [allCategoriesRes, productOptionsRes, sellerProfileRes, keyPoolsCtx] =
    await Promise.all([
      categoriesQuery,
      productOptionsQuery,
      filterSellerId
        ? adminProfileDb
            .from("profiles")
            .select("id, username, email")
            .eq("id", filterSellerId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      needsKeyPools
        ? loadAdminKeyPoolsContext(db, {
            isOwnerAdmin,
            isSeller,
            sellerScopeId: effectiveSellerScopeId || null,
          })
        : Promise.resolve({
            keyPools: [],
            productPoolMap: {} as Record<string, string | null>,
            scopedPoolIds: [] as string[],
            poolNameMap: new Map<string, string>(),
          }),
    ]);

  const allCategories = allCategoriesRes.data ?? [];
  const rawProductOptions = (productOptionsRes.data ?? []).filter(
    (p) => !effectiveSellerScopeId || isProductOwnedBySeller(p, effectiveSellerScopeId)
  );
  const catalogSummary = computeProductCatalogSummary(
    rawProductOptions,
    keyPoolsCtx.productPoolMap
  );
  const bloxFruitsTemplateStatuses =
    computeBloxFruitsTemplateStatuses(rawProductOptions);
  const sellerOwnedProductIds = rawProductOptions.map((p) => p.id);
  const filterSellerHandle = sellerProfileRes.data
    ? formatAccountHandle(sellerProfileRes.data)
    : filterSellerId
      ? "seller"
      : null;
  const pendingSellerProductsCount = catalogSummary.sellerPendingCount;

  const buildActiveTabPromise = async (
    from: number,
    to: number,
    withCount: boolean
  ) => {
    const countOpt = withCount ? ({ count: "exact" } as const) : undefined;
    if (activeTab === "products") {
      let query = db.from("products_public").select("*", countOpt);

      if (sortFilter === "price_asc") {
        query = query
          .order("price", { ascending: true })
          .order("created_at", { ascending: false });
      } else if (sortFilter === "price_desc") {
        query = query
          .order("price", { ascending: false })
          .order("created_at", { ascending: false });
      } else if (sortFilter === "best_selling") {
        query = query
          .order("sold_count", { ascending: false })
          .order("created_at", { ascending: false });
      } else if (sortFilter === "newest") {
        query = query.order("created_at", { ascending: false });
      } else {
        query = query
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: false });
      }

      if (effectiveSellerScopeId) {
        query = query.contains("product_specs", { seller_id: effectiveSellerScopeId });
      }
      if (categoryFilter) {
        query = query.eq("category_id", categoryFilter);
      }
      if (gridFilter === "primary") {
        query = query.eq("hide_from_store_grid", false);
      } else if (gridFilter === "variant") {
        query = query.eq("hide_from_store_grid", true);
      }

      const orFilter = buildStoreSearchOrFilter(q, {
        includeAccountCode: true,
        includeVariantGroup: true,
      });
      if (orFilter) {
        query = query.or(orFilter);
      }
      if (modeFilter === "seller_pending") {
        query = query.contains("product_specs", {
          seller_approval_status: "pending",
        });
      } else if (modeFilter === "seller_rejected") {
        query = query.contains("product_specs", {
          seller_approval_status: "rejected",
        });
      } else if (modeFilter === "inactive") {
        query = query.or("is_visible.eq.false,is_on_sale.eq.false");
      } else if (modeFilter === "stock_alert") {
        let appFilterQuery = db.from("products_public").select("*");
        if (sortFilter === "price_asc") {
          appFilterQuery = appFilterQuery
            .order("price", { ascending: true })
            .order("created_at", { ascending: false });
        } else if (sortFilter === "price_desc") {
          appFilterQuery = appFilterQuery
            .order("price", { ascending: false })
            .order("created_at", { ascending: false });
        } else if (sortFilter === "best_selling") {
          appFilterQuery = appFilterQuery
            .order("sold_count", { ascending: false })
            .order("created_at", { ascending: false });
        } else if (sortFilter === "newest") {
          appFilterQuery = appFilterQuery.order("created_at", {
            ascending: false,
          });
        } else {
          appFilterQuery = appFilterQuery
            .order("sort_order", { ascending: true })
            .order("created_at", { ascending: false });
        }
        if (effectiveSellerScopeId) {
          appFilterQuery = appFilterQuery.contains("product_specs", {
            seller_id: effectiveSellerScopeId,
          });
        }
        if (categoryFilter) {
          appFilterQuery = appFilterQuery.eq("category_id", categoryFilter);
        }
        if (gridFilter === "primary") {
          appFilterQuery = appFilterQuery.eq("hide_from_store_grid", false);
        } else if (gridFilter === "variant") {
          appFilterQuery = appFilterQuery.eq("hide_from_store_grid", true);
        }
        if (orFilter) {
          appFilterQuery = appFilterQuery.or(orFilter);
        }
        const { data: candidateRows, error: appErr } = await appFilterQuery;
        if (appErr) {
          return { data: [], count: 0, error: appErr };
        }
        const filteredRows = ((candidateRows ?? []) as ProductPublic[]).filter(
          (row) => {
            if (
              effectiveSellerScopeId &&
              !isProductOwnedBySeller(row, effectiveSellerScopeId)
            ) {
              return false;
            }
            const approval = getProductSellerApproval(row);
            if (approval.isSellerProduct && approval.status === "rejected") {
              return false;
            }
            const stock = classifyProductStockHealth(row);
            return stock.health === "out_of_stock" || stock.health === "low_stock";
          }
        );
        return {
          data: filteredRows.slice(from, to + 1),
          count: filteredRows.length,
          error: null,
        };
      }

      if (modeFilter === "paid_manual") {
        query = query.in("product_mode", ["paid_manual", "service"]);
      } else if (modeFilter === "free") {
        query = query.in("product_mode", ["free_link", "free_direct"]);
      } else if (modeFilter === "paid_auto" || modeFilter === "service" || modeFilter === "free_link" || modeFilter === "free_direct") {
        query = query.eq("product_mode", modeFilter);
      }
      return query.range(from, to);
    }

    if (activeTab === "categories") {
      let query = db
        .from("categories")
        .select("*", countOpt)
        .order("sort_order", { ascending: true });

      if (q) {
        const escaped = `"%${escapePostgrestQuotedIlikePattern(q)}%"`;
        query = query.or(`name.ilike.${escaped},slug.ilike.${escaped}`);
      }
      return query.range(from, to);
    }

    if (activeTab === "keys") {
      if (effectiveSellerScopeId) {
        if (
          selectedPoolId &&
          !keyPoolsCtx.scopedPoolIds.includes(selectedPoolId)
        ) {
          return { data: [], count: 0, error: null };
        }
        if (
          selectedProductId &&
          !sellerOwnedProductIds.includes(selectedProductId)
        ) {
          return { data: [], count: 0, error: null };
        }
        if (
          sellerOwnedProductIds.length === 0 &&
          keyPoolsCtx.scopedPoolIds.length === 0
        ) {
          return { data: [], count: 0, error: null };
        }
      }

      const runKeysQuery = (selectCols: string) => {
        let query = db
          .from("product_keys")
          .select(
            selectCols as unknown as typeof SAFE_ADMIN_PRODUCT_KEY_SELECT,
            countOpt
          )
          .order("status", { ascending: true })
          .order("created_at", { ascending: true })
          .order("id", { ascending: true });

        if (selectedPoolId) {
          query = query.eq("pool_id", selectedPoolId);
        } else if (selectedProductId) {
          const linkedPoolId = keyPoolsCtx.productPoolMap[selectedProductId];
          if (linkedPoolId && selectCols === SAFE_ADMIN_PRODUCT_KEY_SELECT) {
            query = query.or(
              `pool_id.eq.${linkedPoolId},product_id.eq.${selectedProductId}`
            );
          } else {
            query = query.eq("product_id", selectedProductId);
          }
        } else if (effectiveSellerScopeId) {
          if (
            keyPoolsCtx.scopedPoolIds.length > 0 &&
            sellerOwnedProductIds.length > 0 &&
            selectCols === SAFE_ADMIN_PRODUCT_KEY_SELECT
          ) {
            query = query.or(
              `pool_id.in.(${keyPoolsCtx.scopedPoolIds.join(",")}),product_id.in.(${sellerOwnedProductIds.join(",")})`
            );
          } else if (
            keyPoolsCtx.scopedPoolIds.length > 0 &&
            selectCols === SAFE_ADMIN_PRODUCT_KEY_SELECT
          ) {
            query = query.in("pool_id", keyPoolsCtx.scopedPoolIds);
          } else {
            query = query.in("product_id", sellerOwnedProductIds);
          }
        }
        if (keyStatusFilter) {
          query = query.eq("status", keyStatusFilter);
        }
        if (q) {
          query = query.ilike("key_value", `%${escapeIlikePattern(q)}%`);
        }
        return query.range(from, to);
      };

      const res = await runKeysQuery(SAFE_ADMIN_PRODUCT_KEY_SELECT);
      if (
        res.error &&
        (res.error.code === "42703" ||
          res.error.code === "PGRST204" ||
          res.error.message?.includes("pool_id"))
      ) {
        return runKeysQuery(LEGACY_ADMIN_PRODUCT_KEY_SELECT);
      }
      return res;
    }

    let query = db
      .from("reviews")
      .select("*", countOpt)
      .order("created_at", { ascending: false });

    if (q) {
      query = query.ilike("comment", `%${escapeIlikePattern(q)}%`);
    }
    return query.range(from, to);
  };

  const initialTabRes = await buildActiveTabPromise(
    initialPage.from,
    initialPage.to,
    true
  );
  const productOptions = rawProductOptions.map(
    ({ id, name, product_mode, product_specs }) => {
      const specsRec =
        product_specs &&
        typeof product_specs === "object" &&
        !Array.isArray(product_specs)
          ? (product_specs as Record<string, unknown>)
          : {};
      return {
        id,
        name,
        product_mode,
        is_fixed_auto: specsRec.auto_delivery_kind === "fixed",
        seller_id: getProductSellerInfo(product_specs).sellerId,
      };
    }
  );
  const categoryProductCounts: Record<string, number> = {};
  for (const prod of rawProductOptions) {
    if (typeof prod.category_id === "string" && prod.category_id) {
      categoryProductCounts[prod.category_id] =
        (categoryProductCounts[prod.category_id] ?? 0) + 1;
    }
  }
  const totalCount = initialTabRes.count ?? 0;
  const clamped = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE, totalCount);
  const activeTabRes =
    totalCount > 0 && clamped.page < initialPage.page
      ? await buildActiveTabPromise(clamped.from, clamped.to, false)
      : initialTabRes;

  let categories: Category[] = [];
  let products: ProductPublic[] = [];
  let keys: AdminKeyListItem[] = [];
  let reviews: AdminReviewListItem[] = [];

  if (activeTab === "products") {
    products = (activeTabRes.data ?? []) as ProductPublic[];
  } else if (activeTab === "categories") {
    categories = (activeTabRes.data ?? []) as Category[];
  } else if (activeTab === "keys") {
    const productNameMap = new Map(productOptions.map((p) => [p.id, p.name]));
    const keyRows = (activeTabRes.data ?? []) as Omit<
      AdminKeyListItem,
      "productName" | "poolName" | "hwid_hash"
    >[];
    keys = keyRows.map((row) => {
      const poolName = row.pool_id
        ? keyPoolsCtx.poolNameMap.get(row.pool_id) ?? "Kho tạo sẵn"
        : null;
      const productName = row.product_id
        ? productNameMap.get(row.product_id) ?? row.product_id
        : poolName
          ? `Kho: ${poolName}`
          : "Kho tạo sẵn";
      return {
        ...row,
        hwid_hash: null,
        poolName,
        productName,
      };
    });
  } else if (activeTab === "reviews") {
    const rows = (activeTabRes.data ?? []) as {
      id: string;
      user_id: string;
      product_id: string;
      order_id: string;
      rating: number;
      comment: string;
      is_visible: boolean;
      created_at: string;
      updated_at: string;
    }[];

    const userIds = Array.from(new Set(rows.map((r) => r.user_id)));
    const productIds = Array.from(new Set(rows.map((r) => r.product_id)));

    const adminDb = tryCreateAdminClient() ?? supabase;
    const [profilesRes, revProductsRes] = await Promise.all([
      userIds.length > 0
        ? supabase.from("profiles").select("id, username, email").in("id", userIds)
        : Promise.resolve({ data: [] }),
      productIds.length > 0
        ? adminDb.from("products").select("id, name, slug").in("id", productIds)
        : Promise.resolve({ data: [] }),
    ]);

    const emailMap = new Map(
      (profilesRes.data ?? []).map((p) => [p.id, `@${formatAccountHandle(p)}`])
    );
    const prodMap = new Map(
      (revProductsRes.data ?? []).map((p) => [p.id, p])
    );

    reviews = rows.map((row) => {
      const prod = prodMap.get(row.product_id);
      return {
        ...row,
        productName: prod?.name ?? row.product_id,
        productSlug: prod?.slug ?? "",
        reviewerEmail: emailMap.get(row.user_id) ?? row.user_id,
      };
    });
  }

  const clientKey = `${activeTab}|${q}|${modeFilter}|${categoryFilter}|${gridFilter}|${sortFilter}|${selectedProductId}|${selectedPoolId}|${keyStatusFilter}|${filterSellerId}|${clamped.page}`;

  return (
    <div className="space-y-4">
      {filterSellerHandle && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-[#1447E6]">
          <span>
            Đang lọc sản phẩm thuộc Đối tác{" "}
            <strong className="font-mono text-slate-900">@{filterSellerHandle}</strong>
          </span>
          <div className="flex items-center gap-3">
            <Link
              href="/admin/sellers"
              className="text-[#1447E6] hover:text-slate-900 hover:underline"
            >
              Về Quản lý Seller
            </Link>
            <Link
              href="/admin/products"
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-900 hover:border-slate-200"
            >
              Xem tất cả SP
            </Link>
          </div>
        </div>
      )}
      <ProductsAdminClient
        key={clientKey}
        activeTab={activeTab}
        searchQuery={q}
        modeFilter={modeFilter}
        categoryFilter={categoryFilter}
        gridFilter={gridFilter}
        sortFilter={sortFilter}
        selectedProductId={selectedProductId}
        selectedPoolId={selectedPoolId}
        keyStatusFilter={keyStatusFilter}
        currentPage={clamped.page}
        totalPages={clamped.totalPages ?? 1}
        totalItems={totalCount}
        isOwnerAdmin={isOwnerAdmin}
        isSeller={isSeller}
        pendingSellerProductsCount={pendingSellerProductsCount}
        catalogSummary={catalogSummary}
        bloxFruitsTemplateStatuses={bloxFruitsTemplateStatuses}
        filterSellerId={filterSellerId}
        permissions={{ canProducts, canKeys, canReviews }}
        categories={categories}
        allCategories={allCategories}
        categoryProductCounts={categoryProductCounts}
        products={products}
        productOptions={productOptions}
        keyPools={keyPoolsCtx.keyPools}
        productPoolMap={keyPoolsCtx.productPoolMap}
        keys={keys}
        reviews={reviews}
      />
    </div>
  );
}

export default function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <ProductsAdminContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}

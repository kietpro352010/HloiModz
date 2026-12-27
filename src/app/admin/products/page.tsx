import type { Metadata } from "next";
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
import { loadAdminKeyPoolsContext } from "@/lib/admin/key-pools-loader";
import {
  classifyProductStockHealth,
  computeProductCatalogSummary,
} from "@/lib/admin/product-analytics";
import { getStaffApprovalPolicy } from "@/lib/admin/staff-approvals";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { isOwnerAdmin } from "@/lib/auth/roles";
import { formatAccountHandle } from "@/lib/auth/username";
import { computeBloxFruitsTemplateStatuses } from "@/lib/game/blox-fruits-catalog";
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
  const [access, supabase, params, staffPolicy] = await Promise.all([
    getAdminPageAccessOrRedirect(),
    tryCreateClient(),
    searchParamsPromise,
    getStaffApprovalPolicy(),
  ]);
  if (!access.allowed) {
    forbidden();
  }

  const ownerAdmin = isOwnerAdmin(access.ctx.profile);

  if (!supabase) {
    return (
      <ErrorState
        title="Chưa cấu hình cơ sở dữ liệu"
        message="Không thể tải dữ liệu sản phẩm do thiếu cấu hình Supabase."
      />
    );
  }

  const rawTab = readParam(params, "tab");
  let activeTab: ProductsAdminTab = "products";
  if (rawTab === "categories") activeTab = "categories";
  else if (rawTab === "keys") activeTab = "keys";
  else if (rawTab === "reviews") activeTab = "reviews";

  const q = readParam(params, "q").slice(0, 100);
  const rawMode = readParam(params, "mode");
  const modeFilter =
    rawMode === "paid_manual" ||
    rawMode === "paid_auto" ||
    rawMode === "service" ||
    rawMode === "free" ||
    rawMode === "free_link" ||
    rawMode === "free_direct" ||
    rawMode === "stock_alert" ||
    rawMode === "inactive"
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

  const needsKeyPools = activeTab === "products" || activeTab === "keys";

  const [allCategoriesRes, productOptionsRes, keyPoolsCtx] = await Promise.all([
    supabase
      .from("categories")
      .select("*")
      .order("sort_order", { ascending: true }),
    supabase
      .from("products_public")
      .select(
        "id, name, slug, price, variant_group, variant_label, hide_from_store_grid, product_mode, product_specs, category_id, is_visible, is_on_sale, available_keys, stock_limit, low_stock_threshold, sold_count, thumbnail_url, gallery_urls, sla_hours, sla_label, service_fields"
      )
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false }),
    needsKeyPools
      ? loadAdminKeyPoolsContext(supabase)
      : Promise.resolve({
          keyPools: [],
          productPoolMap: {} as Record<string, string | null>,
          scopedPoolIds: [] as string[],
          poolNameMap: new Map<string, string>(),
        }),
  ]);

  const allCategories = allCategoriesRes.data ?? [];
  const rawProductOptions = productOptionsRes.data ?? [];
  const catalogSummary = computeProductCatalogSummary(
    rawProductOptions,
    keyPoolsCtx.productPoolMap
  );
  const bloxFruitsTemplateStatuses =
    computeBloxFruitsTemplateStatuses(rawProductOptions);

  // Build unique variant groups with parent templates for "+ Thêm gói mini" & Grouped Accordion
  const variantGroupOptionsMap = new Map<
    string,
    {
      group: string;
      label: string;
      packageCount: number;
      minPrice: number;
      parentId: string;
      parentName: string;
      categoryId: string | null;
      productMode: string;
      thumbnailUrl: string | null;
      galleryUrls: string[];
      slaHours: number | null;
      slaLabel: string | null;
      serviceFields: unknown;
    }
  >();

  for (const row of rawProductOptions) {
    const vg = typeof row.variant_group === "string" ? row.variant_group.trim() : "";
    if (!vg) continue;
    const specs =
      row.product_specs &&
      typeof row.product_specs === "object" &&
      !Array.isArray(row.product_specs)
        ? (row.product_specs as Record<string, unknown>)
        : {};
    const groupTitle =
      typeof specs.group_title === "string" && specs.group_title.trim()
        ? specs.group_title.trim()
        : row.name;
    const isParent = row.hide_from_store_grid !== true;
    const gallery = Array.isArray(row.gallery_urls)
      ? row.gallery_urls.filter((u): u is string => typeof u === "string")
      : [];

    const existing = variantGroupOptionsMap.get(vg);
    if (!existing) {
      variantGroupOptionsMap.set(vg, {
        group: vg,
        label: groupTitle,
        packageCount: 1,
        minPrice: row.price,
        parentId: row.id,
        parentName: row.name,
        categoryId: row.category_id,
        productMode: row.product_mode,
        thumbnailUrl: row.thumbnail_url,
        galleryUrls: gallery,
        slaHours: row.sla_hours,
        slaLabel: row.sla_label,
        serviceFields: row.service_fields,
      });
    } else {
      existing.packageCount += 1;
      if (row.price < existing.minPrice) existing.minPrice = row.price;
      if (isParent) {
        existing.label = groupTitle;
        existing.parentId = row.id;
        existing.parentName = row.name;
        existing.categoryId = row.category_id;
        existing.thumbnailUrl = row.thumbnail_url ?? existing.thumbnailUrl;
        if (gallery.length > 0) existing.galleryUrls = gallery;
        existing.slaHours = row.sla_hours;
        existing.slaLabel = row.sla_label;
        existing.serviceFields = row.service_fields;
      }
    }
  }
  const variantGroupOptions = Array.from(variantGroupOptionsMap.values()).sort(
    (a, b) => a.label.localeCompare(b.label, "vi")
  );

  const buildActiveTabPromise = async (
    from: number,
    to: number,
    withCount: boolean
  ) => {
    const countOpt = withCount ? ({ count: "exact" } as const) : undefined;
    if (activeTab === "products") {
      let query = supabase.from("products_public").select("*", countOpt);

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

      if (modeFilter === "inactive") {
        query = query.or("is_visible.eq.false,is_on_sale.eq.false");
      } else if (modeFilter === "stock_alert") {
        let appFilterQuery = supabase.from("products_public").select("*");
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
      } else if (
        modeFilter === "paid_auto" ||
        modeFilter === "service" ||
        modeFilter === "free_link" ||
        modeFilter === "free_direct"
      ) {
        query = query.eq("product_mode", modeFilter);
      }
      return query.range(from, to);
    }

    if (activeTab === "categories") {
      let query = supabase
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
      const runKeysQuery = (selectCols: string) => {
        let query = supabase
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

    let query = supabase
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
      user_id: string | null;
      product_id: string;
      order_id: string | null;
      reviewer_name: string | null;
      rating: number;
      comment: string;
      is_visible: boolean;
      created_at: string;
      updated_at: string;
    }[];

    const userIds = Array.from(
      new Set(
        rows
          .map((r) => r.user_id)
          .filter((id): id is string => typeof id === "string" && id.length > 0)
      )
    );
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
      const handleLabel = row.user_id ? emailMap.get(row.user_id) : null;
      const customLabel = row.reviewer_name?.trim() || null;
      return {
        ...row,
        productName: prod?.name ?? row.product_id,
        productSlug: prod?.slug ?? "",
        reviewerEmail:
          handleLabel ??
          (customLabel ? `${customLabel} (Khách)` : "Khách ghé thăm"),
      };
    });
  }

  const clientKey = `${activeTab}|${q}|${modeFilter}|${categoryFilter}|${gridFilter}|${sortFilter}|${selectedProductId}|${selectedPoolId}|${keyStatusFilter}|${clamped.page}`;

  return (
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
      isOwnerAdmin={ownerAdmin}
      staffApprovalPolicy={staffPolicy}
      variantGroupOptions={variantGroupOptions}
      catalogSummary={catalogSummary}
      bloxFruitsTemplateStatuses={bloxFruitsTemplateStatuses}
      permissions={{ canProducts: true, canKeys: true, canReviews: ownerAdmin }}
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

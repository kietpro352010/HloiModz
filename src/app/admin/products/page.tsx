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
import { evaluateStaffAccess, getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { isProductOwnedBySeller, isSellerProfile } from "@/lib/auth/roles";
import { formatAccountHandle } from "@/lib/auth/username";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Category, ProductPublic } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import {
  buildStoreSearchOrFilter,
  escapeIlikePattern,
} from "@/lib/utils/store-search";

export const metadata: Metadata = {
  title: "Sản phẩm & Kho Key | Admin",
};

const SAFE_ADMIN_PRODUCT_KEY_SELECT =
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
  const rawMode = readParam(params, "mode");
  const modeFilter =
    rawMode === "paid_manual" ||
    rawMode === "paid_auto" ||
    rawMode === "service" ||
    rawMode === "free" ||
    rawMode === "free_link" ||
    rawMode === "free_direct"
      ? rawMode
      : "";
  const pageParam = readParam(params, "page");
  const selectedProductId = readParam(params, "productId");

  const initialPage = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE);

  const categoriesQuery = db
    .from("categories")
    .select("*")
    .order("sort_order", { ascending: true });
  let productOptionsQuery = db
    .from("products")
    .select("id, name, product_mode, product_specs, category_id")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });

  if (isSeller) {
    productOptionsQuery = productOptionsQuery.contains("product_specs", {
      seller_id: access.ctx.userId,
    });
  }

  const [allCategoriesRes, productOptionsRes] = await Promise.all([
    categoriesQuery,
    productOptionsQuery,
  ]);

  const allCategories = allCategoriesRes.data ?? [];
  const rawProductOptions = (productOptionsRes.data ?? []).filter(
    (p) => !isSeller || isProductOwnedBySeller(p, access.ctx.userId)
  );
  const sellerOwnedProductIds = rawProductOptions.map((p) => p.id);

  const buildActiveTabPromise = async (
    from: number,
    to: number,
    withCount: boolean
  ) => {
    const countOpt = withCount ? ({ count: "exact" } as const) : undefined;
    if (activeTab === "products") {
      let query = db
        .from("products_public")
        .select("*", countOpt)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false });

      if (isSeller) {
        query = query.contains("product_specs", { seller_id: access.ctx.userId });
      }

      const orFilter = buildStoreSearchOrFilter(q);
      if (orFilter) {
        query = query.or(orFilter);
      }
      if (modeFilter === "paid_manual") {
        query = query.in("product_mode", ["paid_manual", "service"]);
      } else if (modeFilter === "free") {
        query = query.in("product_mode", ["free_link", "free_direct"]);
      } else if (modeFilter) {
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
        const escaped = `"%${escapeIlikePattern(q)}%"`;
        query = query.or(`name.ilike.${escaped},slug.ilike.${escaped}`);
      }
      return query.range(from, to);
    }

    if (activeTab === "keys") {
      if (
        isSeller &&
        (sellerOwnedProductIds.length === 0 ||
          (selectedProductId && !sellerOwnedProductIds.includes(selectedProductId)))
      ) {
        return { data: [], count: 0, error: null };
      }

      let query = db
        .from("product_keys")
        .select(SAFE_ADMIN_PRODUCT_KEY_SELECT, countOpt)
        .order("status", { ascending: true })
        .order("created_at", { ascending: true })
        .order("id", { ascending: true });

      if (isSeller) {
        query = query.in("product_id", sellerOwnedProductIds);
      }
      if (selectedProductId) {
        query = query.eq("product_id", selectedProductId);
      }
      if (q) {
        query = query.ilike("key_value", `%${escapeIlikePattern(q)}%`);
      }
      return query.range(from, to);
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
      "productName" | "hwid_hash"
    >[];
    keys = keyRows.map((row) => ({
      ...row,
      hwid_hash: null,
      productName: productNameMap.get(row.product_id) ?? row.product_id,
    }));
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

  const clientKey = `${activeTab}|${q}|${modeFilter}|${selectedProductId}|${clamped.page}`;

  return (
    <ProductsAdminClient
      key={clientKey}
      activeTab={activeTab}
      searchQuery={q}
      modeFilter={modeFilter}
      selectedProductId={selectedProductId}
      currentPage={clamped.page}
      totalPages={clamped.totalPages ?? 1}
      totalItems={totalCount}
      isOwnerAdmin={isOwnerAdmin}
      isSeller={isSeller}
      permissions={{ canProducts, canKeys, canReviews }}
      categories={categories}
      allCategories={allCategories}
      categoryProductCounts={categoryProductCounts}
      products={products}
      productOptions={productOptions}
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

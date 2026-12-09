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
  title: "Sản phẩm & Kho Key Seller | Kênh Đối tác",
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
  const searchQuery = readParam(rawParams, "q") || readParam(rawParams, "search");
  const modeFilter = readParam(rawParams, "mode");
  const selectedProductId = readParam(rawParams, "productId");
  const pageRaw = Number.parseInt(readParam(rawParams, "page") || "1", 10);
  const currentPage = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;

  const [categoriesRes, publicProductsRes] = await Promise.all([
    db.from("categories").select("*").order("sort_order", { ascending: true }),
    db
      .from("products_public")
      .select("*")
      .order("created_at", { ascending: false }),
  ]);

  const allCategories = categoriesRes.data ?? [];
  const allPublicProducts = (publicProductsRes.data ?? []) as ProductPublic[];

  const ownedPublicProducts = allPublicProducts.filter((p) => {
    if (isOwnerAdmin) {
      return Boolean(getProductSellerInfo(p.product_specs).sellerId);
    }
    return isProductOwnedBySeller(p.product_specs, access.ctx.userId);
  });

  const ownedProductMap = new Map(ownedPublicProducts.map((p) => [p.id, p]));
  const ownedProductIds = ownedPublicProducts.map((p) => p.id);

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
    }));

  let pagedProducts: ProductPublic[] = [];
  let keys: AdminKeyListItem[] = [];
  let totalItems = 0;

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
      } else if (modeFilter && p.product_mode !== modeFilter) {
        return false;
      }

      if (!normalizedQuery) return true;
      return (
        p.name.toLowerCase().includes(normalizedQuery) ||
        p.slug.toLowerCase().includes(normalizedQuery)
      );
    });

    totalItems = filtered.length;
    const start = (currentPage - 1) * DEFAULT_PAGE_SIZE;
    pagedProducts = filtered.slice(start, start + DEFAULT_PAGE_SIZE);
  } else if (ownedProductIds.length > 0) {
    const validSelectedProductId =
      selectedProductId && ownedProductMap.has(selectedProductId)
        ? selectedProductId
        : "";
    const { from, to } = getPaginationRange(currentPage, DEFAULT_PAGE_SIZE);

    let keyQuery = db
      .from("product_keys")
      .select(SAFE_ADMIN_PRODUCT_KEY_SELECT, { count: "exact" })
      .in("product_id", ownedProductIds)
      .order("created_at", { ascending: false })
      .range(from, to);

    if (validSelectedProductId) {
      keyQuery = keyQuery.eq("product_id", validSelectedProductId);
    }
    if (searchQuery) {
      const escaped = escapeIlikePattern(searchQuery);
      keyQuery = keyQuery.ilike("key_value", `%${escaped}%`);
    }

    const { data: keyRows, count } = await keyQuery;
    totalItems = count ?? (keyRows ?? []).length;
    keys = ((keyRows ?? []) as ProductKey[]).map((row) => ({
      ...row,
      productName: ownedProductMap.get(row.product_id)?.name ?? row.product_id,
    }));
  }

  const totalPages = Math.max(1, Math.ceil(totalItems / DEFAULT_PAGE_SIZE));

  return (
    <ProductsAdminClient
      activeTab={activeTab}
      searchQuery={searchQuery}
      modeFilter={modeFilter}
      selectedProductId={selectedProductId}
      currentPage={currentPage}
      totalPages={totalPages}
      totalItems={totalItems}
      isOwnerAdmin={false}
      isSeller
      basePath="/seller/products"
      couponsHref="/seller/coupons"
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

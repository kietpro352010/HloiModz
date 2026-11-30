import { createClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag, updateTag } from "next/cache";
import type { Category, Database, ProductPublic } from "@/lib/supabase/types";
import { getPublicSupabaseEnv } from "@/lib/supabase/url";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import { buildStoreSearchOrFilter } from "@/lib/utils/store-search";

export const CATALOG_CACHE_TAG = "catalog";

const PRODUCT_CARD_SELECT =
  "id, category_id, name, slug, short_description, price, original_price, thumbnail_url, badge_text, is_featured, is_visible, is_on_sale, is_demo, sort_order, sold_count, available_keys, in_stock, created_at, updated_at, avg_rating, review_count, product_mode, bypass_url" as const;

type ProductCardRow = Pick<
  ProductPublic,
  | "id"
  | "category_id"
  | "name"
  | "slug"
  | "short_description"
  | "price"
  | "original_price"
  | "thumbnail_url"
  | "badge_text"
  | "is_featured"
  | "is_visible"
  | "is_on_sale"
  | "is_demo"
  | "sort_order"
  | "sold_count"
  | "available_keys"
  | "in_stock"
  | "created_at"
  | "updated_at"
  | "avg_rating"
  | "review_count"
  | "product_mode"
  | "bypass_url"
>;

function toCardProductPublic(row: ProductCardRow): ProductPublic {
  return {
    ...row,
    description: "",
    gallery_urls: [],
    free_instruction: "",
    free_direct_code: null,
  };
}

export interface HomeRecentReview {
  id: string;
  product_id: string;
  product_name: string;
  product_slug: string;
  rating: number;
  comment: string;
  created_at: string;
  reviewerLabel: string;
}

export interface HomeCatalogSnapshot {
  configured: boolean;
  error: string | null;
  categories: Category[];
  featuredProducts: ProductPublic[];
  newestProducts: ProductPublic[];
  freeProducts: ProductPublic[];
  recentReviews: HomeRecentReview[];
  totalProductsCount: number;
}

export type StorePricingFilterMode = "all" | "paid" | "free";

export interface StoreCatalogFilterInput {
  q: string;
  categorySlug: string;
  sort: string;
  inStockOnly: boolean;
  mode?: StorePricingFilterMode;
  minPrice: number | null;
  maxPrice: number | null;
  pageParam: string;
}

export interface FilteredStoreCatalogResult {
  configured: boolean;
  errorTitle: string | null;
  errorMessage: string | null;
  notFoundCategory: boolean;
  categories: Category[];
  products: ProductPublic[];
  totalCount: number;
  page: number;
  totalPages: number;
}

export interface ProductDetailReview {
  id: string;
  rating: number;
  comment: string;
  created_at: string;
  reviewerLabel: string;
}

export interface ProductDetailSnapshot {
  configured: boolean;
  error: string | null;
  product: ProductPublic | null;
  category: { name: string; slug: string } | null;
  reviews: ProductDetailReview[];
  relatedProducts: ProductPublic[];
}

export interface QuickSearchProductItem {
  id: string;
  name: string;
  slug: string;
  price: number;
  product_mode: ProductPublic["product_mode"];
  is_on_sale: boolean;
  available_keys: number;
  badge_text: string | null;
}

function getAnonSupabase() {
  const env = getPublicSupabaseEnv();
  if (!env) return null;

  try {
    return createClient<Database>(env.url, env.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  } catch {
    return null;
  }
}

export function invalidateCatalogCache(): void {
  updateTag(CATALOG_CACHE_TAG);
}

export async function getHomeCatalogSnapshot(): Promise<HomeCatalogSnapshot> {
  "use cache";
  cacheTag(CATALOG_CACHE_TAG);
  cacheLife("hours");

  const supabase = getAnonSupabase();
  if (!supabase) {
    return {
      configured: false,
      error: null,
      categories: [],
      featuredProducts: [],
      newestProducts: [],
      freeProducts: [],
      recentReviews: [],
      totalProductsCount: 0,
    };
  }

  try {
    const [
      categoriesRes,
      featuredRes,
      newestRes,
      freeRes,
      reviewsRes,
      countRes,
    ] = await Promise.all([
      supabase
        .from("categories")
        .select("*")
        .eq("is_visible", true)
        .order("sort_order", { ascending: true }),
      supabase
        .from("products_public")
        .select(PRODUCT_CARD_SELECT)
        .eq("is_visible", true)
        .order("is_featured", { ascending: false })
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false })
        .limit(6),
      supabase
        .from("products_public")
        .select(PRODUCT_CARD_SELECT)
        .eq("is_visible", true)
        .order("created_at", { ascending: false })
        .limit(6),
      supabase
        .from("products_public")
        .select(PRODUCT_CARD_SELECT)
        .eq("is_visible", true)
        .eq("is_on_sale", true)
        .in("product_mode", ["free_link", "free_direct"])
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false })
        .limit(6),
      supabase
        .from("reviews")
        .select("id, product_id, rating, comment, created_at, user_id")
        .eq("is_visible", true)
        .order("created_at", { ascending: false })
        .limit(6),
      supabase
        .from("products_public")
        .select("id", { count: "exact", head: true })
        .eq("is_visible", true),
    ]);

    if (categoriesRes.error || featuredRes.error) {
      return {
        configured: true,
        error: "Không thể tải danh sách sản phẩm nổi bật từ cơ sở dữ liệu.",
        categories: [],
        featuredProducts: [],
        newestProducts: [],
        freeProducts: [],
        recentReviews: [],
        totalProductsCount: 0,
      };
    }

    const featuredProducts = (featuredRes.data ?? []).map(toCardProductPublic);
    const newestProducts = (newestRes.data ?? []).map(toCardProductPublic);
    const freeProducts = (freeRes.data ?? []).map(toCardProductPublic);
    const productMetaById = new Map<string, { name: string; slug: string }>();

    for (const p of [...featuredProducts, ...newestProducts]) {
      productMetaById.set(p.id, { name: p.name, slug: p.slug });
    }

    const rawReviews = reviewsRes.data ?? [];
    const missingIds = Array.from(
      new Set(
        rawReviews
          .map((r) => r.product_id)
          .filter((pid) => !productMetaById.has(pid))
      )
    );

    if (missingIds.length > 0) {
      const { data: extraProducts } = await supabase
        .from("products_public")
        .select("id, name, slug")
        .eq("is_visible", true)
        .in("id", missingIds);

      for (const ep of extraProducts ?? []) {
        productMetaById.set(ep.id, { name: ep.name, slug: ep.slug });
      }
    }

    const recentReviews: HomeRecentReview[] = rawReviews
      .filter((r) => productMetaById.has(r.product_id))
      .map((r) => {
        const meta = productMetaById.get(r.product_id)!;
        return {
          id: r.id,
          product_id: r.product_id,
          product_name: meta.name,
          product_slug: meta.slug,
          rating: r.rating,
          comment: r.comment,
          created_at: r.created_at,
          reviewerLabel: `Thành viên #${r.user_id.slice(0, 6).toUpperCase()}`,
        };
      });

    return {
      configured: true,
      error: null,
      categories: categoriesRes.data ?? [],
      featuredProducts,
      newestProducts,
      freeProducts,
      recentReviews,
      totalProductsCount: countRes.count ?? featuredProducts.length,
    };
  } catch {
    return {
      configured: true,
      error: "Kết nối tới máy chủ dữ liệu thất bại.",
      categories: [],
      featuredProducts: [],
      newestProducts: [],
      freeProducts: [],
      recentReviews: [],
      totalProductsCount: 0,
    };
  }
}

export async function getFilteredStoreCatalog(
  filters: StoreCatalogFilterInput
): Promise<FilteredStoreCatalogResult> {
  "use cache";
  cacheTag(CATALOG_CACHE_TAG);
  cacheLife("hours");

  const supabase = getAnonSupabase();
  if (!supabase) {
    return {
      configured: false,
      errorTitle: null,
      errorMessage: null,
      notFoundCategory: false,
      categories: [],
      products: [],
      totalCount: 0,
      page: 1,
      totalPages: 1,
    };
  }

  try {
    const categoriesPromise = supabase
      .from("categories")
      .select("*")
      .eq("is_visible", true)
      .order("sort_order", { ascending: true });

    const paginationInitial = getPaginationRange(
      filters.pageParam,
      DEFAULT_PAGE_SIZE
    );

    const buildFilteredQuery = (
      includeCount: boolean,
      matchedCategory?: Category
    ) => {
      let query = supabase
        .from("products_public")
        .select(PRODUCT_CARD_SELECT, includeCount ? { count: "exact" } : undefined)
        .eq("is_visible", true);

      if (matchedCategory) {
        query = query.eq("category_id", matchedCategory.id);
      }
      if (filters.inStockOnly) {
        query = query.eq("in_stock", true);
      }
      if (filters.mode === "paid") {
        query = query.in("product_mode", ["paid_manual", "paid_auto"]);
      } else if (filters.mode === "free") {
        query = query.in("product_mode", ["free_link", "free_direct"]);
      }
      if (
        typeof filters.minPrice === "number" &&
        Number.isFinite(filters.minPrice) &&
        filters.minPrice >= 0
      ) {
        query = query.gte("price", Math.floor(filters.minPrice));
      }
      if (
        typeof filters.maxPrice === "number" &&
        Number.isFinite(filters.maxPrice) &&
        filters.maxPrice >= 0
      ) {
        query = query.lte("price", Math.floor(filters.maxPrice));
      }

      const searchOrFilter = buildStoreSearchOrFilter(filters.q);
      if (searchOrFilter) {
        query = query.or(searchOrFilter);
      }

      switch (filters.sort) {
        case "price_asc":
          return query.order("price", { ascending: true });
        case "price_desc":
          return query.order("price", { ascending: false });
        case "newest":
          return query.order("created_at", { ascending: false });
        case "best_selling":
          return query
            .order("sold_count", { ascending: false })
            .order("created_at", { ascending: false });
        case "featured":
        default:
          return query
            .order("is_featured", { ascending: false })
            .order("sort_order", { ascending: true })
            .order("created_at", { ascending: false });
      }
    };

    let categories: Category[] = [];
    let matchedCategory: Category | undefined;
    let rows: ProductCardRow[] | null = null;
    let count: number | null = null;
    let error: unknown = null;

    if (filters.categorySlug) {
      const { data: categoriesData, error: catError } = await categoriesPromise;
      if (catError) {
        return {
          configured: true,
          errorTitle: "Không tải được danh mục",
          errorMessage: "Đã xảy ra lỗi khi truy vấn danh mục sản phẩm.",
          notFoundCategory: false,
          categories: [],
          products: [],
          totalCount: 0,
          page: 1,
          totalPages: 1,
        };
      }

      categories = categoriesData ?? [];
      matchedCategory = categories.find((c) => c.slug === filters.categorySlug);
      if (!matchedCategory) {
        return {
          configured: true,
          errorTitle: null,
          errorMessage: null,
          notFoundCategory: true,
          categories,
          products: [],
          totalCount: 0,
          page: 1,
          totalPages: 1,
        };
      }

      const listRes = await buildFilteredQuery(true, matchedCategory).range(
        paginationInitial.from,
        paginationInitial.to
      );
      rows = listRes.data;
      count = listRes.count;
      error = listRes.error;
    } else {
      const [catRes, listRes] = await Promise.all([
        categoriesPromise,
        buildFilteredQuery(true).range(
          paginationInitial.from,
          paginationInitial.to
        ),
      ]);

      if (catRes.error) {
        return {
          configured: true,
          errorTitle: "Không tải được danh mục",
          errorMessage: "Đã xảy ra lỗi khi truy vấn danh mục sản phẩm.",
          notFoundCategory: false,
          categories: [],
          products: [],
          totalCount: 0,
          page: 1,
          totalPages: 1,
        };
      }

      categories = catRes.data ?? [];
      rows = listRes.data;
      count = listRes.count;
      error = listRes.error;
    }

    if (error) {
      return {
        configured: true,
        errorTitle: "Không tải được danh sách sản phẩm",
        errorMessage: "Truy vấn sản phẩm thất bại. Vui lòng thử lại sau.",
        notFoundCategory: false,
        categories,
        products: [],
        totalCount: 0,
        page: 1,
        totalPages: 1,
      };
    }

    const totalCount = count ?? 0;
    const clamped = getPaginationRange(
      filters.pageParam,
      DEFAULT_PAGE_SIZE,
      totalCount
    );
    let products: ProductPublic[] = (rows ?? []).map(toCardProductPublic);

    if (
      totalCount > 0 &&
      clamped.page !== paginationInitial.page &&
      products.length === 0
    ) {
      const { data: clampedRows } = await buildFilteredQuery(
        false,
        matchedCategory
      ).range(clamped.from, clamped.to);
      products = (clampedRows ?? []).map(toCardProductPublic);
    }

    return {
      configured: true,
      errorTitle: null,
      errorMessage: null,
      notFoundCategory: false,
      categories,
      products,
      totalCount,
      page: clamped.page,
      totalPages: clamped.totalPages ?? 1,
    };
  } catch {
    return {
      configured: true,
      errorTitle: "Lỗi kết nối cơ sở dữ liệu",
      errorMessage: "Không thể tải danh sách sản phẩm lúc này.",
      notFoundCategory: false,
      categories: [],
      products: [],
      totalCount: 0,
      page: 1,
      totalPages: 1,
    };
  }
}

export async function getProductDetailBySlug(
  slug: string
): Promise<ProductDetailSnapshot> {
  "use cache";
  cacheTag(CATALOG_CACHE_TAG);
  cacheLife("hours");

  const supabase = getAnonSupabase();
  if (!supabase) {
    return {
      configured: false,
      error: null,
      product: null,
      category: null,
      reviews: [],
      relatedProducts: [],
    };
  }

  try {
    const { data: product, error: productError } = await supabase
      .from("products_public")
      .select("*")
      .eq("slug", slug)
      .eq("is_visible", true)
      .maybeSingle();

    if (productError) {
      return {
        configured: true,
        error: "Đã xảy ra lỗi khi truy vấn thông tin sản phẩm.",
        product: null,
        category: null,
        reviews: [],
        relatedProducts: [],
      };
    }

    if (!product) {
      return {
        configured: true,
        error: null,
        product: null,
        category: null,
        reviews: [],
        relatedProducts: [],
      };
    }

    let relatedQuery = supabase
      .from("products_public")
      .select(PRODUCT_CARD_SELECT)
      .eq("is_visible", true)
      .neq("id", product.id);
    if (product.category_id) {
      relatedQuery = relatedQuery.eq("category_id", product.category_id);
    }

    const [categoryRes, reviewsRes, relatedRes] = await Promise.all([
      product.category_id
        ? supabase
            .from("categories")
            .select("name, slug")
            .eq("id", product.category_id)
            .eq("is_visible", true)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase
        .from("reviews")
        .select("id, rating, comment, created_at, user_id")
        .eq("product_id", product.id)
        .eq("is_visible", true)
        .order("created_at", { ascending: false })
        .limit(20),
      relatedQuery
        .order("is_featured", { ascending: false })
        .order("sold_count", { ascending: false })
        .limit(3),
    ]);

    const reviews: ProductDetailReview[] = (reviewsRes.data ?? []).map((r) => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      created_at: r.created_at,
      reviewerLabel: `Thành viên #${r.user_id.slice(0, 6).toUpperCase()}`,
    }));

    const relatedProducts = (relatedRes.data ?? []).map(toCardProductPublic);

    return {
      configured: true,
      error: null,
      product,
      category: categoryRes.data ?? null,
      reviews,
      relatedProducts,
    };
  } catch {
    return {
      configured: true,
      error: "Kết nối tới máy chủ dữ liệu thất bại.",
      product: null,
      category: null,
      reviews: [],
      relatedProducts: [],
    };
  }
}

export async function searchQuickProducts(
  rawQuery: string
): Promise<QuickSearchProductItem[]> {
  "use cache";
  cacheTag(CATALOG_CACHE_TAG);
  cacheLife("hours");

  const trimmed = rawQuery.trim().slice(0, 80);
  if (trimmed.length < 2) {
    return [];
  }

  const orFilter = buildStoreSearchOrFilter(trimmed);
  if (!orFilter) {
    return [];
  }

  const supabase = getAnonSupabase();
  if (!supabase) {
    return [];
  }

  try {
    const { data, error } = await supabase
      .from("products_public")
      .select(
        "id, name, slug, price, product_mode, is_on_sale, available_keys, badge_text"
      )
      .eq("is_visible", true)
      .or(orFilter)
      .order("is_featured", { ascending: false })
      .order("sold_count", { ascending: false })
      .limit(5);

    if (error || !data) {
      return [];
    }

    return data;
  } catch {
    return [];
  }
}

import { createClient } from "@supabase/supabase-js";
import { cacheTag, updateTag } from "next/cache";
import type { Category, Database, ProductPublic } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import { buildStoreSearchOrFilter } from "@/lib/utils/store-search";

export const CATALOG_CACHE_TAG = "catalog";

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
}

function getAnonSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;

  return createClient<Database>(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function invalidateCatalogCache(): void {
  updateTag(CATALOG_CACHE_TAG);
}

export async function getHomeCatalogSnapshot(): Promise<HomeCatalogSnapshot> {
  "use cache";
  cacheTag(CATALOG_CACHE_TAG);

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
        .select("*")
        .eq("is_visible", true)
        .order("is_featured", { ascending: false })
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false })
        .limit(6),
      supabase
        .from("products_public")
        .select("*")
        .eq("is_visible", true)
        .order("created_at", { ascending: false })
        .limit(6),
      supabase
        .from("products_public")
        .select("*")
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

    const featuredProducts = featuredRes.data ?? [];
    const newestProducts = newestRes.data ?? [];
    const freeProducts = freeRes.data ?? [];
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
    const { data: categoriesData, error: catError } = await supabase
      .from("categories")
      .select("*")
      .eq("is_visible", true)
      .order("sort_order", { ascending: true });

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

    const categories: Category[] = categoriesData ?? [];
    const matchedCategory = filters.categorySlug
      ? categories.find((c) => c.slug === filters.categorySlug)
      : undefined;

    if (filters.categorySlug && !matchedCategory) {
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

    const paginationInitial = getPaginationRange(
      filters.pageParam,
      DEFAULT_PAGE_SIZE
    );

    const buildFilteredQuery = (includeCount: boolean) => {
      let query = supabase
        .from("products_public")
        .select("*", includeCount ? { count: "exact" } : undefined)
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

    const { data: rows, count, error } = await buildFilteredQuery(true).range(
      paginationInitial.from,
      paginationInitial.to
    );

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
    let products: ProductPublic[] = rows ?? [];

    if (
      totalCount > 0 &&
      clamped.page !== paginationInitial.page &&
      products.length === 0
    ) {
      const { data: clampedRows } = await buildFilteredQuery(false).range(
        clamped.from,
        clamped.to
      );
      products = clampedRows ?? [];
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

  const supabase = getAnonSupabase();
  if (!supabase) {
    return {
      configured: false,
      error: null,
      product: null,
      category: null,
      reviews: [],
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
      };
    }

    if (!product) {
      return {
        configured: true,
        error: null,
        product: null,
        category: null,
        reviews: [],
      };
    }

    const [categoryRes, reviewsRes] = await Promise.all([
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
    ]);

    const reviews: ProductDetailReview[] = (reviewsRes.data ?? []).map((r) => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      created_at: r.created_at,
      reviewerLabel: `Thành viên #${r.user_id.slice(0, 6).toUpperCase()}`,
    }));

    return {
      configured: true,
      error: null,
      product,
      category: categoryRes.data ?? null,
      reviews,
    };
  } catch {
    return {
      configured: true,
      error: "Kết nối tới máy chủ dữ liệu thất bại.",
      product: null,
      category: null,
      reviews: [],
    };
  }
}

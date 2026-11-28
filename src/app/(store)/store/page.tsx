import { createClient } from "@supabase/supabase-js";
import type { Metadata } from "next";
import { Database as DatabaseIcon, SearchX, Store } from "lucide-react";
import { Suspense } from "react";
import { connection } from "next/server";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { ProductCard } from "@/components/store/ProductCard";
import { StoreFilterBar } from "@/components/store/StoreFilterBar";
import type { Category, Database, ProductPublic } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import { buildStoreSearchOrFilter } from "@/lib/utils/store-search";

export const metadata: Metadata = {
  title: "Cửa hàng License Key",
  description:
    "Tìm kiếm và lọc danh mục License Key, phần mềm và sản phẩm số giao tự động.",
};

type RawSearchParams = Record<string, string | string[] | undefined>;

function readSingleParam(params: RawSearchParams, key: string): string {
  const raw = params[key];
  if (typeof raw === "string") return raw.trim();
  if (Array.isArray(raw) && typeof raw[0] === "string") return raw[0].trim();
  return "";
}

const ALLOWED_SORTS = new Set([
  "featured",
  "newest",
  "best_selling",
  "price_asc",
  "price_desc",
]);

interface StoreCatalogResult {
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

async function fetchStoreCatalog(filters: {
  q: string;
  categorySlug: string;
  sort: string;
  inStockOnly: boolean;
  pageParam: string;
}): Promise<StoreCatalogResult> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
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
    const supabase = createClient<Database>(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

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

async function StoreCatalogContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<RawSearchParams>;
}) {
  await connection();
  const params = await searchParamsPromise;

  const q = readSingleParam(params, "q").slice(0, 100);
  const categorySlug = readSingleParam(params, "category");
  const rawSort = readSingleParam(params, "sort");
  const sort = ALLOWED_SORTS.has(rawSort) ? rawSort : "featured";
  const inStockParam = readSingleParam(params, "in_stock");
  const inStockOnly = inStockParam === "1" || inStockParam === "true";
  const pageParam = readSingleParam(params, "page");

  const result = await fetchStoreCatalog({
    q,
    categorySlug,
    sort,
    inStockOnly,
    pageParam,
  });

  const filterCategories = result.categories.map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
  }));
  const categoryMap = new Map(result.categories.map((c) => [c.id, c.name]));
  const filterKey = `${q}|${categorySlug}|${sort}|${inStockOnly ? "1" : "0"}`;

  if (!result.configured) {
    return (
      <div className="space-y-6">
        <StoreFilterBar
          key={filterKey}
          categories={[]}
          initialQuery={q}
          initialCategory={categorySlug}
          initialSort={sort}
          initialInStock={inStockOnly}
        />
        <EmptyState
          icon={DatabaseIcon}
          title="Chưa cấu hình cơ sở dữ liệu"
          description="Cửa hàng chưa kết nối Supabase (thiếu NEXT_PUBLIC_SUPABASE_URL hoặc NEXT_PUBLIC_SUPABASE_ANON_KEY). Dữ liệu sản phẩm chỉ hiển thị sau khi cấu hình Supabase."
          actionLabel="Về trang chủ"
          actionHref="/"
        />
      </div>
    );
  }

  if (result.errorTitle && result.errorMessage) {
    return (
      <div className="space-y-6">
        <StoreFilterBar
          key={filterKey}
          categories={filterCategories}
          initialQuery={q}
          initialCategory={categorySlug}
          initialSort={sort}
          initialInStock={inStockOnly}
        />
        <ErrorState title={result.errorTitle} message={result.errorMessage} />
      </div>
    );
  }

  if (result.notFoundCategory) {
    return (
      <div className="space-y-6">
        <StoreFilterBar
          key={filterKey}
          categories={filterCategories}
          initialQuery={q}
          initialCategory={categorySlug}
          initialSort={sort}
          initialInStock={inStockOnly}
        />
        <EmptyState
          icon={SearchX}
          title="Không tìm thấy danh mục"
          description="Danh mục bạn chọn không tồn tại hoặc đã bị ẩn."
          actionLabel="Xem tất cả sản phẩm"
          actionHref="/store"
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <StoreFilterBar
        key={filterKey}
        categories={filterCategories}
        initialQuery={q}
        initialCategory={categorySlug}
        initialSort={sort}
        initialInStock={inStockOnly}
      />

      <div className="flex items-center justify-between text-xs text-slate-400">
        <p className="tabular-nums">
          Tìm thấy{" "}
          <span className="font-semibold text-slate-200">{result.totalCount}</span>{" "}
          sản phẩm
        </p>
      </div>

      {result.products.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="Không có sản phẩm phù hợp"
          description="Thử thay đổi từ khóa tìm kiếm hoặc đặt lại bộ lọc danh mục để xem thêm."
          actionLabel="Xem tất cả sản phẩm"
          actionHref="/store"
        />
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {result.products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                categoryName={
                  product.category_id
                    ? categoryMap.get(product.category_id) ?? null
                    : null
                }
              />
            ))}
          </div>

          <PaginationBar
            currentPage={result.page}
            totalPages={result.totalPages}
            totalItems={result.totalCount}
            pageSize={DEFAULT_PAGE_SIZE}
            basePath="/store"
            queryParams={{
              q: q || undefined,
              category: categorySlug || undefined,
              sort: sort !== "featured" ? sort : undefined,
              in_stock: inStockOnly ? "1" : undefined,
            }}
          />
        </>
      )}
    </div>
  );
}

export default function StoreCatalogPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15">
            <Store className="h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Cửa hàng License Key
            </h1>
            <p className="text-xs text-slate-400">
              Lọc theo danh mục, trạng thái tồn kho và sắp xếp theo nhu cầu.
            </p>
          </div>
        </div>
      </div>

      <Suspense
        fallback={
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div
                key={idx}
                className="h-80 animate-pulse rounded-2xl border border-white/10 bg-[var(--bg-secondary)]"
              />
            ))}
          </div>
        }
      >
        <StoreCatalogContent searchParamsPromise={searchParams} />
      </Suspense>
    </div>
  );
}

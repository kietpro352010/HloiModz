import type { Metadata } from "next";
import { Database as DatabaseIcon, SearchX, Store } from "lucide-react";
import { Suspense } from "react";
import { connection } from "next/server";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { ProductCard } from "@/components/store/ProductCard";
import { StoreFilterBar } from "@/components/store/StoreFilterBar";
import { getFilteredStoreCatalog } from "@/lib/catalog/store-catalog";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { DEFAULT_PAGE_SIZE } from "@/lib/utils/pagination";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings();
  return {
    title: settings.storefront_content.store_title,
    description: settings.storefront_content.store_subtitle,
  };
}

type RawSearchParams = Record<string, string | string[] | undefined>;

function readSingleParam(params: RawSearchParams, key: string): string {
  const raw = params[key];
  if (typeof raw === "string") return raw.trim();
  if (Array.isArray(raw) && typeof raw[0] === "string") return raw[0].trim();
  return "";
}

function parsePriceParam(raw: string): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1_000_000_000) {
    return null;
  }
  return parsed;
}

const ALLOWED_SORTS = new Set([
  "featured",
  "newest",
  "best_selling",
  "price_asc",
  "price_desc",
]);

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
  const rawMode = readSingleParam(params, "mode");
  const mode = rawMode === "paid" || rawMode === "free" ? rawMode : "all";
  const minPrice = parsePriceParam(readSingleParam(params, "min_price"));
  const maxPrice = parsePriceParam(readSingleParam(params, "max_price"));
  const minPriceStr = minPrice !== null ? String(minPrice) : "";
  const maxPriceStr = maxPrice !== null ? String(maxPrice) : "";
  const pageParam = readSingleParam(params, "page");

  const result = await getFilteredStoreCatalog({
    q,
    categorySlug,
    sort,
    inStockOnly,
    mode,
    minPrice,
    maxPrice,
    pageParam,
  });

  const filterCategories = result.categories.map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
  }));
  const categoryMap = new Map(result.categories.map((c) => [c.id, c.name]));
  const filterKey = `${q}|${categorySlug}|${sort}|${inStockOnly ? "1" : "0"}|${mode}|${minPriceStr}|${maxPriceStr}`;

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
          initialMode={mode}
          initialMinPrice={minPriceStr}
          initialMaxPrice={maxPriceStr}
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
          initialMode={mode}
          initialMinPrice={minPriceStr}
          initialMaxPrice={maxPriceStr}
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
          initialMode={mode}
          initialMinPrice={minPriceStr}
          initialMaxPrice={maxPriceStr}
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
        initialMode={mode}
        initialMinPrice={minPriceStr}
        initialMaxPrice={maxPriceStr}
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
          description="Thử thay đổi từ khóa tìm kiếm, khoảng giá hoặc đặt lại bộ lọc danh mục để xem thêm."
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
              mode: mode !== "all" ? mode : undefined,
              min_price: minPriceStr || undefined,
              max_price: maxPriceStr || undefined,
            }}
          />
        </>
      )}
    </div>
  );
}

export default async function StoreCatalogPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const settings = await getSiteSettings();
  const { store_title, store_subtitle } = settings.storefront_content;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15">
            <Store className="h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              {store_title}
            </h1>
            {store_subtitle && (
              <p className="text-xs text-slate-400">{store_subtitle}</p>
            )}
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

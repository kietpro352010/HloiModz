import { createClient } from "@supabase/supabase-js";
import type { Metadata } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { SearchX, Store } from "lucide-react";
import { Suspense } from "react";
import { connection } from "next/server";
import { BreadcrumbNav } from "@/components/shared/BreadcrumbNav";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { ProductGridAnimated } from "@/components/store/ProductGridAnimated";
import { StoreFilterBar } from "@/components/store/StoreFilterBar";
import { getFilteredStoreCatalog } from "@/lib/catalog/store-catalog";
import { buildAbsoluteUrl, serializeJsonLd } from "@/lib/seo/site-url";
import { getSiteSettings } from "@/lib/settings/site-settings";
import type { Database } from "@/lib/supabase/types";
import { getPublicSupabaseEnv } from "@/lib/supabase/url";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";
import { DEFAULT_PAGE_SIZE } from "@/lib/utils/pagination";

interface PublicCategoryMeta {
  id: string;
  name: string;
  slug: string;
  description: string | null;
}

async function getPublicCategories(): Promise<PublicCategoryMeta[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalog");

  const env = getPublicSupabaseEnv();
  if (!env) return [];

  try {
    const supabase = createClient<Database>(env.url, env.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error } = await supabase
      .from("categories")
      .select("id, name, slug, description")
      .eq("is_visible", true)
      .order("sort_order", { ascending: true });
    if (error || !Array.isArray(data)) return [];
    return data;
  } catch {
    return [];
  }
}

type RawSearchParams = Record<string, string | string[] | undefined>;

function readSingleParam(params: RawSearchParams, key: string): string {
  const raw = params[key];
  if (typeof raw === "string") return raw.trim();
  if (Array.isArray(raw) && typeof raw[0] === "string") return raw[0].trim();
  return "";
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}): Promise<Metadata> {
  const [settings, params] = await Promise.all([
    getSiteSettings(),
    searchParams,
  ]);

  const q = readSingleParam(params, "q");
  const categorySlug = readSingleParam(params, "category");
  const rawSort = readSingleParam(params, "sort");
  const inStockParam = readSingleParam(params, "in_stock");
  const rawMode = readSingleParam(params, "mode");
  const minPrice = readSingleParam(params, "min_price");
  const maxPrice = readSingleParam(params, "max_price");
  const pageRaw = readSingleParam(params, "page");
  const pageNum = Number.parseInt(pageRaw || "1", 10);

  const hasSecondaryFilters = Boolean(
    q ||
      (rawSort && rawSort !== "featured") ||
      inStockParam === "1" ||
      inStockParam === "true" ||
      (rawMode && rawMode !== "all") ||
      minPrice ||
      maxPrice ||
      (Number.isFinite(pageNum) && pageNum > 1)
  );

  const publicCategories = categorySlug ? await getPublicCategories() : [];
  const matchedCategory = categorySlug
    ? publicCategories.find((c) => c.slug === categorySlug) ?? null
    : null;

  if (categorySlug && !matchedCategory) {
    return {
      title: settings.storefront_content.store_title,
      description: settings.storefront_content.store_subtitle,
      alternates: {
        canonical: "/store",
      },
      robots: {
        index: false,
        follow: true,
      },
    };
  }

  if (matchedCategory) {
    const catTitle = `${matchedCategory.name} — ${settings.storefront_content.store_title}`;
    const catDescription =
      matchedCategory.description?.trim() ||
      `Danh mục ${matchedCategory.name} chính hãng, giao License Key tự động 24/7 và dịch vụ cam kết SLA tại ${settings.store_name}.`;
    const canonicalCatPath = `/store?category=${encodeURIComponent(matchedCategory.slug)}`;

    return {
      title: catTitle,
      description: catDescription,
      alternates: {
        canonical: canonicalCatPath,
      },
      openGraph: {
        title: catTitle,
        description: catDescription,
        url: canonicalCatPath,
      },
      twitter: {
        card: "summary_large_image",
        title: catTitle,
        description: catDescription,
      },
      ...(hasSecondaryFilters
        ? {
            robots: {
              index: false,
              follow: true,
            },
          }
        : {}),
    };
  }

  const baseTitle = settings.storefront_content.store_title;
  const baseDesc = settings.storefront_content.store_subtitle;

  return {
    title: baseTitle,
    description: baseDesc,
    alternates: {
      canonical: "/store",
    },
    openGraph: {
      title: baseTitle,
      description: baseDesc,
      url: "/store",
    },
    twitter: {
      card: "summary_large_image",
      title: baseTitle,
      description: baseDesc,
    },
    ...(hasSecondaryFilters
      ? {
          robots: {
            index: false,
            follow: true,
          },
        }
      : {}),
  };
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
  storeTitle,
  storeSubtitle,
}: {
  searchParamsPromise: Promise<RawSearchParams>;
  storeTitle: string;
  storeSubtitle?: string;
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
  const mode =
    rawMode === "paid" || rawMode === "free" || rawMode === "service"
      ? rawMode
      : "all";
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
  const activeCategoryName = categorySlug
    ? result.categories.find((c) => c.slug === categorySlug)?.name ?? null
    : null;
  const hasActiveFilters = Boolean(
    q ||
      categorySlug ||
      mode !== "all" ||
      minPrice !== null ||
      maxPrice !== null ||
      inStockOnly
  );
  const filterKey = `${categorySlug}|${sort}|${inStockOnly ? "1" : "0"}|${mode}|${minPriceStr}|${maxPriceStr}`;

  const breadcrumbBlock = (
    <BreadcrumbNav
      items={[
        { label: "Trang chủ", href: "/" },
        ...(activeCategoryName
          ? [
              { label: "Cửa hàng", href: "/store" },
              { label: activeCategoryName },
            ]
          : [{ label: "Cửa hàng" }]),
      ]}
      includeJsonLd
    />
  );

  const headerBlock = (
    <div className="vault-card commercial-grid-bg relative overflow-hidden rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.08))] bg-[var(--bg-secondary)] px-5 py-5 sm:px-6">
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/12 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12)]">
            <Store className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
          </div>
          <div className="space-y-0.5">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              {storeTitle}
            </h1>
            {storeSubtitle && (
              <p className="text-xs leading-relaxed text-zinc-400">{storeSubtitle}</p>
            )}
          </div>
        </div>

        {activeCategoryName && (
          <span className="inline-flex items-center rounded-full border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/12 px-3 py-1 font-mono text-xs font-semibold text-[var(--accent-text)]">
            {activeCategoryName}
          </span>
        )}
      </div>
    </div>
  );

  const collectionJsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: activeCategoryName ? `${activeCategoryName} — ${storeTitle}` : storeTitle,
    url: buildAbsoluteUrl(
      activeCategoryName && categorySlug
        ? `/store?category=${encodeURIComponent(categorySlug)}`
        : "/store"
    ),
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: result.configured ? result.totalCount : 0,
      itemListElement: (result.configured ? result.products : [])
        .slice(0, 20)
        .map((product, index) => {
          const pMode = product.product_mode ?? "paid_auto";
          const isFree = pMode === "free_link" || pMode === "free_direct";
          const effective = isFree
            ? 0
            : resolveEffectiveUnitPriceClient(product, 1).unitPrice;
          const inStock = Boolean(product.in_stock);

          return {
            "@type": "ListItem",
            position: index + 1,
            item: {
              "@type": "Product",
              name: product.name,
              description: product.short_description || product.name,
              url: buildAbsoluteUrl(`/store/${encodeURIComponent(product.slug)}`),
              offers: {
                "@type": "Offer",
                priceCurrency: "VND",
                price: effective,
                availability: inStock
                  ? "https://schema.org/InStock"
                  : "https://schema.org/OutOfStock",
              },
            },
          };
        }),
    },
  };

  if (!result.configured) {
    return (
      <>
        {breadcrumbBlock}
        {headerBlock}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: serializeJsonLd(collectionJsonLd),
          }}
        />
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
        totalCount={0}
      >
          <EmptyState
            icon={Store}
            title="Danh mục sản phẩm đang được cập nhật mở bán"
            description="Các gói License Key và công cụ mới đang được đồng bộ lên cửa hàng. Liên hệ Hỗ trợ nếu bạn cần tư vấn đặt gói riêng."
            actionLabel="Liên hệ Hỗ trợ"
            actionHref="/support"
            secondaryActionLabel="Về trang chủ"
            secondaryActionHref="/"
          />
        </StoreFilterBar>
      </>
    );
  }

  if (result.errorTitle && result.errorMessage) {
    return (
      <>
        {breadcrumbBlock}
        {headerBlock}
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
        >
          <ErrorState title={result.errorTitle} message={result.errorMessage} />
        </StoreFilterBar>
      </>
    );
  }

  if (result.notFoundCategory) {
    return (
      <>
        {breadcrumbBlock}
        {headerBlock}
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
          totalCount={0}
        >
          <EmptyState
            icon={SearchX}
            title="Không tìm thấy danh mục"
            description="Danh mục bạn chọn không tồn tại hoặc đã bị ẩn."
            actionLabel="Xem tất cả sản phẩm"
            actionHref="/store"
          />
        </StoreFilterBar>
      </>
    );
  }

  return (
    <>
      {breadcrumbBlock}
      {headerBlock}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(collectionJsonLd),
        }}
      />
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
        totalCount={result.totalCount}
      >
        {result.products.length === 0 ? (
          hasActiveFilters ? (
            <EmptyState
              icon={SearchX}
              title="Không có sản phẩm phù hợp"
              description="Thử thay đổi từ khóa tìm kiếm, khoảng giá hoặc xóa bộ lọc đang chọn để xem thêm."
              actionLabel="Xóa tất cả bộ lọc"
              actionHref="/store"
            />
          ) : (
            <EmptyState
              icon={Store}
              title="Danh mục sản phẩm đang được cập nhật mở bán"
              description="Hiện chưa có sản phẩm nào được niêm yết công khai. Bạn có thể liên hệ Trung tâm hỗ trợ để được tư vấn trực tiếp trong giờ trực 08:00–23:00."
              actionLabel="Liên hệ Hỗ trợ / Đặt gói"
              actionHref="/support"
              secondaryActionLabel="Quay về Trang chủ"
              secondaryActionHref="/"
            />
          )
        ) : (
          <div className="space-y-6">
            <ProductGridAnimated
              products={result.products}
              categoryEntries={Array.from(categoryMap.entries())}
            />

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
        </div>
      )}
      </StoreFilterBar>
    </>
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
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <Suspense
        fallback={
          <>
            <BreadcrumbNav
              items={[{ label: "Trang chủ", href: "/" }, { label: "Cửa hàng" }]}
              includeJsonLd={false}
            />
            <div className="vault-card commercial-grid-bg relative overflow-hidden rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.08))] bg-[var(--bg-secondary)] px-5 py-5 sm:px-6">
              <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/12 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12)]">
                    <Store className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
                  </div>
                  <div className="space-y-0.5">
                    <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                      {store_title}
                    </h1>
                    {store_subtitle && (
                      <p className="text-xs leading-relaxed text-zinc-400">{store_subtitle}</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
            <div className="grid min-h-[620px] gap-6 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-8">
              <div className="vault-card hidden h-96 animate-pulse rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.08))] bg-[var(--bg-secondary)] lg:block" />
              <div className="grid content-start gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {[0, 1, 2, 3, 4, 5].map((idx) => (
                  <div
                    key={idx}
                    className={`vault-card h-80 animate-pulse rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.08))] bg-[var(--bg-secondary)] ${
                      idx >= 4
                        ? "hidden xl:block"
                        : idx >= 2
                          ? "hidden sm:block"
                          : ""
                    }`}
                  />
                ))}
              </div>
            </div>
          </>
        }
      >
        <StoreCatalogContent
          searchParamsPromise={searchParams}
          storeTitle={store_title}
          storeSubtitle={store_subtitle}
        />
      </Suspense>
    </div>
  );
}

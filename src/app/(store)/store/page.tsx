import type { Metadata } from "next";
import {
  Gift,
  KeyRound,
  Radar,
  SearchX,
  ShieldCheck,
  Store,
  Swords,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { BreadcrumbNav } from "@/components/shared/BreadcrumbNav";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { ProductGridAnimated } from "@/components/store/ProductGridAnimated";
import { RecentDeliveredFeed } from "@/components/store/RecentDeliveredFeed";
import { StoreFilterBar } from "@/components/store/StoreFilterBar";
import {
  getCachedRecentAnonymizedSales,
  getFilteredStoreCatalog,
  getPublicCategories,
  getPublicCategoryProductCounts,
} from "@/lib/catalog/store-catalog";
import { groupStoreProductsBySection } from "@/lib/game/store-sections";
import {
  normalizeStoreServiceFilter,
  type StoreServiceFilter,
} from "@/lib/game/presets";
import {
  buildAbsoluteUrlForBase,
  buildPublicSubpageMetadata,
  resolveRuntimeSiteBaseUrl,
  serializeJsonLd,
} from "@/lib/seo/site-url";
import { getSiteSettings } from "@/lib/settings/site-settings";
import type { ProductPublic } from "@/lib/supabase/types";
import {
  parseVolumeTiers,
  resolveEffectiveUnitPriceClient,
} from "@/lib/utils/credential-format";
import { DEFAULT_PAGE_SIZE } from "@/lib/utils/pagination";
import {
  getRemainingStockLimit,
  isFixedAutoProduct,
  isSafeProductImageUrl,
} from "@/lib/utils/product-media";

type RawSearchParams = Record<string, string | string[] | undefined>;

function resolveStoreItemSchemaAvailability(
  product: ProductPublic
):
  | "https://schema.org/InStock"
  | "https://schema.org/PreOrder"
  | "https://schema.org/OutOfStock" {
  const mode = product.product_mode ?? "paid_auto";
  const isMaint = (product.operational_status ?? "working") === "maintenance";
  if (isMaint || !product.is_on_sale) {
    return "https://schema.org/OutOfStock";
  }
  const fixedAuto = isFixedAutoProduct(product);
  const finiteLimit = getRemainingStockLimit(product);
  if (mode === "paid_auto") {
    if (fixedAuto) {
      return finiteLimit === null || finiteLimit >= 1
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock";
    }
    if (product.available_keys >= 1) {
      return "https://schema.org/InStock";
    }
    if (product.allow_preorder === true) {
      return "https://schema.org/PreOrder";
    }
    return "https://schema.org/OutOfStock";
  }
  return (finiteLimit === null || finiteLimit >= 1) &&
    product.in_stock !== false
    ? "https://schema.org/InStock"
    : "https://schema.org/OutOfStock";
}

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
  const [settings, baseUrl, params] = await Promise.all([
    getSiteSettings(),
    resolveRuntimeSiteBaseUrl(),
    searchParams,
  ]);

  const q = readSingleParam(params, "q");
  const categorySlug = readSingleParam(params, "category");
  const rawSort = readSingleParam(params, "sort");
  const inStockParam = readSingleParam(params, "in_stock");
  const rawMode = readSingleParam(params, "mode");
  const serviceType = normalizeStoreServiceFilter(
    readSingleParam(params, "service")
  );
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
      serviceType !== "all" ||
      minPrice ||
      maxPrice ||
      (Number.isFinite(pageNum) && pageNum > 1)
  );

  const publicCategories = categorySlug ? await getPublicCategories() : [];
  const matchedCategory = categorySlug
    ? publicCategories.find((c) => c.slug === categorySlug) ?? null
    : null;

  if (categorySlug && !matchedCategory) {
    return buildPublicSubpageMetadata({
      baseUrl,
      storeName: settings.store_name,
      ogImageUrl: settings.og_image_url,
      title: settings.storefront_content.store_title,
      description: settings.storefront_content.store_subtitle,
      pathname: "/store",
      noIndex: true,
    });
  }

  if (matchedCategory) {
    const catTitle = `${matchedCategory.name} — ${settings.storefront_content.store_title}`;
    const catDescription =
      matchedCategory.description?.trim() ||
      `Các sản phẩm ${matchedCategory.name} giao tự động và xử lý thủ công tại ${settings.store_name}.`;
    const canonicalCatPath = `/store?category=${encodeURIComponent(matchedCategory.slug)}`;

    return buildPublicSubpageMetadata({
      baseUrl,
      storeName: settings.store_name,
      ogImageUrl: settings.og_image_url,
      title: catTitle,
      description: catDescription,
      pathname: canonicalCatPath,
      noIndex: hasSecondaryFilters,
    });
  }

  return buildPublicSubpageMetadata({
    baseUrl,
    storeName: settings.store_name,
    ogImageUrl: settings.og_image_url,
    title: settings.storefront_content.store_title,
    description: settings.storefront_content.store_subtitle,
    pathname: "/store",
    noIndex: hasSecondaryFilters,
  });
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
    rawMode === "auto" ||
    rawMode === "manual" ||
    rawMode === "paid" ||
    rawMode === "free" ||
    rawMode === "service"
      ? rawMode
      : "all";
  const serviceType: StoreServiceFilter = normalizeStoreServiceFilter(
    readSingleParam(params, "service")
  );
  const minPrice = parsePriceParam(readSingleParam(params, "min_price"));
  const maxPrice = parsePriceParam(readSingleParam(params, "max_price"));
  const minPriceStr = minPrice !== null ? String(minPrice) : "";
  const maxPriceStr = maxPrice !== null ? String(maxPrice) : "";
  const pageParam = readSingleParam(params, "page");

  const [result, categoryCounts, baseUrl, recentSales] = await Promise.all([
    getFilteredStoreCatalog({
      q,
      categorySlug,
      sort,
      inStockOnly,
      mode,
      serviceType,
      minPrice,
      maxPrice,
      pageParam,
    }),
    getPublicCategoryProductCounts(),
    resolveRuntimeSiteBaseUrl(),
    getCachedRecentAnonymizedSales(8),
  ]);

  const hasCategoryCounts = Object.keys(categoryCounts).length > 0;
  const rawFilterCategories = result.categories
    .filter(
      (c) =>
        !hasCategoryCounts ||
        (categoryCounts[c.id] ?? 0) > 0 ||
        c.slug === categorySlug
    )
    .map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
    }));
  const filterCategories =
    rawFilterCategories.length > 1 ? rawFilterCategories : [];
  const categoryMap = new Map(result.categories.map((c) => [c.id, c.name]));
  const activeCategoryName = categorySlug
    ? result.categories.find((c) => c.slug === categorySlug)?.name ?? null
    : null;
  const activeServiceLabel =
    serviceType === "acc"
      ? "Bán Acc Game"
      : serviceType === "item"
        ? "Vật phẩm Ingame"
        : serviceType === "boosting"
          ? "Cày thuê Game"
          : null;
  const hasActiveFilters = Boolean(
    q ||
      categorySlug ||
      mode !== "all" ||
      serviceType !== "all" ||
      minPrice !== null ||
      maxPrice !== null ||
      inStockOnly
  );

  const breadcrumbBlock = (
    <div className={activeCategoryName || activeServiceLabel ? "" : "hidden sm:block"}>
      <BreadcrumbNav
        items={[
          { label: "Trang chủ", href: "/" },
          ...(activeCategoryName && activeServiceLabel
            ? [
                { label: "Cửa hàng", href: "/store" },
                {
                  label: activeCategoryName,
                  href: `/store?category=${encodeURIComponent(categorySlug)}`,
                },
                { label: activeServiceLabel },
              ]
            : activeCategoryName
              ? [
                  { label: "Cửa hàng", href: "/store" },
                  { label: activeCategoryName },
                ]
              : activeServiceLabel
                ? [
                    { label: "Cửa hàng", href: "/store" },
                    { label: activeServiceLabel },
                  ]
                : [{ label: "Cửa hàng" }]),
        ]}
        baseUrl={baseUrl}
        includeJsonLd
      />
    </div>
  );

  const activeFilterHelperText =
    serviceType === "acc"
      ? "Acc tự chọn theo mã #MS ảnh thật & Acc Random giao TK | MK tự động 24/7."
      : serviceType === "item"
        ? "Gift vật phẩm / Gamepass chỉ cần Username — không cần mật khẩu."
        : serviceType === "boosting"
          ? "Cày tay an toàn, theo dõi tiến độ trực tiếp và nhận ảnh bàn giao."
          : mode === "auto"
            ? "Giao tự động 24/7 ngay tại mục Đơn hàng."
            : mode === "manual" || mode === "service"
              ? "Xử lý thủ công theo thông tin bạn điền khi đặt."
              : null;

  const headerBlock = (
    <div className="space-y-0.5 px-0.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2.5">
          <h1
            title={storeSubtitle || undefined}
            className="text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
          >
            {storeTitle}
          </h1>
          {result.configured && !result.errorMessage && (
            <span className="rounded-full border border-slate-200/90 bg-white px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-slate-600 tabular-nums dark:border-[#272D3D] dark:bg-[#161B26] dark:text-slate-300 sm:text-[11px]">
              {result.totalCount} sản phẩm
            </span>
          )}
          {activeCategoryName && (
            <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--accent-text)] sm:text-[11px]">
              {activeCategoryName}
            </span>
          )}
          {activeServiceLabel && (
            <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-700 sm:text-[11px]">
              {activeServiceLabel}
            </span>
          )}
        </div>

        <div
          data-testid="store-mode-guide-bar"
          className="hidden items-center gap-3 text-[11px] font-medium text-slate-500 lg:flex"
        >
          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
            <Gift className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Robux &amp; Gamepass</span>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
          <span className="inline-flex items-center gap-1 text-[var(--accent-primary)]">
            <Swords className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Cày Thuê</span>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Random Acc 24/7</span>
          </span>
        </div>
      </div>
      {activeFilterHelperText && (
        <p className="hidden text-xs text-slate-500 sm:block">
          {activeFilterHelperText}
        </p>
      )}
    </div>
  );

  const collectionJsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: activeCategoryName ? `${activeCategoryName} — ${storeTitle}` : storeTitle,
    url: buildAbsoluteUrlForBase(
      baseUrl,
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
          const tiers = !isFree ? parseVolumeTiers(product.volume_tiers) : [];
          const tierPrices = tiers.map((t) => Math.min(effective, t.unit_price));
          const rawThumb = product.thumbnail_url?.trim() ?? "";
          const safeImageUrl = isSafeProductImageUrl(rawThumb)
            ? rawThumb.startsWith("/")
              ? buildAbsoluteUrlForBase(baseUrl, rawThumb)
              : rawThumb
            : buildAbsoluteUrlForBase(baseUrl, "/opengraph-image");
          const availabilityUrl = resolveStoreItemSchemaAvailability(product);
          const avgRatingNum = Number(product.avg_rating);

          return {
            "@type": "ListItem",
            position: index + 1,
            item: {
              "@type": "Product",
              name: product.name,
              description: product.short_description || product.name,
              url: buildAbsoluteUrlForBase(
                baseUrl,
                `/store/${encodeURIComponent(product.slug)}`
              ),
              image: safeImageUrl,
              ...(product.review_count > 0 &&
              Number.isFinite(avgRatingNum) &&
              avgRatingNum >= 1
                ? {
                    aggregateRating: {
                      "@type": "AggregateRating",
                      ratingValue: avgRatingNum,
                      reviewCount: product.review_count,
                      bestRating: 5,
                      worstRating: 1,
                    },
                  }
                : {}),
              offers:
                tiers.length > 0
                  ? {
                      "@type": "AggregateOffer",
                      priceCurrency: "VND",
                      lowPrice: Math.min(effective, ...tierPrices),
                      highPrice: Math.max(effective, ...tierPrices),
                      offerCount: 1 + tiers.length,
                      availability: availabilityUrl,
                    }
                  : {
                      "@type": "Offer",
                      priceCurrency: "VND",
                      price: effective,
                      availability: availabilityUrl,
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
        categories={[]}
        initialQuery={q}
        initialCategory={categorySlug}
        initialSort={sort}
        initialInStock={inStockOnly}
        initialMode={mode}
        initialServiceType={serviceType}
        initialMinPrice={minPriceStr}
        initialMaxPrice={maxPriceStr}
        totalCount={0}
      >
          <EmptyState
            icon={Store}
            title="Chưa có sản phẩm nào"
            description="Shop đang cập nhật thêm hàng mới. Bạn quay lại sau hoặc nhắn hỗ trợ nếu cần hỏi thêm nhé."
            actionLabel="Nhắn hỗ trợ"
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
          categories={filterCategories}
          initialQuery={q}
          initialCategory={categorySlug}
          initialSort={sort}
          initialInStock={inStockOnly}
          initialMode={mode}
          initialServiceType={serviceType}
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
          categories={filterCategories}
          initialQuery={q}
          initialCategory={categorySlug}
          initialSort={sort}
          initialInStock={inStockOnly}
          initialMode={mode}
          initialServiceType={serviceType}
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

  const useGroupedSections = sort !== "price_asc" && sort !== "price_desc";
  const presentSectionIds = useGroupedSections
    ? groupStoreProductsBySection(result.products).map((s) => s.meta.id)
    : [];

  return (
    <>
      {breadcrumbBlock}
      {headerBlock}
      {recentSales.length > 0 && (
        <RecentDeliveredFeed sales={recentSales} variant="compact_strip" />
      )}
      <nav
        aria-label="Công cụ chọn nhanh trực quan"
        data-testid="store-interactive-tools-strip"
        className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:gap-2 sm:overflow-visible sm:pb-0"
      >
        <Link
          href="/tien-ich"
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50/80 px-3 text-[11px] font-semibold text-[#1447E6] transition hover:border-[var(--accent-primary)] hover:bg-blue-100/70 dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-sky-200"
        >
          <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Tiện ích Roblox (Check Nick · GP · Trade)</span>
        </Link>
        <Link
          href="/tui-mu"
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50/80 px-3 text-[11px] font-semibold text-amber-800 transition hover:border-amber-400 hover:bg-amber-100/70 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200"
        >
          <Gift className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Xé Túi Mù 8 Túi (Demo)</span>
        </Link>
        <Link
          href="/store/bf-robux-120h-1000"
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50/80 px-3 text-[11px] font-semibold text-sky-800 transition hover:border-sky-400 hover:bg-sky-100/70 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-200"
        >
          <Radar className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Auto-Scan GP Robux 120h</span>
        </Link>
        <Link
          href="/proofs"
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/80 px-3 text-[11px] font-semibold text-emerald-800 transition hover:border-emerald-400 hover:bg-emerald-100/70 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200"
        >
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Bằng chứng &amp; Uy tín</span>
        </Link>
      </nav>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(collectionJsonLd),
        }}
      />
      <StoreFilterBar
        categories={filterCategories}
        initialQuery={q}
        initialCategory={categorySlug}
        initialSort={sort}
        initialInStock={inStockOnly}
        initialMode={mode}
        initialServiceType={serviceType}
        initialMinPrice={minPriceStr}
        initialMaxPrice={maxPriceStr}
        totalCount={result.totalCount}
        presentSectionIds={presentSectionIds}
      >
        {result.products.length === 0 ? (
          hasActiveFilters ? (
            <EmptyState
              icon={SearchX}
              title="Không có sản phẩm phù hợp"
              description="Thử thay đổi từ khóa, mã #MS, loại dịch vụ hoặc xóa bộ lọc đang chọn để xem thêm."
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
              groupedSections={useGroupedSections}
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
              service: serviceType !== "all" ? serviceType : undefined,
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
    <div className="mx-auto max-w-7xl space-y-2.5 px-2.5 py-2.5 sm:space-y-4 sm:px-6 sm:py-5">
      <Suspense
        fallback={
          <>
            <BreadcrumbNav
              items={[{ label: "Trang chủ", href: "/" }, { label: "Cửa hàng" }]}
              includeJsonLd={false}
            />
            <div className="vault-card commercial-grid-bg relative overflow-hidden rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.08))] bg-[var(--bg-secondary)] px-3.5 py-3.5 sm:px-6 sm:py-5">
              <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 sm:gap-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/12 sm:h-11 sm:w-11">
                    <Store className="h-4 w-4 text-[var(--accent-text)] sm:h-5 sm:w-5" aria-hidden="true" />
                  </div>
                  <div className="space-y-0.5">
                    <h1 className="text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
                      {store_title}
                    </h1>
                    {store_subtitle && (
                      <p className="text-[11px] leading-relaxed text-slate-500 sm:text-xs">{store_subtitle}</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
            <div className="min-h-[620px] space-y-4">
              <div className="vault-card h-24 animate-pulse rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.08))] bg-[var(--bg-secondary)]" />
              <div className="grid grid-cols-2 content-start gap-2.5 sm:gap-4 lg:grid-cols-3 lg:gap-5">
                {[0, 1, 2, 3, 4, 5].map((idx) => (
                  <div
                    key={idx}
                    className={`vault-card h-64 animate-pulse rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.08))] bg-[var(--bg-secondary)] sm:h-80 ${
                      idx >= 4 ? "hidden lg:block" : ""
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

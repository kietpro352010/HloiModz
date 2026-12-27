import { cacheLife, cacheTag, revalidateTag, updateTag } from "next/cache";
import { cache } from "react";
import { tryCreatePublicAnonClient } from "@/lib/supabase/public";
import type {
  Category,
  GameServiceType,
  OperationalStatus,
  ProductPublic,
  PublicHintCoupon,
  PublicTopUserRow,
  RecentAnonymizedSale,
} from "@/lib/supabase/types";
import {
  extractAccountCode,
  extractExplicitGameServiceType,
  normalizeStoreServiceFilter,
  resolveEffectiveGameServiceType,
  stripAccountCodePrefix,
  type StoreServiceFilter,
} from "@/lib/game/presets";
import { mergeLiveFeedWithNaturalActivity } from "@/lib/store/live-feed-fallback";
import {
  mergeHomeReviewsWithNaturalActivity,
  mergeProductReviewsWithNaturalActivity,
} from "@/lib/store/reviews-fallback";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";
import {
  getRemainingStockLimit,
  isFixedAutoProduct,
  isProductFiniteStockMode,
  parseProductGalleryUrls,
} from "@/lib/utils/product-media";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import {
  buildStoreSearchOrFilter,
  matchesVietnameseSearch,
  normalizeVietnameseText,
} from "@/lib/utils/store-search";

export const CATALOG_CACHE_TAG = "catalog";
export const CATALOG_LIST_TAG = "catalog:list";
export const CATALOG_SITEMAP_TAG = "catalog:sitemap";
export const CATALOG_RECENT_SALES_TAG = "catalog:recent-sales";

export function getProductCacheTag(slug: string): string {
  return `catalog:product:${slug.trim().toLowerCase()}`;
}

const COMMERCIAL_PRODUCT_MODES = [
  "paid_manual",
  "paid_auto",
  "service",
] as const;

const LEGACY_PRODUCT_CARD_SELECT =
  "id, category_id, name, slug, short_description, price, original_price, thumbnail_url, gallery_urls, badge_text, is_featured, is_visible, is_on_sale, is_demo, sort_order, sold_count, available_keys, in_stock, created_at, updated_at, avg_rating, review_count, product_mode, bypass_url" as const;

const PRODUCT_CARD_SELECT =
  "id, category_id, name, slug, short_description, price, effective_price, original_price, thumbnail_url, gallery_urls, badge_text, is_featured, is_visible, is_on_sale, is_demo, sort_order, sold_count, available_keys, in_stock, created_at, updated_at, avg_rating, review_count, product_mode, bypass_url, operational_status, version_label, download_visibility, public_download_url, warranty_label, pre_purchase_note, variant_group, variant_label, variant_sort_order, hide_from_store_grid, service_fields, sla_hours, sla_label, volume_tiers, allow_preorder, flash_sale_price, flash_sale_ends_at, low_stock_threshold, stock_limit, product_specs" as const;

type LegacyProductCardRow = Pick<
  ProductPublic,
  | "id"
  | "category_id"
  | "name"
  | "slug"
  | "short_description"
  | "price"
  | "original_price"
  | "thumbnail_url"
  | "gallery_urls"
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

type ProductCardRow = LegacyProductCardRow &
  Partial<
    Pick<
      ProductPublic,
      | "operational_status"
      | "version_label"
      | "download_visibility"
      | "public_download_url"
      | "warranty_label"
      | "pre_purchase_note"
      | "variant_group"
      | "variant_label"
      | "variant_sort_order"
      | "hide_from_store_grid"
      | "service_fields"
      | "sla_hours"
      | "sla_label"
      | "volume_tiers"
      | "allow_preorder"
      | "flash_sale_price"
      | "flash_sale_ends_at"
      | "low_stock_threshold"
      | "stock_limit"
      | "product_specs"
      | "effective_price"
    >
  >;

function isMissingColumnError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { code?: unknown; message?: unknown };
  if (record.code === "42703") return true;
  if (typeof record.message === "string") {
    return record.message.toLowerCase().includes("does not exist");
  }
  return false;
}

function buildProductSearchHaystack(row: {
  name?: string | null;
  slug?: string | null;
  short_description?: string | null;
  variant_label?: string | null;
  variant_group?: string | null;
  product_specs?: unknown;
}): string {
  const parts: string[] = [
    row.name ?? "",
    (row.slug ?? "").replace(/-/g, " "),
    row.slug ?? "",
    row.short_description ?? "",
    row.variant_label ?? "",
    (row.variant_group ?? "").replace(/-/g, " "),
  ];
  const specs =
    row.product_specs && typeof row.product_specs === "object"
      ? (row.product_specs as {
          account_code?: unknown;
          group_title?: unknown;
          custom_specs?: unknown;
        })
      : null;
  if (specs) {
    if (typeof specs.account_code === "string") parts.push(specs.account_code);
    if (typeof specs.group_title === "string") parts.push(specs.group_title);
    if (Array.isArray(specs.custom_specs)) {
      for (const item of specs.custom_specs) {
        if (item && typeof item === "object") {
          const rec = item as { label?: unknown; value?: unknown };
          if (typeof rec.label === "string") parts.push(rec.label);
          if (typeof rec.value === "string") parts.push(rec.value);
        }
      }
    }
  }
  return parts.join(" ");
}

function filterAndRankVietnameseCatalogMatches(
  rows: ProductPublic[],
  rawQuery: string
): ProductPublic[] {
  const strippedAccountQuery = stripAccountCodePrefix(rawQuery);
  const queryNorm = normalizeVietnameseText(rawQuery);
  const accNorm = normalizeVietnameseText(strippedAccountQuery || rawQuery);

  const matched = rows.filter((row) => {
    const haystack = buildProductSearchHaystack(row);
    if (matchesVietnameseSearch(haystack, rawQuery)) return true;
    if (strippedAccountQuery && strippedAccountQuery !== rawQuery) {
      const code = extractAccountCode(row);
      if (code && normalizeVietnameseText(code).includes(accNorm)) {
        return true;
      }
    }
    return false;
  });

  // Smart collapse: if a group's primary card matches the whole query via its group_title / variant_group,
  // avoid flooding dozens of sibling variants unless a child specifically matches something not in group_title.
  const primaryMatchedGroupMeta = new Map<string, string>();
  for (const row of matched) {
    const groupKey = row.variant_group?.trim();
    if (!groupKey || row.hide_from_store_grid) continue;
    const specs =
      row.product_specs && typeof row.product_specs === "object"
        ? (row.product_specs as { group_title?: unknown })
        : null;
    const groupTitle =
      typeof specs?.group_title === "string" ? specs.group_title : "";
    const primaryGroupHaystack = `${groupTitle} ${groupKey.replace(/-/g, " ")} ${row.short_description ?? ""}`;
    if (matchesVietnameseSearch(primaryGroupHaystack, rawQuery)) {
      primaryMatchedGroupMeta.set(
        groupKey,
        normalizeVietnameseText(primaryGroupHaystack)
      );
    }
  }

  const deduped = matched.filter((row) => {
    const groupKey = row.variant_group?.trim();
    if (!groupKey || !row.hide_from_store_grid) return true;
    const primaryHaystackNorm = primaryMatchedGroupMeta.get(groupKey);
    if (!primaryHaystackNorm) return true;
    // Keep child card ONLY if the query matches a distinctive token in the child's label/slug
    // that isn't already represented by the parent group's title (e.g. searching "CDK" or "Dragon")
    const labelNorm = normalizeVietnameseText(
      `${row.variant_label ?? ""} ${row.slug.replace(/-/g, " ")}`
    );
    return (
      queryNorm.length >= 2 &&
      labelNorm.includes(queryNorm) &&
      !primaryHaystackNorm.includes(queryNorm)
    );
  });

  const scoreRow = (row: ProductPublic): number => {
    const codeNorm = normalizeVietnameseText(extractAccountCode(row) ?? "");
    if (codeNorm && accNorm) {
      if (codeNorm === accNorm) return -4;
      if (codeNorm.startsWith(accNorm)) return -3;
      if (codeNorm.includes(accNorm)) return -2;
    }
    const specs =
      row.product_specs && typeof row.product_specs === "object"
        ? (row.product_specs as { group_title?: unknown })
        : null;
    const groupTitleNorm = normalizeVietnameseText(
      typeof specs?.group_title === "string" ? specs.group_title : ""
    );
    const nameNorm = normalizeVietnameseText(row.name);
    const labelNorm = normalizeVietnameseText(row.variant_label ?? "");
    if (labelNorm === queryNorm || nameNorm === queryNorm) return 0;
    if (groupTitleNorm && groupTitleNorm.includes(queryNorm) && !row.hide_from_store_grid) {
      return 1;
    }
    if (labelNorm.startsWith(queryNorm) || nameNorm.startsWith(queryNorm)) return 2;
    if (labelNorm.includes(queryNorm) || nameNorm.includes(queryNorm)) return 3;
    return 4;
  };

  return deduped.slice().sort((a, b) => scoreRow(a) - scoreRow(b));
}

function toCardProductPublic(row: ProductCardRow): ProductPublic {
  const finiteStock = getRemainingStockLimit({
    product_mode: row.product_mode,
    stock_limit: (row as { stock_limit?: number | null }).stock_limit ?? null,
    product_specs: row.product_specs,
  });
  const isFiniteMode = isProductFiniteStockMode(row);
  const availableKeys =
    isFiniteMode && finiteStock !== null
      ? finiteStock
      : row.available_keys;
  const inStock =
    isFiniteMode && finiteStock !== null
      ? (row.operational_status ?? "working") !== "maintenance" &&
        row.is_on_sale &&
        finiteStock > 0
      : row.in_stock;

  return {
    ...row,
    description: "",
    gallery_urls: parseProductGalleryUrls(row.gallery_urls, row.thumbnail_url, 8),
    available_keys: availableKeys,
    in_stock: inStock,
    free_instruction: "",
    free_direct_code: null,
    operational_status: row.operational_status ?? "working",
    version_label: row.version_label ?? "",
    download_visibility: row.download_visibility ?? "buyers_only",
    public_download_url: row.public_download_url ?? null,
    warranty_label: row.warranty_label ?? "",
    pre_purchase_note: row.pre_purchase_note ?? "",
    variant_group: row.variant_group ?? null,
    variant_label: row.variant_label ?? "",
    variant_sort_order: row.variant_sort_order ?? 0,
    hide_from_store_grid: row.hide_from_store_grid ?? false,
    service_fields: row.service_fields ?? [],
    sla_hours: row.sla_hours ?? null,
    sla_label: row.sla_label ?? "",
    volume_tiers: row.volume_tiers ?? [],
    allow_preorder: row.allow_preorder ?? false,
    flash_sale_price: row.flash_sale_price ?? null,
    flash_sale_ends_at: row.flash_sale_ends_at ?? null,
    low_stock_threshold: row.low_stock_threshold ?? 3,
    stock_limit: finiteStock,
    product_specs: row.product_specs ?? {},
    effective_price:
      typeof row.effective_price === "number" &&
      Number.isFinite(row.effective_price)
        ? row.effective_price
        : resolveEffectiveUnitPriceClient(row, 1).unitPrice,
  };
}

function filterDemoProductsWhenLiveExists<
  T extends { is_demo?: boolean | null },
>(items: T[]): T[] {
  if (items.some((item) => !item.is_demo)) {
    return items.filter((item) => !item.is_demo);
  }
  return items;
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
  isVerifiedBuyer: boolean;
}

export interface HomeCatalogSnapshot {
  configured: boolean;
  error: string | null;
  categories: Category[];
  categoryCounts: Record<string, number>;
  serviceTypeCounts: {
    acc: number;
    item: number;
    boosting: number;
  };
  featuredProducts: ProductPublic[];
  newestProducts: ProductPublic[];
  trendingProducts: ProductPublic[];
  topUsers: PublicTopUserRow[];
  recentSales: RecentAnonymizedSale[];
  freeProducts: ProductPublic[];
  recentReviews: HomeRecentReview[];
  totalProductsCount: number;
  snapshotAtMs: number;
}

export type StorePricingFilterMode =
  | "all"
  | "auto"
  | "manual"
  | "paid"
  | "service"
  | "free";

export interface StoreCatalogFilterInput {
  q: string;
  categorySlug: string;
  sort: string;
  inStockOnly: boolean;
  mode?: StorePricingFilterMode;
  serviceType?: StoreServiceFilter;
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
  isVerifiedBuyer: boolean;
}

export interface ProductVariantSibling {
  id: string;
  name: string;
  slug: string;
  short_description?: string | null;
  description?: string | null;
  badge_text?: string | null;
  price: number;
  original_price: number | null;
  product_mode: ProductPublic["product_mode"];
  operational_status: OperationalStatus;
  is_on_sale?: boolean;
  is_demo?: boolean;
  sold_count?: number;
  avg_rating?: number;
  review_count?: number;
  available_keys: number;
  in_stock: boolean;
  variant_label: string;
  variant_sort_order: number;
  flash_sale_price?: number | null;
  flash_sale_ends_at?: string | null;
  allow_preorder?: boolean;
  thumbnail_url?: string | null;
  gallery_urls?: ProductPublic["gallery_urls"];
  warranty_label?: string | null;
  pre_purchase_note?: string | null;
  public_download_url?: string | null;
  bypass_url?: string | null;
  free_instruction?: string | null;
  sla_hours?: number | null;
  sla_label?: string | null;
  service_fields?: ProductPublic["service_fields"];
  volume_tiers?: ProductPublic["volume_tiers"];
  stock_limit?: number | null;
  product_specs?: ProductPublic["product_specs"];
}

export interface ProductDetailSnapshot {
  configured: boolean;
  error: string | null;
  product: ProductPublic | null;
  category: { name: string; slug: string } | null;
  reviews: ProductDetailReview[];
  relatedProducts: ProductPublic[];
  variantSiblings: ProductVariantSibling[];
  publicCoupons: PublicHintCoupon[];
}

export interface StoreStatusSnapshot {
  configured: boolean;
  error: string | null;
  categories: Category[];
  products: ProductPublic[];
  stats: {
    total: number;
    working: number;
    updating: number;
    maintenance: number;
    free: number;
  };
}

export interface QuickSearchProductItem {
  id: string;
  name: string;
  slug: string;
  price: number;
  product_mode: ProductPublic["product_mode"];
  operational_status?: OperationalStatus;
  is_on_sale: boolean;
  available_keys: number;
  in_stock?: boolean;
  is_fixed_auto?: boolean;
  badge_text: string | null;
  account_code?: string | null;
  game_service_type?: GameServiceType | null;
  flash_sale_price?: number | null;
  flash_sale_ends_at?: string | null;
  allow_preorder?: boolean;
}

function getAnonSupabase() {
  return tryCreatePublicAnonClient();
}

const LIVE_COMMERCIAL_CACHE_TTL_MS = 60_000;
let liveCommercialMemo: { value: boolean; expiresAtMs: number } | null = null;

async function hasLiveCommercialCatalog(
  supabase: NonNullable<ReturnType<typeof getAnonSupabase>>
): Promise<boolean> {
  const nowMs = Date.now();
  if (
    process.env.NODE_ENV !== "test" &&
    liveCommercialMemo &&
    nowMs < liveCommercialMemo.expiresAtMs
  ) {
    return liveCommercialMemo.value;
  }

  try {
    const probe = await supabase
      .from("products_public")
      .select("id, is_demo")
      .eq("is_visible", true)
      .eq("is_demo", false)
      .in("product_mode", [...COMMERCIAL_PRODUCT_MODES])
      .limit(1);
    if (probe.error) {
      return false;
    }
    const result =
      Array.isArray(probe.data) &&
      probe.data.some((row) => !Boolean(row?.is_demo));
    liveCommercialMemo = {
      value: result,
      expiresAtMs: nowMs + LIVE_COMMERCIAL_CACHE_TTL_MS,
    };
    return result;
  } catch {
    return false;
  }
}

export function expireCatalogTag(tag: string): void {
  try {
    updateTag(tag);
  } catch {
    try {
      revalidateTag(tag, { expire: 0 });
    } catch {
      // Safe fallback outside Next.js Request/Action AsyncStorage (e.g. unit tests)
    }
  }
}

export function invalidateCatalogCache(): void {
  liveCommercialMemo = null;
  expireCatalogTag(CATALOG_CACHE_TAG);
  expireCatalogTag(CATALOG_LIST_TAG);
  expireCatalogTag(CATALOG_SITEMAP_TAG);
  expireCatalogTag(CATALOG_RECENT_SALES_TAG);
}

export function invalidateProductCatalogCache(
  slugs?: readonly string[]
): void {
  liveCommercialMemo = null;
  const cleanedSlugs = (slugs ?? [])
    .map((rawSlug) => rawSlug.trim().toLowerCase())
    .filter((s) => s.length > 0);

  expireCatalogTag(CATALOG_CACHE_TAG);
  expireCatalogTag(CATALOG_LIST_TAG);
  expireCatalogTag(CATALOG_SITEMAP_TAG);
  expireCatalogTag(CATALOG_RECENT_SALES_TAG);

  for (const clean of cleanedSlugs) {
    expireCatalogTag(getProductCacheTag(clean));
  }
}

async function getPublicCategoriesCached(): Promise<Category[]> {
  "use cache";
  cacheTag(CATALOG_CACHE_TAG, CATALOG_SITEMAP_TAG);
  cacheLife("days");

  const supabase = getAnonSupabase();
  if (!supabase) {
    return [];
  }

  try {
    const { data, error } = await supabase
      .from("categories")
      .select("*")
      .eq("is_visible", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (error || !Array.isArray(data)) {
      return [];
    }

    return data;
  } catch {
    return [];
  }
}

const getPublicCategoriesDeduped = cache(getPublicCategoriesCached);

export async function getPublicCategories(): Promise<Category[]> {
  return getPublicCategoriesDeduped();
}

export async function getPublicCategoryProductCounts(): Promise<
  Record<string, number>
> {
  "use cache";
  cacheTag(CATALOG_CACHE_TAG, CATALOG_LIST_TAG);
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });

  const supabase = getAnonSupabase();
  if (!supabase || typeof supabase.rpc !== "function") {
    return {};
  }

  try {
    const res = await supabase.rpc("get_store_hub_counts");
    if (res.error || !res.data || typeof res.data !== "object") {
      return {};
    }
    const payload = res.data as {
      category_counts?: Record<string, unknown>;
    };
    const out: Record<string, number> = {};
    if (payload.category_counts && typeof payload.category_counts === "object") {
      for (const [k, v] of Object.entries(payload.category_counts)) {
        const n = Number(v);
        if (Number.isFinite(n) && n > 0) out[k] = n;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function getHomeCatalogSnapshot(): Promise<HomeCatalogSnapshot> {
  "use cache";
  cacheTag(CATALOG_CACHE_TAG, CATALOG_LIST_TAG, CATALOG_RECENT_SALES_TAG);
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });

  const snapshotAtMs = Date.now();
  const supabase = getAnonSupabase();
  if (!supabase) {
    return {
      configured: false,
      error: null,
      categories: [],
      categoryCounts: {},
      serviceTypeCounts: { acc: 0, item: 0, boosting: 0 },
      featuredProducts: [],
      newestProducts: [],
      trendingProducts: [],
      topUsers: [],
      recentSales: [],
      freeProducts: [],
      recentReviews: [],
      totalProductsCount: 0,
      snapshotAtMs,
    };
  }

  try {
    const fetchProductSets = async (useLegacySchema: boolean) => {
      if (useLegacySchema) {
        return Promise.all([
          supabase
            .from("products_public")
            .select(LEGACY_PRODUCT_CARD_SELECT)
            .eq("is_visible", true)
            .in("product_mode", [...COMMERCIAL_PRODUCT_MODES])
            .order("is_demo", { ascending: true })
            .order("is_featured", { ascending: false })
            .order("sort_order", { ascending: true })
            .order("created_at", { ascending: false })
            .limit(12),
          supabase
            .from("products_public")
            .select(LEGACY_PRODUCT_CARD_SELECT)
            .eq("is_visible", true)
            .in("product_mode", [...COMMERCIAL_PRODUCT_MODES])
            .order("is_demo", { ascending: true })
            .order("created_at", { ascending: false })
            .limit(12),
          supabase
            .from("products_public")
            .select("id", { count: "exact", head: true })
            .eq("is_visible", true)
            .in("product_mode", [...COMMERCIAL_PRODUCT_MODES]),
          supabase
            .from("products_public")
            .select(LEGACY_PRODUCT_CARD_SELECT)
            .eq("is_visible", true)
            .in("product_mode", [...COMMERCIAL_PRODUCT_MODES])
            .order("is_demo", { ascending: true })
            .order("sold_count", { ascending: false })
            .order("is_featured", { ascending: false })
            .order("created_at", { ascending: false })
            .limit(6),
          Promise.resolve({ count: null as number | null, error: null }),
        ]);
      }

      return Promise.all([
        supabase
          .from("products_public")
          .select(PRODUCT_CARD_SELECT)
          .eq("is_visible", true)
          .eq("hide_from_store_grid", false)
          .in("product_mode", [...COMMERCIAL_PRODUCT_MODES])
          .order("is_demo", { ascending: true })
          .order("is_featured", { ascending: false })
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: false })
          .limit(12),
        supabase
          .from("products_public")
          .select(PRODUCT_CARD_SELECT)
          .eq("is_visible", true)
          .eq("hide_from_store_grid", false)
          .in("product_mode", [...COMMERCIAL_PRODUCT_MODES])
          .order("is_demo", { ascending: true })
          .order("created_at", { ascending: false })
          .limit(12),
        supabase
          .from("products_public")
          .select("id", { count: "exact", head: true })
          .eq("is_visible", true)
          .eq("hide_from_store_grid", false)
          .in("product_mode", [...COMMERCIAL_PRODUCT_MODES]),
        supabase
          .from("products_public")
          .select(PRODUCT_CARD_SELECT)
          .eq("is_visible", true)
          .eq("hide_from_store_grid", false)
          .in("product_mode", [...COMMERCIAL_PRODUCT_MODES])
          .order("is_demo", { ascending: true })
          .order("sold_count", { ascending: false })
          .order("is_featured", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(6),
        supabase
          .from("products_public")
          .select("id", { count: "exact", head: true })
          .eq("is_visible", true)
          .eq("hide_from_store_grid", false)
          .eq("is_demo", false)
          .in("product_mode", [...COMMERCIAL_PRODUCT_MODES]),
      ]);
    };

    const [
      categoriesRes,
      initialProductSets,
      reviewsRes,
      topUsersRes,
      recentSalesRes,
      hubCountsRpcRes,
    ] = await Promise.all([
      supabase
        .from("categories")
        .select("*")
        .eq("is_visible", true)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      fetchProductSets(false),
      supabase
        .from("reviews")
        .select("id, product_id, rating, comment, created_at, user_id, order_id, reviewer_name")
        .eq("is_visible", true)
        .order("created_at", { ascending: false })
        .limit(6),
      (async () => {
        try {
          if (typeof supabase.rpc !== "function") {
            return { data: [] as PublicTopUserRow[], error: null };
          }
          return await supabase.rpc("get_public_top_users", { p_limit: 6 });
        } catch {
          return { data: [] as PublicTopUserRow[], error: null };
        }
      })(),
      (async () => {
        try {
          if (typeof supabase.rpc !== "function") {
            return { data: [] as RecentAnonymizedSale[], error: null };
          }
          return await supabase.rpc("get_recent_anonymized_sales", {
            p_limit: 6,
          });
        } catch {
          return { data: [] as RecentAnonymizedSale[], error: null };
        }
      })(),
      (async () => {
        try {
          if (typeof supabase.rpc !== "function") {
            return { data: null, error: new Error("rpc_unavailable") };
          }
          return await supabase.rpc("get_store_hub_counts");
        } catch (err) {
          return { data: null, error: err };
        }
      })(),
    ]);

    let [featuredRes, newestRes, countRes, trendingRes, nonDemoCountRes] =
      initialProductSets;
    const liveCommercialExists = (nonDemoCountRes.count ?? 0) > 0;

    if (
      (featuredRes.error && isMissingColumnError(featuredRes.error)) ||
      (newestRes.error && isMissingColumnError(newestRes.error)) ||
      (trendingRes.error && isMissingColumnError(trendingRes.error))
    ) {
      [featuredRes, newestRes, countRes, trendingRes, nonDemoCountRes] =
        await fetchProductSets(true);
    }

    if (categoriesRes.error || featuredRes.error) {
      return {
        configured: true,
        error: "Không thể tải danh sách sản phẩm nổi bật từ cơ sở dữ liệu.",
        categories: [],
        categoryCounts: {},
        serviceTypeCounts: { acc: 0, item: 0, boosting: 0 },
        featuredProducts: [],
        newestProducts: [],
        trendingProducts: [],
        topUsers: [],
        recentSales: [],
        freeProducts: [],
        recentReviews: [],
        totalProductsCount: 0,
        snapshotAtMs,
      };
    }

    const rawFeaturedProducts = (
      (featuredRes.data ?? []) as ProductCardRow[]
    ).map(toCardProductPublic);
    const rawNewestProducts = ((newestRes.data ?? []) as ProductCardRow[]).map(
      toCardProductPublic
    );
    const rawTrending =
      !trendingRes?.error && Array.isArray(trendingRes?.data)
        ? (trendingRes.data as ProductCardRow[]).map(toCardProductPublic)
        : [];
    const hasLiveHomeProduct =
      liveCommercialExists ||
      [...rawFeaturedProducts, ...rawNewestProducts, ...rawTrending].some(
        (p) => !p.is_demo
      );
    const demoDroppedInFeatured = hasLiveHomeProduct
      ? rawFeaturedProducts.filter((p) => Boolean(p.is_demo)).length
      : 0;
    const featuredProducts = hasLiveHomeProduct
      ? rawFeaturedProducts.filter((p) => !p.is_demo)
      : rawFeaturedProducts;
    const newestProducts = hasLiveHomeProduct
      ? rawNewestProducts.filter((p) => !p.is_demo)
      : rawNewestProducts;
    const freeProducts: ProductPublic[] = [];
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

    const realRecentReviews: HomeRecentReview[] = rawReviews
      .filter((r) => productMetaById.has(r.product_id))
      .map((r) => {
        const meta = productMetaById.get(r.product_id)!;
        const customLabel =
          typeof r.reviewer_name === "string" ? r.reviewer_name.trim() : "";
        return {
          id: r.id,
          product_id: r.product_id,
          product_name: meta.name,
          product_slug: meta.slug,
          rating: r.rating,
          comment: r.comment,
          created_at: r.created_at,
          reviewerLabel:
            customLabel ||
            (r.user_id
              ? `Thành viên #${r.user_id.slice(0, 6).toUpperCase()}`
              : "Khách ghé thăm"),
          isVerifiedBuyer: Boolean(r.order_id),
        };
      });
    const recentReviews = mergeHomeReviewsWithNaturalActivity(
      realRecentReviews,
      6,
      snapshotAtMs
    );

    const filteredRawTrending = hasLiveHomeProduct
      ? rawTrending.filter((p) => !p.is_demo)
      : rawTrending;
    const fallbackTrending = Array.from(
      new Map([...featuredProducts, ...newestProducts].map((p) => [p.id, p])).values()
    )
      .sort((a, b) => {
        if (Boolean(a.is_demo) !== Boolean(b.is_demo)) {
          return Number(Boolean(a.is_demo)) - Number(Boolean(b.is_demo));
        }
        const diffSold = (b.sold_count ?? 0) - (a.sold_count ?? 0);
        if (diffSold !== 0) return diffSold;
        return Number(b.is_featured) - Number(a.is_featured);
      })
      .slice(0, 6);
    const trendingProducts =
      filteredRawTrending.length > 0 ? filteredRawTrending : fallbackTrending;
    const topUsers =
      !topUsersRes?.error && Array.isArray(topUsersRes?.data)
        ? (topUsersRes.data as PublicTopUserRow[])
        : [];
    const rawRecentSales =
      !recentSalesRes?.error && Array.isArray(recentSalesRes?.data)
        ? (recentSalesRes.data as RecentAnonymizedSale[])
        : [];
    const recentSales = mergeLiveFeedWithNaturalActivity(
      rawRecentSales,
      9,
      snapshotAtMs
    );

    let categoryCounts: Record<string, number> = {};
    let serviceTypeCounts = { acc: 0, item: 0, boosting: 0 };
    let rpcTotalProductsCount: number | null = null;

    const parsedRpcHub =
      !hubCountsRpcRes?.error &&
      hubCountsRpcRes?.data &&
      typeof hubCountsRpcRes.data === "object" &&
      !Array.isArray(hubCountsRpcRes.data)
        ? (hubCountsRpcRes.data as {
            total_products?: unknown;
            category_counts?: unknown;
            service_type_counts?: unknown;
          })
        : null;

    if (
      parsedRpcHub &&
      typeof parsedRpcHub.total_products === "number" &&
      parsedRpcHub.category_counts &&
      typeof parsedRpcHub.category_counts === "object" &&
      !Array.isArray(parsedRpcHub.category_counts) &&
      parsedRpcHub.service_type_counts &&
      typeof parsedRpcHub.service_type_counts === "object" &&
      !Array.isArray(parsedRpcHub.service_type_counts)
    ) {
      rpcTotalProductsCount = Math.max(0, Math.floor(parsedRpcHub.total_products));
      const rawCatCounts = parsedRpcHub.category_counts as Record<string, unknown>;
      for (const [k, v] of Object.entries(rawCatCounts)) {
        const n = Number(v);
        if (Number.isFinite(n) && n > 0) {
          categoryCounts[k] = Math.floor(n);
        }
      }
      const rawSvcCounts = parsedRpcHub.service_type_counts as Record<string, unknown>;
      serviceTypeCounts = {
        acc: Math.max(0, Math.floor(Number(rawSvcCounts.acc ?? 0) || 0)),
        item: Math.max(0, Math.floor(Number(rawSvcCounts.item ?? 0) || 0)),
        boosting: Math.max(0, Math.floor(Number(rawSvcCounts.boosting ?? 0) || 0)),
      };
    } else {
      // Zero-downtime fallback before migration 0036 is applied on a database
      let fallbackHubRows: Array<{
        category_id: string | null;
        product_mode?: string | null;
        product_specs?: unknown;
        is_demo?: boolean | null;
      }> | null = null;
      try {
        const fallbackRes = await supabase
          .from("products_public")
          .select("category_id, product_mode, product_specs, is_demo")
          .eq("is_visible", true)
          .eq("hide_from_store_grid", false)
          .in("product_mode", [...COMMERCIAL_PRODUCT_MODES])
          .limit(500);
        if (!fallbackRes.error && Array.isArray(fallbackRes.data)) {
          fallbackHubRows = fallbackRes.data as Array<{
            category_id: string | null;
            product_mode?: string | null;
            product_specs?: unknown;
            is_demo?: boolean | null;
          }>;
        }
      } catch {
        fallbackHubRows = null;
      }

      const rawHubRows =
        fallbackHubRows ??
        Array.from(
          new Map(
            [...featuredProducts, ...newestProducts, ...trendingProducts].map(
              (p) => [p.id, p]
            )
          ).values()
        );
      const effectiveHubRows = hasLiveHomeProduct
        ? rawHubRows.filter((row) => !row.is_demo)
        : rawHubRows;
      categoryCounts = {};
      serviceTypeCounts = { acc: 0, item: 0, boosting: 0 };
      for (const row of effectiveHubRows) {
        if (row.category_id) {
          categoryCounts[row.category_id] =
            (categoryCounts[row.category_id] ?? 0) + 1;
        }
        const svcType = resolveEffectiveGameServiceType(row);
        if (svcType === "account" || svcType === "account_random") {
          serviceTypeCounts.acc += 1;
        } else if (svcType === "item") {
          serviceTypeCounts.item += 1;
        } else if (svcType === "boosting") {
          serviceTypeCounts.boosting += 1;
        }
      }
    }

    const rawTotalCount = countRes.count ?? featuredProducts.length;
    const totalProductsCount =
      rpcTotalProductsCount !== null
        ? rpcTotalProductsCount
        : hasLiveHomeProduct &&
            !nonDemoCountRes?.error &&
            typeof nonDemoCountRes?.count === "number"
          ? nonDemoCountRes.count
          : hasLiveHomeProduct &&
              countRes.count !== null &&
              demoDroppedInFeatured > 0
            ? Math.max(featuredProducts.length, rawTotalCount - demoDroppedInFeatured)
            : rawTotalCount;

    return {
      configured: true,
      error: null,
      categories: categoriesRes.data ?? [],
      categoryCounts,
      serviceTypeCounts,
      featuredProducts,
      newestProducts,
      trendingProducts,
      topUsers,
      recentSales,
      freeProducts,
      recentReviews,
      totalProductsCount,
      snapshotAtMs,
    };
  } catch {
    return {
      configured: true,
      error: "Kết nối tới máy chủ dữ liệu thất bại.",
      categories: [],
      categoryCounts: {},
      serviceTypeCounts: { acc: 0, item: 0, boosting: 0 },
      featuredProducts: [],
      newestProducts: [],
      trendingProducts: [],
      topUsers: [],
      recentSales: [],
      freeProducts: [],
      recentReviews: [],
      totalProductsCount: 0,
      snapshotAtMs,
    };
  }
}

const ALLOWED_STORE_SORTS = new Set([
  "featured",
  "price_asc",
  "price_desc",
  "newest",
  "best_selling",
]);

function normalizeStoreCatalogFilterInput(
  filters: StoreCatalogFilterInput
): StoreCatalogFilterInput {
  const q = (filters.q ?? "").trim().toLowerCase().slice(0, 120);
  const categorySlug = (filters.categorySlug ?? "")
    .trim()
    .toLowerCase()
    .slice(0, 120);
  const rawSort = (filters.sort ?? "").trim().toLowerCase();
  const sort = ALLOWED_STORE_SORTS.has(rawSort) ? rawSort : "featured";
  const inStockOnly = Boolean(filters.inStockOnly);
  const mode: StorePricingFilterMode =
    filters.mode === "auto" ||
    filters.mode === "manual" ||
    filters.mode === "paid" ||
    filters.mode === "service" ||
    filters.mode === "free"
      ? filters.mode
      : "all";
  const serviceType: StoreServiceFilter = normalizeStoreServiceFilter(
    filters.serviceType
  );

  let minPrice =
    typeof filters.minPrice === "number" &&
    Number.isFinite(filters.minPrice) &&
    filters.minPrice >= 0
      ? Math.min(1_000_000_000, Math.floor(filters.minPrice))
      : null;
  let maxPrice =
    typeof filters.maxPrice === "number" &&
    Number.isFinite(filters.maxPrice) &&
    filters.maxPrice >= 0
      ? Math.min(1_000_000_000, Math.floor(filters.maxPrice))
      : null;
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    [minPrice, maxPrice] = [maxPrice, minPrice];
  }

  const parsedPageNum = Number.parseInt(filters.pageParam || "1", 10);
  const pageParam = String(
    Number.isFinite(parsedPageNum) && parsedPageNum > 0
      ? Math.min(500, parsedPageNum)
      : 1
  );

  return {
    q,
    categorySlug,
    sort,
    inStockOnly,
    mode,
    serviceType,
    minPrice,
    maxPrice,
    pageParam,
  };
}

export async function getFilteredStoreCatalog(
  filters: StoreCatalogFilterInput
): Promise<FilteredStoreCatalogResult> {
  const normalized = normalizeStoreCatalogFilterInput(filters);
  const isHighCardinalityFilter =
    normalized.q !== "" ||
    normalized.minPrice !== null ||
    normalized.maxPrice !== null ||
    Number(normalized.pageParam) > 5;
  if (isHighCardinalityFilter) {
    return queryFilteredStoreCatalog(normalized);
  }
  return getFilteredStoreCatalogCached(normalized);
}

async function getFilteredStoreCatalogCached(
  filters: StoreCatalogFilterInput
): Promise<FilteredStoreCatalogResult> {
  "use cache";
  cacheTag(CATALOG_CACHE_TAG, CATALOG_LIST_TAG);
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  return queryFilteredStoreCatalog(filters);
}

async function queryFilteredStoreCatalog(
  filters: StoreCatalogFilterInput
): Promise<FilteredStoreCatalogResult> {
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
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    const excludeDemo = await hasLiveCommercialCatalog(supabase);

    const parsedPageNum = Number.parseInt(filters.pageParam || "1", 10);
    const safePageParam = String(
      Number.isFinite(parsedPageNum) && parsedPageNum > 0
        ? Math.min(500, parsedPageNum)
        : 1
    );

    let effectiveMinPrice =
      typeof filters.minPrice === "number" &&
      Number.isFinite(filters.minPrice) &&
      filters.minPrice >= 0
        ? Math.floor(filters.minPrice)
        : null;
    let effectiveMaxPrice =
      typeof filters.maxPrice === "number" &&
      Number.isFinite(filters.maxPrice) &&
      filters.maxPrice >= 0
        ? Math.floor(filters.maxPrice)
        : null;
    if (
      effectiveMinPrice !== null &&
      effectiveMaxPrice !== null &&
      effectiveMinPrice > effectiveMaxPrice
    ) {
      [effectiveMinPrice, effectiveMaxPrice] = [
        effectiveMaxPrice,
        effectiveMinPrice,
      ];
    }

    const paginationInitial = getPaginationRange(
      safePageParam,
      DEFAULT_PAGE_SIZE
    );

    const hasTextQuery = filters.q.trim().length > 0;
    const includeVariantChildren =
      hasTextQuery ||
      effectiveMinPrice !== null ||
      effectiveMaxPrice !== null;

    const buildFilteredQuery = (
      includeCount: boolean,
      matchedCategory?: Category,
      useLegacySchema = false
    ) => {
      const priceCol = useLegacySchema ? "price" : "effective_price";
      let query = useLegacySchema
        ? supabase
            .from("products_public")
            .select(
              LEGACY_PRODUCT_CARD_SELECT,
              includeCount ? { count: "exact" } : undefined
            )
            .eq("is_visible", true)
        : supabase
            .from("products_public")
            .select(
              PRODUCT_CARD_SELECT,
              includeCount ? { count: "exact" } : undefined
            )
            .eq("is_visible", true);
      if (!useLegacySchema && !includeVariantChildren) {
        query = query.eq("hide_from_store_grid", false);
      }
      if (excludeDemo && !useLegacySchema) {
        query = query.eq("is_demo", false);
      }
      if (matchedCategory) {
        query = query.eq("category_id", matchedCategory.id);
      }
      if (filters.inStockOnly) {
        query = query.eq("in_stock", true);
      }
      if (filters.mode === "auto") {
        query = query.eq("product_mode", "paid_auto");
      } else if (filters.mode === "manual") {
        query = query.in("product_mode", ["paid_manual", "service"]);
      } else if (filters.mode === "paid") {
        query = query.in("product_mode", ["paid_manual", "paid_auto"]);
      } else if (filters.mode === "service") {
        query = query.eq("product_mode", "service");
      } else if (filters.mode === "free") {
        query = query.in("product_mode", ["free_link", "free_direct"]);
      } else {
        query = query.in("product_mode", [...COMMERCIAL_PRODUCT_MODES]);
      }

      if (filters.serviceType && filters.serviceType !== "all") {
        if (useLegacySchema) {
          if (filters.serviceType === "acc") {
            query = query.eq("product_mode", "paid_auto");
          } else if (filters.serviceType === "item") {
            query = query.eq("product_mode", "paid_manual");
          } else if (filters.serviceType === "boosting") {
            query = query.eq("product_mode", "service");
          }
        } else if (filters.serviceType === "acc") {
          query = query.or(
            "product_specs->>game_service_type.eq.account,product_specs->>game_service_type.eq.account_random,and(product_specs->>game_service_type.is.null,product_mode.eq.paid_auto)"
          );
        } else if (filters.serviceType === "item") {
          query = query.or(
            "product_specs->>game_service_type.eq.item,and(product_specs->>game_service_type.is.null,product_mode.eq.paid_manual)"
          );
        } else if (filters.serviceType === "boosting") {
          query = query.or(
            "product_specs->>game_service_type.eq.boosting,and(product_specs->>game_service_type.is.null,product_mode.eq.service)"
          );
        }
      }

      if (effectiveMinPrice !== null) {
        query = query.gte(priceCol, effectiveMinPrice);
      }
      if (effectiveMaxPrice !== null) {
        query = query.lte(priceCol, effectiveMaxPrice);
      }

      switch (filters.sort) {
        case "price_asc":
          return query
            .order("is_demo", { ascending: true })
            .order(priceCol, { ascending: true });
        case "price_desc":
          return query
            .order("is_demo", { ascending: true })
            .order(priceCol, { ascending: false });
        case "newest":
          return query
            .order("is_demo", { ascending: true })
            .order("created_at", { ascending: false });
        case "best_selling":
          return query
            .order("is_demo", { ascending: true })
            .order("sold_count", { ascending: false })
            .order("created_at", { ascending: false });
        case "featured":
        default:
          return query
            .order("is_demo", { ascending: true })
            .order("is_featured", { ascending: false })
            .order("sort_order", { ascending: true })
            .order("created_at", { ascending: false });
      }
    };

    const queryRangeFrom = hasTextQuery ? 0 : paginationInitial.from;
    const queryRangeTo = hasTextQuery ? 499 : paginationInitial.to;

    let categories: Category[] = [];
    let matchedCategory: Category | undefined;
    let rows: ProductCardRow[] | null = null;
    let count: number | null = null;
    let error: unknown = null;
    let usedLegacySchema = false;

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

      let listRes = await buildFilteredQuery(
        !hasTextQuery,
        matchedCategory,
        false
      ).range(queryRangeFrom, queryRangeTo);
      if (listRes.error && isMissingColumnError(listRes.error)) {
        usedLegacySchema = true;
        listRes = await buildFilteredQuery(
          !hasTextQuery,
          matchedCategory,
          true
        ).range(queryRangeFrom, queryRangeTo);
      }
      rows = (listRes.data as ProductCardRow[] | null) ?? null;
      count = listRes.count;
      error = listRes.error;
    } else {
      const [catRes, listResInitial] = await Promise.all([
        categoriesPromise,
        buildFilteredQuery(!hasTextQuery, undefined, false).range(
          queryRangeFrom,
          queryRangeTo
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

      let listRes = listResInitial;
      if (listRes.error && isMissingColumnError(listRes.error)) {
        usedLegacySchema = true;
        listRes = await buildFilteredQuery(!hasTextQuery, undefined, true).range(
          queryRangeFrom,
          queryRangeTo
        );
      }

      categories = catRes.data ?? [];
      rows = (listRes.data as ProductCardRow[] | null) ?? null;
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

    if (hasTextQuery) {
      const allCandidateProducts: ProductPublic[] = (rows ?? []).map(
        toCardProductPublic
      );
      const nonDemoCandidates = excludeDemo
        ? allCandidateProducts.filter((item) => !item.is_demo)
        : filterDemoProductsWhenLiveExists(allCandidateProducts);
      const matchedProducts = filterAndRankVietnameseCatalogMatches(
        nonDemoCandidates,
        filters.q
      );
      const totalCount = matchedProducts.length;
      const clamped = getPaginationRange(
        safePageParam,
        DEFAULT_PAGE_SIZE,
        totalCount
      );
      return {
        configured: true,
        errorTitle: null,
        errorMessage: null,
        notFoundCategory: false,
        categories,
        products: matchedProducts.slice(clamped.from, clamped.to + 1),
        totalCount,
        page: clamped.page,
        totalPages: clamped.totalPages ?? 1,
      };
    }

    const rawTotalCount = count ?? 0;
    const clampedInitial = getPaginationRange(
      safePageParam,
      DEFAULT_PAGE_SIZE,
      rawTotalCount
    );
    let rawProducts: ProductPublic[] = (rows ?? []).map(toCardProductPublic);

    if (
      rawTotalCount > 0 &&
      clampedInitial.page !== paginationInitial.page &&
      rawProducts.length === 0
    ) {
      const { data: clampedRows } = await buildFilteredQuery(
        false,
        matchedCategory,
        usedLegacySchema
      ).range(clampedInitial.from, clampedInitial.to);
      rawProducts = ((clampedRows ?? []) as ProductCardRow[]).map(
        toCardProductPublic
      );
    }

    const products = excludeDemo
      ? rawProducts.filter((item) => !item.is_demo)
      : filterDemoProductsWhenLiveExists(rawProducts);
    const removedDemoCount = rawProducts.length - products.length;
    const totalCount =
      removedDemoCount > 0
        ? Math.max(products.length, rawTotalCount - removedDemoCount)
        : rawTotalCount;
    const clamped = getPaginationRange(
      safePageParam,
      DEFAULT_PAGE_SIZE,
      totalCount
    );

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
  const normalizedSlug = (slug ?? "").trim().toLowerCase().slice(0, 160);
  if (!normalizedSlug) {
    return {
      configured: Boolean(tryCreatePublicAnonClient()),
      error: null,
      product: null,
      category: null,
      reviews: [],
      relatedProducts: [],
      variantSiblings: [],
      publicCoupons: [],
    };
  }
  return getProductDetailBySlugCached(normalizedSlug);
}

async function getProductDetailBySlugCached(
  slug: string
): Promise<ProductDetailSnapshot> {
  "use cache";
  cacheTag(CATALOG_CACHE_TAG, getProductCacheTag(slug));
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
      variantSiblings: [],
      publicCoupons: [],
    };
  }

  try {
    const { data: rawProduct, error: productError } = await supabase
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
        variantSiblings: [],
        publicCoupons: [],
      };
    }

    if (!rawProduct) {
      return {
        configured: true,
        error: null,
        product: null,
        category: null,
        reviews: [],
        relatedProducts: [],
        variantSiblings: [],
        publicCoupons: [],
      };
    }

    if (
      Boolean((rawProduct as { is_demo?: boolean | null }).is_demo) &&
      (await hasLiveCommercialCatalog(supabase))
    ) {
      return {
        configured: true,
        error: null,
        product: null,
        category: null,
        reviews: [],
        relatedProducts: [],
        variantSiblings: [],
        publicCoupons: [],
      };
    }

    const productRecord = rawProduct as ProductPublic &
      Partial<
        Pick<
          ProductPublic,
          | "operational_status"
          | "version_label"
          | "download_visibility"
          | "public_download_url"
          | "warranty_label"
          | "pre_purchase_note"
          | "variant_group"
          | "variant_label"
          | "variant_sort_order"
          | "hide_from_store_grid"
          | "service_fields"
          | "sla_hours"
          | "sla_label"
          | "volume_tiers"
          | "allow_preorder"
          | "flash_sale_price"
          | "flash_sale_ends_at"
          | "low_stock_threshold"
          | "product_specs"
        >
      >;
    const hasV6Columns = typeof productRecord.operational_status === "string";
    const finiteDetailStock = getRemainingStockLimit({
      product_mode: productRecord.product_mode,
      stock_limit:
        (productRecord as { stock_limit?: number | null }).stock_limit ?? null,
      product_specs: productRecord.product_specs,
    });
    const isFiniteDetailMode = isProductFiniteStockMode(productRecord);
    const product: ProductPublic = {
      ...productRecord,
      gallery_urls: parseProductGalleryUrls(
        productRecord.gallery_urls,
        productRecord.thumbnail_url,
        8
      ),
      available_keys:
        isFiniteDetailMode && finiteDetailStock !== null
          ? finiteDetailStock
          : productRecord.available_keys,
      in_stock:
        isFiniteDetailMode && finiteDetailStock !== null
          ? (productRecord.operational_status ?? "working") !== "maintenance" &&
            productRecord.is_on_sale &&
            finiteDetailStock > 0
          : productRecord.in_stock,
      operational_status: productRecord.operational_status ?? "working",
      version_label: productRecord.version_label ?? "",
      download_visibility: productRecord.download_visibility ?? "buyers_only",
      public_download_url: productRecord.public_download_url ?? null,
      warranty_label: productRecord.warranty_label ?? "",
      pre_purchase_note: productRecord.pre_purchase_note ?? "",
      variant_group: productRecord.variant_group ?? null,
      variant_label: productRecord.variant_label ?? "",
      variant_sort_order: productRecord.variant_sort_order ?? 0,
      hide_from_store_grid: productRecord.hide_from_store_grid ?? false,
      service_fields: productRecord.service_fields ?? [],
      sla_hours: productRecord.sla_hours ?? null,
      sla_label: productRecord.sla_label ?? "",
      volume_tiers: productRecord.volume_tiers ?? [],
      allow_preorder: productRecord.allow_preorder ?? false,
      flash_sale_price: productRecord.flash_sale_price ?? null,
      flash_sale_ends_at: productRecord.flash_sale_ends_at ?? null,
      low_stock_threshold: productRecord.low_stock_threshold ?? 3,
      stock_limit: finiteDetailStock,
      product_specs: productRecord.product_specs ?? {},
    };

    const variantGroup =
      typeof product.variant_group === "string" && product.variant_group.trim()
        ? product.variant_group.trim()
        : null;

    let relatedProducts: ProductPublic[] = [];
    if (hasV6Columns) {
      let relatedQuery = supabase
        .from("products_public")
        .select(PRODUCT_CARD_SELECT)
        .eq("is_visible", true)
        .eq("hide_from_store_grid", false)
        .neq("id", product.id);
      if (variantGroup && /^[a-z0-9-]+$/.test(variantGroup)) {
        relatedQuery = relatedQuery.or(
          `variant_group.is.null,variant_group.neq.${variantGroup}`
        );
      }
      if (product.category_id) {
        relatedQuery = relatedQuery.eq("category_id", product.category_id);
      }
      const relatedPromise = relatedQuery
        .order("is_demo", { ascending: true })
        .order("is_featured", { ascending: false })
        .order("sold_count", { ascending: false })
        .limit(6);

      const [categoryRes, reviewsRes, relatedRes, siblingsRes, couponsRes] =
        await Promise.all([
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
            .select("id, rating, comment, created_at, user_id, order_id, reviewer_name")
            .eq("product_id", product.id)
            .eq("is_visible", true)
            .order("created_at", { ascending: false })
            .limit(20),
          relatedPromise,
          variantGroup
            ? supabase
                .from("products_public")
                .select(
                  "id, name, slug, short_description, description, badge_text, price, original_price, product_mode, operational_status, is_on_sale, is_demo, sold_count, avg_rating, review_count, available_keys, in_stock, variant_label, variant_sort_order, flash_sale_price, flash_sale_ends_at, allow_preorder, thumbnail_url, gallery_urls, warranty_label, pre_purchase_note, public_download_url, bypass_url, free_instruction, sla_hours, sla_label, service_fields, volume_tiers, stock_limit, product_specs"
                )
                .eq("is_visible", true)
                .eq("variant_group", variantGroup)
                .order("variant_sort_order", { ascending: true })
                .order("price", { ascending: true })
                .order("created_at", { ascending: true })
            : Promise.resolve({
                data: [] as ProductVariantSibling[],
                error: null,
              }),
          supabase
            .rpc("get_public_hint_coupons", { p_product_id: product.id })
            .then(
              (res) => res,
              () => ({ data: [] as PublicHintCoupon[], error: null })
            ),
        ]);

      const realProductReviews: ProductDetailReview[] = (
        reviewsRes.data ?? []
      ).map((r) => {
        const customLabel =
          typeof r.reviewer_name === "string" ? r.reviewer_name.trim() : "";
        return {
          id: r.id,
          rating: r.rating,
          comment: r.comment,
          created_at: r.created_at,
          reviewerLabel:
            customLabel ||
            (r.user_id
              ? `Thành viên #${r.user_id.slice(0, 6).toUpperCase()}`
              : "Khách ghé thăm"),
          isVerifiedBuyer: Boolean(r.order_id),
        };
      });
      const reviews = mergeProductReviewsWithNaturalActivity(
        realProductReviews,
        product,
        3
      );

      const rawRelated = (relatedRes.data ?? []).map(toCardProductPublic);
      relatedProducts = (
        !product.is_demo
          ? rawRelated.filter((p) => !p.is_demo)
          : filterDemoProductsWhenLiveExists(rawRelated)
      ).slice(0, 3);
      const variantSiblings = (
        !siblingsRes.error && Array.isArray(siblingsRes.data)
          ? siblingsRes.data.map((sib) => {
              const sibRec = sib as ProductVariantSibling & {
                stock_limit?: number | null;
                product_specs?: ProductPublic["product_specs"];
              };
              const sibFinite = getRemainingStockLimit({
                product_mode: sibRec.product_mode,
                stock_limit: sibRec.stock_limit ?? null,
                product_specs: sibRec.product_specs,
              });
              const sibIsFinite = isProductFiniteStockMode(sibRec);
              return {
                ...sibRec,
                available_keys:
                  sibIsFinite && sibFinite !== null
                    ? sibFinite
                    : sibRec.available_keys,
                in_stock:
                  sibIsFinite && sibFinite !== null
                    ? (sibRec.operational_status ?? "working") !== "maintenance" &&
                      (sibRec.is_on_sale ?? true) &&
                      sibFinite > 0
                    : sibRec.in_stock,
              };
            })
          : []
      ) as ProductVariantSibling[];
      const publicCoupons = (
        !couponsRes.error && Array.isArray(couponsRes.data)
          ? couponsRes.data
          : []
      ) as PublicHintCoupon[];

      return {
        configured: true,
        error: null,
        product,
        category: categoryRes.data ?? null,
        reviews,
        relatedProducts,
        variantSiblings,
        publicCoupons,
      };
    }

    let legacyRelatedQuery = supabase
      .from("products_public")
      .select(LEGACY_PRODUCT_CARD_SELECT)
      .eq("is_visible", true)
      .neq("id", product.id);
    if (product.category_id) {
      legacyRelatedQuery = legacyRelatedQuery.eq(
        "category_id",
        product.category_id
      );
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
        .select("id, rating, comment, created_at, user_id, order_id, reviewer_name")
        .eq("product_id", product.id)
        .eq("is_visible", true)
        .order("created_at", { ascending: false })
        .limit(20),
      legacyRelatedQuery
        .order("is_demo", { ascending: true })
        .order("is_featured", { ascending: false })
        .order("sold_count", { ascending: false })
        .limit(6),
    ]);

    const realLegacyReviews: ProductDetailReview[] = (
      reviewsRes.data ?? []
    ).map((r) => {
      const customLabel =
        typeof r.reviewer_name === "string" ? r.reviewer_name.trim() : "";
      return {
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        created_at: r.created_at,
        reviewerLabel:
          customLabel ||
          (r.user_id
            ? `Thành viên #${r.user_id.slice(0, 6).toUpperCase()}`
            : "Khách ghé thăm"),
        isVerifiedBuyer: Boolean(r.order_id),
      };
    });
    const reviews = mergeProductReviewsWithNaturalActivity(
      realLegacyReviews,
      product,
      3
    );

    const rawLegacyRelated = (relatedRes.data ?? []).map(toCardProductPublic);
    relatedProducts = (
      !product.is_demo
        ? rawLegacyRelated.filter((p) => !p.is_demo)
        : filterDemoProductsWhenLiveExists(rawLegacyRelated)
    ).slice(0, 3);

    return {
      configured: true,
      error: null,
      product,
      category: categoryRes.data ?? null,
      reviews,
      relatedProducts,
      variantSiblings: [],
      publicCoupons: [],
    };
  } catch {
    return {
      configured: true,
      error: "Kết nối tới máy chủ dữ liệu thất bại.",
      product: null,
      category: null,
      reviews: [],
      relatedProducts: [],
      variantSiblings: [],
      publicCoupons: [],
    };
  }
}

export async function getStoreStatusSnapshot(): Promise<StoreStatusSnapshot> {
  "use cache";
  cacheTag(CATALOG_CACHE_TAG, CATALOG_SITEMAP_TAG);
  cacheLife("hours");

  const supabase = getAnonSupabase();
  if (!supabase) {
    return {
      configured: false,
      error: null,
      categories: [],
      products: [],
      stats: { total: 0, working: 0, updating: 0, maintenance: 0, free: 0 },
    };
  }

  try {
    const [catRes, initialProductsRes] = await Promise.all([
      supabase
        .from("categories")
        .select("*")
        .eq("is_visible", true)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("products_public")
        .select(PRODUCT_CARD_SELECT)
        .eq("is_visible", true)
        .order("sort_order", { ascending: true })
        .order("updated_at", { ascending: false })
        .limit(500),
    ]);

    let productsData = initialProductsRes.data as ProductCardRow[] | null;
    let productsError = initialProductsRes.error;

    if (productsError && isMissingColumnError(productsError)) {
      const legacyRes = await supabase
        .from("products_public")
        .select(LEGACY_PRODUCT_CARD_SELECT)
        .eq("is_visible", true)
        .order("sort_order", { ascending: true })
        .order("updated_at", { ascending: false })
        .limit(500);
      productsData = legacyRes.data as ProductCardRow[] | null;
      productsError = legacyRes.error;
    }

    if (catRes.error || productsError) {
      return {
        configured: true,
        error: "Không thể tải bảng trạng thái dịch vụ lúc này.",
        categories: [],
        products: [],
        stats: { total: 0, working: 0, updating: 0, maintenance: 0, free: 0 },
      };
    }

    const rawProducts = (productsData ?? []).map(toCardProductPublic);
    const hasLiveNonDemoProduct = rawProducts.some((p) => !p.is_demo);
    const products = hasLiveNonDemoProduct
      ? rawProducts.filter((p) => !p.is_demo)
      : rawProducts;
    const rawCategories = catRes.data ?? [];
    const categories = hasLiveNonDemoProduct
      ? (() => {
          const activeCategoryIds = new Set(
            products
              .filter((p) => !p.hide_from_store_grid && p.category_id)
              .map((p) => p.category_id as string)
          );
          return rawCategories.filter((cat) => activeCategoryIds.has(cat.id));
        })()
      : rawCategories;
    const working = products.filter(
      (p) => (p.operational_status ?? "working") === "working"
    ).length;
    const updating = products.filter(
      (p) => p.operational_status === "updating"
    ).length;
    const maintenance = products.filter(
      (p) => p.operational_status === "maintenance"
    ).length;
    const free = products.filter(
      (p) => p.product_mode === "free_link" || p.product_mode === "free_direct"
    ).length;

    return {
      configured: true,
      error: null,
      categories,
      products,
      stats: {
        total: products.length,
        working,
        updating,
        maintenance,
        free,
      },
    };
  } catch {
    return {
      configured: true,
      error: "Kết nối tới máy chủ dữ liệu thất bại.",
      categories: [],
      products: [],
      stats: { total: 0, working: 0, updating: 0, maintenance: 0, free: 0 },
    };
  }
}

export async function searchQuickProducts(
  rawQuery: string
): Promise<QuickSearchProductItem[]> {
  const normalizedQuery = (rawQuery ?? "").trim().toLowerCase().slice(0, 80);
  if (normalizedQuery.length < 2) {
    return [];
  }
  const orFilter = buildStoreSearchOrFilter(normalizedQuery, {
    includeAccountCode: true,
  });
  if (!orFilter) {
    return [];
  }
  if (normalizedQuery.length > 24) {
    return queryQuickProducts(normalizedQuery);
  }
  return searchQuickProductsCached(normalizedQuery);
}

async function searchQuickProductsCached(
  rawQuery: string
): Promise<QuickSearchProductItem[]> {
  "use cache";
  cacheTag(CATALOG_CACHE_TAG, CATALOG_LIST_TAG);
  cacheLife("minutes");
  return queryQuickProducts(rawQuery);
}

async function queryQuickProducts(
  rawQuery: string
): Promise<QuickSearchProductItem[]> {
  const trimmed = rawQuery.trim().slice(0, 80);
  if (trimmed.length < 2) {
    return [];
  }

  const orFilter = buildStoreSearchOrFilter(trimmed, {
    includeAccountCode: true,
  });
  const legacyOrFilter = buildStoreSearchOrFilter(trimmed);
  if (!orFilter || !legacyOrFilter) {
    return [];
  }

  const supabase = getAnonSupabase();
  if (!supabase) {
    return [];
  }

  try {
    const [excludeDemo, queryRes] = await Promise.all([
      hasLiveCommercialCatalog(supabase),
      supabase
        .from("products_public")
        .select(
          "id, name, slug, short_description, variant_label, variant_group, hide_from_store_grid, price, product_mode, operational_status, is_on_sale, is_demo, available_keys, in_stock, badge_text, flash_sale_price, flash_sale_ends_at, allow_preorder, stock_limit, product_specs"
        )
        .eq("is_visible", true)
        .in("product_mode", [
          ...COMMERCIAL_PRODUCT_MODES,
          "free_link",
          "free_direct",
        ])
        .order("is_demo", { ascending: true })
        .order("is_featured", { ascending: false })
        .order("sold_count", { ascending: false })
        .limit(300),
    ]);
    const { data, error } = queryRes;

    if (error && isMissingColumnError(error)) {
      const legacyRes = await supabase
        .from("products_public")
        .select(
          "id, name, slug, short_description, price, product_mode, is_on_sale, is_demo, available_keys, in_stock, badge_text"
        )
        .eq("is_visible", true)
        .in("product_mode", [
          ...COMMERCIAL_PRODUCT_MODES,
          "free_link",
          "free_direct",
        ])
        .order("is_demo", { ascending: true })
        .order("is_featured", { ascending: false })
        .order("sold_count", { ascending: false })
        .limit(300);

      if (legacyRes.error || !legacyRes.data) {
        return [];
      }
      return (
        excludeDemo
          ? legacyRes.data.filter((item) => !item.is_demo)
          : filterDemoProductsWhenLiveExists(legacyRes.data)
      )
        .filter((row) =>
          matchesVietnameseSearch(buildProductSearchHaystack(row), trimmed)
        )
        .slice(0, 6)
        .map((row) => ({
          id: row.id,
          name: row.name,
          slug: row.slug,
          price: row.price,
          product_mode: row.product_mode,
          is_on_sale: row.is_on_sale,
          available_keys: row.available_keys,
          in_stock: row.in_stock,
          badge_text: row.badge_text,
        }));
    }

    if (error || !data) {
      return [];
    }

    const queryNorm = normalizeVietnameseText(trimmed);
    const accountQueryNorm = normalizeVietnameseText(
      stripAccountCodePrefix(trimmed) || trimmed
    );
    const scoreProductMatch = (item: {
      name?: string | null;
      slug?: string | null;
      variant_label?: string | null;
      hide_from_store_grid?: boolean | null;
      product_specs?: unknown;
    }): number => {
      const codeNorm = normalizeVietnameseText(extractAccountCode(item) ?? "");
      if (codeNorm && accountQueryNorm) {
        if (codeNorm === accountQueryNorm) return -2;
        if (codeNorm.startsWith(accountQueryNorm)) return -1;
        if (codeNorm.includes(accountQueryNorm)) return 0;
      }
      const nameNorm = normalizeVietnameseText(item.name ?? "");
      const labelNorm = normalizeVietnameseText(item.variant_label ?? "");
      const slugNorm = normalizeVietnameseText(
        (item.slug ?? "").replace(/-/g, " ")
      );
      if (labelNorm === queryNorm || nameNorm === queryNorm) return 1;
      if (
        !item.hide_from_store_grid &&
        (nameNorm.startsWith(queryNorm) || nameNorm.includes(queryNorm))
      ) {
        return 2;
      }
      if (labelNorm.startsWith(queryNorm) || nameNorm.startsWith(queryNorm)) {
        return 3;
      }
      if (labelNorm.includes(queryNorm) || nameNorm.includes(queryNorm)) {
        return 4;
      }
      if (slugNorm.includes(queryNorm)) return 5;
      return 6;
    };

    const nonDemoData = excludeDemo
      ? data.filter((item) => !item.is_demo)
      : filterDemoProductsWhenLiveExists(data);
    const matchedQuick = nonDemoData.filter((item) => {
      if (matchesVietnameseSearch(buildProductSearchHaystack(item), trimmed)) {
        return true;
      }
      const code = extractAccountCode(item);
      return Boolean(
        code && accountQueryNorm && normalizeVietnameseText(code).includes(accountQueryNorm)
      );
    });

    // Prefer unique primary cards or specific child matches without showing 6 clones from one group
    const seenGroups = new Set<string>();
    const filteredQuickData = matchedQuick
      .slice()
      .sort((a, b) => scoreProductMatch(a) - scoreProductMatch(b))
      .filter((item) => {
        const g = (item as { variant_group?: string | null }).variant_group?.trim();
        if (!g) return true;
        const labelNorm = normalizeVietnameseText(
          (item as { variant_label?: string | null }).variant_label ?? ""
        );
        if (labelNorm.includes(queryNorm) && queryNorm.length >= 2) {
          return true;
        }
        if (seenGroups.has(g)) return false;
        seenGroups.add(g);
        return true;
      })
      .slice(0, 6);
    return filteredQuickData.map((item) => {
      const rec = item as QuickSearchProductItem & {
        stock_limit?: number | null;
        product_specs?: ProductPublic["product_specs"];
      };
      const finite = getRemainingStockLimit({
        product_mode: rec.product_mode,
        stock_limit: rec.stock_limit ?? null,
        product_specs: rec.product_specs,
      });
      const isFinite = isProductFiniteStockMode(rec);
      const isFixed = isFixedAutoProduct(rec);
      const availableKeys =
        isFinite && finite !== null ? finite : rec.available_keys;
      const inStock =
        isFinite && finite !== null
          ? (rec.operational_status ?? "working") !== "maintenance" &&
            rec.is_on_sale &&
            finite > 0
          : (rec.in_stock ?? (isFixed ? rec.is_on_sale : availableKeys > 0));
      return {
        id: rec.id,
        name: rec.name,
        slug: rec.slug,
        price: rec.price,
        product_mode: rec.product_mode,
        operational_status: rec.operational_status,
        is_on_sale: rec.is_on_sale,
        available_keys: availableKeys,
        in_stock: inStock,
        is_fixed_auto: isFixed,
        badge_text: rec.badge_text,
        account_code: extractAccountCode(rec),
        game_service_type: extractExplicitGameServiceType(rec),
        flash_sale_price: rec.flash_sale_price ?? null,
        flash_sale_ends_at: rec.flash_sale_ends_at ?? null,
        allow_preorder: Boolean(rec.allow_preorder),
      };
    });
  } catch {
    return [];
  }
}

export async function getCachedRecentAnonymizedSales(
  limit = 8
): Promise<RecentAnonymizedSale[]> {
  const safeLimit = Math.max(
    1,
    Math.min(20, Math.floor(Number.isFinite(limit) ? limit : 8))
  );
  return getCachedRecentAnonymizedSalesInner(safeLimit);
}

async function getCachedRecentAnonymizedSalesInner(
  limit: number
): Promise<RecentAnonymizedSale[]> {
  "use cache";
  cacheTag(CATALOG_CACHE_TAG, CATALOG_RECENT_SALES_TAG);
  cacheLife("minutes");

  const supabase = getAnonSupabase();
  if (!supabase || typeof supabase.rpc !== "function") {
    return mergeLiveFeedWithNaturalActivity([], limit);
  }

  try {
    const { data, error } = await supabase.rpc("get_recent_anonymized_sales", {
      p_limit: limit,
    });
    if (error || !Array.isArray(data)) {
      return mergeLiveFeedWithNaturalActivity([], limit);
    }
    return mergeLiveFeedWithNaturalActivity(data, limit);
  } catch {
    return mergeLiveFeedWithNaturalActivity([], limit);
  }
}

export async function getPublicProductsBySlugs(
  slugs: readonly string[]
): Promise<ProductPublic[]> {
  const normalized = Array.from(
    new Set(
      slugs
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.length > 0 && s.length <= 160)
    )
  ).slice(0, 40);
  if (normalized.length === 0) return [];
  return getPublicProductsBySlugsInner(normalized.join(","));
}

async function getPublicProductsBySlugsInner(
  slugsCsv: string
): Promise<ProductPublic[]> {
  "use cache";
  cacheTag(CATALOG_CACHE_TAG, CATALOG_LIST_TAG);
  cacheLife("hours");

  const supabase = getAnonSupabase();
  if (!supabase) return [];

  const slugList = slugsCsv.split(",").filter(Boolean);
  if (slugList.length === 0) return [];

  try {
    const { data, error } = await supabase
      .from("products_public")
      .select(PRODUCT_CARD_SELECT)
      .in("slug", slugList)
      .eq("is_visible", true);

    if (error || !Array.isArray(data)) {
      return [];
    }

    const mapped = (data as ProductCardRow[]).map(toCardProductPublic);
    const bySlug = new Map(mapped.map((item) => [item.slug, item]));
    return slugList
      .map((s) => bySlug.get(s))
      .filter((item): item is ProductPublic => Boolean(item));
  } catch {
    return [];
  }
}

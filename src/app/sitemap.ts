import { createClient } from "@supabase/supabase-js";
import type { MetadataRoute } from "next";
import { cacheLife, cacheTag } from "next/cache";
import {
  CATALOG_CACHE_TAG,
  CATALOG_SITEMAP_TAG,
} from "@/lib/catalog/store-catalog";
import { resolveRuntimeSiteBaseUrl } from "@/lib/seo/site-url";
import type { Database } from "@/lib/supabase/types";
import { getPublicSupabaseEnv } from "@/lib/supabase/url";

interface SitemapProductRow {
  slug: string;
  updated_at: string;
  is_demo?: boolean | null;
  category_id?: string | null;
}

function excludeDemoWhenCommercialExists<
  T extends { is_demo?: boolean | null },
>(rows: T[]): T[] {
  return rows.some((row) => !row.is_demo)
    ? rows.filter((row) => !row.is_demo)
    : rows;
}

interface SitemapCategoryRow {
  id?: string | null;
  slug: string;
  created_at: string;
  updated_at?: string | null;
}

function isMissingColumnError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const rec = err as { code?: unknown; message?: unknown };
  if (rec.code === "42703") return true;
  return (
    typeof rec.message === "string" &&
    rec.message.toLowerCase().includes("does not exist")
  );
}

const STATIC_PUBLIC_ROUTES: {
  path: string;
  changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
  priority: number;
}[] = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  { path: "/store", changeFrequency: "daily", priority: 0.9 },
  { path: "/tien-ich", changeFrequency: "weekly", priority: 0.9 },
  { path: "/up-toc-v4", changeFrequency: "weekly", priority: 0.85 },
  { path: "/tui-mu", changeFrequency: "weekly", priority: 0.85 },
  { path: "/proofs", changeFrequency: "daily", priority: 0.8 },
  { path: "/support", changeFrequency: "weekly", priority: 0.6 },
  { path: "/terms", changeFrequency: "monthly", priority: 0.4 },
  { path: "/privacy", changeFrequency: "monthly", priority: 0.4 },
  { path: "/refund-policy", changeFrequency: "monthly", priority: 0.4 },
];

async function getPublicSitemapSnapshot(): Promise<{
  products: SitemapProductRow[];
  categories: SitemapCategoryRow[];
}> {
  "use cache";
  cacheTag(CATALOG_CACHE_TAG, CATALOG_SITEMAP_TAG);
  cacheLife("hours");

  const env = getPublicSupabaseEnv();
  if (!env) {
    return { products: [], categories: [] };
  }

  try {
    const supabase = createClient<Database>(env.url, env.anonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const [initialProductsRes, initialCategoriesRes] = await Promise.all([
      supabase
        .from("products_public")
        .select("slug, updated_at, is_demo, category_id")
        .eq("is_visible", true)
        .order("updated_at", { ascending: false })
        .limit(1000),
      supabase
        .from("categories")
        .select("id, slug, created_at, updated_at")
        .eq("is_visible", true)
        .order("sort_order", { ascending: true })
        .limit(100),
    ]);

    let productsData: SitemapProductRow[] | null = initialProductsRes.data;
    if (
      initialProductsRes.error &&
      isMissingColumnError(initialProductsRes.error)
    ) {
      const fallbackProd = await supabase
        .from("products_public")
        .select("slug, updated_at")
        .eq("is_visible", true)
        .order("updated_at", { ascending: false })
        .limit(1000);
      productsData = fallbackProd.data;
    }

    let categoriesData = initialCategoriesRes.data as
      | SitemapCategoryRow[]
      | null;
    if (
      initialCategoriesRes.error &&
      isMissingColumnError(initialCategoriesRes.error)
    ) {
      const fallbackCat = await supabase
        .from("categories")
        .select("slug, created_at")
        .eq("is_visible", true)
        .order("sort_order", { ascending: true })
        .limit(100);
      categoriesData = fallbackCat.data;
    }

    const rawProducts = (productsData ?? []).filter(
      (row) => row.slug.trim().length > 0
    );
    const hasCommercialProducts = rawProducts.some((row) => !row.is_demo);
    const validProducts = excludeDemoWhenCommercialExists(rawProducts);

    const rawCategories = (categoriesData ?? []).filter(
      (row) => row.slug.trim().length > 0
    );
    const referencedCategoryIds = new Set(
      validProducts
        .map((row) => row.category_id?.trim() ?? "")
        .filter((id) => id.length > 0)
    );
    const validCategories =
      hasCommercialProducts && referencedCategoryIds.size > 0
        ? rawCategories.filter(
            (cat) => !cat.id || referencedCategoryIds.has(cat.id)
          )
        : rawCategories;

    return {
      products: validProducts,
      categories: validCategories,
    };
  } catch {
    return { products: [], categories: [] };
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [baseUrl, { products, categories }] = await Promise.all([
    resolveRuntimeSiteBaseUrl(),
    getPublicSitemapSnapshot(),
  ]);

  const staticEntries: MetadataRoute.Sitemap = STATIC_PUBLIC_ROUTES.map(
    (route) => ({
      url: route.path === "/" ? `${baseUrl}/` : `${baseUrl}${route.path}`,
      changeFrequency: route.changeFrequency,
      priority: route.priority,
    })
  );

  const categoryEntries: MetadataRoute.Sitemap = categories.map((cat) => ({
    url: `${baseUrl}/store?category=${encodeURIComponent(cat.slug)}`,
    lastModified: cat.updated_at || cat.created_at,
    changeFrequency: "daily",
    priority: 0.8,
  }));

  const productEntries: MetadataRoute.Sitemap = products.map((product) => ({
    url: `${baseUrl}/store/${encodeURIComponent(product.slug)}`,
    lastModified: product.updated_at,
    changeFrequency: "daily",
    priority: 0.7,
  }));

  return [...staticEntries, ...categoryEntries, ...productEntries];
}

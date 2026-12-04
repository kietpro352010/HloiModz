import { createClient } from "@supabase/supabase-js";
import type { MetadataRoute } from "next";
import { cacheLife, cacheTag } from "next/cache";
import {
  CATALOG_CACHE_TAG,
  CATALOG_SITEMAP_TAG,
} from "@/lib/catalog/store-catalog";
import { getSiteBaseUrl } from "@/lib/seo/site-url";
import type { Database } from "@/lib/supabase/types";
import { getPublicSupabaseEnv } from "@/lib/supabase/url";

interface SitemapProductRow {
  slug: string;
  updated_at: string;
}

interface SitemapCategoryRow {
  slug: string;
  created_at: string;
}

const STATIC_PUBLIC_ROUTES: {
  path: string;
  changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
  priority: number;
}[] = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  { path: "/store", changeFrequency: "daily", priority: 0.9 },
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

    const [productsRes, categoriesRes] = await Promise.all([
      supabase
        .from("products_public")
        .select("slug, updated_at")
        .eq("is_visible", true)
        .order("updated_at", { ascending: false })
        .limit(1000),
      supabase
        .from("categories")
        .select("slug, created_at")
        .eq("is_visible", true)
        .order("sort_order", { ascending: true })
        .limit(100),
    ]);

    return {
      products: (productsRes.data ?? []).filter(
        (row) => row.slug.trim().length > 0
      ),
      categories: (categoriesRes.data ?? []).filter(
        (row) => row.slug.trim().length > 0
      ),
    };
  } catch {
    return { products: [], categories: [] };
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getSiteBaseUrl();

  const staticEntries: MetadataRoute.Sitemap = STATIC_PUBLIC_ROUTES.map(
    (route) => ({
      url: route.path === "/" ? `${baseUrl}/` : `${baseUrl}${route.path}`,
      changeFrequency: route.changeFrequency,
      priority: route.priority,
    })
  );

  const { products, categories } = await getPublicSitemapSnapshot();

  const categoryEntries: MetadataRoute.Sitemap = categories.map((cat) => ({
    url: `${baseUrl}/store?category=${encodeURIComponent(cat.slug)}`,
    lastModified: cat.created_at,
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

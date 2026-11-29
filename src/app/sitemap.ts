import { createClient } from "@supabase/supabase-js";
import type { MetadataRoute } from "next";
import { cacheLife, cacheTag } from "next/cache";
import type { Database } from "@/lib/supabase/types";

interface SitemapProductRow {
  slug: string;
  updated_at: string;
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

/**
 * Chuẩn hóa URL gốc công khai của website không dùng headers()/cookies()/connection().
 */
function getSiteBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.APP_URL?.trim() ||
    "http://localhost:3000";

  try {
    return new URL(raw).toString().replace(/\/+$/, "");
  } catch {
    return "http://localhost:3000";
  }
}

/**
 * Truy vấn nhẹ danh sách slug sản phẩm công khai qua Supabase client không dùng cookie
 * và gắn cache tag "catalog" để tự làm mới khi Admin cập nhật sản phẩm.
 */
async function getPublicProductSitemapRows(): Promise<SitemapProductRow[]> {
  "use cache";
  cacheTag("catalog");
  cacheLife("hours");

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !anonKey) {
    return [];
  }

  try {
    const supabase = createClient<Database>(url, anonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const { data, error } = await supabase
      .from("products_public")
      .select("slug, updated_at")
      .eq("is_visible", true)
      .order("updated_at", { ascending: false })
      .limit(1000);

    if (error || !data) {
      return [];
    }

    return data.filter((row) => row.slug.trim().length > 0);
  } catch {
    return [];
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

  const productRows = await getPublicProductSitemapRows();
  const productEntries: MetadataRoute.Sitemap = productRows.map((product) => ({
    url: `${baseUrl}/store/${encodeURIComponent(product.slug)}`,
    lastModified: product.updated_at,
    changeFrequency: "daily",
    priority: 0.7,
  }));

  return [...staticEntries, ...productEntries];
}

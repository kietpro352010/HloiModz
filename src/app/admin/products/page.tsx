import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import {
  ProductsAdminClient,
  type AdminKeyListItem,
  type AdminReviewListItem,
  type ProductsAdminTab,
} from "@/components/admin/ProductsAdminClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { evaluateStaffAccess, getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { formatAccountHandle } from "@/lib/auth/username";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Category, ProductPublic } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import {
  buildStoreSearchOrFilter,
  escapeIlikePattern,
} from "@/lib/utils/store-search";

type RawSearchParams = Record<string, string | string[] | undefined>;

function readParam(params: RawSearchParams, key: string): string {
  const val = params[key];
  if (typeof val === "string") return val.trim();
  if (Array.isArray(val) && typeof val[0] === "string") return val[0].trim();
  return "";
}

async function ProductsAdminContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<RawSearchParams>;
}) {
  const [access, supabase, params] = await Promise.all([
    getAdminPageAccessOrRedirect(),
    tryCreateClient(),
    searchParamsPromise,
  ]);
  if (!access.allowed) {
    return null;
  }

  const isOwnerAdmin = access.ctx.profile.role === "admin";
  const canProducts = evaluateStaffAccess(access.ctx.profile, "manage_products").ok;
  const canKeys = evaluateStaffAccess(access.ctx.profile, "manage_keys").ok;
  const canReviews = evaluateStaffAccess(access.ctx.profile, "manage_reviews").ok;

  if (!canProducts && !canKeys && !canReviews) {
    return (
      <div
        role="alert"
        className="mx-auto max-w-lg space-y-4 rounded-2xl border border-red-500/30 bg-[#121217] p-6 text-center"
      >
        <ShieldAlert className="mx-auto h-8 w-8 text-red-400" />
        <p className="font-mono text-xs uppercase tracking-widest text-red-400">
          403 · Forbidden
        </p>
        <h1 className="text-lg font-bold text-[#FAFAFA]">
          Không có quyền truy cập phân hệ sản phẩm
        </h1>
        <Link
          href="/admin"
          className="inline-block rounded-xl border border-white/10 bg-[#09090B] px-4 py-2 text-xs text-slate-200"
        >
          Về tổng quan quản trị
        </Link>
      </div>
    );
  }

  if (!supabase) {
    return (
      <ErrorState
        title="Chưa cấu hình cơ sở dữ liệu"
        message="Không thể tải dữ liệu sản phẩm do thiếu cấu hình Supabase."
      />
    );
  }

  const rawTab = readParam(params, "tab");
  const defaultTab: ProductsAdminTab = canProducts
    ? "products"
    : canKeys
      ? "keys"
      : "reviews";

  let activeTab: ProductsAdminTab = defaultTab;
  if (rawTab === "products" && canProducts) activeTab = "products";
  else if (rawTab === "categories" && canProducts) activeTab = "categories";
  else if (rawTab === "keys" && canKeys) activeTab = "keys";
  else if (rawTab === "reviews" && canReviews) activeTab = "reviews";

  const q = readParam(params, "q").slice(0, 100);
  const rawMode = readParam(params, "mode");
  const modeFilter =
    rawMode === "paid_manual" ||
    rawMode === "paid_auto" ||
    rawMode === "service" ||
    rawMode === "free" ||
    rawMode === "free_link" ||
    rawMode === "free_direct"
      ? rawMode
      : "";
  const pageParam = readParam(params, "page");
  const selectedProductId = readParam(params, "productId");

  const initialPage = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE);

  const buildActiveTabPromise = async (
    from: number,
    to: number,
    withCount: boolean
  ) => {
    const countOpt = withCount ? ({ count: "exact" } as const) : undefined;
    if (activeTab === "products") {
      let query = supabase
        .from("products_public")
        .select("*", countOpt)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false });

      const orFilter = buildStoreSearchOrFilter(q);
      if (orFilter) {
        query = query.or(orFilter);
      }
      if (modeFilter === "paid_manual") {
        query = query.in("product_mode", ["paid_manual", "service"]);
      } else if (modeFilter === "free") {
        query = query.in("product_mode", ["free_link", "free_direct"]);
      } else if (modeFilter) {
        query = query.eq("product_mode", modeFilter);
      }
      return query.range(from, to);
    }

    if (activeTab === "categories") {
      let query = supabase
        .from("categories")
        .select("*", countOpt)
        .order("sort_order", { ascending: true });

      if (q) {
        const escaped = `"%${escapeIlikePattern(q)}%"`;
        query = query.or(`name.ilike.${escaped},slug.ilike.${escaped}`);
      }
      return query.range(from, to);
    }

    if (activeTab === "keys") {
      let query = supabase
        .from("product_keys")
        .select("*", countOpt)
        .order("status", { ascending: true })
        .order("created_at", { ascending: true })
        .order("id", { ascending: true });

      if (selectedProductId) {
        query = query.eq("product_id", selectedProductId);
      }
      if (q) {
        query = query.ilike("key_value", `%${escapeIlikePattern(q)}%`);
      }
      return query.range(from, to);
    }

    let query = supabase
      .from("reviews")
      .select("*", countOpt)
      .order("created_at", { ascending: false });

    if (q) {
      query = query.ilike("comment", `%${escapeIlikePattern(q)}%`);
    }
    return query.range(from, to);
  };

  const [allCategoriesRes, productOptionsRes, initialTabRes] = await Promise.all([
    supabase
      .from("categories")
      .select("*")
      .order("sort_order", { ascending: true }),
    supabase
      .from("products")
      .select("id, name, product_mode, product_specs, category_id")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false }),
    buildActiveTabPromise(initialPage.from, initialPage.to, true),
  ]);

  const allCategories = allCategoriesRes.data ?? [];
  const rawProductOptions = productOptionsRes.data ?? [];
  const productOptions = rawProductOptions.map(
    ({ id, name, product_mode, product_specs }) => {
      const specsRec =
        product_specs &&
        typeof product_specs === "object" &&
        !Array.isArray(product_specs)
          ? (product_specs as Record<string, unknown>)
          : {};
      return {
        id,
        name,
        product_mode,
        is_fixed_auto: specsRec.auto_delivery_kind === "fixed",
      };
    }
  );
  const categoryProductCounts: Record<string, number> = {};
  for (const prod of rawProductOptions) {
    if (typeof prod.category_id === "string" && prod.category_id) {
      categoryProductCounts[prod.category_id] =
        (categoryProductCounts[prod.category_id] ?? 0) + 1;
    }
  }
  const totalCount = initialTabRes.count ?? 0;
  const clamped = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE, totalCount);
  const activeTabRes =
    totalCount > 0 && clamped.page < initialPage.page
      ? await buildActiveTabPromise(clamped.from, clamped.to, false)
      : initialTabRes;

  let categories: Category[] = [];
  let products: ProductPublic[] = [];
  let keys: AdminKeyListItem[] = [];
  let reviews: AdminReviewListItem[] = [];

  if (activeTab === "products") {
    products = (activeTabRes.data ?? []) as ProductPublic[];
  } else if (activeTab === "categories") {
    categories = (activeTabRes.data ?? []) as Category[];
  } else if (activeTab === "keys") {
    const productNameMap = new Map(productOptions.map((p) => [p.id, p.name]));
    const keyRows = (activeTabRes.data ?? []) as AdminKeyListItem[];
    keys = keyRows.map((row) => ({
      ...row,
      productName: productNameMap.get(row.product_id) ?? row.product_id,
    }));
  } else if (activeTab === "reviews") {
    const rows = (activeTabRes.data ?? []) as {
      id: string;
      user_id: string;
      product_id: string;
      order_id: string;
      rating: number;
      comment: string;
      is_visible: boolean;
      created_at: string;
      updated_at: string;
    }[];

    const userIds = Array.from(new Set(rows.map((r) => r.user_id)));
    const productIds = Array.from(new Set(rows.map((r) => r.product_id)));

    const adminDb = tryCreateAdminClient() ?? supabase;
    const [profilesRes, revProductsRes] = await Promise.all([
      userIds.length > 0
        ? supabase.from("profiles").select("id, username, email").in("id", userIds)
        : Promise.resolve({ data: [] }),
      productIds.length > 0
        ? adminDb.from("products").select("id, name, slug").in("id", productIds)
        : Promise.resolve({ data: [] }),
    ]);

    const emailMap = new Map(
      (profilesRes.data ?? []).map((p) => [p.id, `@${formatAccountHandle(p)}`])
    );
    const prodMap = new Map(
      (revProductsRes.data ?? []).map((p) => [p.id, p])
    );

    reviews = rows.map((row) => {
      const prod = prodMap.get(row.product_id);
      return {
        ...row,
        productName: prod?.name ?? row.product_id,
        productSlug: prod?.slug ?? "",
        reviewerEmail: emailMap.get(row.user_id) ?? row.user_id,
      };
    });
  }

  const clientKey = `${activeTab}|${q}|${modeFilter}|${selectedProductId}|${clamped.page}`;

  return (
    <ProductsAdminClient
      key={clientKey}
      activeTab={activeTab}
      searchQuery={q}
      modeFilter={modeFilter}
      selectedProductId={selectedProductId}
      currentPage={clamped.page}
      totalPages={clamped.totalPages ?? 1}
      totalItems={totalCount}
      isOwnerAdmin={isOwnerAdmin}
      permissions={{ canProducts, canKeys, canReviews }}
      categories={categories}
      allCategories={allCategories}
      categoryProductCounts={categoryProductCounts}
      products={products}
      productOptions={productOptions}
      keys={keys}
      reviews={reviews}
    />
  );
}

export default function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <ProductsAdminContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}

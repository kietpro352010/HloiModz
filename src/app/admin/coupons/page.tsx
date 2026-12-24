import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { CouponsAdminClient } from "@/components/admin/CouponsAdminClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { isProductOwnedBySeller, isSellerProfile } from "@/lib/auth/roles";
import { formatAccountHandle } from "@/lib/auth/username";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Coupon } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import { escapePostgrestQuotedIlikePattern } from "@/lib/utils/store-search";

export const metadata: Metadata = {
  title: "Mã giảm giá & Khuyến mãi | Admin",
};

type RawSearchParams = Record<string, string | string[] | undefined>;

function readParam(params: RawSearchParams, key: string): string {
  const val = params[key];
  if (typeof val === "string") return val.trim();
  if (Array.isArray(val) && typeof val[0] === "string") return val[0].trim();
  return "";
}

async function CouponsAdminContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<RawSearchParams>;
}) {
  const [access, supabase, params] = await Promise.all([
    getAdminPageAccessOrRedirect("manage_products"),
    tryCreateClient(),
    searchParamsPromise,
  ]);
  if (!access.allowed) {
    forbidden();
  }

  if (!supabase) {
    return (
      <ErrorState
        title="Chưa cấu hình cơ sở dữ liệu"
        message="Không thể tải danh sách mã giảm giá."
      />
    );
  }

  const isSeller = isSellerProfile(access.ctx.profile);
  const rawSellerId = !isSeller ? readParam(params, "sellerId") : "";
  const filterSellerId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    rawSellerId
  )
    ? rawSellerId
    : "";
  const scopedSellerId = isSeller ? access.ctx.userId : filterSellerId;
  const db = isSeller ? (tryCreateAdminClient() ?? supabase) : supabase;
  const adminDb = tryCreateAdminClient() ?? db;

  const q = readParam(params, "q").slice(0, 100);
  const pageParam = readParam(params, "page");
  const initialPage = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE);

  const buildCouponsQuery = (withCount: boolean) => {
    let query = db
      .from("coupons")
      .select("*", withCount ? { count: "exact" } : undefined)
      .order("created_at", { ascending: false });

    if (scopedSellerId) {
      query = query.eq("created_by", scopedSellerId);
    }

    if (q) {
      const escaped = `"%${escapePostgrestQuotedIlikePattern(q)}%"`;
      query = query.or(`code.ilike.${escaped},title.ilike.${escaped}`);
    }
    return query;
  };

  let productsQuery = db
    .from("products")
    .select("id, name, product_specs")
    .in("product_mode", ["paid_auto", "paid_manual", "service"])
    .order("sort_order", { ascending: true })
    .limit(200);

  if (scopedSellerId) {
    productsQuery = productsQuery.contains("product_specs", {
      seller_id: scopedSellerId,
    });
  }

  const [initialCouponsRes, productsRes, filterSellerProfRes] = await Promise.all([
    buildCouponsQuery(true).range(initialPage.from, initialPage.to),
    productsQuery,
    filterSellerId
      ? adminDb
          .from("profiles")
          .select("id, username, role, staff_permissions")
          .eq("id", filterSellerId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  if (initialCouponsRes.error) {
    return (
      <ErrorState
        title="Chưa tải được bảng mã giảm giá"
        message="Hãy đảm bảo bạn đã chạy migration SQL 0010 trên Supabase trước khi sử dụng phân hệ này."
      />
    );
  }

  const totalCount = initialCouponsRes.count ?? 0;
  const clamped = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE, totalCount);
  const couponsRes =
    totalCount > 0 && clamped.page < initialPage.page
      ? await buildCouponsQuery(false).range(clamped.from, clamped.to)
      : initialCouponsRes;

  const filteredProducts = (productsRes.data ?? [])
    .filter((p) => !scopedSellerId || isProductOwnedBySeller(p, scopedSellerId))
    .map(({ id, name }) => ({ id, name }));

  const couponRows = (couponsRes.data ?? []) as Coupon[];
  const existingProductIdSet = new Set(filteredProducts.map((p) => p.id));
  const missingCouponProductIds = Array.from(
    new Set(
      couponRows
        .map((c) => c.product_id)
        .filter((pid): pid is string => Boolean(pid && !existingProductIdSet.has(pid)))
    )
  );
  if (missingCouponProductIds.length > 0) {
    const { data: extraProducts } = await db
      .from("products")
      .select("id, name, product_specs")
      .in("id", missingCouponProductIds);
    for (const p of extraProducts ?? []) {
      if (!scopedSellerId || isProductOwnedBySeller(p, scopedSellerId)) {
        filteredProducts.push({ id: p.id, name: p.name });
      }
    }
  }
  const creatorIds = Array.from(
    new Set(
      couponRows
        .map((c) => c.created_by)
        .filter((id): id is string => Boolean(id))
    )
  );
  const creatorHandles: Record<string, string> = {};
  if (!isSeller && creatorIds.length > 0) {
    const { data: creatorProfiles } = await adminDb
      .from("profiles")
      .select("id, username, email, role, staff_permissions")
      .in("id", creatorIds);
    for (const cp of creatorProfiles ?? []) {
      if (isSellerProfile(cp)) {
        creatorHandles[cp.id] = formatAccountHandle(cp);
      }
    }
  }
  const filterSellerHandle =
    filterSellerProfRes.data && isSellerProfile(filterSellerProfRes.data)
      ? formatAccountHandle(filterSellerProfRes.data)
      : null;

  return (
    <div className="space-y-4">
      {filterSellerHandle && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-[#1447E6]">
          <span>
            Đang lọc mã giảm giá tạo bởi Đối tác{" "}
            <strong className="font-mono text-slate-900">@{filterSellerHandle}</strong>
          </span>
          <div className="flex items-center gap-3">
            <Link
              href="/admin/sellers"
              className="text-[#1447E6] hover:text-slate-900 hover:underline"
            >
              Về Quản lý Seller
            </Link>
            <Link
              href="/admin/coupons"
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-900 hover:border-slate-200"
            >
              Xem tất cả mã
            </Link>
          </div>
        </div>
      )}
      <CouponsAdminClient
        key={`${q}|${filterSellerId}|${clamped.page}`}
        coupons={couponRows}
        productOptions={filteredProducts}
        isSeller={isSeller}
        creatorHandles={creatorHandles}
        filterSellerId={filterSellerId}
        searchQuery={q}
        currentPage={clamped.page}
        totalPages={clamped.totalPages ?? 1}
        totalItems={totalCount}
      />
    </div>
  );
}

export default function AdminCouponsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <CouponsAdminContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}

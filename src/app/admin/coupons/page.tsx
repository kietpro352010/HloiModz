import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { AdminReadOnlyBanner } from "@/components/admin/AdminReadOnlyBanner";
import { CouponsAdminClient } from "@/components/admin/CouponsAdminClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { isOwnerAdmin } from "@/lib/auth/roles";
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
    getAdminPageAccessOrRedirect(),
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

  const owner = isOwnerAdmin(access.ctx.profile);
  const q = readParam(params, "q").slice(0, 100);
  const pageParam = readParam(params, "page");
  const initialPage = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE);

  const buildCouponsQuery = (withCount: boolean) => {
    let query = supabase
      .from("coupons")
      .select("*", withCount ? { count: "exact" } : undefined)
      .order("created_at", { ascending: false });

    if (q) {
      const escaped = `"%${escapePostgrestQuotedIlikePattern(q)}%"`;
      query = query.or(`code.ilike.${escaped},title.ilike.${escaped}`);
    }
    return query;
  };

  const [initialCouponsRes, productsRes] = await Promise.all([
    buildCouponsQuery(true).range(initialPage.from, initialPage.to),
    supabase
      .from("products")
      .select("id, name")
      .in("product_mode", ["paid_auto", "paid_manual", "service"])
      .order("sort_order", { ascending: true })
      .limit(200),
  ]);

  if (initialCouponsRes.error) {
    return (
      <ErrorState
        title="Chưa tải được bảng mã giảm giá"
        message="Không thể tải danh sách mã giảm giá lúc này."
      />
    );
  }

  const totalCount = initialCouponsRes.count ?? 0;
  const clamped = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE, totalCount);
  const couponsRes =
    totalCount > 0 && clamped.page < initialPage.page
      ? await buildCouponsQuery(false).range(clamped.from, clamped.to)
      : initialCouponsRes;

  const productOptions = (productsRes.data ?? []).map(({ id, name }) => ({
    id,
    name,
  }));
  const couponRows = (couponsRes.data ?? []) as Coupon[];

  return (
    <div className="space-y-4">
      {!owner && (
        <AdminReadOnlyBanner
          title="Chế độ Chỉ xem — Mã giảm giá (Voucher)"
          description="Chỉ Chủ cửa hàng (Admin) mới được phép tạo, sửa hoặc xóa mã giảm giá."
        />
      )}
      <CouponsAdminClient
        key={`${q}|${clamped.page}`}
        coupons={couponRows}
        productOptions={productOptions}
        readOnly={!owner}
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

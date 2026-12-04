import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { CouponsAdminClient } from "@/components/admin/CouponsAdminClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Coupon } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import { escapeIlikePattern } from "@/lib/utils/store-search";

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
          Không có quyền quản lý mã giảm giá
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
        message="Không thể tải danh sách mã giảm giá."
      />
    );
  }

  const q = readParam(params, "q").slice(0, 100);
  const pageParam = readParam(params, "page");
  const initialPage = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE);

  const buildCouponsQuery = (withCount: boolean) => {
    let query = supabase
      .from("coupons")
      .select("*", withCount ? { count: "exact" } : undefined)
      .order("created_at", { ascending: false });

    if (q) {
      const escaped = `"%${escapeIlikePattern(q)}%"`;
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

  return (
    <CouponsAdminClient
      key={`${q}|${clamped.page}`}
      coupons={(couponsRes.data ?? []) as Coupon[]}
      productOptions={productsRes.data ?? []}
      searchQuery={q}
      currentPage={clamped.page}
      totalPages={clamped.totalPages ?? 1}
      totalItems={totalCount}
    />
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

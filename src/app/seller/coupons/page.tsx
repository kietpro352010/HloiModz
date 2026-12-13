import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { CouponsAdminClient } from "@/components/admin/CouponsAdminClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import {
  getProductSellerInfo,
  isProductOwnedBySeller,
  isSellerProfile,
} from "@/lib/auth/roles";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";

export const metadata: Metadata = {
  title: "Mã giảm giá Seller | Kênh Đối tác",
};

type RawSearchParams = Record<string, string | string[] | undefined>;

function readParam(params: RawSearchParams, key: string): string {
  const val = params[key];
  if (typeof val === "string") return val.trim();
  if (Array.isArray(val) && typeof val[0] === "string") return val[0].trim();
  return "";
}

async function SellerCouponsContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<RawSearchParams>;
}) {
  const [access, supabase, rawParams] = await Promise.all([
    getAdminPageAccessOrRedirect("manage_products"),
    tryCreateClient(),
    searchParamsPromise,
  ]);
  if (!access.allowed) {
    forbidden();
  }

  const profile = access.ctx.profile;
  const isOwnerAdmin = profile.role === "admin";
  const isSeller = isSellerProfile(profile);
  if (!isOwnerAdmin && !isSeller) {
    forbidden();
  }

  const db = tryCreateAdminClient() ?? supabase;
  if (!db) {
    return <ErrorState message="Chưa cấu hình kết nối Supabase." />;
  }

  const searchQuery = (readParam(rawParams, "q") || readParam(rawParams, "search")).slice(
    0,
    100
  );
  const rawSellerId = isOwnerAdmin ? readParam(rawParams, "sellerId") : "";
  const requestedSellerId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    rawSellerId
  )
    ? rawSellerId
    : "";
  const scopedSellerId = isOwnerAdmin ? requestedSellerId || null : access.ctx.userId;
  const pageParam = readParam(rawParams, "page") || "1";

  let productsQuery = db
    .from("products")
    .select("id, name, product_mode, product_specs")
    .order("name", { ascending: true })
    .limit(500);
  if (scopedSellerId) {
    productsQuery = productsQuery.contains("product_specs", {
      seller_id: scopedSellerId,
    });
  }

  let couponsQuery = db
    .from("coupons")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  if (scopedSellerId) {
    couponsQuery = couponsQuery.eq("created_by", scopedSellerId);
  }
  if (searchQuery) {
    couponsQuery = couponsQuery.ilike("code", `%${searchQuery.replace(/[%_\\]/g, "\\$&")}%`);
  }

  const [productsRes, couponsRes] = await Promise.all([
    productsQuery,
    couponsQuery,
  ]);

  const ownedProducts = (productsRes.data ?? []).filter((p) => {
    if (scopedSellerId) {
      return isProductOwnedBySeller(p.product_specs, scopedSellerId);
    }
    return Boolean(getProductSellerInfo(p.product_specs).sellerId);
  });

  const ownedProductIds = new Set(ownedProducts.map((p) => p.id));
  const productOptions = ownedProducts
    .filter(
      (p) => p.product_mode !== "free_link" && p.product_mode !== "free_direct"
    )
    .map((p) => ({
      id: p.id,
      name: p.name,
    }));

  const normalizedQuery = searchQuery.toLowerCase();
  const scopedCoupons = (couponsRes.data ?? []).filter((coupon) => {
    if (!coupon.product_id || !ownedProductIds.has(coupon.product_id)) {
      return false;
    }
    if (!normalizedQuery) return true;
    return coupon.code.toLowerCase().includes(normalizedQuery);
  });

  const totalItems = scopedCoupons.length;
  const clamped = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE, totalItems);
  const pagedCoupons = scopedCoupons.slice(clamped.from, clamped.to + 1);

  return (
    <CouponsAdminClient
      key={`${searchQuery}|${requestedSellerId}|${clamped.page}`}
      coupons={pagedCoupons}
      productOptions={productOptions}
      isSeller
      filterSellerId={isOwnerAdmin && requestedSellerId ? requestedSellerId : ""}
      basePath="/seller/coupons"
      searchQuery={searchQuery}
      currentPage={clamped.page}
      totalPages={clamped.totalPages ?? 1}
      totalItems={totalItems}
    />
  );
}

export default function SellerCouponsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <SellerCouponsContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}

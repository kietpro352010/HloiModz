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
import { DEFAULT_PAGE_SIZE } from "@/lib/utils/pagination";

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

  const searchQuery = readParam(rawParams, "q") || readParam(rawParams, "search");
  const pageRaw = Number.parseInt(readParam(rawParams, "page") || "1", 10);
  const currentPage = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;

  const [productsRes, couponsRes] = await Promise.all([
    db
      .from("products")
      .select("id, name, product_mode, product_specs")
      .order("name", { ascending: true }),
    db.from("coupons").select("*").order("created_at", { ascending: false }),
  ]);

  const ownedProducts = (productsRes.data ?? []).filter((p) => {
    if (isOwnerAdmin) {
      return Boolean(getProductSellerInfo(p.product_specs).sellerId);
    }
    return isProductOwnedBySeller(p.product_specs, access.ctx.userId);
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
  const totalPages = Math.max(1, Math.ceil(totalItems / DEFAULT_PAGE_SIZE));
  const start = (currentPage - 1) * DEFAULT_PAGE_SIZE;
  const pagedCoupons = scopedCoupons.slice(start, start + DEFAULT_PAGE_SIZE);

  return (
    <CouponsAdminClient
      coupons={pagedCoupons}
      productOptions={productOptions}
      isSeller
      basePath="/seller/coupons"
      searchQuery={searchQuery}
      currentPage={currentPage}
      totalPages={totalPages}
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

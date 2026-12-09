import type { Metadata } from "next";
import { forbidden, redirect } from "next/navigation";
import { Suspense } from "react";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";

export const metadata: Metadata = {
  title: "Đơn hàng & Giao dịch vụ | Admin",
};

type RawSearchParams = Record<string, string | string[] | undefined>;

function readParam(params: RawSearchParams, key: string): string {
  const val = params[key];
  if (typeof val === "string") return val.trim();
  if (Array.isArray(val) && typeof val[0] === "string") return val[0].trim();
  return "";
}

async function OrdersRedirectContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<RawSearchParams>;
}) {
  const [access, params] = await Promise.all([
    getAdminPageAccessOrRedirect("manage_orders"),
    searchParamsPromise,
  ]);
  if (!access.allowed) {
    forbidden();
  }
  const next = new URLSearchParams();
  next.set("tab", "orders");

  const q = readParam(params, "q") || readParam(params, "search");
  const status = readParam(params, "status");
  const sellerId = readParam(params, "sellerId");
  const page = readParam(params, "page");

  if (q) next.set("q", q);
  if (status) next.set("status", status);
  if (sellerId) next.set("sellerId", sellerId);
  if (page) next.set("page", page);

  redirect(`/admin/transactions?${next.toString()}`);
  return null;
}

export default function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <OrdersRedirectContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}

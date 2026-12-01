import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { CouponsAdminClient } from "@/components/admin/CouponsAdminClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import {
  evaluateStaffAccess,
  getAdminPageAccessOrRedirect,
} from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Coupon } from "@/lib/supabase/types";

async function CouponsAdminContent() {
  const [access, supabase] = await Promise.all([
    getAdminPageAccessOrRedirect(),
    tryCreateClient(),
  ]);
  if (!access.allowed) {
    return null;
  }

  const canProducts = evaluateStaffAccess(
    access.ctx.profile,
    "manage_products"
  ).ok;
  const canOrders = evaluateStaffAccess(
    access.ctx.profile,
    "manage_orders"
  ).ok;

  if (!canProducts && !canOrders) {
    return (
      <div
        role="alert"
        className="mx-auto max-w-lg space-y-4 rounded-2xl border border-red-500/30 bg-[#0F0B1A] p-6 text-center"
      >
        <ShieldAlert className="mx-auto h-8 w-8 text-red-400" />
        <p className="font-mono text-xs uppercase tracking-widest text-red-400">
          403 · Forbidden
        </p>
        <h1 className="text-lg font-bold text-[#F8FAFC]">
          Không có quyền quản lý mã giảm giá
        </h1>
        <Link
          href="/admin"
          className="inline-block rounded-xl border border-white/10 bg-[#06060A] px-4 py-2 text-xs text-slate-200"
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

  const [couponsRes, productsRes] = await Promise.all([
    supabase
      .from("coupons")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("products")
      .select("id, name")
      .in("product_mode", ["paid_auto", "paid_manual", "service"])
      .order("sort_order", { ascending: true })
      .limit(200),
  ]);

  if (couponsRes.error) {
    return (
      <ErrorState
        title="Chưa tải được bảng mã giảm giá"
        message="Hãy đảm bảo bạn đã chạy migration SQL 0010 trên Supabase trước khi sử dụng phân hệ này."
      />
    );
  }

  return (
    <CouponsAdminClient
      coupons={(couponsRes.data ?? []) as Coupon[]}
      productOptions={productsRes.data ?? []}
    />
  );
}

export default function AdminCouponsPage() {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <CouponsAdminContent />
    </Suspense>
  );
}

import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import {
  OrdersAdminClient,
  type AdminOrderListItem,
} from "@/components/admin/OrdersAdminClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { formatAccountHandle } from "@/lib/auth/username";
import { tryCreateClient } from "@/lib/supabase/server";
import type { OrderStatus } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import { escapeIlikePattern } from "@/lib/utils/store-search";

type RawSearchParams = Record<string, string | string[] | undefined>;

function readParam(params: RawSearchParams, key: string): string {
  const val = params[key];
  if (typeof val === "string") return val.trim();
  if (Array.isArray(val) && typeof val[0] === "string") return val[0].trim();
  return "";
}

async function OrdersAdminContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<RawSearchParams>;
}) {
  const [access, supabase, params] = await Promise.all([
    getAdminPageAccessOrRedirect("manage_orders"),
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
          Không có quyền quản lý đơn hàng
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
        message="Không thể tải danh sách đơn hàng do thiếu cấu hình Supabase."
      />
    );
  }

  const q = readParam(params, "q").slice(0, 100);
  const rawStatus = readParam(params, "status");
  const statusFilter: OrderStatus | "actionable" | "" =
    rawStatus === "actionable" ||
    rawStatus === "pending_approval" ||
    rawStatus === "in_progress" ||
    rawStatus === "completed" ||
    rawStatus === "refunded"
      ? rawStatus
      : "";
  const pageParam = readParam(params, "page");

  const initialPage = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE);

  let matchingUserIds: string[] = [];
  if (q) {
    const userNeedle = q.startsWith("@") ? q.slice(1).trim() : q;
    if (userNeedle.length > 0) {
      const userEscaped = `"%${escapeIlikePattern(userNeedle)}%"`;
      const { data: matchingProfiles } = await supabase
        .from("profiles")
        .select("id")
        .or(`username.ilike.${userEscaped},email.ilike.${userEscaped}`)
        .limit(50);
      matchingUserIds = (matchingProfiles ?? []).map((p) => p.id);
    }
  }

  const buildOrdersQuery = (withCount: boolean) => {
    let query = supabase
      .from("orders")
      .select("*", withCount ? { count: "exact" } : undefined)
      .order("created_at", { ascending: false });

    if (q) {
      const escaped = `"%${escapeIlikePattern(q)}%"`;
      const orParts = [
        `order_code.ilike.${escaped}`,
        `customer_note.ilike.${escaped}`,
      ];
      if (matchingUserIds.length > 0) {
        orParts.push(`user_id.in.(${matchingUserIds.join(",")})`);
      }
      query = query.or(orParts.join(","));
    }
    if (statusFilter === "actionable") {
      query = query.in("status", ["pending_approval", "in_progress"]);
    } else if (statusFilter) {
      query = query.eq("status", statusFilter);
    }
    return query;
  };

  const { data, count, error } = await buildOrdersQuery(true).range(
    initialPage.from,
    initialPage.to
  );

  if (error) {
    return (
      <ErrorState
        title="Lỗi truy vấn đơn hàng"
        message="Không thể tải danh sách đơn hàng lúc này."
      />
    );
  }

  let rows = data ?? [];
  const totalCount = count ?? 0;
  const clamped = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE, totalCount);
  if (totalCount > 0 && clamped.page < initialPage.page) {
    const { data: clampedRows } = await buildOrdersQuery(false).range(
      clamped.from,
      clamped.to
    );
    if (clampedRows) {
      rows = clampedRows;
    }
  }

  const userIds = Array.from(new Set(rows.map((r) => r.user_id)));
  const productIds = Array.from(new Set(rows.map((r) => r.product_id)));

  const [profilesRes, productsRes] = await Promise.all([
    userIds.length > 0
      ? supabase.from("profiles").select("id, username, email").in("id", userIds)
      : Promise.resolve({ data: [] }),
    productIds.length > 0
      ? supabase.from("products").select("id, name").in("id", productIds)
      : Promise.resolve({ data: [] }),
  ]);

  const emailMap = new Map(
    (profilesRes.data ?? []).map((p) => [p.id, `@${formatAccountHandle(p)}`])
  );
  const productMap = new Map(
    (productsRes.data ?? []).map((p) => [p.id, p.name])
  );

  const orders: AdminOrderListItem[] = rows.map((row) => {
    const snapName =
      row.product_snapshot &&
      typeof row.product_snapshot === "object" &&
      !Array.isArray(row.product_snapshot) &&
      typeof (row.product_snapshot as Record<string, unknown>).name === "string"
        ? ((row.product_snapshot as Record<string, unknown>).name as string)
        : null;

    return {
      ...row,
      buyerEmail: emailMap.get(row.user_id) ?? row.user_id,
      productName:
        productMap.get(row.product_id) ?? snapName ?? row.product_id,
    };
  });

  return (
    <OrdersAdminClient
      key={`${q}|${statusFilter}|${clamped.page}`}
      orders={orders}
      searchQuery={q}
      statusFilter={statusFilter}
      currentPage={clamped.page}
      totalPages={clamped.totalPages ?? 1}
      totalItems={totalCount}
    />
  );
}

export default function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <OrdersAdminContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}

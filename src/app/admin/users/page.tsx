import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import {
  UsersAdminClient,
  type AdminUserSummaryStats,
} from "@/components/admin/UsersAdminClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { evaluateStaffAccess, getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import type { UserRole } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import { escapeIlikePattern } from "@/lib/utils/store-search";

type RawSearchParams = Record<string, string | string[] | undefined>;

function readParam(params: RawSearchParams, key: string): string {
  const val = params[key];
  if (typeof val === "string") return val.trim();
  if (Array.isArray(val) && typeof val[0] === "string") return val[0].trim();
  return "";
}

async function UsersAdminContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<RawSearchParams>;
}) {
  const [access, supabase, params] = await Promise.all([
    getAdminPageAccessOrRedirect("manage_users"),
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
          Không có quyền quản lý người dùng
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
        message="Không thể tải danh sách người dùng do thiếu cấu hình Supabase."
      />
    );
  }

  const q = readParam(params, "q").slice(0, 100);
  const rawRole = readParam(params, "role");
  const roleFilter: UserRole | "" =
    rawRole === "member" || rawRole === "staff" || rawRole === "admin"
      ? rawRole
      : "";
  const rawBanned = readParam(params, "banned");
  const bannedFilter =
    rawBanned === "true" || rawBanned === "false" ? rawBanned : "";
  const pageParam = readParam(params, "page");

  const initialPage = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE);

  const buildUsersQuery = (withCount: boolean) => {
    let query = supabase
      .from("profiles")
      .select("*", withCount ? { count: "exact" } : undefined)
      .order("created_at", { ascending: false });

    if (q) {
      const needle = q.startsWith("@") ? q.slice(1).trim() : q;
      if (needle.length > 0) {
        const escaped = `"%${escapeIlikePattern(needle)}%"`;
        query = query.or(
          `username.ilike.${escaped},full_name.ilike.${escaped},email.ilike.${escaped}`
        );
      }
    }
    if (roleFilter) {
      query = query.eq("role", roleFilter);
    }
    if (bannedFilter === "true") {
      query = query.eq("is_banned", true);
    } else if (bannedFilter === "false") {
      query = query.eq("is_banned", false);
    }
    return query;
  };

  const { data, count, error } = await buildUsersQuery(true).range(
    initialPage.from,
    initialPage.to
  );

  if (error) {
    return (
      <ErrorState
        title="Lỗi truy vấn người dùng"
        message="Không thể tải danh sách thành viên lúc này."
      />
    );
  }

  let rows = data ?? [];
  const totalCount = count ?? 0;
  const clamped = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE, totalCount);
  if (totalCount > 0 && clamped.page < initialPage.page) {
    const { data: clampedRows } = await buildUsersQuery(false).range(
      clamped.from,
      clamped.to
    );
    if (clampedRows) {
      rows = clampedRows;
    }
  }
  const userIds = rows.map((r) => r.id);
  const userStats: Record<string, AdminUserSummaryStats> = {};
  for (const uid of userIds) {
    userStats[uid] = {
      totalDepositedVnd: 0,
      totalSpentVnd: 0,
      completedOrdersCount: 0,
      pendingOrdersCount: 0,
    };
  }

  if (userIds.length > 0) {
    const { data: rpcStats, error: rpcError } = await supabase.rpc(
      "admin_get_users_summary_stats",
      { p_user_ids: userIds }
    );

    if (!rpcError && Array.isArray(rpcStats)) {
      for (const item of rpcStats) {
        const entry = userStats[item.user_id];
        if (!entry) continue;
        entry.totalDepositedVnd = Number(item.total_deposited_vnd ?? 0);
        entry.totalSpentVnd = Number(item.total_spent_vnd ?? 0);
        entry.completedOrdersCount = Number(item.completed_orders_count ?? 0);
        entry.pendingOrdersCount = Number(item.pending_orders_count ?? 0);
      }
    } else {
      const [ordersRes, depositsRes] = await Promise.all([
        supabase
          .from("orders")
          .select("user_id, total_amount, status")
          .in("user_id", userIds),
        supabase
          .from("deposits")
          .select("user_id, amount, status")
          .in("user_id", userIds),
      ]);

      for (const ord of ordersRes.data ?? []) {
        const entry = userStats[ord.user_id];
        if (!entry) continue;
        if (ord.status === "completed") {
          entry.completedOrdersCount += 1;
          entry.totalSpentVnd += Number.isFinite(ord.total_amount)
            ? ord.total_amount
            : 0;
        } else if (
          ord.status === "pending_approval" ||
          ord.status === "in_progress"
        ) {
          entry.pendingOrdersCount += 1;
        }
      }
      for (const dep of depositsRes.data ?? []) {
        const entry = userStats[dep.user_id];
        if (!entry) continue;
        if (dep.status === "paid") {
          entry.totalDepositedVnd += Number.isFinite(dep.amount)
            ? dep.amount
            : 0;
        }
      }
    }
  }

  const clientKey = `${q}|${roleFilter}|${bannedFilter}|${clamped.page}`;
  const isOwnerAdmin = access.ctx.profile.role === "admin";
  const canOrders = evaluateStaffAccess(access.ctx.profile, "manage_orders").ok;
  const canDeposits = evaluateStaffAccess(access.ctx.profile, "manage_deposits").ok;

  return (
    <UsersAdminClient
      key={clientKey}
      users={rows}
      userStats={userStats}
      currentUserId={access.ctx.userId}
      isAdmin={isOwnerAdmin}
      permissions={{
        canOrders,
        canDeposits,
        canLedger: true,
      }}
      searchQuery={q}
      roleFilter={roleFilter}
      bannedFilter={bannedFilter}
      currentPage={clamped.page}
      totalPages={clamped.totalPages ?? 1}
      totalItems={totalCount}
    />
  );
}

export default function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <UsersAdminContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}

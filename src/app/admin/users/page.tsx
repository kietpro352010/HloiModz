import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { AdminReadOnlyBanner } from "@/components/admin/AdminReadOnlyBanner";
import {
  UsersAdminClient,
  type AdminUserSummaryStats,
} from "@/components/admin/UsersAdminClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { isOwnerAdmin } from "@/lib/auth/roles";
import { tryCreateClient } from "@/lib/supabase/server";
import type { UserRole } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import { escapePostgrestQuotedIlikePattern } from "@/lib/utils/store-search";

export const metadata: Metadata = {
  title: "Thành viên & Phân quyền | Admin",
};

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
      .not("username", "like", "deleted\\_%")
      .order("created_at", { ascending: false });

    if (q) {
      const needle = q.startsWith("@") ? q.slice(1).trim() : q;
      if (needle.length > 0) {
        const escaped = `"%${escapePostgrestQuotedIlikePattern(needle)}%"`;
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
          .in("user_id", userIds)
          .order("created_at", { ascending: false })
          .limit(500),
        supabase
          .from("deposits")
          .select("user_id, amount, status")
          .in("user_id", userIds)
          .order("created_at", { ascending: false })
          .limit(500),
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
  const owner = isOwnerAdmin(access.ctx.profile);

  return (
    <div className="space-y-4">
      {!owner && (
        <AdminReadOnlyBanner
          title="Chế độ Chỉ xem — Thành viên & Phân quyền"
          description="Bạn có thể theo dõi danh sách khách hàng, số dư ví và lịch sử 360°. Mọi thao tác cộng/trừ ví, khóa/xóa tài khoản hoặc phân quyền chỉ dành cho Chủ cửa hàng (Admin)."
        />
      )}
      <UsersAdminClient
        key={clientKey}
        users={rows}
        userStats={userStats}
        currentUserId={access.ctx.userId}
        isAdmin={owner}
        permissions={{
          canOrders: true,
          canDeposits: true,
          canLedger: true,
        }}
        searchQuery={q}
        roleFilter={roleFilter}
        bannedFilter={bannedFilter}
        currentPage={clamped.page}
        totalPages={clamped.totalPages ?? 1}
        totalItems={totalCount}
      />
    </div>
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

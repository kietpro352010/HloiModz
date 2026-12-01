import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { UsersAdminClient } from "@/components/admin/UsersAdminClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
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
  const clientKey = `${q}|${roleFilter}|${bannedFilter}|${clamped.page}`;

  return (
    <UsersAdminClient
      key={clientKey}
      users={rows}
      currentUserId={access.ctx.userId}
      isAdmin={access.ctx.profile.role === "admin"}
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

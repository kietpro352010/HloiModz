import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import {
  AdminApprovalsClient,
  type StaffApprovalQueueItem,
} from "@/components/admin/AdminApprovalsClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import {
  getStaffApprovalPolicy,
  STAFF_ACTION_TYPE_LABELS,
} from "@/lib/admin/staff-approvals";
import { getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import { isOwnerAdmin } from "@/lib/auth/roles";
import { formatAccountHandle } from "@/lib/auth/username";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Kiểm duyệt Quản trị viên | Admin",
};

async function ApprovalsAdminContent() {
  const [access, supabase, policy] = await Promise.all([
    getAdminPageAccessOrRedirect(),
    tryCreateClient(),
    getStaffApprovalPolicy(),
  ]);

  if (!access.allowed) {
    forbidden();
  }

  if (!supabase) {
    return (
      <ErrorState
        title="Chưa cấu hình cơ sở dữ liệu"
        message="Không thể tải hàng đợi kiểm duyệt lúc này."
      />
    );
  }

  const owner = isOwnerAdmin(access.ctx.profile);
  const query = supabase
    .from("staff_change_requests")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  const { data: rows, error } = owner
    ? await query
    : await query.eq("requester_id", access.ctx.userId);

  if (error) {
    return (
      <ErrorState
        title="Chưa khởi tạo bảng kiểm duyệt"
        message="Hãy đảm bảo migration SQL 0038 đã được áp dụng lên Supabase."
      />
    );
  }

  const requestRows = rows ?? [];
  const profileIds = Array.from(
    new Set(
      requestRows
        .flatMap((r) => [r.requester_id, r.reviewed_by])
        .filter((id): id is string => Boolean(id))
    )
  );

  const lookupDb = tryCreateAdminClient() ?? supabase;
  const { data: profiles } =
    profileIds.length > 0
      ? await lookupDb
          .from("profiles")
          .select("id, username, email")
          .in("id", profileIds)
      : { data: [] };

  const handleMap = new Map(
    (profiles ?? []).map((p) => [p.id, formatAccountHandle(p)])
  );

  const items: StaffApprovalQueueItem[] = requestRows.map((r) => ({
    id: r.id,
    requesterId: r.requester_id,
    requesterHandle: handleMap.get(r.requester_id) ?? "staff",
    category: r.category,
    actionType: r.action_type,
    actionLabel: STAFF_ACTION_TYPE_LABELS[r.action_type] ?? r.action_type,
    targetType: r.target_type,
    targetId: r.target_id,
    title: r.title,
    payload: r.payload,
    requesterNote: r.requester_note,
    status: r.status,
    reviewerHandle: r.reviewed_by ? (handleMap.get(r.reviewed_by) ?? "admin") : null,
    reviewedAt: r.reviewed_at,
    reviewNote: r.review_note,
    createdAt: r.created_at,
  }));

  return (
    <AdminApprovalsClient
      isOwnerAdmin={owner}
      currentUserId={access.ctx.userId}
      initialPolicy={policy}
      requests={items}
    />
  );
}

export default function AdminApprovalsPage() {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <ApprovalsAdminContent />
    </Suspense>
  );
}

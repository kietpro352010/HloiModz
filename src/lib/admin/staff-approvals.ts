import "server-only";
import { revalidatePath } from "next/cache";
import { writeAdminAuditLog } from "@/lib/admin/audit";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import { DEFAULT_STAFF_APPROVAL_POLICY } from "@/lib/settings/defaults";
import { getLiveSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import type { Database, Json } from "@/lib/supabase/types";
import type { StaffApprovalPolicy } from "@/lib/validation/settings";
import type { SupabaseClient } from "@supabase/supabase-js";

export type StaffChangeCategory =
  | "key_pool"
  | "product"
  | "order_delivery"
  | "money_request";

export type StaffChangeTargetType =
  | "product"
  | "key_pool"
  | "order"
  | "deposit"
  | "user";

export type StaffChangeStatus =
  | "pending"
  | "processing"
  | "approved"
  | "rejected"
  | "cancelled";

export type StaffChangeActionType =
  | "key_pool_create"
  | "key_pool_update"
  | "key_pool_delete"
  | "key_pool_import"
  | "key_pool_clear"
  | "key_pool_link_product"
  | "product_keys_import"
  | "product_key_delete"
  | "product_keys_clear"
  | "product_create"
  | "product_update"
  | "product_quick_update"
  | "product_toggle_flag"
  | "order_approve_delivery"
  | "deposit_approve"
  | "deposit_reject"
  | "order_refund"
  | "balance_adjust"
  | "unmatched_reconcile";

export const STAFF_CATEGORY_LABELS: Record<StaffChangeCategory, string> = {
  key_pool: "Kho Key & Acc Random",
  product: "Sản phẩm & Giá",
  order_delivery: "Bàn giao đơn hàng",
  money_request: "Đề xuất Tài chính (Luôn cần Admin)",
};

export const STAFF_ACTION_TYPE_LABELS: Record<string, string> = {
  key_pool_create: "Tạo kho key / Acc mới",
  key_pool_update: "Sửa thông tin kho key",
  key_pool_delete: "Xóa kho key",
  key_pool_import: "Nạp key / Acc vào kho tạo sẵn",
  key_pool_clear: "Dọn key chưa bán trong kho",
  key_pool_link_product: "Gán / gỡ kho key cho sản phẩm",
  product_keys_import: "Nạp key / Acc trực tiếp vào sản phẩm",
  product_key_delete: "Xóa 1 key chưa bán khỏi kho",
  product_keys_clear: "Dọn toàn bộ key chưa bán của sản phẩm",
  product_create: "Tạo sản phẩm / gói dịch vụ mới",
  product_update: "Cập nhật thông tin sản phẩm",
  product_quick_update: "Cập nhật nhanh giá / tồn kho",
  product_toggle_flag: "Bật / tắt hiển thị hoặc mở bán sản phẩm",
  order_approve_delivery: "Bàn giao & hoàn tất đơn hàng thủ công",
  deposit_approve: "Đề xuất duyệt nạp tiền / thẻ cào",
  deposit_reject: "Đề xuất từ chối phiếu nạp tiền",
  order_refund: "Đề xuất hoàn tiền đơn hàng về ví khách",
  balance_adjust: "Đề xuất cộng / trừ số dư ví khách",
  unmatched_reconcile: "Đề xuất đối soát chuyển khoản lệch",
};

export const STAFF_REQUEST_STATUS_LABELS: Record<StaffChangeStatus, string> = {
  pending: "Chờ Admin duyệt",
  processing: "Đang xử lý",
  approved: "Đã duyệt",
  rejected: "Từ chối",
  cancelled: "Đã tự hủy",
};

export async function getStaffApprovalPolicy(): Promise<StaffApprovalPolicy> {
  try {
    const settings = await getLiveSiteSettings();
    const policy = settings.staff_approval_policy;
    return {
      key_pool_mode: policy?.key_pool_mode === "auto" ? "auto" : "manual",
      product_mode: policy?.product_mode === "auto" ? "auto" : "manual",
      order_delivery_mode:
        policy?.order_delivery_mode === "auto" ? "auto" : "manual",
    };
  } catch {
    return { ...DEFAULT_STAFF_APPROVAL_POLICY };
  }
}

export function isDomainAutoForStaff(
  policy: StaffApprovalPolicy,
  category: StaffChangeCategory
): boolean {
  if (category === "money_request") return false;
  if (category === "key_pool") return policy.key_pool_mode === "auto";
  if (category === "product") return policy.product_mode === "auto";
  if (category === "order_delivery") {
    return policy.order_delivery_mode === "auto";
  }
  return false;
}

export function maskSingleKeyLine(rawLine: string): string {
  const trimmed = rawLine.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 6) return `${trimmed.slice(0, 2)}••••`;
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-2)}`;
}

export function buildKeyLinesPreview(
  rawLines: readonly string[],
  maxSamples = 5
): { count: number; samples: string[] } {
  const clean = rawLines.map((l) => l.trim()).filter(Boolean);
  return {
    count: clean.length,
    samples: clean.slice(0, maxSamples).map(maskSingleKeyLine),
  };
}

export interface CreateStaffChangeRequestInput {
  supabase: SupabaseClient<Database>;
  requesterId: string;
  requesterUsername: string;
  category: StaffChangeCategory;
  actionType: StaffChangeActionType;
  targetType: StaffChangeTargetType;
  targetId?: string | null;
  title: string;
  payload: Json;
  requesterNote?: string;
}

export async function createStaffChangeRequest(
  input: CreateStaffChangeRequestInput
): Promise<
  | { ok: true; requestId: string; message: string }
  | { ok: false; message: string }
> {
  const cleanTitle = input.title.trim().slice(0, 180) || "Đề xuất chờ Admin duyệt";
  const cleanNote = (input.requesterNote ?? "").trim().slice(0, 500);

  const { data, error } = await input.supabase
    .from("staff_change_requests")
    .insert({
      requester_id: input.requesterId,
      category: input.category,
      action_type: input.actionType,
      target_type: input.targetType,
      target_id: input.targetId ?? null,
      title: cleanTitle,
      payload: input.payload,
      requester_note: cleanNote,
      status: "pending",
    })
    .select("id")
    .single();

  if (error || !data) {
    return {
      ok: false,
      message:
        "Không thể gửi đề xuất lên hàng đợi Admin duyệt. Vui lòng thử lại sau.",
    };
  }

  const auditDb = tryCreateAdminClient() ?? input.supabase;
  await writeAdminAuditLog(auditDb, {
    actorId: input.requesterId,
    action: "staff_submit_change_request",
    targetType: "staff_change_request",
    targetId: data.id,
    oldData: null,
    newData: {
      category: input.category,
      action_type: input.actionType,
      target_type: input.targetType,
      target_id: input.targetId ?? null,
      title: cleanTitle,
    },
    reason: cleanNote || undefined,
  });

  void dispatchAdminAlert({
    kind: input.category === "money_request" ? "deposit" : "order",
    title: `Đề xuất mới từ Quản trị viên @${input.requesterUsername}`,
    lines: [
      `Nhóm: ${STAFF_CATEGORY_LABELS[input.category]}`,
      `Nội dung: ${cleanTitle}`,
      ...(cleanNote ? [`Ghi chú: ${cleanNote}`] : []),
      "Vào mục Kiểm duyệt (/admin/approvals) để duyệt hoặc từ chối.",
    ],
  }).catch(() => undefined);

  try {
    revalidatePath("/admin/approvals");
    revalidatePath("/admin");
  } catch {
    // Safe outside Next.js request lifecycle
  }

  return {
    ok: true,
    requestId: data.id,
    message:
      "Đã gửi đề xuất lên hàng đợi chờ Admin duyệt (xem trạng thái tại mục Kiểm duyệt).",
  };
}

import type { StaffPermissions } from "@/lib/supabase/types";

export type AdminUiRole = "member" | "seller" | "admin";

type RoleLikeProfile = {
  role?: string | null;
  staff_permissions?: unknown;
  username?: string | null;
};

function toPlainRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

/**
 * Returns true if the account is a Seller Partner (stored in DB as role='staff'
 * with staff_permissions.is_seller === true and zero DB manage_* flags).
 */
export function isSellerProfile(
  profile: RoleLikeProfile | null | undefined
): boolean {
  if (!profile) return false;
  if (profile.role === "seller") return true;
  if (profile.role !== "staff") return false;
  const perms = toPlainRecord(profile.staff_permissions);
  return perms?.is_seller === true;
}

/**
 * Returns true for anonymized tombstone records created when deleting an account
 * that had historical immutable wallet ledger entries.
 */
export function isDeletedTombstoneProfile(
  profile: RoleLikeProfile | null | undefined
): boolean {
  if (!profile) return false;
  if (
    typeof profile.username === "string" &&
    profile.username.toLowerCase().startsWith("deleted_")
  ) {
    return true;
  }
  const perms = toPlainRecord(profile.staff_permissions);
  return perms?.is_deleted === true;
}

export function resolveAdminUiRole(
  profile: RoleLikeProfile | null | undefined
): AdminUiRole {
  if (!profile) return "member";
  if (profile.role === "admin") return "admin";
  if (isSellerProfile(profile) || profile.role === "staff") return "seller";
  return "member";
}

export function getUserRoleBadgeLabel(
  profile: RoleLikeProfile | null | undefined
): string {
  if (!profile) return "Khách hàng";
  if (profile.role === "admin") return "Quản trị viên";
  if (isSellerProfile(profile)) return "Seller (Đối tác)";
  if (profile.role === "staff") return "Nhân viên";
  return "Khách hàng";
}

export function extractStaffPermissionsMap(
  raw: unknown
): Partial<Record<keyof StaffPermissions | "is_seller" | "is_deleted", boolean>> {
  const rec = toPlainRecord(raw);
  if (!rec) return {};
  const result: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(rec)) {
    if (v === true) {
      result[k] = true;
    }
  }
  return result as Partial<
    Record<keyof StaffPermissions | "is_seller" | "is_deleted", boolean>
  >;
}

export function getProductSellerInfo(productOrSpecs: unknown): {
  sellerId: string | null;
  sellerHandle: string | null;
} {
  const obj = toPlainRecord(productOrSpecs);
  if (!obj) {
    return { sellerId: null, sellerHandle: null };
  }
  const specs =
    "product_specs" in obj
      ? toPlainRecord(obj.product_specs)
      : obj;
  if (!specs) {
    return { sellerId: null, sellerHandle: null };
  }
  const rawSellerId =
    typeof specs.seller_id === "string" ? specs.seller_id.trim() : "";
  const rawSellerHandle =
    typeof specs.seller_handle === "string" ? specs.seller_handle.trim() : "";

  return {
    sellerId: rawSellerId.length > 0 ? rawSellerId : null,
    sellerHandle: rawSellerHandle.length > 0 ? rawSellerHandle : null,
  };
}

export function isProductOwnedBySeller(
  productOrSpecs: unknown,
  sellerUserId: string | null | undefined
): boolean {
  if (!sellerUserId) return false;
  const { sellerId } = getProductSellerInfo(productOrSpecs);
  return sellerId === sellerUserId;
}

export type SellerProductApprovalStatus = "pending" | "approved" | "rejected";

export interface SellerProductApprovalInfo {
  isSellerProduct: boolean;
  status: SellerProductApprovalStatus;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  rejectionReason: string | null;
}

export function getProductSellerApproval(
  productOrSpecs: unknown
): SellerProductApprovalInfo {
  const { sellerId } = getProductSellerInfo(productOrSpecs);
  if (!sellerId) {
    return {
      isSellerProduct: false,
      status: "approved",
      submittedAt: null,
      reviewedAt: null,
      reviewedBy: null,
      rejectionReason: null,
    };
  }

  const obj = toPlainRecord(productOrSpecs);
  const specs =
    obj && "product_specs" in obj
      ? toPlainRecord(obj.product_specs)
      : obj;

  const rawStatus = specs?.seller_approval_status;
  const submittedAt =
    typeof specs?.seller_submitted_at === "string" &&
    specs.seller_submitted_at.trim()
      ? specs.seller_submitted_at.trim()
      : null;
  const reviewedAt =
    typeof specs?.seller_reviewed_at === "string" &&
    specs.seller_reviewed_at.trim()
      ? specs.seller_reviewed_at.trim()
      : null;
  const reviewedBy =
    typeof specs?.seller_reviewed_by === "string" &&
    specs.seller_reviewed_by.trim()
      ? specs.seller_reviewed_by.trim()
      : null;
  const rejectionReason =
    typeof specs?.seller_rejection_reason === "string" &&
    specs.seller_rejection_reason.trim()
      ? specs.seller_rejection_reason.trim()
      : null;

  if (
    rawStatus === "pending" ||
    rawStatus === "approved" ||
    rawStatus === "rejected"
  ) {
    return {
      isSellerProduct: true,
      status: rawStatus,
      submittedAt,
      reviewedAt,
      reviewedBy,
      rejectionReason,
    };
  }

  // Backward compatibility for legacy Seller products created before approval workflow
  const legacyVisible = obj?.is_visible === true;
  return {
    isSellerProduct: true,
    status: legacyVisible ? "approved" : "pending",
    submittedAt,
    reviewedAt,
    reviewedBy,
    rejectionReason,
  };
}

export interface OrderSellerSettlement {
  seller_id: string;
  seller_handle: string;
  status: "pending_admin_review" | "settled";
  reported_at: string;
  reported_by: string;
  settled_at: string | null;
  settled_by: string | null;
  settled_amount: number | null;
  settlement_note: string | null;
}

export function parseOrderSellerSettlement(
  productSnapshot: unknown
): OrderSellerSettlement | null {
  const snap = toPlainRecord(productSnapshot);
  if (!snap) return null;
  const raw = toPlainRecord(snap.seller_settlement);
  if (!raw) return null;

  const sellerId =
    typeof raw.seller_id === "string" ? raw.seller_id.trim() : "";
  const status = raw.status;
  if (
    !sellerId ||
    (status !== "pending_admin_review" && status !== "settled")
  ) {
    return null;
  }

  const sellerHandle =
    typeof raw.seller_handle === "string" && raw.seller_handle.trim()
      ? raw.seller_handle.trim()
      : "seller";
  const reportedAt =
    typeof raw.reported_at === "string" ? raw.reported_at : "";
  const reportedBy =
    typeof raw.reported_by === "string" ? raw.reported_by : sellerId;
  const settledAt =
    typeof raw.settled_at === "string" && raw.settled_at.trim()
      ? raw.settled_at
      : null;
  const settledBy =
    typeof raw.settled_by === "string" && raw.settled_by.trim()
      ? raw.settled_by
      : null;
  const settledAmount =
    typeof raw.settled_amount === "number" &&
    Number.isFinite(raw.settled_amount)
      ? Math.max(0, Math.trunc(raw.settled_amount))
      : null;
  const settlementNote =
    typeof raw.settlement_note === "string" && raw.settlement_note.trim()
      ? raw.settlement_note.trim()
      : null;

  return {
    seller_id: sellerId,
    seller_handle: sellerHandle,
    status,
    reported_at: reportedAt,
    reported_by: reportedBy,
    settled_at: settledAt,
    settled_by: settledBy,
    settled_amount: settledAmount,
    settlement_note: settlementNote,
  };
}

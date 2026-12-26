import type { StaffPermissions } from "@/lib/supabase/types";

/**
 * 3-role hierarchy for KetStore:
 * - `admin`  → Admin (Chủ cửa hàng — Toàn quyền tối cao)
 * - `staff`  → Quản trị viên (Thấp hơn Admin — Theo dõi toàn bộ cửa hàng Read-Only, hỗ trợ khách, và gửi đề xuất/thao tác theo chế độ Duyệt/Auto)
 * - `member` → Khách hàng
 */
export type AdminUiRole = "member" | "staff" | "admin";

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

/** True strictly for Owner Admin (`role === "admin"`). */
export function isOwnerAdmin(
  profile: RoleLikeProfile | null | undefined
): boolean {
  return profile?.role === "admin";
}

/** True for Quản trị viên (`role === "staff"` — subordinate to Owner Admin). */
export function isManagerProfile(
  profile: RoleLikeProfile | null | undefined
): boolean {
  return profile?.role === "staff";
}

/** True for either Owner Admin (`admin`) or Quản trị viên (`staff`). */
export function isStaffOrAdminProfile(
  profile: RoleLikeProfile | null | undefined
): boolean {
  return profile?.role === "admin" || profile?.role === "staff";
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
  if (profile.role === "staff") return "staff";
  return "member";
}

export function getUserRoleBadgeLabel(
  profile: RoleLikeProfile | null | undefined
): string {
  if (!profile) return "Khách hàng";
  if (profile.role === "admin") return "Admin";
  if (profile.role === "staff") return "Quản trị viên";
  return "Khách hàng";
}

export function extractStaffPermissionsMap(
  raw: unknown
): Partial<Record<keyof StaffPermissions | "is_deleted", boolean>> {
  const rec = toPlainRecord(raw);
  if (!rec) return {};
  const result: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(rec)) {
    if (v === true && k !== "is_seller") {
      result[k] = true;
    }
  }
  return result as Partial<
    Record<keyof StaffPermissions | "is_deleted", boolean>
  >;
}

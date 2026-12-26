import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { isDeletedTombstoneProfile } from "@/lib/auth/roles";
import { formatAccountHandle } from "@/lib/auth/username";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Profile, StaffPermissionKey } from "@/lib/supabase/types";
import { sanitizeNextPath } from "@/lib/utils/redirect";

export type StaffAccessResult =
  | { ok: true }
  | {
      ok: false;
      status: 401 | 403;
      code: "UNAUTHORIZED" | "ACCOUNT_BANNED" | "FORBIDDEN";
    };

export class AuthorizationError extends Error {
  readonly status: 401 | 403;
  readonly code: string;

  constructor(
    message: string,
    status: 401 | 403 = 403,
    code = "FORBIDDEN"
  ) {
    super(message);
    this.name = "AuthorizationError";
    this.status = status;
    this.code = code;
  }
}

export interface AuthContext {
  userId: string;
  username: string;
  email: string;
  profile: Profile;
  hasRecoveryPin?: boolean;
  recoveryPinUpdatedAt?: string | null;
}

/**
 * Evaluates access under the hardened 3-role hierarchy (`admin` > `staff` Quản trị viên > `member`):
 * - `admin` (Chủ cửa hàng): full access everywhere.
 * - `staff` (Quản trị viên): can enter ALL `/admin/*` pages for Read-Only monitoring,
 *   customer support tickets, and workflow-gated actions (subject to `staff_approval_policy`).
 *   Direct Owner-only mutations (`manage_settings`, `manage_theme`, `manage_music`,
 *   `manage_users`, `manage_deposits`, `manage_reviews`) are STRICTLY restricted to `admin`.
 */
export function evaluateStaffAccess(
  profile: Pick<
    Profile,
    "id" | "role" | "is_banned" | "staff_permissions"
  > | null,
  requiredPermission?: StaffPermissionKey
): StaffAccessResult {
  if (!profile) {
    return { ok: false, status: 401, code: "UNAUTHORIZED" };
  }

  if (profile.is_banned) {
    return { ok: false, status: 403, code: "ACCOUNT_BANNED" };
  }

  if (profile.role === "admin") {
    return { ok: true };
  }

  if (profile.role === "staff") {
    // Quản trị viên may enter monitoring pages (no specific write perm) and
    // workflow-gated operational domains (orders/tickets, products, keys).
    // Hard store setup, user administration, and money approval are Owner-Admin ONLY.
    if (
      !requiredPermission ||
      requiredPermission === "manage_orders" ||
      requiredPermission === "manage_products" ||
      requiredPermission === "manage_keys"
    ) {
      return { ok: true };
    }
    return { ok: false, status: 403, code: "FORBIDDEN" };
  }

  return { ok: false, status: 403, code: "FORBIDDEN" };
}

function isBannedSupabaseAuthError(authError: unknown): boolean {
  if (!authError || typeof authError !== "object") {
    return false;
  }
  const code = (authError as { code?: unknown }).code;
  if (typeof code === "string" && code.toLowerCase() === "user_banned") {
    return true;
  }
  const msg = (authError as { message?: unknown }).message;
  return (
    typeof msg === "string" &&
    /\buser[_\s]+is[_\s]+banned\b|\buser_banned\b/i.test(msg)
  );
}

const getAuthResolution = cache(
  async (): Promise<{ ctx: AuthContext | null; isBannedSession: boolean }> => {
    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ctx: null, isBannedSession: false };
    }

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        ctx: null,
        isBannedSession: isBannedSupabaseAuthError(authError),
      };
    }

    const { data: profileRow, error: profileError } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError || !profileRow) {
      return { ctx: null, isBannedSession: false };
    }

    if (isDeletedTombstoneProfile(profileRow)) {
      return { ctx: null, isBannedSession: true };
    }

    let profile = profileRow;
    const bootstrapEmail = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
    const normalizedEmail = (user.email ?? profile.email).trim().toLowerCase();

    if (
      profile.role === "member" &&
      !profile.is_banned &&
      bootstrapEmail &&
      bootstrapEmail === normalizedEmail
    ) {
      try {
        const admin = tryCreateAdminClient();
        if (admin) {
          const { data } = await admin.rpc("bootstrap_initial_admin", {
            p_user_id: user.id,
            p_expected_email: bootstrapEmail,
          });

          if (
            data &&
            typeof data === "object" &&
            !Array.isArray(data) &&
            (data as Record<string, unknown>).promoted === true
          ) {
            profile = { ...profile, role: "admin" };
          }
        }
      } catch {
        // Ignore transient bootstrap errors
      }
    }

    const effectiveEmail = user.email ?? profile.email;
    const rawPin = user.user_metadata?.recovery_pin_v1 as
      | { hash?: unknown; updated_at?: unknown }
      | undefined;
    const hasRecoveryPin =
      typeof rawPin?.hash === "string" && rawPin.hash.length >= 32;
    const recoveryPinUpdatedAt =
      typeof rawPin?.updated_at === "string" ? rawPin.updated_at : null;

    return {
      ctx: {
        userId: user.id,
        username: formatAccountHandle({
          username: profile.username,
          email: effectiveEmail,
        }),
        email: effectiveEmail,
        profile,
        hasRecoveryPin,
        recoveryPinUpdatedAt,
      },
      isBannedSession: false,
    };
  }
);

export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const { ctx } = await getAuthResolution();
  return ctx;
});

export async function requireUser(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) {
    throw new AuthorizationError(
      "Vui lòng đăng nhập để tiếp tục.",
      401,
      "UNAUTHORIZED"
    );
  }

  if (ctx.profile.is_banned) {
    throw new AuthorizationError(
      "Tài khoản của bạn đã bị khóa.",
      403,
      "ACCOUNT_BANNED"
    );
  }

  return ctx;
}

/** Requires either Owner Admin (`admin`) or Quản trị viên (`staff`). */
export async function requireStaff(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  const access = evaluateStaffAccess(ctx?.profile ?? null);

  if (!access.ok) {
    throw new AuthorizationError(
      access.status === 401
        ? "Vui lòng đăng nhập để tiếp tục."
        : access.code === "ACCOUNT_BANNED"
          ? "Tài khoản của bạn đã bị khóa."
          : "Bạn không có quyền truy cập khu vực quản trị.",
      access.status,
      access.code
    );
  }

  return ctx!;
}

/** Requires strictly Owner Admin (`role === "admin"`). Blocks Quản trị viên (`staff`). */
export async function requireOwnerAdmin(): Promise<AuthContext> {
  const ctx = await requireStaff();
  if (ctx.profile.role !== "admin") {
    throw new AuthorizationError(
      "Thao tác này chỉ dành cho Admin chính (Chủ cửa hàng). Quản trị viên chỉ được phép theo dõi hoặc gửi đề xuất chờ Admin duyệt.",
      403,
      "FORBIDDEN"
    );
  }
  return ctx;
}

export async function requirePermission(
  permission: StaffPermissionKey
): Promise<AuthContext> {
  const ctx = await getAuthContext();
  const access = evaluateStaffAccess(ctx?.profile ?? null, permission);

  if (!access.ok) {
    throw new AuthorizationError(
      access.status === 401
        ? "Vui lòng đăng nhập để tiếp tục."
        : access.code === "ACCOUNT_BANNED"
          ? "Tài khoản của bạn đã bị khóa."
          : "Thao tác này chỉ dành cho Admin chính (Chủ cửa hàng).",
      access.status,
      access.code
    );
  }

  return ctx!;
}

export async function requireUserOrRedirect(
  nextPath = "/account"
): Promise<AuthContext> {
  await connection();
  const { ctx, isBannedSession } = await getAuthResolution();
  if (isBannedSession) {
    redirect("/login?error=account_banned");
  }
  if (!ctx) {
    const safeNext = sanitizeNextPath(nextPath, "/account");
    redirect(`/login?next=${encodeURIComponent(safeNext)}`);
  }

  if (ctx.profile.is_banned) {
    redirect("/login?error=account_banned");
  }

  return ctx;
}

export type AdminPageAccess =
  | { allowed: true; ctx: AuthContext }
  | { allowed: false; code: "ACCOUNT_BANNED" | "FORBIDDEN"; ctx: AuthContext };

/**
 * Page-level access check for `/admin/*`:
 * Both Owner Admin (`admin`) and Quản trị viên (`staff`) can view all `/admin/*`
 * monitoring pages (with sensitive setup/money controls locked to Read-Only for `staff`).
 */
export async function getAdminPageAccessOrRedirect(
  _requiredPermission?: StaffPermissionKey
): Promise<AdminPageAccess> {
  void _requiredPermission;
  await connection();
  const { ctx, isBannedSession } = await getAuthResolution();
  if (isBannedSession) {
    redirect("/login?error=account_banned");
  }
  if (!ctx) {
    redirect("/login?next=%2Fadmin");
  }

  const access = evaluateStaffAccess(ctx.profile);
  if (!access.ok) {
    return {
      allowed: false,
      code: access.code === "ACCOUNT_BANNED" ? "ACCOUNT_BANNED" : "FORBIDDEN",
      ctx,
    };
  }

  return { allowed: true, ctx };
}

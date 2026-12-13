import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { isDeletedTombstoneProfile, isSellerProfile } from "@/lib/auth/roles";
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
    if (isSellerProfile(profile)) {
      if (
        !requiredPermission ||
        requiredPermission === "manage_products" ||
        requiredPermission === "manage_keys" ||
        requiredPermission === "manage_orders"
      ) {
        return { ok: true };
      }
      return { ok: false, status: 403, code: "FORBIDDEN" };
    }

    if (!requiredPermission) {
      return { ok: true };
    }

    const perms = profile.staff_permissions;
    if (
      perms &&
      typeof perms === "object" &&
      !Array.isArray(perms) &&
      (perms as Record<string, unknown>)[requiredPermission] === true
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
        // Bỏ qua an toàn nếu RPC chưa tồn tại hoặc xảy ra lỗi tạm thời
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
          : `Bạn không có quyền thực hiện thao tác này (${permission}).`,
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

export async function getAdminPageAccessOrRedirect(
  requiredPermission?: StaffPermissionKey
): Promise<AdminPageAccess> {
  await connection();
  const { ctx, isBannedSession } = await getAuthResolution();
  if (isBannedSession) {
    redirect("/login?error=account_banned");
  }
  if (!ctx) {
    redirect("/login?next=%2Fadmin");
  }

  const access = evaluateStaffAccess(ctx.profile, requiredPermission);
  if (!access.ok) {
    return {
      allowed: false,
      code: access.code === "ACCOUNT_BANNED" ? "ACCOUNT_BANNED" : "FORBIDDEN",
      ctx,
    };
  }

  return { allowed: true, ctx };
}

import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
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
  email: string;
  profile: Profile;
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

export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const supabase = await tryCreateClient();
  if (!supabase) {
    return null;
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return null;
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile) {
    return null;
  }

  return {
    userId: user.id,
    email: user.email ?? profile.email,
    profile,
  };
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
  const ctx = await getAuthContext();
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
  const ctx = await getAuthContext();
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

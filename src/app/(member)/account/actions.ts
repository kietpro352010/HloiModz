"use server";

import crypto from "node:crypto";
import { createClient as createSupabaseJsClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import { getPublicSupabaseEnv } from "@/lib/supabase/url";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import {
  strongPasswordSchema,
  updateRecoveryPinSchema,
  type UpdateRecoveryPinInput,
} from "@/lib/validation/auth";
import {
  profileUpdateSchema,
  type ProfileUpdateInput,
} from "@/lib/validation/payment";
import { z } from "@/lib/validation/zod-config";

export interface AccountActionResult {
  ok: boolean;
  message: string;
  fieldErrors?: Record<string, string[]>;
  profile?: {
    full_name: string;
    avatar_url: string | null;
  };
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export interface ChangePasswordActionResult {
  ok: boolean;
  message: string;
  fieldErrors?: Record<string, string[]>;
}

export interface UpdateRecoveryPinActionResult {
  ok: boolean;
  message: string;
  fieldErrors?: Record<string, string[]>;
  updatedAt?: string;
}

function createRecoveryPinRecord(pin: string) {
  const saltBuf = crypto.randomBytes(16);
  const hashBuf = crypto.scryptSync(pin, saltBuf, 32);
  return {
    salt: saltBuf.toString("hex"),
    hash: hashBuf.toString("hex"),
    updated_at: new Date().toISOString(),
  };
}

const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Vui lòng nhập mật khẩu hiện tại.")
      .max(128, "Mật khẩu tối đa 128 ký tự."),
    newPassword: strongPasswordSchema,
    confirmPassword: z
      .string()
      .min(1, "Vui lòng nhập lại mật khẩu mới.")
      .max(128, "Mật khẩu tối đa 128 ký tự."),
  })
  .refine((data) => data.confirmPassword === data.newPassword, {
    message: "Mật khẩu xác nhận không khớp.",
    path: ["confirmPassword"],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: "Mật khẩu mới phải khác mật khẩu hiện tại.",
    path: ["newPassword"],
  });

export async function updateProfileAction(
  input: ProfileUpdateInput
): Promise<AccountActionResult> {
  try {
    const ctx = await requireUser();

    const rl = await checkRateLimit("purchase", `profile-update:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Bạn cập nhật hồ sơ quá nhanh. Vui lòng thử lại sau ít giây.",
      };
    }

    const parsed = profileUpdateSchema.safeParse(input);
    if (!parsed.success) {
      const fieldErrors: Record<string, string[]> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "_form");
        const list = fieldErrors[key] ?? [];
        list.push(issue.message);
        fieldErrors[key] = list;
      }

      return {
        ok: false,
        message: "Vui lòng kiểm tra lại thông tin hồ sơ.",
        fieldErrors,
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return {
        ok: false,
        message: "Chưa cấu hình kết nối Supabase.",
      };
    }

    // Update ONLY safe columns allowed by RLS and column-level GRANT UPDATE.
    const { data, error } = await supabase
      .from("profiles")
      .update({
        full_name: parsed.data.full_name,
        avatar_url: parsed.data.avatar_url,
      })
      .eq("id", ctx.userId)
      .select("full_name, avatar_url")
      .single();

    if (error || !data) {
      return {
        ok: false,
        message: "Không thể cập nhật thông tin tài khoản. Vui lòng thử lại.",
      };
    }

    try {
      revalidatePath("/account");
      revalidatePath("/orders");
      revalidatePath("/deposit");
      revalidatePath("/tickets");
    } catch {
      // Ignore outside Next.js request context
    }

    return {
      ok: true,
      message: "Cập nhật thông tin hồ sơ thành công.",
      profile: {
        full_name: data.full_name,
        avatar_url: data.avatar_url,
      },
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return {
        ok: false,
        message: err.message,
      };
    }
    return {
      ok: false,
      message: "Đã xảy ra lỗi hệ thống khi cập nhật hồ sơ.",
    };
  }
}

function mapZodIssues(
  issues: { path: PropertyKey[]; message: string }[]
): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "_form");
    const list = fieldErrors[key] ?? [];
    list.push(issue.message);
    fieldErrors[key] = list;
  }
  return fieldErrors;
}

export async function changePasswordAction(
  input: ChangePasswordInput
): Promise<ChangePasswordActionResult> {
  try {
    const ctx = await requireUser();

    const rl = await checkRateLimit("auth", `change-pw:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Bạn thao tác quá nhanh. Vui lòng thử lại sau 1 phút.",
      };
    }

    const parsed = changePasswordSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ??
          "Vui lòng kiểm tra lại thông tin mật khẩu.",
        fieldErrors: mapZodIssues(parsed.error.issues),
      };
    }

    const env = getPublicSupabaseEnv();
    if (!env) {
      return {
        ok: false,
        message: "Chưa cấu hình kết nối Supabase.",
      };
    }

    const verifierClient = createSupabaseJsClient<Database>(env.url, env.anonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    try {
      const { data: verifyData, error: verifyError } =
        await verifierClient.auth.signInWithPassword({
          email: ctx.email,
          password: parsed.data.currentPassword,
        });

      if (verifyError || !verifyData.user) {
        return {
          ok: false,
          message: "Mật khẩu hiện tại không chính xác.",
          fieldErrors: {
            currentPassword: ["Mật khẩu hiện tại không chính xác."],
          },
        };
      }
    } finally {
      await verifierClient.auth
        .signOut({ scope: "local" })
        .catch(() => undefined);
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return {
        ok: false,
        message: "Chưa cấu hình kết nối Supabase.",
      };
    }

    const { error: updateError } = await supabase.auth.updateUser({
      password: parsed.data.newPassword,
    });

    if (updateError) {
      return {
        ok: false,
        message:
          "Không thể cập nhật mật khẩu mới. Vui lòng chọn mật khẩu mạnh hơn hoặc thử lại.",
      };
    }

    await supabase.auth.signOut({ scope: "others" }).catch(() => undefined);

    try {
      revalidatePath("/account");
    } catch {
      // Ignore outside Next.js request context
    }

    return {
      ok: true,
      message:
        "Đổi mật khẩu tài khoản thành công. Các thiết bị khác đã được đăng xuất an toàn.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return {
        ok: false,
        message: err.message,
      };
    }
    return {
      ok: false,
      message: "Đã xảy ra lỗi hệ thống khi đổi mật khẩu.",
    };
  }
}

export async function updateRecoveryPinAction(
  input: UpdateRecoveryPinInput
): Promise<UpdateRecoveryPinActionResult> {
  try {
    const ctx = await requireUser();

    const rl = await checkRateLimit("auth", `recovery-pin:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Bạn thao tác quá nhanh. Vui lòng thử lại sau 1 phút.",
      };
    }

    const parsed = updateRecoveryPinSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ??
          "Vui lòng kiểm tra lại thông tin Mã PIN khôi phục.",
        fieldErrors: mapZodIssues(parsed.error.issues),
      };
    }

    const env = getPublicSupabaseEnv();
    if (!env) {
      return {
        ok: false,
        message: "Chưa cấu hình kết nối Supabase.",
      };
    }

    const verifierClient = createSupabaseJsClient<Database>(
      env.url,
      env.anonKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    try {
      const { data: verifyData, error: verifyError } =
        await verifierClient.auth.signInWithPassword({
          email: ctx.email,
          password: parsed.data.currentPassword,
        });

      if (verifyError || !verifyData.user) {
        return {
          ok: false,
          message: "Mật khẩu hiện tại không chính xác.",
          fieldErrors: {
            currentPassword: ["Mật khẩu hiện tại không chính xác."],
          },
        };
      }
    } finally {
      await verifierClient.auth
        .signOut({ scope: "local" })
        .catch(() => undefined);
    }

    const recoveryPinRecord = createRecoveryPinRecord(parsed.data.recoveryPin);
    const adminClient = tryCreateAdminClient();

    if (adminClient) {
      const { data: existingUserRes, error: getUserErr } =
        await adminClient.auth.admin.getUserById(ctx.userId);
      if (getUserErr || !existingUserRes?.user) {
        return {
          ok: false,
          message: "Không thể tải siêu dữ liệu bảo mật tài khoản. Vui lòng thử lại.",
        };
      }

      const nextMetadata = {
        ...(existingUserRes.user.user_metadata ?? {}),
        recovery_pin_v1: recoveryPinRecord,
      };

      const { error: adminUpdateErr } =
        await adminClient.auth.admin.updateUserById(ctx.userId, {
          user_metadata: nextMetadata,
        });

      if (adminUpdateErr) {
        return {
          ok: false,
          message: "Không thể lưu Mã PIN khôi phục. Vui lòng thử lại.",
        };
      }
    } else {
      const supabase = await tryCreateClient();
      if (!supabase) {
        return {
          ok: false,
          message: "Chưa cấu hình kết nối Supabase.",
        };
      }
      const { error: userUpdateErr } = await supabase.auth.updateUser({
        data: { recovery_pin_v1: recoveryPinRecord },
      });
      if (userUpdateErr) {
        return {
          ok: false,
          message: "Không thể lưu Mã PIN khôi phục. Vui lòng thử lại.",
        };
      }
    }

    try {
      revalidatePath("/account");
    } catch {
      // Ignore outside Next.js request context
    }

    return {
      ok: true,
      message:
        "Đã lưu Mã PIN khôi phục 6 chữ số thành công. Bạn có thể dùng mã này tại trang Quên mật khẩu khi cần tự cấp lại mật khẩu.",
      updatedAt: recoveryPinRecord.updated_at,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return {
        ok: false,
        message: err.message,
      };
    }
    return {
      ok: false,
      message: "Đã xảy ra lỗi hệ thống khi cập nhật Mã PIN khôi phục.",
    };
  }
}

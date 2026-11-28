"use server";

import { revalidatePath } from "next/cache";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import {
  profileUpdateSchema,
  type ProfileUpdateInput,
} from "@/lib/validation/payment";

export interface AccountActionResult {
  ok: boolean;
  message: string;
  fieldErrors?: Record<string, string[]>;
  profile?: {
    full_name: string;
    avatar_url: string | null;
  };
}

export async function updateProfileAction(
  input: ProfileUpdateInput
): Promise<AccountActionResult> {
  try {
    const ctx = await requireUser();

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

    revalidatePath("/account");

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

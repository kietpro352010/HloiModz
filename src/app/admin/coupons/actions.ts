"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAdminAuditLog } from "@/lib/admin/audit";
import {
  AuthorizationError,
  evaluateStaffAccess,
  requireStaff,
} from "@/lib/auth/guards";
import { invalidateCatalogCache } from "@/lib/catalog/store-catalog";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/types";
import {
  couponUpsertSchema,
  type CouponUpsertInput,
} from "@/lib/validation/admin";

export interface AdminCouponActionResult {
  ok: boolean;
  message: string;
}

async function requireCouponStaff() {
  const ctx = await requireStaff();
  const canProducts = evaluateStaffAccess(ctx.profile, "manage_products").ok;
  const canOrders = evaluateStaffAccess(ctx.profile, "manage_orders").ok;
  if (!canProducts && !canOrders) {
    throw new AuthorizationError(
      "Bạn không có quyền quản lý mã giảm giá (manage_products hoặc manage_orders).",
      403,
      "FORBIDDEN"
    );
  }
  return ctx;
}

export async function upsertCouponAction(
  input: CouponUpsertInput
): Promise<AdminCouponActionResult> {
  try {
    const ctx = await requireCouponStaff();
    const parsed = couponUpsertSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Dữ liệu mã giảm giá không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { id, ...fields } = parsed.data;
    const payload = {
      ...fields,
      max_discount_amount:
        fields.discount_type === "percent" ? fields.max_discount_amount : null,
      starts_at: fields.starts_at ? new Date(fields.starts_at).toISOString() : null,
      expires_at: fields.expires_at
        ? new Date(fields.expires_at).toISOString()
        : null,
    };

    if (id) {
      const { data: oldRow } = await supabase
        .from("coupons")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (!oldRow) {
        return { ok: false, message: "Không tìm thấy mã giảm giá cần sửa." };
      }

      const { data: updated, error } = await supabase
        .from("coupons")
        .update(payload)
        .eq("id", id)
        .select("*")
        .single();

      if (error || !updated) {
        if (error?.code === "23505") {
          return { ok: false, message: "Mã giảm giá đã tồn tại." };
        }
        return { ok: false, message: "Không thể cập nhật mã giảm giá." };
      }

      await writeAdminAuditLog(supabase, {
        actorId: ctx.userId,
        action: "admin_update_coupon",
        targetType: "coupon",
        targetId: updated.id,
        oldData: oldRow as unknown as Json,
        newData: updated as unknown as Json,
      });

      invalidateCatalogCache();
      revalidatePath("/admin/coupons");
      revalidatePath("/store");
      return { ok: true, message: `Đã cập nhật mã ${updated.code}.` };
    }

    const { data: inserted, error } = await supabase
      .from("coupons")
      .insert({
        ...payload,
        created_by: ctx.userId,
      })
      .select("*")
      .single();

    if (error || !inserted) {
      if (error?.code === "23505") {
        return { ok: false, message: "Mã giảm giá này đã tồn tại." };
      }
      return { ok: false, message: "Không thể tạo mã giảm giá mới." };
    }

    await writeAdminAuditLog(supabase, {
      actorId: ctx.userId,
      action: "admin_create_coupon",
      targetType: "coupon",
      targetId: inserted.id,
      oldData: null,
      newData: inserted as unknown as Json,
    });

    invalidateCatalogCache();
    revalidatePath("/admin/coupons");
    revalidatePath("/store");
    return { ok: true, message: `Đã tạo mã giảm giá ${inserted.code}.` };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi lưu mã giảm giá." };
  }
}

export async function toggleCouponActiveAction(
  id: string,
  nextActive: boolean
): Promise<AdminCouponActionResult> {
  try {
    const ctx = await requireCouponStaff();
    const parsedId = z.string().uuid("Mã coupon không hợp lệ.").safeParse(id);
    if (!parsedId.success) {
      return { ok: false, message: "Mã coupon không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { data: oldRow } = await supabase
      .from("coupons")
      .select("*")
      .eq("id", parsedId.data)
      .maybeSingle();

    if (!oldRow) {
      return { ok: false, message: "Không tìm thấy mã giảm giá." };
    }

    const { data: updated, error } = await supabase
      .from("coupons")
      .update({ is_active: nextActive })
      .eq("id", parsedId.data)
      .select("*")
      .single();

    if (error || !updated) {
      return { ok: false, message: "Không thể đổi trạng thái mã giảm giá." };
    }

    await writeAdminAuditLog(supabase, {
      actorId: ctx.userId,
      action: "admin_toggle_coupon",
      targetType: "coupon",
      targetId: updated.id,
      oldData: { is_active: oldRow.is_active },
      newData: { is_active: updated.is_active },
    });

    invalidateCatalogCache();
    revalidatePath("/admin/coupons");
    revalidatePath("/store");
    return {
      ok: true,
      message: nextActive
        ? `Đã kích hoạt mã ${updated.code}.`
        : `Đã tạm dừng mã ${updated.code}.`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi đổi trạng thái mã." };
  }
}

export async function deleteCouponAction(
  id: string
): Promise<AdminCouponActionResult> {
  try {
    const ctx = await requireCouponStaff();
    const parsedId = z.string().uuid("Mã coupon không hợp lệ.").safeParse(id);
    if (!parsedId.success) {
      return { ok: false, message: "Mã coupon không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { data: oldRow } = await supabase
      .from("coupons")
      .select("*")
      .eq("id", parsedId.data)
      .maybeSingle();

    if (!oldRow) {
      return { ok: false, message: "Không tìm thấy mã giảm giá." };
    }

    const { error } = await supabase
      .from("coupons")
      .delete()
      .eq("id", parsedId.data);

    if (error) {
      return { ok: false, message: "Không thể xóa mã giảm giá này." };
    }

    await writeAdminAuditLog(supabase, {
      actorId: ctx.userId,
      action: "admin_delete_coupon",
      targetType: "coupon",
      targetId: parsedId.data,
      oldData: oldRow as unknown as Json,
      newData: null,
    });

    invalidateCatalogCache();
    revalidatePath("/admin/coupons");
    revalidatePath("/store");
    return { ok: true, message: `Đã xóa mã ${oldRow.code}.` };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi xóa mã giảm giá." };
  }
}

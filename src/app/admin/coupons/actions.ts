"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { computeAuditJsonDiff, writeAdminAuditLog } from "@/lib/admin/audit";
import {
  AuthorizationError,
  requirePermission,
} from "@/lib/auth/guards";
import { isProductOwnedBySeller, isSellerProfile } from "@/lib/auth/roles";
import { invalidateCatalogCache } from "@/lib/catalog/store-catalog";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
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
  return requirePermission("manage_products");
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

    const isSeller = isSellerProfile(ctx.profile);
    const db = isSeller ? tryCreateAdminClient() : supabase;
    if (!db) {
      return {
        ok: false,
        message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ.",
      };
    }

    const { id, ...fields } = parsed.data;

    if (isSeller) {
      if (!fields.product_id) {
        return {
          ok: false,
          message:
            "Đối tác (Seller) chỉ được tạo mã giảm giá áp dụng riêng cho sản phẩm của mình.",
        };
      }
      const { data: targetProduct } = await db
        .from("products")
        .select("id, product_specs")
        .eq("id", fields.product_id)
        .maybeSingle();

      if (!targetProduct || !isProductOwnedBySeller(targetProduct, ctx.userId)) {
        return {
          ok: false,
          message:
            "Bạn chỉ có quyền tạo mã giảm giá cho sản phẩm do chính bạn đăng bán.",
        };
      }
    }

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
      const { data: oldRow } = await db
        .from("coupons")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (!oldRow) {
        return { ok: false, message: "Không tìm thấy mã giảm giá cần sửa." };
      }

      if (isSeller && oldRow.created_by !== ctx.userId) {
        return {
          ok: false,
          message: "Bạn chỉ có quyền chỉnh sửa mã giảm giá do mình tạo.",
        };
      }

      const { data: updated, error } = await db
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

      const { oldDiff, newDiff } = computeAuditJsonDiff(
        oldRow as unknown as Record<string, unknown>,
        updated as unknown as Record<string, unknown>
      );
      await writeAdminAuditLog(db, {
        actorId: ctx.userId,
        action: "admin_update_coupon",
        targetType: "coupon",
        targetId: updated.id,
        oldData: oldDiff,
        newData: newDiff,
      });

      invalidateCatalogCache();
      revalidatePath("/admin/coupons");
      revalidatePath("/seller");
      revalidatePath("/seller/coupons");
      revalidatePath("/store");
      return { ok: true, message: `Đã cập nhật mã ${updated.code}.` };
    }

    const { data: inserted, error } = await db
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

    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: "admin_create_coupon",
      targetType: "coupon",
      targetId: inserted.id,
      oldData: null,
      newData: inserted as unknown as Json,
    });

    invalidateCatalogCache();
    revalidatePath("/admin/coupons");
    revalidatePath("/admin/sellers");
    revalidatePath("/seller");
    revalidatePath("/seller/coupons");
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

    const isSeller = isSellerProfile(ctx.profile);
    const db = isSeller ? tryCreateAdminClient() : supabase;
    if (!db) {
      return { ok: false, message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ." };
    }

    const { data: oldRow } = await db
      .from("coupons")
      .select("*")
      .eq("id", parsedId.data)
      .maybeSingle();

    if (!oldRow) {
      return { ok: false, message: "Không tìm thấy mã giảm giá." };
    }

    if (isSeller && oldRow.created_by !== ctx.userId) {
      return { ok: false, message: "Bạn chỉ có quyền thay đổi mã giảm giá do mình tạo." };
    }

    const { data: updated, error } = await db
      .from("coupons")
      .update({ is_active: nextActive })
      .eq("id", parsedId.data)
      .select("*")
      .single();

    if (error || !updated) {
      return { ok: false, message: "Không thể đổi trạng thái mã giảm giá." };
    }

    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: "admin_toggle_coupon",
      targetType: "coupon",
      targetId: updated.id,
      oldData: { is_active: oldRow.is_active },
      newData: { is_active: updated.is_active },
    });

    invalidateCatalogCache();
    revalidatePath("/admin/coupons");
    revalidatePath("/admin/sellers");
    revalidatePath("/seller");
    revalidatePath("/seller/coupons");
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

    const isSeller = isSellerProfile(ctx.profile);
    const db = isSeller ? tryCreateAdminClient() : supabase;
    if (!db) {
      return { ok: false, message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ." };
    }

    const { data: oldRow } = await db
      .from("coupons")
      .select("*")
      .eq("id", parsedId.data)
      .maybeSingle();

    if (!oldRow) {
      return { ok: false, message: "Không tìm thấy mã giảm giá." };
    }

    if (isSeller && oldRow.created_by !== ctx.userId) {
      return { ok: false, message: "Bạn chỉ có quyền xóa mã giảm giá do mình tạo." };
    }

    const { error } = await db
      .from("coupons")
      .delete()
      .eq("id", parsedId.data);

    if (error) {
      return { ok: false, message: "Không thể xóa mã giảm giá này." };
    }

    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: "admin_delete_coupon",
      targetType: "coupon",
      targetId: parsedId.data,
      oldData: oldRow as unknown as Json,
      newData: null,
    });

    invalidateCatalogCache();
    revalidatePath("/admin/coupons");
    revalidatePath("/admin/sellers");
    revalidatePath("/seller");
    revalidatePath("/seller/coupons");
    revalidatePath("/store");
    return { ok: true, message: `Đã xóa mã ${oldRow.code}.` };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi xóa mã giảm giá." };
  }
}

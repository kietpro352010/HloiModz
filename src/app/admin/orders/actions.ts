"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AuthorizationError, requirePermission } from "@/lib/auth/guards";
import { invalidateCatalogCache } from "@/lib/catalog/store-catalog";
import { tryCreateClient } from "@/lib/supabase/server";
import type { OrderKeyRow } from "@/lib/supabase/types";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import {
  refundOrderSchema,
  type RefundOrderInput,
} from "@/lib/validation/admin";

export interface InspectOrderKeysResult {
  ok: boolean;
  message?: string;
  keys: OrderKeyRow[];
}

export async function inspectOrderKeysAction(
  orderId: string
): Promise<InspectOrderKeysResult> {
  try {
    await requirePermission("manage_orders");
    const validId = z.string().uuid("Mã đơn hàng không hợp lệ.").safeParse(orderId);
    if (!validId.success) {
      return { ok: false, message: "Mã đơn hàng không hợp lệ.", keys: [] };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase.", keys: [] };
    }

    const { data, error } = await supabase.rpc("get_my_order_keys", {
      p_order_id: validId.data,
    });

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error), keys: [] };
    }

    return { ok: true, keys: data ?? [] };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message, keys: [] };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi đọc danh sách key của đơn hàng.",
      keys: [],
    };
  }
}

export async function adminRefundOrderAction(
  input: RefundOrderInput
): Promise<{ ok: boolean; message: string }> {
  try {
    await requirePermission("manage_orders");
    const parsed = refundOrderSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Dữ liệu hoàn tiền không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { error } = await supabase.rpc("admin_refund_order", {
      p_order_id: parsed.data.orderId,
      p_reason: parsed.data.reason,
      p_revoke_keys: parsed.data.revokeKeys,
    });

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    invalidateCatalogCache();
    revalidatePath("/admin/orders");
    revalidatePath("/admin");
    revalidatePath("/admin/users");
    revalidatePath("/admin/transactions");
    revalidatePath("/admin/products");
    revalidatePath("/store");
    revalidatePath("/");

    return {
      ok: true,
      message: parsed.data.revokeKeys
        ? "Đã hoàn tiền đơn hàng và thu hồi license key."
        : "Đã hoàn tiền đơn hàng (giữ nguyên trạng thái key).",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi hoàn tiền đơn hàng." };
  }
}

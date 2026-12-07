"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  signAdminDeliveryNoteForView,
  signDeliveredKeyLineForView,
} from "@/lib/admin/private-vault";
import { AuthorizationError, requirePermission } from "@/lib/auth/guards";
import { invalidateCatalogCache } from "@/lib/catalog/store-catalog";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import { tryCreateClient } from "@/lib/supabase/server";
import type {
  Order,
  OrderKeyRow,
  TicketPriority,
  TicketStatus,
  UserRole,
  WalletTransaction,
} from "@/lib/supabase/types";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import {
  approveManualOrderSchema,
  parseRawKeysList,
  refundOrderSchema,
  replaceOrderKeySchema,
  type ApproveManualOrderInput,
  type RefundOrderInput,
} from "@/lib/validation/admin";
import { parseProductSnapshot } from "@/lib/validation/order";

export interface InspectOrderKeysResult {
  ok: boolean;
  message?: string;
  keys: OrderKeyRow[];
  signedDeliveryNote?: string | null;
}

export async function inspectOrderKeysAction(
  orderId: string
): Promise<InspectOrderKeysResult> {
  try {
    const ctx = await requirePermission("manage_orders");
    const rl = await checkRateLimit(
      "status",
      `admin-order-inspect:${ctx.userId}`
    );
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Thao tác xem key quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
        keys: [],
      };
    }
    const validId = z.string().uuid("Mã đơn hàng không hợp lệ.").safeParse(orderId);
    if (!validId.success) {
      return { ok: false, message: "Mã đơn hàng không hợp lệ.", keys: [] };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase.", keys: [] };
    }

    const [{ data, error }, orderRes] = await Promise.all([
      supabase.rpc("get_my_order_keys", {
        p_order_id: validId.data,
      }),
      supabase
        .from("orders")
        .select("admin_delivery_note")
        .eq("id", validId.data)
        .maybeSingle(),
    ]);

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error), keys: [] };
    }

    const [signedKeys, signedDeliveryNote] = await Promise.all([
      Promise.all(
        (data ?? []).map(async (row) => ({
          ...row,
          key_value: await signDeliveredKeyLineForView(row.key_value),
        }))
      ),
      signAdminDeliveryNoteForView(orderRes.data?.admin_delivery_note),
    ]);

    return {
      ok: true,
      keys: signedKeys,
      signedDeliveryNote,
    };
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

export async function adminApproveManualOrderAction(
  input: ApproveManualOrderInput
): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = await requirePermission("manage_orders");
    const rl = await checkRateLimit("purchase", `admin-orders:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message:
          "Thao tác duyệt đơn quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }
    if (typeof input.deliveryNote === "string" && input.deliveryNote.trim().length > 4000) {
      return {
        ok: false,
        message:
          "Tổng nội dung bàn giao và tệp đính kèm vượt quá 4.000 ký tự. Vui lòng rút gọn lời nhắn hoặc bớt tệp.",
      };
    }

    const parsed = approveManualOrderSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Dữ liệu duyệt đơn không hợp lệ.",
      };
    }

    const keys = parseRawKeysList(parsed.data.rawKeys);
    const deliveryNote = parsed.data.deliveryNote;

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { data, error } = await supabase.rpc("admin_approve_manual_order", {
      p_order_id: parsed.data.orderId,
      p_delivered_keys: keys,
      p_delivery_note: deliveryNote,
    });

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    const payload = (data ?? {}) as { delivered_keys_count?: number };
    const deliveredCount = Number(payload.delivered_keys_count ?? 0);

    invalidateCatalogCache();
    revalidatePath("/admin/orders");
    revalidatePath("/admin/transactions");
    revalidatePath("/admin");
    revalidatePath("/admin/products");
    revalidatePath("/orders");
    revalidatePath("/library");
    revalidatePath("/transactions");
    revalidatePath("/account");
    revalidatePath("/store");
    revalidatePath("/");

    return {
      ok: true,
      message:
        deliveredCount > 0
          ? `Đã duyệt đơn hàng và bàn giao ${deliveredCount} license key.`
          : "Đã duyệt đơn hàng và gửi ghi chú bàn giao cho khách hàng.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi duyệt đơn hàng thủ công.",
    };
  }
}

export async function adminStartOrderProcessingAction(
  orderId: string
): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = await requirePermission("manage_orders");
    const rl = await checkRateLimit("purchase", `admin-orders:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message:
          "Thao tác nhận đơn quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }
    const validId = z.string().uuid("Mã đơn hàng không hợp lệ.").safeParse(orderId);
    if (!validId.success) {
      return { ok: false, message: "Mã đơn hàng không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { error } = await supabase.rpc("admin_start_order_processing", {
      p_order_id: validId.data,
    });

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    revalidatePath("/admin/orders");
    revalidatePath("/admin/transactions");
    revalidatePath("/admin");
    revalidatePath("/orders");
    revalidatePath("/library");

    return {
      ok: true,
      message:
        "Đã chuyển đơn sang trạng thái Đang xử lý (đã khóa quyền tự hủy SLA).",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi nhận xử lý đơn hàng.",
    };
  }
}

export async function adminRefundOrderAction(
  input: RefundOrderInput
): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = await requirePermission("manage_orders");
    const rl = await checkRateLimit("purchase", `admin-orders:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message:
          "Thao tác hoàn tiền quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }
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

    const { data, error } = await supabase.rpc("admin_refund_order", {
      p_order_id: parsed.data.orderId,
      p_reason: parsed.data.reason,
      p_revoke_keys: parsed.data.revokeKeys,
    });

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    const payload =
      data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : {};
    const didRevoke =
      payload.revoke_keys !== undefined
        ? Boolean(payload.revoke_keys)
        : parsed.data.revokeKeys;
    const revokedCount = Number(payload.revoked_keys ?? 0);

    invalidateCatalogCache();
    revalidatePath("/admin/orders");
    revalidatePath("/admin/transactions");
    revalidatePath("/admin");
    revalidatePath("/admin/users");
    revalidatePath("/admin/products");
    revalidatePath("/orders");
    revalidatePath("/library");
    revalidatePath("/transactions");
    revalidatePath("/account");
    revalidatePath("/store");
    revalidatePath("/");

    return {
      ok: true,
      message: didRevoke
        ? revokedCount > 0
          ? `Đã hoàn tiền đơn hàng và thu hồi ${revokedCount} license key.`
          : "Đã hoàn tiền đơn hàng (đã áp dụng chế độ thu hồi key)."
        : "Đã hoàn tiền đơn hàng (giữ nguyên trạng thái key).",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi hoàn tiền đơn hàng." };
  }
}

export async function adminReplaceOrderKeyAction(input: {
  orderId: string;
  oldKeyId: string;
  reason?: string;
}): Promise<{
  ok: boolean;
  message: string;
  newKeyValue?: string;
}> {
  try {
    const ctx = await requirePermission("manage_orders");
    const rl = await checkRateLimit("purchase", `admin-orders:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message:
          "Thao tác đổi key bảo hành quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }
    const parsed = replaceOrderKeySchema.safeParse({
      ...input,
      reason:
        input.reason?.trim() ||
        "Đổi bảo hành 1 key mới từ kho FIFO do key lỗi kỹ thuật",
    });
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Dữ liệu đổi key bảo hành không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const [{ data, error }, { data: orderRow }] = await Promise.all([
      supabase.rpc("admin_replace_order_key", {
        p_order_id: parsed.data.orderId,
        p_old_key_id: parsed.data.oldKeyId,
        p_reason: parsed.data.reason,
      }),
      supabase
        .from("orders")
        .select("product_id, order_code")
        .eq("id", parsed.data.orderId)
        .maybeSingle(),
    ]);

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    const record =
      data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : {};
    const rawNewKeyValue =
      typeof record.new_key_value === "string" ? record.new_key_value : undefined;

    // Sign delivered key and check remaining FIFO stock concurrently
    const [newKeyValue, prodRes] = await Promise.all([
      rawNewKeyValue
        ? signDeliveredKeyLineForView(rawNewKeyValue)
        : Promise.resolve(undefined),
      orderRow?.product_id
        ? supabase
            .from("products_public")
            .select("id, name, slug, available_keys, low_stock_threshold")
            .eq("id", orderRow.product_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const prod = prodRes.data;
    if (
      orderRow &&
      prod &&
      prod.low_stock_threshold > 0 &&
      prod.available_keys <= prod.low_stock_threshold
    ) {
      await dispatchAdminAlert({
        kind: "low_stock",
        title: `Cảnh báo tồn kho thấp sau đổi bảo hành: ${prod.name}`,
        lines: [
          `Sản phẩm: ${prod.name} (/${prod.slug})`,
          `Tồn kho FIFO còn lại: ${prod.available_keys} key (ngưỡng cảnh báo: ${prod.low_stock_threshold})`,
          `Đơn vừa đổi bảo hành: ${orderRow.order_code}`,
        ],
      });
    }

    invalidateCatalogCache();
    revalidatePath("/admin/orders");
    revalidatePath("/admin/transactions");
    revalidatePath("/admin/tickets");
    revalidatePath("/admin");
    revalidatePath("/admin/products");
    revalidatePath("/orders");
    revalidatePath("/library");
    revalidatePath("/store");
    revalidatePath("/");

    return {
      ok: true,
      message: "Đã thu hồi key lỗi và cấp ngay 1 key mới từ kho FIFO cho khách hàng!",
      newKeyValue,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi đổi key bảo hành cho đơn hàng.",
    };
  }
}

export async function replaceOrderKeyWarrantyAction(input: {
  orderId: string;
  oldKeyId: string;
  reason?: string;
}): Promise<{
  ok: boolean;
  message: string;
  newKeyValue?: string;
}> {
  return adminReplaceOrderKeyAction(input);
}

export interface AdminOrderDetailSnapshot {
  order: Order;
  signedDeliveryNote: string | null;
  canReplaceFifoKey: boolean;
  buyer: {
    id: string;
    username: string;
    email: string;
    full_name: string;
    balance: number;
    bonus_balance?: number;
    role: UserRole;
    is_banned: boolean;
  } | null;
  productName: string;
  deliveredKeys: OrderKeyRow[];
  walletTransactions: WalletTransaction[];
  supportTickets: Array<{
    id: string;
    ticket_code: string;
    subject: string;
    status: TicketStatus;
    priority: TicketPriority;
    created_at: string;
  }>;
}

export async function getAdminOrderDetailAction(
  orderId: string
): Promise<{ ok: boolean; message?: string; detail?: AdminOrderDetailSnapshot }> {
  try {
    const ctx = await requirePermission("manage_orders");
    const rl = await checkRateLimit(
      "status",
      `admin-order-detail:${ctx.userId}`
    );
    if (!rl.allowed) {
      return {
        ok: false,
        message:
          "Thao tác tải chi tiết đơn hàng quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }
    const validId = z.string().uuid("Mã đơn hàng không hợp lệ.").safeParse(orderId);
    if (!validId.success) {
      return { ok: false, message: "Mã đơn hàng không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { data: order, error: orderErr } = await supabase
      .from("orders")
      .select("*")
      .eq("id", validId.data)
      .maybeSingle();

    if (orderErr || !order) {
      return {
        ok: false,
        message: orderErr ? mapRpcErrorToVietnamese(orderErr) : "Không tìm thấy đơn hàng.",
      };
    }

    const [buyerRes, productRes, keysRes, txRes, ticketsRes] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, username, email, full_name, balance, bonus_balance, role, is_banned")
        .eq("id", order.user_id)
        .maybeSingle(),
      supabase
        .from("products")
        .select("name, product_mode, product_specs")
        .eq("id", order.product_id)
        .maybeSingle(),
      supabase.rpc("get_my_order_keys", {
        p_order_id: order.id,
      }),
      supabase
        .from("wallet_transactions")
        .select("*")
        .eq("reference_id", order.id)
        .order("seq", { ascending: false })
        .limit(10),
      supabase
        .from("support_tickets")
        .select("id, ticket_code, subject, status, priority, created_at")
        .eq("order_id", order.id)
        .order("created_at", { ascending: false })
        .limit(10),
    ]);

    const [signedDeliveryNote, signedKeys] = await Promise.all([
      signAdminDeliveryNoteForView(order.admin_delivery_note),
      Promise.all(
        (keysRes.data ?? []).map(async (row) => ({
          ...row,
          key_value: await signDeliveredKeyLineForView(row.key_value),
        }))
      ),
    ]);

    const snapshot = parseProductSnapshot(order.product_snapshot);
    const productName =
      snapshot.name || productRes.data?.name || "Sản phẩm";
    const prodSpecs =
      productRes.data?.product_specs &&
      typeof productRes.data.product_specs === "object" &&
      !Array.isArray(productRes.data.product_specs)
        ? (productRes.data.product_specs as Record<string, unknown>)
        : {};
    const canReplaceFifoKey =
      order.status === "completed" &&
      productRes.data?.product_mode === "paid_auto" &&
      prodSpecs.auto_delivery_kind !== "fixed";

    return {
      ok: true,
      detail: {
        order,
        signedDeliveryNote,
        canReplaceFifoKey,
        buyer: buyerRes.data ?? null,
        productName,
        deliveredKeys: signedKeys,
        walletTransactions: txRes.data ?? [],
        supportTickets: ticketsRes.data ?? [],
      },
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi tải chi tiết đơn hàng.",
    };
  }
}

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AuthorizationError, requirePermission } from "@/lib/auth/guards";
import { invalidateCatalogCache } from "@/lib/catalog/store-catalog";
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
import {
  approveManualOrderSchema,
  parseRawKeysList,
  refundOrderSchema,
  type ApproveManualOrderInput,
  type RefundOrderInput,
} from "@/lib/validation/admin";
import { parseProductSnapshot } from "@/lib/validation/order";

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

export async function adminApproveManualOrderAction(
  input: ApproveManualOrderInput
): Promise<{ ok: boolean; message: string }> {
  try {
    await requirePermission("manage_orders");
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
    await requirePermission("manage_orders");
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
    revalidatePath("/admin/transactions");
    revalidatePath("/admin");
    revalidatePath("/admin/users");
    revalidatePath("/admin/transactions");
    revalidatePath("/admin/products");
    revalidatePath("/orders");
    revalidatePath("/library");
    revalidatePath("/transactions");
    revalidatePath("/account");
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

export interface AdminOrderDetailSnapshot {
  order: Order;
  buyer: {
    id: string;
    username: string;
    email: string;
    full_name: string;
    balance: number;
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
    await requirePermission("manage_orders");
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
        .select("id, username, email, full_name, balance, role, is_banned")
        .eq("id", order.user_id)
        .maybeSingle(),
      supabase
        .from("products")
        .select("name")
        .eq("id", order.product_id)
        .maybeSingle(),
      supabase.rpc("get_my_order_keys", {
        p_order_id: order.id,
      }),
      supabase
        .from("wallet_transactions")
        .select("*")
        .eq("reference_id", order.id)
        .order("created_at", { ascending: false })
        .limit(10),
      supabase
        .from("support_tickets")
        .select("id, ticket_code, subject, status, priority, created_at")
        .eq("order_id", order.id)
        .order("created_at", { ascending: false })
        .limit(10),
    ]);

    const snapshot = parseProductSnapshot(order.product_snapshot);
    const productName =
      snapshot.name || productRes.data?.name || "Sản phẩm";

    return {
      ok: true,
      detail: {
        order,
        buyer: buyerRes.data ?? null,
        productName,
        deliveredKeys: keysRes.data ?? [],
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

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  signAdminDeliveryNoteForView,
  signDeliveredKeyLineForView,
  validateDeliveryNoteVaultOwnership,
  validateKeyLinesVaultOwnership,
} from "@/lib/admin/private-vault";
import {
  createStaffChangeRequest,
  getStaffApprovalPolicy,
  isDomainAutoForStaff,
} from "@/lib/admin/staff-approvals";
import {
  AuthorizationError,
  requireOwnerAdmin,
  requireStaff,
} from "@/lib/auth/guards";
import { isOwnerAdmin } from "@/lib/auth/roles";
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
import { signOrderKeysAssets } from "@/lib/utils/private-vault";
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

function revalidateOrderPaths(): void {
  const paths = [
    "/admin/orders",
    "/admin/transactions",
    "/admin/approvals",
    "/admin",
    "/admin/products",
    "/admin/users",
    "/admin/tickets",
    "/orders",
    "/library",
    "/transactions",
    "/account",
    "/store",
    "/",
  ];
  for (const p of paths) {
    try {
      revalidatePath(p);
    } catch {
      // Safe fallback outside Next.js request lifecycle
    }
  }
}

export async function adminApproveManualOrderAction(
  input: ApproveManualOrderInput
): Promise<{ ok: boolean; message: string; queuedForApproval?: boolean }> {
  try {
    const ctx = await requireStaff();
    const rl = await checkRateLimit("purchase", `admin-orders:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message:
          "Thao tác duyệt đơn quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }
    if (
      typeof input.deliveryNote === "string" &&
      input.deliveryNote.trim().length > 4000
    ) {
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

    const actorVaultScope = { userId: ctx.userId };
    const noteVaultCheck = validateDeliveryNoteVaultOwnership(
      deliveryNote,
      actorVaultScope
    );
    if (!noteVaultCheck.ok) {
      return { ok: false, message: noteVaultCheck.error };
    }
    const keysVaultCheck = validateKeyLinesVaultOwnership(
      keys,
      actorVaultScope
    );
    if (!keysVaultCheck.ok) {
      return { ok: false, message: keysVaultCheck.error };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const owner = isOwnerAdmin(ctx.profile);
    if (!owner) {
      const policy = await getStaffApprovalPolicy();
      if (!isDomainAutoForStaff(policy, "order_delivery")) {
        const { data: orderMeta } = await supabase
          .from("orders")
          .select("id, order_code, status")
          .eq("id", parsed.data.orderId)
          .maybeSingle();

        if (
          !orderMeta ||
          (orderMeta.status !== "pending_approval" &&
            orderMeta.status !== "in_progress")
        ) {
          return {
            ok: false,
            message: "Đơn hàng này không còn ở trạng thái chờ bàn giao.",
          };
        }

        const queued = await createStaffChangeRequest({
          supabase,
          requesterId: ctx.userId,
          requesterUsername: ctx.username,
          category: "order_delivery",
          actionType: "order_approve_delivery",
          targetType: "order",
          targetId: parsed.data.orderId,
          title: `Bàn giao đơn hàng ${orderMeta.order_code}`,
          payload: {
            orderId: parsed.data.orderId,
            orderCode: orderMeta.order_code,
            deliveredKeys: keys,
            deliveryNote,
          },
          requesterNote: deliveryNote.slice(0, 300),
        });
        return {
          ok: queued.ok,
          message: queued.ok
            ? `Đã gửi đề xuất bàn giao đơn ${orderMeta.order_code} lên hàng đợi chờ Admin duyệt.`
            : queued.message,
          queuedForApproval: queued.ok,
        };
      }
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
    revalidateOrderPaths();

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
    const ctx = await requireStaff();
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

    revalidateOrderPaths();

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

export async function adminBatchStartOrderProcessingAction(
  orderIds: string[]
): Promise<{ ok: boolean; startedCount: number; message: string }> {
  try {
    const ctx = await requireStaff();
    const rl = await checkRateLimit("purchase", `admin-orders:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        startedCount: 0,
        message:
          "Thao tác nhận đơn quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }

    const parsedIds = z
      .array(z.string().uuid("Mã đơn hàng không hợp lệ."))
      .min(1, "Chưa có đơn hàng nào để nhận xử lý.")
      .max(30, "Tối đa nhận xử lý 30 đơn hàng cùng lúc.")
      .safeParse(orderIds);
    if (!parsedIds.success) {
      return {
        ok: false,
        startedCount: 0,
        message: parsedIds.error.issues[0]?.message ?? "Danh sách đơn không hợp lệ.",
      };
    }

    const uniqueIds = Array.from(new Set(parsedIds.data));
    const supabase = await tryCreateClient();
    if (!supabase) {
      return {
        ok: false,
        startedCount: 0,
        message: "Chưa cấu hình kết nối Supabase.",
      };
    }

    const results = await Promise.all(
      uniqueIds.map((id) =>
        supabase.rpc("admin_start_order_processing", { p_order_id: id })
      )
    );
    const startedCount = results.filter((r) => !r.error).length;

    if (startedCount === 0) {
      return {
        ok: false,
        startedCount: 0,
        message: "Không có đơn chờ nào hợp lệ để chuyển sang Đang xử lý.",
      };
    }

    revalidateOrderPaths();

    return {
      ok: true,
      startedCount,
      message: `Đã nhận xử lý hàng loạt ${startedCount}/${uniqueIds.length} đơn thủ công (đã khóa quyền tự hủy SLA).`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, startedCount: 0, message: err.message };
    }
    return {
      ok: false,
      startedCount: 0,
      message: "Lỗi hệ thống khi nhận xử lý hàng loạt đơn hàng.",
    };
  }
}

export async function adminRefundOrderAction(
  input: RefundOrderInput
): Promise<{ ok: boolean; message: string; queuedForApproval?: boolean }> {
  try {
    const ctx = await requireStaff();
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

    // Money lock: Quản trị viên (staff) NEVER refunds directly — always submits proposal to Owner Admin
    if (!isOwnerAdmin(ctx.profile)) {
      const { data: orderMeta } = await supabase
        .from("orders")
        .select("id, order_code, total_amount, status")
        .eq("id", parsed.data.orderId)
        .maybeSingle();

      if (!orderMeta || orderMeta.status === "refunded") {
        return {
          ok: false,
          message: "Đơn hàng không tồn tại hoặc đã hoàn tiền trước đó.",
        };
      }

      const queued = await createStaffChangeRequest({
        supabase,
        requesterId: ctx.userId,
        requesterUsername: ctx.username,
        category: "money_request",
        actionType: "order_refund",
        targetType: "order",
        targetId: parsed.data.orderId,
        title: `Đề xuất hoàn tiền đơn ${orderMeta.order_code} (${orderMeta.total_amount.toLocaleString("vi-VN")} ₫)`,
        payload: {
          orderId: parsed.data.orderId,
          orderCode: orderMeta.order_code,
          amount: orderMeta.total_amount,
          reason: parsed.data.reason,
          revokeKeys: parsed.data.revokeKeys,
        },
        requesterNote: parsed.data.reason,
      });

      return {
        ok: queued.ok,
        message: queued.ok
          ? `Đã gửi đề xuất hoàn tiền đơn ${orderMeta.order_code} chờ Admin duyệt (mọi thao tác tiền đều phải qua Admin).`
          : queued.message,
        queuedForApproval: queued.ok,
      };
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
    revalidateOrderPaths();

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
    const ctx = await requireOwnerAdmin();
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
    revalidateOrderPaths();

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
    const ctx = await requireStaff();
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
      signOrderKeysAssets(keysRes.data ?? []),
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
      isOwnerAdmin(ctx.profile) &&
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

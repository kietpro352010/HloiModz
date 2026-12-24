"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAdminAuditLog } from "@/lib/admin/audit";
import {
  signAdminDeliveryNoteForView,
  signDeliveredKeyLineForView,
  validateDeliveryNoteVaultOwnership,
  validateKeyLinesVaultOwnership,
} from "@/lib/admin/private-vault";
import { AuthorizationError, requirePermission } from "@/lib/auth/guards";
import {
  isProductOwnedBySeller,
  isSellerProfile,
  parseOrderSellerSettlement,
} from "@/lib/auth/roles";
import { invalidateCatalogCache } from "@/lib/catalog/store-catalog";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import { notifyAdminsSellerOrderCompleted } from "@/lib/orders/seller-settlement";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type {
  Json,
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
  confirmSellerPayoutSchema,
  parseRawKeysList,
  refundOrderSchema,
  replaceOrderKeySchema,
  type ApproveManualOrderInput,
  type ConfirmSellerPayoutInput,
  type RefundOrderInput,
} from "@/lib/validation/admin";
import { parseProductSnapshot } from "@/lib/validation/order";

async function verifySellerOwnsOrder(
  adminClient: NonNullable<ReturnType<typeof tryCreateAdminClient>>,
  orderId: string,
  sellerUserId: string
): Promise<
  | {
      ok: true;
      order: Order;
      product: {
        id: string;
        name: string;
        slug: string;
        download_url: string | null;
        product_mode: string;
        product_specs?: Json;
        sold_count: number;
        low_stock_threshold: number;
      };
    }
  | { ok: false; message: string }
> {
  const { data: order, error: orderErr } = await adminClient
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .maybeSingle();

  if (orderErr || !order) {
    return {
      ok: false,
      message: orderErr ? mapRpcErrorToVietnamese(orderErr) : "Không tìm thấy đơn hàng.",
    };
  }

  const { data: product, error: prodErr } = await adminClient
    .from("products")
    .select("id, name, slug, download_url, product_mode, product_specs, sold_count, low_stock_threshold")
    .eq("id", order.product_id)
    .maybeSingle();

  if (prodErr || !product || !isProductOwnedBySeller(product, sellerUserId)) {
    return {
      ok: false,
      message: "Bạn chỉ có quyền xem và xử lý đơn hàng của sản phẩm do chính bạn đăng bán.",
    };
  }

  return { ok: true, order, product };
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

    const actorVaultScope = {
      isSeller: isSellerProfile(ctx.profile),
      userId: ctx.userId,
    };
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

    if (isSellerProfile(ctx.profile)) {
      const { data: rpcData, error: rpcErr } = await supabase.rpc(
        "admin_approve_manual_order",
        {
          p_order_id: parsed.data.orderId,
          p_delivered_keys: keys,
          p_delivery_note: deliveryNote,
        }
      );

      if (rpcErr) {
        return { ok: false, message: mapRpcErrorToVietnamese(rpcErr) };
      }

      const payload =
        rpcData && typeof rpcData === "object" && !Array.isArray(rpcData)
          ? (rpcData as Record<string, unknown>)
          : {};
      const deliveredCount = Number(payload.delivered_keys_count ?? 0);
      const orderCode =
        typeof payload.order_code === "string" ? payload.order_code : "";
      const productName =
        typeof payload.product_name === "string"
          ? payload.product_name
          : "Sản phẩm";
      const quantity = Number(payload.quantity ?? 1);
      const totalAmount = Number(payload.total_amount ?? 0);

      const adminClient = tryCreateAdminClient();
      if (adminClient && orderCode) {
        await notifyAdminsSellerOrderCompleted(adminClient, {
          orderId: parsed.data.orderId,
          orderCode,
          productName,
          quantity,
          totalAmount,
          sellerId: ctx.userId,
          sellerHandle: ctx.username,
          fulfillmentMode: "manual",
        });
      }

      invalidateCatalogCache();
      revalidatePath("/admin/orders");
      revalidatePath("/admin/transactions");
      revalidatePath("/admin");
      revalidatePath("/admin/sellers");
      revalidatePath("/admin/products");
      revalidatePath("/seller");
      revalidatePath("/seller/orders");
      revalidatePath("/seller/products");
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
            ? `Đã bàn giao ${deliveredCount} key/tài khoản và gửi báo cáo tới Admin để xác nhận cộng tiền.`
            : "Đã bàn giao đơn hàng và gửi báo cáo tới Admin để xác nhận cộng tiền.",
      };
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
    revalidatePath("/admin/sellers");
    revalidatePath("/admin/products");
    revalidatePath("/seller");
    revalidatePath("/seller/orders");
    revalidatePath("/seller/products");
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

    if (isSellerProfile(ctx.profile)) {
      const adminClient = tryCreateAdminClient();
      if (!adminClient) {
        return {
          ok: false,
          message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ.",
        };
      }
      const owned = await verifySellerOwnsOrder(
        adminClient,
        validId.data,
        ctx.userId
      );
      if (!owned.ok) {
        return { ok: false, message: owned.message };
      }
      const { order } = owned;
      if (order.user_id === ctx.userId) {
        return {
          ok: false,
          message: "Không thể tự tiếp nhận đơn hàng của chính mình.",
        };
      }
      if (order.status !== "pending_approval") {
        return {
          ok: false,
          message: "Đơn hàng không ở trạng thái chờ duyệt.",
        };
      }

      const nowIso = new Date().toISOString();
      const { data: updatedRows, error: updErr } = await adminClient
        .from("orders")
        .update({
          status: "in_progress",
          started_at: nowIso,
          started_by: ctx.userId,
        })
        .eq("id", order.id)
        .eq("status", "pending_approval")
        .select("id");

      if (updErr || !updatedRows || updatedRows.length === 0) {
        return {
          ok: false,
          message: updErr
            ? mapRpcErrorToVietnamese(updErr)
            : "Đơn hàng đã được tiếp nhận trước đó.",
        };
      }

      await Promise.all([
        writeAdminAuditLog(adminClient, {
          actorId: ctx.userId,
          action: "admin_start_order_processing",
          targetType: "order",
          targetId: order.id,
          oldData: { status: order.status },
          newData: { status: "in_progress", started_at: nowIso, seller_actor: true },
          reason: `Seller (@${ctx.username}) nhận xử lý đơn hàng ${order.order_code}`,
        }),
        adminClient.from("user_notifications").insert({
          user_id: order.user_id,
          kind: "service",
          title: `Đơn hàng ${order.order_code} đang được thực hiện`,
          body: "Người bán đã tiếp nhận và bắt đầu xử lý đơn hàng của bạn.",
          href: `/orders/${order.order_code}`,
        }),
      ]);

      revalidatePath("/admin/orders");
      revalidatePath("/admin/transactions");
      revalidatePath("/admin");
      revalidatePath("/admin/sellers");
      revalidatePath("/seller");
      revalidatePath("/seller/orders");
      revalidatePath("/orders");
      revalidatePath("/library");

      return {
        ok: true,
        message:
          "Đã chuyển đơn sang trạng thái Đang xử lý (đã khóa quyền tự hủy SLA).",
      };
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
    revalidatePath("/seller");
    revalidatePath("/seller/orders");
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

export async function adminBatchStartOrderProcessingAction(
  orderIds: string[]
): Promise<{ ok: boolean; startedCount: number; message: string }> {
  try {
    const ctx = await requirePermission("manage_orders");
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

    let startedCount = 0;

    if (isSellerProfile(ctx.profile)) {
      const adminClient = tryCreateAdminClient();
      if (!adminClient) {
        return {
          ok: false,
          startedCount: 0,
          message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ.",
        };
      }
      const { data: sellerProducts } = await adminClient
        .from("products")
        .select("id, product_specs")
        .contains("product_specs", { seller_id: ctx.userId });
      const ownedProductIds = new Set(
        (sellerProducts ?? [])
          .filter((p) => isProductOwnedBySeller(p, ctx.userId))
          .map((p) => p.id)
      );
      if (ownedProductIds.size === 0) {
        return {
          ok: false,
          startedCount: 0,
          message: "Không có đơn hàng hợp lệ thuộc sản phẩm của bạn.",
        };
      }

      const { data: candidateOrders } = await adminClient
        .from("orders")
        .select("id, order_code, user_id, product_id, status")
        .in("id", uniqueIds)
        .eq("status", "pending_approval")
        .eq("fulfillment_mode", "manual");

      const eligible = (candidateOrders ?? []).filter(
        (o) => ownedProductIds.has(o.product_id) && o.user_id !== ctx.userId
      );
      const nowIso = new Date().toISOString();

      for (const ord of eligible) {
        const { data: updatedRows, error: updErr } = await adminClient
          .from("orders")
          .update({
            status: "in_progress",
            started_at: nowIso,
            started_by: ctx.userId,
          })
          .eq("id", ord.id)
          .eq("status", "pending_approval")
          .select("id");

        if (!updErr && updatedRows && updatedRows.length > 0) {
          startedCount += 1;
          await Promise.all([
            writeAdminAuditLog(adminClient, {
              actorId: ctx.userId,
              action: "admin_start_order_processing",
              targetType: "order",
              targetId: ord.id,
              oldData: { status: ord.status },
              newData: {
                status: "in_progress",
                started_at: nowIso,
                seller_actor: true,
                batch: true,
              },
              reason: `Seller (@${ctx.username}) nhận xử lý hàng loạt đơn ${ord.order_code}`,
            }),
            adminClient.from("user_notifications").insert({
              user_id: ord.user_id,
              kind: "service",
              title: `Đơn hàng ${ord.order_code} đang được thực hiện`,
              body: "Người bán đã tiếp nhận và bắt đầu xử lý đơn hàng của bạn.",
              href: `/orders/${ord.order_code}`,
            }),
          ]);
        }
      }
    } else {
      const results = await Promise.all(
        uniqueIds.map((id) =>
          supabase.rpc("admin_start_order_processing", { p_order_id: id })
        )
      );
      startedCount = results.filter((r) => !r.error).length;
    }

    if (startedCount === 0) {
      return {
        ok: false,
        startedCount: 0,
        message: "Không có đơn chờ nào hợp lệ để chuyển sang Đang xử lý.",
      };
    }

    revalidatePath("/admin/orders");
    revalidatePath("/admin/transactions");
    revalidatePath("/admin");
    revalidatePath("/admin/sellers");
    revalidatePath("/seller");
    revalidatePath("/seller/orders");
    revalidatePath("/orders");
    revalidatePath("/library");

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
): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = await requirePermission("manage_orders");
    if (isSellerProfile(ctx.profile)) {
      return {
        ok: false,
        message:
          "Mọi dòng tiền và thao tác hoàn tiền ví đều do Quản trị viên (Admin) xử lý.",
      };
    }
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

    const { data: orderSnapshotRow } = await supabase
      .from("orders")
      .select("product_snapshot")
      .eq("id", parsed.data.orderId)
      .maybeSingle();
    const settlement = parseOrderSellerSettlement(
      orderSnapshotRow?.product_snapshot
    );
    if (settlement?.status === "settled") {
      return {
        ok: false,
        message: mapRpcErrorToVietnamese({
          message: "ORDER_ALREADY_SETTLED_TO_SELLER",
        }),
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
    revalidatePath("/admin/orders");
    revalidatePath("/admin/transactions");
    revalidatePath("/admin");
    revalidatePath("/admin/users");
    revalidatePath("/admin/sellers");
    revalidatePath("/admin/products");
    revalidatePath("/seller");
    revalidatePath("/seller/orders");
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

    if (isSellerProfile(ctx.profile)) {
      const { data: rpcData, error: rpcErr } = await supabase.rpc(
        "admin_replace_order_key",
        {
          p_order_id: parsed.data.orderId,
          p_old_key_id: parsed.data.oldKeyId,
          p_reason: parsed.data.reason,
        }
      );

      if (rpcErr) {
        return { ok: false, message: mapRpcErrorToVietnamese(rpcErr) };
      }

      const record =
        rpcData && typeof rpcData === "object" && !Array.isArray(rpcData)
          ? (rpcData as Record<string, unknown>)
          : {};
      const rawNewKeyValue =
        typeof record.new_key_value === "string"
          ? record.new_key_value
          : undefined;
      const signedReplacement = rawNewKeyValue
        ? await signDeliveredKeyLineForView(rawNewKeyValue)
        : undefined;

      invalidateCatalogCache();
      revalidatePath("/admin/orders");
      revalidatePath("/admin/transactions");
      revalidatePath("/admin");
      revalidatePath("/admin/sellers");
      revalidatePath("/admin/products");
      revalidatePath("/seller");
      revalidatePath("/seller/orders");
      revalidatePath("/seller/products");
      revalidatePath("/orders");
      revalidatePath("/library");
      revalidatePath("/store");
      revalidatePath("/");

      return {
        ok: true,
        message: "Đã thu hồi key lỗi và cấp ngay 1 key mới từ kho FIFO cho khách hàng!",
        newKeyValue: signedReplacement,
      };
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

    if (isSellerProfile(ctx.profile)) {
      const adminClient = tryCreateAdminClient();
      if (!adminClient) {
        return {
          ok: false,
          message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ.",
        };
      }
      const owned = await verifySellerOwnsOrder(
        adminClient,
        validId.data,
        ctx.userId
      );
      if (!owned.ok) {
        return { ok: false, message: owned.message };
      }
      const { order, product } = owned;

      const [buyerRes, keysRes] = await Promise.all([
        adminClient
          .from("profiles")
          .select("id, username, full_name")
          .eq("id", order.user_id)
          .maybeSingle(),
        adminClient
          .from("product_keys")
          .select(
            "id, key_value, status, sold_at, revoked_at, hwid_bound_at, hwid_reset_count, hwid_last_reset_at"
          )
          .eq("order_id", order.id)
          .order("created_at", { ascending: true })
          .limit(500),
      ]);

      const rawSellerKeys: OrderKeyRow[] = (keysRes.data ?? []).map((row) => ({
        key_id: row.id,
        key_value: row.key_value,
        status: row.status,
        sold_at: row.sold_at,
        revoked_at: row.revoked_at,
        hwid_bound: Boolean(row.hwid_bound_at),
        hwid_reset_count: row.hwid_reset_count ?? 0,
        hwid_last_reset_at: row.hwid_last_reset_at ?? null,
        hwid_next_reset_at: null,
      }));

      const [signedDeliveryNote, signedKeys] = await Promise.all([
        signAdminDeliveryNoteForView(order.admin_delivery_note),
        signOrderKeysAssets(rawSellerKeys),
      ]);

      const snapshot = parseProductSnapshot(order.product_snapshot);
      const productName = snapshot.name || product.name || "Sản phẩm";
      const prodSpecs =
        product.product_specs &&
        typeof product.product_specs === "object" &&
        !Array.isArray(product.product_specs)
          ? (product.product_specs as Record<string, unknown>)
          : {};
      const canReplaceFifoKey =
        order.status === "completed" &&
        product.product_mode === "paid_auto" &&
        prodSpecs.auto_delivery_kind !== "fixed";

      const sellerScopedOrder = {
        ...order,
        idempotency_key: "",
        cash_paid: 0,
        bonus_paid: 0,
        coupon_id: null,
      };

      return {
        ok: true,
        detail: {
          order: sellerScopedOrder,
          signedDeliveryNote,
          canReplaceFifoKey,
          buyer: buyerRes.data
            ? {
                id: buyerRes.data.id,
                username: buyerRes.data.username,
                email: "",
                full_name: buyerRes.data.full_name,
                role: "member" as const,
                is_banned: false,
                balance: 0,
                bonus_balance: 0,
              }
            : null,
          productName,
          deliveredKeys: signedKeys,
          walletTransactions: [],
          supportTickets: [],
        },
      };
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

export async function adminConfirmSellerOrderPayoutAction(
  input: ConfirmSellerPayoutInput
): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = await requirePermission("manage_orders");
    if (ctx.profile.role !== "admin") {
      return {
        ok: false,
        message:
          "Chỉ Quản trị viên (Admin) mới có quyền xác nhận và cộng tiền cho Seller.",
      };
    }

    const rl = await checkRateLimit(
      "purchase",
      `admin-seller-payout:${ctx.userId}`
    );
    if (!rl.allowed) {
      return {
        ok: false,
        message:
          "Thao tác xác nhận cộng tiền quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }

    const parsed = confirmSellerPayoutSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Dữ liệu xác nhận cộng tiền không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return {
        ok: false,
        message: "Chưa cấu hình đầy đủ quyền dịch vụ Supabase Admin.",
      };
    }

    const { data: rpcData, error: rpcErr } = await supabase.rpc(
      "admin_confirm_seller_order_payout",
      {
        p_order_id: parsed.data.orderId,
        p_payout_amount: parsed.data.payoutAmount,
        p_is_bonus: parsed.data.isBonus,
        p_note: parsed.data.note,
      }
    );

    if (rpcErr) {
      return { ok: false, message: mapRpcErrorToVietnamese(rpcErr) };
    }

    const rec =
      rpcData && typeof rpcData === "object" && !Array.isArray(rpcData)
        ? (rpcData as Record<string, unknown>)
        : {};
    const orderCode =
      typeof rec.order_code === "string" ? rec.order_code : parsed.data.orderId;
    const sellerHandle =
      typeof rec.seller_handle === "string" ? rec.seller_handle : "seller";

    try {
      revalidatePath("/admin");
      revalidatePath("/admin/transactions");
      revalidatePath("/admin/users");
      revalidatePath("/admin/sellers");
      revalidatePath("/seller");
      revalidatePath("/seller/orders");
      revalidatePath("/transactions");
      revalidatePath("/account");
    } catch {
      // Safe fallback outside Next.js request context
    }

    return {
      ok: true,
      message:
        parsed.data.payoutAmount > 0
          ? `Đã xác nhận đơn ${orderCode} và cộng +${parsed.data.payoutAmount.toLocaleString("vi-VN")} ₫ cho Seller @${sellerHandle}.`
          : `Đã đánh dấu hoàn tất quyết toán đơn ${orderCode} cho Seller @${sellerHandle}.`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi xác nhận cộng tiền cho Seller.",
    };
  }
}

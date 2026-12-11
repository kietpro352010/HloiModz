"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAdminAuditLog } from "@/lib/admin/audit";
import {
  signAdminDeliveryNoteForView,
  signDeliveredKeyLineForView,
} from "@/lib/admin/private-vault";
import { AuthorizationError, requirePermission } from "@/lib/auth/guards";
import {
  getProductSellerInfo,
  isProductOwnedBySeller,
  isSellerProfile,
  parseOrderSellerSettlement,
  type OrderSellerSettlement,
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

export interface InspectOrderKeysResult {
  ok: boolean;
  message?: string;
  keys: OrderKeyRow[];
  signedDeliveryNote?: string | null;
}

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

    if (isSellerProfile(ctx.profile)) {
      const adminClient = tryCreateAdminClient();
      if (!adminClient) {
        return {
          ok: false,
          message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ.",
          keys: [],
        };
      }
      const owned = await verifySellerOwnsOrder(
        adminClient,
        validId.data,
        ctx.userId
      );
      if (!owned.ok) {
        return { ok: false, message: owned.message, keys: [] };
      }

      const { data: keyRows, error: keysErr } = await adminClient
        .from("product_keys")
        .select(
          "id, key_value, status, sold_at, revoked_at, hwid_bound_at, hwid_reset_count, hwid_last_reset_at"
        )
        .eq("order_id", owned.order.id)
        .order("created_at", { ascending: true });

      if (keysErr) {
        return { ok: false, message: mapRpcErrorToVietnamese(keysErr), keys: [] };
      }

      const [signedKeys, signedDeliveryNote] = await Promise.all([
        Promise.all(
          (keyRows ?? []).map(async (row) => ({
            key_id: row.id,
            key_value: await signDeliveredKeyLineForView(row.key_value),
            status: row.status,
            sold_at: row.sold_at,
            revoked_at: row.revoked_at,
            hwid_bound: Boolean(row.hwid_bound_at),
            hwid_reset_count: row.hwid_reset_count ?? 0,
            hwid_last_reset_at: row.hwid_last_reset_at ?? null,
            hwid_next_reset_at: null,
          }))
        ),
        signAdminDeliveryNoteForView(owned.order.admin_delivery_note),
      ]);

      return {
        ok: true,
        keys: signedKeys,
        signedDeliveryNote,
      };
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
        parsed.data.orderId,
        ctx.userId
      );
      if (!owned.ok) {
        return { ok: false, message: owned.message };
      }
      const { order, product } = owned;
      if (order.user_id === ctx.userId) {
        return {
          ok: false,
          message: "Không thể tự duyệt đơn hàng do chính bạn đặt mua.",
        };
      }
      if (order.status !== "pending_approval" && order.status !== "in_progress") {
        return {
          ok: false,
          message: "Đơn hàng này không ở trạng thái chờ giao.",
        };
      }

      const nowIso = new Date().toISOString();
      let deliveredCount = 0;

      if (keys.length > 0) {
        const { data: existingKeys } = await adminClient
          .from("product_keys")
          .select("id, key_value, status")
          .eq("product_id", product.id)
          .in("key_value", keys);

        const existingMap = new Map(
          (existingKeys ?? []).map((k) => [k.key_value, k])
        );
        for (const keyVal of keys) {
          const found = existingMap.get(keyVal);
          if (found) {
            if (found.status !== "available") {
              return {
                ok: false,
                message: `Mục bàn giao đã được sử dụng trước đó (${keyVal.slice(0, 6)}...).`,
              };
            }
            const { data: claimedSingle, error: updKeyErr } = await adminClient
              .from("product_keys")
              .update({
                status: "sold",
                order_id: order.id,
                sold_to: order.user_id,
                sold_at: nowIso,
                hwid_hash: null,
                hwid_bound_at: null,
              })
              .eq("id", found.id)
              .eq("status", "available")
              .select("id");
            if (updKeyErr) {
              return { ok: false, message: mapRpcErrorToVietnamese(updKeyErr) };
            }
            if (!claimedSingle || claimedSingle.length !== 1) {
              return {
                ok: false,
                message: `Mục bàn giao vừa được giao cho đơn khác (${keyVal.slice(0, 6)}...). Vui lòng kiểm tra lại kho.`,
              };
            }
          } else {
            const { error: insKeyErr } = await adminClient
              .from("product_keys")
              .insert({
                product_id: product.id,
                key_value: keyVal,
                status: "sold",
                order_id: order.id,
                sold_to: order.user_id,
                sold_at: nowIso,
                created_by: ctx.userId,
              });
            if (insKeyErr) {
              return { ok: false, message: mapRpcErrorToVietnamese(insKeyErr) };
            }
          }
          deliveredCount += 1;
        }
      } else {
        const { data: availKeys } = await adminClient
          .from("product_keys")
          .select("id")
          .eq("product_id", product.id)
          .eq("status", "available")
          .order("created_at", { ascending: true })
          .limit(order.quantity);

        const availIds = (availKeys ?? []).map((k) => k.id);
        if (availIds.length === order.quantity) {
          const { data: pulledRows, error: pullErr } = await adminClient
            .from("product_keys")
            .update({
              status: "sold",
              order_id: order.id,
              sold_to: order.user_id,
              sold_at: nowIso,
              hwid_hash: null,
              hwid_bound_at: null,
            })
            .in("id", availIds)
            .eq("status", "available")
            .select("id");
          if (pullErr) {
            return { ok: false, message: mapRpcErrorToVietnamese(pullErr) };
          }
          const pulledIds = (pulledRows ?? []).map((r) => r.id);
          if (pulledIds.length !== availIds.length) {
            // Roll back partial claim so no keys remain stuck in sold state for an incomplete order
            if (pulledIds.length > 0) {
              await adminClient
                .from("product_keys")
                .update({
                  status: "available",
                  order_id: null,
                  sold_to: null,
                  sold_at: null,
                })
                .in("id", pulledIds)
                .eq("order_id", order.id);
            }
            return {
              ok: false,
              message:
                "Một số mục trong kho vừa được đơn khác lấy cùng lúc. Vui lòng thử duyệt lại.",
            };
          }
          deliveredCount = pulledIds.length;
        } else if (!deliveryNote.trim()) {
          return {
            ok: false,
            message:
              availIds.length > 0
                ? "Kho key khả dụng không đủ cho số lượng đơn hàng này."
                : "Vui lòng nhập nội dung bàn giao hoặc tải lên kết quả cho khách.",
          };
        }
      }

      const cleanNote = deliveryNote.trim();
      const baseSnap =
        order.product_snapshot &&
        typeof order.product_snapshot === "object" &&
        !Array.isArray(order.product_snapshot)
          ? (order.product_snapshot as Record<string, unknown>)
          : {};
      const existingSettlement = parseOrderSellerSettlement(baseSnap);
      const settlement: OrderSellerSettlement = existingSettlement ?? {
        seller_id: ctx.userId,
        seller_handle: ctx.username,
        status: "pending_admin_review",
        reported_at: nowIso,
        reported_by: ctx.userId,
        settled_at: null,
        settled_by: null,
        settled_amount: null,
        settlement_note: null,
      };
      const nextSnap: Json =
        product.download_url && product.download_url.trim().length > 0
          ? ({
              ...baseSnap,
              download_url: product.download_url.trim(),
              seller_settlement: settlement,
            } as unknown as Json)
          : ({
              ...baseSnap,
              seller_settlement: settlement,
            } as unknown as Json);

      const { data: updatedOrders, error: updOrderErr } = await adminClient
        .from("orders")
        .update({
          status: "completed",
          admin_delivery_note: cleanNote || null,
          approved_at: nowIso,
          approved_by: ctx.userId,
          product_snapshot: nextSnap,
        })
        .eq("id", order.id)
        .in("status", ["pending_approval", "in_progress"])
        .select("id");

      if (updOrderErr || !updatedOrders || updatedOrders.length === 0) {
        return {
          ok: false,
          message: updOrderErr
            ? mapRpcErrorToVietnamese(updOrderErr)
            : "Đơn hàng đã được xử lý trước đó.",
        };
      }

      await adminClient
        .from("products")
        .update({ sold_count: (product.sold_count ?? 0) + order.quantity })
        .eq("id", product.id);

      const notifPreview = cleanNote
        .replace(/\n?\[\[HLOI_ATTACHMENTS_V1:\{.*\}\]\][\s\S]*$/u, "")
        .trim()
        .slice(0, 160);

      await Promise.all([
        writeAdminAuditLog(adminClient, {
          actorId: ctx.userId,
          action: "admin_approve_manual_order",
          targetType: "order",
          targetId: order.id,
          oldData: { status: order.status },
          newData: {
            status: "completed",
            delivered_keys_count: deliveredCount,
            has_delivery_note: cleanNote.length > 0,
            seller_actor: true,
          },
          reason:
            notifPreview ||
            `Seller (@${ctx.username}) duyệt và giao đơn hàng thủ công`,
        }),
        adminClient.from("user_notifications").insert({
          user_id: order.user_id,
          kind: "order",
          title: `Đơn hàng ${order.order_code} đã hoàn tất`,
          body:
            notifPreview ||
            (cleanNote.includes("[[HLOI_ATTACHMENTS_V1:")
              ? "Người bán đã bàn giao ảnh / tệp kết quả — bấm vào đơn để xem & tải về."
              : "Kết quả / Key của bạn đã sẵn sàng trong hóa đơn."),
          href: `/orders/${order.order_code}`,
        }),
        notifyAdminsSellerOrderCompleted(adminClient, {
          orderId: order.id,
          orderCode: order.order_code,
          productName: product.name,
          quantity: order.quantity,
          totalAmount: order.total_amount,
          sellerId: ctx.userId,
          sellerHandle: ctx.username,
          fulfillmentMode: "manual",
        }),
      ]);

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
      const adminClient = tryCreateAdminClient();
      if (!adminClient) {
        return {
          ok: false,
          message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ.",
        };
      }
      const owned = await verifySellerOwnsOrder(
        adminClient,
        parsed.data.orderId,
        ctx.userId
      );
      if (!owned.ok) {
        return { ok: false, message: owned.message };
      }
      const { order, product } = owned;
      if (order.status !== "completed" || product.product_mode !== "paid_auto") {
        return {
          ok: false,
          message: "Chỉ có thể đổi bảo hành key FIFO cho đơn tự động đã hoàn tất.",
        };
      }

      const { data: oldKey } = await adminClient
        .from("product_keys")
        .select("id, key_value, status, order_id")
        .eq("id", parsed.data.oldKeyId)
        .eq("order_id", order.id)
        .eq("status", "sold")
        .maybeSingle();

      if (!oldKey) {
        return {
          ok: false,
          message: "Không tìm thấy key đang hoạt động cần đổi trong đơn hàng này.",
        };
      }

      const { data: nextAvailRows } = await adminClient
        .from("product_keys")
        .select("id, key_value")
        .eq("product_id", product.id)
        .eq("status", "available")
        .order("created_at", { ascending: true })
        .limit(1);

      const replacementKey = nextAvailRows?.[0];
      if (!replacementKey) {
        return {
          ok: false,
          message: "Kho FIFO của sản phẩm này hiện đã hết key khả dụng để đổi bảo hành.",
        };
      }

      const nowIso = new Date().toISOString();
      const { data: claimedReplacement, error: claimErr } = await adminClient
        .from("product_keys")
        .update({
          status: "sold",
          order_id: order.id,
          sold_to: order.user_id,
          sold_at: nowIso,
          hwid_hash: null,
          hwid_bound_at: null,
        })
        .eq("id", replacementKey.id)
        .eq("status", "available")
        .select("id");

      if (claimErr) {
        return { ok: false, message: mapRpcErrorToVietnamese(claimErr) };
      }
      if (!claimedReplacement || claimedReplacement.length !== 1) {
        return {
          ok: false,
          message:
            "Key thay thế vừa được đơn hàng khác lấy cùng lúc. Vui lòng bấm đổi bảo hành lại.",
        };
      }

      await adminClient
        .from("product_keys")
        .update({
          status: "revoked",
          revoked_at: nowIso,
        })
        .eq("id", oldKey.id);

      await Promise.all([
        writeAdminAuditLog(adminClient, {
          actorId: ctx.userId,
          action: "admin_replace_order_key",
          targetType: "order",
          targetId: order.id,
          oldData: { revoked_key_id: oldKey.id },
          newData: { replacement_key_id: replacementKey.id, seller_actor: true },
          reason: parsed.data.reason,
        }),
        adminClient.from("user_notifications").insert({
          user_id: order.user_id,
          kind: "order",
          title: `Đơn ${order.order_code} vừa được cấp key bảo hành mới`,
          body: "Người bán đã thu hồi key lỗi và cấp ngay key mới từ kho cho bạn.",
          href: `/orders/${order.order_code}`,
        }),
      ]);

      const signedReplacement = await signDeliveredKeyLineForView(
        replacementKey.key_value
      );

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
          .select("id, username, email, full_name, role, is_banned")
          .eq("id", order.user_id)
          .maybeSingle(),
        adminClient
          .from("product_keys")
          .select(
            "id, key_value, status, sold_at, revoked_at, hwid_bound_at, hwid_reset_count, hwid_last_reset_at"
          )
          .eq("order_id", order.id)
          .order("created_at", { ascending: true }),
      ]);

      const [signedDeliveryNote, signedKeys] = await Promise.all([
        signAdminDeliveryNoteForView(order.admin_delivery_note),
        Promise.all(
          (keysRes.data ?? []).map(async (row) => ({
            key_id: row.id,
            key_value: await signDeliveredKeyLineForView(row.key_value),
            status: row.status,
            sold_at: row.sold_at,
            revoked_at: row.revoked_at,
            hwid_bound: Boolean(row.hwid_bound_at),
            hwid_reset_count: row.hwid_reset_count ?? 0,
            hwid_last_reset_at: row.hwid_last_reset_at ?? null,
            hwid_next_reset_at: null,
          }))
        ),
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

      return {
        ok: true,
        detail: {
          order,
          signedDeliveryNote,
          canReplaceFifoKey,
          buyer: buyerRes.data
            ? {
                ...buyerRes.data,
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

    const adminClient = tryCreateAdminClient();
    const supabase = await tryCreateClient();
    if (!adminClient || !supabase) {
      return {
        ok: false,
        message: "Chưa cấu hình đầy đủ quyền dịch vụ Supabase Admin.",
      };
    }

    const { data: order, error: orderErr } = await adminClient
      .from("orders")
      .select("*")
      .eq("id", parsed.data.orderId)
      .maybeSingle();

    if (orderErr || !order) {
      return {
        ok: false,
        message: orderErr
          ? mapRpcErrorToVietnamese(orderErr)
          : "Không tìm thấy đơn hàng.",
      };
    }

    if (order.status !== "completed") {
      return {
        ok: false,
        message: "Chỉ có thể xác nhận cộng tiền cho đơn hàng đã hoàn tất.",
      };
    }

    const { data: product } = await adminClient
      .from("products")
      .select("id, name, product_specs")
      .eq("id", order.product_id)
      .maybeSingle();

    const existingSettlement = parseOrderSellerSettlement(order.product_snapshot);
    if (existingSettlement?.status === "settled") {
      return {
        ok: false,
        message: "Đơn hàng này đã được Admin xác nhận quyết toán trước đó.",
      };
    }

    const prodSeller = getProductSellerInfo(product);
    const sellerId = existingSettlement?.seller_id ?? prodSeller.sellerId;
    const sellerHandle =
      existingSettlement?.seller_handle ?? prodSeller.sellerHandle ?? "seller";

    if (!sellerId) {
      return {
        ok: false,
        message: "Đơn hàng này không thuộc sản phẩm của đối tác Seller.",
      };
    }

    const nowIso = new Date().toISOString();
    const previousSnapshot = order.product_snapshot;
    const baseSnap =
      previousSnapshot &&
      typeof previousSnapshot === "object" &&
      !Array.isArray(previousSnapshot)
        ? (previousSnapshot as Record<string, unknown>)
        : {};

    const nextSettlement: OrderSellerSettlement = {
      seller_id: sellerId,
      seller_handle: sellerHandle,
      status: "settled",
      reported_at: existingSettlement?.reported_at || order.approved_at || nowIso,
      reported_by: existingSettlement?.reported_by || sellerId,
      settled_at: nowIso,
      settled_by: ctx.userId,
      settled_amount: parsed.data.payoutAmount,
      settlement_note: parsed.data.note,
    };

    const nextSnapshot: Json = {
      ...baseSnap,
      seller_settlement: nextSettlement,
    } as unknown as Json;

    const { data: settledOrders, error: updSnapErr } = await adminClient
      .from("orders")
      .update({ product_snapshot: nextSnapshot, updated_at: nowIso })
      .eq("id", order.id)
      .eq("updated_at", order.updated_at)
      .select("id");

    if (updSnapErr) {
      return {
        ok: false,
        message: "Không thể lưu trạng thái quyết toán đơn hàng Seller.",
      };
    }

    if (!settledOrders || settledOrders.length !== 1) {
      return {
        ok: false,
        message:
          "Đơn hàng Seller vừa được cập nhật hoặc quyết toán bởi thao tác khác. Vui lòng tải lại trang.",
      };
    }

    if (parsed.data.payoutAmount > 0) {
      const creditReason =
        `Thanh toán doanh thu Seller đơn ${order.order_code}: ${parsed.data.note}`.slice(
          0,
          450
        );
      const { error: balanceErr } = await supabase.rpc("admin_adjust_balance", {
        p_target_user_id: sellerId,
        p_amount: parsed.data.payoutAmount,
        p_reason: creditReason,
        p_is_bonus: parsed.data.isBonus,
      });

      if (balanceErr) {
        await adminClient
          .from("orders")
          .update({ product_snapshot: previousSnapshot })
          .eq("id", order.id);
        return { ok: false, message: mapRpcErrorToVietnamese(balanceErr) };
      }
    }

    await Promise.all([
      writeAdminAuditLog(adminClient, {
        actorId: ctx.userId,
        action: "admin_confirm_seller_payout",
        targetType: "order",
        targetId: order.id,
        oldData: (existingSettlement ?? null) as unknown as Json,
        newData: {
          seller_settlement: nextSettlement,
          payout_amount: parsed.data.payoutAmount,
          is_bonus: parsed.data.isBonus,
        } as unknown as Json,
        reason: parsed.data.note,
      }),
      adminClient.from("user_notifications").insert({
        user_id: sellerId,
        kind: "deposit",
        title:
          parsed.data.payoutAmount > 0
            ? `Admin đã cộng +${parsed.data.payoutAmount.toLocaleString("vi-VN")} ₫ cho đơn ${order.order_code}`
            : `Admin đã xác nhận quyết toán đơn ${order.order_code}`,
        body: parsed.data.note,
        href: "/seller",
      }),
    ]);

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
          ? `Đã xác nhận đơn ${order.order_code} và cộng +${parsed.data.payoutAmount.toLocaleString("vi-VN")} ₫ cho Seller @${sellerHandle}.`
          : `Đã đánh dấu hoàn tất quyết toán đơn ${order.order_code} cho Seller @${sellerHandle}.`,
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

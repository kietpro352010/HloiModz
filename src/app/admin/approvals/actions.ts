"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { updateSiteSettingsSection, writeAdminAuditLog } from "@/lib/admin/audit";
import {
  createStaffChangeRequest,
  STAFF_ACTION_TYPE_LABELS,
} from "@/lib/admin/staff-approvals";
import { syncVariantGroupMetadata } from "@/lib/admin/variant-group-sync";
import {
  AuthorizationError,
  requireOwnerAdmin,
  requireStaff,
} from "@/lib/auth/guards";
import { invalidateCatalogCache } from "@/lib/catalog/store-catalog";
import { handleCheckoutIntentSideEffects } from "@/lib/payments/checkout-intent-side-effects";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import {
  keyPoolUpsertSchema,
  productUpsertSchema,
} from "@/lib/validation/admin";
import {
  StaffApprovalPolicySchema,
  type StaffApprovalPolicy,
} from "@/lib/validation/settings";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface StaffApprovalActionResult {
  ok: boolean;
  message: string;
}

const reviewRequestSchema = z.object({
  requestId: z.string().uuid("Mã đề xuất không hợp lệ."),
  decision: z.enum(["approve", "reject"]),
  reviewNote: z.string().trim().max(400).optional().default(""),
});

const submitMoneyProposalSchema = z.discriminatedUnion("actionType", [
  z.object({
    actionType: z.literal("deposit_approve"),
    depositId: z.string().uuid("Mã phiếu nạp không hợp lệ."),
    title: z.string().trim().min(3).max(160),
    actualCardValue: z.number().int().positive().nullable().optional(),
    note: z.string().trim().max(400).optional().default(""),
  }),
  z.object({
    actionType: z.literal("deposit_reject"),
    depositId: z.string().uuid("Mã phiếu nạp không hợp lệ."),
    title: z.string().trim().min(3).max(160),
    reason: z.string().trim().min(5, "Nhập lý do tối thiểu 5 ký tự.").max(400),
  }),
  z.object({
    actionType: z.literal("order_refund"),
    orderId: z.string().uuid("Mã đơn hàng không hợp lệ."),
    title: z.string().trim().min(3).max(160),
    reason: z.string().trim().min(5, "Nhập lý do hoàn tiền tối thiểu 5 ký tự.").max(400),
  }),
  z.object({
    actionType: z.literal("balance_adjust"),
    targetUserId: z.string().uuid("Mã thành viên không hợp lệ."),
    title: z.string().trim().min(3).max(160),
    amount: z
      .number()
      .int()
      .refine((v) => v !== 0 && Math.abs(v) <= 500_000_000, {
        message: "Số tiền điều chỉnh không hợp lệ.",
      }),
    isBonus: z.boolean().optional().default(true),
    reason: z.string().trim().min(5, "Nhập lý do tối thiểu 5 ký tự.").max(400),
  }),
  z.object({
    actionType: z.literal("unmatched_reconcile"),
    transferId: z.string().uuid("Mã giao dịch lệch không hợp lệ."),
    targetUserId: z.string().uuid("Mã thành viên không hợp lệ."),
    depositId: z.string().uuid().nullable().optional(),
    title: z.string().trim().min(3).max(160),
    reason: z.string().trim().min(5, "Nhập lý do tối thiểu 5 ký tự.").max(400),
  }),
]);

export type SubmitMoneyProposalInput = z.input<typeof submitMoneyProposalSchema>;

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v && typeof v === "object" && !Array.isArray(v));
}

function revalidateAllAdminAndStorePaths(): void {
  const paths = [
    "/admin",
    "/admin/approvals",
    "/admin/products",
    "/admin/orders",
    "/admin/transactions",
    "/admin/users",
    "/admin/settings",
    "/store",
    "/",
    "/deposit",
    "/orders",
    "/account",
  ];
  for (const p of paths) {
    try {
      revalidatePath(p);
    } catch {
      // Safe outside Next.js request context
    }
  }
}

export async function saveStaffApprovalPolicyAction(
  input: StaffApprovalPolicy
): Promise<StaffApprovalActionResult> {
  try {
    const ctx = await requireOwnerAdmin();
    const parsed = StaffApprovalPolicySchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ??
          "Cấu hình chế độ kiểm duyệt không hợp lệ.",
      };
    }

    const res = await updateSiteSettingsSection(ctx, {
      action: "admin_update_staff_approval_policy",
      patch: {
        staff_approval_policy: parsed.data,
      },
      reason: `Chế độ duyệt QTV: Kho=${parsed.data.key_pool_mode}, SP=${parsed.data.product_mode}, Đơn=${parsed.data.order_delivery_mode}`,
    });

    if (!res.ok) {
      return { ok: false, message: res.error };
    }

    revalidateAllAdminAndStorePaths();
    return {
      ok: true,
      message: "Đã lưu chế độ kiểm duyệt cho Quản trị viên.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi lưu chế độ kiểm duyệt.",
    };
  }
}

export async function submitMoneyProposalAction(
  input: SubmitMoneyProposalInput
): Promise<StaffApprovalActionResult> {
  try {
    const ctx = await requireStaff();
    const rl = await checkRateLimit("purchase", `staff-money-req:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Bạn gửi đề xuất quá nhanh. Vui lòng đợi ít giây.",
      };
    }

    const parsed = submitMoneyProposalSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Dữ liệu đề xuất không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const data = parsed.data;
    if (data.actionType === "deposit_approve") {
      return createStaffChangeRequest({
        supabase,
        requesterId: ctx.userId,
        requesterUsername: ctx.username,
        category: "money_request",
        actionType: "deposit_approve",
        targetType: "deposit",
        targetId: data.depositId,
        title: data.title,
        payload: {
          depositId: data.depositId,
          actualCardValue: data.actualCardValue ?? null,
          note: data.note,
        },
        requesterNote: data.note,
      });
    }

    if (data.actionType === "deposit_reject") {
      return createStaffChangeRequest({
        supabase,
        requesterId: ctx.userId,
        requesterUsername: ctx.username,
        category: "money_request",
        actionType: "deposit_reject",
        targetType: "deposit",
        targetId: data.depositId,
        title: data.title,
        payload: {
          depositId: data.depositId,
          reason: data.reason,
        },
        requesterNote: data.reason,
      });
    }

    if (data.actionType === "order_refund") {
      return createStaffChangeRequest({
        supabase,
        requesterId: ctx.userId,
        requesterUsername: ctx.username,
        category: "money_request",
        actionType: "order_refund",
        targetType: "order",
        targetId: data.orderId,
        title: data.title,
        payload: {
          orderId: data.orderId,
          reason: data.reason,
        },
        requesterNote: data.reason,
      });
    }

    if (data.actionType === "balance_adjust") {
      return createStaffChangeRequest({
        supabase,
        requesterId: ctx.userId,
        requesterUsername: ctx.username,
        category: "money_request",
        actionType: "balance_adjust",
        targetType: "user",
        targetId: data.targetUserId,
        title: data.title,
        payload: {
          targetUserId: data.targetUserId,
          amount: data.amount,
          isBonus: data.isBonus,
          reason: data.reason,
        },
        requesterNote: data.reason,
      });
    }

    return createStaffChangeRequest({
      supabase,
      requesterId: ctx.userId,
      requesterUsername: ctx.username,
      category: "money_request",
      actionType: "unmatched_reconcile",
      targetType: "deposit",
      targetId: data.transferId,
      title: data.title,
      payload: {
        transferId: data.transferId,
        targetUserId: data.targetUserId,
        depositId: data.depositId ?? null,
        reason: data.reason,
      },
      requesterNote: data.reason,
    });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi gửi đề xuất lên Admin.",
    };
  }
}

export async function cancelOwnStaffChangeRequestAction(
  requestId: string
): Promise<StaffApprovalActionResult> {
  try {
    const ctx = await requireStaff();
    const validId = z.string().uuid("Mã đề xuất không hợp lệ.").safeParse(requestId);
    if (!validId.success) {
      return { ok: false, message: "Mã đề xuất không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { data, error } = await supabase
      .from("staff_change_requests")
      .update({ status: "cancelled" })
      .eq("id", validId.data)
      .eq("requester_id", ctx.userId)
      .eq("status", "pending")
      .select("id, title")
      .maybeSingle();

    if (error || !data) {
      return {
        ok: false,
        message: "Không thể hủy đề xuất (có thể Admin đã xử lý trước đó).",
      };
    }

    const auditDb = tryCreateAdminClient() ?? supabase;
    await writeAdminAuditLog(auditDb, {
      actorId: ctx.userId,
      action: "staff_cancel_change_request",
      targetType: "staff_change_request",
      targetId: data.id,
      oldData: { status: "pending" },
      newData: { status: "cancelled", title: data.title },
    });

    revalidateAllAdminAndStorePaths();
    return { ok: true, message: "Đã hủy đề xuất chờ duyệt của bạn." };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi hủy đề xuất." };
  }
}

async function executeApprovedStaffRequest(
  supabase: SupabaseClient<Database>,
  adminDb: SupabaseClient<Database>,
  ownerAdminId: string,
  row: Database["public"]["Tables"]["staff_change_requests"]["Row"]
): Promise<{ ok: true; summary: string } | { ok: false; error: string }> {
  const payload = isRecord(row.payload) ? row.payload : {};

  switch (row.action_type) {
    case "key_pool_create": {
      const parsed = keyPoolUpsertSchema.safeParse(payload);
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues[0]?.message ?? "Dữ liệu kho key không hợp lệ." };
      }
      const { name, description, is_active } = parsed.data;
      const { data, error } = await supabase
        .from("key_pools")
        .insert({ name, description, is_active })
        .select("id, name")
        .single();
      if (error || !data) {
        return { ok: false, error: mapRpcErrorToVietnamese(error) };
      }
      await writeAdminAuditLog(adminDb, {
        actorId: ownerAdminId,
        action: "admin_create_key_pool",
        targetType: "product_key",
        targetId: data.id,
        newData: { name: data.name, approved_from_request: row.id },
      });
      return { ok: true, summary: `Đã tạo kho "${data.name}".` };
    }

    case "key_pool_update": {
      const parsed = keyPoolUpsertSchema.safeParse(payload);
      if (!parsed.success || !parsed.data.id) {
        return { ok: false, error: "Dữ liệu cập nhật kho key không hợp lệ." };
      }
      const { id, name, description, is_active } = parsed.data;
      const { error } = await supabase
        .from("key_pools")
        .update({ name, description, is_active })
        .eq("id", id);
      if (error) {
        return { ok: false, error: mapRpcErrorToVietnamese(error) };
      }
      await writeAdminAuditLog(adminDb, {
        actorId: ownerAdminId,
        action: "admin_update_key_pool",
        targetType: "product_key",
        targetId: id,
        newData: { name, is_active, approved_from_request: row.id },
      });
      return { ok: true, summary: `Đã cập nhật kho "${name}".` };
    }

    case "key_pool_delete": {
      const poolId = typeof payload.poolId === "string" ? payload.poolId : row.target_id;
      if (!poolId) return { ok: false, error: "Thiếu mã kho key cần xóa." };
      const { error } = await supabase.from("key_pools").delete().eq("id", poolId);
      if (error) {
        return { ok: false, error: mapRpcErrorToVietnamese(error) };
      }
      await writeAdminAuditLog(adminDb, {
        actorId: ownerAdminId,
        action: "admin_delete_key_pool",
        targetType: "product_key",
        targetId: poolId,
        newData: { deleted: true, approved_from_request: row.id },
      });
      return { ok: true, summary: "Đã xóa kho key theo đề xuất." };
    }

    case "key_pool_import": {
      const poolId = typeof payload.poolId === "string" ? payload.poolId : row.target_id;
      const keys = Array.isArray(payload.keys)
        ? payload.keys.filter((k): k is string => typeof k === "string" && k.trim().length > 0)
        : [];
      if (!poolId || keys.length === 0) {
        return { ok: false, error: "Thiếu kho key hoặc danh sách key cần nạp." };
      }
      const { data, error } = await supabase.rpc("admin_import_pool_keys", {
        p_pool_id: poolId,
        p_keys: keys,
      });
      if (error) {
        return { ok: false, error: mapRpcErrorToVietnamese(error) };
      }
      invalidateCatalogCache();
      const inserted = isRecord(data) ? Number(data.inserted ?? keys.length) : keys.length;
      return { ok: true, summary: `Đã nạp ${inserted} mã/Acc vào kho.` };
    }

    case "key_pool_clear": {
      const poolId = typeof payload.poolId === "string" ? payload.poolId : row.target_id;
      if (!poolId) return { ok: false, error: "Thiếu mã kho key cần dọn." };
      const { error } = await supabase
        .from("product_keys")
        .delete()
        .eq("pool_id", poolId)
        .eq("status", "available");
      if (error) return { ok: false, error: mapRpcErrorToVietnamese(error) };
      invalidateCatalogCache();
      await writeAdminAuditLog(adminDb, {
        actorId: ownerAdminId,
        action: "admin_clear_pool_keys",
        targetType: "product_key",
        targetId: poolId,
        newData: { cleared: true, approved_from_request: row.id },
      });
      return { ok: true, summary: "Đã dọn toàn bộ key chưa bán trong kho." };
    }

    case "key_pool_link_product": {
      const productId = typeof payload.productId === "string" ? payload.productId : row.target_id;
      const poolId = typeof payload.poolId === "string" && payload.poolId.trim() ? payload.poolId.trim() : null;
      if (!productId) return { ok: false, error: "Thiếu mã sản phẩm cần gắn kho." };
      const { error } = await supabase
        .from("products")
        .update({ key_pool_id: poolId })
        .eq("id", productId);
      if (error) return { ok: false, error: mapRpcErrorToVietnamese(error) };
      invalidateCatalogCache();
      await writeAdminAuditLog(adminDb, {
        actorId: ownerAdminId,
        action: "admin_link_product_key_pool",
        targetType: "product",
        targetId: productId,
        newData: { key_pool_id: poolId, approved_from_request: row.id },
      });
      return { ok: true, summary: poolId ? "Đã gắn kho key vào sản phẩm." : "Đã gỡ kho key khỏi sản phẩm." };
    }

    case "product_keys_import": {
      const productId = typeof payload.productId === "string" ? payload.productId : row.target_id;
      const keys = Array.isArray(payload.keys)
        ? payload.keys.filter((k): k is string => typeof k === "string" && k.trim().length > 0)
        : [];
      if (!productId || keys.length === 0) {
        return { ok: false, error: "Thiếu sản phẩm hoặc danh sách key cần nạp." };
      }
      const { data, error } = await supabase.rpc("admin_import_keys", {
        p_product_id: productId,
        p_keys: keys,
      });
      if (error) return { ok: false, error: mapRpcErrorToVietnamese(error) };
      invalidateCatalogCache();
      const inserted = isRecord(data) ? Number(data.inserted ?? keys.length) : keys.length;
      return { ok: true, summary: `Đã nạp ${inserted} key/Acc vào sản phẩm.` };
    }

    case "product_key_delete": {
      const keyId = typeof payload.keyId === "string" ? payload.keyId : row.target_id;
      if (!keyId) return { ok: false, error: "Thiếu mã key cần xóa." };
      const { error } = await supabase
        .from("product_keys")
        .delete()
        .eq("id", keyId)
        .eq("status", "available");
      if (error) return { ok: false, error: mapRpcErrorToVietnamese(error) };
      invalidateCatalogCache();
      return { ok: true, summary: "Đã xóa 1 key chưa bán khỏi kho." };
    }

    case "product_keys_clear": {
      const productId = typeof payload.productId === "string" ? payload.productId : row.target_id;
      if (!productId) return { ok: false, error: "Thiếu mã sản phẩm cần dọn key." };
      const { error } = await supabase
        .from("product_keys")
        .delete()
        .eq("product_id", productId)
        .eq("status", "available");
      if (error) return { ok: false, error: mapRpcErrorToVietnamese(error) };
      invalidateCatalogCache();
      return { ok: true, summary: "Đã dọn toàn bộ key chưa bán của sản phẩm." };
    }

    case "product_create":
    case "product_update": {
      const rawRecord = isRecord(payload.dbPayload) ? payload.dbPayload : payload;
      const productId =
        typeof payload.productId === "string" && payload.productId
          ? payload.productId
          : row.action_type === "product_update"
            ? row.target_id
            : null;
      const oldVariantGroup =
        typeof payload.oldVariantGroup === "string" ? payload.oldVariantGroup : null;

      // Re-validate minimal product safety fields if raw form input was passed
      if (!isRecord(payload.dbPayload)) {
        const parsed = productUpsertSchema.safeParse(payload);
        if (!parsed.success) {
          return {
            ok: false,
            error: parsed.error.issues[0]?.message ?? "Dữ liệu sản phẩm không hợp lệ.",
          };
        }
      }

      const safeWrite: Record<string, unknown> = { ...rawRecord };
      // Never let a staff proposal overwrite cost_price (COGS is Owner-only)
      delete safeWrite.cost_price;
      delete safeWrite.id;

      if (productId) {
        const { data: updated, error } = await supabase
          .from("products")
          .update(safeWrite as Database["public"]["Tables"]["products"]["Update"])
          .eq("id", productId)
          .select("id, name, variant_group")
          .single();
        if (error || !updated) {
          return { ok: false, error: mapRpcErrorToVietnamese(error) };
        }
        await syncVariantGroupMetadata(adminDb, [
          oldVariantGroup,
          updated.variant_group,
        ]);
        invalidateCatalogCache();
        await writeAdminAuditLog(adminDb, {
          actorId: ownerAdminId,
          action: "admin_update_product",
          targetType: "product",
          targetId: updated.id,
          newData: { name: updated.name, approved_from_request: row.id },
        });
        return { ok: true, summary: `Đã cập nhật sản phẩm "${updated.name}".` };
      }

      const { data: inserted, error } = await supabase
        .from("products")
        .insert(safeWrite as Database["public"]["Tables"]["products"]["Insert"])
        .select("id, name, variant_group")
        .single();
      if (error || !inserted) {
        return { ok: false, error: mapRpcErrorToVietnamese(error) };
      }
      await syncVariantGroupMetadata(adminDb, [inserted.variant_group]);
      invalidateCatalogCache();
      await writeAdminAuditLog(adminDb, {
        actorId: ownerAdminId,
        action: "admin_create_product",
        targetType: "product",
        targetId: inserted.id,
        newData: { name: inserted.name, approved_from_request: row.id },
      });
      return { ok: true, summary: `Đã tạo sản phẩm "${inserted.name}".` };
    }

    case "product_quick_update": {
      const productId = typeof payload.productId === "string" ? payload.productId : row.target_id;
      if (!productId) return { ok: false, error: "Thiếu mã sản phẩm." };
      const updatePatch: Database["public"]["Tables"]["products"]["Update"] = {};
      if (typeof payload.price === "number" && Number.isFinite(payload.price) && payload.price >= 0) {
        updatePatch.price = Math.trunc(payload.price);
      }
      if (payload.original_price === null || (typeof payload.original_price === "number" && Number.isFinite(payload.original_price))) {
        updatePatch.original_price = payload.original_price === null ? null : Math.trunc(payload.original_price);
      }
      if (payload.stock_limit === null || (typeof payload.stock_limit === "number" && Number.isFinite(payload.stock_limit))) {
        updatePatch.stock_limit = payload.stock_limit === null ? null : Math.trunc(payload.stock_limit);
      }
      const { data: updated, error } = await supabase
        .from("products")
        .update(updatePatch)
        .eq("id", productId)
        .select("id, name, variant_group")
        .single();
      if (error || !updated) {
        return { ok: false, error: mapRpcErrorToVietnamese(error) };
      }
      await syncVariantGroupMetadata(adminDb, [updated.variant_group]);
      invalidateCatalogCache();
      return { ok: true, summary: `Đã cập nhật nhanh giá/tồn kho cho "${updated.name}".` };
    }

    case "product_toggle_flag": {
      const productId = typeof payload.productId === "string" ? payload.productId : row.target_id;
      const field = payload.field;
      const value = payload.value;
      if (
        !productId ||
        (field !== "is_visible" && field !== "is_on_sale" && field !== "is_featured") ||
        typeof value !== "boolean"
      ) {
        return { ok: false, error: "Dữ liệu bật/tắt trạng thái sản phẩm không hợp lệ." };
      }
      const flagPatch =
        field === "is_visible"
          ? { is_visible: value }
          : field === "is_on_sale"
            ? { is_on_sale: value }
            : { is_featured: value };
      const { data: updated, error } = await supabase
        .from("products")
        .update(flagPatch)
        .eq("id", productId)
        .select("id, name, variant_group")
        .single();
      if (error || !updated) {
        return { ok: false, error: mapRpcErrorToVietnamese(error) };
      }
      await syncVariantGroupMetadata(adminDb, [updated.variant_group]);
      invalidateCatalogCache();
      return { ok: true, summary: `Đã đổi trạng thái sản phẩm "${updated.name}".` };
    }

    case "order_approve_delivery": {
      const orderId = typeof payload.orderId === "string" ? payload.orderId : row.target_id;
      const deliveredKeys = Array.isArray(payload.deliveredKeys)
        ? payload.deliveredKeys.filter((k): k is string => typeof k === "string" && k.trim().length > 0)
        : [];
      const deliveryNote =
        typeof payload.deliveryNote === "string" ? payload.deliveryNote : "";
      if (!orderId) return { ok: false, error: "Thiếu mã đơn hàng cần bàn giao." };

      const { error } = await supabase.rpc("admin_approve_manual_order", {
        p_order_id: orderId,
        p_delivered_keys: deliveredKeys,
        p_delivery_note: deliveryNote,
      });
      if (error) return { ok: false, error: mapRpcErrorToVietnamese(error) };
      invalidateCatalogCache();
      return { ok: true, summary: "Đã duyệt & hoàn tất bàn giao đơn hàng cho khách." };
    }

    case "deposit_approve": {
      const depositId = typeof payload.depositId === "string" ? payload.depositId : row.target_id;
      const note = typeof payload.note === "string" ? payload.note : "";
      const actualCardValue =
        typeof payload.actualCardValue === "number" && Number.isFinite(payload.actualCardValue) && payload.actualCardValue > 0
          ? Math.trunc(payload.actualCardValue)
          : undefined;
      if (!depositId) return { ok: false, error: "Thiếu mã phiếu nạp." };

      const { data, error } = await supabase.rpc("admin_approve_manual_deposit", {
        p_deposit_id: depositId,
        p_note: note,
        ...(actualCardValue !== undefined
          ? { p_actual_card_value: actualCardValue }
          : {}),
      });
      if (error) return { ok: false, error: mapRpcErrorToVietnamese(error) };

      const resRec = isRecord(data) ? data : {};
      if (!resRec.already_paid) {
        await handleCheckoutIntentSideEffects(resRec.checkout_intent_outcome, {
          source: "Admin duyệt đề xuất nạp từ QTV",
          depositId,
          amount: Number(resRec.amount ?? 0),
        });
      }
      return {
        ok: true,
        summary: `Đã duyệt cộng ${Number(resRec.amount ?? 0).toLocaleString("vi-VN")} ₫ vào ví khách.`,
      };
    }

    case "deposit_reject": {
      const depositId = typeof payload.depositId === "string" ? payload.depositId : row.target_id;
      const reason = typeof payload.reason === "string" ? payload.reason : "Admin từ chối phiếu nạp theo đề xuất QTV";
      if (!depositId) return { ok: false, error: "Thiếu mã phiếu nạp." };

      const { error } = await supabase.rpc("admin_reject_manual_deposit", {
        p_deposit_id: depositId,
        p_reason: reason,
      });
      if (error) return { ok: false, error: mapRpcErrorToVietnamese(error) };
      return { ok: true, summary: "Đã từ chối phiếu nạp theo đề xuất." };
    }

    case "order_refund": {
      const orderId = typeof payload.orderId === "string" ? payload.orderId : row.target_id;
      const reason = typeof payload.reason === "string" ? payload.reason : "Hoàn tiền đơn hàng theo đề xuất QTV";
      if (!orderId) return { ok: false, error: "Thiếu mã đơn hàng." };

      const { error } = await supabase.rpc("admin_refund_order", {
        p_order_id: orderId,
        p_reason: reason,
      });
      if (error) return { ok: false, error: mapRpcErrorToVietnamese(error) };
      invalidateCatalogCache();
      return { ok: true, summary: "Đã hoàn tiền đơn hàng về ví khách." };
    }

    case "balance_adjust": {
      const targetUserId =
        typeof payload.targetUserId === "string" ? payload.targetUserId : row.target_id;
      const amount = Number(payload.amount ?? 0);
      const isBonus = Boolean(payload.isBonus);
      const reason = typeof payload.reason === "string" ? payload.reason : "Điều chỉnh số dư theo đề xuất QTV";
      if (!targetUserId || !Number.isFinite(amount) || amount === 0) {
        return { ok: false, error: "Dữ liệu điều chỉnh số dư không hợp lệ." };
      }

      const { error } = await supabase.rpc("admin_adjust_balance", {
        p_target_user_id: targetUserId,
        p_amount: Math.trunc(amount),
        p_reason: reason,
        p_is_bonus: isBonus,
      });
      if (error) return { ok: false, error: mapRpcErrorToVietnamese(error) };
      return {
        ok: true,
        summary: `Đã điều chỉnh ${amount > 0 ? "+" : ""}${Math.trunc(amount).toLocaleString("vi-VN")} ₫ cho ví khách.`,
      };
    }

    case "unmatched_reconcile": {
      const transferId = typeof payload.transferId === "string" ? payload.transferId : row.target_id;
      const action = payload.action === "ignore" ? "ignore" : "credit";
      const targetUserId = typeof payload.targetUserId === "string" && payload.targetUserId.trim() ? payload.targetUserId.trim() : null;
      const depositId =
        typeof payload.depositId === "string" && payload.depositId.trim()
          ? payload.depositId.trim()
          : null;
      const reason = typeof payload.reason === "string" ? payload.reason : "Đối soát giao dịch lệch theo đề xuất QTV";
      if (!transferId || (action === "credit" && !targetUserId)) {
        return { ok: false, error: "Thiếu mã giao dịch lệch hoặc thành viên nhận tiền." };
      }

      const { data: resolvedData, error } = await supabase.rpc(
        "admin_resolve_unmatched_transfer",
        {
          p_transfer_id: transferId,
          p_action: action,
          p_target_user_id: targetUserId,
          p_deposit_id: depositId,
          p_note: reason,
          p_ignore_matched_deposit: false,
        }
      );
      if (error) return { ok: false, error: mapRpcErrorToVietnamese(error) };
      if (action === "credit") {
        const resRec = isRecord(resolvedData) ? resolvedData : {};
        await handleCheckoutIntentSideEffects(resRec.checkout_intent_outcome, {
          source: "Admin duyệt đối soát giao dịch lệch từ QTV",
          depositId: depositId ?? transferId,
          amount: Number(resRec.amount ?? 0),
        });
      }
      return {
        ok: true,
        summary:
          action === "ignore"
            ? "Đã bỏ qua giao dịch lệch theo đề xuất."
            : "Đã đối soát & cộng tiền giao dịch lệch vào ví khách.",
      };
    }

    default:
      return {
        ok: false,
        error: `Loại đề xuất "${row.action_type}" chưa được hỗ trợ thực thi.`,
      };
  }
}

export async function reviewStaffChangeRequestAction(input: {
  requestId: string;
  decision: "approve" | "reject";
  reviewNote?: string;
}): Promise<StaffApprovalActionResult> {
  try {
    const ctx = await requireOwnerAdmin();
    const rl = await checkRateLimit("purchase", `admin-review-req:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Thao tác kiểm duyệt quá nhanh. Vui lòng đợi ít giây.",
      };
    }

    const parsed = reviewRequestSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Dữ liệu xét duyệt không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    const adminClient = tryCreateAdminClient();
    if (!supabase || !adminClient) {
      return {
        ok: false,
        message: "Chưa cấu hình đầy đủ kết nối Supabase / service_role.",
      };
    }

    const cleanNote = parsed.data.reviewNote.trim();

    // Atomic optimistic lock: pending -> processing (prevents double-execution!)
    const { data: lockedReq, error: lockErr } = await adminClient
      .from("staff_change_requests")
      .update({
        status: "processing",
        reviewed_by: ctx.userId,
        review_note: cleanNote || null,
      })
      .eq("id", parsed.data.requestId)
      .eq("status", "pending")
      .select("*")
      .maybeSingle();

    if (lockErr || !lockedReq) {
      return {
        ok: false,
        message: "Đề xuất này đã được xử lý hoặc không còn ở trạng thái chờ duyệt.",
      };
    }

    const nowIso = new Date().toISOString();

    if (parsed.data.decision === "reject") {
      const rejectReason = cleanNote || "Admin đã từ chối đề xuất này.";
      await adminClient
        .from("staff_change_requests")
        .update({
          status: "rejected",
          reviewed_by: ctx.userId,
          reviewed_at: nowIso,
          review_note: rejectReason,
        })
        .eq("id", lockedReq.id);

      await writeAdminAuditLog(adminClient, {
        actorId: ctx.userId,
        action: "admin_reject_staff_request",
        targetType: "staff_change_request",
        targetId: lockedReq.id,
        oldData: { status: "pending", action_type: lockedReq.action_type },
        newData: {
          status: "rejected",
          title: lockedReq.title,
          review_note: rejectReason,
        },
        reason: rejectReason,
      });

      revalidateAllAdminAndStorePaths();
      return { ok: true, message: "Đã từ chối đề xuất của Quản trị viên." };
    }

    // Execute approved change
    const execRes = await executeApprovedStaffRequest(
      supabase,
      adminClient,
      ctx.userId,
      lockedReq
    );

    if (!execRes.ok) {
      // Roll back lock to pending so Owner Admin can inspect/retry or reject
      await adminClient
        .from("staff_change_requests")
        .update({
          status: "pending",
          reviewed_by: null,
          review_note: null,
        })
        .eq("id", lockedReq.id);
      return {
        ok: false,
        message: `Không thể thực thi đề xuất: ${execRes.error}`,
      };
    }

    const finalNote = cleanNote || execRes.summary;
    await adminClient
      .from("staff_change_requests")
      .update({
        status: "approved",
        reviewed_by: ctx.userId,
        reviewed_at: nowIso,
        review_note: finalNote,
      })
      .eq("id", lockedReq.id);

    await writeAdminAuditLog(adminClient, {
      actorId: ctx.userId,
      action: "admin_approve_staff_request",
      targetType: "staff_change_request",
      targetId: lockedReq.id,
      oldData: { status: "pending", action_type: lockedReq.action_type },
      newData: {
        status: "approved",
        action_label:
          STAFF_ACTION_TYPE_LABELS[lockedReq.action_type] ?? lockedReq.action_type,
        title: lockedReq.title,
        review_note: finalNote,
      },
      reason: finalNote,
    });

    revalidateAllAdminAndStorePaths();
    return { ok: true, message: `Đã duyệt & áp dụng: ${execRes.summary}` };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi xét duyệt đề xuất.",
    };
  }
}

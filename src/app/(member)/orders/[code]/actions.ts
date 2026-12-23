"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { getProductSellerInfo } from "@/lib/auth/roles";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/types";
import { runAfterResponse } from "@/lib/utils/after-response";
import { parseServiceFields } from "@/lib/utils/credential-format";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import { serviceInputsRecordSchema } from "@/lib/validation/order";
import {
  isSensitiveServiceField,
  validateRawServiceInputsEntries,
  validateServiceInputsForProduct,
} from "@/lib/validation/service-inputs";

const uuidSchema = z.string().trim().uuid("Mã định danh không hợp lệ.");

export interface CancelOverdueOrderResult {
  ok: boolean;
  message: string;
  refundedAmount?: number;
  balanceAfter?: number;
}

export interface ResetOrderKeyHwidResult {
  ok: boolean;
  message: string;
  resetCount?: number;
  nextResetAvailableAt?: string | null;
}

async function safeInvalidateCatalogCache(): Promise<void> {
  try {
    const { invalidateCatalogCache } = await import("@/lib/catalog/store-catalog");
    invalidateCatalogCache();
  } catch {
    // Ignore outside Next.js cache context
  }
}

export async function cancelOverdueServiceOrderAction(
  orderId: string
): Promise<CancelOverdueOrderResult> {
  try {
    const ctx = await requireUser();

    const rl = await checkRateLimit("purchase", `cancel-overdue:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message:
          "Bạn thao tác hủy đơn quá hạn quá nhanh. Vui lòng thử lại sau ít phút.",
      };
    }

    const parsedId = uuidSchema.safeParse(orderId);
    if (!parsedId.success) {
      return {
        ok: false,
        message: "Mã đơn hàng không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return {
        ok: false,
        message: "Chưa cấu hình kết nối Supabase.",
      };
    }

    const { data, error } = await supabase.rpc(
      "cancel_overdue_service_order",
      {
        p_order_id: parsedId.data,
      }
    );

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    const rec =
      data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : {};
    const orderCode =
      typeof rec.order_code === "string" ? rec.order_code : parsedId.data;
    const refundedAmount =
      typeof rec.refunded_amount === "number" ? rec.refunded_amount : 0;
    const balanceAfter =
      typeof rec.balance_after === "number" ? rec.balance_after : undefined;

    runAfterResponse(async () => {
      await dispatchAdminAlert({
        kind: "order",
        title: `Khách tự hủy đơn quá hạn SLA: ${orderCode}`,
        lines: [
          `Hệ thống đã hoàn 100% (${refundedAmount.toLocaleString("vi-VN")} ₫) về Ví khách hàng.`,
        ],
      });
      const adminDb = tryCreateAdminClient();
      if (adminDb) {
        try {
          const { data: ordRow } = await adminDb
            .from("orders")
            .select("product_id")
            .eq("id", parsedId.data)
            .maybeSingle();
          if (ordRow?.product_id) {
            const { data: prodRow } = await adminDb
              .from("products")
              .select("name, product_specs")
              .eq("id", ordRow.product_id)
              .maybeSingle();
            const sellerId = getProductSellerInfo(prodRow).sellerId;
            if (sellerId) {
              await adminDb.from("user_notifications").insert({
                user_id: sellerId,
                kind: "order",
                title: `Đơn quá hạn SLA đã tự hủy: ${orderCode}`,
                body: `Khách tự hủy đơn ${prodRow?.name ?? orderCode} do quá cam kết SLA và hệ thống đã hoàn ${refundedAmount.toLocaleString("vi-VN")} ₫ về ví khách.`,
                href: `/seller/orders?q=${encodeURIComponent(orderCode)}`,
              });
            }
          }
        } catch {
          // Non-fatal Seller cancellation notification
        }
      }
    });

    await safeInvalidateCatalogCache();

    try {
      revalidatePath("/orders");
      revalidatePath(`/orders/${orderCode}`);
      revalidatePath("/library");
      revalidatePath("/transactions");
      revalidatePath("/deposit");
      revalidatePath("/account");
      revalidatePath("/admin/orders");
      revalidatePath("/admin");
      revalidatePath("/admin/users");
      revalidatePath("/admin/transactions");
      revalidatePath("/seller");
      revalidatePath("/seller/orders");
      revalidatePath("/store");
      revalidatePath("/");
    } catch {
      // Ignore outside request context
    }

    return {
      ok: true,
      message: `Đã hủy đơn ${orderCode} do quá hạn SLA và hoàn ${refundedAmount.toLocaleString("vi-VN")} ₫ về Ví.`,
      refundedAmount,
      balanceAfter,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Đã xảy ra lỗi hệ thống khi hủy đơn quá hạn SLA.",
    };
  }
}

export async function resetOrderKeyHwidAction(input: {
  orderId: string;
  keyId: string;
  orderCode?: string;
}): Promise<ResetOrderKeyHwidResult> {
  try {
    const ctx = await requireUser();

    const rl = await checkRateLimit("purchase", `hwid-reset:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Bạn thao tác đặt lại HWID quá nhanh. Vui lòng thử lại sau ít phút.",
      };
    }

    const parsedOrderId = uuidSchema.safeParse(input.orderId);
    const parsedKeyId = uuidSchema.safeParse(input.keyId);
    if (!parsedOrderId.success || !parsedKeyId.success) {
      return {
        ok: false,
        message: "Thông tin mã đơn hàng hoặc mã Key không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return {
        ok: false,
        message: "Chưa cấu hình kết nối Supabase.",
      };
    }

    let canonicalOrderCode: string | null = null;
    if (typeof (supabase as { from?: unknown }).from === "function") {
      try {
        const { data: orderRow } = await supabase
          .from("orders")
          .select("order_code")
          .eq("id", parsedOrderId.data)
          .eq("user_id", ctx.userId)
          .maybeSingle();
        if (
          typeof orderRow?.order_code === "string" &&
          orderRow.order_code.trim()
        ) {
          canonicalOrderCode = orderRow.order_code.trim();
        }
      } catch {
        // Non-fatal fallback
      }
    } else if (
      typeof input.orderCode === "string" &&
      /^[A-Za-z0-9_-]{3,64}$/.test(input.orderCode.trim())
    ) {
      canonicalOrderCode = input.orderCode.trim();
    }

    const { data, error } = await supabase.rpc("member_reset_order_key_hwid", {
      p_order_id: parsedOrderId.data,
      p_key_id: parsedKeyId.data,
    });

    if (error) {
      const errText =
        typeof error.message === "string" ? error.message : String(error);
      if (errText.includes("HWID_RESET_COOLDOWN")) {
        return {
          ok: false,
          message:
            "Mỗi Key chỉ được tự đặt lại thiết bị (HWID) 1 lần mỗi 7 ngày. Nếu cần hỗ trợ khẩn cấp, hãy bấm Báo lỗi bảo hành cạnh Key này.",
        };
      }
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    const rec =
      data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : {};
    const resetCount =
      typeof rec.hwid_reset_count === "number"
        ? rec.hwid_reset_count
        : undefined;
    const nextResetAvailableAt =
      typeof rec.next_reset_available_at === "string"
        ? rec.next_reset_available_at
        : null;

    try {
      revalidatePath("/orders");
      if (canonicalOrderCode) {
        revalidatePath(`/orders/${canonicalOrderCode}`);
      }
    } catch {
      // Ignore outside Next.js request context
    }

    return {
      ok: true,
      resetCount,
      nextResetAvailableAt,
      message:
        "Đã gỡ khóa thiết bị (HWID) thành công! Bạn có thể đăng nhập trên thiết bị mới ngay bây giờ.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Đã xảy ra lỗi khi đặt lại khóa thiết bị (HWID).",
    };
  }
}

export const ORDER_SERVICE_INPUT_EDIT_WINDOW_MS = 15 * 60 * 1000;

export interface UpdatePendingOrderServiceInputsResult {
  ok: boolean;
  message: string;
  updatedInputs?: Record<string, string>;
}

const updatePendingServiceInputsSchema = z.object({
  orderId: uuidSchema,
  serviceInputs: serviceInputsRecordSchema,
});

export async function updatePendingOrderServiceInputsAction(input: {
  orderId: string;
  serviceInputs: Record<string, string>;
}): Promise<UpdatePendingOrderServiceInputsResult> {
  try {
    const ctx = await requireUser();

    const rl = await checkRateLimit("purchase", `edit-svc:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Bạn chỉnh sửa thông tin đơn quá nhanh. Vui lòng thử lại sau ít phút.",
      };
    }

    const parsed = updatePendingServiceInputsSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Dữ liệu cập nhật thông tin đơn không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    const adminClient = tryCreateAdminClient();
    if (!supabase || !adminClient) {
      return {
        ok: false,
        message: "Chưa cấu hình đầy đủ kết nối Supabase.",
      };
    }

    const { data: order, error: orderErr } = await supabase
      .from("orders")
      .select("id, order_code, user_id, product_id, status, created_at, service_inputs, product_snapshot")
      .eq("id", parsed.data.orderId)
      .eq("user_id", ctx.userId)
      .maybeSingle();

    if (orderErr || !order) {
      return {
        ok: false,
        message: "Không tìm thấy đơn hàng hợp lệ thuộc tài khoản của bạn.",
      };
    }

    if (order.status !== "pending_approval") {
      return {
        ok: false,
        message:
          "Chỉ có thể sửa thông tin khi đơn hàng đang ở trạng thái Chờ tiếp nhận.",
      };
    }

    const createdMs = Date.parse(order.created_at);
    if (
      !Number.isFinite(createdMs) ||
      Date.now() - createdMs > ORDER_SERVICE_INPUT_EDIT_WINDOW_MS
    ) {
      return {
        ok: false,
        message:
          "Đã quá thời hạn 15 phút tự chỉnh sửa thông tin đơn. Vui lòng mở Chat hỗ trợ để Admin cập nhật giúp bạn.",
      };
    }

    const { data: prodMeta } = await supabase
      .from("products_public")
      .select("id, name, product_mode, service_fields, product_specs")
      .eq("id", order.product_id)
      .maybeSingle();

    const serviceFields = parseServiceFields(prodMeta?.service_fields);
    if (serviceFields.length > 0) {
      const validation = validateServiceInputsForProduct(
        serviceFields,
        parsed.data.serviceInputs
      );
      if (!validation.ok) {
        return {
          ok: false,
          message:
            validation.firstError ??
            "Vui lòng kiểm tra lại Email / thông tin dịch vụ bắt buộc.",
        };
      }
    } else {
      const existingInputs =
        order.service_inputs &&
        typeof order.service_inputs === "object" &&
        !Array.isArray(order.service_inputs)
          ? (order.service_inputs as Record<string, unknown>)
          : {};
      const allowedExistingKeys = new Set(
        Object.keys(existingInputs)
          .map((k) => k.trim())
          .filter(Boolean)
      );
      if (allowedExistingKeys.size === 0) {
        return {
          ok: false,
          message:
            "Đơn hàng này không có trường thông tin dịch vụ nào được cấu hình để chỉnh sửa.",
        };
      }
      const submittedEntries = Object.entries(parsed.data.serviceInputs);
      if (submittedEntries.length > 6) {
        return {
          ok: false,
          message: "Tối đa 6 trường thông tin có thể cập nhật cho đơn hàng này.",
        };
      }
      let totalChars = 0;
      for (const [rawKey, rawVal] of submittedEntries) {
        const cleanKey = rawKey.trim();
        if (!allowedExistingKeys.has(cleanKey)) {
          return {
            ok: false,
            message:
              "Chỉ được phép chỉnh sửa các trường thông tin đã có trên đơn hàng.",
          };
        }
        totalChars += cleanKey.length + rawVal.trim().length;
      }
      if (totalChars > 3_000) {
        return {
          ok: false,
          message: "Tổng độ dài thông tin dịch vụ không được vượt quá 3.000 ký tự.",
        };
      }
      const fallbackValidation = validateRawServiceInputsEntries(
        parsed.data.serviceInputs
      );
      if (!fallbackValidation.ok) {
        return {
          ok: false,
          message:
            fallbackValidation.firstError ??
            "Vui lòng kiểm tra lại Email / thông tin dịch vụ.",
        };
      }
    }

    // Preserve display keys in existing order.service_inputs (fallback to field.label / input key)
    const normalizedRecord: Record<string, string> = {};
    const sensitiveDisplayKeys = new Set<string>();
    if (serviceFields.length > 0) {
      const seenKeys = new Set<string>();
      for (const field of serviceFields) {
        const rawVal =
          parsed.data.serviceInputs[field.id] ??
          parsed.data.serviceInputs[field.label] ??
          "";
        const trimmed = rawVal.trim().slice(0, 500);
        if (!trimmed) continue;
        let displayKey = (field.label || field.id).trim().slice(0, 80);
        if (seenKeys.has(displayKey)) {
          displayKey = `${displayKey.slice(0, 64)} (${field.id.slice(0, 12)})`;
        }
        seenKeys.add(displayKey);
        normalizedRecord[displayKey] = trimmed;
        if (isSensitiveServiceField(field.id, field.label)) {
          sensitiveDisplayKeys.add(displayKey);
        }
      }
    } else {
      for (const [k, v] of Object.entries(parsed.data.serviceInputs)) {
        const cleanKey = k.trim().slice(0, 80);
        const cleanVal = v.trim().slice(0, 500);
        if (cleanKey && cleanVal) {
          normalizedRecord[cleanKey] = cleanVal;
          if (isSensitiveServiceField(cleanKey, cleanKey)) {
            sensitiveDisplayKeys.add(cleanKey);
          }
        }
      }
    }

    const baseSnap =
      order.product_snapshot &&
      typeof order.product_snapshot === "object" &&
      !Array.isArray(order.product_snapshot)
        ? (order.product_snapshot as Record<string, unknown>)
        : {};
    const nextSnapshot: Json = {
      ...baseSnap,
      service_inputs: normalizedRecord,
    } as unknown as Json;

    const { data: updatedRows, error: updErr } = await adminClient
      .from("orders")
      .update({
        service_inputs: normalizedRecord as unknown as Json,
        product_snapshot: nextSnapshot,
      })
      .eq("id", order.id)
      .eq("user_id", ctx.userId)
      .eq("status", "pending_approval")
      .select("id");

    if (updErr || !updatedRows || updatedRows.length === 0) {
      return {
        ok: false,
        message: "Đơn hàng đã chuyển trạng thái xử lý hoặc không thể cập nhật.",
      };
    }

    const maskedEntries = Object.entries(normalizedRecord).map(([k, v]) =>
      sensitiveDisplayKeys.has(k) || isSensitiveServiceField(k, k)
        ? { k, v: "•••••••• (đã ẩn)" }
        : { k, v: v.slice(0, 120) }
    );
    const maskedLines = maskedEntries
      .slice(0, 8)
      .map(({ k, v }) => `- ${k}: ${v}`);
    const sellerOwnerId = getProductSellerInfo(prodMeta).sellerId;
    const sellerNotifPreview = maskedEntries
      .map(({ k, v }) => `${k}: ${v}`)
      .join(" · ")
      .slice(0, 420);

    runAfterResponse(async () => {
      await dispatchAdminAlert({
        kind: "order",
        title: `Khách cập nhật thông tin đơn ${order.order_code}`,
        lines: [`Tài khoản: @${ctx.username || "member"}`, ...maskedLines],
      });
      if (sellerOwnerId) {
        try {
          await adminClient.from("user_notifications").insert({
            user_id: sellerOwnerId,
            kind: "order",
            title: `Khách cập nhật thông tin đơn ${order.order_code}`,
            body: `@${ctx.username || "member"} vừa sửa thông tin nhận dịch vụ: ${sellerNotifPreview}`,
            href: `/seller/orders?q=${encodeURIComponent(order.order_code)}`,
          });
        } catch {
          // Non-fatal Seller notification
        }
      }
    });

    try {
      revalidatePath("/orders");
      revalidatePath(`/orders/${order.order_code}`);
      revalidatePath("/admin/orders");
      revalidatePath("/admin/transactions");
      revalidatePath("/seller");
      revalidatePath("/seller/orders");
    } catch {
      // Ignore outside Next.js request context
    }

    return {
      ok: true,
      message: "Đã cập nhật thông tin nhận dịch vụ cho đơn hàng.",
      updatedInputs: normalizedRecord,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Đã xảy ra lỗi hệ thống khi cập nhật thông tin đơn hàng.",
    };
  }
}

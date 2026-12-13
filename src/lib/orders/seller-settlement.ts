import "server-only";
import {
  getProductSellerInfo,
  parseOrderSellerSettlement,
  type OrderSellerSettlement,
} from "@/lib/auth/roles";
import { formatAccountHandle } from "@/lib/auth/username";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { parseServiceFields } from "@/lib/utils/credential-format";
import { isSensitiveServiceField } from "@/lib/validation/service-inputs";

type AdminDbClient = NonNullable<ReturnType<typeof tryCreateAdminClient>>;

function formatServiceInputsNotificationSummary(
  serviceInputs: unknown,
  rawServiceFields?: unknown
): string {
  if (!serviceInputs || typeof serviceInputs !== "object" || Array.isArray(serviceInputs)) {
    return "";
  }
  const sensitiveKeys = new Set<string>();
  for (const field of parseServiceFields(rawServiceFields)) {
    if (isSensitiveServiceField(field.id, field.label)) {
      sensitiveKeys.add(field.id.trim().toLowerCase());
      sensitiveKeys.add(field.label.trim().toLowerCase());
    }
  }
  const parts: string[] = [];
  for (const [key, rawVal] of Object.entries(
    serviceInputs as Record<string, unknown>
  )) {
    if (typeof rawVal !== "string" || !rawVal.trim()) continue;
    const isSensitive =
      sensitiveKeys.has(key.trim().toLowerCase()) ||
      isSensitiveServiceField(key, key);
    const displayVal = isSensitive
      ? "•••••••• (đã ẩn)"
      : rawVal.trim().slice(0, 80);
    parts.push(`${key}: ${displayVal}`);
    if (parts.length >= 4) break;
  }
  return parts.join(" · ");
}

export async function notifySellerLowStock(
  adminClient: AdminDbClient,
  params: {
    sellerId: string;
    productId: string;
    productName: string;
    remaining: number;
    threshold: number;
    isKeyPool: boolean;
  }
): Promise<void> {
  try {
    const unitLabel = params.isKeyPool ? "key" : "suất";
    const href = params.isKeyPool
      ? `/seller/products?tab=keys&productId=${encodeURIComponent(params.productId)}`
      : "/seller/products";
    await adminClient.from("user_notifications").insert({
      user_id: params.sellerId,
      kind: "system",
      title: `Cảnh báo sắp hết ${unitLabel}: ${params.productName}`,
      body: `Còn ${params.remaining} ${unitLabel} (ngưỡng cảnh báo ≤ ${params.threshold}). Vui lòng nạp thêm kho để không gián đoạn đơn mới.`,
      href,
    });
  } catch {
    // Non-fatal low-stock Seller notification
  }
}

export async function notifyAdminsSellerOrderCompleted(
  adminClient: AdminDbClient,
  params: {
    orderId: string;
    orderCode: string;
    productName: string;
    quantity: number;
    totalAmount: number;
    sellerId: string;
    sellerHandle: string;
    fulfillmentMode: "manual" | "auto";
  }
): Promise<void> {
  try {
    const modeLabel =
      params.fulfillmentMode === "auto"
        ? "đơn tự động (kho key)"
        : "đơn thủ công";
    const title = `Seller @${params.sellerHandle} hoàn thành đơn ${params.orderCode}`;
    const body = `${params.productName} (×${params.quantity}) · ${params.totalAmount.toLocaleString("vi-VN")} ₫ (${modeLabel}) — Vào Admin để xác nhận & cộng tiền cho Seller.`;
    const href = `/admin/transactions?tab=orders&q=${encodeURIComponent(params.orderCode)}`;

    const { data: admins } = await adminClient
      .from("profiles")
      .select("id")
      .eq("role", "admin")
      .eq("is_banned", false);

    const adminIds = (admins ?? []).map((a) => a.id).filter(Boolean);
    if (adminIds.length > 0) {
      await adminClient.from("user_notifications").insert(
        adminIds.map((adminId) => ({
          user_id: adminId,
          kind: "order" as const,
          title,
          body,
          href,
        }))
      );
    }

    await dispatchAdminAlert({
      kind: "order",
      title,
      lines: [
        `Đối tác: @${params.sellerHandle}`,
        `Sản phẩm: ${params.productName} (×${params.quantity})`,
        `Giá trị đơn: ${params.totalAmount.toLocaleString("vi-VN")} ₫ (${modeLabel})`,
        `Hành động: Vào trang Admin → Xác nhận & cộng tiền cho Seller.`,
      ],
    });
  } catch {
    // Non-fatal notification failure must never break order completion
  }
}

export async function processPostCheckoutSellerOrders(
  orderIds: readonly string[]
): Promise<void> {
  const uniqueOrderIds = Array.from(
    new Set(orderIds.map((id) => id.trim()).filter(Boolean))
  );
  if (uniqueOrderIds.length === 0) return;

  try {
    const adminClient = tryCreateAdminClient();
    if (!adminClient || typeof adminClient.from !== "function") return;

    const { data: orders } = await adminClient
      .from("orders")
      .select(
        "id, order_code, user_id, product_id, quantity, total_amount, status, fulfillment_mode, service_inputs, customer_note, product_snapshot, updated_at"
      )
      .in("id", uniqueOrderIds);

    if (!Array.isArray(orders) || orders.length === 0) return;

    const productIds = Array.from(
      new Set(orders.map((o) => o.product_id).filter(Boolean))
    );
    const buyerIds = Array.from(
      new Set(orders.map((o) => o.user_id).filter(Boolean))
    );
    const [productsRes, buyersRes] = await Promise.all([
      productIds.length > 0
        ? adminClient
            .from("products")
            .select("id, name, product_specs, service_fields")
            .in("id", productIds)
        : Promise.resolve({ data: [] }),
      buyerIds.length > 0
        ? Promise.resolve(
            adminClient
              .from("profiles")
              .select("id, username, email")
              .in("id", buyerIds)
          ).catch(() => ({ data: [] }))
        : Promise.resolve({ data: [] }),
    ]);

    const productMap = new Map((productsRes.data ?? []).map((p) => [p.id, p]));
    const buyerHandleMap = new Map(
      (buyersRes?.data ?? []).map((u) => [u.id, `@${formatAccountHandle(u)}`])
    );
    const nowIso = new Date().toISOString();

    for (const order of orders) {
      const product = productMap.get(order.product_id);
      if (!product) continue;
      const sellerInfo = getProductSellerInfo(product);
      if (!sellerInfo.sellerId) continue;

      const sellerId = sellerInfo.sellerId;
      const sellerHandle = sellerInfo.sellerHandle ?? "seller";
      const buyerLabel = buyerHandleMap.get(order.user_id) ?? "Khách hàng";

      if (order.status === "completed") {
        const existingSettlement = parseOrderSellerSettlement(
          order.product_snapshot
        );
        if (!existingSettlement) {
          const baseSnap =
            order.product_snapshot &&
            typeof order.product_snapshot === "object" &&
            !Array.isArray(order.product_snapshot)
              ? (order.product_snapshot as Record<string, unknown>)
              : {};
          const settlement: OrderSellerSettlement = {
            seller_id: sellerId,
            seller_handle: sellerHandle,
            status: "pending_admin_review",
            reported_at: nowIso,
            reported_by: "auto_system",
            settled_at: null,
            settled_by: null,
            settled_amount: null,
            settlement_note: null,
          };
          let snapQuery = adminClient
            .from("orders")
            .update({
              product_snapshot: {
                ...baseSnap,
                seller_settlement: settlement,
              } as unknown as Json,
              updated_at: nowIso,
            })
            .eq("id", order.id)
            .eq("status", "completed");
          if (typeof order.updated_at === "string" && order.updated_at.length > 0) {
            snapQuery = snapQuery.eq("updated_at", order.updated_at);
          }
          const { data: stampedRows } = await snapQuery.select("id");
          if (!stampedRows || stampedRows.length !== 1) {
            continue;
          }

          await Promise.all([
            adminClient.from("user_notifications").insert({
              user_id: sellerId,
              kind: "order",
              title: `Đơn tự động ${order.order_code} đã bán`,
              body: `Khách ${buyerLabel} mua ${product.name} (×${order.quantity}) · ${order.total_amount.toLocaleString("vi-VN")} ₫ — Đã báo Admin chờ xác nhận cộng tiền.`,
              href: `/seller/orders?q=${encodeURIComponent(order.order_code)}`,
            }),
            notifyAdminsSellerOrderCompleted(adminClient, {
              orderId: order.id,
              orderCode: order.order_code,
              productName: product.name,
              quantity: order.quantity,
              totalAmount: order.total_amount,
              sellerId,
              sellerHandle,
              fulfillmentMode: "auto",
            }),
          ]);
        }
      } else if (order.status === "pending_approval") {
        const snapInputs =
          order.product_snapshot &&
          typeof order.product_snapshot === "object" &&
          !Array.isArray(order.product_snapshot)
            ? (order.product_snapshot as Record<string, unknown>).service_inputs
            : null;
        const serviceSummary =
          formatServiceInputsNotificationSummary(
            order.service_inputs,
            product.service_fields
          ) ||
          formatServiceInputsNotificationSummary(
            snapInputs,
            product.service_fields
          );
        const noteText =
          typeof order.customer_note === "string" && order.customer_note.trim()
            ? order.customer_note.trim().slice(0, 120)
            : "";

        const detailParts = [
          `Khách ${buyerLabel} đặt ${product.name} (×${order.quantity}) · ${order.total_amount.toLocaleString("vi-VN")} ₫`,
          ...(serviceSummary ? [`Thông tin: ${serviceSummary}`] : []),
          ...(noteText ? [`Ghi chú: ${noteText}`] : []),
          "Mở Kênh Seller để nhận & giao đơn cho khách.",
        ];

        await adminClient.from("user_notifications").insert({
          user_id: sellerId,
          kind: "order",
          title: `Đơn thủ công mới: ${order.order_code}`,
          body: detailParts.join(" · "),
          href: `/seller/orders?q=${encodeURIComponent(order.order_code)}`,
        });
      }
    }
  } catch {
    // Non-fatal post-checkout Seller sync so customer checkout never fails
  }
}

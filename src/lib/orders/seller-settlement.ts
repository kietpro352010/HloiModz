import "server-only";
import {
  getProductSellerInfo,
  parseOrderSellerSettlement,
  type OrderSellerSettlement,
} from "@/lib/auth/roles";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";

type AdminDbClient = NonNullable<ReturnType<typeof tryCreateAdminClient>>;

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
        "id, order_code, product_id, quantity, total_amount, status, fulfillment_mode, product_snapshot"
      )
      .in("id", uniqueOrderIds);

    if (!Array.isArray(orders) || orders.length === 0) return;

    const productIds = Array.from(
      new Set(orders.map((o) => o.product_id).filter(Boolean))
    );
    const { data: products } =
      productIds.length > 0
        ? await adminClient
            .from("products")
            .select("id, name, product_specs")
            .in("id", productIds)
        : { data: [] };

    const productMap = new Map((products ?? []).map((p) => [p.id, p]));
    const nowIso = new Date().toISOString();

    for (const order of orders) {
      const product = productMap.get(order.product_id);
      if (!product) continue;
      const sellerInfo = getProductSellerInfo(product);
      if (!sellerInfo.sellerId) continue;

      const sellerId = sellerInfo.sellerId;
      const sellerHandle = sellerInfo.sellerHandle ?? "seller";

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
          await adminClient
            .from("orders")
            .update({
              product_snapshot: {
                ...baseSnap,
                seller_settlement: settlement,
              } as unknown as Json,
            })
            .eq("id", order.id);
        }

        await Promise.all([
          adminClient.from("user_notifications").insert({
            user_id: sellerId,
            kind: "order",
            title: `Đơn tự động ${order.order_code} đã bán`,
            body: `${product.name} (×${order.quantity}) · ${order.total_amount.toLocaleString("vi-VN")} ₫ — Đã báo Admin chờ xác nhận cộng tiền.`,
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
      } else if (order.status === "pending_approval") {
        await adminClient.from("user_notifications").insert({
          user_id: sellerId,
          kind: "order",
          title: `Đơn thủ công mới: ${order.order_code}`,
          body: `${product.name} (×${order.quantity}) · ${order.total_amount.toLocaleString("vi-VN")} ₫ — Vào Kênh Seller để nhận & giao đơn cho khách.`,
          href: `/seller/orders?q=${encodeURIComponent(order.order_code)}`,
        });
      }
    }
  } catch {
    // Non-fatal post-checkout Seller sync so customer checkout never fails
  }
}

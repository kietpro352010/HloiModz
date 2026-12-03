import "server-only";
import { revalidatePath } from "next/cache";
import {
  dispatchAdminAlert,
  type AdminAlertPayload,
} from "@/lib/notifications/admin-alerts";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/types";
import { runAfterResponse } from "@/lib/utils/after-response";
import { isFixedAutoProduct } from "@/lib/utils/product-media";

export interface FinalizeCheckoutInput {
  idempotent: boolean;
  orderAlert: AdminAlertPayload;
  productIds: string[];
  productSlugs?: string[];
  client?: { from: unknown } | null;
}

export async function promoteFixedAutoOrdersIfNeeded(
  orders: Array<{
    orderId: string;
    productId: string;
    status: string;
    quantity: number;
  }>
): Promise<Set<string>> {
  const pendingOrders = orders.filter((o) => o.status !== "completed");
  const promoted = new Set<string>();
  if (pendingOrders.length === 0) return promoted;

  const admin = tryCreateAdminClient();
  if (!admin) return promoted;

  const productIds = Array.from(new Set(pendingOrders.map((o) => o.productId)));
  const { data: products } = await admin
    .from("products")
    .select("id, product_mode, download_url, free_public_code, sold_count, product_specs")
    .in("id", productIds);

  if (!Array.isArray(products)) return promoted;
  const fixedMap = new Map<
    string,
    { downloadUrl: string | null; note: string | null; soldCount: number }
  >();
  for (const prod of products) {
    if (isFixedAutoProduct(prod)) {
      const cleanUrl =
        typeof prod.download_url === "string" && prod.download_url.trim().length > 0
          ? prod.download_url.trim()
          : null;
      const cleanNote =
        typeof prod.free_public_code === "string" && prod.free_public_code.trim().length > 0
          ? prod.free_public_code.trim()
          : null;
      fixedMap.set(prod.id, {
        downloadUrl: cleanUrl,
        note: cleanNote,
        soldCount: Number(prod.sold_count ?? 0),
      });
    }
  }

  if (fixedMap.size === 0) return promoted;

  const nowIso = new Date().toISOString();
  const soldIncrementByProduct = new Map<string, number>();

  for (const item of pendingOrders) {
    const fixedInfo = fixedMap.get(item.productId);
    if (!fixedInfo) continue;

    const { data: existingOrder } = await admin
      .from("orders")
      .select("id, status, product_snapshot")
      .eq("id", item.orderId)
      .maybeSingle();

    if (!existingOrder || existingOrder.status === "completed") continue;

    const prevSnapshot =
      existingOrder.product_snapshot &&
      typeof existingOrder.product_snapshot === "object" &&
      !Array.isArray(existingOrder.product_snapshot)
        ? (existingOrder.product_snapshot as Record<string, Json | undefined>)
        : {};

    const prevDownloadUrl =
      typeof prevSnapshot.download_url === "string"
        ? prevSnapshot.download_url
        : null;

    const nextSnapshot: Record<string, Json | undefined> = {
      ...prevSnapshot,
      is_preorder: false,
      download_url: fixedInfo.downloadUrl ?? prevDownloadUrl,
    };

    const { error: updateErr } = await admin
      .from("orders")
      .update({
        status: "completed",
        fulfillment_mode: "auto",
        is_preorder: false,
        approved_at: nowIso,
        admin_delivery_note: fixedInfo.note,
        product_snapshot: nextSnapshot,
      })
      .eq("id", item.orderId)
      .eq("status", existingOrder.status);

    if (!updateErr) {
      promoted.add(item.orderId);
      soldIncrementByProduct.set(
        item.productId,
        (soldIncrementByProduct.get(item.productId) ?? 0) + item.quantity
      );
    }
  }

  for (const [prodId, qtyInc] of soldIncrementByProduct.entries()) {
    const base = fixedMap.get(prodId)?.soldCount ?? 0;
    await admin
      .from("products")
      .update({ sold_count: base + qtyInc })
      .eq("id", prodId);
  }

  return promoted;
}

function safeRevalidatePath(targetPath: string): void {
  try {
    revalidatePath(targetPath);
  } catch {
    // Ignore outside Next.js request context (e.g. direct unit tests)
  }
}

async function safeInvalidateCatalogCache(): Promise<void> {
  try {
    const { invalidateCatalogCache } = await import("@/lib/catalog/store-catalog");
    invalidateCatalogCache();
  } catch {
    // Ignore outside Next.js cache context
  }
}

/**
 * Unifies cache/route revalidation, new-order Telegram/Discord notifications,
 * and automatic low-stock threshold alerts for both single-item and cart checkouts.
 */
export async function finalizeCheckoutSideEffects(
  input: FinalizeCheckoutInput
): Promise<void> {
  const uniqueProductIds = Array.from(
    new Set(input.productIds.filter((id) => Boolean(id && id.trim())))
  );

  if (!input.idempotent) {
    runAfterResponse(async () => {
      await dispatchAdminAlert(input.orderAlert);

      if (uniqueProductIds.length === 0) return;

      const client = (
        input.client !== undefined
          ? input.client
          : (await tryCreateClient()) ?? tryCreateAdminClient()
      ) as ReturnType<typeof tryCreateAdminClient>;
      if (!client || typeof client.from !== "function") return;

      const { data: products } = await client
        .from("products_public")
        .select("id, name, product_mode, available_keys, low_stock_threshold, product_specs")
        .in("id", uniqueProductIds);

      if (!Array.isArray(products)) return;

      for (const prod of products) {
        if (
          prod &&
          prod.product_mode === "paid_auto" &&
          !isFixedAutoProduct(prod) &&
          prod.low_stock_threshold > 0 &&
          prod.available_keys <= prod.low_stock_threshold
        ) {
          await dispatchAdminAlert({
            kind: "low_stock",
            title: `Cảnh báo sắp hết hàng: ${prod.name}`,
            lines: [
              `Tồn kho còn: ${prod.available_keys} key (ngưỡng <= ${prod.low_stock_threshold}).`,
            ],
          });
        }
      }
    });
  }

  await safeInvalidateCatalogCache();
  safeRevalidatePath("/");
  safeRevalidatePath("/orders");
  safeRevalidatePath("/library");
  safeRevalidatePath("/store");
  safeRevalidatePath("/status");
  safeRevalidatePath("/transactions");
  safeRevalidatePath("/admin");
  safeRevalidatePath("/admin/orders");

  for (const rawSlug of input.productSlugs ?? []) {
    const slug = rawSlug.trim();
    if (slug && /^[a-z0-9-]+$/i.test(slug)) {
      safeRevalidatePath(`/store/${slug}`);
    }
  }
}

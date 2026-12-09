import "server-only";
import { revalidatePath } from "next/cache";
import { getProductSellerInfo } from "@/lib/auth/roles";
import {
  dispatchAdminAlert,
  type AdminAlertPayload,
} from "@/lib/notifications/admin-alerts";
import { processPostCheckoutSellerOrders } from "@/lib/orders/seller-settlement";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import { runAfterResponse } from "@/lib/utils/after-response";
import { isFixedAutoProduct } from "@/lib/utils/product-media";

export interface FinalizeCheckoutInput {
  idempotent: boolean;
  orderAlert: AdminAlertPayload;
  productIds: string[];
  orderIds?: string[];
  productSlugs?: string[];
  client?: { from: unknown } | null;
}

/**
 * Retained as a fast, side-effect-free no-op for caller compatibility.
 * Since migration 0020, `purchase_product` and `checkout_cart` atomically complete
 * `paid_auto` (`fixed`) orders inside the PostgreSQL transaction (including `sold_count`,
 * `order_costs`, and `user_notifications`).
 */
export async function promoteFixedAutoOrdersIfNeeded(
  _orders: Array<{
    orderId: string;
    productId: string;
    status: string;
    quantity: number;
  }>
): Promise<Set<string>> {
  void _orders;
  return new Set<string>();
}

function safeRevalidatePath(targetPath: string): void {
  try {
    revalidatePath(targetPath);
  } catch {
    // Ignore outside Next.js request context (e.g. direct unit tests)
  }
}

async function safeInvalidateCatalogCache(
  slugs?: readonly string[]
): Promise<void> {
  try {
    const {
      invalidateCatalogCache,
      invalidateProductCatalogCache,
    } = await import("@/lib/catalog/store-catalog");
    if (slugs && slugs.length > 0) {
      invalidateProductCatalogCache(slugs);
    } else {
      invalidateCatalogCache();
    }
  } catch {
    // Ignore outside Next.js cache context
  }
}

/**
 * Unifies cache/route revalidation, new-order Telegram/Discord notifications,
 * and accurate low-stock threshold alerts for both `key_pool` and finite `stock_limit` products.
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
        .select(
          "id, slug, name, product_mode, available_keys, low_stock_threshold, stock_limit, product_specs"
        )
        .in("id", uniqueProductIds);

      if (!Array.isArray(products)) return;

      const hasSellerProduct = products.some((prod) =>
        Boolean(getProductSellerInfo(prod.product_specs).sellerId)
      );
      if (hasSellerProduct && input.orderIds && input.orderIds.length > 0) {
        await processPostCheckoutSellerOrders(input.orderIds);
      }

      const resolvedSlugs: string[] = [];
      for (const prod of products) {
        const rawSlug =
          typeof (prod as { slug?: unknown } | null)?.slug === "string"
            ? (prod as { slug: string }).slug.trim()
            : "";
        if (rawSlug && /^[a-z0-9-]+$/i.test(rawSlug)) {
          resolvedSlugs.push(rawSlug);
          safeRevalidatePath(`/store/${rawSlug}`);
        }
      }
      if (resolvedSlugs.length > 0) {
        await safeInvalidateCatalogCache(resolvedSlugs);
      }

      for (const prod of products) {
        if (!prod || prod.low_stock_threshold <= 0) continue;
        const usesFiniteLimit =
          isFixedAutoProduct(prod) ||
          prod.product_mode === "paid_manual" ||
          prod.product_mode === "service";
        const isKeyPoolAuto =
          prod.product_mode === "paid_auto" && !isFixedAutoProduct(prod);

        if (isKeyPoolAuto && prod.available_keys <= prod.low_stock_threshold) {
          await dispatchAdminAlert({
            kind: "low_stock",
            title: `Cảnh báo sắp hết hàng: ${prod.name}`,
            lines: [
              `Tồn kho key còn: ${prod.available_keys} key (ngưỡng <= ${prod.low_stock_threshold}).`,
            ],
          });
        } else if (
          usesFiniteLimit &&
          typeof prod.stock_limit === "number" &&
          prod.stock_limit <= prod.low_stock_threshold
        ) {
          await dispatchAdminAlert({
            kind: "low_stock",
            title: `Cảnh báo sắp hết suất: ${prod.name}`,
            lines: [
              `Số suất còn lại: ${prod.stock_limit} suất (ngưỡng <= ${prod.low_stock_threshold}).`,
            ],
          });
        }
      }
    });
  }

  const cleanedInputSlugs = (input.productSlugs ?? [])
    .map((rawSlug) => rawSlug.trim())
    .filter((slug) => Boolean(slug && /^[a-z0-9-]+$/i.test(slug)));

  await safeInvalidateCatalogCache(cleanedInputSlugs);
  safeRevalidatePath("/");
  safeRevalidatePath("/orders");
  safeRevalidatePath("/library");
  safeRevalidatePath("/store");
  safeRevalidatePath("/transactions");
  safeRevalidatePath("/deposit");
  safeRevalidatePath("/account");
  safeRevalidatePath("/admin");
  safeRevalidatePath("/admin/orders");
  safeRevalidatePath("/seller");
  safeRevalidatePath("/seller/orders");

  for (const slug of cleanedInputSlugs) {
    safeRevalidatePath(`/store/${slug}`);
  }
}

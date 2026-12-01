import "server-only";
import { revalidatePath } from "next/cache";
import {
  dispatchAdminAlert,
  type AdminAlertPayload,
} from "@/lib/notifications/admin-alerts";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import { runAfterResponse } from "@/lib/utils/after-response";

export interface FinalizeCheckoutInput {
  idempotent: boolean;
  orderAlert: AdminAlertPayload;
  productIds: string[];
  productSlugs?: string[];
  client?: { from: unknown } | null;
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
        .select("id, name, product_mode, available_keys, low_stock_threshold")
        .in("id", uniqueProductIds);

      if (!Array.isArray(products)) return;

      for (const prod of products) {
        if (
          prod &&
          prod.product_mode === "paid_auto" &&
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

import "server-only";
import { revalidatePath } from "next/cache";
import { getProductSellerInfo } from "@/lib/auth/roles";
import {
  invalidateCatalogCache,
  invalidateProductCatalogCache,
} from "@/lib/catalog/store-catalog";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import {
  notifySellerLowStock,
  processPostCheckoutSellerOrders,
} from "@/lib/orders/seller-settlement";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import { isFixedAutoProduct } from "@/lib/utils/product-media";

export interface CheckoutIntentSideEffectMeta {
  source?: string;
  depositId?: string | null;
  amount?: number | null;
}

const REVALIDATE_PATHS = [
  "/",
  "/store",
  "/orders",
  "/library",
  "/admin/orders",
  "/admin/transactions",
  "/admin/sellers",
  "/seller",
  "/seller/orders",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function collectFulfilledSlugs(outcome: Record<string, unknown>): string[] {
  const slugs = new Set<string>();
  const pushSlug = (candidate: unknown) => {
    if (typeof candidate === "string") {
      const trimmed = candidate.trim().toLowerCase();
      if (trimmed && /^[a-z0-9-]+$/.test(trimmed)) {
        slugs.add(trimmed);
      }
    }
  };

  pushSlug(outcome.product_slug);
  pushSlug(outcome.slug);
  if (Array.isArray(outcome.product_slugs)) {
    for (const s of outcome.product_slugs) pushSlug(s);
  }

  const result = isRecord(outcome.result) ? outcome.result : null;
  if (result) {
    pushSlug(result.product_slug);
    pushSlug(result.slug);
    if (isRecord(result.product_snapshot)) {
      pushSlug(result.product_snapshot.slug);
    }
    if (Array.isArray(result.product_slugs)) {
      for (const s of result.product_slugs) pushSlug(s);
    }
    if (Array.isArray(result.orders)) {
      for (const ord of result.orders) {
        if (!isRecord(ord)) continue;
        pushSlug(ord.product_slug);
        pushSlug(ord.slug);
        if (isRecord(ord.product_snapshot)) {
          pushSlug(ord.product_snapshot.slug);
        }
      }
    }
  }

  return Array.from(slugs);
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function collectFulfilledProductIds(outcome: Record<string, unknown>): string[] {
  const ids = new Set<string>();
  const pushId = (candidate: unknown) => {
    if (typeof candidate === "string") {
      const trimmed = candidate.trim();
      if (UUID_RE.test(trimmed)) {
        ids.add(trimmed.toLowerCase());
      }
    }
  };

  pushId(outcome.product_id);
  const result = isRecord(outcome.result) ? outcome.result : null;
  if (result) {
    pushId(result.product_id);
    if (isRecord(result.product_snapshot)) {
      pushId(result.product_snapshot.id);
    }
    if (Array.isArray(result.orders)) {
      for (const ord of result.orders) {
        if (!isRecord(ord)) continue;
        pushId(ord.product_id);
        if (isRecord(ord.product_snapshot)) {
          pushId(ord.product_snapshot.id);
        }
      }
    }
  }

  return Array.from(ids);
}

function collectFulfilledOrderIds(outcome: Record<string, unknown>): string[] {
  const ids = new Set<string>();
  const pushId = (candidate: unknown) => {
    if (typeof candidate === "string") {
      const trimmed = candidate.trim();
      if (UUID_RE.test(trimmed)) {
        ids.add(trimmed.toLowerCase());
      }
    }
  };

  pushId(outcome.order_id);
  const result = isRecord(outcome.result) ? outcome.result : null;
  if (result) {
    pushId(result.order_id);
    if (Array.isArray(result.orders)) {
      for (const ord of result.orders) {
        if (!isRecord(ord)) continue;
        pushId(ord.order_id);
        pushId(ord.id);
      }
    }
  }

  return Array.from(ids);
}

function toFiniteAmount(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^[0-9]+$/.test(value.trim())) {
    const parsed = Number.parseInt(value.trim(), 10);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Executes post-fulfillment cache invalidation and Admin Telegram/Discord alerts
 * whenever `_try_fulfill_deposit_checkout_intent` automatically fulfills a single
 * product order or a multi-item cart batch inside a deposit credit RPC.
 */
export async function handleCheckoutIntentSideEffects(
  outcome: unknown,
  meta: CheckoutIntentSideEffectMeta = {}
): Promise<{ handled: boolean }> {
  if (!isRecord(outcome) || outcome.fulfilled !== true) {
    return { handled: false };
  }

  const fulfilledSlugs = collectFulfilledSlugs(outcome);
  const revalidatedSlugSet = new Set<string>(fulfilledSlugs);

  try {
    invalidateCatalogCache();
    if (fulfilledSlugs.length > 0) {
      invalidateProductCatalogCache(fulfilledSlugs);
    }
  } catch {
    // Safe fallback outside Next.js Request/Action AsyncStorage (e.g. unit tests)
  }

  for (const targetPath of REVALIDATE_PATHS) {
    try {
      revalidatePath(targetPath);
    } catch {
      // Safe fallback outside Next.js Request/Action AsyncStorage
    }
  }
  for (const slug of fulfilledSlugs) {
    try {
      revalidatePath(`/store/${slug}`);
    } catch {
      // Safe fallback outside Next.js Request/Action AsyncStorage
    }
  }

  const kind = outcome.kind === "cart" ? "cart" : "single";
  const result = isRecord(outcome.result) ? outcome.result : null;
  const sourceLabel = meta.source?.trim() || "Auto-Checkout";

  try {
    if (kind === "cart") {
      const batchCode =
        (typeof outcome.batch_code === "string" && outcome.batch_code.trim()) ||
        (typeof result?.batch_code === "string" && result.batch_code.trim()) ||
        "CART";
      const orders = Array.isArray(result?.orders)
        ? result.orders.filter(isRecord)
        : [];
      const totalAmount =
        toFiniteAmount(result?.total_amount) ?? meta.amount ?? null;
      const pendingOrders = orders.filter(
        (o) =>
          o.status === "pending_approval" ||
          o.is_preorder === true ||
          Boolean(o.sla_deadline_at)
      );
      const hasSlaOrManual = pendingOrders.length > 0;

      const lines: string[] = [
        `Mã lô giỏ hàng: ${batchCode} (${orders.length || 1} đơn) • Nguồn: ${sourceLabel}`,
      ];
      if (totalAmount !== null) {
        lines.push(`Tổng thanh toán: ${totalAmount.toLocaleString("vi-VN")} ₫`);
      }
      if (hasSlaOrManual) {
        lines.push(
          `Cần xử lý: ${pendingOrders.length} đơn Dịch vụ / Đặt trước / Duyệt tay (đang tính SLA tại /admin/orders)`
        );
      }

      await dispatchAdminAlert({
        kind: "order",
        title: hasSlaOrManual
          ? `Lô giỏ hàng mới cần xử lý (${batchCode})`
          : `Lô giỏ hàng tự động hoàn tất (${batchCode})`,
        lines,
      });
    } else {
      const orderCode =
        (typeof outcome.order_code === "string" && outcome.order_code.trim()) ||
        (typeof result?.order_code === "string" && result.order_code.trim()) ||
        "HLOI";
      const status = typeof result?.status === "string" ? result.status : "";
      const isPreorder = result?.is_preorder === true;
      const slaDeadline =
        typeof result?.sla_deadline_at === "string" && result.sla_deadline_at
          ? result.sla_deadline_at
          : null;
      const totalAmount =
        toFiniteAmount(result?.total_amount) ?? meta.amount ?? null;
      const hasSlaOrManual =
        status === "pending_approval" || isPreorder || Boolean(slaDeadline);

      const lines: string[] = [
        `Mã đơn: ${orderCode} • Nguồn: ${sourceLabel}`,
      ];
      if (totalAmount !== null) {
        lines.push(`Thanh toán: ${totalAmount.toLocaleString("vi-VN")} ₫`);
      }
      if (hasSlaOrManual) {
        lines.push(
          isPreorder
            ? "Trạng thái: Đặt trước chờ cấp key (kiểm tra tại /admin/orders)"
            : slaDeadline
              ? `Trạng thái: Đơn dịch vụ có cam kết SLA (${slaDeadline})`
              : "Trạng thái: Chờ duyệt bàn giao thủ công (/admin/orders)"
        );
      }

      await dispatchAdminAlert({
        kind: "order",
        title: hasSlaOrManual
          ? `Đơn hàng mới cần xử lý (${orderCode})`
          : `Đơn hàng tự động hoàn tất (${orderCode})`,
        lines,
      });
    }
  } catch {
    // Non-fatal alert dispatch
  }

  const fulfilledProductIds = collectFulfilledProductIds(outcome);
  const fulfilledOrderIds = collectFulfilledOrderIds(outcome);

  if (
    fulfilledProductIds.length === 0 &&
    fulfilledSlugs.length === 0 &&
    fulfilledOrderIds.length > 0
  ) {
    try {
      const orderLookupClient =
        tryCreateAdminClient() ?? (await tryCreateClient().catch(() => null));
      if (orderLookupClient && typeof orderLookupClient.from === "function") {
        if (fulfilledOrderIds.length === 1) {
          const { data: orderRow } = await orderLookupClient
            .from("orders")
            .select("product_id")
            .eq("id", fulfilledOrderIds[0]!)
            .maybeSingle();
          if (
            orderRow &&
            typeof orderRow.product_id === "string" &&
            UUID_RE.test(orderRow.product_id.trim())
          ) {
            fulfilledProductIds.push(
              orderRow.product_id.trim().toLowerCase()
            );
          }
        } else {
          const { data: orderRows } = await orderLookupClient
            .from("orders")
            .select("product_id")
            .in("id", fulfilledOrderIds);
          if (Array.isArray(orderRows)) {
            for (const row of orderRows) {
              if (
                row &&
                typeof row.product_id === "string" &&
                UUID_RE.test(row.product_id.trim())
              ) {
                fulfilledProductIds.push(row.product_id.trim().toLowerCase());
              }
            }
          }
        }
      }
    } catch {
      // Non-fatal order product_id lookup fallback
    }
  }

  if (fulfilledOrderIds.length > 0) {
    try {
      await processPostCheckoutSellerOrders(fulfilledOrderIds);
    } catch {
      // Non-fatal seller settlement side-effect
    }
  }

  if (fulfilledProductIds.length > 0 || fulfilledSlugs.length > 0) {
    try {
      const client =
        tryCreateAdminClient() ?? (await tryCreateClient().catch(() => null));
      if (client && typeof client.from === "function") {
        const baseSelect = client
          .from("products_public")
          .select(
            "id, slug, name, product_mode, available_keys, low_stock_threshold, stock_limit, product_specs"
          );
        const { data: products } =
          fulfilledProductIds.length > 0
            ? await baseSelect.in("id", fulfilledProductIds)
            : await baseSelect.in("slug", fulfilledSlugs);

        if (Array.isArray(products)) {
          const resolvedSlugs: string[] = [];
          for (const prod of products) {
            const rawSlug =
              typeof (prod as { slug?: unknown } | null)?.slug === "string"
                ? ((prod as { slug: string }).slug.trim().toLowerCase())
                : "";
            if (rawSlug && /^[a-z0-9-]+$/.test(rawSlug)) {
              resolvedSlugs.push(rawSlug);
            }
          }

          if (resolvedSlugs.length > 0) {
            try {
              invalidateProductCatalogCache(resolvedSlugs);
            } catch {
              // Safe fallback outside Next.js Request/Action AsyncStorage
            }
            for (const slug of resolvedSlugs) {
              if (revalidatedSlugSet.has(slug)) continue;
              revalidatedSlugSet.add(slug);
              try {
                revalidatePath(`/store/${slug}`);
              } catch {
                // Safe fallback outside Next.js Request/Action AsyncStorage
              }
            }
          }

          for (const prod of products) {
            if (!prod || !prod.low_stock_threshold || prod.low_stock_threshold <= 0) {
              continue;
            }
            const usesFiniteLimit =
              isFixedAutoProduct(prod) ||
              prod.product_mode === "paid_manual" ||
              prod.product_mode === "service";
            const isKeyPoolAuto =
              prod.product_mode === "paid_auto" && !isFixedAutoProduct(prod);

            const sellerOwnerId = getProductSellerInfo(prod.product_specs).sellerId;
            if (
              isKeyPoolAuto &&
              typeof prod.available_keys === "number" &&
              prod.available_keys <= prod.low_stock_threshold
            ) {
              await dispatchAdminAlert({
                kind: "low_stock",
                title: `Cảnh báo sắp hết hàng: ${prod.name}`,
                lines: [
                  `Tồn kho key còn: ${prod.available_keys} key (ngưỡng <= ${prod.low_stock_threshold}).`,
                ],
              });
              if (sellerOwnerId) {
                const adminDb = tryCreateAdminClient();
                if (adminDb) {
                  await notifySellerLowStock(adminDb, {
                    sellerId: sellerOwnerId,
                    productId: prod.id,
                    productName: prod.name,
                    remaining: prod.available_keys,
                    threshold: prod.low_stock_threshold,
                    isKeyPool: true,
                  });
                }
              }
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
              if (sellerOwnerId) {
                const adminDb = tryCreateAdminClient();
                if (adminDb) {
                  await notifySellerLowStock(adminDb, {
                    sellerId: sellerOwnerId,
                    productId: prod.id,
                    productName: prod.name,
                    remaining: prod.stock_limit,
                    threshold: prod.low_stock_threshold,
                    isKeyPool: false,
                  });
                }
              }
            }
          }
        }
      }
    } catch {
      // Non-fatal low-stock check so webhook/reconcile never fails
    }
  }

  return { handled: true };
}

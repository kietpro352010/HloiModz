import "server-only";
import { revalidatePath } from "next/cache";
import {
  invalidateCatalogCache,
  invalidateProductCatalogCache,
} from "@/lib/catalog/store-catalog";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";

export interface CheckoutIntentSideEffectMeta {
  source?: string;
  depositId?: string | null;
  amount?: number | null;
}

const REVALIDATE_PATHS = [
  "/",
  "/store",
  "/orders",
  "/admin/orders",
  "/admin/transactions",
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

  try {
    if (fulfilledSlugs.length > 0) {
      invalidateProductCatalogCache(fulfilledSlugs);
    } else {
      invalidateCatalogCache();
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

  return { handled: true };
}

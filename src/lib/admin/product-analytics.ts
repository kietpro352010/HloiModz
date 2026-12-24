import { getProductSellerApproval } from "@/lib/auth/roles";
import type { ProductMode } from "@/lib/supabase/types";
import {
  getRemainingStockLimit,
  isFixedAutoProduct,
} from "@/lib/utils/product-media";

export type ProductStockHealth =
  | "out_of_stock"
  | "low_stock"
  | "healthy"
  | "unlimited"
  | "free";

export interface ProductStockInput {
  id?: string;
  key_pool_id?: string | null;
  product_mode?: ProductMode | null;
  available_keys?: number | null;
  stock_limit?: number | null;
  low_stock_threshold?: number | null;
  product_specs?: unknown;
  is_visible?: boolean | null;
  is_on_sale?: boolean | null;
  sold_count?: number | null;
  price?: number | null;
}

export interface ProductStockStatus {
  health: ProductStockHealth;
  remaining: number | null;
  threshold: number;
  isKeyPool: boolean;
  label: string;
}

export interface ProductCatalogSummary {
  total: number;
  active: number;
  inactive: number;
  autoCount: number;
  manualCount: number;
  freeCount: number;
  outOfStockCount: number;
  lowStockCount: number;
  stockAlertCount: number;
  totalAvailableKeys: number;
  totalUnitsSold: number;
  sellerProductCount: number;
  sellerApprovedCount: number;
  sellerPendingCount: number;
  sellerRejectedCount: number;
}

export interface ProductMarginResult {
  profit: number;
  marginPercent: number | null;
}

export function classifyProductStockHealth(
  product: ProductStockInput
): ProductStockStatus {
  const mode = product.product_mode ?? "paid_auto";
  if (mode === "free_link" || mode === "free_direct") {
    return {
      health: "free",
      remaining: null,
      threshold: 0,
      isKeyPool: false,
      label: "Miễn phí",
    };
  }

  const fixedAuto = isFixedAutoProduct(product);
  const isKeyPool = mode === "paid_auto" && !fixedAuto;

  const remaining = isKeyPool
    ? Math.max(0, Math.trunc(Number(product.available_keys ?? 0)))
    : getRemainingStockLimit(product);

  const rawThreshold = product.low_stock_threshold;
  const threshold =
    typeof rawThreshold === "number" && Number.isFinite(rawThreshold) && rawThreshold >= 0
      ? Math.trunc(rawThreshold)
      : 3;

  if (remaining === null) {
    return {
      health: "unlimited",
      remaining: null,
      threshold,
      isKeyPool,
      label: "Không giới hạn",
    };
  }

  if (remaining <= 0) {
    return {
      health: "out_of_stock",
      remaining: 0,
      threshold,
      isKeyPool,
      label: "Hết hàng",
    };
  }

  if (threshold > 0 && remaining <= threshold) {
    return {
      health: "low_stock",
      remaining,
      threshold,
      isKeyPool,
      label: "Sắp hết",
    };
  }

  return {
    health: "healthy",
    remaining,
    threshold,
    isKeyPool,
    label: "Sẵn sàng",
  };
}

export function computeProductCatalogSummary(
  products: readonly ProductStockInput[],
  productPoolMap?: Readonly<Record<string, string | null | undefined>>
): ProductCatalogSummary {
  let active = 0;
  let inactive = 0;
  let autoCount = 0;
  let manualCount = 0;
  let freeCount = 0;
  let outOfStockCount = 0;
  let lowStockCount = 0;
  let totalAvailableKeys = 0;
  let totalUnitsSold = 0;
  let sellerProductCount = 0;
  let sellerApprovedCount = 0;
  let sellerPendingCount = 0;
  let sellerRejectedCount = 0;
  const countedPoolIds = new Set<string>();

  for (const prod of products) {
    const isActive = Boolean(prod.is_visible) && Boolean(prod.is_on_sale);
    if (isActive) {
      active += 1;
    } else {
      inactive += 1;
    }

    const mode = prod.product_mode ?? "paid_auto";
    if (mode === "paid_auto") {
      autoCount += 1;
    } else if (mode === "paid_manual" || mode === "service") {
      manualCount += 1;
    } else {
      freeCount += 1;
    }

    const sold =
      typeof prod.sold_count === "number" && Number.isFinite(prod.sold_count)
        ? Math.max(0, Math.trunc(prod.sold_count))
        : 0;
    totalUnitsSold += sold;

    const stock = classifyProductStockHealth(prod);
    if (stock.isKeyPool) {
      const poolId =
        (typeof prod.key_pool_id === "string" && prod.key_pool_id.trim()) ||
        (prod.id && productPoolMap?.[prod.id]
          ? String(productPoolMap[prod.id]).trim()
          : "");
      if (poolId) {
        if (!countedPoolIds.has(poolId)) {
          countedPoolIds.add(poolId);
          totalAvailableKeys += stock.remaining ?? 0;
        }
      } else {
        totalAvailableKeys += stock.remaining ?? 0;
      }
    }

    const approval = getProductSellerApproval(prod);
    if (approval.isSellerProduct) {
      sellerProductCount += 1;
      if (approval.status === "approved") sellerApprovedCount += 1;
      else if (approval.status === "rejected") sellerRejectedCount += 1;
      else sellerPendingCount += 1;
    }

    // Bỏ qua SP Seller bị từ chối khi đếm cảnh báo nhập kho
    if (approval.isSellerProduct && approval.status === "rejected") {
      continue;
    }

    if (stock.health === "out_of_stock") {
      outOfStockCount += 1;
    } else if (stock.health === "low_stock") {
      lowStockCount += 1;
    }
  }

  return {
    total: products.length,
    active,
    inactive,
    autoCount,
    manualCount,
    freeCount,
    outOfStockCount,
    lowStockCount,
    stockAlertCount: outOfStockCount + lowStockCount,
    totalAvailableKeys,
    totalUnitsSold,
    sellerProductCount,
    sellerApprovedCount,
    sellerPendingCount,
    sellerRejectedCount,
  };
}

export function computeProductMargin(
  revenue: number,
  cost: number
): ProductMarginResult {
  const safeRev = Number.isFinite(revenue) ? Math.trunc(revenue) : 0;
  const safeCost = Number.isFinite(cost) ? Math.max(0, Math.trunc(cost)) : 0;
  const profit = safeRev - safeCost;
  const marginPercent =
    safeRev > 0 ? Math.round((profit / safeRev) * 1000) / 10 : null;
  return { profit, marginPercent };
}

export function formatUptimeVi(uptimeSeconds: number): string {
  const totalSec = Number.isFinite(uptimeSeconds)
    ? Math.max(0, Math.trunc(uptimeSeconds))
    : 0;
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);

  if (days > 0) return `${days}n ${hours}g ${minutes}p`;
  if (hours > 0) return `${hours}g ${minutes}p`;
  return `${Math.max(1, minutes)} phút`;
}

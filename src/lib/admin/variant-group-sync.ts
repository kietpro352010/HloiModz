import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/types";

interface VariantGroupProductRow {
  id: string;
  price: number;
  flash_sale_price: number | null;
  flash_sale_ends_at: string | null;
  is_visible: boolean;
  is_on_sale: boolean;
  sort_order: number;
  hide_from_store_grid: boolean | null;
  product_specs: Json | null;
}

export function computeEffectiveVariantPrice(
  row: Pick<VariantGroupProductRow, "price" | "flash_sale_price" | "flash_sale_ends_at">,
  nowMs = Date.now()
): number {
  const base = Math.max(0, Math.trunc(Number(row.price) || 0));
  if (
    typeof row.flash_sale_price === "number" &&
    Number.isFinite(row.flash_sale_price) &&
    row.flash_sale_price >= 0 &&
    row.flash_sale_price < base
  ) {
    const endsAtMs = row.flash_sale_ends_at
      ? Date.parse(row.flash_sale_ends_at)
      : Number.POSITIVE_INFINITY;
    if (!Number.isNaN(endsAtMs) && endsAtMs > nowMs) {
      return Math.trunc(row.flash_sale_price);
    }
  }
  return base;
}

export function computeVariantGroupAggregate(
  rows: readonly VariantGroupProductRow[],
  nowMs = Date.now()
): {
  minPrice: number | null;
  packageCount: number;
  parentIds: string[];
} {
  const activeRows = rows.filter((row) => {
    const specs =
      row.product_specs &&
      typeof row.product_specs === "object" &&
      !Array.isArray(row.product_specs)
        ? (row.product_specs as Record<string, unknown>)
        : null;
    if (specs?.admin_hidden === true) return false;
    return Boolean(row.is_visible && row.is_on_sale);
  });

  const pool = activeRows.length > 0 ? activeRows : rows;
  if (pool.length === 0) {
    return { minPrice: null, packageCount: 0, parentIds: [] };
  }

  let minPrice = Number.POSITIVE_INFINITY;
  for (const row of pool) {
    const eff = computeEffectiveVariantPrice(row, nowMs);
    if (eff < minPrice) minPrice = eff;
  }

  const visibleParents = rows
    .filter((row) => row.hide_from_store_grid !== true)
    .map((row) => row.id);

  if (visibleParents.length === 0) {
    const sorted = [...rows].sort((a, b) => a.sort_order - b.sort_order);
    if (sorted[0]) {
      visibleParents.push(sorted[0].id);
    }
  }

  return {
    minPrice: Number.isFinite(minPrice) ? minPrice : null,
    packageCount: pool.length,
    parentIds: visibleParents,
  };
}

/**
 * Keeps `product_specs.group_min_price` and `product_specs.group_package_count`
 * automatically synchronized on storefront parent cards whenever any package inside
 * a `variant_group` is created, edited, repriced, toggled, or deleted.
 */
export async function syncVariantGroupMetadata(
  db: SupabaseClient<Database>,
  rawVariantGroups: ReadonlyArray<string | null | undefined>
): Promise<void> {
  const groups = Array.from(
    new Set(
      rawVariantGroups
        .map((g) => (typeof g === "string" ? g.trim() : ""))
        .filter((g) => g.length > 0)
    )
  );
  if (groups.length === 0) return;

  const nowMs = Date.now();

  await Promise.all(
    groups.map(async (group) => {
      try {
        const { data: rows, error } = await db
          .from("products")
          .select(
            "id, price, flash_sale_price, flash_sale_ends_at, is_visible, is_on_sale, sort_order, hide_from_store_grid, product_specs"
          )
          .eq("variant_group", group)
          .order("sort_order", { ascending: true });

        if (error || !rows || rows.length === 0) return;

        const agg = computeVariantGroupAggregate(
          rows as VariantGroupProductRow[],
          nowMs
        );
        const parentSet = new Set(agg.parentIds);

        await Promise.all(
          rows
            .filter((row) => parentSet.has(row.id))
            .map(async (row) => {
              const existingSpecs =
                row.product_specs &&
                typeof row.product_specs === "object" &&
                !Array.isArray(row.product_specs)
                  ? { ...(row.product_specs as Record<string, Json | undefined>) }
                  : {};

              const nextPackageCount = agg.packageCount >= 2 ? agg.packageCount : null;
              const nextMinPrice = agg.minPrice;

              if (
                existingSpecs.group_min_price === nextMinPrice &&
                existingSpecs.group_package_count === nextPackageCount
              ) {
                return;
              }

              const mergedSpecs: Record<string, Json> = {};
              for (const [k, v] of Object.entries(existingSpecs)) {
                if (v !== undefined) {
                  mergedSpecs[k] = v;
                }
              }
              mergedSpecs.group_min_price = nextMinPrice;
              mergedSpecs.group_package_count = nextPackageCount;

              await db
                .from("products")
                .update({ product_specs: mergedSpecs })
                .eq("id", row.id);
            })
        );
      } catch {
        // Non-blocking catalog metadata sync
      }
    })
  );
}

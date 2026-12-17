"use client";

import { ProductCard } from "@/components/store/ProductCard";
import type { ProductPublic } from "@/lib/supabase/types";

export interface ProductGridAnimatedProps {
  products: ProductPublic[];
  categoryEntries: readonly [string, string][];
}

export function ProductGridAnimated({
  products,
  categoryEntries,
}: ProductGridAnimatedProps) {
  const categoryMap = new Map<string, string>(categoryEntries);

  return (
    <div
      data-testid="store-product-grid"
      className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-3 lg:gap-5"
    >
      {products.map((product, index) => (
        <div key={product.id} className="min-w-0">
          <ProductCard
            product={product}
            priority={index < 3}
            categoryName={
              product.category_id
                ? categoryMap.get(product.category_id) ?? null
                : null
            }
          />
        </div>
      ))}
    </div>
  );
}

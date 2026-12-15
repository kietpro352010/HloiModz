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
    <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
      {products.map((product, index) => (
        <div key={product.id}>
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

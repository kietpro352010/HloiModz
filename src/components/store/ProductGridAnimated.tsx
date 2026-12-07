"use client";

import { useShouldReduceMotion } from "@animate-ui/react/utils/motion";
import { motion } from "motion/react";
import { MOTION_SPRINGS } from "@/components/motion/MotionPrimitives";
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
  const shouldReduceMotion = useShouldReduceMotion();
  const categoryMap = new Map<string, string>(categoryEntries);

  return (
    <motion.div
      layout={!shouldReduceMotion}
      transition={MOTION_SPRINGS.pop}
      className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3"
    >
      {products.map((product, index) => (
        <motion.div
          key={product.id}
          layout={!shouldReduceMotion ? "position" : false}
          initial={false}
          transition={MOTION_SPRINGS.pop}
        >
          <ProductCard
            product={product}
            priority={index < 3}
            categoryName={
              product.category_id
                ? categoryMap.get(product.category_id) ?? null
                : null
            }
          />
        </motion.div>
      ))}
    </motion.div>
  );
}

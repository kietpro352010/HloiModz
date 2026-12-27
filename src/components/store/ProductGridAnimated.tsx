"use client";

import { Coins, KeyRound, Package, Swords } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ProductCard } from "@/components/store/ProductCard";
import {
  groupStoreProductsBySection,
  type StoreSectionId,
} from "@/lib/game/store-sections";
import type { ProductPublic } from "@/lib/supabase/types";

export interface ProductGridAnimatedProps {
  products: ProductPublic[];
  categoryEntries: readonly [string, string][];
  groupedSections?: boolean;
}

function renderSectionIcon(id: StoreSectionId) {
  switch (id) {
    case "sec-robux":
      return <Coins className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />;
    case "sec-cay-thue":
      return <Swords className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />;
    case "sec-random-acc":
      return <KeyRound className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />;
    default:
      return <Package className="h-4 w-4 text-slate-600 dark:text-slate-300" aria-hidden="true" />;
  }
}

function sectionToneClasses(id: StoreSectionId) {
  switch (id) {
    case "sec-robux":
      return {
        iconBox:
          "border-emerald-200 bg-emerald-50 dark:border-emerald-500/35 dark:bg-emerald-500/15",
        badge:
          "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300",
        accentBar: "from-emerald-500 via-teal-400 to-cyan-400",
      };
    case "sec-cay-thue":
      return {
        iconBox:
          "border-blue-200 bg-blue-50 dark:border-blue-500/35 dark:bg-blue-500/15",
        badge:
          "border-blue-200 bg-blue-50 text-[var(--accent-primary)] dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-blue-300",
        accentBar: "from-[#1447E6] via-blue-500 to-sky-400",
      };
    case "sec-random-acc":
      return {
        iconBox:
          "border-amber-200 bg-amber-50 dark:border-amber-500/35 dark:bg-amber-500/15",
        badge:
          "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300",
        accentBar: "from-amber-500 via-orange-400 to-yellow-400",
      };
    default:
      return {
        iconBox:
          "border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800",
        badge:
          "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
        accentBar: "from-slate-400 via-slate-500 to-slate-400",
      };
  }
}

function ProductCardGrid({
  items,
  categoryMap,
  priorityOffset,
}: {
  items: ProductPublic[];
  categoryMap: Map<string, string>;
  priorityOffset: number;
}) {
  const hasOddTailOnMobile = items.length > 1 && items.length % 2 === 1;
  const gridColsClass =
    items.length === 4
      ? "grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4 lg:gap-4"
      : "grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-3 lg:gap-5";

  return (
    <div className={gridColsClass}>
      {items.map((product, index) => {
        const isBalancedMobileTail =
          hasOddTailOnMobile && index === items.length - 1;
        return (
          <div
            key={product.id}
            className={`min-w-0 ${isBalancedMobileTail ? "col-span-2 lg:col-span-1" : ""}`}
          >
            <ProductCard
              product={product}
              priority={priorityOffset + index < 4}
              categoryName={
                product.category_id
                  ? categoryMap.get(product.category_id) ?? null
                  : null
              }
            />
          </div>
        );
      })}
    </div>
  );
}

export function ProductGridAnimated({
  products,
  categoryEntries,
  groupedSections = false,
}: ProductGridAnimatedProps) {
  const categoryMap = useMemo(
    () => new Map<string, string>(categoryEntries),
    [categoryEntries]
  );
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  useEffect(() => {
    if (!groupedSections) return;
    let clearTimer: number | null = null;
    const handleHighlight = (e: Event) => {
      const targetId = (e as CustomEvent<string>).detail;
      if (!targetId) return;
      setHighlightedId(targetId);
      if (clearTimer !== null) window.clearTimeout(clearTimer);
      clearTimer = window.setTimeout(() => {
        setHighlightedId(null);
      }, 1500);
    };
    window.addEventListener("ketstore:highlight-section", handleHighlight);
    return () => {
      window.removeEventListener("ketstore:highlight-section", handleHighlight);
      if (clearTimer !== null) window.clearTimeout(clearTimer);
    };
  }, [groupedSections]);

  if (!groupedSections) {
    return (
      <div data-testid="store-product-grid">
        <ProductCardGrid
          items={products}
          categoryMap={categoryMap}
          priorityOffset={0}
        />
      </div>
    );
  }

  const sectionsWithOffsets = groupStoreProductsBySection(products).reduce<
    Array<{
      meta: ReturnType<typeof groupStoreProductsBySection>[number]["meta"];
      products: ProductPublic[];
      offset: number;
    }>
  >((acc, section) => {
    const prev = acc[acc.length - 1];
    const offset = prev ? prev.offset + prev.products.length : 0;
    acc.push({ ...section, offset });
    return acc;
  }, []);

  return (
    <div
      data-testid="store-product-grid"
      className="space-y-7 sm:space-y-10"
    >
      {sectionsWithOffsets.map((section) => {
        const tone = sectionToneClasses(section.meta.id);
        const isHighlighted = highlightedId === section.meta.id;

        return (
          <section
            key={section.meta.id}
            id={section.meta.id}
            data-store-section={section.meta.id}
            data-testid={`store-section-${section.meta.id}`}
            aria-labelledby={`${section.meta.id}-heading`}
            className="scroll-mt-28 space-y-3 sm:scroll-mt-44 sm:space-y-4"
          >
            <div
              className={`relative overflow-hidden rounded-xl border border-slate-200/90 bg-[var(--bg-secondary)] px-3 py-2.5 shadow-2xs transition-all duration-300 dark:border-[#272D3D] sm:rounded-2xl sm:px-5 sm:py-3.5 ${
                isHighlighted
                  ? "ring-2 ring-[var(--accent-primary)]/60 shadow-md"
                  : ""
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r ${tone.accentBar}`}
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border sm:h-9 sm:w-9 sm:rounded-xl ${tone.iconBox}`}
                  >
                    {renderSectionIcon(section.meta.id)}
                  </span>
                  <div className="min-w-0">
                    <h2
                      id={`${section.meta.id}-heading`}
                      className="truncate text-sm font-bold tracking-tight text-[var(--text-primary)] sm:text-lg"
                    >
                      {section.meta.title}
                    </h2>
                    <p className="hidden line-clamp-1 text-xs text-slate-500 dark:text-slate-400 sm:block">
                      {section.meta.description}
                    </p>
                  </div>
                </div>

                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-bold tabular-nums sm:text-[11px] ${tone.badge}`}
                >
                  {section.products.length} mục
                </span>
              </div>
            </div>

            <ProductCardGrid
              items={section.products}
              categoryMap={categoryMap}
              priorityOffset={section.offset}
            />
          </section>
        );
      })}
    </div>
  );
}

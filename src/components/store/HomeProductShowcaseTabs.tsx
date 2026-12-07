"use client";

import { useShouldReduceMotion } from "@animate-ui/react/utils/motion";
import {
  ArrowRight,
  ClipboardCheck,
  Layers,
  Sparkles,
  Wrench,
  Zap,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useId, useMemo, useRef, useState } from "react";
import {
  GlidingPillIndicator,
  MOTION_SPRINGS,
} from "@/components/motion/MotionPrimitives";
import { ProductCard } from "@/components/store/ProductCard";
import type { Category, ProductPublic } from "@/lib/supabase/types";

export interface HomeProductShowcaseTabsProps {
  products: ProductPublic[];
  categories: Category[];
  totalProductsCount: number;
  eyebrow?: string;
  title?: string;
  referenceNowMs?: number;
}

type ShowcaseTabItem = {
  id: string;
  label: string;
  kind: "all" | "instant" | "manual" | "service" | "category";
  categoryId?: string;
};

export function HomeProductShowcaseTabs({
  products,
  categories,
  totalProductsCount,
  eyebrow,
  title,
  referenceNowMs,
}: HomeProductShowcaseTabsProps) {
  const [activeTabId, setActiveTabId] = useState<string>("all");
  const tabPillId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const shouldReduceMotion = useShouldReduceMotion();

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const tabs = useMemo<ShowcaseTabItem[]>(() => {
    const items: ShowcaseTabItem[] = [
      { id: "all", label: "Tất cả nổi bật", kind: "all" },
    ];

    const hasInstant = products.some(
      (p) => (p.product_mode ?? "paid_auto") === "paid_auto"
    );
    const hasManual = products.some(
      (p) => (p.product_mode ?? "paid_auto") === "paid_manual"
    );
    const hasService = products.some(
      (p) => (p.product_mode ?? "paid_auto") === "service"
    );

    if (hasInstant) {
      items.push({ id: "instant", label: "Giao ngay 1s", kind: "instant" });
    }
    if (hasManual) {
      items.push({ id: "manual", label: "Duyệt thủ công", kind: "manual" });
    }
    if (hasService) {
      items.push({ id: "service", label: "Dịch vụ theo yêu cầu", kind: "service" });
    }

    for (const cat of categories) {
      if (items.length >= 6) break;
      const countInCat = products.filter((p) => p.category_id === cat.id).length;
      if (countInCat > 0) {
        items.push({
          id: `cat:${cat.id}`,
          label: cat.name,
          kind: "category",
          categoryId: cat.id,
        });
      }
    }

    return items;
  }, [products, categories]);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0]!,
    [tabs, activeTabId]
  );

  const visibleProducts = useMemo(() => {
    let filtered = products;
    if (activeTab.kind === "instant") {
      filtered = products.filter(
        (p) => (p.product_mode ?? "paid_auto") === "paid_auto"
      );
    } else if (activeTab.kind === "manual") {
      filtered = products.filter(
        (p) => (p.product_mode ?? "paid_auto") === "paid_manual"
      );
    } else if (activeTab.kind === "service") {
      filtered = products.filter(
        (p) => (p.product_mode ?? "paid_auto") === "service"
      );
    } else if (activeTab.kind === "category" && activeTab.categoryId) {
      filtered = products.filter((p) => p.category_id === activeTab.categoryId);
    }
    return filtered.slice(0, 6);
  }, [products, activeTab]);

  return (
    <section
      aria-labelledby="featured-products-heading"
      className="mx-auto max-w-7xl px-4 py-10 sm:px-6"
    >
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          {eyebrow && (
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
              {eyebrow}
            </p>
          )}
          <h2
            id="featured-products-heading"
            className="mt-1 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
          >
            {title || "Sản phẩm nổi bật"}
          </h2>
        </div>

        <Link
          href="/store"
          className="group/link vault-card inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[var(--bg-secondary)] px-3.5 text-xs font-medium text-zinc-200 tabular-nums transition-colors hover:border-white/25 hover:text-white"
        >
          <span>Xem tất cả ({totalProductsCount})</span>
          <ArrowRight
            className="h-3.5 w-3.5 transition-transform duration-200 group-hover/link:translate-x-0.5"
            aria-hidden="true"
          />
        </Link>
      </div>

      {tabs.length > 1 && (
        <div
          role="tablist"
          aria-label="Lọc nhanh sản phẩm nổi bật"
          className="mb-6 flex flex-wrap items-center gap-2"
        >
          {tabs.map((tab, tabIndex) => {
            const isSelected = activeTab.id === tab.id;
            const tabDomId = `${tabPillId}-tab-${tab.id}`;
            const panelDomId = `${tabPillId}-panel`;
            const TabIcon =
              tab.kind === "instant"
                ? Zap
                : tab.kind === "manual"
                  ? ClipboardCheck
                  : tab.kind === "service"
                    ? Wrench
                    : tab.kind === "category"
                      ? Layers
                      : Sparkles;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tabIndex] = el;
                }}
                id={tabDomId}
                type="button"
                role="tab"
                tabIndex={isSelected ? 0 : -1}
                aria-selected={isSelected}
                aria-controls={panelDomId}
                onClick={() => setActiveTabId(tab.id)}
                onKeyDown={(e) => {
                  let nextIdx: number | null = null;
                  if (e.key === "ArrowRight") {
                    nextIdx = (tabIndex + 1) % tabs.length;
                  } else if (e.key === "ArrowLeft") {
                    nextIdx = (tabIndex - 1 + tabs.length) % tabs.length;
                  } else if (e.key === "Home") {
                    nextIdx = 0;
                  } else if (e.key === "End") {
                    nextIdx = tabs.length - 1;
                  }
                  if (nextIdx !== null) {
                    e.preventDefault();
                    const target = tabs[nextIdx];
                    if (target) {
                      setActiveTabId(target.id);
                      tabRefs.current[nextIdx]?.focus();
                    }
                  }
                }}
                className={`relative inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors sm:min-h-9 ${
                  isSelected
                    ? "border-[var(--accent-primary)]/50 text-white"
                    : "vault-surface border-white/[0.08] bg-[var(--bg-secondary)] text-zinc-300 hover:border-white/25 hover:text-white"
                }`}
              >
                {isSelected && (
                  <GlidingPillIndicator
                    layoutId={tabPillId}
                    className="absolute inset-0 rounded-full border border-[var(--accent-primary)]/60 bg-[var(--accent-primary)]/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]"
                  />
                )}
                <TabIcon
                  className={`relative z-10 h-3 w-3 ${
                    isSelected
                      ? "text-[var(--accent-text)]"
                      : "text-[var(--accent-primary)]"
                  }`}
                  aria-hidden="true"
                />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      )}

      <div
        id={`${tabPillId}-panel`}
        role={tabs.length > 1 ? "tabpanel" : undefined}
        aria-labelledby={
          tabs.length > 1 ? `${tabPillId}-tab-${activeTab.id}` : undefined
        }
      >
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={activeTab.id}
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={MOTION_SPRINGS.pop}
            className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
          >
            {visibleProducts.map((product, index) => (
              <ProductCard
                key={product.id}
                product={product}
                priority={index < 3}
                categoryName={
                  product.category_id
                    ? categoryMap.get(product.category_id) ?? null
                    : null
                }
                referenceNowMs={referenceNowMs}
              />
            ))}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}

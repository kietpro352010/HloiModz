"use client";

import {
  ArrowRight,
  ClipboardCheck,
  Layers,
  Sparkles,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useRef, useState } from "react";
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
  count: number;
  kind: "all" | "instant" | "manual" | "category";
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

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const tabs = useMemo<ShowcaseTabItem[]>(() => {
    const items: ShowcaseTabItem[] = [
      { id: "all", label: "Tất cả nổi bật", count: products.length, kind: "all" },
    ];

    const instantCount = products.filter(
      (p) => (p.product_mode ?? "paid_auto") === "paid_auto"
    ).length;
    const manualCount = products.filter((p) => {
      const m = p.product_mode ?? "paid_auto";
      return m === "paid_manual" || m === "service";
    }).length;

    if (instantCount > 0) {
      items.push({
        id: "instant",
        label: "Tự động",
        count: instantCount,
        kind: "instant",
      });
    }
    if (manualCount > 0) {
      items.push({
        id: "manual",
        label: "Thủ công",
        count: manualCount,
        kind: "manual",
      });
    }

    for (const cat of categories) {
      if (items.length >= 6) break;
      const countInCat = products.filter((p) => p.category_id === cat.id).length;
      if (countInCat > 0) {
        items.push({
          id: `cat:${cat.id}`,
          label: cat.name,
          count: countInCat,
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
      filtered = products.filter((p) => {
        const m = p.product_mode ?? "paid_auto";
        return m === "paid_manual" || m === "service";
      });
    } else if (activeTab.kind === "category" && activeTab.categoryId) {
      filtered = products.filter((p) => p.category_id === activeTab.categoryId);
    }
    return filtered.slice(0, 6);
  }, [products, activeTab]);

  return (
    <section
      aria-labelledby="featured-products-heading"
      className="mx-auto max-w-7xl px-3 py-7 sm:px-6 sm:py-10"
    >
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 sm:mb-6 sm:gap-4">
        <div>
          {eyebrow && (
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)] sm:text-xs">
              {eyebrow}
            </p>
          )}
          <h2
            id="featured-products-heading"
            className="mt-0.5 text-base font-bold tracking-tight text-[var(--text-primary)] sm:mt-1 sm:text-2xl"
          >
            {title || "Sản phẩm nổi bật"}
          </h2>
        </div>

        <Link
          href="/store"
          className="group/link vault-card inline-flex h-8 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-700 tabular-nums transition-colors hover:border-[var(--accent-primary)]/40 hover:text-[var(--accent-primary)] sm:h-9 sm:px-4 sm:text-xs"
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
                className={`relative inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors sm:min-h-9 sm:gap-1.5 sm:px-4 sm:py-1.5 sm:text-xs ${
                  isSelected
                    ? "border-[var(--accent-primary)] bg-[var(--accent-solid)] text-white shadow-sm"
                    : "border-slate-200 bg-white text-slate-700 shadow-xs hover:border-[#1447E6]/40 hover:text-[var(--accent-primary)]"
                }`}
              >
                <TabIcon
                  className={`relative z-10 h-3 w-3 ${
                    isSelected
                      ? "text-white"
                      : "text-[var(--accent-primary)]"
                  }`}
                  aria-hidden="true"
                />
                <span className="relative z-10">{tab.label}</span>
                <span
                  className={`relative z-10 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                    isSelected
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <p
        data-testid="showcase-active-tab-hint"
        className="mb-3.5 text-[11px] text-slate-600 sm:mb-4 sm:text-xs"
      >
        {activeTab.kind === "instant"
          ? "Hàng giao tự động 24/7: thanh toán bằng số dư ví và nhận ngay trong mục Đơn hàng."
          : activeTab.kind === "manual"
            ? "Hàng xử lý thủ công: điền thông tin cần thiết khi đặt, shop sẽ kiểm tra và gửi kết quả vào đơn."
            : activeTab.kind === "category"
              ? `Các sản phẩm thuộc danh mục ${activeTab.label}. Bấm vào từng thẻ để xem chi tiết.`
              : "Chọn nhanh hàng giao tự động hoặc xử lý thủ công theo nhu cầu."}
      </p>

      <div
        id={`${tabPillId}-panel`}
        role={tabs.length > 1 ? "tabpanel" : undefined}
        aria-labelledby={
          tabs.length > 1 ? `${tabPillId}-tab-${activeTab.id}` : undefined
        }
      >
        <div
          key={activeTab.id}
          className="ket-fade-up grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-3 lg:gap-5"
        >
          {visibleProducts.map((product, idx) => {
            const isBalancedMobileTail =
              visibleProducts.length > 1 &&
              visibleProducts.length % 2 === 1 &&
              idx === visibleProducts.length - 1;
            return (
              <div
                key={product.id}
                className={`min-w-0 ${isBalancedMobileTail ? "col-span-2 lg:col-span-1" : ""}`}
              >
                <ProductCard
                  product={product}
                  categoryName={
                    product.category_id
                      ? categoryMap.get(product.category_id) ?? null
                      : null
                  }
                  referenceNowMs={referenceNowMs}
                />
              </div>
            );
          })}
        </div>

        {totalProductsCount > visibleProducts.length && (
          <div className="mt-5 flex justify-center sm:mt-6">
            <Link
              href="/store"
              className="group/all vault-card inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 text-xs font-semibold text-slate-800 transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] sm:h-11 sm:px-6 sm:text-sm"
            >
              <span>
                Xem toàn bộ {totalProductsCount} sản phẩm tại Cửa hàng
              </span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-200 group-hover/all:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}

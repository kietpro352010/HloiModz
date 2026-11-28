"use client";

import { Loader2, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export interface StoreCategoryOption {
  id: string;
  name: string;
  slug: string;
}

interface StoreFilterBarProps {
  categories: StoreCategoryOption[];
  initialQuery: string;
  initialCategory: string;
  initialSort: string;
  initialInStock: boolean;
}

export function StoreFilterBar({
  categories,
  initialQuery,
  initialCategory,
  initialSort,
  initialInStock,
}: StoreFilterBarProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);
  const [sort, setSort] = useState(initialSort);
  const [inStock, setInStock] = useState(initialInStock);

  const navigateWithFilters = (next: {
    q: string;
    category: string;
    sort: string;
    inStock: boolean;
  }) => {
    const params = new URLSearchParams();
    if (next.q.trim()) params.set("q", next.q.trim());
    if (next.category) params.set("category", next.category);
    if (next.sort && next.sort !== "featured") params.set("sort", next.sort);
    if (next.inStock) params.set("in_stock", "1");

    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `/store?${qs}` : "/store");
    });
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    navigateWithFilters({ q: query, category, sort, inStock });
  };

  const handleReset = () => {
    setQuery("");
    setCategory("");
    setSort("featured");
    setInStock(false);
    startTransition(() => {
      router.push("/store");
    });
  };

  const hasActiveFilters =
    Boolean(query.trim()) ||
    Boolean(category) ||
    sort !== "featured" ||
    inStock;

  return (
    <form
      onSubmit={handleSubmit}
      aria-label="Bộ lọc sản phẩm"
      className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-4"
    >
      <div className="grid gap-3 md:grid-cols-12 md:items-end">
        <div className="md:col-span-5">
          <label
            htmlFor="store-search-q"
            className="mb-1.5 block text-xs font-medium text-slate-300"
          >
            Tìm kiếm License Key
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="store-search-q"
              name="q"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nhập tên sản phẩm hoặc từ khóa..."
              className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] py-2 pr-3 pl-9 text-sm text-[var(--text-primary)] placeholder:text-slate-500"
            />
          </div>
        </div>

        <div className="md:col-span-3">
          <label
            htmlFor="store-filter-category"
            className="mb-1.5 block text-xs font-medium text-slate-300"
          >
            Danh mục
          </label>
          <select
            id="store-filter-category"
            name="category"
            value={category}
            onChange={(e) => {
              const nextCat = e.target.value;
              setCategory(nextCat);
              navigateWithFilters({ q: query, category: nextCat, sort, inStock });
            }}
            className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)]"
          >
            <option value="">Tất cả danh mục</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.slug}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label
            htmlFor="store-filter-sort"
            className="mb-1.5 block text-xs font-medium text-slate-300"
          >
            Sắp xếp
          </label>
          <select
            id="store-filter-sort"
            name="sort"
            value={sort}
            onChange={(e) => {
              const nextSort = e.target.value;
              setSort(nextSort);
              navigateWithFilters({ q: query, category, sort: nextSort, inStock });
            }}
            className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)]"
          >
            <option value="featured">Nổi bật</option>
            <option value="newest">Mới nhất</option>
            <option value="best_selling">Bán chạy</option>
            <option value="price_asc">Giá tăng dần</option>
            <option value="price_desc">Giá giảm dần</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 md:col-span-2 md:justify-end">
          <button
            type="submit"
            className={`inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-95 md:flex-initial ${
              isPending ? "opacity-80" : ""
            }`}
          >
            {isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Lọc</span>
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={inStock}
            onChange={(e) => {
              const nextInStock = e.target.checked;
              setInStock(nextInStock);
              navigateWithFilters({
                q: query,
                category,
                sort,
                inStock: nextInStock,
              });
            }}
            className="h-4 w-4 rounded border-white/20 bg-[var(--bg-primary)] accent-[var(--accent-primary)]"
          />
          <span>Chỉ hiển thị sản phẩm còn hàng</span>
        </label>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition-colors hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Đặt lại</span>
          </button>
        )}
      </div>
    </form>
  );
}

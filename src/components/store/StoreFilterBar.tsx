"use client";

import {
  ChevronDown,
  ChevronUp,
  Layers,
  Loader2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";

export interface StoreCategoryOption {
  id: string;
  name: string;
  slug: string;
}

export type StorePricingMode = "all" | "paid" | "service" | "free";

interface StoreFilterBarProps {
  categories: StoreCategoryOption[];
  initialQuery: string;
  initialCategory: string;
  initialSort: string;
  initialInStock: boolean;
  initialMode?: StorePricingMode;
  initialMinPrice?: string;
  initialMaxPrice?: string;
  totalCount?: number;
  children?: ReactNode;
}

const MODE_OPTIONS: readonly { value: StorePricingMode; label: string }[] = [
  { value: "all", label: "Tất cả" },
  { value: "paid", label: "Trả phí & Dịch vụ" },
  { value: "service", label: "Dịch vụ (SLA)" },
  { value: "free", label: "Key Free" },
] as const;

const SORT_LABELS: Record<string, string> = {
  featured: "Nổi bật",
  newest: "Mới nhất",
  best_selling: "Bán chạy",
  price_asc: "Giá tăng dần",
  price_desc: "Giá giảm dần",
};

const PRICE_PRESETS = [
  { label: "Dưới 100k", min: "", max: "100000" },
  { label: "100k – 300k", min: "100000", max: "300000" },
  { label: "Trên 300k", min: "300000", max: "" },
] as const;

function normalizePriceValue(raw: string): string {
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return "";
  const num = Number.parseInt(digits, 10);
  if (!Number.isFinite(num) || num < 0) return "";
  return String(num);
}

export function StoreFilterBar({
  categories,
  initialQuery,
  initialCategory,
  initialSort,
  initialInStock,
  initialMode = "all",
  initialMinPrice = "",
  initialMaxPrice = "",
  totalCount,
  children,
}: StoreFilterBarProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);
  const [sort, setSort] = useState(initialSort);
  const [inStock, setInStock] = useState(initialInStock);
  const [mode, setMode] = useState<StorePricingMode>(initialMode);
  const [minPrice, setMinPrice] = useState(initialMinPrice);
  const [maxPrice, setMaxPrice] = useState(initialMaxPrice);

  const navigateWithFilters = (next: {
    q: string;
    category: string;
    sort: string;
    inStock: boolean;
    mode: StorePricingMode;
    minPrice: string;
    maxPrice: string;
  }) => {
    const params = new URLSearchParams();
    if (next.q.trim()) params.set("q", next.q.trim());
    if (next.category) params.set("category", next.category);
    if (next.sort && next.sort !== "featured") params.set("sort", next.sort);
    if (next.inStock) params.set("in_stock", "1");
    if (next.mode && next.mode !== "all") params.set("mode", next.mode);

    const cleanMin = normalizePriceValue(next.minPrice);
    const cleanMax = normalizePriceValue(next.maxPrice);
    if (cleanMin) params.set("min_price", cleanMin);
    if (cleanMax) params.set("max_price", cleanMax);

    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `/store?${qs}` : "/store", { scroll: false });
    });
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    navigateWithFilters({
      q: query,
      category,
      sort,
      inStock,
      mode,
      minPrice,
      maxPrice,
    });
  };

  const handleReset = () => {
    setQuery("");
    setCategory("");
    setSort("featured");
    setInStock(false);
    setMode("all");
    setMinPrice("");
    setMaxPrice("");
    startTransition(() => {
      router.push("/store", { scroll: false });
    });
  };

  const cleanMin = normalizePriceValue(minPrice);
  const cleanMax = normalizePriceValue(maxPrice);

  const hasActiveFilters =
    Boolean(query.trim()) ||
    Boolean(category) ||
    sort !== "featured" ||
    inStock ||
    mode !== "all" ||
    Boolean(cleanMin) ||
    Boolean(cleanMax);

  const activeCategoryName =
    categories.find((c) => c.slug === category)?.name ?? category;

  return (
    <form
      onSubmit={handleSubmit}
      aria-label="Bộ lọc sản phẩm"
      aria-busy={isPending}
      className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start lg:gap-8"
    >
      {/* Left E-Commerce Sidebar */}
      <aside
        aria-label="Thanh lọc danh mục và giá"
        className={`rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] p-4 lg:sticky lg:top-20 lg:block ${
          mobileFiltersOpen ? "block" : "hidden"
        }`}
      >
        <div className="space-y-5">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-200">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>Bộ lọc tìm kiếm</span>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 transition-colors hover:text-white"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Đặt lại</span>
            </button>
          </div>

          {/* Categories vertical list */}
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
              <Layers className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>Danh mục sản phẩm</span>
            </p>
            <div className="space-y-1">
              <button
                type="button"
                aria-pressed={category === ""}
                onClick={() => {
                  setCategory("");
                  navigateWithFilters({
                    q: query,
                    category: "",
                    sort,
                    inStock,
                    mode,
                    minPrice,
                    maxPrice,
                  });
                }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                  category === ""
                    ? "bg-[var(--accent-primary)]/15 text-white"
                    : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100"
                }`}
              >
                <span>Tất cả danh mục</span>
              </button>
              {categories.map((cat) => {
                const isSelected = category === cat.slug;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setCategory(cat.slug);
                      navigateWithFilters({
                        q: query,
                        category: cat.slug,
                        sort,
                        inStock,
                        mode,
                        minPrice,
                        maxPrice,
                      });
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                      isSelected
                        ? "bg-[var(--accent-primary)]/15 text-white"
                        : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100"
                    }`}
                  >
                    <span className="truncate">{cat.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pricing Mode */}
          <div className="space-y-2 border-t border-white/[0.08] pt-4">
            <p className="text-xs font-semibold text-zinc-200">
              Phân loại sản phẩm
            </p>
            <div
              role="group"
              aria-label="Phân loại sản phẩm"
              className="flex flex-col gap-1.5"
            >
              {MODE_OPTIONS.map((option) => {
                const isSelected = mode === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setMode(option.value);
                      navigateWithFilters({
                        q: query,
                        category,
                        sort,
                        inStock,
                        mode: option.value,
                        minPrice,
                        maxPrice,
                      });
                    }}
                    className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                      isSelected
                        ? option.value === "free"
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-100"
                          : "border-[var(--accent-primary)]/50 bg-[var(--accent-primary)]/15 text-white"
                        : "border-white/[0.06] bg-[var(--bg-primary)] text-zinc-300 hover:border-white/20 hover:text-white"
                    }`}
                  >
                    <span>{option.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Price range & quick presets */}
          <div className="space-y-3 border-t border-white/[0.08] pt-4">
            <p className="text-xs font-semibold text-zinc-200">
              Khoảng giá (VND)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {PRICE_PRESETS.map((preset) => {
                const isSelected = cleanMin === preset.min && cleanMax === preset.max;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      const nextMin = isSelected ? "" : preset.min;
                      const nextMax = isSelected ? "" : preset.max;
                      setMinPrice(nextMin);
                      setMaxPrice(nextMax);
                      navigateWithFilters({
                        q: query,
                        category,
                        sort,
                        inStock,
                        mode,
                        minPrice: nextMin,
                        maxPrice: nextMax,
                      });
                    }}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      isSelected
                        ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-white"
                        : "border-white/[0.08] bg-[var(--bg-primary)] text-zinc-300 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="store-min-price"
                  className="mb-1 block text-[11px] font-medium text-zinc-400"
                >
                  Giá từ (₫)
                </label>
                <input
                  id="store-min-price"
                  name="min_price"
                  type="number"
                  min={0}
                  step={1000}
                  inputMode="numeric"
                  value={minPrice}
                  onChange={(e) => setMinPrice(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-lg border border-white/[0.08] bg-[var(--bg-primary)] px-2.5 py-1.5 font-mono text-xs text-[var(--text-primary)] tabular-nums placeholder:text-zinc-600"
                />
              </div>

              <div>
                <label
                  htmlFor="store-max-price"
                  className="mb-1 block text-[11px] font-medium text-zinc-400"
                >
                  Đến (₫)
                </label>
                <input
                  id="store-max-price"
                  name="max_price"
                  type="number"
                  min={0}
                  step={1000}
                  inputMode="numeric"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  placeholder="Tối đa"
                  className="w-full rounded-lg border border-white/[0.08] bg-[var(--bg-primary)] px-2.5 py-1.5 font-mono text-xs text-[var(--text-primary)] tabular-nums placeholder:text-zinc-600"
                />
              </div>
            </div>
          </div>

          {/* Stock & Submit */}
          <div className="space-y-3 border-t border-white/[0.08] pt-4">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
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
                    mode,
                    minPrice,
                    maxPrice,
                  });
                }}
                className="h-4 w-4 rounded border-white/20 bg-[var(--bg-primary)] accent-[var(--accent-primary)]"
              />
              <span>Chỉ hiển thị sản phẩm còn hàng</span>
            </label>

            <button
              type="submit"
              className={`inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 text-xs font-semibold text-white transition hover:brightness-110 ${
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
      </aside>

      {/* Right Main Column: 1-Row Toolbar + Chips + Product Grid */}
      <div className="min-w-0 space-y-5">
        <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] p-3 sm:p-3.5">
          {isPending && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-0.5 animate-pulse bg-[var(--accent-primary)]"
            />
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative min-w-0 flex-1">
              <label htmlFor="store-search-q" className="visually-hidden">
                Tìm kiếm License Key
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                id="store-search-q"
                name="q"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm kiếm License Key, phần mềm, tiện ích..."
                className="h-10 w-full rounded-lg border border-white/[0.08] bg-[var(--bg-primary)] pr-3 pl-9 text-sm text-[var(--text-primary)] placeholder:text-zinc-500"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 sm:flex-nowrap sm:justify-end">
              {typeof totalCount === "number" && (
                <span className="shrink-0 whitespace-nowrap px-1 text-xs text-zinc-400 tabular-nums">
                  <strong className="font-semibold text-zinc-200">
                    {totalCount}
                  </strong>{" "}
                  sản phẩm
                </span>
              )}

              <div className="flex shrink-0 items-center gap-2">
                <label htmlFor="store-filter-sort" className="visually-hidden">
                  Sắp xếp
                </label>
                <select
                  id="store-filter-sort"
                  name="sort"
                  value={sort}
                  onChange={(e) => {
                    const nextSort = e.target.value;
                    setSort(nextSort);
                    navigateWithFilters({
                      q: query,
                      category,
                      sort: nextSort,
                      inStock,
                      mode,
                      minPrice,
                      maxPrice,
                    });
                  }}
                  className="h-10 rounded-lg border border-white/[0.08] bg-[var(--bg-primary)] px-3 text-xs font-medium text-[var(--text-primary)]"
                >
                  <option value="featured">Sắp xếp: Nổi bật</option>
                  <option value="newest">Sắp xếp: Mới nhất</option>
                  <option value="best_selling">Sắp xếp: Bán chạy</option>
                  <option value="price_asc">Giá tăng dần</option>
                  <option value="price_desc">Giá giảm dần</option>
                </select>

                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen((prev) => !prev)}
                  aria-expanded={mobileFiltersOpen}
                  className="inline-flex h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[var(--bg-primary)] px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 lg:hidden"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>Bộ lọc</span>
                  {mobileFiltersOpen ? (
                    <ChevronUp className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {hasActiveFilters && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3">
              <span className="text-[11px] text-zinc-500">Đang lọc:</span>

              {mode !== "all" && (
                <button
                  type="button"
                  onClick={() => {
                    setMode("all");
                    navigateWithFilters({
                      q: query,
                      category,
                      sort,
                      inStock,
                      mode: "all",
                      minPrice,
                      maxPrice,
                    });
                  }}
                  aria-label="Xóa phân loại"
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] text-emerald-200 transition-colors hover:bg-emerald-500/25"
                >
                  <span>
                    Phân loại:{" "}
                    {mode === "paid"
                      ? "Key Trả phí"
                      : mode === "service"
                        ? "Dịch vụ theo yêu cầu"
                        : "Key Miễn phí & Vượt link"}
                  </span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}

              {query.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    navigateWithFilters({
                      q: "",
                      category,
                      sort,
                      inStock,
                      mode,
                      minPrice,
                      maxPrice,
                    });
                  }}
                  aria-label={`Xóa từ khóa ${query.trim()}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-2.5 py-1 text-[11px] text-violet-100 transition-colors hover:bg-[var(--accent-primary)]/25"
                >
                  <span>Từ khóa: {query.trim()}</span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}

              {category && (
                <button
                  type="button"
                  onClick={() => {
                    setCategory("");
                    navigateWithFilters({
                      q: query,
                      category: "",
                      sort,
                      inStock,
                      mode,
                      minPrice,
                      maxPrice,
                    });
                  }}
                  aria-label={`Xóa danh mục ${activeCategoryName}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-2.5 py-1 text-[11px] text-violet-100 transition-colors hover:bg-[var(--accent-primary)]/25"
                >
                  <span>Danh mục: {activeCategoryName}</span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}

              {sort !== "featured" && (
                <button
                  type="button"
                  onClick={() => {
                    setSort("featured");
                    navigateWithFilters({
                      q: query,
                      category,
                      sort: "featured",
                      inStock,
                      mode,
                      minPrice,
                      maxPrice,
                    });
                  }}
                  aria-label="Xóa tùy chọn sắp xếp"
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[var(--bg-primary)] px-2.5 py-1 text-[11px] text-zinc-200 transition-colors hover:border-white/30"
                >
                  <span>Sắp xếp: {SORT_LABELS[sort] ?? sort}</span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}

              {inStock && (
                <button
                  type="button"
                  onClick={() => {
                    setInStock(false);
                    navigateWithFilters({
                      q: query,
                      category,
                      sort,
                      inStock: false,
                      mode,
                      minPrice,
                      maxPrice,
                    });
                  }}
                  aria-label="Xóa điều kiện còn hàng"
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] text-emerald-200 transition-colors hover:bg-emerald-500/25"
                >
                  <span>Còn hàng</span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}

              {(cleanMin || cleanMax) && (
                <button
                  type="button"
                  onClick={() => {
                    setMinPrice("");
                    setMaxPrice("");
                    navigateWithFilters({
                      q: query,
                      category,
                      sort,
                      inStock,
                      mode,
                      minPrice: "",
                      maxPrice: "",
                    });
                  }}
                  aria-label="Xóa khoảng giá"
                  className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/40 bg-indigo-500/15 px-2.5 py-1 text-[11px] text-indigo-100 transition-colors hover:bg-indigo-500/25 tabular-nums"
                >
                  <span>
                    Giá:{" "}
                    {cleanMin
                      ? `${Number(cleanMin).toLocaleString("vi-VN")}₫`
                      : "0₫"}{" "}
                    –{" "}
                    {cleanMax
                      ? `${Number(cleanMax).toLocaleString("vi-VN")}₫`
                      : "∞"}
                  </span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>

        {children && (
          <div className={isPending ? "opacity-65 transition-opacity" : "transition-opacity"}>
            {children}
          </div>
        )}
      </div>
    </form>
  );
}

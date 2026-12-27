"use client";

import {
  ChevronDown,
  ChevronUp,
  Compass,
  Gamepad2,
  Loader2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { GlidingPillIndicator } from "@/components/motion/MotionPrimitives";
import type { StoreServiceFilter } from "@/lib/game/presets";
import {
  STORE_MAIN_SECTIONS,
  STORE_OTHER_SECTION,
  type StoreSectionId,
} from "@/lib/game/store-sections";

export interface StoreCategoryOption {
  id: string;
  name: string;
  slug: string;
}

export type StorePricingMode =
  | "all"
  | "auto"
  | "manual"
  | "paid"
  | "service"
  | "free";

interface StoreFilterBarProps {
  categories: StoreCategoryOption[];
  initialQuery: string;
  initialCategory: string;
  initialSort: string;
  initialInStock: boolean;
  initialMode?: StorePricingMode;
  initialServiceType?: StoreServiceFilter;
  initialMinPrice?: string;
  initialMaxPrice?: string;
  totalCount?: number;
  presentSectionIds?: readonly StoreSectionId[];
  children?: ReactNode;
}

const MODE_OPTIONS: readonly {
  value: StorePricingMode;
  label: string;
  shortLabel: string;
}[] = [
  { value: "all", label: "Mọi hình thức", shortLabel: "Tất cả" },
  { value: "auto", label: "Giao tự động 24/7", shortLabel: "Tự động" },
  { value: "manual", label: "Xử lý thủ công", shortLabel: "Thủ công" },
] as const;

const SORT_LABELS: Record<string, string> = {
  featured: "Nổi bật",
  newest: "Mới nhất",
  best_selling: "Bán chạy",
  price_asc: "Giá tăng dần",
  price_desc: "Giá giảm dần",
};

const PRICE_PRESETS = [
  { label: "Dưới 20k", min: "", max: "20000" },
  { label: "Dưới 50k", min: "", max: "50000" },
  { label: "50k – 200k", min: "50000", max: "200000" },
  { label: "Trên 200k", min: "200000", max: "" },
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
  initialServiceType = "all",
  initialMinPrice = "",
  initialMaxPrice = "",
  totalCount,
  presentSectionIds,
  children,
}: StoreFilterBarProps) {
  const router = useRouter();
  const instanceId = useId();
  const [isPending, startTransition] = useTransition();
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [activeSectionId, setActiveSectionId] =
    useState<StoreSectionId>("sec-robux");
  const mobileDialogRef = useRef<HTMLDialogElement | null>(null);
  const mobileBackdropDownRef = useRef(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const filterBarRef = useRef<HTMLElement | null>(null);
  const productListTopRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollSectionRef = useRef<StoreSectionId | null>(null);
  const lastCommittedQueryRef = useRef(initialQuery.trim());
  const lastCommittedPriceRef = useRef(`${initialMinPrice}|${initialMaxPrice}`);
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);
  const [sort, setSort] = useState(initialSort);
  const [inStock, setInStock] = useState(initialInStock);
  const [mode, setMode] = useState<StorePricingMode>(initialMode);
  const [serviceType, setServiceType] =
    useState<StoreServiceFilter>(initialServiceType);
  const [minPrice, setMinPrice] = useState(initialMinPrice);
  const [maxPrice, setMaxPrice] = useState(initialMaxPrice);

  const quickJumpSections = useMemo(() => {
    const hasOther = presentSectionIds?.includes("sec-khac") ?? false;
    return hasOther
      ? [...STORE_MAIN_SECTIONS, STORE_OTHER_SECTION]
      : [...STORE_MAIN_SECTIONS];
  }, [presentSectionIds]);

  const scrollToSectionAnchor = useCallback((sectionId: StoreSectionId): boolean => {
    if (typeof window === "undefined") return false;
    const el = document.getElementById(sectionId);
    if (!el) return false;
    const headerOffset = window.innerWidth >= 640 ? 64 : 52;
    const stickyBarHeight =
      filterBarRef.current?.getBoundingClientRect().height ?? 0;
    const desiredTop = headerOffset + stickyBarHeight + 12;
    const rect = el.getBoundingClientRect();
    const targetY = Math.max(0, window.scrollY + rect.top - desiredTop);
    const prefersReduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setActiveSectionId(sectionId);
    window.scrollTo({
      top: targetY,
      behavior: prefersReduced ? "auto" : "smooth",
    });
    try {
      const url = new URL(window.location.href);
      url.hash = sectionId;
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    } catch {
      // Ignore history restriction
    }
    window.dispatchEvent(
      new CustomEvent<string>("ketstore:highlight-section", { detail: sectionId })
    );
    return true;
  }, []);

  const handleQuickJumpSection = useCallback(
    (sectionId: StoreSectionId) => {
      // Smoothly jump to the target section without hiding any other products
      if (scrollToSectionAnchor(sectionId)) {
        pendingScrollSectionRef.current = null;
        return;
      }

      // If an active filter or flat price sort hid the section, reset filters so all sections appear, then scroll to it
      pendingScrollSectionRef.current = sectionId;
      setActiveSectionId(sectionId);
      lastCommittedQueryRef.current = "";
      lastCommittedPriceRef.current = "|";
      setQuery("");
      setCategory("");
      setSort("featured");
      setInStock(false);
      setMode("all");
      setServiceType("all");
      setMinPrice("");
      setMaxPrice("");
      startTransition(() => {
        router.replace(`/store#${sectionId}`, { scroll: false });
      });
    },
    [router, scrollToSectionAnchor]
  );

  // Fulfill pending smooth scroll once all sections finish mounting, or handle initial URL #sec-* hash
  useEffect(() => {
    if (typeof window === "undefined") return;
    const hashId = window.location.hash.replace(/^#/, "") as StoreSectionId;
    const desired =
      pendingScrollSectionRef.current ??
      (hashId === "sec-robux" ||
      hashId === "sec-cay-thue" ||
      hashId === "sec-random-acc" ||
      hashId === "sec-khac"
        ? hashId
        : null);
    if (!desired) return;

    const timer = window.setTimeout(() => {
      if (scrollToSectionAnchor(desired)) {
        pendingScrollSectionRef.current = null;
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [presentSectionIds, scrollToSectionAnchor]);

  // Lightweight scroll-spy to keep the active Tìm nhanh pill synced while user scrolls through sections
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }
    const sectionEls = quickJumpSections
      .map((s) => document.getElementById(s.id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (sectionEls.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort(
            (a, b) =>
              a.boundingClientRect.top - b.boundingClientRect.top
          );
        const topEntry = visible[0];
        if (topEntry?.target?.id) {
          setActiveSectionId(topEntry.target.id as StoreSectionId);
        }
      },
      { rootMargin: "-20% 0px -65% 0px", threshold: 0 }
    );
    for (const el of sectionEls) observer.observe(el);
    return () => observer.disconnect();
  }, [quickJumpSections, presentSectionIds]);

  const scrollToFirstProduct = () => {
    if (typeof window === "undefined") return;
    const anchor = productListTopRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const headerOffset = 64;
    const stickyBarHeight =
      filterBarRef.current?.getBoundingClientRect().height ?? 0;
    const desiredTop = headerOffset + stickyBarHeight + 8;
    if (rect.top < desiredTop - 4 || rect.top > desiredTop + 120) {
      const targetY = Math.max(0, window.scrollY + rect.top - desiredTop);
      const prefersReduced =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({
        top: targetY,
        behavior: prefersReduced ? "auto" : "smooth",
      });
    }
  };

  const navigateWithFilters = (next: {
    q: string;
    category: string;
    sort: string;
    inStock: boolean;
    mode: StorePricingMode;
    serviceType: StoreServiceFilter;
    minPrice: string;
    maxPrice: string;
  }) => {
    let cleanMin = normalizePriceValue(next.minPrice);
    let cleanMax = normalizePriceValue(next.maxPrice);
    if (cleanMin && cleanMax && Number(cleanMin) > Number(cleanMax)) {
      [cleanMin, cleanMax] = [cleanMax, cleanMin];
      setMinPrice(cleanMin);
      setMaxPrice(cleanMax);
    }

    const hasPositivePrice =
      (cleanMin !== "" && Number(cleanMin) > 0) ||
      (cleanMax !== "" && Number(cleanMax) > 0);
    const effectiveMode: StorePricingMode =
      next.mode === "free" && hasPositivePrice ? "all" : next.mode;
    if (effectiveMode !== next.mode) {
      setMode(effectiveMode);
    }

    lastCommittedQueryRef.current = next.q.trim();
    lastCommittedPriceRef.current = `${cleanMin}|${cleanMax}`;

    const params = new URLSearchParams();
    if (next.q.trim()) params.set("q", next.q.trim());
    if (next.category) params.set("category", next.category);
    if (next.sort && next.sort !== "featured") params.set("sort", next.sort);
    if (next.inStock) params.set("in_stock", "1");
    if (effectiveMode && effectiveMode !== "all") {
      params.set("mode", effectiveMode);
    }
    if (next.serviceType && next.serviceType !== "all") {
      params.set("service", next.serviceType);
    }
    if (effectiveMode !== "free") {
      if (cleanMin) params.set("min_price", cleanMin);
      if (cleanMax) params.set("max_price", cleanMax);
    }

    const qs = params.toString();
    scrollToFirstProduct();
    startTransition(() => {
      router.replace(qs ? `/store?${qs}` : "/store", { scroll: false });
    });
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    lastCommittedQueryRef.current = query.trim();
    navigateWithFilters({
      q: query,
      category,
      sort,
      inStock,
      mode,
      serviceType,
      minPrice,
      maxPrice,
    });
  };

  const handleReset = () => {
    lastCommittedQueryRef.current = "";
    lastCommittedPriceRef.current = "|";
    setQuery("");
    setCategory("");
    setSort("featured");
    setInStock(false);
    setMode("all");
    setServiceType("all");
    setMinPrice("");
    setMaxPrice("");
    scrollToFirstProduct();
    startTransition(() => {
      router.replace("/store", { scroll: false });
    });
  };

  const filterStateRef = useRef({
    category,
    sort,
    inStock,
    mode,
    serviceType,
    minPrice,
    maxPrice,
  });
  useEffect(() => {
    filterStateRef.current = {
      category,
      sort,
      inStock,
      mode,
      serviceType,
      minPrice,
      maxPrice,
    };
  }, [category, sort, inStock, mode, serviceType, minPrice, maxPrice]);

  const navigateRef = useRef(navigateWithFilters);
  useEffect(() => {
    navigateRef.current = navigateWithFilters;
  });

  // Sync external URL query changes (Back/Forward or Reset link) without stealing focus mid-typing
  const prevInitialQueryRef = useRef(initialQuery);
  useEffect(() => {
    if (prevInitialQueryRef.current === initialQuery) return;
    prevInitialQueryRef.current = initialQuery;

    if (
      typeof document !== "undefined" &&
      document.activeElement?.id === "store-search-q"
    ) {
      return;
    }

    const nextQuery = initialQuery;
    lastCommittedQueryRef.current = nextQuery.trim();
    const syncTimer = window.setTimeout(() => {
      if (
        typeof document !== "undefined" &&
        document.activeElement?.id === "store-search-q"
      ) {
        return;
      }
      setQuery(nextQuery);
    }, 0);

    return () => {
      window.clearTimeout(syncTimer);
    };
  }, [initialQuery]);

  // Sync external URL filter changes (Back/Forward, breadcrumb, or Reset link) without remounting
  const prevExternalKeyRef = useRef(
    `${initialCategory}|${initialSort}|${initialInStock}|${initialMode}|${initialServiceType}|${initialMinPrice}|${initialMaxPrice}`
  );
  useEffect(() => {
    const nextExternalKey = `${initialCategory}|${initialSort}|${initialInStock}|${initialMode}|${initialServiceType}|${initialMinPrice}|${initialMaxPrice}`;
    if (prevExternalKeyRef.current === nextExternalKey) return;
    prevExternalKeyRef.current = nextExternalKey;
    lastCommittedPriceRef.current = `${normalizePriceValue(initialMinPrice)}|${normalizePriceValue(initialMaxPrice)}`;
    const syncTimer = window.setTimeout(() => {
      setCategory(initialCategory);
      setSort(initialSort);
      setInStock(initialInStock);
      setMode(initialMode);
      setServiceType(initialServiceType);
      setMinPrice(initialMinPrice);
      setMaxPrice(initialMaxPrice);
    }, 0);
    return () => {
      window.clearTimeout(syncTimer);
    };
  }, [
    initialCategory,
    initialSort,
    initialInStock,
    initialMode,
    initialServiceType,
    initialMinPrice,
    initialMaxPrice,
  ]);

  // Debounce live search input by 150ms (0ms immediate when clearing to empty) for snappy realtime filtering
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed === lastCommittedQueryRef.current) return;

    if (trimmed === "") {
      lastCommittedQueryRef.current = "";
      navigateRef.current({
        q: "",
        ...filterStateRef.current,
      });
      return;
    }

    const timer = window.setTimeout(() => {
      lastCommittedQueryRef.current = trimmed;
      navigateRef.current({
        q: query,
        ...filterStateRef.current,
      });
    }, 150);

    return () => {
      window.clearTimeout(timer);
    };
  }, [query]);

  // Debounce live price inputs by 220ms when editing outside mobile bottom sheet
  useEffect(() => {
    if (mobileFiltersOpen) return;
    const priceKey = `${normalizePriceValue(minPrice)}|${normalizePriceValue(maxPrice)}`;
    if (priceKey === lastCommittedPriceRef.current) return;

    const timer = window.setTimeout(() => {
      lastCommittedPriceRef.current = priceKey;
      navigateRef.current({
        q: lastCommittedQueryRef.current,
        ...filterStateRef.current,
        minPrice,
        maxPrice,
      });
    }, 220);

    return () => {
      window.clearTimeout(timer);
    };
  }, [minPrice, maxPrice, mobileFiltersOpen]);

  // Smart "/" keyboard shortcut to focus #store-search-q when not typing inside an editable field
  useEffect(() => {
    const handleSlashShortcut = (e: KeyboardEvent) => {
      if (
        e.key !== "/" ||
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
        return;
      }
      const isEditable = (el: EventTarget | null) => {
        if (!(el instanceof HTMLElement)) return false;
        const tag = el.tagName;
        return (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          el.isContentEditable ||
          Boolean(el.closest('[contenteditable="true"]'))
        );
      };
      if (isEditable(e.target) || isEditable(document.activeElement)) {
        return;
      }
      if (
        document.querySelector(
          'dialog[open], [role="dialog"][aria-modal="true"]'
        )
      ) {
        return;
      }
      const input = searchInputRef.current;
      if (!input) return;
      e.preventDefault();
      input.focus();
      input.select();
    };

    window.addEventListener("keydown", handleSlashShortcut);
    return () => {
      window.removeEventListener("keydown", handleSlashShortcut);
    };
  }, []);

  const cleanMin = normalizePriceValue(minPrice);
  const cleanMax = normalizePriceValue(maxPrice);

  const hasActiveFilters =
    Boolean(query.trim()) ||
    Boolean(category) ||
    sort !== "featured" ||
    inStock ||
    mode !== "all" ||
    serviceType !== "all" ||
    Boolean(cleanMin) ||
    Boolean(cleanMax);

  const activeCategoryName =
    categories.find((c) => c.slug === category)?.name ?? category;

  const activeFilterCount =
    (category ? 1 : 0) +
    (mode !== "all" ? 1 : 0) +
    (serviceType !== "all" ? 1 : 0) +
    (inStock ? 1 : 0) +
    (cleanMin || cleanMax ? 1 : 0);

  useEffect(() => {
    const dialog = mobileDialogRef.current;
    if (!dialog) return;

    if (mobileFiltersOpen) {
      if (!dialog.open && typeof dialog.showModal === "function") {
        dialog.showModal();
      }
    } else if (dialog.open && typeof dialog.close === "function") {
      dialog.close();
    }
  }, [mobileFiltersOpen]);

  const applyAndCloseMobile = (
    next?: Parameters<typeof navigateWithFilters>[0]
  ) => {
    navigateWithFilters(
      next ?? {
        q: query,
        category,
        sort,
        inStock,
        mode,
        serviceType,
        minPrice,
        maxPrice,
      }
    );
    setMobileFiltersOpen(false);
  };

  const renderFilterPanelContent = (isMobileDrawer: boolean) => {
    const idPrefix = isMobileDrawer ? "mobile-store-" : "store-";
    const pillPrefix = `${instanceId}-${idPrefix}`;

    const commitDesktopOnly = (
      next: Parameters<typeof navigateWithFilters>[0]
    ) => {
      if (!isMobileDrawer) {
        navigateWithFilters(next);
      }
    };

    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-800">
            <SlidersHorizontal
              className="h-3.5 w-3.5 text-[var(--accent-text)]"
              aria-hidden="true"
            />
            <span>Bộ lọc tìm kiếm</span>
          </div>
          <button
            type="button"
            onClick={() => {
              handleReset();
              if (isMobileDrawer) setMobileFiltersOpen(false);
            }}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-slate-500 transition-colors hover:text-slate-900"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Đặt lại</span>
          </button>
        </div>

        {/* Mobile Sort selector inside drawer so sticky mobile top bar stays ultra-compact */}
        {isMobileDrawer && (
          <div className="space-y-2 border-b border-slate-200 pb-4">
            <label
              htmlFor={`${idPrefix}sort`}
              className="block text-xs font-semibold text-slate-800"
            >
              Sắp xếp theo
            </label>
            <select
              id={`${idPrefix}sort`}
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="vault-surface h-10 w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 text-xs font-medium text-[var(--text-primary)]"
            >
              <option value="featured">Nổi bật</option>
              <option value="newest">Mới nhất</option>
              <option value="best_selling">Bán chạy</option>
              <option value="price_asc">Giá tăng dần</option>
              <option value="price_desc">Giá giảm dần</option>
            </select>
          </div>
        )}

        {/* Game Categories vertical list (hidden when only 1 game category exists) */}
        {categories.length > 1 && (
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <Gamepad2
              className="h-3.5 w-3.5 text-[var(--accent-text)]"
              aria-hidden="true"
            />
            <span>Tựa game</span>
          </p>
          <div className="space-y-1">
            <button
              type="button"
              aria-pressed={category === ""}
              onClick={() => {
                setCategory("");
                commitDesktopOnly({
                  q: query,
                  category: "",
                  sort,
                  inStock,
                  mode,
                  serviceType,
                  minPrice,
                  maxPrice,
                });
              }}
              className={`relative flex min-h-10 w-full items-center justify-between overflow-hidden rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                category === ""
                  ? "text-white"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"
              }`}
            >
              {category === "" && (
                <GlidingPillIndicator
                  layoutId={`${pillPrefix}category-pill`}
                  className="pointer-events-none absolute inset-0 rounded-lg bg-[var(--accent-solid)] shadow-xs"
                />
              )}
              <span className="relative z-10">Tất cả tựa game</span>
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
                    commitDesktopOnly({
                      q: query,
                      category: cat.slug,
                      sort,
                      inStock,
                      mode,
                      serviceType,
                      minPrice,
                      maxPrice,
                    });
                  }}
                  className={`relative flex min-h-10 w-full items-center justify-between overflow-hidden rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                    isSelected
                      ? "text-white"
                      : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                  }`}
                >
                  {isSelected && (
                    <GlidingPillIndicator
                      layoutId={`${pillPrefix}category-pill`}
                      className="pointer-events-none absolute inset-0 rounded-lg bg-[var(--accent-solid)] shadow-xs"
                    />
                  )}
                  <span className="relative z-10 line-clamp-2 leading-snug">
                    {cat.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        )}

        {/* Quick-Jump to Sections (scrolls smoothly without hiding other products) */}
        <div className="space-y-2 border-t border-slate-200 pt-4">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <Compass
              className="h-3.5 w-3.5 text-[var(--accent-text)]"
              aria-hidden="true"
            />
            <span>Tìm nhanh theo mục</span>
          </p>
          <div
            role="group"
            aria-label="Tìm nhanh theo mục"
            className="grid grid-cols-1 gap-1.5"
          >
            {quickJumpSections.map((section) => {
              const isSelected = activeSectionId === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  aria-current={isSelected ? "location" : undefined}
                  onClick={() => {
                    if (isMobileDrawer) setMobileFiltersOpen(false);
                    window.setTimeout(() => {
                      handleQuickJumpSection(section.id);
                    }, isMobileDrawer ? 80 : 0);
                  }}
                  className={`relative flex min-h-10 w-full items-center justify-between overflow-hidden rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                    isSelected
                      ? "border-transparent text-white"
                      : "vault-surface border-slate-200 bg-[var(--bg-primary)] text-slate-600 hover:border-slate-200 hover:text-slate-900"
                  }`}
                >
                  {isSelected && (
                    <GlidingPillIndicator
                      layoutId={`${pillPrefix}section-pill`}
                      className="pointer-events-none absolute inset-0 rounded-lg bg-[var(--accent-solid)] shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{section.quickLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Fulfillment Mode */}
        <div className="space-y-2 border-t border-slate-200 pt-4">
          <p className="text-xs font-semibold text-slate-800">
            Hình thức giao hàng
          </p>
          <div
            role="group"
            aria-label="Hình thức giao hàng"
            className="flex flex-col gap-1.5"
          >
            {MODE_OPTIONS.map((option) => {
              const isSelected =
                mode === option.value ||
                (option.value === "manual" && mode === "service");
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    const nextMin = option.value === "free" ? "" : minPrice;
                    const nextMax = option.value === "free" ? "" : maxPrice;
                    setMode(option.value);
                    if (option.value === "free") {
                      setMinPrice("");
                      setMaxPrice("");
                    }
                    commitDesktopOnly({
                      q: query,
                      category,
                      sort,
                      inStock,
                      mode: option.value,
                      serviceType,
                      minPrice: nextMin,
                      maxPrice: nextMax,
                    });
                  }}
                  className={`relative flex min-h-10 w-full items-center justify-between overflow-hidden rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                    isSelected
                      ? "border-transparent text-white"
                      : "vault-surface border-slate-200 bg-[var(--bg-primary)] text-slate-600 hover:border-slate-200 hover:text-slate-900"
                  }`}
                >
                  {isSelected && (
                    <GlidingPillIndicator
                      layoutId={`${pillPrefix}mode-pill`}
                      className="pointer-events-none absolute inset-0 rounded-lg bg-[var(--accent-solid)] shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{option.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Price range & quick presets */}
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <p className="text-xs font-semibold text-slate-800">
            Khoảng giá (VND)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {PRICE_PRESETS.map((preset) => {
              const isSelected =
                cleanMin === preset.min && cleanMax === preset.max;
              return (
                <button
                  key={preset.label}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    const nextMin = isSelected ? "" : preset.min;
                    const nextMax = isSelected ? "" : preset.max;
                    const nextMode: StorePricingMode =
                      (nextMin || nextMax) && mode === "free" ? "all" : mode;
                    setMinPrice(nextMin);
                    setMaxPrice(nextMax);
                    if (nextMode !== mode) {
                      setMode(nextMode);
                    }
                    commitDesktopOnly({
                      q: query,
                      category,
                      sort,
                      inStock,
                      mode: nextMode,
                      serviceType,
                      minPrice: nextMin,
                      maxPrice: nextMax,
                    });
                  }}
                  className={`min-h-9 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    isSelected
                      ? "border-[var(--accent-solid)] bg-[var(--accent-solid)] text-white shadow-xs"
                      : "border-slate-200 bg-[var(--bg-primary)] text-slate-600 hover:border-[#1447E6]/40 hover:text-slate-900"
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
                htmlFor={`${idPrefix}min-price`}
                className="mb-1 block text-[11px] font-medium text-slate-500"
              >
                Giá từ (₫)
              </label>
              <input
                id={`${idPrefix}min-price`}
                name={isMobileDrawer ? undefined : "min_price"}
                type="number"
                min={0}
                step={1000}
                inputMode="numeric"
                value={minPrice}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setMinPrice(nextVal);
                  const cleanVal = normalizePriceValue(nextVal);
                  if (mode === "free" && cleanVal !== "" && Number(cleanVal) > 0) {
                    setMode("all");
                  }
                }}
                placeholder="0"
                className="vault-surface w-full rounded-lg border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-2 font-mono text-xs text-[var(--text-primary)] tabular-nums placeholder:text-slate-500"
              />
            </div>

            <div>
              <label
                htmlFor={`${idPrefix}max-price`}
                className="mb-1 block text-[11px] font-medium text-slate-500"
              >
                Đến (₫)
              </label>
              <input
                id={`${idPrefix}max-price`}
                name={isMobileDrawer ? undefined : "max_price"}
                type="number"
                min={0}
                step={1000}
                inputMode="numeric"
                value={maxPrice}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setMaxPrice(nextVal);
                  const cleanVal = normalizePriceValue(nextVal);
                  if (mode === "free" && cleanVal !== "" && Number(cleanVal) > 0) {
                    setMode("all");
                  }
                }}
                placeholder="Tối đa"
                className="vault-surface w-full rounded-lg border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-2 font-mono text-xs text-[var(--text-primary)] tabular-nums placeholder:text-slate-500"
              />
            </div>
          </div>
        </div>

        {/* Stock & Submit */}
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <label className="flex min-h-10 cursor-pointer items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={inStock}
              onChange={(e) => {
                const nextInStock = e.target.checked;
                setInStock(nextInStock);
                commitDesktopOnly({
                  q: query,
                  category,
                  sort,
                  inStock: nextInStock,
                  mode,
                  serviceType,
                  minPrice,
                  maxPrice,
                });
              }}
              className="h-4 w-4 rounded border-slate-200 bg-[var(--bg-primary)] accent-[var(--accent-primary)]"
            />
            <span>Chỉ hiển thị sản phẩm còn hàng</span>
          </label>

          {!isMobileDrawer && (
            <button
              type="submit"
              className={`inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-solid)] px-4 text-xs font-semibold text-white transition hover:opacity-95 ${
                isPending ? "opacity-80" : ""
              }`}
            >
              {isPending ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Lọc</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <form
      onSubmit={handleSubmit}
      aria-label="Bộ lọc sản phẩm"
      aria-busy={isPending}
      className="min-h-[620px] space-y-4 sm:space-y-5"
    >
      {/* Mobile Bottom-Sheet Filter Dialog (native focus-trap + Esc + multi-select before apply) */}
      {mobileFiltersOpen && (
        <dialog
          ref={mobileDialogRef}
          aria-modal="true"
          aria-label="Bộ lọc sản phẩm di động"
          onClose={() => setMobileFiltersOpen(false)}
          onPointerDown={(e) => {
            mobileBackdropDownRef.current =
              e.target === mobileDialogRef.current;
          }}
          onClick={(e) => {
            if (
              e.target === mobileDialogRef.current &&
              mobileBackdropDownRef.current
            ) {
              setMobileFiltersOpen(false);
            }
            mobileBackdropDownRef.current = false;
          }}
          className="fixed inset-x-0 bottom-0 top-auto m-0 w-full max-w-none rounded-t-3xl border-t border-slate-200 bg-[var(--bg-secondary)] p-0 text-[var(--text-primary)] shadow-2xl md:hidden"
        >
          <div className="flex max-h-[85dvh] flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <span className="text-sm font-bold text-slate-900">
                Bộ lọc cửa hàng
              </span>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                aria-label="Đóng bộ lọc"
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100/80 hover:text-slate-900"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="scroll-panel flex-1 overflow-y-auto px-5 py-4">
              {renderFilterPanelContent(true)}
            </div>

            <div className="grid grid-cols-2 gap-3 border-t border-slate-200 bg-[var(--bg-primary)]/90 px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => {
                  handleReset();
                  setMobileFiltersOpen(false);
                }}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-4 text-xs font-semibold text-slate-800"
              >
                Đặt lại
              </button>
              <button
                type="button"
                onClick={() => applyAndCloseMobile()}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-4 text-xs font-semibold text-white transition hover:opacity-95"
              >
                {isPending && (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                )}
                <span>Xem kết quả</span>
              </button>
            </div>
          </div>
        </dialog>
      )}

      {/* Top Search & Filter Bar — Mobile (<640px) keeps ONLY a compact 52px sticky Search+Filter row; sm+ keeps compact unified sticky bar */}
      <search
        aria-label="Thanh lọc danh mục và giá"
        data-testid="store-top-filter-bar"
        className="space-y-2 sm:sticky sm:top-16 sm:z-30 sm:rounded-2xl sm:border sm:border-[var(--border-subtle,rgba(255,255,255,0.08))] sm:bg-[var(--bg-secondary)]/95 sm:p-3.5 sm:shadow-sm sm:backdrop-blur-md"
      >
        {/* Tier 1: Sticky 1-row Search + Mobile Filter Trigger (desktop includes Sort) */}
        <div
          ref={(el) => {
            filterBarRef.current = el;
          }}
          className="vault-card sticky top-[52px] z-30 flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle,rgba(255,255,255,0.08))] bg-[var(--bg-secondary)]/95 p-1.5 shadow-sm backdrop-blur-md sm:static sm:gap-2.5 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none sm:backdrop-blur-none"
        >
          {isPending && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-0.5 animate-pulse rounded-t-xl bg-[var(--accent-primary)] md:rounded-t-2xl"
            />
          )}
            <div className="relative min-w-0 flex-1">
              <label htmlFor="store-search-q" className="visually-hidden">
                Tìm kiếm sản phẩm
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-slate-500 sm:left-3"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                id="store-search-q"
                name="q"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm gói cày, trái, Robux (không dấu được)..."
                className={`vault-surface h-9.5 w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] sm:h-10 ${
                  query.length > 0 ? "pr-8 sm:pr-9" : "pr-2.5 sm:pr-9"
                } pl-8.5 text-xs text-[var(--text-primary)] placeholder:text-slate-500 sm:pl-9 sm:text-sm [&::-webkit-search-cancel-button]:hidden`}
              />
              {query.length > 0 ? (
                <button
                  type="button"
                  aria-label="Xóa từ khóa tìm kiếm"
                  onClick={() => {
                    lastCommittedQueryRef.current = "";
                    setQuery("");
                    navigateWithFilters({
                      q: "",
                      category,
                      sort,
                      inStock,
                      mode,
                      serviceType,
                      minPrice,
                      maxPrice,
                    });
                  }}
                  className="absolute top-1/2 right-1.5 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100/80 hover:text-slate-900"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : (
                <kbd
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-slate-200 bg-[var(--surface-inset,var(--bg-secondary))] px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-500 sm:inline-block"
                >
                  /
                </kbd>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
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
                    serviceType,
                    minPrice,
                    maxPrice,
                  });
                }}
                className="vault-surface hidden h-10 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 text-xs leading-normal font-medium text-[var(--text-primary)] md:block"
              >
                <option value="featured">Nổi bật</option>
                <option value="newest">Mới nhất</option>
                <option value="best_selling">Bán chạy</option>
                <option value="price_asc">Giá tăng</option>
                <option value="price_desc">Giá giảm</option>
              </select>

              {typeof totalCount === "number" && (
                <span className="hidden shrink-0 whitespace-nowrap rounded-lg border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-2 text-xs text-slate-600 tabular-nums lg:inline-flex lg:items-center lg:gap-1">
                  <strong className="font-semibold text-[var(--text-primary)]">
                    {totalCount}
                  </strong>
                  <span>SP</span>
                </span>
              )}

              <button
                type="button"
                onClick={() => setMobileFiltersOpen((prev) => !prev)}
                aria-expanded={mobileFiltersOpen}
                className="vault-surface inline-flex h-9.5 shrink-0 whitespace-nowrap items-center gap-1 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-2.5 text-xs font-semibold text-slate-800 transition-colors hover:border-[#1447E6] md:hidden"
              >
                <SlidersHorizontal
                  className="h-3.5 w-3.5 text-[var(--accent-text)]"
                  aria-hidden="true"
                />
                <span>Lọc</span>
                {activeFilterCount > 0 && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent-solid)] px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                    {activeFilterCount}
                  </span>
                )}
                {mobileFiltersOpen ? (
                  <ChevronUp
                    className="h-3.5 w-3.5 text-slate-500"
                    aria-hidden="true"
                  />
                ) : (
                  <ChevronDown
                    className="h-3.5 w-3.5 text-slate-500"
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>
        </div>

        <div className="space-y-1.5 sm:space-y-2.5">
          {/* Tier 2: Tìm nhanh theo mục (non-sticky on mobile to save viewport height; part of sticky bar on md+) */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5 md:border-t md:border-slate-200/80 md:pt-2 dark:md:border-[#243047]">
            <div
              role="navigation"
              aria-label="Tìm nhanh theo mục"
              data-testid="store-bf-quick-chips"
              className="flex w-full items-center gap-1.5 md:w-auto"
            >
              <span className="hidden shrink-0 items-center gap-1 text-[11px] font-semibold text-slate-500 sm:inline-flex">
                <Compass
                  className="h-3.5 w-3.5 text-[var(--accent-text)]"
                  aria-hidden="true"
                />
                <span>Tìm nhanh:</span>
              </span>
              <div
                className={`grid w-full gap-1 rounded-lg border border-slate-200 bg-[var(--bg-primary)] p-0.5 dark:border-[#272D3D] sm:rounded-xl sm:p-1 md:inline-flex md:w-auto md:items-center ${
                  quickJumpSections.length === 4 ? "grid-cols-4" : "grid-cols-3"
                }`}
              >
                {quickJumpSections.map((section) => {
                  const isSelected = activeSectionId === section.id;
                  return (
                    <button
                      key={section.id}
                      type="button"
                      aria-current={isSelected ? "location" : undefined}
                      onClick={() => handleQuickJumpSection(section.id)}
                      className={`inline-flex min-h-8 items-center justify-center whitespace-nowrap rounded-lg border px-2 text-[10.5px] font-semibold transition-colors sm:px-3.5 sm:text-xs ${
                        isSelected
                          ? "border-blue-300 bg-blue-50 text-[var(--accent-primary)] shadow-2xs dark:border-blue-500/45 dark:bg-blue-500/15 dark:text-blue-300"
                          : "border-transparent text-slate-600 hover:bg-[var(--bg-secondary)] hover:text-[var(--accent-primary)] dark:text-slate-300"
                      }`}
                    >
                      <span className="truncate sm:hidden">{section.shortLabel}</span>
                      <span className="hidden truncate sm:inline">
                        {section.quickLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Desktop Price Presets + In-Stock + Reset grouped neatly on the right */}
            <div className="hidden flex-wrap items-center gap-1.5 md:flex">
              <div
                role="group"
                aria-label="Lọc nhanh theo giá"
                className="inline-flex items-center gap-1"
              >
                {PRICE_PRESETS.map((preset) => {
                  const isSelected =
                    cleanMin === preset.min && cleanMax === preset.max;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        const nextMin = isSelected ? "" : preset.min;
                        const nextMax = isSelected ? "" : preset.max;
                        const nextMode: StorePricingMode =
                          (nextMin || nextMax) && mode === "free" ? "all" : mode;
                        setMinPrice(nextMin);
                        setMaxPrice(nextMax);
                        if (nextMode !== mode) {
                          setMode(nextMode);
                        }
                        navigateWithFilters({
                          q: query,
                          category,
                          sort,
                          inStock,
                          mode: nextMode,
                          serviceType,
                          minPrice: nextMin,
                          maxPrice: nextMax,
                        });
                      }}
                      className={`h-8 whitespace-nowrap rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                        isSelected
                          ? "border-[var(--accent-solid)] bg-[var(--accent-solid)] text-white"
                          : "border-slate-200 bg-[var(--bg-primary)] text-slate-600 hover:border-[#1447E6] hover:text-slate-900"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <span
                aria-hidden="true"
                className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-[#243047]"
              />

              <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-[var(--bg-primary)] px-2.5 text-[11px] font-medium text-slate-700 hover:border-[#1447E6]">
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
                      serviceType,
                      minPrice,
                      maxPrice,
                    });
                  }}
                  className="h-3.5 w-3.5 rounded accent-[var(--accent-primary)]"
                />
                <span>Còn hàng</span>
              </label>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 text-[11px] font-medium text-slate-600 transition hover:border-rose-300 hover:text-rose-700"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Đặt lại</span>
                </button>
              )}
            </div>
          </div>

          {categories.length > 0 && (
            <div
              role="group"
              aria-label="Tựa game"
              className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-200/70 pt-2 pb-0.5 dark:border-[#243047] md:flex-wrap md:overflow-visible md:pb-0"
            >
              <span className="hidden shrink-0 items-center gap-1 pr-1 text-[11px] font-semibold text-slate-500 sm:inline-flex">
                <Gamepad2 className="h-3 w-3 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Tựa game:</span>
              </span>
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
                    serviceType,
                    minPrice,
                    maxPrice,
                  });
                }}
                className={`inline-flex h-7 shrink-0 whitespace-nowrap items-center rounded-full border px-2.5 text-[11px] font-medium transition-colors sm:h-7.5 sm:px-3 ${
                  category === ""
                    ? "border-blue-300 bg-blue-50 font-semibold text-[var(--accent-primary)] dark:border-blue-400/50 dark:bg-blue-500/15"
                    : "border-slate-200 bg-[var(--bg-primary)] text-slate-600 hover:border-blue-300 hover:text-[var(--accent-primary)]"
                }`}
              >
                Tất cả game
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
                        serviceType,
                        minPrice,
                        maxPrice,
                      });
                    }}
                    className={`inline-flex h-7 shrink-0 whitespace-nowrap items-center rounded-full border px-2.5 text-[11px] font-medium transition-colors sm:h-7.5 sm:px-3 ${
                      isSelected
                        ? "border-blue-300 bg-blue-50 font-semibold text-[var(--accent-primary)] dark:border-blue-400/50 dark:bg-blue-500/15"
                        : "border-slate-200 bg-[var(--bg-primary)] text-slate-600 hover:border-blue-300 hover:text-[var(--accent-primary)]"
                    }`}
                  >
                    {cat.name}
                  </button>
                );
              })}
            </div>
          )}

          {hasActiveFilters && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-2.5">
              <span className="text-[11px] text-slate-500">Đang lọc:</span>

              {serviceType !== "all" && (
                <button
                  type="button"
                  onClick={() => {
                    setServiceType("all");
                    navigateWithFilters({
                      q: query,
                      category,
                      sort,
                      inStock,
                      mode,
                      serviceType: "all",
                      minPrice,
                      maxPrice,
                    });
                  }}
                  aria-label="Xóa lọc loại dịch vụ"
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-500/15 px-2.5 py-1 text-[11px] text-emerald-700 transition-colors hover:bg-emerald-500/25"
                >
                  <span>
                    Dịch vụ:{" "}
                    {serviceType === "acc"
                      ? "Bán Acc"
                      : serviceType === "item"
                        ? "Vật phẩm Ingame"
                        : "Cày thuê"}
                  </span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}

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
                      serviceType,
                      minPrice,
                      maxPrice,
                    });
                  }}
                  aria-label="Xóa phân loại"
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-500/15 px-2.5 py-1 text-[11px] text-emerald-700 transition-colors hover:bg-emerald-500/25"
                >
                  <span>
                    Hình thức:{" "}
                    {mode === "auto"
                      ? "Giao tự động"
                      : mode === "manual" || mode === "service"
                        ? "Xử lý thủ công"
                        : mode === "paid"
                          ? "Trả phí"
                          : mode === "free"
                            ? "Miễn phí (0 ₫)"
                            : "Tất cả"}
                  </span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}

              {query.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    lastCommittedQueryRef.current = "";
                    setQuery("");
                    navigateWithFilters({
                      q: "",
                      category,
                      sort,
                      inStock,
                      mode,
                      serviceType,
                      minPrice,
                      maxPrice,
                    });
                  }}
                  aria-label={`Xóa từ khóa ${query.trim()}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-2.5 py-1 text-[11px] text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-primary)]/25"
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
                      serviceType,
                      minPrice,
                      maxPrice,
                    });
                  }}
                  aria-label={`Xóa danh mục ${activeCategoryName}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-2.5 py-1 text-[11px] text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-primary)]/25"
                >
                  <span>Tựa game: {activeCategoryName}</span>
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
                      serviceType,
                      minPrice,
                      maxPrice,
                    });
                  }}
                  aria-label="Xóa tùy chọn sắp xếp"
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-1 text-[11px] text-slate-800 transition-colors hover:border-slate-200"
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
                      serviceType,
                      minPrice,
                      maxPrice,
                    });
                  }}
                  aria-label="Xóa điều kiện còn hàng"
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-500/15 px-2.5 py-1 text-[11px] text-emerald-700 transition-colors hover:bg-emerald-500/25"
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
                      serviceType,
                      minPrice: "",
                      maxPrice: "",
                    });
                  }}
                  aria-label="Xóa khoảng giá"
                  className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] text-[#1447E6] transition-colors hover:bg-blue-50 tabular-nums"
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
      </search>

      {/* Auto-scroll anchor + Full-width Product Grid scrolling cleanly beneath the Sticky Top Filter Bar */}
      {children && (
        <div
          ref={productListTopRef}
          id="store-products-start"
          data-testid="store-products-start"
          className={
            isPending ? "opacity-65 transition-opacity" : "transition-opacity"
          }
        >
          <h2 className="visually-hidden">Danh sách sản phẩm</h2>
          {children}
        </div>
      )}
    </form>
  );
}

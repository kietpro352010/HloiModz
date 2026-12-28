"use client";

import {
  ArrowRight,
  Clock,
  CornerDownLeft,
  Heart,
  HelpCircle,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  Loader2,
  LogIn,
  PackageCheck,
  Search,
  Store,
  Trash2,
  User,
  Wallet,
  Wrench,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { QuickSearchProductItem } from "@/lib/catalog/store-catalog";
import {
  syncRecentlyViewedCatalogBatch,
  syncRecentlyViewedPrices,
  useRecentlyViewed,
  type LiveCatalogBatchItem,
} from "@/lib/store/recently-viewed";
import {
  removeSavedProduct,
  syncSavedProductPrices,
  useSavedProducts,
} from "@/lib/store/wishlist";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";

export interface CommandPaletteDialogProps {
  storeName: string;
  isAuthenticated: boolean;
  isStaff: boolean;
  open: boolean;
  focusSavedOnOpen: boolean;
  openSeq: number;
  onRequestClose: () => void;
}

interface PaletteShortcut {
  id: string;
  label: string;
  description: string;
  href: string;
  icon: LucideIcon;
  keywords: string;
}

const MAX_SEARCH_CACHE_ENTRIES = 50;

function matchOrderCode(raw: string): string | null {
  const candidate = raw.trim().replace(/^#+/, "").toUpperCase();
  return /^HLOI-[A-Z0-9-]{4,36}$/.test(candidate) ? candidate : null;
}

function matchBatchCode(raw: string): string | null {
  const candidate = raw.trim().replace(/^#+/, "").toUpperCase();
  return /^CART-[A-Z0-9-]{4,36}$/.test(candidate) ? candidate : null;
}

function matchDepositCode(raw: string): string | null {
  const candidate = raw.trim().replace(/^#+/, "").toUpperCase();
  return /^(HLM[1-9]\d{8}|[1-9]\d{8}|HLOI[A-Z0-9]{6})$/.test(candidate)
    ? candidate
    : null;
}

function CommandPaletteLocalStoresSync({
  onSavedChange,
  onRecentChange,
}: {
  onSavedChange: (items: ReturnType<typeof useSavedProducts>) => void;
  onRecentChange: (items: ReturnType<typeof useRecentlyViewed>) => void;
}) {
  const saved = useSavedProducts();
  const recent = useRecentlyViewed();

  useEffect(() => {
    onSavedChange(saved);
  }, [saved, onSavedChange]);

  useEffect(() => {
    onRecentChange(recent);
  }, [recent, onRecentChange]);

  return null;
}

export default function CommandPaletteDialog({
  storeName,
  isAuthenticated,
  isStaff,
  open,
  focusSavedOnOpen,
  openSeq,
  onRequestClose,
}: CommandPaletteDialogProps) {
  const router = useRouter();
  const titleId = useId();
  const inputId = useId();
  const listboxId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const searchCacheRef = useRef<Map<string, QuickSearchProductItem[]>>(
    new Map()
  );
  const syncedSlugsRef = useRef<Set<string>>(new Set());
  const handledOpenSeqRef = useRef<number>(open ? openSeq : -1);

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [focusSavedSection, setFocusSavedSection] = useState(focusSavedOnOpen);
  const [savedProducts, setSavedProducts] = useState<
    ReturnType<typeof useSavedProducts>
  >([]);
  const [recentlyViewed, setRecentlyViewed] = useState<
    ReturnType<typeof useRecentlyViewed>
  >([]);
  const [liveState, setLiveState] = useState<{
    query: string;
    items: QuickSearchProductItem[];
    loading: boolean;
  }>({
    query: "",
    items: [],
    loading: false,
  });

  const closeDialog = useCallback(() => {
    syncedSlugsRef.current = new Set();
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
    }
    onRequestClose();
  }, [onRequestClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      syncedSlugsRef.current = new Set();
      const isReopen = handledOpenSeqRef.current !== openSeq;
      handledOpenSeqRef.current = openSeq;
      const resetRaf = isReopen
        ? requestAnimationFrame(() => {
            setFocusSavedSection(focusSavedOnOpen);
            setActiveIndex(-1);
            if (!inputRef.current?.value) {
              setQuery("");
              setLiveState({ query: "", items: [], loading: false });
            }
          })
        : null;
      if (!dialog.open && typeof dialog.showModal === "function") {
        dialog.showModal();
      }
      const focusRaf = requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
      return () => {
        if (resetRaf !== null) cancelAnimationFrame(resetRaf);
        cancelAnimationFrame(focusRaf);
      };
    }

    const closeResetRaf = requestAnimationFrame(() => {
      setQuery("");
      setActiveIndex(-1);
      setLiveState({ query: "", items: [], loading: false });
    });
    if (dialog.open && typeof dialog.close === "function") {
      dialog.close();
    }
    return () => {
      cancelAnimationFrame(closeResetRaf);
    };
  }, [open, focusSavedOnOpen, openSeq]);

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    dialog.setAttribute("closedby", "any");

    const handleFallbackLightDismiss = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) {
        dialog.close();
      }
    };

    if (!("closedBy" in HTMLDialogElement.prototype)) {
      dialog.addEventListener("click", handleFallbackLightDismiss);
    }

    return () => {
      dialog.removeEventListener("click", handleFallbackLightDismiss);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const slugs = Array.from(
      new Set(
        [...savedProducts.map((p) => p.slug), ...recentlyViewed.map((p) => p.slug)]
          .map((s) => s.trim())
          .filter(Boolean)
      )
    ).slice(0, 12);
    if (slugs.length === 0 || typeof fetch !== "function") return;
    const hasUnsyncedSlug = slugs.some(
      (s) => !syncedSlugsRef.current.has(s.toLowerCase())
    );
    if (!hasUnsyncedSlug) return;

    const controller = new AbortController();
    void (async () => {
      try {
        let res = await fetch(
          `/api/catalog/batch?slugs=${encodeURIComponent(slugs.join(","))}`,
          { signal: controller.signal }
        );
        if (res.status === 405) {
          res = await fetch("/api/catalog/batch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ slugs }),
            signal: controller.signal,
          });
        }
        if (!res.ok) return;
        const payload = (await res.json()) as {
          items?: QuickSearchProductItem[];
          products?: QuickSearchProductItem[];
          degraded?: boolean;
        };
        if (payload.degraded) return;
        const list = Array.isArray(payload.items)
          ? payload.items
          : Array.isArray(payload.products)
            ? payload.products
            : null;
        if (!list) return;

        for (const s of slugs) {
          syncedSlugsRef.current.add(s.toLowerCase());
        }

        const visibleSlugsLower = new Set<string>();
        const latestPrices = new Map<string, number>();
        const liveBySlugLower = new Map<string, LiveCatalogBatchItem>();
        for (const entry of list) {
          if (!entry || typeof entry.slug !== "string") continue;
          const lowerSlug = entry.slug.toLowerCase();
          visibleSlugsLower.add(lowerSlug);
          const batchRecord = entry as QuickSearchProductItem & {
            effective_price?: number;
          };
          const isFreeItem =
            entry.product_mode === "free_link" ||
            entry.product_mode === "free_direct";
          const priceVal = isFreeItem
            ? 0
            : typeof batchRecord.effective_price === "number" &&
                Number.isFinite(batchRecord.effective_price)
              ? batchRecord.effective_price
              : resolveEffectiveUnitPriceClient(
                  {
                    price: entry.price,
                    flash_sale_price: entry.flash_sale_price ?? null,
                    flash_sale_ends_at: entry.flash_sale_ends_at ?? null,
                    volume_tiers: [],
                  },
                  1
                ).unitPrice;
          latestPrices.set(entry.slug, priceVal);
          liveBySlugLower.set(lowerSlug, {
            id: entry.id,
            slug: entry.slug,
            name: entry.name,
            price: entry.price,
            effective_price: priceVal,
            product_mode: entry.product_mode ?? null,
            badge_text: entry.badge_text ?? null,
          });
        }

        if (latestPrices.size > 0) {
          syncSavedProductPrices(latestPrices);
        }
        syncRecentlyViewedCatalogBatch(liveBySlugLower, slugs);

        const requestedSavedSlugs = new Set(
          savedProducts.map((p) => p.slug.toLowerCase())
        );
        for (const s of slugs) {
          const lower = s.toLowerCase();
          if (requestedSavedSlugs.has(lower) && !visibleSlugsLower.has(lower)) {
            removeSavedProduct(s);
          }
        }
      } catch {
        // Ignore network/abort errors during background catalog sync
      }
    })();

    return () => {
      controller.abort();
    };
  }, [open, savedProducts, recentlyViewed]);

  const normalizedQuery = query.trim().toLowerCase();

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return;
    }

    const cacheKey = trimmed.toLowerCase();
    const cached = searchCacheRef.current.get(cacheKey);
    if (cached) {
      const rafId = window.requestAnimationFrame(() => {
        setLiveState({ query: cacheKey, items: cached, loading: false });
      });
      return () => {
        window.cancelAnimationFrame(rafId);
      };
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLiveState({ query: cacheKey, items: [], loading: true });
      void fetch(`/api/catalog/search?q=${encodeURIComponent(trimmed)}`, {
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok) return { items: [] as QuickSearchProductItem[] };
          return (await res.json()) as { items?: QuickSearchProductItem[] };
        })
        .then((payload) => {
          const items = Array.isArray(payload.items) ? payload.items : [];
          if (
            searchCacheRef.current.size >= MAX_SEARCH_CACHE_ENTRIES &&
            !searchCacheRef.current.has(cacheKey)
          ) {
            const oldestKey = searchCacheRef.current.keys().next().value;
            if (oldestKey !== undefined) {
              searchCacheRef.current.delete(oldestKey);
            }
          }
          searchCacheRef.current.set(cacheKey, items);
          if (items.length > 0) {
            const latestPrices = new Map<string, number>();
            for (const entry of items) {
              const isFreeItem =
                entry.product_mode === "free_link" ||
                entry.product_mode === "free_direct";
              const priceVal = isFreeItem
                ? 0
                : resolveEffectiveUnitPriceClient(
                    {
                      price: entry.price,
                      flash_sale_price: entry.flash_sale_price ?? null,
                      flash_sale_ends_at: entry.flash_sale_ends_at ?? null,
                      volume_tiers: [],
                    },
                    1
                  ).unitPrice;
              latestPrices.set(entry.slug, priceVal);
            }
            syncSavedProductPrices(latestPrices);
            syncRecentlyViewedPrices(latestPrices);
          }
          setLiveState({ query: cacheKey, items, loading: false });
        })
        .catch(() => {
          setLiveState((prev) =>
            prev.query === cacheKey
              ? { query: cacheKey, items: [], loading: false }
              : prev
          );
        });
    }, 200);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const navigateTo = useCallback(
    (href: string) => {
      closeDialog();
      router.push(href);
    },
    [closeDialog, router]
  );

  const shortcuts: PaletteShortcut[] = useMemo(
    () => [
      {
        id: "store",
        label: "Cửa hàng sản phẩm",
        description: "Duyệt toàn bộ danh mục sản phẩm tự động / thủ công và lọc theo giá, tồn kho",
        href: "/store",
        icon: Store,
        keywords: "cua hang store san pham tu dong thu cong key",
      },
      {
        id: "utilities",
        label: "Tiện ích Roblox & Blox Fruits",
        description:
          "Quét tài khoản Roblox (Avatar, ID, GamePass), tính thuế Robux 30%, quy đổi Gift 22K & Trade 40%",
        href: "/tien-ich",
        icon: Wrench,
        keywords:
          "tien ich roblox quet tai khoan check username id gamepass thue 30% trade 40% level sea",
      },
      {
        id: "deposit",
        label: "Ví & Nạp tiền",
        description:
          "Xem số dư, lịch sử ví & nạp tiền bội số 1.000 ₫ qua VietQR hoặc thẻ cào",
        href: "/deposit",
        icon: Wallet,
        keywords:
          "nap vi vietqr ngan hang ma don tien qr balance lich su giao dich",
      },
      {
        id: "orders",
        label: "Đơn hàng & Sản phẩm đã mua",
        description:
          "Xem lại hóa đơn điện tử, quản lý sản phẩm và tải xuống từ kho đã mua",
        href: "/orders",
        icon: PackageCheck,
        keywords: "don hang orders hoa don san pham license key kho da mua download",
      },
      {
        id: "cart",
        label: "Giỏ hàng",
        description: "Xem giỏ hàng và thanh toán nhiều sản phẩm cùng lúc",
        href: "/cart",
        icon: Store,
        keywords: "gio hang cart checkout thanh toan nhieu san pham",
      },
      ...(isAuthenticated
        ? [
            {
              id: "tickets",
              label: "Chat hỗ trợ trực tiếp",
              description:
                "Nhắn tin trực tiếp với Admin kèm chữ, số mã đơn và hình ảnh",
              href: "/tickets",
              icon: LifeBuoy,
              keywords: "ticket chat ho tro truc tiep loi key anh",
            },
          ]
        : []),
      {
        id: "support",
        label: "Hỗ trợ khách hàng",
        description:
          "Trung tâm hỗ trợ 08:00–23:00, mở Chat hỗ trợ trực tiếp & chính sách",
        href: "/support",
        icon: HelpCircle,
        keywords:
          "ho tro support lien he discord zalo tiktok telegram ticket",
      },
      isAuthenticated
        ? {
            id: "account",
            label: "Tài khoản thành viên",
            description: "Quản lý hồ sơ cá nhân và số dư ví hiện tại",
            href: "/account",
            icon: User,
            keywords: "tai khoan account ho so profile",
          }
        : {
            id: "login",
            label: "Đăng nhập / Đăng ký",
            description: "Truy cập tài khoản để mua key và theo dõi đơn hàng",
            href: "/login",
            icon: LogIn,
            keywords: "dang nhap dang ky login register",
          },
      ...(isStaff
        ? [
            {
              id: "admin",
              label: "Trang quản trị",
              description:
                "Bảng điều khiển sản phẩm, kho key, đơn hàng và giao diện",
              href: "/admin",
              icon: LayoutDashboard,
              keywords: "quan tri admin dashboard cms",
            },
          ]
        : []),
    ],
    [isAuthenticated, isStaff]
  );

  const filteredShortcuts = useMemo(
    () =>
      normalizedQuery
        ? shortcuts.filter(
            (item) =>
              item.label.toLowerCase().includes(normalizedQuery) ||
              item.description.toLowerCase().includes(normalizedQuery) ||
              item.keywords.toLowerCase().includes(normalizedQuery)
          )
        : shortcuts,
    [normalizedQuery, shortcuts]
  );

  const isLiveQueryReady =
    normalizedQuery.length >= 2 && liveState.query === normalizedQuery;
  const visibleLiveProducts = useMemo(
    () => (isLiveQueryReady ? liveState.items : []),
    [isLiveQueryReady, liveState.items]
  );
  const isSearchingLive = isLiveQueryReady && liveState.loading;

  const visibleSavedProducts = useMemo(
    () =>
      normalizedQuery.length === 0
        ? savedProducts.slice(0, focusSavedSection ? 15 : 5)
        : [],
    [focusSavedSection, normalizedQuery.length, savedProducts]
  );

  const visibleRecentlyViewed = useMemo(
    () =>
      normalizedQuery.length === 0 && !focusSavedSection
        ? recentlyViewed.slice(0, 4)
        : [],
    [focusSavedSection, normalizedQuery.length, recentlyViewed]
  );

  const detectedOrderCode = useMemo(() => matchOrderCode(query), [query]);
  const detectedBatchCode = useMemo(() => matchBatchCode(query), [query]);
  const detectedDepositCode = useMemo(() => matchDepositCode(query), [query]);

  const selectableOptions = useMemo(() => {
    const list: Array<{ id: string; href: string }> = [];
    if (detectedOrderCode) {
      list.push({
        id: `${titleId}-opt-order-code`,
        href: `/orders/${encodeURIComponent(detectedOrderCode)}`,
      });
      if (isStaff) {
        list.push({
          id: `${titleId}-opt-admin-order-code`,
          href: `/admin/orders?q=${encodeURIComponent(detectedOrderCode)}`,
        });
      }
    }
    if (detectedBatchCode) {
      list.push({
        id: `${titleId}-opt-batch-code`,
        href: `/orders?q=${encodeURIComponent(detectedBatchCode)}`,
      });
      if (isStaff) {
        list.push({
          id: `${titleId}-opt-admin-batch-code`,
          href: `/admin/orders?q=${encodeURIComponent(detectedBatchCode)}`,
        });
      }
    }
    if (detectedDepositCode) {
      list.push({
        id: `${titleId}-opt-deposit-code`,
        href: "/deposit",
      });
      if (isStaff) {
        list.push({
          id: `${titleId}-opt-admin-deposit-code`,
          href: `/admin/transactions?tab=deposits&search=${encodeURIComponent(detectedDepositCode)}`,
        });
      }
    }
    if (normalizedQuery.length > 0) {
      list.push({
        id: `${titleId}-opt-search`,
        href: `/store?q=${encodeURIComponent(query.trim())}`,
      });
    }
    if (normalizedQuery.length >= 2) {
      for (const item of visibleLiveProducts) {
        list.push({
          id: `${titleId}-opt-live-${item.id}`,
          href: `/store/${encodeURIComponent(item.slug)}`,
        });
      }
    }
    for (const item of visibleSavedProducts) {
      list.push({
        id: `${titleId}-opt-saved-${item.slug}`,
        href: `/store/${encodeURIComponent(item.slug)}`,
      });
    }
    for (const item of visibleRecentlyViewed) {
      list.push({
        id: `${titleId}-opt-recent-${item.slug}`,
        href: `/store/${encodeURIComponent(item.slug)}`,
      });
    }
    for (const item of filteredShortcuts) {
      list.push({
        id: `${titleId}-opt-shortcut-${item.id}`,
        href: item.href,
      });
    }
    return list;
  }, [
    detectedBatchCode,
    detectedDepositCode,
    detectedOrderCode,
    isStaff,
    filteredShortcuts,
    normalizedQuery.length,
    query,
    titleId,
    visibleLiveProducts,
    visibleRecentlyViewed,
    visibleSavedProducts,
  ]);

  const safeActiveIndex =
    activeIndex >= 0 && activeIndex < selectableOptions.length ? activeIndex : -1;
  const activeOption =
    safeActiveIndex >= 0 ? selectableOptions[safeActiveIndex] : undefined;

  useEffect(() => {
    if (!activeOption) return;
    document
      .getElementById(activeOption.id)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeOption]);

  const executeSearchSubmit = useCallback(() => {
    if (activeOption) {
      navigateTo(activeOption.href);
      return;
    }
    const domValue = inputRef.current?.value ?? "";
    const resolvedQuery = (domValue.trim() ? domValue : query).trim();
    if (resolvedQuery) {
      const preferAdminRoute =
        isStaff &&
        typeof window !== "undefined" &&
        window.location.pathname.startsWith("/admin");

      const matchedOrder = matchOrderCode(resolvedQuery);
      if (matchedOrder) {
        navigateTo(
          preferAdminRoute
            ? `/admin/orders?q=${encodeURIComponent(matchedOrder)}`
            : `/orders/${encodeURIComponent(matchedOrder)}`
        );
        return;
      }

      const matchedBatch = matchBatchCode(resolvedQuery);
      if (matchedBatch) {
        navigateTo(
          preferAdminRoute
            ? `/admin/orders?q=${encodeURIComponent(matchedBatch)}`
            : `/orders?q=${encodeURIComponent(matchedBatch)}`
        );
        return;
      }

      const matchedDeposit = matchDepositCode(resolvedQuery);
      if (matchedDeposit) {
        navigateTo(
          preferAdminRoute
            ? `/admin/transactions?tab=deposits&search=${encodeURIComponent(detectedDepositCode ?? matchedDeposit)}`
            : "/deposit"
        );
        return;
      }

      navigateTo(`/store?q=${encodeURIComponent(resolvedQuery)}`);
    } else {
      navigateTo("/store");
    }
  }, [activeOption, detectedDepositCode, isStaff, navigateTo, query]);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    executeSearchSubmit();
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      if (selectableOptions.length === 0) return;
      event.preventDefault();
      setActiveIndex((prev) =>
        prev < selectableOptions.length - 1 ? prev + 1 : 0
      );
      return;
    }

    if (event.key === "ArrowUp") {
      if (selectableOptions.length === 0) return;
      event.preventDefault();
      setActiveIndex((prev) =>
        prev <= 0 ? selectableOptions.length - 1 : prev - 1
      );
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      closeDialog();
      return;
    }

    if (event.key === "Enter") {
      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      executeSearchSubmit();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      data-command-palette="true"
      aria-modal="true"
      aria-labelledby={titleId}
      onClose={() => {
        syncedSlugsRef.current = new Set();
        onRequestClose();
      }}
      className="vault-card m-auto w-[calc(100vw-2rem)] max-w-xl rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-0 text-[var(--text-primary)] shadow-2xl shadow-slate-900/10 backdrop:bg-slate-900/45 backdrop:backdrop-blur-sm"
    >
      {open && (
        <CommandPaletteLocalStoresSync
          onSavedChange={setSavedProducts}
          onRecentChange={setRecentlyViewed}
        />
      )}
      <div className="flex flex-col">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2
            id={titleId}
            className="text-xs font-semibold uppercase tracking-wider text-slate-500"
          >
            Tìm kiếm nhanh · {storeName}
          </h2>
          <button
            type="button"
            onClick={closeDialog}
            aria-label="Đóng hộp thoại tìm kiếm nhanh"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-[var(--bg-primary)] text-slate-600 transition-colors hover:border-slate-200 hover:text-slate-900 sm:h-9 sm:w-9"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="border-b border-slate-200 p-3">
          <label htmlFor={inputId} className="visually-hidden">
            Nhập từ khóa tìm sản phẩm hoặc lối tắt
          </label>
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--accent-primary)]"
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              id={inputId}
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-autocomplete="list"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              suppressHydrationWarning
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setFocusSavedSection(false);
                setActiveIndex(-1);
              }}
              onInput={(e) => {
                setQuery(e.currentTarget.value);
                setFocusSavedSection(false);
                setActiveIndex(-1);
              }}
              onKeyDown={handleInputKeyDown}
              aria-controls={listboxId}
              aria-activedescendant={activeOption?.id}
              placeholder="Tìm sản phẩm, nhập mã đơn #HLOI-... hoặc chọn lối tắt..."
              className="w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] py-2.5 pr-28 pl-10 text-sm text-[var(--text-primary)] placeholder:text-slate-500"
            />
            {query.length > 0 && (
              <button
                type="button"
                aria-label="Xóa từ khóa tìm kiếm"
                onClick={() => {
                  setQuery("");
                  setActiveIndex(-1);
                  inputRef.current?.focus();
                }}
                className="absolute right-[4.5rem] inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100/80 hover:text-slate-900"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="submit"
              data-testid="command-palette-submit"
              className="absolute right-2 inline-flex min-h-8 items-center gap-1 rounded-lg bg-[var(--accent-primary)]/20 px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-primary)]/35"
            >
              <span>Tìm</span>
              <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        </form>

        <div
          id={listboxId}
          role="listbox"
          aria-label="Gợi ý tìm kiếm nhanh và lối tắt"
          className="scroll-panel max-h-80 space-y-2.5 p-3"
        >
          {detectedOrderCode && (
            <div className="space-y-1.5" role="presentation">
              <button
                id={`${titleId}-opt-order-code`}
                type="button"
                role="option"
                aria-selected={activeOption?.id === `${titleId}-opt-order-code`}
                onClick={() =>
                  navigateTo(`/orders/${encodeURIComponent(detectedOrderCode)}`)
                }
                className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                  activeOption?.id === `${titleId}-opt-order-code`
                    ? "border-emerald-400 bg-emerald-500/20"
                    : "border-emerald-200 bg-emerald-500/10 hover:bg-emerald-500/20"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-700">
                    <PackageCheck className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-mono text-sm font-semibold text-slate-900">
                      Mở hóa đơn {detectedOrderCode}
                    </p>
                    <p className="text-[11px] text-emerald-700/90">
                      Nhảy thẳng đến trang chi tiết đơn hàng &amp; nội dung bàn giao
                    </p>
                  </div>
                </div>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-emerald-700"
                  aria-hidden="true"
                />
              </button>

              {isStaff && (
                <button
                  id={`${titleId}-opt-admin-order-code`}
                  type="button"
                  role="option"
                  aria-selected={
                    activeOption?.id === `${titleId}-opt-admin-order-code`
                  }
                  onClick={() =>
                    navigateTo(
                      `/admin/orders?q=${encodeURIComponent(detectedOrderCode)}`
                    )
                  }
                  className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-left transition-colors ${
                    activeOption?.id === `${titleId}-opt-admin-order-code`
                      ? "border-cyan-400 bg-cyan-500/20"
                      : "border-sky-200 bg-cyan-500/10 hover:bg-cyan-500/20"
                  }`}
                >
                  <span className="truncate font-mono text-xs font-semibold text-sky-700">
                    Tra cứu {detectedOrderCode} trong Quản trị Đơn hàng
                  </span>
                  <ArrowRight
                    className="h-3.5 w-3.5 shrink-0 text-sky-700"
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>
          )}

          {detectedBatchCode && (
            <div className="space-y-1.5" role="presentation">
              <button
                id={`${titleId}-opt-batch-code`}
                type="button"
                role="option"
                aria-selected={activeOption?.id === `${titleId}-opt-batch-code`}
                onClick={() =>
                  navigateTo(`/orders?q=${encodeURIComponent(detectedBatchCode)}`)
                }
                className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                  activeOption?.id === `${titleId}-opt-batch-code`
                    ? "border-emerald-400 bg-emerald-500/20"
                    : "border-emerald-200 bg-emerald-500/10 hover:bg-emerald-500/20"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-700">
                    <PackageCheck className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-mono text-sm font-semibold text-slate-900">
                      Mở lô đơn giỏ hàng {detectedBatchCode}
                    </p>
                    <p className="text-[11px] text-emerald-700/90">
                      Xem toàn bộ các đơn hàng thuộc lô thanh toán giỏ hàng này
                    </p>
                  </div>
                </div>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-emerald-700"
                  aria-hidden="true"
                />
              </button>

              {isStaff && (
                <button
                  id={`${titleId}-opt-admin-batch-code`}
                  type="button"
                  role="option"
                  aria-selected={
                    activeOption?.id === `${titleId}-opt-admin-batch-code`
                  }
                  onClick={() =>
                    navigateTo(
                      `/admin/orders?q=${encodeURIComponent(detectedBatchCode)}`
                    )
                  }
                  className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-left transition-colors ${
                    activeOption?.id === `${titleId}-opt-admin-batch-code`
                      ? "border-cyan-400 bg-cyan-500/20"
                      : "border-sky-200 bg-cyan-500/10 hover:bg-cyan-500/20"
                  }`}
                >
                  <span className="truncate font-mono text-xs font-semibold text-sky-700">
                    Tra cứu lô {detectedBatchCode} trong Quản trị Đơn hàng
                  </span>
                  <ArrowRight
                    className="h-3.5 w-3.5 shrink-0 text-sky-700"
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>
          )}

          {detectedDepositCode && (
            <div className="space-y-1.5" role="presentation">
              <button
                id={`${titleId}-opt-deposit-code`}
                type="button"
                role="option"
                aria-selected={
                  activeOption?.id === `${titleId}-opt-deposit-code`
                }
                onClick={() => navigateTo("/deposit")}
                className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                  activeOption?.id === `${titleId}-opt-deposit-code`
                    ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20"
                    : "border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/10 hover:bg-[var(--accent-primary)]/20"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-primary)]/20 text-[var(--accent-text)]">
                    <Wallet className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-mono text-sm font-semibold text-slate-900">
                      Kiểm tra giao dịch nạp {detectedDepositCode}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      Mở trang Ví &amp; Lịch sử nạp tiền
                    </p>
                  </div>
                </div>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-[var(--accent-text)]"
                  aria-hidden="true"
                />
              </button>

              {isStaff && (
                <button
                  id={`${titleId}-opt-admin-deposit-code`}
                  type="button"
                  role="option"
                  aria-selected={
                    activeOption?.id === `${titleId}-opt-admin-deposit-code`
                  }
                  onClick={() =>
                    navigateTo(
                      `/admin/transactions?tab=deposits&search=${encodeURIComponent(detectedDepositCode)}`
                    )
                  }
                  className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-left transition-colors ${
                    activeOption?.id === `${titleId}-opt-admin-deposit-code`
                      ? "border-cyan-400 bg-cyan-500/20"
                      : "border-sky-200 bg-cyan-500/10 hover:bg-cyan-500/20"
                  }`}
                >
                  <span className="truncate font-mono text-xs font-semibold text-sky-700">
                    Tra cứu mã nạp {detectedDepositCode} trong Quản trị Nạp tiền
                  </span>
                  <ArrowRight
                    className="h-3.5 w-3.5 shrink-0 text-sky-700"
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>
          )}

          {normalizedQuery.length > 0 && (
            <button
              id={`${titleId}-opt-search`}
              type="button"
              role="option"
              aria-selected={activeOption?.id === `${titleId}-opt-search`}
              onClick={() =>
                navigateTo(`/store?q=${encodeURIComponent(query.trim())}`)
              }
              className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                activeOption?.id === `${titleId}-opt-search`
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/25"
                  : "border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/12 hover:bg-[var(--accent-primary)]/20"
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-primary)]/25 text-[var(--accent-text)]">
                  <Search className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    Tìm &ldquo;{query.trim()}&rdquo; trong Cửa hàng
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Nhấn Enter để lọc danh mục sản phẩm
                  </p>
                </div>
              </div>
              <ArrowRight
                className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                aria-hidden="true"
              />
            </button>
          )}

          {normalizedQuery.length >= 2 &&
            (isSearchingLive ||
              isLiveQueryReady ||
              visibleLiveProducts.length > 0) && (
              <div role="presentation">
                <div className="flex items-center justify-between px-2 pb-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Sản phẩm gợi ý nhanh
                  </p>
                  {isSearchingLive && (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin text-[var(--accent-primary)]"
                      aria-hidden="true"
                    />
                  )}
                </div>
                {!isSearchingLive &&
                  isLiveQueryReady &&
                  visibleLiveProducts.length === 0 && (
                    <p className="rounded-xl border border-slate-200 bg-[var(--bg-primary)]/70 px-3 py-2.5 text-xs text-slate-500">
                      Không tìm thấy sản phẩm nào khớp với &ldquo;{query.trim()}&rdquo;.
                    </p>
                  )}
                {visibleLiveProducts.length > 0 && (
                  <ul role="presentation" className="space-y-1">
                    {visibleLiveProducts.map((item) => {
                      const isFree =
                        item.product_mode === "free_link" ||
                        item.product_mode === "free_direct";
                      const effectivePrice = isFree
                        ? 0
                        : resolveEffectiveUnitPriceClient(
                            {
                              price: item.price,
                              flash_sale_price: item.flash_sale_price ?? null,
                              flash_sale_ends_at: item.flash_sale_ends_at ?? null,
                              volume_tiers: [],
                            },
                            1
                          ).unitPrice;
                      const optionId = `${titleId}-opt-live-${item.id}`;
                      const isActive = activeOption?.id === optionId;
                      const matchIdx = item.name
                        .toLowerCase()
                        .indexOf(normalizedQuery);
                      const highlightedName =
                        matchIdx >= 0 ? (
                          <>
                            {item.name.slice(0, matchIdx)}
                            <mark className="rounded bg-[var(--accent-primary)]/25 px-0.5 text-slate-900">
                              {item.name.slice(
                                matchIdx,
                                matchIdx + normalizedQuery.length
                              )}
                            </mark>
                            {item.name.slice(matchIdx + normalizedQuery.length)}
                          </>
                        ) : (
                          item.name
                        );
                      return (
                        <li key={item.id} role="presentation">
                          <button
                            id={optionId}
                            type="button"
                            role="option"
                            aria-selected={isActive}
                            onClick={() =>
                              navigateTo(
                                `/store/${encodeURIComponent(item.slug)}`
                              )
                            }
                            className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${
                              isActive
                                ? "border-[var(--accent-primary)]/60 bg-[var(--accent-primary)]/18"
                                : "border-slate-200 bg-[var(--bg-primary)]/70 hover:border-[var(--accent-primary)]/40 hover:bg-[var(--bg-primary)]"
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-[var(--bg-secondary)] text-[var(--accent-primary)]">
                                <KeyRound
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              </span>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  {item.account_code && (
                                    <span className="shrink-0 rounded bg-[#0F172A] px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-white dark:bg-[#1E293B]">
                                      #MS:{item.account_code}
                                    </span>
                                  )}
                                  <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                                    {highlightedName}
                                  </p>
                                </div>
                                <p className="truncate text-[11px] text-slate-500">
                                  {item.operational_status === "maintenance"
                                    ? "Đang bảo trì"
                                    : !item.is_on_sale
                                      ? "Tạm ngưng"
                                      : isFree
                                        ? "Miễn phí"
                                        : item.product_mode === "paid_manual"
                                          ? item.in_stock === false
                                            ? "Tạm hết suất"
                                            : "Duyệt tay"
                                          : item.product_mode === "service"
                                            ? item.in_stock === false
                                              ? "Tạm hết suất"
                                              : "Dịch vụ"
                                            : item.is_fixed_auto
                                              ? item.in_stock === false
                                                ? "Tạm hết suất"
                                                : "Giao tự động 24/7"
                                              : item.available_keys > 0
                                                ? `Còn ${item.available_keys} sản phẩm`
                                                : item.allow_preorder
                                                  ? "Đặt trước"
                                                  : "Tạm hết hàng"}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`shrink-0 font-mono text-xs font-bold tabular-nums ${
                                isFree
                                  ? "text-emerald-700 dark:text-emerald-300"
                                  : "text-[var(--accent-primary)]"
                              }`}
                            >
                              {isFree
                                ? "0 ₫"
                                : `${effectivePrice.toLocaleString("vi-VN")} ₫`}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

          {(visibleSavedProducts.length > 0 ||
            (focusSavedSection && normalizedQuery.length === 0)) && (
            <div role="presentation">
              <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Sản phẩm đã lưu ({savedProducts.length})
              </p>
              {visibleSavedProducts.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-[var(--bg-primary)]/70 px-3 py-3 text-xs text-slate-500">
                  Chưa có sản phẩm nào được lưu. Nhấn biểu tượng trái tim trên thẻ sản phẩm để lưu và theo dõi nhanh.
                </p>
              ) : (
                <ul role="presentation" className="space-y-1">
                  {visibleSavedProducts.map((item) => {
                    const isFree =
                      item.product_mode === "free_link" ||
                      item.product_mode === "free_direct";
                    const optionId = `${titleId}-opt-saved-${item.slug}`;
                    const isActive = activeOption?.id === optionId;
                    return (
                      <li
                        key={item.slug}
                        role="presentation"
                        className={`flex items-center gap-1.5 rounded-xl border pr-1.5 transition-colors ${
                          isActive
                            ? "border-[var(--accent-primary)]/60 bg-[var(--accent-primary)]/18"
                            : "border-slate-200 bg-[var(--bg-primary)]/70"
                        }`}
                      >
                        <button
                          id={optionId}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onClick={() =>
                            navigateTo(
                              `/store/${encodeURIComponent(item.slug)}`
                            )
                          }
                          className="flex min-w-0 flex-1 items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:text-slate-900"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <Heart
                              className="h-3.5 w-3.5 shrink-0 fill-rose-400 text-rose-400"
                              aria-hidden="true"
                            />
                            <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                              {item.name}
                            </span>
                          </div>
                          <span
                            className={`shrink-0 font-mono text-xs font-bold tabular-nums ${
                              isFree
                                ? "text-emerald-700 dark:text-emerald-300"
                                : "text-[var(--accent-text)]"
                            }`}
                          >
                            {isFree
                              ? "Miễn phí"
                              : `${item.price.toLocaleString("vi-VN")} ₫`}
                          </span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Bỏ lưu ${item.name}`}
                          onClick={() => removeSavedProduct(item.slug)}
                          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100/80 hover:text-rose-700 sm:h-8 sm:w-8"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {visibleRecentlyViewed.length > 0 && (
            <div role="presentation">
              <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Vừa xem gần đây
              </p>
              <ul role="presentation" className="space-y-1">
                {visibleRecentlyViewed.map((item) => {
                  const isFree =
                    item.product_mode === "free_link" ||
                    item.product_mode === "free_direct";
                  const optionId = `${titleId}-opt-recent-${item.slug}`;
                  const isActive = activeOption?.id === optionId;
                  return (
                    <li key={`recent-${item.slug}`} role="presentation">
                      <button
                        id={optionId}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onClick={() =>
                          navigateTo(`/store/${encodeURIComponent(item.slug)}`)
                        }
                        className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                          isActive
                            ? "border-[var(--accent-primary)]/60 bg-[var(--accent-primary)]/18"
                            : "border-slate-200 bg-[var(--bg-primary)]/70 hover:border-[var(--accent-primary)]/40 hover:bg-[var(--bg-primary)]"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Clock
                            className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]"
                            aria-hidden="true"
                          />
                          <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                            {item.name}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 font-mono text-xs font-bold tabular-nums ${
                            isFree ? "text-emerald-700 dark:text-emerald-300" : "text-slate-800"
                          }`}
                        >
                          {isFree
                            ? "Miễn phí"
                            : `${item.price.toLocaleString("vi-VN")} ₫`}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div role="presentation">
            <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Lối tắt điều hướng
            </p>
            {filteredShortcuts.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-slate-500">
                Không có lối tắt trùng khớp — nhấn Enter để tìm trực tiếp trong Cửa hàng.
              </p>
            ) : (
              <ul role="presentation" className="space-y-1">
                {filteredShortcuts.map((item) => {
                  const optionId = `${titleId}-opt-shortcut-${item.id}`;
                  const isActive = activeOption?.id === optionId;
                  return (
                    <li key={item.id} role="presentation">
                      <button
                        id={optionId}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onClick={() => navigateTo(item.href)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                          isActive
                            ? "border-[var(--accent-primary)]/60 bg-[var(--accent-primary)]/18"
                            : "border-transparent hover:border-slate-200 hover:bg-[var(--bg-primary)]"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-[var(--bg-primary)] text-[var(--accent-primary)]">
                            <item.icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                              {item.label}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              {item.description}
                            </p>
                          </div>
                        </div>
                        <ArrowRight
                          className="h-3.5 w-3.5 shrink-0 text-slate-500"
                          aria-hidden="true"
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-[var(--bg-primary)]/70 px-4 py-2 text-[11px] text-slate-500">
          <span>↑↓ di chuyển · Enter chọn · Esc đóng</span>
          <span className="font-mono">Ctrl + K</span>
        </div>
      </div>
    </dialog>
  );
}

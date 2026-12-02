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
  useSyncExternalStore,
} from "react";
import type { QuickSearchProductItem } from "@/lib/catalog/store-catalog";
import { useRecentlyViewed } from "@/lib/store/recently-viewed";
import {
  removeSavedProduct,
  useSavedProducts,
} from "@/lib/store/wishlist";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";

interface PaletteAuthSnapshot {
  isAuthenticated: boolean;
  isStaff: boolean;
}

const DEFAULT_PALETTE_AUTH: PaletteAuthSnapshot = {
  isAuthenticated: false,
  isStaff: false,
};

let paletteAuthSnapshot: PaletteAuthSnapshot = DEFAULT_PALETTE_AUTH;
const paletteAuthListeners = new Set<() => void>();

function subscribePaletteAuth(listener: () => void): () => void {
  paletteAuthListeners.add(listener);
  return () => {
    paletteAuthListeners.delete(listener);
  };
}

function getPaletteAuthSnapshot(): PaletteAuthSnapshot {
  return paletteAuthSnapshot;
}

function getPaletteAuthServerSnapshot(): PaletteAuthSnapshot {
  return DEFAULT_PALETTE_AUTH;
}

export function CommandPaletteAuthSync({
  isAuthenticated,
  isStaff,
}: {
  isAuthenticated: boolean;
  isStaff: boolean;
}) {
  useEffect(() => {
    if (
      paletteAuthSnapshot.isAuthenticated === isAuthenticated &&
      paletteAuthSnapshot.isStaff === isStaff
    ) {
      return;
    }
    paletteAuthSnapshot = { isAuthenticated, isStaff };
    for (const listener of paletteAuthListeners) {
      listener();
    }
  }, [isAuthenticated, isStaff]);

  return null;
}

export interface CommandPaletteProps {
  storeName: string;
  isAuthenticated?: boolean;
  isStaff?: boolean;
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

export function CommandPalette({
  storeName,
  isAuthenticated = false,
  isStaff = false,
}: CommandPaletteProps) {
  const router = useRouter();
  const syncedAuth = useSyncExternalStore(
    subscribePaletteAuth,
    getPaletteAuthSnapshot,
    getPaletteAuthServerSnapshot
  );
  const effectiveAuthenticated = isAuthenticated || syncedAuth.isAuthenticated;
  const effectiveStaff = isStaff || syncedAuth.isStaff;

  const titleId = useId();
  const inputId = useId();
  const listboxId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const searchCacheRef = useRef<Map<string, QuickSearchProductItem[]>>(
    new Map()
  );

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const savedProducts = useSavedProducts();
  const recentlyViewed = useRecentlyViewed();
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
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
    }
  }, []);

  const openDialog = useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    setQuery("");
    setActiveIndex(-1);
    setLiveState({ query: "", items: [], loading: false });
    if (!dialog.open) {
      dialog.showModal();
    }
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    // Progressive enhancement for declarative light-dismiss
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
  }, []);

  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        const dialog = dialogRef.current;
        if (dialog?.open) {
          closeDialog();
        } else {
          openDialog();
        }
      }
    };

    const handleCustomOpen = () => {
      openDialog();
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    window.addEventListener("hloi:open-command-palette", handleCustomOpen);
    return () => {
      window.removeEventListener("keydown", handleGlobalKeyDown);
      window.removeEventListener("hloi:open-command-palette", handleCustomOpen);
    };
  }, [openDialog, closeDialog]);

  const normalizedQuery = query.trim().toLowerCase();

  useEffect(() => {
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
      setLiveState((prev) => ({ ...prev, query: cacheKey, loading: true }));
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
          setLiveState({ query: cacheKey, items, loading: false });
        })
        .catch(() => {
          setLiveState((prev) =>
            prev.query === cacheKey ? { ...prev, loading: false } : prev
          );
        });
    }, 200);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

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
        label: "Cửa hàng License Key",
        description: "Duyệt toàn bộ danh mục sản phẩm và lọc theo giá, tồn kho",
        href: "/store",
        icon: Store,
        keywords: "cua hang store san pham key",
      },
      {
        id: "deposit",
        label: "Nạp tiền vào ví",
        description: "Tạo đơn nạp trong Ví & quét mã VietQR ngân hàng kèm mã đơn (08:00–23:00)",
        href: "/deposit",
        icon: Wallet,
        keywords: "nap vi vietqr ngan hang ma don tien qr balance",
      },
      {
        id: "orders",
        label: "Đơn hàng của tôi",
        description: "Xem lại hóa đơn điện tử và danh sách License Key đã mua",
        href: "/orders",
        icon: PackageCheck,
        keywords: "don hang orders hoa don license key",
      },
      {
        id: "cart",
        label: "Giỏ hàng",
        description: "Xem giỏ hàng và thanh toán nhiều sản phẩm cùng lúc",
        href: "/cart",
        icon: Store,
        keywords: "gio hang cart checkout thanh toan nhieu san pham",
      },
      ...(effectiveAuthenticated
        ? [
            {
              id: "library",
              label: "Kho sản phẩm đã mua",
              description: "Truy cập tập trung toàn bộ Key, Tài khoản, Loader & Dịch vụ",
              href: "/library",
              icon: KeyRound,
              keywords: "kho da mua library key tai khoan download dich vu",
            },
            {
              id: "tickets",
              label: "Ticket bảo hành / hỗ trợ",
              description: "Gửi yêu cầu bảo hành key và trao đổi với đội ngũ Admin",
              href: "/tickets",
              icon: LifeBuoy,
              keywords: "ticket bao hanh ho tro loi key warranty",
            },
          ]
        : []),
      {
        id: "support",
        label: "Hỗ trợ khách hàng",
        description: "Trung tâm hỗ trợ 08:00–23:00, gửi Ticket bảo hành & chính sách",
        href: "/support",
        icon: HelpCircle,
        keywords: "ho tro support lien he discord zalo tiktok telegram ticket",
      },
      effectiveAuthenticated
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
      ...(effectiveStaff
        ? [
            {
              id: "admin",
              label: "Trang quản trị",
              description: "Bảng điều khiển sản phẩm, kho key, đơn hàng và giao diện",
              href: "/admin",
              icon: LayoutDashboard,
              keywords: "quan tri admin dashboard cms",
            },
          ]
        : []),
    ],
    [effectiveAuthenticated, effectiveStaff]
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
    () => (normalizedQuery.length === 0 ? savedProducts.slice(0, 5) : []),
    [normalizedQuery.length, savedProducts]
  );

  const visibleRecentlyViewed = useMemo(
    () => (normalizedQuery.length === 0 ? recentlyViewed.slice(0, 4) : []),
    [normalizedQuery.length, recentlyViewed]
  );

  const selectableOptions = useMemo(() => {
    const list: Array<{ id: string; href: string }> = [];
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
      navigateTo(`/store?q=${encodeURIComponent(resolvedQuery)}`);
    } else {
      navigateTo("/store");
    }
  }, [activeOption, navigateTo, query]);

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
      event.preventDefault();
      executeSearchSubmit();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="m-auto w-[calc(100vw-2rem)] max-w-xl rounded-2xl border border-white/15 bg-[var(--bg-secondary)] p-0 text-[var(--text-primary)] shadow-2xl shadow-black/80"
    >
      <div className="flex flex-col">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <h2 id={titleId} className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Tìm kiếm nhanh · {storeName}
          </h2>
          <button
            type="button"
            onClick={closeDialog}
            aria-label="Đóng hộp thoại tìm kiếm nhanh"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[var(--bg-primary)] text-slate-300 transition-colors hover:border-white/25 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="border-b border-white/10 p-3">
          <label htmlFor={inputId} className="visually-hidden">
            Nhập từ khóa tìm License Key hoặc lối tắt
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
              role="searchbox"
              enterKeyHint="search"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(-1);
              }}
              onInput={(e) => {
                setQuery(e.currentTarget.value);
                setActiveIndex(-1);
              }}
              onKeyDown={handleInputKeyDown}
              aria-controls={listboxId}
              aria-activedescendant={activeOption?.id}
              placeholder="Tìm License Key, phần mềm hoặc chọn lối tắt bên dưới..."
              className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] py-2.5 pr-28 pl-10 text-sm text-[var(--text-primary)] placeholder:text-slate-500"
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
                className="absolute right-[4.5rem] inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="submit"
              data-testid="command-palette-submit"
              className="absolute right-2 inline-flex items-center gap-1 rounded-lg bg-[var(--accent-primary)]/20 px-2.5 py-1 text-[11px] font-semibold text-purple-100 transition-colors hover:bg-[var(--accent-primary)]/35"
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
          {normalizedQuery.length > 0 && (
            <button
              id={`${titleId}-opt-search`}
              type="button"
              role="option"
              aria-selected={activeOption?.id === `${titleId}-opt-search`}
              onClick={() => navigateTo(`/store?q=${encodeURIComponent(query.trim())}`)}
              className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                activeOption?.id === `${titleId}-opt-search`
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/25"
                  : "border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/12 hover:bg-[var(--accent-primary)]/20"
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-primary)]/25 text-purple-100">
                  <Search className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">
                    Tìm &ldquo;{query.trim()}&rdquo; trong Cửa hàng
                  </p>
                  <p className="text-[11px] text-slate-300">
                    Nhấn Enter để lọc danh mục License Key
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
            </button>
          )}

          {normalizedQuery.length >= 2 &&
            (isSearchingLive || visibleLiveProducts.length > 0) && (
              <div>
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
                {visibleLiveProducts.length > 0 && (
                  <ul className="space-y-1">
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
                      return (
                        <li key={item.id}>
                          <button
                            id={optionId}
                            type="button"
                            role="option"
                            aria-selected={isActive}
                            onClick={() => navigateTo(`/store/${encodeURIComponent(item.slug)}`)}
                            className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${
                              isActive
                                ? "border-[var(--accent-primary)]/60 bg-[var(--accent-primary)]/18"
                                : "border-white/[0.06] bg-[var(--bg-primary)]/70 hover:border-[var(--accent-primary)]/40 hover:bg-[var(--bg-primary)]"
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[var(--bg-secondary)] text-[var(--accent-primary)]">
                                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                                  {item.name}
                                </p>
                                <p className="truncate text-[11px] text-slate-400">
                                  {item.operational_status === "maintenance"
                                    ? "Đang bảo trì"
                                    : !item.is_on_sale
                                      ? "Tạm ngưng"
                                      : isFree
                                        ? "Miễn phí"
                                        : item.product_mode === "paid_manual"
                                          ? "Duyệt tay"
                                          : item.product_mode === "service"
                                            ? "Dịch vụ"
                                            : item.available_keys > 0
                                              ? `Còn ${item.available_keys} key`
                                              : item.allow_preorder
                                                ? "Đặt trước"
                                                : "Tạm hết hàng"}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`shrink-0 font-mono text-xs font-bold tabular-nums ${
                                isFree ? "text-emerald-300" : "text-[var(--accent-primary)]"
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

          {visibleSavedProducts.length > 0 && (
            <div>
              <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Sản phẩm đã lưu ({savedProducts.length})
              </p>
              <ul className="space-y-1">
                {visibleSavedProducts.map((item) => {
                  const isFree =
                    item.product_mode === "free_link" ||
                    item.product_mode === "free_direct";
                  const optionId = `${titleId}-opt-saved-${item.slug}`;
                  const isActive = activeOption?.id === optionId;
                  return (
                    <li
                      key={item.slug}
                      className={`flex items-center gap-1.5 rounded-xl border pr-1.5 transition-colors ${
                        isActive
                          ? "border-[var(--accent-primary)]/60 bg-[var(--accent-primary)]/18"
                          : "border-white/[0.06] bg-[var(--bg-primary)]/70"
                      }`}
                    >
                      <button
                        id={optionId}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onClick={() => navigateTo(`/store/${encodeURIComponent(item.slug)}`)}
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:text-white"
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
                              ? "text-emerald-300"
                              : "text-[var(--accent-primary)]"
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
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/10 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {visibleRecentlyViewed.length > 0 && (
            <div>
              <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Vừa xem gần đây
              </p>
              <ul className="space-y-1">
                {visibleRecentlyViewed.map((item) => {
                  const isFree =
                    item.product_mode === "free_link" ||
                    item.product_mode === "free_direct";
                  const optionId = `${titleId}-opt-recent-${item.slug}`;
                  const isActive = activeOption?.id === optionId;
                  return (
                    <li key={`recent-${item.slug}`}>
                      <button
                        id={optionId}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onClick={() => navigateTo(`/store/${encodeURIComponent(item.slug)}`)}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                          isActive
                            ? "border-[var(--accent-primary)]/60 bg-[var(--accent-primary)]/18"
                            : "border-white/[0.06] bg-[var(--bg-primary)]/70 hover:border-[var(--accent-primary)]/40 hover:bg-[var(--bg-primary)]"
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
                            isFree ? "text-emerald-300" : "text-zinc-200"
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

          <div>
            <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Lối tắt điều hướng
            </p>
            {filteredShortcuts.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-slate-400">
                Không có lối tắt trùng khớp — nhấn Enter để tìm trực tiếp trong Cửa hàng.
              </p>
            ) : (
              <ul className="space-y-1">
                {filteredShortcuts.map((item) => {
                  const optionId = `${titleId}-opt-shortcut-${item.id}`;
                  const isActive = activeOption?.id === optionId;
                  return (
                    <li key={item.id}>
                      <button
                        id={optionId}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onClick={() => navigateTo(item.href)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                          isActive
                            ? "border-[var(--accent-primary)]/60 bg-[var(--accent-primary)]/18"
                            : "border-transparent hover:border-white/10 hover:bg-[var(--bg-primary)]"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[var(--bg-primary)] text-[var(--accent-primary)]">
                            <item.icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                              {item.label}
                            </p>
                            <p className="truncate text-[11px] text-slate-400">
                              {item.description}
                            </p>
                          </div>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-white/10 bg-[var(--bg-primary)]/70 px-4 py-2 text-[11px] text-slate-400">
          <span>↑↓ di chuyển · Enter chọn · Esc đóng</span>
          <span className="font-mono">Ctrl + K</span>
        </div>
      </div>
    </dialog>
  );
}

"use client";

import {
  Activity,
  ArrowRight,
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
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { QuickSearchProductItem } from "@/lib/catalog/store-catalog";
import {
  removeSavedProduct,
  useSavedProducts,
} from "@/lib/store/wishlist";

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

export function CommandPalette({
  storeName,
  isAuthenticated = false,
  isStaff = false,
}: CommandPaletteProps) {
  const router = useRouter();
  const titleId = useId();
  const inputId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const searchCacheRef = useRef<Map<string, QuickSearchProductItem[]>>(
    new Map()
  );

  const [query, setQuery] = useState("");
  const savedProducts = useSavedProducts();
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

  const navigateTo = (href: string) => {
    closeDialog();
    router.push(href);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = query.trim();
    if (trimmed) {
      navigateTo(`/store?q=${encodeURIComponent(trimmed)}`);
    } else {
      navigateTo("/store");
    }
  };

  const shortcuts: PaletteShortcut[] = [
    {
      id: "store",
      label: "Cửa hàng License Key",
      description: "Duyệt toàn bộ danh mục sản phẩm và lọc theo giá, tồn kho",
      href: "/store",
      icon: Store,
      keywords: "cua hang store san pham key",
    },
    {
      id: "status",
      label: "Trạng thái Mod & Key",
      description: "Theo dõi tình trạng hoạt động, bảo trì và link tải Loader",
      href: "/status",
      icon: Activity,
      keywords: "trang thai status bao tri hoat dong loader download version",
    },
    {
      id: "deposit",
      label: "Nạp tiền vào ví",
      description: "Chuyển khoản VietQR ngân hàng & cổng ZaloPay 24/7",
      href: "/deposit",
      icon: Wallet,
      keywords: "nap vi zalopay vietqr ngan hang tien qr balance",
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
    ...(isAuthenticated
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
      description: "Kênh liên hệ Discord, Zalo, TikTok, Telegram và chính sách",
      href: "/support",
      icon: HelpCircle,
      keywords: "ho tro support lien he discord zalo tiktok telegram",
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
            description: "Bảng điều khiển sản phẩm, kho key, đơn hàng và giao diện",
            href: "/admin",
            icon: LayoutDashboard,
            keywords: "quan tri admin dashboard cms",
          },
        ]
      : []),
  ];

  const filteredShortcuts = normalizedQuery
    ? shortcuts.filter(
        (item) =>
          item.label.toLowerCase().includes(normalizedQuery) ||
          item.description.toLowerCase().includes(normalizedQuery) ||
          item.keywords.toLowerCase().includes(normalizedQuery)
      )
    : shortcuts;

  const isLiveQueryReady =
    normalizedQuery.length >= 2 && liveState.query === normalizedQuery;
  const visibleLiveProducts = isLiveQueryReady ? liveState.items : [];
  const isSearchingLive = isLiveQueryReady && liveState.loading;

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
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm License Key, phần mềm hoặc chọn lối tắt bên dưới..."
              className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] py-2.5 pr-20 pl-10 text-sm text-[var(--text-primary)] placeholder:text-slate-500"
            />
            <button
              type="submit"
              className="absolute right-2 inline-flex items-center gap-1 rounded-lg bg-[var(--accent-primary)]/20 px-2.5 py-1 text-[11px] font-semibold text-purple-100 transition-colors hover:bg-[var(--accent-primary)]/35"
            >
              <span>Tìm</span>
              <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        </form>

        <div className="max-h-80 space-y-2.5 overflow-y-auto p-3">
          {normalizedQuery.length > 0 && (
            <button
              type="button"
              onClick={() => navigateTo(`/store?q=${encodeURIComponent(query.trim())}`)}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/12 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--accent-primary)]/20"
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
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => navigateTo(`/store/${item.slug}`)}
                            className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[var(--bg-primary)]/70 px-3 py-2 text-left transition-colors hover:border-[var(--accent-primary)]/40 hover:bg-[var(--bg-primary)]"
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
                                  {!item.is_on_sale
                                    ? "Tạm ngưng"
                                    : isFree
                                      ? "Miễn phí"
                                      : item.product_mode === "paid_manual"
                                        ? "Duyệt tay"
                                        : item.available_keys > 0
                                          ? `Còn ${item.available_keys} key`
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
                                : `${item.price.toLocaleString("vi-VN")} ₫`}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

          {normalizedQuery.length === 0 && savedProducts.length > 0 && (
            <div>
              <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Sản phẩm đã lưu ({savedProducts.length})
              </p>
              <ul className="space-y-1">
                {savedProducts.slice(0, 5).map((item) => {
                  const isFree =
                    item.product_mode === "free_link" ||
                    item.product_mode === "free_direct";
                  return (
                    <li
                      key={item.slug}
                      className="flex items-center gap-1.5 rounded-xl border border-white/[0.06] bg-[var(--bg-primary)]/70 pr-1.5"
                    >
                      <button
                        type="button"
                        onClick={() => navigateTo(`/store/${item.slug}`)}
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
                {filteredShortcuts.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => navigateTo(item.href)}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-transparent px-3 py-2.5 text-left transition-colors hover:border-white/10 hover:bg-[var(--bg-primary)]"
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
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-white/10 bg-[var(--bg-primary)]/70 px-4 py-2 text-[11px] text-slate-400">
          <span>Enter để tìm · Esc để đóng</span>
          <span className="font-mono">Ctrl + K</span>
        </div>
      </div>
    </dialog>
  );
}

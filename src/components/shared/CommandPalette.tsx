"use client";

import {
  ArrowRight,
  CornerDownLeft,
  HelpCircle,
  LayoutDashboard,
  LogIn,
  PackageCheck,
  Search,
  Store,
  User,
  Wallet,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";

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

  const [query, setQuery] = useState("");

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
      id: "deposit",
      label: "Nạp ví ZaloPay",
      description: "Tạo QR ZaloPay nạp số dư ví tự động 24/7",
      href: "/deposit",
      icon: Wallet,
      keywords: "nap vi zalopay tien qr balance",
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
      id: "support",
      label: "Hỗ trợ khách hàng",
      description: "Kênh liên hệ Discord, Telegram, Email và chính sách",
      href: "/support",
      icon: HelpCircle,
      keywords: "ho tro support lien he discord telegram",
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

  const normalizedQuery = query.trim().toLowerCase();
  const filteredShortcuts = normalizedQuery
    ? shortcuts.filter(
        (item) =>
          item.label.toLowerCase().includes(normalizedQuery) ||
          item.description.toLowerCase().includes(normalizedQuery) ||
          item.keywords.toLowerCase().includes(normalizedQuery)
      )
    : shortcuts;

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

        <div className="max-h-80 overflow-y-auto p-3 space-y-2">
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

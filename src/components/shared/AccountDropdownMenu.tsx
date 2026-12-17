"use client";

import {
  ChevronDown,
  HelpCircle,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  PackageCheck,
  ShoppingCart,
  User,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { subscribeWalletBalanceSync } from "@/lib/events/store-sync";
import { useCartItemCount } from "@/lib/store/cart";

export interface AccountDropdownMenuProps {
  username: string;
  balance?: number | null;
  isStaff?: boolean;
  isSeller?: boolean;
  logoutAction?: () => Promise<void>;
}

const ACCOUNT_MENU_LINKS = [
  { href: "/account", label: "Tài khoản", icon: User },
  { href: "/cart", label: "Giỏ hàng", icon: ShoppingCart },
  { href: "/orders", label: "Đơn hàng", icon: PackageCheck },
  { href: "/deposit", label: "Ví & Nạp tiền", icon: Wallet },
  { href: "/tickets", label: "Chat hỗ trợ", icon: LifeBuoy },
  { href: "/support", label: "Trung tâm hỗ trợ", icon: HelpCircle },
] as const;

export function AccountDropdownMenu({
  username,
  balance = null,
  isStaff = false,
  isSeller = false,
  logoutAction,
}: AccountDropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const [balanceOverride, setBalanceOverride] = useState<{
    propSnapshot: number | null;
    value: number;
  } | null>(null);
  const liveBalance =
    balanceOverride && balanceOverride.propSnapshot === balance
      ? balanceOverride.value
      : balance;
  const menuId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const cartCount = useCartItemCount();

  useEffect(() => {
    return subscribeWalletBalanceSync((detail) => {
      if (typeof detail.balance === "number") {
        setBalanceOverride({ propSnapshot: balance, value: detail.balance });
      }
    });
  }, [balance]);

  function getMenuItems(): HTMLElement[] {
    if (!menuRef.current) return [];
    return Array.from(
      menuRef.current.querySelectorAll<HTMLElement>('[role="menuitem"]')
    );
  }

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }

      if (
        event.key === "ArrowDown" ||
        event.key === "ArrowUp" ||
        event.key === "Home" ||
        event.key === "End"
      ) {
        const items = getMenuItems();
        if (items.length === 0) return;
        event.preventDefault();
        const activeEl = document.activeElement as HTMLElement | null;
        const currentIdx = activeEl ? items.indexOf(activeEl) : -1;

        if (event.key === "Home") {
          items[0]?.focus();
        } else if (event.key === "End") {
          items[items.length - 1]?.focus();
        } else if (event.key === "ArrowDown") {
          const nextIdx =
            currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
          items[nextIdx]?.focus();
        } else if (event.key === "ArrowUp") {
          const prevIdx =
            currentIdx <= 0 ? items.length - 1 : currentIdx - 1;
          items[prevIdx]?.focus();
        }
      }
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [open]);

  function handleTriggerKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      const focusLast = event.key === "ArrowUp";
      setOpen(true);
      window.requestAnimationFrame(() => {
        const items = getMenuItems();
        if (items.length > 0) {
          (focusLast ? items[items.length - 1] : items[0])?.focus();
        }
      });
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        data-testid="account-menu-trigger"
        aria-label={username ? `Menu tài khoản ${username}` : "Menu tài khoản"}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={menuId}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className="inline-flex h-10 w-10 shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] text-xs font-medium text-slate-800 transition-colors hover:border-slate-200 sm:w-auto sm:gap-2 sm:px-3"
      >
        <User className="h-4 w-4 shrink-0 text-[var(--accent-text)] sm:h-3.5 sm:w-3.5" aria-hidden="true" />
        <span className="hidden max-w-[110px] truncate sm:inline lg:max-w-[130px]">
          {username || "Tài khoản"}
        </span>
        {typeof liveBalance === "number" && (
          <span className="hidden rounded-md bg-[var(--accent-primary)]/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent-text)] tabular-nums lg:inline">
            {liveBalance.toLocaleString("vi-VN")} ₫
          </span>
        )}
        <ChevronDown
          className={`hidden h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform sm:inline ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      <div
        ref={menuRef}
        id={menuId}
        role="menu"
        data-testid="account-dropdown-menu"
        hidden={!open}
        className={`absolute right-0 top-full z-50 mt-2 w-60 max-w-[calc(100vw-1.5rem)] origin-top-right rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-2 shadow-2xl ${
          open ? "ket-pop-in block" : "hidden"
        }`}
      >
        <div className="mb-1.5 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-2">
          <p className="truncate font-mono text-xs font-semibold text-slate-900">
            {username || "Tài khoản thành viên"}
          </p>
          {typeof liveBalance === "number" && (
            <Link
              href="/deposit"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="mt-0.5 block font-mono text-[11px] text-[var(--accent-text)] tabular-nums hover:text-slate-900"
            >
              Số dư ví: {liveBalance.toLocaleString("vi-VN")} ₫
            </Link>
          )}
        </div>

        <div className="space-y-0.5">
          {ACCOUNT_MENU_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex min-h-10 items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 hover:text-slate-900"
            >
              <span className="inline-flex items-center gap-2.5">
                <item.icon className="h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
                <span>{item.label}</span>
              </span>
              {item.href === "/cart" && cartCount > 0 && (
                <span className="rounded-full bg-[var(--accent-solid)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
                  {cartCount > 99 ? "99+" : cartCount}
                </span>
              )}
            </Link>
          ))}

          {isStaff && (
            <Link
              href={isSeller ? "/seller" : "/admin"}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-primary)]/15 hover:text-slate-900"
            >
              <LayoutDashboard className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>{isSeller ? "Kênh Seller" : "Trang quản trị"}</span>
            </Link>
          )}
        </div>

        {logoutAction && (
          <form action={logoutAction} className="mt-1.5 border-t border-slate-200 pt-1.5">
            <button
              type="submit"
              role="menuitem"
              className="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-rose-700 transition-colors hover:bg-rose-500/10 hover:text-rose-700"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Đăng xuất</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

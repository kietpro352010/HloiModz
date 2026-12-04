"use client";

import {
  ChevronDown,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  PackageCheck,
  User,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

export interface AccountDropdownMenuProps {
  username: string;
  balance?: number | null;
  isStaff?: boolean;
  logoutAction?: () => Promise<void>;
}

const ACCOUNT_MENU_LINKS = [
  { href: "/account", label: "Tài khoản", icon: User },
  { href: "/orders", label: "Đơn hàng & Key đã mua", icon: PackageCheck },
  { href: "/deposit", label: "Ví & Nạp tiền", icon: Wallet },
  { href: "/tickets", label: "Chat hỗ trợ", icon: LifeBuoy },
] as const;

export function AccountDropdownMenu({
  username,
  balance = null,
  isStaff = false,
  logoutAction,
}: AccountDropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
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

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        data-testid="account-menu-trigger"
        aria-label={username ? `Menu tài khoản ${username}` : "Menu tài khoản"}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={menuId}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex h-10 w-10 shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-[var(--bg-secondary)] text-xs font-medium text-zinc-200 transition-colors hover:border-white/20 sm:w-auto sm:gap-2 sm:px-3"
      >
        <User className="h-4 w-4 shrink-0 text-[var(--accent-text)] sm:h-3.5 sm:w-3.5" aria-hidden="true" />
        <span className="hidden max-w-[120px] truncate sm:inline">
          {username || "Tài khoản"}
        </span>
        {typeof balance === "number" && (
          <span className="hidden rounded-md bg-[var(--accent-primary)]/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent-text)] tabular-nums sm:inline">
            {balance.toLocaleString("vi-VN")} ₫
          </span>
        )}
        <ChevronDown
          className={`hidden h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform sm:inline ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      <div
        id={menuId}
        role="menu"
        data-testid="account-dropdown-menu"
        hidden={!open}
        className={`absolute right-0 top-full z-50 mt-2 w-60 rounded-2xl border border-white/12 bg-[var(--bg-secondary)] p-2 shadow-2xl ${
          open ? "block" : "hidden"
        }`}
      >
        <div className="mb-1.5 rounded-xl border border-white/[0.08] bg-[var(--bg-primary)] px-3 py-2">
          <p className="truncate font-mono text-xs font-semibold text-white">
            {username || "Tài khoản thành viên"}
          </p>
          {typeof balance === "number" && (
            <Link
              href="/deposit"
              onClick={() => setOpen(false)}
              className="mt-0.5 block font-mono text-[11px] text-[var(--accent-text)] tabular-nums hover:text-white"
            >
              Số dư ví: {balance.toLocaleString("vi-VN")} ₫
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
              className="flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              <item.icon className="h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          ))}

          {isStaff && (
            <Link
              href="/admin"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-primary)]/15 hover:text-white"
            >
              <LayoutDashboard className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>Quản trị hệ thống</span>
            </Link>
          )}
        </div>

        {logoutAction && (
          <form action={logoutAction} className="mt-1.5 border-t border-white/10 pt-1.5">
            <button
              type="submit"
              role="menuitem"
              className="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-rose-300 transition-colors hover:bg-rose-500/10 hover:text-rose-200"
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

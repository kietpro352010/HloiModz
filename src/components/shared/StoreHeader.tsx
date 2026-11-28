"use client";

import {
  HelpCircle,
  LayoutDashboard,
  Menu,
  PackageCheck,
  ShieldCheck,
  Store,
  User,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

export interface StoreHeaderProps {
  storeName: string;
  isAuthenticated?: boolean;
  userEmail?: string | null;
  balance?: number | null;
  isStaff?: boolean;
}

const PRIMARY_NAV_LINKS = [
  { href: "/", label: "Trang chủ", icon: ShieldCheck },
  { href: "/store", label: "Cửa hàng", icon: Store },
  { href: "/deposit", label: "Nạp ví", icon: Wallet },
  { href: "/orders", label: "Đơn hàng", icon: PackageCheck },
  { href: "/support", label: "Hỗ trợ", icon: HelpCircle },
] as const;

export function StoreHeader({
  storeName,
  isAuthenticated = false,
  userEmail = null,
  balance = null,
  isStaff = false,
}: StoreHeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[var(--bg-primary)]/85 backdrop-blur-md print:hidden">
      <a
        href="#main-content"
        className="visually-hidden fixed top-3 left-3 z-50 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white shadow-lg"
      >
        Chuyển tới nội dung chính
      </a>

      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="inline-flex min-w-0 items-center gap-2.5 rounded-xl px-1.5 py-1 text-sm font-bold tracking-tight text-[var(--text-primary)] transition-colors hover:text-white"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-primary)]/40 bg-gradient-to-br from-[var(--accent-primary)]/25 to-[var(--accent-secondary)]/20 shadow-inner">
            <ShieldCheck className="h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
          </span>
          <span className="truncate text-base">{storeName}</span>
        </Link>

        <nav aria-label="Điều hướng chính" className="hidden items-center gap-1 md:flex">
          {PRIMARY_NAV_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
            >
              <item.icon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {isStaff && (
            <Link
              href="/admin"
              className="hidden items-center gap-1.5 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-3 py-2 text-xs font-semibold text-purple-200 transition-colors hover:bg-[var(--accent-primary)]/25 sm:inline-flex"
            >
              <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Quản trị</span>
            </Link>
          )}

          {isAuthenticated ? (
            <Link
              href="/account"
              className="inline-flex min-h-9 items-center gap-2 rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-[var(--accent-primary)]/50"
            >
              <User className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
              <span className="hidden max-w-[140px] truncate sm:inline">
                {userEmail || "Tài khoản"}
              </span>
              {typeof balance === "number" && (
                <span className="rounded-lg bg-[var(--accent-primary)]/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-purple-200 tabular-nums">
                  {balance.toLocaleString("vi-VN")} ₫
                </span>
              )}
            </Link>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link
                href="/login"
                className="inline-flex min-h-9 items-center rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-white/25"
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                className="inline-flex min-h-9 items-center rounded-xl bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] px-3.5 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-95"
              >
                Đăng ký
              </Link>
            </div>
          )}

          <button
            type="button"
            aria-expanded={mobileMenuOpen}
            aria-controls="store-mobile-nav"
            aria-label={mobileMenuOpen ? "Đóng menu điều hướng" : "Mở menu điều hướng"}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-white/10 bg-[var(--bg-secondary)] text-slate-200 transition-colors hover:border-white/25 md:hidden"
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav
          id="store-mobile-nav"
          aria-label="Menu di động"
          className="border-t border-white/10 bg-[var(--bg-secondary)] px-4 py-3 md:hidden"
        >
          <ul className="space-y-1">
            {PRIMARY_NAV_LINKS.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-200 transition-colors hover:bg-white/5"
                >
                  <item.icon className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              </li>
            ))}
            {isStaff && (
              <li>
                <Link
                  href="/admin"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-purple-200 transition-colors hover:bg-white/5"
                >
                  <LayoutDashboard className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>Trang quản trị</span>
                </Link>
              </li>
            )}
          </ul>

          {!isAuthenticated && (
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-10 items-center justify-center rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3 py-2 text-xs font-medium text-slate-200"
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-10 items-center justify-center rounded-xl bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] px-3 py-2 text-xs font-semibold text-white"
              >
                Đăng ký
              </Link>
            </div>
          )}
        </nav>
      )}
    </header>
  );
}

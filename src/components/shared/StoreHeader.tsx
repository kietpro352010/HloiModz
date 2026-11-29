"use client";

import {
  Bell,
  HelpCircle,
  LayoutDashboard,
  Menu,
  PackageCheck,
  Search,
  ShieldCheck,
  Store,
  User,
  Wallet,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

export interface StoreHeaderProps {
  storeName: string;
  logoUrl?: string | null;
  customNavLinks?: readonly { label: string; href: string }[];
  isAuthenticated?: boolean;
  userEmail?: string | null;
  balance?: number | null;
  isStaff?: boolean;
  hasGlobalBroadcast?: boolean;
  desktopAuthSlot?: ReactNode;
  mobileAuthSlot?: ReactNode;
}

const PRIMARY_NAV_LINKS = [
  { href: "/", label: "Trang chủ", icon: ShieldCheck },
  { href: "/store", label: "Cửa hàng", icon: Store },
  { href: "/deposit", label: "Nạp ví", icon: Wallet },
  { href: "/orders", label: "Đơn hàng", icon: PackageCheck },
  { href: "/support", label: "Hỗ trợ", icon: HelpCircle },
] as const;

function isExternalNavHref(href: string): boolean {
  try {
    const parsed = new URL(href);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function isSafeLogoUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  if (url.startsWith("/") && !url.startsWith("//")) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function StoreHeader({
  storeName,
  logoUrl = null,
  customNavLinks = [],
  isAuthenticated = false,
  userEmail = null,
  balance = null,
  isStaff = false,
  hasGlobalBroadcast = false,
  desktopAuthSlot,
  mobileAuthSlot,
}: StoreHeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pathname = usePathname();
  const safeLogoUrl = isSafeLogoUrl(logoUrl) ? logoUrl : null;

  const isNavItemActive = (href: string) => {
    if (!pathname) return false;
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  function handleOpenCommandPalette() {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new Event("hloi:open-command-palette"));
  }

  function handleOpenGlobalBroadcast() {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new Event("hloi:open-global-broadcast"));
  }

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[var(--bg-primary)]/85 backdrop-blur-md print:hidden">
      <a
        href="#main-content"
        className="visually-hidden fixed top-3 left-3 z-50 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white shadow-lg"
      >
        Chuyển tới nội dung chính
      </a>

      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2.5 px-4 py-3 sm:gap-3 sm:px-6">
        <Link
          href="/"
          className="inline-flex min-w-0 items-center gap-2.5 rounded-xl px-1.5 py-1 text-sm font-bold tracking-tight text-[var(--text-primary)] transition-colors hover:text-white"
        >
          {safeLogoUrl ? (
            <span className="relative flex h-9 w-9 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-[var(--bg-secondary)]">
              <Image
                src={safeLogoUrl}
                alt={storeName}
                fill
                sizes="36px"
                className="object-cover"
              />
            </span>
          ) : (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-primary)]/40 bg-gradient-to-br from-[var(--accent-primary)]/25 to-[var(--accent-secondary)]/20 shadow-inner">
              <ShieldCheck className="h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
            </span>
          )}
          <span className="truncate text-base">{storeName}</span>
        </Link>

        <nav aria-label="Điều hướng chính" className="hidden items-center gap-1 md:flex">
          {PRIMARY_NAV_LINKS.map((item) => {
            const isActive = isNavItemActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors lg:px-3 ${
                  isActive
                    ? "border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 text-white"
                    : "border-transparent text-slate-300 hover:bg-white/5 hover:text-white"
                }`}
              >
                <item.icon
                  className={`h-3.5 w-3.5 ${isActive ? "text-[var(--accent-primary)]" : "text-slate-400"}`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
          {customNavLinks.map((item, idx) =>
            isExternalNavHref(item.href) ? (
              <a
                key={`${item.href}-${idx}`}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium text-purple-200 transition-colors hover:bg-white/5 hover:text-white lg:px-3"
              >
                <span>{item.label}</span>
              </a>
            ) : (
              <Link
                key={`${item.href}-${idx}`}
                href={item.href}
                className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium text-purple-200 transition-colors hover:bg-white/5 hover:text-white lg:px-3"
              >
                <span>{item.label}</span>
              </Link>
            )
          )}
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleOpenCommandPalette}
            aria-label="Tìm kiếm nhanh (Ctrl+K)"
            className="inline-flex min-h-9 items-center gap-2 rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-[var(--accent-primary)]/50 hover:text-white"
          >
            <Search className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span className="hidden sm:inline">Tìm nhanh...</span>
            <kbd className="hidden rounded border border-white/15 bg-[var(--bg-primary)] px-1.5 py-0.5 font-mono text-[10px] text-slate-400 lg:inline">
              Ctrl K
            </kbd>
          </button>

          {hasGlobalBroadcast && (
            <button
              type="button"
              onClick={handleOpenGlobalBroadcast}
              aria-label="Mở thông báo tổng"
              title="Thông báo"
              className="relative inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-2.5 py-1.5 text-slate-300 transition-colors hover:border-[var(--accent-primary)]/50 hover:text-white"
            >
              <Bell className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
              <span
                aria-hidden="true"
                className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)]"
              />
            </button>
          )}

          {desktopAuthSlot !== undefined ? (
            desktopAuthSlot
          ) : (
            <>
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
            </>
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
            {customNavLinks.map((item, idx) => (
              <li key={`mobile-${item.href}-${idx}`}>
                {isExternalNavHref(item.href) ? (
                  <a
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-purple-200 transition-colors hover:bg-white/5"
                  >
                    <span>{item.label}</span>
                  </a>
                ) : (
                  <Link
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-purple-200 transition-colors hover:bg-white/5"
                  >
                    <span>{item.label}</span>
                  </Link>
                )}
              </li>
            ))}
            {mobileAuthSlot === undefined && isStaff && (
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

          {mobileAuthSlot !== undefined ? (
            <div
              onClick={(e) => {
                if ((e.target as HTMLElement).closest("a")) {
                  setMobileMenuOpen(false);
                }
              }}
            >
              {mobileAuthSlot}
            </div>
          ) : (
            !isAuthenticated && (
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
            )
          )}
        </nav>
      )}
    </header>
  );
}

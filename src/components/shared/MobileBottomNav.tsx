"use client";

import { Home, PackageCheck, Store, User, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const HIDDEN_PREFIXES = [
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/admin",
  "/seller",
] as const;

const MOBILE_TABS = [
  { href: "/", label: "Trang chủ", icon: Home, exact: true },
  { href: "/store", label: "Cửa hàng", icon: Store, exact: false },
  { href: "/orders", label: "Đơn hàng", icon: PackageCheck, exact: false },
  { href: "/deposit", label: "Nạp ví", icon: Wallet, exact: false },
  { href: "/account", label: "Tài khoản", icon: User, exact: false },
] as const;

export function MobileBottomNav() {
  const pathname = usePathname() ?? "";

  // Hide on auth/admin/seller routes and on PDP (/store/[slug]) where StickyMobileBuyBar lives
  const isProductDetailRoute =
    pathname.startsWith("/store/") && pathname !== "/store";
  const isHiddenPrefix = HIDDEN_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  if (isProductDetailRoute || isHiddenPrefix) {
    return null;
  }

  return (
    <nav
      aria-label="Điều hướng nhanh di động"
      data-testid="mobile-bottom-nav"
      className="fixed inset-x-0 bottom-0 z-40 border-t-[1.5px] border-slate-900/75 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-12px_rgba(15,23,42,0.18)] backdrop-blur-md dark:border-t dark:border-[#272D3D] dark:bg-[#111622]/95 dark:shadow-[0_-10px_28px_-12px_rgba(0,0,0,0.65)] lg:hidden print:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {MOBILE_TABS.map((tab) => {
          const isActive = tab.exact
            ? pathname === tab.href
            : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          const Icon = tab.icon;
          return (
            <li key={tab.href} className="min-w-0">
              <Link
                href={tab.href}
                aria-current={isActive ? "page" : undefined}
                className={`relative flex min-h-[3.5rem] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[10px] font-semibold transition-colors ${
                  isActive
                    ? "text-[var(--accent-primary)]"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-3 h-[2.5px] rounded-b-full bg-[var(--accent-primary)]"
                  />
                )}
                <span
                  className={`flex h-6 w-9 items-center justify-center rounded-full transition-colors ${
                    isActive
                      ? "bg-[#1447E6]/12 text-[var(--accent-primary)] dark:bg-[#3B82F6]/20"
                      : ""
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                </span>
                <span className="truncate leading-none">{tab.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

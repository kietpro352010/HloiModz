"use client";

import { useShouldReduceMotion } from "@animate-ui/react/utils/motion";
import {
  Heart,
  HelpCircle,
  Home,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Megaphone,
  Menu,
  PackageCheck,
  Search,
  ShieldCheck,
  ShoppingCart,
  Store,
  User,
  Wallet,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  GlidingPillIndicator,
  MOTION_SPRINGS,
} from "@/components/motion/MotionPrimitives";
import { AccountDropdownMenu } from "@/components/shared/AccountDropdownMenu";
import { usePaletteAuth } from "@/components/shared/CommandPalette";
import { useCartItemCount } from "@/lib/store/cart";
import { useSavedProducts } from "@/lib/store/wishlist";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";

export interface StoreHeaderProps {
  storeName: string;
  logoUrl?: string | null;
  customNavLinks?: readonly { label: string; href: string }[];
  isAuthenticated?: boolean;
  userEmail?: string | null;
  balance?: number | null;
  isStaff?: boolean;
  isSeller?: boolean;
  hasGlobalBroadcast?: boolean;
  notificationSlot?: ReactNode;
  desktopAuthSlot?: ReactNode;
  mobileAuthSlot?: ReactNode;
  logoutAction?: () => Promise<void>;
}

const PRIMARY_NAV_LINKS = [
  { href: "/", label: "Trang chủ", icon: Home, desktopTier: "lg" },
  { href: "/store", label: "Cửa hàng", icon: Store, desktopTier: "lg" },
  { href: "/orders", label: "Đơn hàng", icon: PackageCheck, desktopTier: "lg" },
  { href: "/deposit", label: "Ví", icon: Wallet, desktopTier: "lg" },
  { href: "/support", label: "Hỗ trợ", icon: HelpCircle, desktopTier: "lg" },
  { href: "/account", label: "Tài khoản", icon: User, desktopTier: "lg" },
] as const;

const ACCOUNT_MOBILE_LINKS = [
  { href: "/account", label: "Tài khoản", icon: User },
  { href: "/deposit", label: "Ví & Nạp tiền", icon: Wallet },
  { href: "/orders", label: "Đơn hàng & Key đã mua", icon: PackageCheck },
  { href: "/tickets", label: "Chat hỗ trợ", icon: LifeBuoy },
] as const;

const AUTH_DEDUPED_HREFS = new Set(["/orders", "/deposit", "/account"]);

function isExternalNavHref(href: string): boolean {
  try {
    const parsed = new URL(href);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function isSafeLogoUrl(url: string | null | undefined): url is string {
  return Boolean(url && isSafePublicMediaUrl(url));
}

export function StoreHeader({
  storeName,
  logoUrl = null,
  customNavLinks = [],
  isAuthenticated = false,
  userEmail = null,
  balance = null,
  isStaff = false,
  isSeller = false,
  hasGlobalBroadcast = false,
  notificationSlot,
  desktopAuthSlot,
  mobileAuthSlot,
  logoutAction,
}: StoreHeaderProps) {
  const pathname = usePathname();
  const currentPathKey = pathname ?? "";
  const [openOnPathKey, setOpenOnPathKey] = useState<string | null>(null);
  const mobileMenuOpen =
    openOnPathKey !== null && openOnPathKey === currentPathKey;
  const setMobileMenuOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved =
      typeof next === "function" ? next(mobileMenuOpen) : next;
    setOpenOnPathKey(resolved ? currentPathKey : null);
  };
  const headerRef = useRef<HTMLElement | null>(null);
  const mobileMenuButtonRef = useRef<HTMLButtonElement | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const reduceMotion = useShouldReduceMotion();
  const syncedAuth = usePaletteAuth();

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpenOnPathKey(null);
        mobileMenuButtonRef.current?.focus();
      }
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (
        headerRef.current &&
        event.target instanceof Node &&
        !headerRef.current.contains(event.target)
      ) {
        setOpenOnPathKey(null);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    const updateScrolled = () => {
      const next = window.scrollY > 10;
      setScrolled((prev) => (prev === next ? prev : next));
    };
    updateScrolled();
    window.addEventListener("scroll", updateScrolled, { passive: true });
    return () => {
      window.removeEventListener("scroll", updateScrolled);
    };
  }, []);
  const effectiveAuthenticated = isAuthenticated || syncedAuth.isAuthenticated;
  const mobilePrimaryNavLinks = effectiveAuthenticated
    ? PRIMARY_NAV_LINKS.filter((item) => !AUTH_DEDUPED_HREFS.has(item.href))
    : PRIMARY_NAV_LINKS;
  const cartCount = useCartItemCount();
  const savedProducts = useSavedProducts();
  const savedCount = savedProducts.length;
  const safeLogoUrl = isSafeLogoUrl(logoUrl) ? logoUrl : null;

  const isNavItemActive = (href: string) => {
    if (!pathname) return false;
    if (href === "/") return pathname === "/";
    if (href.includes("?")) return false;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  function handleOpenCommandPalette(section?: "saved") {
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent("hloi:open-command-palette", {
        detail: section ? { section } : undefined,
      })
    );
  }

  function handleOpenGlobalBroadcast() {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new Event("hloi:open-global-broadcast"));
  }

  return (
    <header
      ref={headerRef}
      data-scrolled={scrolled ? "true" : undefined}
      className={`sticky top-0 z-50 border-b transition-[background-color,border-color,box-shadow,backdrop-filter] duration-200 print:hidden ${
        scrolled
          ? "border-[var(--border-specular)] bg-[var(--bg-primary)]/88 shadow-[0_12px_32px_-16px_rgba(0,0,0,0.88),inset_0_-1px_0_0_rgba(255,255,255,0.06)] backdrop-blur-xl"
          : "border-[var(--border-subtle)] bg-[var(--bg-primary)]/95 backdrop-blur-md"
      }`}
    >
      <a
        href="#main-content"
        className="visually-hidden fixed top-3 left-3 z-50 rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-xs font-semibold text-white shadow-lg"
      >
        Chuyển tới nội dung chính
      </a>

      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:gap-5">
          <Link
            href="/"
            className="inline-flex min-h-10 min-w-0 items-center gap-1.5 rounded-lg py-1 text-sm font-bold tracking-tight text-[var(--text-primary)] transition-colors hover:text-white sm:shrink-0 sm:gap-2.5"
          >
            {safeLogoUrl ? (
              <span className="relative flex h-7 w-7 shrink-0 overflow-hidden rounded-lg border border-white/[0.1] bg-[var(--bg-secondary)] sm:h-8 sm:w-8">
                <Image
                  src={safeLogoUrl}
                  alt={storeName}
                  fill
                  sizes="32px"
                  className="object-cover"
                />
              </span>
            ) : (
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/15 sm:h-8 sm:w-8">
                <ShieldCheck className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
              </span>
            )}
            <span className="truncate text-[14px] font-bold sm:max-w-[220px] sm:text-[15px]">
              {storeName}
            </span>
          </Link>

          <nav aria-label="Điều hướng chính" className="hidden items-center gap-0.5 lg:flex xl:gap-1">
            {PRIMARY_NAV_LINKS.map((item) => {
              const isActive = isNavItemActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={`${
                    item.desktopTier === "lg" ? "inline-flex" : "hidden xl:inline-flex"
                  } relative shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors xl:px-3 ${
                    isActive
                      ? "text-white"
                      : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100"
                  }`}
                >
                  {isActive && (
                    <GlidingPillIndicator
                      layoutId="store-desktop-nav"
                      className="absolute inset-0 rounded-lg border border-white/[0.09] bg-white/[0.07] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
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
                  className="hidden shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/[0.04] hover:text-white xl:inline-flex xl:px-3"
                >
                  <span>{item.label}</span>
                </a>
              ) : (
                <Link
                  key={`${item.href}-${idx}`}
                  href={item.href}
                  className="hidden shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/[0.04] hover:text-white xl:inline-flex xl:px-3"
                >
                  <span>{item.label}</span>
                </Link>
              )
            )}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={() => handleOpenCommandPalette()}
            aria-label="Tìm kiếm nhanh (Ctrl+K)"
            className="inline-flex h-10 w-10 shrink-0 whitespace-nowrap items-center justify-center gap-2 rounded-lg border border-white/[0.08] bg-[var(--bg-secondary)] text-xs font-medium text-zinc-400 transition-colors hover:border-white/20 hover:text-zinc-100 sm:w-auto sm:px-2.5"
          >
            <Search className="h-4 w-4 shrink-0 text-zinc-300 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline lg:hidden xl:inline">Tìm nhanh...</span>
            <kbd className="hidden rounded border border-white/10 bg-[var(--bg-primary)] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 xl:inline">
              Ctrl K
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => handleOpenCommandPalette("saved")}
            aria-label={savedCount > 0 ? `Sản phẩm đã lưu (${savedCount})` : "Sản phẩm đã lưu"}
            title="Sản phẩm đã lưu"
            className="relative hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[var(--bg-secondary)] text-zinc-300 transition-colors hover:border-white/20 hover:text-white sm:inline-flex"
          >
            <Heart
              className={`h-4 w-4 ${savedCount > 0 ? "fill-rose-400 text-rose-400" : "text-zinc-300"}`}
              aria-hidden="true"
            />
            {savedCount > 0 && (
              <motion.span
                key={savedCount}
                initial={reduceMotion ? false : { scale: 0.78 }}
                animate={{ scale: 1 }}
                transition={MOTION_SPRINGS.pop}
                className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-bold text-white shadow-[0_2px_8px_rgba(0,0,0,0.5)] ring-1 ring-[var(--bg-primary)] tabular-nums"
              >
                {savedCount > 99 ? "99+" : savedCount}
              </motion.span>
            )}
          </button>

          <Link
            href="/cart"
            aria-label={cartCount > 0 ? `Giỏ hàng (${cartCount} sản phẩm)` : "Giỏ hàng"}
            title="Giỏ hàng"
            className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[var(--bg-secondary)] text-zinc-200 transition-colors hover:border-white/20 hover:text-white"
          >
            <ShoppingCart className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
            {cartCount > 0 && (
              <motion.span
                key={cartCount}
                data-testid="header-cart-count"
                initial={reduceMotion ? false : { scale: 0.78 }}
                animate={{ scale: 1 }}
                transition={MOTION_SPRINGS.pop}
                className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent-solid)] px-1 font-mono text-[10px] font-bold text-white shadow-[0_2px_8px_rgba(0,0,0,0.55)] ring-1 ring-[var(--bg-primary)] tabular-nums"
              >
                {cartCount > 99 ? "99+" : cartCount}
              </motion.span>
            )}
          </Link>

          {hasGlobalBroadcast && (
            <button
              type="button"
              onClick={handleOpenGlobalBroadcast}
              aria-label="Thông báo hằng ngày"
              title="Thông báo hằng ngày"
              className="relative hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[var(--bg-secondary)] text-zinc-300 transition-colors hover:border-white/20 hover:text-white sm:inline-flex"
            >
              <Megaphone className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
              <span
                aria-hidden="true"
                className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)]"
              />
            </button>
          )}

          {notificationSlot}

          {desktopAuthSlot !== undefined ? (
            desktopAuthSlot
          ) : isAuthenticated ? (
            <AccountDropdownMenu
              username={userEmail || "Tài khoản"}
              balance={balance}
              isStaff={isStaff}
              isSeller={isSeller}
              logoutAction={logoutAction}
            />
          ) : (
            <>
              <Link
                href="/login"
                className="inline-flex h-10 w-[85px] shrink-0 whitespace-nowrap items-center justify-center rounded-lg bg-[var(--accent-solid)] px-2.5 text-xs font-semibold text-white transition hover:opacity-90 sm:hidden"
              >
                Đăng nhập
              </Link>
              <div className="hidden shrink-0 items-center gap-2 sm:flex">
                <Link
                  href="/login"
                  className="inline-flex h-10 shrink-0 whitespace-nowrap items-center rounded-lg border border-white/[0.08] bg-[var(--bg-secondary)] px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/20 hover:text-white"
                >
                  Đăng nhập
                </Link>
                <Link
                  href="/register"
                  className="inline-flex h-10 shrink-0 whitespace-nowrap items-center rounded-lg bg-[var(--accent-solid)] px-3.5 text-xs font-semibold text-white transition hover:opacity-90"
                >
                  Đăng ký
                </Link>
              </div>
            </>
          )}

          <button
            ref={mobileMenuButtonRef}
            type="button"
            aria-expanded={mobileMenuOpen}
            aria-controls="store-mobile-nav"
            aria-label={mobileMenuOpen ? "Đóng menu điều hướng" : "Mở menu điều hướng"}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[var(--bg-secondary)] text-zinc-200 transition-colors hover:border-white/20 lg:hidden"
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
          className="scroll-panel relative z-50 max-h-[calc(100dvh-7.25rem)] overflow-y-auto overscroll-contain border-t border-white/[0.08] bg-[var(--bg-secondary)] px-4 py-3 lg:hidden"
        >
          <ul className="space-y-1">
            {hasGlobalBroadcast && (
              <li className="sm:hidden">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleOpenGlobalBroadcast();
                  }}
                  className="flex min-h-11 w-full items-center justify-between gap-2.5 rounded-lg border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/10 px-3 py-2 text-left text-sm font-medium text-zinc-100 transition-colors hover:bg-[var(--accent-primary)]/18"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Megaphone className="h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
                    <span>Thông báo hằng ngày</span>
                  </span>
                  <span className="h-2 w-2 rounded-full bg-[var(--accent-primary)]" aria-hidden="true" />
                </button>
              </li>
            )}
            <li>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleOpenCommandPalette("saved");
                }}
                className="flex min-h-11 w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-zinc-200 transition-colors hover:bg-white/[0.05]"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Heart
                    className={`h-4 w-4 shrink-0 ${
                      savedCount > 0 ? "fill-rose-400 text-rose-400" : "text-[var(--accent-text)]"
                    }`}
                    aria-hidden="true"
                  />
                  <span>Sản phẩm đã lưu</span>
                </span>
                {savedCount > 0 && (
                  <span className="rounded-full bg-rose-500/20 px-2 py-0.5 font-mono text-xs font-semibold text-rose-200 tabular-nums">
                    {savedCount}
                  </span>
                )}
              </button>
            </li>
            {mobilePrimaryNavLinks.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-zinc-200 transition-colors hover:bg-white/[0.05]"
                >
                  <item.icon className="h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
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
                    className="flex min-h-10 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-zinc-200 transition-colors hover:bg-white/[0.05]"
                  >
                    <span>{item.label}</span>
                  </a>
                ) : (
                  <Link
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex min-h-10 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-zinc-200 transition-colors hover:bg-white/[0.05]"
                  >
                    <span>{item.label}</span>
                  </Link>
                )}
              </li>
            ))}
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
          ) : isAuthenticated ? (
            <div className="mt-2 space-y-1 border-t border-white/[0.08] pt-2">
              <div className="flex items-center justify-between rounded-lg bg-[var(--bg-primary)] px-3 py-2 text-xs">
                <span className="truncate font-semibold text-white">
                  {userEmail || "Tài khoản"}
                </span>
                {typeof balance === "number" && (
                  <span className="shrink-0 font-mono font-semibold text-[var(--accent-text)] tabular-nums">
                    {balance.toLocaleString("vi-VN")} ₫
                  </span>
                )}
              </div>
              {ACCOUNT_MOBILE_LINKS.map((item) => (
                <Link
                  key={`mobile-acc-${item.href}`}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-10 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-zinc-200 transition-colors hover:bg-white/[0.05]"
                >
                  <item.icon className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              ))}
              {isStaff && (
                <Link
                  href={isSeller ? "/seller" : "/admin"}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-10 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold text-[var(--accent-text)] transition-colors hover:bg-white/[0.05]"
                >
                  <LayoutDashboard className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>{isSeller ? "Kênh Seller" : "Trang quản trị"}</span>
                </Link>
              )}
              {logoutAction && (
                <form action={logoutAction}>
                  <button
                    type="submit"
                    className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-rose-300 transition-colors hover:bg-rose-500/10"
                  >
                    <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Đăng xuất</span>
                  </button>
                </form>
              )}
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/[0.08] pt-3">
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-10 items-center justify-center rounded-lg border border-white/[0.08] bg-[var(--bg-primary)] px-3 py-2 text-xs font-medium text-zinc-200"
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-10 items-center justify-center rounded-lg bg-[var(--accent-solid)] px-3 py-2 text-xs font-semibold text-white"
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

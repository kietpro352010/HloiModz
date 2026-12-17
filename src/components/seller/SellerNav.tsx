"use client";

import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpRight,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Package,
  ShieldCheck,
  ShoppingBag,
  Store,
  TicketPercent,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import { LiveWalletBalance } from "@/components/shared/LiveWalletBalance";
import { ThemeToggleButton } from "@/components/shared/ThemeToggleButton";
import { cn } from "@/lib/utils/cn";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface SellerNavProps {
  sellerHandle: string;
  walletBalance: number;
  pendingOrdersCount: number;
  isOwnerAdmin?: boolean;
}

export function SellerNav({
  sellerHandle,
  walletBalance,
  pendingOrdersCount,
  isOwnerAdmin = false,
}: SellerNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [optimisticHref, setOptimisticHref] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [prevPathname, setPrevPathname] = useState(pathname);
  const mobileHeaderRef = useRef<HTMLElement | null>(null);

  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    if (mobileMenuOpen) {
      setMobileMenuOpen(false);
    }
  }

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };

    const handlePointerDown = (event: PointerEvent | MouseEvent) => {
      const headerEl = mobileHeaderRef.current;
      if (
        headerEl &&
        event.target instanceof Node &&
        !headerEl.contains(event.target)
      ) {
        setMobileMenuOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [mobileMenuOpen]);

  const rawSellerId = searchParams.get("sellerId")?.trim() ?? "";
  const inspectedSellerId =
    isOwnerAdmin && UUID_REGEX.test(rawSellerId) ? rawSellerId : null;

  const withScope = (href: string): string => {
    if (!inspectedSellerId) return href;
    const sep = href.includes("?") ? "&" : "?";
    return `${href}${sep}sellerId=${encodeURIComponent(inspectedSellerId)}`;
  };

  const effectivePath = isPending && optimisticHref ? optimisticHref : pathname;

  const navItems = [
    {
      baseHref: "/seller",
      href: withScope("/seller"),
      label: "Tổng quan & Thống kê",
      icon: LayoutDashboard,
      badge: 0,
    },
    {
      baseHref: "/seller/orders",
      href: withScope("/seller/orders"),
      label: "Đơn hàng của tôi",
      icon: ShoppingBag,
      badge: inspectedSellerId ? 0 : pendingOrdersCount,
    },
    {
      baseHref: "/seller/products",
      href: withScope("/seller/products"),
      label: "Sản phẩm & Kho hàng",
      icon: Package,
      badge: 0,
    },
    {
      baseHref: "/seller/coupons",
      href: withScope("/seller/coupons"),
      label: "Mã giảm giá",
      icon: TicketPercent,
      badge: 0,
    },
  ];

  const handleNavigate = (
    e: React.MouseEvent<HTMLAnchorElement>,
    baseHref: string,
    href: string
  ) => {
    setMobileMenuOpen(false);
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    if (pathname === baseHref) return;
    e.preventDefault();
    setOptimisticHref(baseHref);
    startTransition(() => {
      router.push(href);
    });
  };

  const renderLinks = () => (
    <nav
      aria-label="Điều hướng Kênh Seller"
      aria-busy={isPending}
      className="flex-1 space-y-1 overflow-y-auto px-3 py-4"
    >
      {navItems.map((item) => {
        const Icon = item.icon;
        const isActive =
          item.baseHref === "/seller"
            ? effectivePath === "/seller"
            : effectivePath === item.baseHref ||
              effectivePath.startsWith(`${item.baseHref}/`);
        const isLoadingTab = isPending && optimisticHref === item.baseHref;

        return (
          <Link
            key={item.baseHref}
            href={item.href}
            onClick={(e) => handleNavigate(e, item.baseHref, item.href)}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex min-h-10 items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-xs font-medium transition-colors",
              isActive
                ? "bg-[#1447E6]/15 text-slate-900 ring-1 ring-inset ring-[#1447E6]/35"
                : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
            )}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              {isLoadingTab ? (
                <Loader2
                  className="h-4 w-4 shrink-0 animate-spin text-[#1447E6]"
                  aria-hidden="true"
                />
              ) : (
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    isActive ? "text-[#1447E6]" : "text-slate-500"
                  )}
                  aria-hidden="true"
                />
              )}
              <span className="truncate">{item.label}</span>
            </span>
            {item.badge > 0 && (
              <span className="inline-flex min-w-5 shrink-0 items-center justify-center rounded-full border border-amber-200 bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-800 tabular-nums">
                {item.badge > 99 ? "99+" : item.badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );

  const renderAccountCard = () => (
    <div className="mx-3 mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
      {inspectedSellerId ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#1447E6]">
              Admin giám sát Seller
            </span>
            <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-[#1447E6]">
              GIÁM SÁT
            </span>
          </div>
          <p className="text-[10px] text-slate-500">
            Đang xem riêng dữ liệu của đối tác này
          </p>
          <Link
            href="/admin/sellers"
            onClick={() => setMobileMenuOpen(false)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1447E6] hover:underline"
          >
            <span>Đổi Seller / Về Trung tâm Seller</span>
            <ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-mono text-xs text-slate-800">
              @{sellerHandle}
            </span>
            <span className="shrink-0 rounded-full border border-[#1447E6]/35 bg-[#1447E6]/15 px-2 py-0.5 font-mono text-[10px] uppercase text-[#1447E6]">
              {isOwnerAdmin ? "ADMIN" : "SELLER"}
            </span>
          </div>
          {!isOwnerAdmin && (
            <div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2 text-[11px]">
              <span className="text-slate-500">Số dư ví</span>
              <LiveWalletBalance
                initialBalance={walletBalance}
                className="font-semibold text-emerald-700"
              />
            </div>
          )}
        </>
      )}
    </div>
  );

  const renderFooter = () => (
    <div className="space-y-2.5 border-t border-slate-200 p-3 text-xs">
      {isOwnerAdmin && (
        <Link
          href="/admin/sellers"
          onClick={() => setMobileMenuOpen(false)}
          className="flex items-center justify-between rounded-lg border border-[#1447E6]/35 bg-[#1447E6]/15 px-3 py-2 font-medium text-[#1447E6] transition-colors hover:bg-slate-100"
        >
          <span className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 text-[#1447E6]" aria-hidden="true" />
            <span>Quản trị Admin</span>
          </span>
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      )}

      {!isOwnerAdmin && (
        <div className="space-y-1.5">
          <Link
            href="/deposit?tab=withdraw"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-500/10 px-3 py-2 font-medium text-emerald-700 transition-colors hover:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300"
          >
            <span className="flex items-center gap-2">
              <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Rút tiền về Ngân hàng</span>
            </span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <Link
            href="/transactions"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-600 transition-colors hover:border-slate-200 hover:text-slate-900"
          >
            <span className="flex items-center gap-2">
              <Wallet className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              <span>Biến động ví</span>
            </span>
            <ArrowUpRight className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
          </Link>
        </div>
      )}

      <ThemeToggleButton showLabel className="h-9 w-full rounded-lg" />

      <div className="grid grid-cols-2 gap-1.5">
        <Link
          href="/account#change-password"
          onClick={() => setMobileMenuOpen(false)}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] font-medium text-slate-600 transition-colors hover:border-slate-200 hover:text-slate-900"
        >
          <KeyRound className="h-3.5 w-3.5 text-[#1447E6]" aria-hidden="true" />
          <span>Đổi MK</span>
        </Link>

        <Link
          href="/store"
          onClick={() => setMobileMenuOpen(false)}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] font-medium text-slate-600 transition-colors hover:border-slate-200 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
          <span>Cửa hàng</span>
        </Link>
      </div>

      <form action={logoutAction}>
        <button
          type="submit"
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:border-rose-200 hover:text-rose-700"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Đăng xuất</span>
        </button>
      </form>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Left Sidebar (aligned with AdminNav) */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col border-r border-slate-200 bg-slate-50">
        <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
          <Link href={withScope("/seller")} className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#1447E6]/35 bg-[#1447E6]/15">
              <Store className="h-4 w-4 text-[#1447E6]" aria-hidden="true" />
            </span>
            <span className="text-sm font-bold tracking-tight text-slate-900">
              Kênh Seller
            </span>
          </Link>
          <span className="rounded-full border border-[#1447E6]/30 bg-[#1447E6]/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-[#1447E6]">
            ĐỐI TÁC
          </span>
        </div>

        {renderAccountCard()}
        {renderLinks()}
        {renderFooter()}
      </aside>

      {/* Mobile Sticky Top Header & Collapsible Drawer */}
      <header
        ref={mobileHeaderRef}
        className="sticky top-0 z-30 border-b border-slate-200 bg-slate-50 backdrop-blur-md lg:hidden"
      >
        <div className="flex h-14 items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-controls="seller-mobile-drawer"
              aria-label={mobileMenuOpen ? "Đóng menu Seller" : "Mở menu Seller"}
              className="relative inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-800"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
              {!inspectedSellerId && pendingOrdersCount > 0 && !mobileMenuOpen && (
                <span className="absolute -top-1 -right-1 inline-flex min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 font-mono text-[9px] font-bold text-zinc-950 tabular-nums">
                  {pendingOrdersCount > 99 ? "99+" : pendingOrdersCount}
                </span>
              )}
            </button>
            <div className="min-w-0">
              <Link
                href={withScope("/seller")}
                className="flex items-center gap-1.5 text-sm font-bold text-slate-900"
              >
                <Store className="h-4 w-4 shrink-0 text-[#1447E6]" aria-hidden="true" />
                <span className="truncate">
                  {inspectedSellerId ? "Giám sát Seller" : `Kênh Seller`}
                </span>
              </Link>
              {!isOwnerAdmin && (
                <p className="truncate font-mono text-[10px] text-emerald-700 dark:text-emerald-400 tabular-nums">
                  Ví: <LiveWalletBalance initialBalance={walletBalance} />
                </p>
              )}
            </div>
          </div>

          <Link
            href={isOwnerAdmin ? "/admin/sellers" : "/store"}
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[#1447E6]" aria-hidden="true" />
            <span>{isOwnerAdmin ? "Admin" : "Cửa hàng"}</span>
          </Link>
        </div>

        {mobileMenuOpen && (
          <div
            id="seller-mobile-drawer"
            className="ket-drawer-in max-h-[calc(100dvh-3.5rem)] overflow-y-auto overscroll-contain border-t border-slate-200 bg-slate-50"
          >
            {renderAccountCard()}
            {renderLinks()}
            {renderFooter()}
          </div>
        )}
      </header>
    </>
  );
}

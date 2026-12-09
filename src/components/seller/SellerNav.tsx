"use client";

import {
  ArrowUpRight,
  LayoutDashboard,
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
import { usePathname } from "next/navigation";
import { useState } from "react";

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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    {
      href: "/seller",
      label: "Tổng quan & Thống kê",
      icon: LayoutDashboard,
      badge: 0,
    },
    {
      href: "/seller/orders",
      label: "Đơn hàng của tôi",
      icon: ShoppingBag,
      badge: pendingOrdersCount,
    },
    {
      href: "/seller/products",
      label: "Sản phẩm & Kho Key",
      icon: Package,
      badge: 0,
    },
    {
      href: "/seller/coupons",
      label: "Mã giảm giá",
      icon: TicketPercent,
      badge: 0,
    },
  ];

  const renderLinks = (onNavigate?: () => void) => (
    <div className="space-y-1">
      {navItems.map((item) => {
        const Icon = item.icon;
        const isActive =
          item.href === "/seller"
            ? pathname === "/seller"
            : pathname.startsWith(item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={isActive ? "page" : undefined}
            className={`flex min-h-10 items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium transition ${
              isActive
                ? "border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 text-white"
                : "border border-transparent text-zinc-300 hover:border-white/10 hover:bg-white/[0.04] hover:text-white"
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  isActive ? "text-[var(--accent-text)]" : "text-zinc-400"
                }`}
              />
              <span>{item.label}</span>
            </span>
            {item.badge > 0 && (
              <span className="inline-flex min-w-5 items-center justify-center rounded-full border border-amber-500/40 bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200 tabular-nums">
                {item.badge}
              </span>
            )}
          </Link>
        );
      })}
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-white/[0.08] bg-[var(--bg-secondary)] p-4 md:flex">
        <div className="space-y-5">
          <div className="rounded-2xl border border-white/[0.08] bg-[var(--bg-primary)] p-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-500/35 bg-indigo-500/15">
                <Store className="h-4 w-4 text-indigo-300" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[#FAFAFA]">
                  Kênh Seller (Đối tác)
                </p>
                <p className="truncate font-mono text-[11px] text-zinc-400">
                  @{sellerHandle}
                </p>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-[11px]">
              <span className="text-zinc-400">Số dư ví</span>
              <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                {walletBalance.toLocaleString("vi-VN")} ₫
              </span>
            </div>
          </div>

          <nav aria-label="Điều hướng Kênh Seller">{renderLinks()}</nav>
        </div>

        <div className="space-y-1.5 border-t border-white/[0.08] pt-3 text-xs">
          {isOwnerAdmin && (
            <Link
              href="/admin"
              className="flex items-center justify-between rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-2 font-medium text-violet-200 hover:bg-violet-500/20"
            >
              <span className="flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Quản trị Admin</span>
              </span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          )}
          <Link
            href="/transactions"
            className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[var(--bg-primary)] px-3 py-2 text-zinc-300 hover:border-white/20 hover:text-white"
          >
            <span className="flex items-center gap-2">
              <Wallet className="h-3.5 w-3.5 text-emerald-400" />
              <span>Biến động ví</span>
            </span>
            <ArrowUpRight className="h-3.5 w-3.5 text-zinc-500" />
          </Link>
          <Link
            href="/store"
            className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[var(--bg-primary)] px-3 py-2 text-zinc-300 hover:border-white/20 hover:text-white"
          >
            <span className="flex items-center gap-2">
              <Store className="h-3.5 w-3.5 text-zinc-400" />
              <span>Xem cửa hàng</span>
            </span>
            <ArrowUpRight className="h-3.5 w-3.5 text-zinc-500" />
          </Link>
        </div>
      </aside>

      {/* Mobile Top Bar & Drawer */}
      <div className="border-b border-white/[0.08] bg-[var(--bg-secondary)] px-4 py-3 md:hidden">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[#FAFAFA]">
              Kênh Seller · @{sellerHandle}
            </p>
            <p className="font-mono text-[11px] text-emerald-400 tabular-nums">
              Ví: {walletBalance.toLocaleString("vi-VN")} ₫
              {pendingOrdersCount > 0
                ? ` · ${pendingOrdersCount} đơn chờ giao`
                : ""}
            </p>
          </div>
          <button
            type="button"
            aria-expanded={mobileMenuOpen}
            aria-controls="seller-mobile-drawer"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[var(--bg-primary)] text-zinc-200"
            aria-label={mobileMenuOpen ? "Đóng menu Seller" : "Mở menu Seller"}
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" />
            ) : (
              <Menu className="h-5 w-5" />
            )}
          </button>
        </div>

        {mobileMenuOpen && (
          <div
            id="seller-mobile-drawer"
            className="mt-3 space-y-3 border-t border-white/[0.08] pt-3"
          >
            <nav aria-label="Điều hướng Kênh Seller Mobile">
              {renderLinks(() => setMobileMenuOpen(false))}
            </nav>
            <div className="flex flex-wrap gap-2 border-t border-white/[0.06] pt-2 text-xs">
              {isOwnerAdmin && (
                <Link
                  href="/admin"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex items-center gap-1 rounded-lg border border-violet-500/30 bg-violet-500/15 px-3 py-1.5 text-violet-200"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Admin CMS</span>
                </Link>
              )}
              <Link
                href="/transactions"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[var(--bg-primary)] px-3 py-1.5 text-zinc-300"
              >
                <Wallet className="h-3.5 w-3.5 text-emerald-400" />
                <span>Biến động ví</span>
              </Link>
              <Link
                href="/store"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[var(--bg-primary)] px-3 py-1.5 text-zinc-300"
              >
                <Store className="h-3.5 w-3.5" />
                <span>Cửa hàng</span>
              </Link>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

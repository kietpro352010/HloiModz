"use client";

import {
  ArrowLeft,
  History,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  Palette,
  Settings,
  ShieldCheck,
  Store,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import { AdminQuickCommandBar } from "@/components/admin/AdminQuickCommandBar";
import { ThemeToggleButton } from "@/components/shared/ThemeToggleButton";
import { isSellerProfile } from "@/lib/auth/roles";
import type { StaffPermissionKey, UserRole } from "@/lib/supabase/types";
import { cn } from "@/lib/utils/cn";

export interface AdminNavPendingCounts {
  orders?: number;
  deposits?: number;
  withdrawals?: number;
  unmatchedTransfers?: number;
  tickets?: number;
  sellerPendingProducts?: number;
}

interface AdminNavProps {
  role: UserRole;
  email: string;
  pendingCounts?: AdminNavPendingCounts;
  staffPermissions?: Partial<Record<StaffPermissionKey, boolean>>;
  isSeller?: boolean;
}

interface AdminNavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact: boolean;
  group: "ops" | "catalog" | "system";
  matchPrefixes?: readonly string[];
  badgeKey?: "history" | "tickets" | "sellers";
  requiredAnyPermissions?: readonly StaffPermissionKey[];
}

const ADMIN_NAV_GROUP_LABELS: Record<AdminNavItem["group"], string> = {
  ops: "Vận hành",
  catalog: "Cửa hàng",
  system: "Cấu hình",
};

const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  {
    href: "/admin",
    label: "Tổng quan",
    icon: LayoutDashboard,
    exact: true,
    group: "ops",
  },
  {
    href: "/admin/transactions",
    label: "Đơn & Dòng tiền",
    icon: History,
    exact: false,
    group: "ops",
    matchPrefixes: ["/admin/transactions", "/admin/orders"],
    badgeKey: "history",
    requiredAnyPermissions: ["manage_orders", "manage_deposits", "manage_users"],
  },
  {
    href: "/admin/tickets",
    label: "Hỗ trợ",
    icon: MessageSquare,
    exact: false,
    group: "ops",
    badgeKey: "tickets",
    requiredAnyPermissions: ["manage_orders"],
  },
  {
    href: "/admin/products",
    label: "Sản phẩm",
    icon: Package,
    exact: false,
    group: "catalog",
    matchPrefixes: ["/admin/products", "/admin/coupons"],
    requiredAnyPermissions: ["manage_products", "manage_keys", "manage_reviews"],
  },
  {
    href: "/admin/users",
    label: "Khách hàng",
    icon: Users,
    exact: false,
    group: "catalog",
    requiredAnyPermissions: ["manage_users"],
  },
  {
    href: "/admin/sellers",
    label: "Đối tác",
    icon: Store,
    exact: false,
    group: "catalog",
    badgeKey: "sellers",
    requiredAnyPermissions: ["manage_products", "manage_orders", "manage_users"],
  },
  {
    href: "/admin/appearance",
    label: "Giao diện",
    icon: Palette,
    exact: false,
    group: "system",
    requiredAnyPermissions: ["manage_theme", "manage_music"],
  },
  {
    href: "/admin/settings",
    label: "Cài đặt",
    icon: Settings,
    exact: false,
    group: "system",
    requiredAnyPermissions: ["manage_settings"],
  },
] as const;

export function AdminNav({
  role,
  email,
  pendingCounts,
  staffPermissions,
  isSeller,
}: AdminNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [optimisticHref, setOptimisticHref] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [prevPathname, setPrevPathname] = useState(pathname);
  const mobileHeaderRef = useRef<HTMLElement | null>(null);

  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    if (mobileOpen) {
      setMobileOpen(false);
    }
  }

  useEffect(() => {
    if (!mobileOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    };

    const handlePointerDown = (event: PointerEvent | MouseEvent) => {
      const headerEl = mobileHeaderRef.current;
      if (headerEl && event.target instanceof Node && !headerEl.contains(event.target)) {
        setMobileOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [mobileOpen]);

  const effectivePath = isPending && optimisticHref ? optimisticHref : pathname;
  const orderCount = Math.max(0, pendingCounts?.orders ?? 0);
  const depositCount = Math.max(0, pendingCounts?.deposits ?? 0);
  const withdrawalCount = Math.max(0, pendingCounts?.withdrawals ?? 0);
  const unmatchedCount = Math.max(0, pendingCounts?.unmatchedTransfers ?? 0);
  const ticketCount = Math.max(0, pendingCounts?.tickets ?? 0);
  const sellerPendingCount = Math.max(0, pendingCounts?.sellerPendingProducts ?? 0);
  const historyPendingCount =
    orderCount + depositCount + withdrawalCount + unmatchedCount;
  const totalPendingCount =
    historyPendingCount + ticketCount + sellerPendingCount;

  const resolveBadgeCount = (
    badgeKey?: "history" | "tickets" | "sellers"
  ): number => {
    if (badgeKey === "history") return historyPendingCount;
    if (badgeKey === "tickets") return ticketCount;
    if (badgeKey === "sellers") return sellerPendingCount;
    return 0;
  };

  const handleNavigate = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string
  ) => {
    setMobileOpen(false);
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    if (pathname === href) return;
    e.preventDefault();
    setOptimisticHref(href);
    startTransition(() => {
      router.push(href);
    });
  };

  const isItemActive = (item: AdminNavItem): boolean => {
    if (item.exact) return effectivePath === item.href;
    const prefixes = item.matchPrefixes ?? [item.href];
    return prefixes.some(
      (prefix) => effectivePath === prefix || effectivePath.startsWith(`${prefix}/`)
    );
  };

  const safePerms = staffPermissions ?? {};
  const effectiveIsSeller =
    Boolean(isSeller) ||
    isSellerProfile({ role, staff_permissions: safePerms });
  const roleBadgeLabel = effectiveIsSeller ? "SELLER" : role;
  const brandLabel = effectiveIsSeller ? "KetStore Partner" : "KetStore Admin";

  const visibleNavItems: readonly AdminNavItem[] =
    role === "admin"
      ? ADMIN_NAV_ITEMS
      : effectiveIsSeller
        ? [
            {
              href: "/seller",
              label: "Tổng quan Seller",
              icon: LayoutDashboard,
              exact: true,
              group: "ops",
            },
            {
              href: "/seller/orders",
              label: "Đơn hàng của tôi",
              icon: History,
              exact: false,
              group: "ops",
              badgeKey: "history" as const,
            },
            {
              href: "/seller/products",
              label: "Sản phẩm & Kho hàng",
              icon: Package,
              exact: false,
              group: "catalog",
            },
          ]
        : ADMIN_NAV_ITEMS.filter(
            (item) =>
              !item.requiredAnyPermissions ||
              item.requiredAnyPermissions.some((perm) => Boolean(safePerms[perm]))
          );

  const navGroups = (["ops", "catalog", "system"] as const)
    .map((groupKey) => ({
      key: groupKey,
      title: ADMIN_NAV_GROUP_LABELS[groupKey],
      items: visibleNavItems.filter((item) => item.group === groupKey),
    }))
    .filter((group) => group.items.length > 0);

  const renderNavItems = () => (
    <nav
      aria-label="Điều hướng quản trị"
      aria-busy={isPending}
      className="flex-1 space-y-4 overflow-y-auto px-3 py-4"
    >
      {navGroups.map((group) => (
        <div key={group.key} className="space-y-1">
          <p className="px-3 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {group.title}
          </p>
          {group.items.map((item) => {
            const isActive = isItemActive(item);
            const isLoadingTab = isPending && optimisticHref === item.href;
            const Icon = item.icon;
            const badgeCount = resolveBadgeCount(item.badgeKey);

            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                onClick={(e) => handleNavigate(e, item.href)}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors",
                  isActive
                    ? "bg-[#1447E6]/12 font-semibold text-[#1447E6] ring-1 ring-inset ring-[#1447E6]/25 dark:bg-[#3B82F6]/15 dark:text-[#93C5FD]"
                    : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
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
                        isActive ? "text-[#1447E6] dark:text-[#60A5FA]" : "text-slate-400"
                      )}
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate">{item.label}</span>
                </span>
                {badgeCount > 0 && (
                  <span
                    className={cn(
                      "inline-flex min-w-5 shrink-0 items-center justify-center rounded-full border px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums",
                      item.badgeKey === "tickets"
                        ? "border-sky-200 bg-cyan-500/20 text-sky-700"
                        : "border-amber-200 bg-amber-500/20 text-amber-800"
                    )}
                  >
                    {badgeCount > 99 ? "99+" : badgeCount}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  const renderFooter = () => (
    <div className="space-y-3 border-t border-slate-200 p-3 text-xs">
      <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
        <span className="truncate font-mono text-slate-800">{email}</span>
        <span className="shrink-0 rounded-full border border-[#1447E6]/35 bg-[#1447E6]/15 px-2 py-0.5 font-mono text-[10px] uppercase text-[#1447E6]">
          {roleBadgeLabel}
        </span>
      </div>

      <ThemeToggleButton showLabel className="h-9 w-full rounded-lg" />

      <div className="grid grid-cols-2 gap-1.5">
        <Link
          href="/account#change-password"
          onClick={() => setMobileOpen(false)}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] font-medium text-slate-600 transition-colors hover:border-slate-200 hover:text-slate-900"
        >
          <KeyRound className="h-3.5 w-3.5 text-[#1447E6]" aria-hidden="true" />
          <span>Đổi MK</span>
        </Link>

        <Link
          href="/store"
          onClick={() => setMobileOpen(false)}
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
      {/* Desktop Fixed Left Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col border-r border-slate-200 bg-slate-50">
        <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
          <Link href={effectiveIsSeller ? "/seller" : "/admin"} className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#1447E6]/35 bg-[#1447E6]/15">
              <ShieldCheck className="h-4 w-4 text-[#1447E6]" aria-hidden="true" />
            </span>
            <span className="text-sm font-bold tracking-tight text-slate-900">
              {brandLabel}
            </span>
          </Link>
          <span className="rounded-full border border-[#1447E6]/30 bg-[#1447E6]/15 px-2 py-0.5 font-mono text-[10px] uppercase text-[#1447E6]">
            {roleBadgeLabel}
          </span>
        </div>

        {renderNavItems()}
        {renderFooter()}
      </aside>

      {/* Mobile Top Header & Collapsible Drawer */}
      <header
        ref={mobileHeaderRef}
        className="sticky top-0 z-30 border-b border-slate-200 bg-slate-50 lg:hidden"
      >
        <div className="flex h-12 items-center justify-between gap-2.5 px-3 sm:h-14 sm:px-4">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-expanded={mobileOpen}
              aria-controls="admin-mobile-drawer"
              aria-label={mobileOpen ? "Đóng menu quản trị" : "Mở menu quản trị"}
              className="relative inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-800"
            >
              {mobileOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
              {totalPendingCount > 0 && !mobileOpen && (
                <span className="absolute -top-1 -right-1 inline-flex min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 font-mono text-[9px] font-bold text-zinc-950 tabular-nums">
                  {totalPendingCount > 99 ? "99+" : totalPendingCount}
                </span>
              )}
            </button>
            <Link href={effectiveIsSeller ? "/seller" : "/admin"} className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#1447E6]" aria-hidden="true" />
              <span className="text-sm font-bold text-slate-900">
                {brandLabel}
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-1.5">
            <AdminQuickCommandBar
              role={role}
              staffPermissions={staffPermissions}
              isSeller={effectiveIsSeller}
              pendingCounts={pendingCounts}
              compactTrigger
            />
            <Link
              href="/store"
              className="inline-flex min-h-10 min-w-10 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 dark:border-[#272D3D] dark:bg-[#161F33] dark:text-slate-100"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-[#1447E6]" aria-hidden="true" />
              <span>Cửa hàng</span>
            </Link>
          </div>
        </div>

        {mobileOpen && (
          <div
            id="admin-mobile-drawer"
            className="ket-drawer-in max-h-[calc(100dvh-3.5rem)] overflow-y-auto overscroll-contain border-t border-slate-200 bg-slate-50"
          >
            {renderNavItems()}
            {renderFooter()}
          </div>
        )}
      </header>
    </>
  );
}

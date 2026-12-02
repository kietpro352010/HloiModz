"use client";

import {
  ArrowLeft,
  History,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  Loader2,
  LogOut,
  Menu,
  Package,
  Palette,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import type { UserRole } from "@/lib/supabase/types";
import { cn } from "@/lib/utils/cn";

export interface AdminNavPendingCounts {
  orders?: number;
  deposits?: number;
  tickets?: number;
}

interface AdminNavProps {
  role: UserRole;
  email: string;
  pendingCounts?: AdminNavPendingCounts;
}

interface AdminNavGroup {
  groupLabel: string;
  items: readonly {
    href: string;
    label: string;
    icon: typeof LayoutDashboard;
    exact: boolean;
    badgeKey?: "total" | "orders" | "deposits" | "tickets";
  }[];
}

const ADMIN_NAV_GROUPS: readonly AdminNavGroup[] = [
  {
    groupLabel: "Vận hành",
    items: [
      {
        href: "/admin",
        label: "Trung tâm duyệt",
        icon: LayoutDashboard,
        exact: true,
        badgeKey: "total",
      },
      {
        href: "/admin/orders",
        label: "Đơn hàng",
        icon: ShoppingBag,
        exact: false,
        badgeKey: "orders",
      },
      {
        href: "/admin/transactions",
        label: "Nạp ví & Giao dịch",
        icon: History,
        exact: false,
        badgeKey: "deposits",
      },
      {
        href: "/admin/tickets",
        label: "Ticket hỗ trợ",
        icon: LifeBuoy,
        exact: false,
        badgeKey: "tickets",
      },
    ],
  },
  {
    groupLabel: "Hàng hóa & Khách",
    items: [
      { href: "/admin/products", label: "Sản phẩm & Danh mục", icon: Package, exact: false },
      { href: "/admin/users", label: "Khách hàng", icon: Users, exact: false },
    ],
  },
  {
    groupLabel: "Cấu hình cửa hàng",
    items: [
      { href: "/admin/appearance", label: "Giao diện & Hỗ trợ", icon: Palette, exact: false },
      { href: "/admin/settings", label: "Cài đặt & VietQR", icon: Settings, exact: false },
    ],
  },
] as const;

export function AdminNav({ role, email, pendingCounts }: AdminNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [optimisticHref, setOptimisticHref] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  const effectivePath = isPending && optimisticHref ? optimisticHref : pathname;
  const orderCount = Math.max(0, pendingCounts?.orders ?? 0);
  const depositCount = Math.max(0, pendingCounts?.deposits ?? 0);
  const ticketCount = Math.max(0, pendingCounts?.tickets ?? 0);
  const totalPendingCount = orderCount + depositCount + ticketCount;

  const resolveBadgeCount = (
    badgeKey?: "total" | "orders" | "deposits" | "tickets"
  ): number => {
    switch (badgeKey) {
      case "total":
        return totalPendingCount;
      case "orders":
        return orderCount;
      case "deposits":
        return depositCount;
      case "tickets":
        return ticketCount;
      default:
        return 0;
    }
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

  const renderNavGroups = () => (
    <nav
      aria-label="Điều hướng quản trị"
      aria-busy={isPending}
      className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
    >
      {ADMIN_NAV_GROUPS.map((group) => (
        <div key={group.groupLabel} className="space-y-1">
          <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            {group.groupLabel}
          </p>
          {group.items.map((item) => {
            const isActive = item.exact
              ? effectivePath === item.href
              : effectivePath === item.href ||
                effectivePath.startsWith(`${item.href}/`);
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
                    ? "bg-[#8B5CF6]/15 text-white ring-1 ring-inset ring-[#8B5CF6]/35"
                    : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100"
                )}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  {isLoadingTab ? (
                    <Loader2
                      className="h-4 w-4 shrink-0 animate-spin text-[#8B5CF6]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0",
                        isActive ? "text-[#8B5CF6]" : "text-zinc-400"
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
                      item.badgeKey === "deposits"
                        ? "border-amber-500/40 bg-amber-500/20 text-amber-200"
                        : item.badgeKey === "tickets"
                          ? "border-cyan-500/40 bg-cyan-500/20 text-cyan-200"
                          : "border-[#8B5CF6]/50 bg-[#8B5CF6]/25 text-violet-100"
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
    <div className="space-y-3 border-t border-white/[0.08] p-3 text-xs">
      <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#09090B] px-3 py-2">
        <span className="truncate font-mono text-zinc-200">{email}</span>
        <span className="shrink-0 rounded-full border border-[#8B5CF6]/35 bg-[#8B5CF6]/15 px-2 py-0.5 font-mono text-[10px] uppercase text-violet-200">
          {role}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <Link
          href="/account#change-password"
          onClick={() => setMobileOpen(false)}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/[0.08] bg-[#09090B] px-2.5 py-2 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
        >
          <KeyRound className="h-3.5 w-3.5 text-[#8B5CF6]" aria-hidden="true" />
          <span>Đổi MK</span>
        </Link>

        <Link
          href="/store"
          onClick={() => setMobileOpen(false)}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/[0.08] bg-[#09090B] px-2.5 py-2 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
          <span>Cửa hàng</span>
        </Link>
      </div>

      <form action={logoutAction}>
        <button
          type="submit"
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#09090B] px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-red-500/40 hover:text-red-300"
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
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col border-r border-white/[0.08] bg-[#0C0C10]">
        <div className="flex h-14 items-center justify-between border-b border-white/[0.08] px-4">
          <Link href="/admin" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#8B5CF6]/35 bg-[#8B5CF6]/15">
              <ShieldCheck className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
            </span>
            <span className="text-sm font-bold tracking-tight text-[#FAFAFA]">
              HLoi Admin
            </span>
          </Link>
          <span className="rounded-full border border-[#8B5CF6]/30 bg-[#8B5CF6]/15 px-2 py-0.5 font-mono text-[10px] uppercase text-violet-200">
            {role}
          </span>
        </div>

        {renderNavGroups()}
        {renderFooter()}
      </aside>

      {/* Mobile Top Header & Collapsible Drawer */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0C0C10]/95 backdrop-blur-md lg:hidden">
        <div className="flex h-14 items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-expanded={mobileOpen}
              aria-controls="admin-mobile-drawer"
              aria-label={mobileOpen ? "Đóng menu quản trị" : "Mở menu quản trị"}
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-[#121217] text-zinc-200"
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
            <Link href="/admin" className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
              <span className="text-sm font-bold text-[#FAFAFA]">
                HLoi Admin
              </span>
            </Link>
          </div>

          <Link
            href="/store"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/[0.08] bg-[#121217] px-2.5 text-xs font-medium text-zinc-200"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[#8B5CF6]" aria-hidden="true" />
            <span>Cửa hàng</span>
          </Link>
        </div>

        {mobileOpen && (
          <div
            id="admin-mobile-drawer"
            className="border-t border-white/[0.08] bg-[#0C0C10]"
          >
            {renderNavGroups()}
            {renderFooter()}
          </div>
        )}
      </header>
    </>
  );
}

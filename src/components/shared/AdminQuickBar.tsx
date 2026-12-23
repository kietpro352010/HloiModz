"use client";

import {
  ChevronDown,
  ChevronUp,
  LayoutDashboard,
  LifeBuoy,
  Package,
  Palette,
  Settings,
  ShieldCheck,
  ShoppingBag,
  TicketPercent,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";

import { isSellerProfile } from "@/lib/auth/roles";

export interface AdminQuickBarProps {
  isStaff: boolean;
  isSeller?: boolean;
  role?: string | null;
  staffPermissions?: Record<string, boolean> | null;
}

interface AdminShortcutItem {
  href: string;
  label: string;
  icon: LucideIcon;
  requiredAnyPermissions?: readonly string[];
}

const SELLER_SHORTCUTS: readonly AdminShortcutItem[] = [
  {
    href: "/seller",
    label: "Tổng quan",
    icon: LayoutDashboard,
  },
  {
    href: "/seller/orders",
    label: "Đơn hàng",
    icon: ShoppingBag,
  },
  {
    href: "/seller/products",
    label: "Sản phẩm & Kho hàng",
    icon: Package,
  },
  {
    href: "/seller/coupons",
    label: "Mã giảm giá",
    icon: TicketPercent,
  },
];

const ADMIN_SHORTCUTS: readonly AdminShortcutItem[] = [
  {
    href: "/admin/appearance",
    label: "Giao diện & MXH",
    icon: Palette,
    requiredAnyPermissions: ["manage_theme", "manage_music"],
  },
  {
    href: "/admin/products",
    label: "Sản phẩm & Kho hàng",
    icon: Package,
    requiredAnyPermissions: ["manage_products", "manage_keys", "manage_reviews"],
  },
  {
    href: "/admin/orders",
    label: "Đơn hàng",
    icon: ShoppingBag,
    requiredAnyPermissions: ["manage_orders"],
  },
  {
    href: "/admin/coupons",
    label: "Mã giảm giá",
    icon: TicketPercent,
    requiredAnyPermissions: ["manage_products"],
  },
  {
    href: "/admin/tickets",
    label: "Ticket hỗ trợ",
    icon: LifeBuoy,
    requiredAnyPermissions: ["manage_orders", "manage_tickets"],
  },
  {
    href: "/admin/users",
    label: "Quản lý User",
    icon: Users,
    requiredAnyPermissions: ["manage_users"],
  },
  {
    href: "/admin/transactions",
    label: "Duyệt nạp",
    icon: Wallet,
    requiredAnyPermissions: ["manage_deposits"],
  },
  {
    href: "/admin/settings",
    label: "Logo & Cài đặt",
    icon: Settings,
    requiredAnyPermissions: ["manage_settings"],
  },
  {
    href: "/admin",
    label: "Dashboard",
    icon: LayoutDashboard,
  },
];

export function AdminQuickBar({
  isStaff,
  isSeller,
  role = null,
  staffPermissions = null,
}: AdminQuickBarProps) {
  const pathname = usePathname();
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(true);

  const effectiveIsSeller =
    Boolean(isSeller) ||
    isSellerProfile({ role, staff_permissions: staffPermissions });

  const visibleShortcuts = useMemo(() => {
    if (effectiveIsSeller) {
      return SELLER_SHORTCUTS;
    }
    if (role === "admin" || (role === null && !staffPermissions)) {
      return ADMIN_SHORTCUTS;
    }
    const perms =
      staffPermissions && typeof staffPermissions === "object"
        ? staffPermissions
        : {};
    return ADMIN_SHORTCUTS.filter((item) => {
      if (!item.requiredAnyPermissions || item.requiredAnyPermissions.length === 0) {
        return true;
      }
      return item.requiredAnyPermissions.some((key) => perms[key] === true);
    });
  }, [effectiveIsSeller, role, staffPermissions]);

  if (!isStaff) {
    return null;
  }

  const isProductDetailRoute = Boolean(
    pathname?.startsWith("/store/") && pathname !== "/store"
  );

  return (
    <aside
      aria-label="Thanh công cụ nhanh quản trị viên"
      className={`fixed left-4 ${
        isProductDetailRoute ? "bottom-[4.75rem]" : "bottom-[4.35rem]"
      } z-40 max-w-[calc(100vw-2rem)] lg:bottom-4 print:hidden`}
    >
      {/* Mobile expanded drawer */}
      {mobileExpanded && (
        <nav
          aria-label="Lối tắt quản trị di động"
          className="mb-2 grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)]/95 p-2 shadow-2xl sm:hidden"
        >
          {visibleShortcuts.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileExpanded(false)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:border-[var(--accent-primary)]/50 hover:text-slate-900"
            >
              <item.icon className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </Link>
          ))}
        </nav>
      )}

      <div className="inline-flex max-w-[calc(100vw-9.5rem)] flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)]/95 p-1 shadow-xl shadow-slate-900/10">
        <Link
          href={effectiveIsSeller ? "/seller" : "/admin"}
          className="inline-flex h-7 items-center gap-1.5 rounded-full bg-[var(--accent-primary)]/15 px-2.5 text-[11px] font-semibold text-[var(--accent-text)] transition hover:bg-[var(--accent-primary)]/25"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
          <span>{effectiveIsSeller ? "Kênh Seller" : "Quản trị"}</span>
        </Link>

        {/* Desktop shortcuts (collapsible) */}
        {!desktopCollapsed && (
          <nav
            aria-label="Lối tắt quản trị"
            className="hidden max-w-[calc(100vw-10rem)] flex-wrap items-center gap-1 sm:flex"
          >
            {visibleShortcuts.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="inline-flex h-7 items-center gap-1.5 rounded-full border border-slate-200 bg-[var(--bg-primary)]/90 px-2.5 text-[11px] font-medium text-slate-800 transition-colors hover:border-[var(--accent-primary)]/50 hover:text-slate-900"
              >
                <item.icon className="h-3 w-3 text-[var(--accent-primary)]" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            ))}
          </nav>
        )}

        {/* Mobile toggle button */}
        <button
          type="button"
          onClick={() => setMobileExpanded((prev) => !prev)}
          aria-expanded={mobileExpanded}
          aria-label={mobileExpanded ? "Thu gọn lối tắt quản trị" : "Mở rộng lối tắt quản trị"}
          className="inline-flex h-7 items-center gap-1 rounded-full border border-slate-200 bg-[var(--bg-primary)] px-2 text-xs font-medium text-slate-600 transition-colors hover:text-slate-900 sm:hidden"
        >
          {mobileExpanded ? (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>

        {/* Desktop collapse/expand toggle */}
        <button
          type="button"
          onClick={() => setDesktopCollapsed((prev) => !prev)}
          aria-expanded={!desktopCollapsed}
          aria-label={desktopCollapsed ? "Mở rộng thanh quản trị" : "Thu gọn thanh quản trị"}
          className="hidden h-7 items-center gap-1 rounded-full border border-slate-200 bg-[var(--bg-primary)] px-2 text-[11px] font-medium text-slate-600 transition-colors hover:border-slate-200 hover:text-slate-900 sm:inline-flex"
        >
          {desktopCollapsed ? (
            <>
              <ChevronUp className="h-3 w-3" aria-hidden="true" />
              <span>Lối tắt</span>
            </>
          ) : (
            <ChevronDown className="h-3 w-3" aria-hidden="true" />
          )}
        </button>
      </div>
    </aside>
  );
}

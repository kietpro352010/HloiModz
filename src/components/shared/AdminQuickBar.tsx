"use client";

import {
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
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
import { useState } from "react";

export interface AdminQuickBarProps {
  isStaff: boolean;
  role?: string | null;
}

interface AdminShortcutItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

const ADMIN_SHORTCUTS: readonly AdminShortcutItem[] = [
  {
    href: "/admin",
    label: "Tổng quan",
    icon: LayoutDashboard,
  },
  {
    href: "/admin/approvals",
    label: "Kiểm duyệt",
    icon: ClipboardCheck,
  },
  {
    href: "/admin/products",
    label: "Sản phẩm & Kho key",
    icon: Package,
  },
  {
    href: "/admin/orders",
    label: "Đơn hàng",
    icon: ShoppingBag,
  },
  {
    href: "/admin/transactions",
    label: "Dòng tiền",
    icon: Wallet,
  },
  {
    href: "/admin/tickets",
    label: "Hỗ trợ",
    icon: LifeBuoy,
  },
  {
    href: "/admin/users",
    label: "Khách hàng",
    icon: Users,
  },
  {
    href: "/admin/coupons",
    label: "Mã giảm giá",
    icon: TicketPercent,
  },
  {
    href: "/admin/appearance",
    label: "Giao diện",
    icon: Palette,
  },
  {
    href: "/admin/settings",
    label: "Cài đặt",
    icon: Settings,
  },
];

export function AdminQuickBar({
  isStaff,
  role = null,
}: AdminQuickBarProps) {
  const pathname = usePathname();
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(true);

  if (!isStaff) {
    return null;
  }

  const isProductDetailRoute = Boolean(
    pathname?.startsWith("/store/") && pathname !== "/store"
  );
  const badgeText = role === "staff" ? "Quản trị viên" : "Admin";

  return (
    <aside
      aria-label="Thanh công cụ nhanh quản trị"
      className={`fixed left-4 hidden ${
        isProductDetailRoute ? "bottom-[4.75rem]" : "bottom-[4.35rem]"
      } z-40 max-w-[calc(100vw-2rem)] lg:bottom-4 lg:block print:hidden`}
    >
      {mobileExpanded && (
        <nav
          aria-label="Lối tắt quản trị di động"
          className="mb-2 grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)]/95 p-2 shadow-2xl sm:hidden"
        >
          {ADMIN_SHORTCUTS.map((item) => (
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
          href="/admin"
          className="inline-flex h-7 items-center gap-1.5 rounded-full bg-[var(--accent-primary)]/15 px-2.5 text-[11px] font-semibold text-[var(--accent-text)] transition hover:bg-[var(--accent-primary)]/25"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
          <span>{badgeText}</span>
        </Link>

        {!desktopCollapsed && (
          <nav
            aria-label="Lối tắt quản trị"
            className="hidden max-w-[calc(100vw-10rem)] flex-wrap items-center gap-1 sm:flex"
          >
            {ADMIN_SHORTCUTS.map((item) => (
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

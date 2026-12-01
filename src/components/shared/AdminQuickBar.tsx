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
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

export interface AdminQuickBarProps {
  isStaff: boolean;
}

const ADMIN_SHORTCUTS = [
  { href: "/admin/appearance", label: "Giao diện & MXH", icon: Palette },
  { href: "/admin/products", label: "Sản phẩm & Vượt link", icon: Package },
  { href: "/admin/orders", label: "Đơn hàng", icon: ShoppingBag },
  { href: "/admin/coupons", label: "Mã giảm giá", icon: TicketPercent },
  { href: "/admin/tickets", label: "Ticket hỗ trợ", icon: LifeBuoy },
  { href: "/admin/users", label: "Quản lý User", icon: Users },
  { href: "/admin/transactions", label: "Duyệt nạp", icon: Wallet },
  { href: "/admin/settings", label: "Logo & Cài đặt", icon: Settings },
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
] as const;

export function AdminQuickBar({ isStaff }: AdminQuickBarProps) {
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(true);

  if (!isStaff) {
    return null;
  }

  return (
    <aside
      aria-label="Thanh công cụ nhanh quản trị viên"
      className="fixed bottom-4 left-4 z-40 max-w-[calc(100vw-2rem)] print:hidden"
    >
      {/* Mobile expanded drawer */}
      {mobileExpanded && (
        <nav
          aria-label="Lối tắt quản trị di động"
          className="mb-2 grid grid-cols-2 gap-1.5 rounded-2xl border border-white/[0.1] bg-[var(--bg-secondary)]/95 p-2 shadow-2xl sm:hidden"
        >
          {ADMIN_SHORTCUTS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileExpanded(false)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-[var(--accent-primary)]/50 hover:text-white"
            >
              <item.icon className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </Link>
          ))}
        </nav>
      )}

      <div className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-white/[0.12] bg-[var(--bg-secondary)]/95 p-1 shadow-xl shadow-black/60">
        <Link
          href="/admin"
          className="inline-flex h-7 items-center gap-1.5 rounded-full bg-[var(--accent-primary)]/15 px-2.5 text-[11px] font-semibold text-violet-200 transition hover:bg-[var(--accent-primary)]/25"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
          <span>Quản trị</span>
        </Link>

        {/* Desktop shortcuts (collapsible) */}
        {!desktopCollapsed && (
          <nav aria-label="Lối tắt quản trị" className="hidden items-center gap-1 sm:flex">
            {ADMIN_SHORTCUTS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="inline-flex h-7 items-center gap-1.5 rounded-full border border-white/[0.08] bg-[var(--bg-primary)]/90 px-2.5 text-[11px] font-medium text-zinc-200 transition-colors hover:border-[var(--accent-primary)]/50 hover:text-white"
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
          className="inline-flex h-7 items-center gap-1 rounded-full border border-white/[0.08] bg-[var(--bg-primary)] px-2 text-xs font-medium text-zinc-300 transition-colors hover:text-white sm:hidden"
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
          className="hidden h-7 items-center gap-1 rounded-full border border-white/[0.08] bg-[var(--bg-primary)] px-2 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white sm:inline-flex"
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

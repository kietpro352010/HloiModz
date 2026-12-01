"use client";

import {
  History,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Plus,
  ShoppingBag,
  UserCheck,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { logoutAction } from "@/app/(auth)/actions";
import type { UserRole } from "@/lib/supabase/types";
import { cn } from "@/lib/utils/cn";

export interface MemberSidebarProps {
  username: string;
  fullName: string | null;
  role: UserRole;
  balance: number;
  isStaff: boolean;
}

const ROLE_LABELS: Record<UserRole, string> = {
  member: "Thành viên",
  staff: "Nhân viên",
  admin: "Quản trị viên",
};

const MEMBER_NAV_ITEMS = [
  { href: "/account", label: "Tổng quan tài khoản", icon: UserCheck, exact: true },
  { href: "/library", label: "Kho đã mua", icon: KeyRound, exact: false },
  { href: "/deposit", label: "Nạp / Rút tiền ví", icon: Wallet, exact: false },
  { href: "/orders", label: "Đơn hàng đã mua", icon: ShoppingBag, exact: false },
  { href: "/tickets", label: "Ticket bảo hành", icon: LifeBuoy, exact: false },
  { href: "/transactions", label: "Lịch sử biến động ví", icon: History, exact: false },
] as const;

export function MemberSidebar({
  username,
  fullName,
  role,
  balance,
  isStaff,
}: MemberSidebarProps) {
  const pathname = usePathname();

  return (
    <aside
      aria-label="Khu vực thành viên"
      className="space-y-4 lg:sticky lg:top-20 print:hidden"
    >
      {/* Mobile compact header & tabs */}
      <div className="space-y-3 lg:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] p-4">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[var(--text-primary)]">
              {fullName || `@${username}`}
            </p>
            <p className="font-mono text-xs text-[var(--accent-primary)]">
              @{username} · {ROLE_LABELS[role] ?? role}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="text-right">
              <p className="text-[10px] uppercase tracking-wider text-zinc-400">
                Số dư ví
              </p>
              <p className="font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
                {balance.toLocaleString("vi-VN")} ₫
              </p>
            </div>
            <Link
              href="/deposit"
              className="inline-flex h-9 items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-semibold text-white transition hover:brightness-110"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Nạp</span>
            </Link>
            <form action={logoutAction}>
              <button
                type="submit"
                aria-label="Đăng xuất"
                title="Đăng xuất"
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-white/10 bg-[var(--bg-primary)] px-2.5 text-xs font-medium text-rose-300 transition hover:border-rose-500/40 hover:bg-rose-500/10"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Đăng xuất</span>
              </button>
            </form>
          </div>
        </div>

        <nav
          aria-label="Điều hướng thành viên di động"
          className="flex snap-x snap-proximity items-center gap-1.5 overflow-x-auto pb-1"
        >
          {MEMBER_NAV_ITEMS.map((item) => {
            const isActive = item.exact
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "inline-flex h-9 shrink-0 snap-start whitespace-nowrap items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors",
                  isActive
                    ? "border-[var(--accent-primary)]/50 bg-[var(--accent-primary)]/15 text-white"
                    : "border-white/[0.08] bg-[var(--bg-secondary)] text-zinc-300 hover:border-white/20"
                )}
              >
                <Icon className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
          {isStaff && (
            <Link
              href="/admin"
              className="inline-flex h-9 shrink-0 snap-start whitespace-nowrap items-center gap-1.5 rounded-lg border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/12 px-3 text-xs font-semibold text-violet-200"
            >
              <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Quản trị</span>
            </Link>
          )}
        </nav>
      </div>

      {/* Desktop sticky sidebar */}
      <div className="hidden space-y-4 rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] p-4 lg:block">
        <div className="flex items-center gap-3 border-b border-white/[0.08] pb-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/12">
            <UserCheck className="h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[var(--text-primary)]">
              {fullName || `@${username}`}
            </p>
            <p className="truncate font-mono text-xs text-zinc-400">
              @{username} · {ROLE_LABELS[role] ?? role}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[var(--bg-primary)]/85 p-3.5">
          <p className="text-[11px] font-medium text-zinc-400">Số dư ví khả dụng</p>
          <p className="mt-1 font-mono text-lg font-bold text-[var(--text-primary)] tabular-nums">
            {balance.toLocaleString("vi-VN")} ₫
          </p>
          <Link
            href="/deposit"
            className="mt-3 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-semibold text-white transition hover:brightness-110"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Nạp tiền vào ví</span>
          </Link>
        </div>

        <nav aria-label="Điều hướng thành viên" className="space-y-1">
          {MEMBER_NAV_ITEMS.map((item) => {
            const isActive = item.exact
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors",
                  isActive
                    ? "bg-[var(--accent-primary)]/15 text-white"
                    : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100"
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    isActive ? "text-[var(--accent-primary)]" : "text-zinc-400"
                  )}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </Link>
            );
          })}

          {isStaff && (
            <Link
              href="/admin"
              className="mt-2 flex items-center gap-2.5 rounded-lg border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/10 px-3 py-2 text-xs font-semibold text-violet-200 transition-colors hover:bg-[var(--accent-primary)]/20"
            >
              <LayoutDashboard className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>Quản trị cửa hàng</span>
            </Link>
          )}
        </nav>

        <div className="border-t border-white/[0.08] pt-3">
          <form action={logoutAction}>
            <button
              type="submit"
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-zinc-400 transition-colors hover:bg-red-500/10 hover:text-red-300"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Đăng xuất</span>
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}

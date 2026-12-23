"use client";

import {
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
import { useEffect, useId, useState } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import { GlidingPillIndicator } from "@/components/motion/MotionPrimitives";
import { subscribeWalletBalanceSync } from "@/lib/events/store-sync";
import type { UserRole } from "@/lib/supabase/types";
import { cn } from "@/lib/utils/cn";

export interface MemberSidebarProps {
  username: string;
  fullName?: string | null;
  role: UserRole;
  balance: number;
  bonusBalance?: number;
  isStaff: boolean;
  isSeller?: boolean;
}

const ROLE_LABELS: Record<UserRole, string> = {
  member: "Thành viên",
  staff: "Nhân viên",
  admin: "Quản trị viên",
};

const MEMBER_NAV_ITEMS = [
  { href: "/account", label: "Tài khoản", mobileLabel: "Tài khoản", icon: UserCheck, exact: true },
  { href: "/orders", label: "Đơn hàng", mobileLabel: "Đơn hàng", icon: ShoppingBag, exact: false },
  { href: "/deposit", label: "Ví & Nạp tiền", mobileLabel: "Nạp ví", icon: Wallet, exact: false },
  { href: "/tickets", label: "Chat hỗ trợ", mobileLabel: "Hỗ trợ", icon: LifeBuoy, exact: false },
] as const;

export function MemberSidebar({
  username,
  fullName,
  role,
  balance,
  bonusBalance = 0,
  isStaff,
  isSeller = false,
}: MemberSidebarProps) {
  const pathname = usePathname() ?? "";
  const navInstanceId = useId();
  const cleanFullName = fullName?.trim() || null;
  const [walletOverride, setWalletOverride] = useState<{
    baseBalance: number;
    baseBonus: number;
    balance: number;
    bonusBalance: number;
  } | null>(null);

  const liveBalance =
    walletOverride &&
    walletOverride.baseBalance === balance &&
    walletOverride.baseBonus === bonusBalance
      ? walletOverride.balance
      : balance;
  const liveBonusBalance =
    walletOverride &&
    walletOverride.baseBalance === balance &&
    walletOverride.baseBonus === bonusBalance
      ? walletOverride.bonusBalance
      : bonusBalance;

  useEffect(() => {
    return subscribeWalletBalanceSync((detail) => {
      setWalletOverride((prev) => {
        const currentBal =
          prev &&
          prev.baseBalance === balance &&
          prev.baseBonus === bonusBalance
            ? prev.balance
            : balance;
        const currentBonus =
          prev &&
          prev.baseBalance === balance &&
          prev.baseBonus === bonusBalance
            ? prev.bonusBalance
            : bonusBalance;
        return {
          baseBalance: balance,
          baseBonus: bonusBalance,
          balance:
            typeof detail.balance === "number" ? detail.balance : currentBal,
          bonusBalance:
            typeof detail.bonusBalance === "number"
              ? detail.bonusBalance
              : currentBonus,
        };
      });
    });
  }, [balance, bonusBalance]);

  return (
    <aside
      aria-label="Khu vực thành viên"
      className="min-w-0 max-w-full space-y-4 lg:sticky lg:top-20 print:hidden"
    >
      {/* Mobile single-strip account summary (primary tabs live in MobileBottomNav to avoid duplicate navbars) */}
      <div className="min-w-0 max-w-full lg:hidden">
        <div className="vault-card flex min-w-0 max-w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 py-2 dark:border-[#272D3D]">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="truncate font-mono text-xs font-bold text-[var(--text-primary)]">
                @{username}
              </p>
              <span className="hidden text-[10.5px] text-slate-500 min-[390px]:inline">
                · {ROLE_LABELS[role] ?? role}
              </span>
            </div>
            <p className="mt-0.5 inline-flex items-center gap-1 font-mono text-xs font-bold text-[var(--accent-text,var(--accent-primary))] tabular-nums">
              <Wallet className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{liveBalance.toLocaleString("vi-VN")} ₫</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {isStaff && (
              <Link
                href={isSeller ? "/seller" : "/admin"}
                className="inline-flex h-8.5 shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-[11px] font-semibold text-[#1447E6] dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-blue-300"
              >
                <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isSeller ? "Seller" : "Admin"}</span>
              </Link>
            )}
            <Link
              href="/tickets"
              aria-current={pathname === "/tickets" || pathname.startsWith("/tickets/") ? "page" : undefined}
              className={cn(
                "inline-flex h-8.5 shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition",
                pathname === "/tickets" || pathname.startsWith("/tickets/")
                  ? "border-[var(--accent-primary)] bg-blue-50 text-[var(--accent-primary)] dark:bg-blue-500/15"
                  : "border-slate-200 bg-[var(--bg-primary)] text-slate-700 hover:border-[#1447E6]/40 dark:border-[#272D3D] dark:text-slate-200"
              )}
            >
              <LifeBuoy className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>Hỗ trợ</span>
            </Link>
            <form action={logoutAction}>
              <button
                type="submit"
                aria-label="Đăng xuất"
                title="Đăng xuất"
                className="vault-surface inline-flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-[var(--bg-primary)] text-rose-700 transition hover:border-rose-200 hover:bg-rose-500/10"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Desktop sticky sidebar */}
      <div className="vault-card hidden space-y-4 rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.08))] bg-[var(--bg-secondary)] p-4 lg:block">
        <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/12 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12)]">
            <UserCheck className="h-5 w-5 text-[var(--accent-text,var(--accent-primary))]" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-mono text-sm font-bold text-[var(--text-primary)]">
              @{username}
            </p>
            {cleanFullName && (
              <p className="truncate text-xs font-medium text-slate-800">
                {cleanFullName}
              </p>
            )}
            <p className="truncate text-[11px] text-slate-500">
              {isSeller ? "Seller (Đối tác)" : ROLE_LABELS[role] ?? role}
            </p>
          </div>
        </div>

        <div className="vault-surface commercial-grid-bg relative overflow-hidden rounded-xl border border-[var(--border-specular,rgba(255,255,255,0.14))] bg-[var(--bg-primary)]/90 p-3.5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]">
          <div className="relative z-10">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-medium text-slate-500">
                Số dư ví khả dụng
              </p>
              <Wallet
                className="h-3.5 w-3.5 text-[var(--accent-text,var(--accent-primary))]"
                aria-hidden="true"
              />
            </div>
            <p className="mt-1 font-mono text-lg font-bold tracking-tight text-[var(--text-primary)] tabular-nums">
              {liveBalance.toLocaleString("vi-VN")} ₫
            </p>
            {liveBonusBalance > 0 && (
              <p className="mt-0.5 text-[11px] text-emerald-700 tabular-nums">
                Thưởng khuyến mãi: {liveBonusBalance.toLocaleString("vi-VN")} ₫
              </p>
            )}
            <Link
              href="/deposit"
              className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid,var(--accent-primary))] px-3 text-xs font-semibold text-white transition hover:brightness-110"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Nạp tiền vào ví</span>
            </Link>
          </div>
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
                  "relative flex min-h-10 items-center gap-2.5 overflow-hidden rounded-xl px-3 py-2 text-xs font-medium transition-colors",
                  isActive
                    ? "text-slate-900"
                    : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                )}
              >
                {isActive && (
                  <GlidingPillIndicator
                    layoutId={`${navInstanceId}-member-desktop-pill`}
                    className="pointer-events-none absolute inset-0 rounded-xl border border-[var(--accent-primary)]/45 bg-[var(--accent-primary)]/16 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]"
                  />
                )}
                <Icon
                  className={cn(
                    "relative z-10 h-4 w-4 shrink-0 transition-colors",
                    isActive
                      ? "text-[var(--accent-text,var(--accent-primary))]"
                      : "text-slate-500"
                  )}
                  aria-hidden="true"
                />
                <span className="relative z-10">{item.label}</span>
              </Link>
            );
          })}

          {isStaff && (
            <Link
              href={isSeller ? "/seller" : "/admin"}
              className="mt-2 flex min-h-10 items-center gap-2.5 rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/10 px-3 py-2 text-xs font-semibold text-slate-900 transition-colors hover:bg-[var(--accent-primary)]/20"
            >
              <LayoutDashboard className="h-4 w-4 shrink-0 text-[var(--accent-text,var(--accent-primary))]" aria-hidden="true" />
              <span>{isSeller ? "Kênh đối tác Seller" : "Quản trị cửa hàng"}</span>
            </Link>
          )}
        </nav>

        <div className="border-t border-slate-200 pt-3">
          <form action={logoutAction}>
            <button
              type="submit"
              className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-500 transition-colors hover:bg-red-500/10 hover:text-rose-700"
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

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
import type { UserRole } from "@/lib/supabase/types";
import { cn } from "@/lib/utils/cn";

const WALLET_BALANCE_SYNC_EVENT = "hloi:wallet-balance-sync";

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
  { href: "/account", label: "Tài khoản", icon: UserCheck, exact: true },
  { href: "/orders", label: "Đơn hàng & Sản phẩm đã mua", icon: ShoppingBag, exact: false },
  { href: "/deposit", label: "Ví & Nạp tiền", icon: Wallet, exact: false },
  { href: "/tickets", label: "Chat hỗ trợ", icon: LifeBuoy, exact: false },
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
    const handleWalletSync = (event: Event) => {
      const custom = event as CustomEvent<{
        balance?: unknown;
        bonusBalance?: unknown;
      }>;
      const detail = custom.detail;
      if (detail && typeof detail === "object") {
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
      }
    };
    window.addEventListener(WALLET_BALANCE_SYNC_EVENT, handleWalletSync);
    return () => {
      window.removeEventListener(WALLET_BALANCE_SYNC_EVENT, handleWalletSync);
    };
  }, [balance, bonusBalance]);

  return (
    <aside
      aria-label="Khu vực thành viên"
      className="min-w-0 max-w-full space-y-4 lg:sticky lg:top-20 print:hidden"
    >
      {/* Mobile compact header & tabs */}
      <div className="min-w-0 max-w-full space-y-3 lg:hidden">
        <div className="vault-card min-w-0 max-w-full space-y-3 rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.08))] bg-[var(--bg-secondary)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate font-mono text-sm font-bold text-[var(--text-primary)]">
                @{username}
              </p>
              <p className="truncate text-xs text-slate-500">
                {cleanFullName ? `${cleanFullName} · ` : ""}
                <span className="text-[var(--accent-text,var(--accent-primary))]">
                  {ROLE_LABELS[role] ?? role}
                </span>
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Link
                href="/deposit"
                className="inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-[var(--accent-solid,var(--accent-primary))] px-3 text-xs font-semibold text-white transition hover:brightness-110 sm:px-3.5"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Nạp ví</span>
              </Link>
              <form action={logoutAction}>
                <button
                  type="submit"
                  aria-label="Đăng xuất"
                  title="Đăng xuất"
                  className="vault-surface inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-2.5 text-xs font-medium text-rose-700 transition hover:border-rose-200 hover:bg-rose-500/10"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Đăng xuất</span>
                </button>
              </form>
            </div>
          </div>

          <div className="vault-surface flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)]/85 px-3 py-2 text-xs">
            <span className="inline-flex min-w-0 items-center gap-1.5 text-slate-500">
              <Wallet
                className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text,var(--accent-primary))]"
                aria-hidden="true"
              />
              <span className="truncate">Số dư ví khả dụng</span>
            </span>
            <span className="shrink-0 font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
              {liveBalance.toLocaleString("vi-VN")} ₫
            </span>
          </div>
        </div>

        <nav
          aria-label="Điều hướng thành viên di động"
          className="flex max-w-full snap-x snap-proximity items-center gap-1.5 overflow-x-auto overscroll-x-contain pb-1"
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
                  "relative inline-flex min-h-10 shrink-0 snap-start whitespace-nowrap items-center gap-1.5 overflow-hidden rounded-xl border px-3.5 text-xs font-medium transition-colors",
                  isActive
                    ? "border-transparent text-slate-900"
                    : "vault-card border-[var(--border-subtle,rgba(255,255,255,0.08))] bg-[var(--bg-secondary)] text-slate-600 hover:border-slate-200"
                )}
              >
                {isActive && (
                  <GlidingPillIndicator
                    layoutId={`${navInstanceId}-member-mobile-pill`}
                    className="pointer-events-none absolute inset-0 rounded-xl border border-[var(--accent-primary)]/50 bg-[var(--accent-primary)]/16 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.1)]"
                  />
                )}
                <Icon
                  className="relative z-10 h-3.5 w-3.5 text-[var(--accent-text,var(--accent-primary))]"
                  aria-hidden="true"
                />
                <span className="relative z-10">{item.label}</span>
              </Link>
            );
          })}
          {isStaff && (
            <Link
              href={isSeller ? "/seller" : "/admin"}
              className="inline-flex min-h-10 shrink-0 snap-start whitespace-nowrap items-center gap-1.5 rounded-xl border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/12 px-3.5 text-xs font-semibold text-slate-900"
            >
              <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isSeller ? "Kênh Seller" : "Quản trị"}</span>
            </Link>
          )}
        </nav>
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

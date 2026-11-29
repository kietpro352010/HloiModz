"use client";

import {
  ArrowLeft,
  History,
  LayoutDashboard,
  Loader2,
  Package,
  Palette,
  Settings,
  ShoppingBag,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { UserRole } from "@/lib/supabase/types";
import { cn } from "@/lib/utils/cn";

interface AdminNavProps {
  role: UserRole;
  email: string;
}

const ADMIN_NAV_ITEMS = [
  { href: "/admin", label: "Tổng quan", icon: LayoutDashboard, exact: true },
  { href: "/admin/products", label: "Sản phẩm & Key", icon: Package, exact: false },
  { href: "/admin/users", label: "Người dùng", icon: Users, exact: false },
  { href: "/admin/orders", label: "Đơn hàng", icon: ShoppingBag, exact: false },
  { href: "/admin/transactions", label: "Giao dịch & Audit", icon: History, exact: false },
  { href: "/admin/appearance", label: "Giao diện & Nhạc", icon: Palette, exact: false },
  { href: "/admin/settings", label: "Cài đặt", icon: Settings, exact: false },
] as const;

export function AdminNav({ role, email }: AdminNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [optimisticHref, setOptimisticHref] = useState<string | null>(null);
  const effectivePath = isPending && optimisticHref ? optimisticHref : pathname;

  return (
    <div className="border-b border-white/10 bg-[#0F0B1A]/75">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <nav
          aria-label="Điều hướng quản trị"
          aria-busy={isPending}
          className="flex flex-wrap items-center gap-1.5"
        >
          {ADMIN_NAV_ITEMS.map((item) => {
            const isActive = item.exact
              ? effectivePath === item.href
              : effectivePath === item.href ||
                effectivePath.startsWith(`${item.href}/`);
            const isLoadingTab = isPending && optimisticHref === item.href;
            const Icon = item.icon;

            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                onClick={(e) => {
                  if (
                    e.metaKey ||
                    e.ctrlKey ||
                    e.shiftKey ||
                    e.altKey ||
                    e.button !== 0
                  ) {
                    return;
                  }
                  if (pathname === item.href) return;
                  e.preventDefault();
                  setOptimisticHref(item.href);
                  startTransition(() => {
                    router.push(item.href);
                  });
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors",
                  isActive
                    ? "border-[#A855F7]/60 bg-[#A855F7]/20 text-white"
                    : "border-white/10 bg-[#06060A]/60 text-slate-300 hover:border-white/25 hover:text-white"
                )}
              >
                {isLoadingTab ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin text-[#c084fc]"
                    aria-hidden="true"
                  />
                ) : (
                  <Icon
                    className={cn(
                      "h-3.5 w-3.5",
                      isActive ? "text-[#c084fc]" : "text-slate-400"
                    )}
                    aria-hidden="true"
                  />
                )}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-end">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="max-w-[180px] truncate sm:hidden">{email}</span>
            <span className="rounded-full border border-[#A855F7]/30 bg-[#A855F7]/15 px-2.5 py-0.5 font-mono text-[11px] uppercase text-[#c084fc]">
              {role}
            </span>
          </div>

          <Link
            href="/store"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#06060A] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-[#A855F7]/40 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[#A855F7]" aria-hidden="true" />
            <span>Quay lại cửa hàng</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

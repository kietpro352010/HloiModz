"use client";

import {
  Bell,
  Command,
  History,
  KeyRound,
  LayoutDashboard,
  MessageSquare,
  Package,
  Palette,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Store,
  TicketPercent,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { AdminNavPendingCounts } from "@/components/admin/AdminNav";
import { isSellerProfile } from "@/lib/auth/roles";
import type { StaffPermissionKey, UserRole } from "@/lib/supabase/types";

interface AdminCommandItem {
  id: string;
  label: string;
  hint: string;
  href: string;
  group: "Vận hành" | "Cửa hàng" | "Cấu hình" | "Thao tác nhanh";
  keywords: string;
  icon: typeof LayoutDashboard;
  requiredAnyPermissions?: readonly StaffPermissionKey[];
  ownerOnly?: boolean;
  sellerHref?: string;
  sellerAllowed?: boolean;
  badgeCount?: number;
}

export interface AdminQuickCommandBarProps {
  role: UserRole;
  staffPermissions?: Partial<Record<StaffPermissionKey, boolean>>;
  isSeller?: boolean;
  pendingCounts?: AdminNavPendingCounts;
  compactTrigger?: boolean;
}

export function AdminQuickCommandBar({
  role,
  staffPermissions,
  isSeller = false,
  pendingCounts,
  compactTrigger = false,
}: AdminQuickCommandBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const inputId = useId();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const safePerms = useMemo(() => staffPermissions ?? {}, [staffPermissions]);
  const effectiveIsSeller =
    Boolean(isSeller) ||
    isSellerProfile({ role, staff_permissions: safePerms });
  const isOwnerAdmin = role === "admin";

  const orderCount = Math.max(0, pendingCounts?.orders ?? 0);
  const depositCount = Math.max(0, pendingCounts?.deposits ?? 0);
  const unmatchedCount = Math.max(0, pendingCounts?.unmatchedTransfers ?? 0);
  const ticketCount = Math.max(0, pendingCounts?.tickets ?? 0);
  const sellerPendingCount = Math.max(0, pendingCounts?.sellerPendingProducts ?? 0);

  const allItems = useMemo<AdminCommandItem[]>(() => {
    const raw: AdminCommandItem[] = [
      {
        id: "dashboard",
        label: effectiveIsSeller ? "Tổng quan Seller" : "Tổng quan Quản trị",
        hint: "Hàng đợi xử lý, KPI doanh thu & thống kê",
        href: effectiveIsSeller ? "/seller" : "/admin",
        group: "Vận hành",
        keywords: "tong quan dashboard kpi bieu do thong ke",
        icon: LayoutDashboard,
        sellerAllowed: true,
      },
      {
        id: "orders",
        label: effectiveIsSeller ? "Đơn hàng của tôi" : "Đơn hàng & Giao đơn thủ công",
        hint: "Xử lý đơn cày thuê, giao hàng & hoàn tiền",
        href: effectiveIsSeller ? "/seller/orders" : "/admin/transactions?tab=orders",
        group: "Vận hành",
        keywords: "don hang order giao don cay thue hoan tien",
        icon: History,
        requiredAnyPermissions: ["manage_orders"],
        sellerAllowed: true,
        badgeCount: orderCount,
      },
      {
        id: "deposits",
        label: "Duyệt nạp ví & Thẻ cào",
        hint: "Duyệt lệnh VietQR, thẻ cào 75% & đối soát",
        href: "/admin/transactions?tab=deposits",
        group: "Vận hành",
        keywords: "nap vi deposit the cao vietqr sepay",
        icon: Wallet,
        requiredAnyPermissions: ["manage_deposits"],
        badgeCount: depositCount,
      },
      {
        id: "unmatched",
        label: "Chuyển khoản lệch / chưa khớp",
        hint: "Khớp lệnh chuyển khoản sai nội dung vào ví khách",
        href: "/admin/transactions?tab=unmatched",
        group: "Vận hành",
        keywords: "lech unmatched chuyen khoan doi soat",
        icon: ShieldCheck,
        requiredAnyPermissions: ["manage_deposits"],
        badgeCount: unmatchedCount,
      },
      {
        id: "tickets",
        label: "Chat hỗ trợ & Ticket",
        hint: "Trả lời tin nhắn khách hàng & bảo hành",
        href: "/admin/tickets",
        group: "Vận hành",
        keywords: "ho tro ticket chat bao hanh khieu nai",
        icon: MessageSquare,
        requiredAnyPermissions: ["manage_orders"],
        badgeCount: ticketCount,
      },
      {
        id: "products",
        label: "Sản phẩm & Gói dịch vụ",
        hint: "Quản lý sản phẩm, giá bán, tồn kho & bộ mẫu Blox Fruits",
        href: effectiveIsSeller ? "/seller/products" : "/admin/products",
        group: "Cửa hàng",
        keywords: "san pham product blox fruits cay thue acc goi",
        icon: Package,
        requiredAnyPermissions: ["manage_products", "manage_keys", "manage_reviews"],
        sellerAllowed: true,
      },
      {
        id: "keys",
        label: "Kho hàng tự động & Kho tạo sẵn",
        hint: "Nạp kho Acc/Key tự động, gán kho vào sản phẩm",
        href: effectiveIsSeller
          ? "/seller/products?tab=keys"
          : "/admin/products?tab=keys",
        group: "Cửa hàng",
        keywords: "kho hang key pool acc tu dong nap kho",
        icon: KeyRound,
        requiredAnyPermissions: ["manage_keys"],
        sellerAllowed: true,
      },
      {
        id: "coupons",
        label: "Mã giảm giá (Voucher)",
        hint: "Tạo & quản lý voucher giảm giá theo % hoặc VND",
        href: effectiveIsSeller ? "/seller/coupons" : "/admin/coupons",
        group: "Cửa hàng",
        keywords: "voucher ma giam gia coupon khuyen mai",
        icon: TicketPercent,
        requiredAnyPermissions: ["manage_products"],
        sellerAllowed: true,
      },
      {
        id: "users",
        label: "Khách hàng & Số dư ví",
        hint: "Tìm thành viên, cộng/trừ ví, khóa/xóa & phân quyền",
        href: "/admin/users",
        group: "Cửa hàng",
        keywords: "khach hang user thanh vien vi khoa xoa phan quyen",
        icon: Users,
        requiredAnyPermissions: ["manage_users"],
      },
      {
        id: "sellers",
        label: "Quản lý Đối tác Seller",
        hint: "Duyệt sản phẩm Seller, quyết toán & quản lý 360°",
        href: "/admin/sellers",
        group: "Cửa hàng",
        keywords: "doi tac seller duyet san pham quyet toan cong tien",
        icon: Store,
        requiredAnyPermissions: ["manage_products", "manage_orders", "manage_users"],
        badgeCount: sellerPendingCount,
      },
      {
        id: "appearance",
        label: "Giao diện, Banner & Thông báo Popup",
        hint: "Chỉnh Trang chủ, nút Zalo/Discord, FAQ & Popup",
        href: "/admin/appearance",
        group: "Cấu hình",
        keywords: "giao dien banner hero popup thong bao zalo discord faq",
        icon: Palette,
        requiredAnyPermissions: ["manage_theme", "manage_music"],
      },
      {
        id: "settings",
        label: "Cài đặt Shop, VietQR & Bot cảnh báo",
        hint: "Tên/Logo, Ngân hàng SePay/VietQR, Chính sách & Telegram",
        href: "/admin/settings",
        group: "Cấu hình",
        keywords: "cai dat settings ngan hang vietqr sepay logo telegram discord",
        icon: Settings,
        requiredAnyPermissions: ["manage_settings"],
      },
      {
        id: "quick_stock_alert",
        label: "Lọc nhanh sản phẩm sắp hết / hết hàng",
        hint: "Xem ngay các gói cần nạp kho hoặc mở bán lại",
        href: effectiveIsSeller
          ? "/seller/products?mode=stock_alert"
          : "/admin/products?mode=stock_alert",
        group: "Thao tác nhanh",
        keywords: "het hang sap het kho yeu stock alert",
        icon: Plus,
        requiredAnyPermissions: ["manage_products", "manage_keys"],
        sellerAllowed: true,
      },
      {
        id: "quick_audit",
        label: "Nhật ký hệ thống (Audit Log)",
        hint: "Kiểm tra lịch sử thao tác quản trị & biến động",
        href: "/admin/transactions?tab=audit",
        group: "Thao tác nhanh",
        keywords: "nhat ky audit log lich su bao mat",
        icon: Bell,
        ownerOnly: true,
      },
    ];

    return raw.filter((item) => {
      if (isOwnerAdmin) return true;
      if (item.ownerOnly) return false;
      if (effectiveIsSeller) return Boolean(item.sellerAllowed);
      if (!item.requiredAnyPermissions) return true;
      return item.requiredAnyPermissions.some((perm) => Boolean(safePerms[perm]));
    });
  }, [
    effectiveIsSeller,
    isOwnerAdmin,
    safePerms,
    orderCount,
    depositCount,
    unmatchedCount,
    ticketCount,
    sellerPendingCount,
  ]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.hint.toLowerCase().includes(q) ||
        item.keywords.includes(q)
    );
  }, [allItems, query]);

  const safeActiveIndex =
    filteredItems.length > 0
      ? Math.min(activeIndex, filteredItems.length - 1)
      : 0;

  const closeDialog = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActiveIndex(0);
  }, []);

  const selectItem = useCallback(
    (item: AdminCommandItem) => {
      closeDialog();
      if (pathname !== item.href) {
        router.push(item.href);
      }
    },
    [closeDialog, pathname, router]
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open && typeof dialog.showModal === "function") {
        dialog.showModal();
      }
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    } else if (dialog.open && typeof dialog.close === "function") {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        // AdminLayout mounts a desktop instance (lg:flex) and AdminNav mounts a mobile instance (lg:hidden).
        // Gate the shortcut to whichever instance matches the active viewport so only one <dialog> opens.
        if (typeof window.matchMedia === "function") {
          const isDesktop = window.matchMedia("(min-width: 1024px)").matches;
          if (compactTrigger && isDesktop) return;
          if (!compactTrigger && !isDesktop) return;
        }
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleGlobalKey);
    return () => window.removeEventListener("keydown", handleGlobalKey);
  }, [compactTrigger]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.key === "Process") return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filteredItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filteredItems.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filteredItems.length > 0) {
        setActiveIndex(
          (prev) => (prev - 1 + filteredItems.length) % filteredItems.length
        );
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filteredItems[safeActiveIndex];
      if (target) selectItem(target);
    }
  };

  return (
    <>
      <button
        type="button"
        data-testid="admin-command-trigger"
        onClick={() => setOpen(true)}
        aria-label="Mở tìm kiếm và chuyển nhanh mục quản trị (Ctrl+K)"
        className={
          compactTrigger
            ? "inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#161F33] dark:text-slate-200"
            : "inline-flex h-8 w-64 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 text-xs text-slate-500 transition hover:border-[var(--accent-primary)]/50 hover:text-slate-800 dark:border-[#272D3D] dark:text-slate-300"
        }
      >
        {compactTrigger ? (
          <Search className="h-4 w-4" aria-hidden="true" />
        ) : (
          <>
            <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
              <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="truncate">Chuyển nhanh mục quản trị...</span>
            </span>
            <kbd className="inline-flex shrink-0 items-center gap-0.5 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-400">
              <Command className="h-2.5 w-2.5" aria-hidden="true" />
              <span>K</span>
            </kbd>
          </>
        )}
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClose={closeDialog}
        onClick={(e) => {
          if (e.target === dialogRef.current) {
            closeDialog();
          }
        }}
        className="m-auto w-[min(92vw,34rem)] overflow-hidden rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-0 text-[var(--text-primary)] shadow-2xl backdrop:bg-slate-900/50 backdrop:backdrop-blur-xs dark:border-[#272D3D]"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 px-3.5 py-2.5 dark:border-[#272D3D]">
          <Search className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
          <label htmlFor={inputId} className="visually-hidden">
            <span id={titleId}>Tìm và chuyển nhanh chức năng quản trị</span>
          </label>
          <input
            ref={inputRef}
            id={inputId}
            data-testid="admin-command-input"
            type="search"
            value={query}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Nhập tên mục: sản phẩm, đơn hàng, nạp ví, seller, vietqr..."
            className="h-9 min-w-0 flex-1 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-slate-400 focus:outline-none sm:text-sm"
          />
          <button
            type="button"
            onClick={closeDialog}
            aria-label="Đóng hộp thoại chuyển nhanh"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[min(65dvh,26rem)] overflow-y-auto overscroll-contain p-2">
          {filteredItems.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-slate-500">
              Không tìm thấy mục phù hợp với &ldquo;{query.trim()}&rdquo;.
            </p>
          ) : (
            <ul role="listbox" aria-label="Danh sách mục quản trị" className="space-y-1">
              {filteredItems.map((item, idx) => {
                const Icon = item.icon;
                const active = idx === safeActiveIndex;
                return (
                  <li key={item.id} role="option" aria-selected={active}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => selectItem(item)}
                      className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left transition ${
                        active
                          ? "bg-[var(--accent-primary)]/12 text-[var(--accent-primary)] dark:bg-[#3B82F6]/20 dark:text-[#93C5FD]"
                          : "text-slate-700 hover:bg-slate-100/80 dark:text-slate-200 dark:hover:bg-white/5"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                            active
                              ? "border-[var(--accent-primary)]/30 bg-white dark:bg-[#0D1321]"
                              : "border-slate-200 bg-slate-50 dark:border-[#272D3D] dark:bg-[#0D1321]"
                          }`}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-semibold">
                            {item.label}
                          </span>
                          <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {item.hint}
                          </span>
                        </span>
                      </span>

                      <span className="flex shrink-0 items-center gap-1.5">
                        {item.badgeCount && item.badgeCount > 0 ? (
                          <span className="rounded-full border border-amber-200 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-800 tabular-nums dark:border-amber-500/35 dark:text-amber-300">
                            {item.badgeCount}
                          </span>
                        ) : null}
                        <span className="hidden rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-400 sm:inline dark:border-[#272D3D]">
                          {item.group}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/80 px-3.5 py-2 text-[10.5px] text-slate-500 dark:border-[#272D3D] dark:bg-[#0D1321]/80">
          <span>↑↓ để di chuyển · Enter để mở · Esc để đóng</span>
          <span className="font-mono">Ctrl + K</span>
        </div>
      </dialog>
    </>
  );
}

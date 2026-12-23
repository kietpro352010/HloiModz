"use client";

import {
  Ban,
  Coins,
  Eye,
  History,
  KeyRound,
  LifeBuoy,
  Search,
  Shield,
  ShoppingBag,
  Trash2,
  Unlock,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  adminAdjustBalanceAction,
  adminDeleteUserAction,
  adminResetUserPasswordAction,
  adminSetUserBanAction,
  adminUpdateUserRoleAction,
  getAdminCustomerOverviewAction,
  type AdminCustomerOverview,
} from "@/app/admin/users/actions";
import { AdminDialog } from "@/components/admin/AdminDialog";
import { AdminFeedbackBanner } from "@/components/admin/AdminFeedbackBanner";
import { PaginationBar } from "@/components/shared/PaginationBar";
import {
  getUserRoleBadgeLabel,
  isSellerProfile,
  resolveAdminUiRole,
  type AdminUiRole,
} from "@/lib/auth/roles";
import { formatAccountHandle } from "@/lib/auth/username";
import type { OrderStatus, Profile } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE } from "@/lib/utils/pagination";
import {
  DEPOSIT_STATUS_LABELS,
  WALLET_TRANSACTION_TYPE_LABELS,
} from "@/lib/constants/payment";

function getRoleBadgeClassName(profile: Pick<Profile, "role" | "staff_permissions">): string {
  if (profile.role === "admin") {
    return "border-[#1447E6]/35 bg-[#1447E6]/15 text-[#1447E6]";
  }
  if (isSellerProfile(profile) || profile.role === "staff") {
    return "border-sky-200 bg-cyan-500/15 text-sky-700";
  }
  return "border-slate-200 bg-slate-50 text-slate-600";
}

const CUSTOMER_ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending_approval: "Chờ duyệt",
  in_progress: "Đang xử lý",
  completed: "Hoàn tất",
  refunded: "Đã hoàn tiền",
};

export interface AdminUserSummaryStats {
  totalDepositedVnd: number;
  totalSpentVnd: number;
  completedOrdersCount: number;
  pendingOrdersCount: number;
}

interface UsersAdminClientProps {
  users: Profile[];
  userStats?: Record<string, AdminUserSummaryStats>;
  currentUserId: string;
  isAdmin: boolean;
  permissions?: {
    canOrders?: boolean;
    canDeposits?: boolean;
    canLedger?: boolean;
  };
  searchQuery: string;
  roleFilter: string;
  bannedFilter: string;
  currentPage: number;
  totalPages: number;
  totalItems: number;
}

const EMPTY_USER_STATS: AdminUserSummaryStats = {
  totalDepositedVnd: 0,
  totalSpentVnd: 0,
  completedOrdersCount: 0,
  pendingOrdersCount: 0,
};

function formatShortVnDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

export function UsersAdminClient({
  users,
  userStats = {},
  currentUserId,
  isAdmin,
  permissions,
  searchQuery,
  roleFilter,
  bannedFilter,
  currentPage,
  totalPages,
  totalItems,
}: UsersAdminClientProps) {
  const router = useRouter();
  const canOrders = permissions?.canOrders ?? true;
  const canDeposits = permissions?.canDeposits ?? true;
  const canLedger = permissions?.canLedger ?? true;
  const [isPending, startTransition] = useTransition();
  const [searchInput, setSearchInput] = useState(searchQuery);
  const [roleSelect, setRoleSelect] = useState(roleFilter);
  const [bannedSelect, setBannedSelect] = useState(bannedFilter);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Ban Modal
  const [banTarget, setBanTarget] = useState<Profile | null>(null);
  const [banReason, setBanReason] = useState("");

  // Balance Modal
  const [balanceTarget, setBalanceTarget] = useState<Profile | null>(null);
  const [balanceDelta, setBalanceDelta] = useState("");
  const [balanceIsBonus, setBalanceIsBonus] = useState(true);
  const [balanceReason, setBalanceReason] = useState("");

  // Role Modal
  const [roleTarget, setRoleTarget] = useState<Profile | null>(null);
  const [nextRole, setNextRole] = useState<AdminUiRole>("member");
  const [roleReason, setRoleReason] = useState("");

  // Reset Password Modal
  const [pwTarget, setPwTarget] = useState<Profile | null>(null);
  const [pwNewValue, setPwNewValue] = useState("");
  const [pwReason, setPwReason] = useState("");

  // Delete Account Modal
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null);
  const [deleteReason, setDeleteReason] = useState("");

  // Customer 360 Profile Modal (v9.0)
  const [profileTarget, setProfileTarget] = useState<Profile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileOverview, setProfileOverview] =
    useState<AdminCustomerOverview | null>(null);
  const [profileTab, setProfileTab] = useState<
    "orders" | "deposits" | "transactions" | "tickets"
  >("orders");

  const openCustomerProfileModal = async (u: Profile) => {
    setProfileTarget(u);
    setProfileTab("orders");
    setProfileOverview(null);
    setProfileError(null);
    setProfileLoading(true);
    try {
      const res = await getAdminCustomerOverviewAction(u.id);
      if (!res.ok || !res.overview) {
        setProfileError(res.message ?? "Không thể tải hồ sơ khách hàng.");
      } else {
        setProfileOverview(res.overview);
      }
    } catch {
      setProfileError("Lỗi kết nối khi tải hồ sơ khách hàng.");
    } finally {
      setProfileLoading(false);
    }
  };

  const pushFilters = (overrides?: {
    q?: string;
    role?: string;
    banned?: string;
  }) => {
    const params = new URLSearchParams();
    const qVal = (overrides?.q ?? searchInput).trim();
    const roleVal = overrides?.role ?? roleSelect;
    const bannedVal = overrides?.banned ?? bannedSelect;

    if (qVal) params.set("q", qVal);
    if (roleVal) params.set("role", roleVal);
    if (bannedVal) params.set("banned", bannedVal);
    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `/admin/users?${qs}` : "/admin/users", {
        scroll: false,
      });
    });
  };

  const handleBanSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!banTarget) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await adminSetUserBanAction({
        targetUserId: banTarget.id,
        isBanned: !banTarget.is_banned,
        reason: banReason,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setBanTarget(null);
        setBanReason("");
        router.refresh();
      }
    });
  };

  const handleBalanceSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!balanceTarget) return;
    setFeedback(null);
    const amount = Number.parseInt(balanceDelta, 10);

    startTransition(async () => {
      const res = await adminAdjustBalanceAction({
        targetUserId: balanceTarget.id,
        amount: Number.isFinite(amount) ? amount : 0,
        reason: balanceReason,
        isBonus: balanceIsBonus,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setBalanceTarget(null);
        setBalanceDelta("");
        setBalanceIsBonus(true);
        setBalanceReason("");
        router.refresh();
      }
    });
  };

  const handleRoleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!roleTarget) return;
    setFeedback(null);

    startTransition(async () => {
      const res = await adminUpdateUserRoleAction({
        targetUserId: roleTarget.id,
        role: nextRole,
        reason: roleReason,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setRoleTarget(null);
        setRoleReason("");
        router.refresh();
      }
    });
  };

  const handleDeleteUserSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!deleteTarget) return;
    setFeedback(null);

    startTransition(async () => {
      const res = await adminDeleteUserAction({
        targetUserId: deleteTarget.id,
        reason: deleteReason,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setDeleteTarget(null);
        setDeleteReason("");
        router.refresh();
      }
    });
  };

  const handleResetPasswordSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!pwTarget) return;
    setFeedback(null);

    startTransition(async () => {
      const res = await adminResetUserPasswordAction({
        targetUserId: pwTarget.id,
        newPassword: pwNewValue,
        reason: pwReason,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setPwTarget(null);
        setPwNewValue("");
        setPwReason("");
        router.refresh();
      }
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Quản lý Người dùng &amp; Phân quyền
        </h1>
        <p className="text-xs text-slate-500">
          Quản lý tài khoản khách hàng, Seller (Đối tác bán hàng) &amp; Quản trị viên: khóa/mở khóa, đổi mật khẩu, điều chỉnh ví, phân quyền và xóa tài khoản.
        </p>
      </div>

      <AdminFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Filter Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          pushFilters();
        }}
        className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4"
      >
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm theo tên đăng nhập hoặc tên hiển thị..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-500"
          />
        </div>

        <select
          aria-label="Lọc vai trò"
          value={roleSelect}
          onChange={(e) => {
            setRoleSelect(e.target.value);
            pushFilters({ role: e.target.value });
          }}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900"
        >
          <option value="">Tất cả vai trò</option>
          <option value="member">Khách hàng</option>
          <option value="seller">Seller (Đối tác)</option>
          <option value="admin">Quản trị viên</option>
        </select>

        <select
          aria-label="Lọc trạng thái khóa"
          value={bannedSelect}
          onChange={(e) => {
            setBannedSelect(e.target.value);
            pushFilters({ banned: e.target.value });
          }}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="false">Đang hoạt động</option>
          <option value="true">Đã bị khóa</option>
        </select>

        <button
          type="submit"
          className="rounded-xl border border-[#1447E6]/40 bg-[#1447E6]/20 px-4 py-2 text-xs font-semibold text-slate-900"
        >
          Lọc
        </button>

        {(searchQuery || roleFilter || bannedFilter) && (
          <Link
            href="/admin/users"
            onClick={() => {
              setSearchInput("");
              setRoleSelect("");
              setBannedSelect("");
            }}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600"
          >
            Đặt lại
          </Link>
        )}
      </form>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        {users.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            Không tìm thấy người dùng nào phù hợp.
          </p>
        ) : (
          <>
            {/* Mobile cards */}
            <div className="space-y-3 md:hidden">
              {users.map((u) => {
                const isSelf = u.id === currentUserId;
                const handle = formatAccountHandle(u);
                const st = userStats[u.id] ?? EMPTY_USER_STATS;
                return (
                  <div
                    key={u.id}
                    className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-mono font-semibold text-slate-900">
                          @{handle}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          Tham gia: {formatShortVnDate(u.created_at)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <span className="block font-mono font-bold text-[#1447E6] tabular-nums">
                          {u.balance.toLocaleString("vi-VN")} ₫
                        </span>
                        {(u.bonus_balance ?? 0) > 0 && (
                          <span className="block font-mono text-[10px] text-amber-800 tabular-nums">
                            KM: {(u.bonus_balance ?? 0).toLocaleString("vi-VN")} ₫
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-slate-200 bg-white p-2 text-[11px]">
                      <div>
                        <span className="block text-slate-500">Đã nạp</span>
                        <span className="font-mono text-emerald-700 tabular-nums">
                          {st.totalDepositedVnd.toLocaleString("vi-VN")} ₫
                        </span>
                      </div>
                      <div>
                        <span className="block text-slate-500">Đã tiêu</span>
                        <span className="font-mono text-sky-700 tabular-nums">
                          {st.totalSpentVnd.toLocaleString("vi-VN")} ₫
                        </span>
                      </div>
                      <div>
                        <span className="block text-slate-500">Đơn xong</span>
                        <span className="font-mono text-slate-900 tabular-nums">
                          {st.completedOrdersCount} đơn
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 ${getRoleBadgeClassName(u)}`}
                      >
                        {getUserRoleBadgeLabel(u)}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 ${
                          u.is_banned
                            ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                            : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        {u.is_banned ? "Bị khóa" : "Hoạt động"}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void openCustomerProfileModal(u)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#1447E6]/35 bg-[#1447E6]/15 px-2.5 py-1 font-medium text-[#1447E6] hover:bg-slate-100"
                      >
                        <Eye className="h-3 w-3" />
                        <span>Hồ sơ 360°</span>
                      </button>
                      {canOrders && (
                        <Link
                          href={`/admin/transactions?tab=orders&q=${encodeURIComponent(handle)}`}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-800 hover:border-slate-300"
                        >
                          Đơn hàng
                        </Link>
                      )}
                      {canLedger && (
                        <Link
                          href={`/admin/transactions?tab=ledger&q=${encodeURIComponent(handle)}`}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-800 hover:border-slate-300"
                        >
                          Giao dịch
                        </Link>
                      )}
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => {
                          setFeedback(null);
                          setBanTarget(u);
                          setBanReason("");
                        }}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-slate-800 disabled:opacity-40"
                      >
                        {u.is_banned ? "Mở khóa" : "Khóa"}
                      </button>
                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setFeedback(null);
                              setBalanceTarget(u);
                              setBalanceDelta("");
                              setBalanceIsBonus(true);
                              setBalanceReason("");
                            }}
                            className="rounded-lg border border-blue-200 bg-blue-500/10 px-2.5 py-1 text-[#1447E6]"
                          >
                            Điều chỉnh ví
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFeedback(null);
                              setPwTarget(u);
                              setPwNewValue("");
                              setPwReason("");
                            }}
                            className="rounded-lg border border-amber-200 bg-amber-500/10 px-2.5 py-1 text-amber-800"
                          >
                            Đổi MK
                          </button>
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => {
                              setFeedback(null);
                              setRoleTarget(u);
                              setNextRole(resolveAdminUiRole(u));
                              setRoleReason("");
                            }}
                            className="rounded-lg border border-[#1447E6]/30 bg-[#1447E6]/15 px-2.5 py-1 text-[#1447E6] disabled:opacity-40"
                          >
                            Phân quyền
                          </button>
                          <button
                            type="button"
                            disabled={isSelf || u.role === "admin"}
                            onClick={() => {
                              setFeedback(null);
                              setDeleteTarget(u);
                              setDeleteReason("");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-red-500/10 px-2.5 py-1 text-rose-700 disabled:opacity-40"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Xóa</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 uppercase text-slate-500">
                    <th scope="col" className="py-2.5 pr-4 font-medium">Tài khoản</th>
                    <th scope="col" className="py-2.5 pr-4 font-medium">Số dư ví</th>
                    <th scope="col" className="py-2.5 pr-4 font-medium">Tổng nạp / Chi tiêu</th>
                    <th scope="col" className="py-2.5 pr-4 font-medium">Đơn &amp; Trạng thái</th>
                    <th scope="col" className="py-2.5 text-right font-medium">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {users.map((u) => {
                    const isSelf = u.id === currentUserId;
                    const handle = formatAccountHandle(u);
                    const st = userStats[u.id] ?? EMPTY_USER_STATS;
                    return (
                      <tr key={u.id} className="text-slate-800">
                        <td className="py-3 pr-4 align-top">
                          <div className="flex flex-wrap items-center gap-1.5 font-mono font-semibold text-slate-900">
                            <span>@{handle}</span>
                            {isSelf && (
                              <span className="rounded bg-slate-100/80 px-1.5 py-0.5 text-[10px] font-sans text-slate-600">
                                Bạn
                              </span>
                            )}
                            <span
                              className={`rounded-full border px-2 py-0.5 font-sans text-[10px] font-medium ${getRoleBadgeClassName(u)}`}
                            >
                              {getUserRoleBadgeLabel(u)}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            Tham gia: {formatShortVnDate(u.created_at)}
                          </div>
                        </td>
                        <td className="py-3 pr-4 align-top font-mono font-semibold text-[#1447E6] tabular-nums">
                          <div>{u.balance.toLocaleString("vi-VN")} ₫</div>
                          {(u.bonus_balance ?? 0) > 0 && (
                            <div className="mt-0.5 text-[10px] font-normal text-amber-800">
                              Ví KM: {(u.bonus_balance ?? 0).toLocaleString("vi-VN")} ₫
                            </div>
                          )}
                        </td>
                        <td className="py-3 pr-4 align-top font-mono text-[11px] tabular-nums">
                          <div className="text-emerald-700">
                            Nạp: {st.totalDepositedVnd.toLocaleString("vi-VN")} ₫
                          </div>
                          <div className="mt-0.5 text-sky-700">
                            Tiêu: {st.totalSpentVnd.toLocaleString("vi-VN")} ₫
                          </div>
                        </td>
                        <td className="py-3 pr-4 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[11px] ${
                                u.is_banned
                                  ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                              }`}
                            >
                              {u.is_banned ? "Bị khóa" : "Hoạt động"}
                            </span>
                            <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                              {st.completedOrdersCount} đơn xong
                            </span>
                            {st.pendingOrdersCount > 0 && (
                              <span className="rounded-full border border-amber-200 bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-800">
                                {st.pendingOrdersCount} chờ
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 text-right align-top">
                          <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void openCustomerProfileModal(u)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#1447E6]/35 bg-[#1447E6]/15 px-2.5 py-1.5 font-medium text-[#1447E6] hover:bg-slate-100"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>Chi tiết</span>
                            </button>
                            <button
                              type="button"
                              disabled={isSelf}
                              onClick={() => {
                                setFeedback(null);
                                setBanTarget(u);
                                setBanReason("");
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800 hover:border-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              {u.is_banned ? (
                                <Unlock className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Ban className="h-3.5 w-3.5 text-red-400" />
                              )}
                              <span>{u.is_banned ? "Mở khóa" : "Khóa"}</span>
                            </button>

                            {isAdmin && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFeedback(null);
                                    setBalanceTarget(u);
                                    setBalanceDelta("");
                                    setBalanceIsBonus(true);
                                    setBalanceReason("");
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-500/10 px-2.5 py-1.5 text-[#1447E6] hover:bg-blue-500/20"
                                >
                                  <Coins className="h-3.5 w-3.5" />
                                  <span>Số dư</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFeedback(null);
                                    setPwTarget(u);
                                    setPwNewValue("");
                                    setPwReason("");
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-500/10 px-2.5 py-1.5 text-amber-800 hover:bg-amber-500/20"
                                >
                                  <KeyRound className="h-3.5 w-3.5" />
                                  <span>Đổi MK</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isSelf}
                                  onClick={() => {
                                    setFeedback(null);
                                    setRoleTarget(u);
                                    setNextRole(resolveAdminUiRole(u));
                                    setRoleReason("");
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#1447E6]/30 bg-[#1447E6]/15 px-2.5 py-1.5 text-[#1447E6] hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  <Shield className="h-3.5 w-3.5" />
                                  <span>Phân quyền</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isSelf || u.role === "admin"}
                                  title={
                                    u.role === "admin"
                                      ? "Không thể xóa trực tiếp Quản trị viên. Hãy hạ quyền trước."
                                      : "Xóa tài khoản"
                                  }
                                  onClick={() => {
                                    setFeedback(null);
                                    setDeleteTarget(u);
                                    setDeleteReason("");
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-red-500/10 px-2.5 py-1.5 text-rose-700 hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Xóa</span>
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        <PaginationBar
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={totalItems}
          pageSize={DEFAULT_PAGE_SIZE}
          basePath="/admin/users"
          queryParams={{
            q: searchQuery || undefined,
            role: roleFilter || undefined,
            banned: bannedFilter || undefined,
          }}
        />
      </section>

      {/* Ban / Unban Modal */}
      <AdminDialog
        open={Boolean(banTarget)}
        onClose={() => {
          setBanTarget(null);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-md"
        title={banTarget?.is_banned ? "Mở khóa tài khoản" : "Khóa tài khoản"}
      >
        {banTarget && (
          <form onSubmit={handleBanSubmit} className="space-y-4 text-xs">
            {feedback?.type === "error" && (
              <AdminFeedbackBanner
                feedback={feedback}
                onDismiss={() => setFeedback(null)}
                inlineOnly
              />
            )}
            <p className="text-slate-600">
              Tài khoản:{" "}
              <span className="font-mono text-slate-900">
                @{formatAccountHandle(banTarget)}
              </span>
            </p>
            <div className="space-y-1">
              <label className="block font-medium text-slate-800">
                Lý do (không bắt buộc)
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
                placeholder="Để trống nếu không cần ghi lý do..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setBanTarget(null);
                  setFeedback((prev) => (prev?.type === "error" ? null : prev));
                }}
                className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-xl bg-[#1447E6] hover:brightness-110 active:scale-[0.98] px-4 py-2 font-semibold text-white"
              >
                {isPending
                  ? "Đang xử lý..."
                  : banTarget.is_banned
                    ? "Xác nhận mở khóa"
                    : "Xác nhận khóa"}
              </button>
            </div>
          </form>
        )}
      </AdminDialog>

      {/* Adjust Balance Modal */}
      <AdminDialog
        open={Boolean(balanceTarget)}
        onClose={() => {
          setBalanceTarget(null);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-md"
        title="Điều chỉnh số dư ví (Admin)"
      >
        {balanceTarget && (
          <form onSubmit={handleBalanceSubmit} className="space-y-4 text-xs">
            {feedback?.type === "error" && (
              <AdminFeedbackBanner
                feedback={feedback}
                onDismiss={() => setFeedback(null)}
                inlineOnly
              />
            )}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="font-mono text-slate-600">
                @{formatAccountHandle(balanceTarget)}
              </p>
              <p className="mt-1 text-slate-500">
                Tổng số dư:{" "}
                <span className="font-mono font-bold text-[#1447E6]">
                  {balanceTarget.balance.toLocaleString("vi-VN")} ₫
                </span>{" "}
                <span className="text-[11px] text-amber-800">
                  (Ví KM: {(balanceTarget.bonus_balance ?? 0).toLocaleString("vi-VN")} ₫ · Tiền nạp thật:{" "}
                  {Math.max(
                    0,
                    balanceTarget.balance - (balanceTarget.bonus_balance ?? 0)
                  ).toLocaleString("vi-VN")}{" "}
                  ₫)
                </span>
              </p>
            </div>
            <div className="space-y-1.5">
              <label className="block font-medium text-slate-800">
                Số tiền điều chỉnh (+ cộng / - trừ VND)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: "+20.000", value: 20000 },
                  { label: "+50.000", value: 50000 },
                  { label: "+100.000", value: 100000 },
                  { label: "+200.000", value: 200000 },
                  { label: "+500.000", value: 500000 },
                  { label: "-50.000", value: -50000 },
                ].map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setBalanceDelta(String(preset.value))}
                    className={`rounded-lg border px-2 py-1 font-mono text-[11px] font-medium transition ${
                      balanceDelta === String(preset.value)
                        ? "border-[#1447E6] bg-blue-50 text-[#1447E6]"
                        : preset.value < 0
                          ? "border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-300 hover:border-red-400/50"
                          : "border-slate-200 bg-slate-50 text-slate-800 hover:border-blue-300"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <input
                type="number"
                required
                value={balanceDelta}
                onChange={(e) => setBalanceDelta(e.target.value)}
                placeholder="Ví dụ: 50000 hoặc -20000"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
              />
            </div>

            {(() => {
              const parsedDelta = Number.parseInt(balanceDelta, 10);
              const hasValidDelta =
                Number.isFinite(parsedDelta) && parsedDelta !== 0;
              const isSubtracting = hasValidDelta && parsedDelta < 0;
              const currentTotal = balanceTarget.balance;
              const currentBonus = Math.min(
                currentTotal,
                Math.max(0, balanceTarget.bonus_balance ?? 0)
              );
              const currentCash = Math.max(0, currentTotal - currentBonus);
              const nextTotal = hasValidDelta
                ? currentTotal + parsedDelta
                : currentTotal;
              const exceedsTargetBucket =
                isSubtracting &&
                (balanceIsBonus
                  ? Math.abs(parsedDelta) > currentBonus
                  : Math.abs(parsedDelta) > currentCash);
              const nextBonus = !hasValidDelta
                ? currentBonus
                : parsedDelta > 0
                  ? balanceIsBonus
                    ? Math.min(nextTotal, currentBonus + parsedDelta)
                    : currentBonus
                  : balanceIsBonus
                    ? Math.max(0, currentBonus + parsedDelta)
                    : currentBonus;
              const nextCash = Math.max(0, nextTotal - nextBonus);

              return (
                <div className="space-y-2.5">
                  <div className="space-y-1.5">
                    <span className="block font-medium text-slate-800">
                      Ngăn ví áp dụng ({isSubtracting ? "Trừ số dư" : "Cộng số dư"})
                    </span>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        aria-pressed={balanceIsBonus}
                        onClick={() => setBalanceIsBonus(true)}
                        className={`rounded-xl border p-2.5 text-left transition ${
                          balanceIsBonus
                            ? "border-amber-400/60 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                            : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300"
                        }`}
                      >
                        <span className="block font-semibold text-amber-800">
                          Ví thưởng khuyến mãi
                        </span>
                        <span className="mt-0.5 block text-[11px] text-slate-600">
                          {isSubtracting
                            ? "Ưu tiên trừ Ví KM trước, giữ nguyên số dư nạp chính của khách."
                            : "Cộng vào ngăn thưởng khuyến mãi dùng mua hàng trên shop."}
                        </span>
                      </button>

                      <button
                        type="button"
                        aria-pressed={!balanceIsBonus}
                        onClick={() => setBalanceIsBonus(false)}
                        className={`rounded-xl border p-2.5 text-left transition ${
                          !balanceIsBonus
                            ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300"
                        }`}
                      >
                        <span className="block font-semibold text-emerald-700">
                          Ví tiền nạp thực
                        </span>
                        <span className="mt-0.5 block text-[11px] text-slate-600">
                          {isSubtracting
                            ? "Ưu tiên trừ tiền nạp thực trước (thu hồi nạp nhầm / hoàn NH)."
                            : "Bù tiền nạp thật — dùng thanh toán mọi sản phẩm trên shop."}
                        </span>
                      </button>
                    </div>
                  </div>

                  {hasValidDelta && (
                    <div
                      className={`rounded-xl border p-2.5 text-[11px] ${
                        nextTotal < 0 || exceedsTargetBucket
                          ? "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                          : "border-slate-200 bg-slate-50 text-slate-600"
                      }`}
                    >
                      {nextTotal < 0 ? (
                        <p className="font-medium">
                          Số tiền trừ vượt quá tổng số dư hiện có của khách hàng.
                        </p>
                      ) : exceedsTargetBucket ? (
                        <p className="font-medium">
                          {balanceIsBonus
                            ? `Số tiền trừ vượt quá số dư Ví thưởng KM hiện có (${currentBonus.toLocaleString("vi-VN")} ₫).`
                            : `Số tiền trừ vượt quá số dư Tiền nạp thực hiện có (${currentCash.toLocaleString("vi-VN")} ₫).`}
                        </p>
                      ) : (
                        <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                          <div>
                            <span className="block font-sans text-[10px] text-slate-500">
                              Tổng sau ĐC
                            </span>
                            <span className="font-bold text-slate-900">
                              {nextTotal.toLocaleString("vi-VN")} ₫
                            </span>
                          </div>
                          <div>
                            <span className="block font-sans text-[10px] text-slate-500">
                              Tiền nạp thật
                            </span>
                            <span className="font-bold text-emerald-700">
                              {nextCash.toLocaleString("vi-VN")} ₫
                            </span>
                          </div>
                          <div>
                            <span className="block font-sans text-[10px] text-slate-500">
                              Ví thưởng KM
                            </span>
                            <span className="font-bold text-amber-800">
                              {nextBonus.toLocaleString("vi-VN")} ₫
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
            <div className="space-y-1">
              <label className="block font-medium text-slate-800">
                Lý do điều chỉnh (tối thiểu 5 ký tự)
              </label>
              <textarea
                rows={3}
                required
                minLength={5}
                maxLength={500}
                value={balanceReason}
                onChange={(e) => setBalanceReason(e.target.value)}
                placeholder="Ví dụ: Bù tiền sự kiện hoặc thu hồi giao dịch sai..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setBalanceTarget(null);
                  setFeedback((prev) => (prev?.type === "error" ? null : prev));
                }}
                className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-xl bg-[#1447E6] hover:brightness-110 active:scale-[0.98] px-4 py-2 font-semibold text-white"
              >
                {isPending ? "Đang xử lý..." : "Xác nhận điều chỉnh"}
              </button>
            </div>
          </form>
        )}
      </AdminDialog>

      {/* Update Role Modal */}
      <AdminDialog
        open={Boolean(roleTarget)}
        onClose={() => {
          setRoleTarget(null);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-lg"
        title="Phân quyền vai trò tài khoản"
      >
        {roleTarget && (
          <form onSubmit={handleRoleSubmit} className="space-y-4 text-xs">
            {feedback?.type === "error" && (
              <AdminFeedbackBanner
                feedback={feedback}
                onDismiss={() => setFeedback(null)}
                inlineOnly
              />
            )}
            <p className="font-mono text-slate-600">
              @{formatAccountHandle(roleTarget)}
            </p>

            <div className="space-y-2">
              <label className="block font-medium text-slate-800">
                Chọn vai trò (3 cấp quyền)
              </label>
              <div className="space-y-2">
                {(
                  [
                    {
                      id: "member",
                      title: "Khách hàng",
                      desc: "Mua hàng trên Storefront, nạp tiền ví, quản lý đơn hàng và gửi ticket hỗ trợ.",
                      ring: "border-slate-200 bg-slate-50",
                    },
                    {
                      id: "seller",
                      title: "Seller (Đối tác bán hàng)",
                      desc: "Đăng bán & quản lý sản phẩm của riêng mình, nạp kho tự động, tạo mã giảm giá riêng cho sản phẩm và giao đơn thủ công của sản phẩm đó. Mọi dòng tiền, nạp ví, ngân hàng & cài đặt đi qua Admin.",
                      ring: "border-sky-200 bg-cyan-500/10",
                    },
                    {
                      id: "admin",
                      title: "Quản trị viên (Admin)",
                      desc: "Toàn quyền hệ thống, dòng tiền, đối soát VietQR, quản lý tất cả sản phẩm, khách hàng & cấu hình cửa hàng.",
                      ring: "border-[#1447E6]/60 bg-[#1447E6]/15",
                    },
                  ] as const
                ).map((option) => {
                  const selected = nextRole === option.id;
                  return (
                    <label
                      key={option.id}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition ${
                        selected
                          ? option.ring
                          : "border-slate-200 bg-slate-50 hover:border-slate-300"
                      }`}
                    >
                      <input
                        type="radio"
                        name="admin-role-tier"
                        value={option.id}
                        checked={selected}
                        onChange={() => setNextRole(option.id)}
                        className="mt-0.5 accent-[#1447E6]"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-slate-900">
                          {option.title}
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-600">
                          {option.desc}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <label className="block font-medium text-slate-800">
                Lý do thay đổi phân quyền (tối thiểu 5 ký tự)
              </label>
              <textarea
                rows={2}
                required
                minLength={5}
                maxLength={500}
                value={roleReason}
                onChange={(e) => setRoleReason(e.target.value)}
                placeholder="Ví dụ: Cấp quyền xử lý đơn hàng và kho key..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setRoleTarget(null);
                  setFeedback((prev) => (prev?.type === "error" ? null : prev));
                }}
                className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-xl bg-[#1447E6] hover:brightness-110 active:scale-[0.98] px-4 py-2 font-semibold text-white"
              >
                {isPending ? "Đang lưu..." : "Lưu phân quyền"}
              </button>
            </div>
          </form>
        )}
      </AdminDialog>

      {/* Reset User Password Modal */}
      <AdminDialog
        open={Boolean(pwTarget)}
        onClose={() => {
          setPwTarget(null);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-md"
        title="Đặt lại mật khẩu (Admin)"
      >
        {pwTarget && (
          <form onSubmit={handleResetPasswordSubmit} className="space-y-4 text-xs">
            {feedback?.type === "error" && (
              <AdminFeedbackBanner
                feedback={feedback}
                onDismiss={() => setFeedback(null)}
                inlineOnly
              />
            )}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="font-mono font-semibold text-slate-900">
                @{formatAccountHandle(pwTarget)}
              </p>
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-slate-800">
                Mật khẩu mới (trên 6 ký tự, gồm chữ và số)
              </label>
              <input
                type="password"
                required
                minLength={7}
                maxLength={128}
                value={pwNewValue}
                onChange={(e) => setPwNewValue(e.target.value)}
                placeholder="Trên 6 ký tự, gồm ít nhất 1 chữ và 1 số"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-slate-800">
                Lý do đặt lại (tối thiểu 5 ký tự)
              </label>
              <textarea
                rows={2}
                required
                minLength={5}
                maxLength={500}
                value={pwReason}
                onChange={(e) => setPwReason(e.target.value)}
                placeholder="Ví dụ: Khách quên mật khẩu, cấp lại theo yêu cầu..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setPwTarget(null);
                  setFeedback((prev) => (prev?.type === "error" ? null : prev));
                }}
                className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-xl bg-[#1447E6] hover:brightness-110 active:scale-[0.98] px-4 py-2 font-semibold text-white"
              >
                {isPending ? "Đang cập nhật..." : "Lưu mật khẩu mới"}
              </button>
            </div>
          </form>
        )}
      </AdminDialog>

      {/* Delete User Account Modal */}
      <AdminDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-md"
        title="Xóa tài khoản (Admin)"
      >
        {deleteTarget && (
          <form onSubmit={handleDeleteUserSubmit} className="space-y-4 text-xs">
            {feedback?.type === "error" && (
              <AdminFeedbackBanner
                feedback={feedback}
                onDismiss={() => setFeedback(null)}
                inlineOnly
              />
            )}
            <div className="space-y-1.5 rounded-xl border border-rose-200 bg-red-500/10 p-3 text-rose-700">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-semibold text-slate-900">
                  @{formatAccountHandle(deleteTarget)}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] ${getRoleBadgeClassName(deleteTarget)}`}
                >
                  {getUserRoleBadgeLabel(deleteTarget)}
                </span>
              </div>
              <p className="text-[11px] text-rose-700 opacity-90">
                Số dư ví hiện tại:{" "}
                <strong className="font-mono tabular-nums text-slate-900">
                  {deleteTarget.balance.toLocaleString("vi-VN")} ₫
                </strong>
                . Xác nhận xóa tài khoản này? Thao tác không thể hoàn tác.
              </p>
            </div>

            <div className="space-y-1">
              <label className="block font-medium text-slate-800">
                Lý do xóa (không bắt buộc)
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="Để trống nếu không cần ghi lý do..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteTarget(null);
                  setFeedback((prev) => (prev?.type === "error" ? null : prev));
                }}
                className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-xl bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-500 active:scale-[0.98] disabled:opacity-50"
              >
                {isPending ? "Đang xóa..." : "Xác nhận xóa"}
              </button>
            </div>
          </form>
        )}
      </AdminDialog>

      {/* Customer 360 Profile Modal */}
      <AdminDialog
        open={Boolean(profileTarget)}
        onClose={() => setProfileTarget(null)}
        maxWidthClassName="max-w-3xl"
        title={
          profileTarget ? (
            <span className="inline-flex flex-wrap items-center gap-2 font-mono">
              <span>@{formatAccountHandle(profileTarget)}</span>
              <span
                className={`rounded-full border px-2.5 py-0.5 font-sans text-[11px] font-medium ${getRoleBadgeClassName(profileTarget)}`}
              >
                {getUserRoleBadgeLabel(profileTarget)}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 font-sans text-[11px] ${
                  profileTarget.is_banned
                    ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                    : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                }`}
              >
                {profileTarget.is_banned ? "Đang bị khóa" : "Hoạt động"}
              </span>
            </span>
          ) : (
            "Hồ sơ khách hàng 360°"
          )
        }
        subtitle={
          profileTarget ? (
            <span>
              Ngày tham gia: {formatShortVnDate(profileTarget.created_at)} · ID:{" "}
              <span className="font-mono">{profileTarget.id}</span>
              {profileTarget.is_banned && profileTarget.banned_reason
                ? ` · Lý do khóa: ${profileTarget.banned_reason}`
                : ""}
            </span>
          ) : undefined
        }
      >
        {profileTarget && (
          <>
            {profileLoading ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Đang tải dữ liệu khách hàng 360°...
              </div>
            ) : profileError ? (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-red-500/10 p-4 text-xs text-rose-700"
              >
                {profileError}
              </div>
            ) : profileOverview ? (
              <div className="space-y-4 text-xs">
                {/* 4 KPI cards */}
                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="text-[11px] text-slate-500">Số dư hiện tại</p>
                    <p className="mt-1 font-mono text-base font-bold text-[#1447E6] tabular-nums">
                      {profileOverview.profile.balance.toLocaleString("vi-VN")} ₫
                    </p>
                    {(profileOverview.profile.bonus_balance ?? 0) > 0 && (
                      <p className="mt-0.5 font-mono text-[10px] text-amber-800 tabular-nums">
                        Ví KM: {(profileOverview.profile.bonus_balance ?? 0).toLocaleString("vi-VN")} ₫
                      </p>
                    )}
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="text-[11px] text-slate-500">Tổng đã nạp</p>
                    <p className="mt-1 font-mono text-base font-bold text-emerald-700 tabular-nums">
                      {profileOverview.metrics.totalDepositedVnd.toLocaleString("vi-VN")} ₫
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="text-[11px] text-slate-500">Tổng chi tiêu</p>
                    <p className="mt-1 font-mono text-base font-bold text-sky-700 tabular-nums">
                      {profileOverview.metrics.totalSpentVnd.toLocaleString("vi-VN")} ₫
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="text-[11px] text-slate-500">Đơn hoàn tất</p>
                    <p className="mt-1 font-mono text-base font-bold text-slate-900 tabular-nums">
                      {profileOverview.metrics.completedOrdersCount} /{" "}
                      {profileOverview.metrics.totalOrdersCount}
                    </p>
                  </div>
                </div>

                {/* Inner Tabs */}
                <div
                  role="tablist"
                  aria-label="Lịch sử chi tiết của khách hàng"
                  className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1 sm:grid-cols-4"
                >
                  {(
                    [
                      {
                        id: "orders",
                        label: `Đơn hàng (${profileOverview.recentOrders.length})`,
                        icon: ShoppingBag,
                      },
                      {
                        id: "deposits",
                        label: `Nạp tiền (${profileOverview.recentDeposits.length})`,
                        icon: Wallet,
                      },
                      {
                        id: "transactions",
                        label: `Sổ cái ví (${profileOverview.recentTransactions.length})`,
                        icon: History,
                      },
                      {
                        id: "tickets",
                        label: `Hỗ trợ (${profileOverview.recentTickets.length})`,
                        icon: LifeBuoy,
                      },
                    ] as const
                  ).map((t) => {
                    const TabIcon = t.icon;
                    const active = profileTab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        tabIndex={active ? 0 : -1}
                        onClick={() => setProfileTab(t.id)}
                        onKeyDown={(e) => {
                          if (
                            e.key !== "ArrowRight" &&
                            e.key !== "ArrowLeft" &&
                            e.key !== "Home" &&
                            e.key !== "End"
                          ) {
                            return;
                          }
                          e.preventDefault();
                          const tabIds = [
                            "orders",
                            "deposits",
                            "transactions",
                            "tickets",
                          ] as const;
                          const idx = tabIds.indexOf(t.id);
                          const nextIdx =
                            e.key === "Home"
                              ? 0
                              : e.key === "End"
                                ? tabIds.length - 1
                                : e.key === "ArrowRight"
                                  ? (idx + 1) % tabIds.length
                                  : (idx - 1 + tabIds.length) % tabIds.length;
                          const nextTabId = tabIds[nextIdx];
                          if (!nextTabId) return;
                          setProfileTab(nextTabId);
                          const tabEls =
                            e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
                              '[role="tab"]'
                            );
                          tabEls?.[nextIdx]?.focus();
                        }}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                          active
                            ? "bg-[#1447E6] text-white"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        <TabIcon className="h-3.5 w-3.5 shrink-0" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                {profileTab === "orders" && (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    {profileOverview.recentOrders.length === 0 ? (
                      <p className="text-center text-slate-500">
                        Khách hàng chưa có đơn mua hàng nào.
                      </p>
                    ) : (
                      profileOverview.recentOrders.map((o) => (
                        <div
                          key={o.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
                        >
                          <div>
                            <p className="font-mono font-semibold text-slate-900">
                              {o.order_code}
                            </p>
                            <p className="text-[11px] text-slate-600">
                              {o.productName} (x{o.quantity})
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-mono font-semibold text-[#1447E6] tabular-nums">
                              {o.total_amount.toLocaleString("vi-VN")} ₫
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {CUSTOMER_ORDER_STATUS_LABELS[o.status]}
                            </p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {profileTab === "deposits" && (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    {profileOverview.recentDeposits.length === 0 ? (
                      <p className="text-center text-slate-500">
                        Khách hàng chưa có giao dịch nạp tiền nào.
                      </p>
                    ) : (
                      profileOverview.recentDeposits.map((d) => (
                        <div
                          key={d.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
                        >
                          <div>
                            <p className="font-mono font-semibold text-slate-900">
                              {d.transfer_note || d.app_trans_id}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {d.provider === "manual_bank"
                                ? "VietQR Ngân hàng"
                                : d.provider === "scratch_card"
                                  ? "Thẻ cào (75%)"
                                  : "Cổng nạp khác"}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-mono font-semibold text-emerald-700 tabular-nums">
                              +{d.amount.toLocaleString("vi-VN")} ₫
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {DEPOSIT_STATUS_LABELS[d.status]}
                            </p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {profileTab === "transactions" && (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    {profileOverview.recentTransactions.length === 0 ? (
                      <p className="text-center text-slate-500">
                        Chưa có biến động số dư ví.
                      </p>
                    ) : (
                      profileOverview.recentTransactions.map((tx) => (
                        <div
                          key={tx.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900">
                              {WALLET_TRANSACTION_TYPE_LABELS[tx.type]}
                            </p>
                            {tx.note && (
                              <p className="truncate text-[11px] text-slate-500">
                                {tx.note}
                              </p>
                            )}
                          </div>
                          <span
                            className={`font-mono font-semibold tabular-nums ${
                              tx.amount >= 0
                                ? "text-emerald-700 dark:text-emerald-300"
                                : "text-rose-700 dark:text-rose-300"
                            }`}
                          >
                            {tx.amount >= 0 ? "+" : ""}
                            {tx.amount.toLocaleString("vi-VN")} ₫
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {profileTab === "tickets" && (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    {profileOverview.recentTickets.length === 0 ? (
                      <p className="text-center text-slate-500">
                        Khách hàng chưa mở ticket hỗ trợ nào.
                      </p>
                    ) : (
                      profileOverview.recentTickets.map((t) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="font-mono font-semibold text-slate-900">
                              {t.ticket_code}
                            </p>
                            <p className="truncate text-[11px] text-slate-600">
                              {t.subject}
                            </p>
                          </div>
                          {canOrders && (
                            <Link
                              href={`/admin/tickets?ticketId=${encodeURIComponent(t.id)}`}
                              className="shrink-0 text-[11px] text-sky-700 hover:underline"
                            >
                              Xử lý →
                            </Link>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
                  <div className="flex flex-wrap gap-2">
                    {canOrders && (
                      <Link
                        href={`/admin/transactions?tab=orders&q=${encodeURIComponent(
                          formatAccountHandle(profileTarget)
                        )}`}
                        className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-800 hover:border-slate-300"
                      >
                        Mở lịch sử đơn hàng
                      </Link>
                    )}
                    {canDeposits ? (
                      <Link
                        href={`/admin/transactions?tab=deposits&q=${encodeURIComponent(
                          formatAccountHandle(profileTarget)
                        )}`}
                        className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-800 hover:border-slate-300"
                      >
                        Mở lịch sử nạp &amp; ví
                      </Link>
                    ) : (
                      canLedger && (
                        <Link
                          href={`/admin/transactions?tab=ledger&q=${encodeURIComponent(
                            formatAccountHandle(profileTarget)
                          )}`}
                          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-800 hover:border-slate-300"
                        >
                          Xem lịch sử ví
                        </Link>
                      )
                    )}
                    {resolveAdminUiRole(profileTarget) === "seller" && (
                      <Link
                        href="/admin/sellers"
                        className="rounded-xl border border-sky-200 bg-sky-500/10 px-3 py-2 font-medium text-sky-700 hover:bg-sky-500/20"
                      >
                        Hồ sơ Seller →
                      </Link>
                    )}
                    {profileTarget.id !== currentUserId && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = profileTarget;
                          setFeedback(null);
                          setProfileTarget(null);
                          setBanTarget(target);
                          setBanReason("");
                        }}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-medium text-slate-800 hover:border-slate-300"
                      >
                        {profileTarget.is_banned ? "Mở khóa" : "Khóa"}
                      </button>
                    )}
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const target = profileTarget;
                            setFeedback(null);
                            setProfileTarget(null);
                            setBalanceTarget(target);
                            setBalanceDelta("");
                            setBalanceIsBonus(true);
                            setBalanceReason("");
                          }}
                          className="rounded-xl border border-blue-200 bg-blue-500/15 px-3 py-2 font-medium text-[#1447E6] hover:bg-blue-500/25"
                        >
                          +/- Số dư ví
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const target = profileTarget;
                            setFeedback(null);
                            setProfileTarget(null);
                            setPwTarget(target);
                            setPwNewValue("");
                            setPwReason("");
                          }}
                          className="rounded-xl border border-amber-200 bg-amber-500/10 px-3 py-2 font-medium text-amber-800 hover:bg-amber-500/20"
                        >
                          Đổi MK
                        </button>
                        {profileTarget.id !== currentUserId && (
                          <button
                            type="button"
                            onClick={() => {
                              const target = profileTarget;
                              setFeedback(null);
                              setProfileTarget(null);
                              setRoleTarget(target);
                              setNextRole(resolveAdminUiRole(target));
                              setRoleReason("");
                            }}
                            className="rounded-xl border border-[#1447E6]/30 bg-[#1447E6]/10 px-3 py-2 font-medium text-[#1447E6] hover:bg-[#1447E6]/20"
                          >
                            Phân quyền
                          </button>
                        )}
                        {profileTarget.id !== currentUserId &&
                          profileTarget.role !== "admin" && (
                            <button
                              type="button"
                              onClick={() => {
                                const target = profileTarget;
                                setFeedback(null);
                                setProfileTarget(null);
                                setDeleteTarget(target);
                                setDeleteReason("");
                              }}
                              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-red-500/15 px-3 py-2 font-medium text-rose-700 hover:bg-red-500/25"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Xóa tài khoản</span>
                            </button>
                          )}
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setProfileTarget(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600 hover:border-slate-300"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </AdminDialog>
    </div>
  );
}

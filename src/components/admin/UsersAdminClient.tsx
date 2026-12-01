"use client";

import {
  Ban,
  CheckCircle2,
  Coins,
  KeyRound,
  Search,
  Shield,
  Unlock,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  adminAdjustBalanceAction,
  adminResetUserPasswordAction,
  adminSetUserBanAction,
  adminUpdateUserRoleAction,
} from "@/app/admin/users/actions";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { formatAccountHandle } from "@/lib/auth/username";
import {
  STAFF_PERMISSION_KEYS,
  type Profile,
  type StaffPermissionKey,
  type UserRole,
} from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE } from "@/lib/utils/pagination";
import { STAFF_PERMISSION_LABELS } from "@/lib/validation/admin";

interface UsersAdminClientProps {
  users: Profile[];
  currentUserId: string;
  isAdmin: boolean;
  searchQuery: string;
  roleFilter: string;
  bannedFilter: string;
  currentPage: number;
  totalPages: number;
  totalItems: number;
}

function buildEmptyPermissions(): Record<StaffPermissionKey, boolean> {
  return Object.fromEntries(
    STAFF_PERMISSION_KEYS.map((key) => [key, false])
  ) as Record<StaffPermissionKey, boolean>;
}

function normalizePermissions(raw: unknown): Record<StaffPermissionKey, boolean> {
  const base = buildEmptyPermissions();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return base;
  }
  const obj = raw as Record<string, unknown>;
  for (const key of STAFF_PERMISSION_KEYS) {
    base[key] = obj[key] === true;
  }
  return base;
}

export function UsersAdminClient({
  users,
  currentUserId,
  isAdmin,
  searchQuery,
  roleFilter,
  bannedFilter,
  currentPage,
  totalPages,
  totalItems,
}: UsersAdminClientProps) {
  const router = useRouter();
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
  const [balanceReason, setBalanceReason] = useState("");

  // Role Modal
  const [roleTarget, setRoleTarget] = useState<Profile | null>(null);
  const [nextRole, setNextRole] = useState<UserRole>("member");
  const [staffPerms, setStaffPerms] = useState<Record<StaffPermissionKey, boolean>>(
    buildEmptyPermissions
  );
  const [roleReason, setRoleReason] = useState("");

  // Reset Password Modal
  const [pwTarget, setPwTarget] = useState<Profile | null>(null);
  const [pwNewValue, setPwNewValue] = useState("");
  const [pwReason, setPwReason] = useState("");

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
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setBalanceTarget(null);
        setBalanceDelta("");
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
        staffPermissions: staffPerms,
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
        <h1 className="text-2xl font-bold text-[#FAFAFA]">
          Quản lý Người dùng &amp; Phân quyền
        </h1>
        <p className="text-xs text-slate-400">
          Tìm kiếm thành viên theo tên đăng nhập, khóa/mở khóa, đặt lại mật khẩu, điều chỉnh số dư và phân quyền nhân viên (Admin).
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "error"
              ? "border-red-500/30 bg-red-500/10 text-red-200"
              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{feedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          pushFilters();
        }}
        className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-[#121217] p-4"
      >
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm theo tên đăng nhập hoặc tên hiển thị..."
            className="w-full rounded-xl border border-white/10 bg-[#09090B] py-2 pr-3 pl-9 text-xs text-[#FAFAFA] placeholder:text-slate-500"
          />
        </div>

        <select
          aria-label="Lọc vai trò"
          value={roleSelect}
          onChange={(e) => {
            setRoleSelect(e.target.value);
            pushFilters({ role: e.target.value });
          }}
          className="rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs text-[#FAFAFA]"
        >
          <option value="">Tất cả vai trò</option>
          <option value="member">member</option>
          <option value="staff">staff</option>
          <option value="admin">admin</option>
        </select>

        <select
          aria-label="Lọc trạng thái khóa"
          value={bannedSelect}
          onChange={(e) => {
            setBannedSelect(e.target.value);
            pushFilters({ banned: e.target.value });
          }}
          className="rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs text-[#FAFAFA]"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="false">Đang hoạt động</option>
          <option value="true">Đã bị khóa</option>
        </select>

        <button
          type="submit"
          className="rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/20 px-4 py-2 text-xs font-semibold text-white"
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
            className="rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs text-slate-300"
          >
            Đặt lại
          </Link>
        )}
      </form>

      <section className="rounded-2xl border border-white/10 bg-[#121217] p-4 sm:p-6">
        {users.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">
            Không tìm thấy người dùng nào phù hợp.
          </p>
        ) : (
          <>
            {/* Mobile cards */}
            <div className="space-y-3 md:hidden">
              {users.map((u) => {
                const isSelf = u.id === currentUserId;
                const handle = formatAccountHandle(u);
                return (
                  <div
                    key={u.id}
                    className="space-y-2.5 rounded-xl border border-white/10 bg-[#09090B] p-3.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#FAFAFA]">
                          {u.full_name || `@${handle}`}
                        </p>
                        <p className="truncate font-mono text-[11px] text-slate-400">
                          @{handle}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono font-bold text-[#c084fc]">
                        {u.balance.toLocaleString("vi-VN")} ₫
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      <span className="rounded-full border border-[#8B5CF6]/30 bg-[#8B5CF6]/15 px-2 py-0.5 font-mono uppercase text-purple-200">
                        {u.role}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 ${
                          u.is_banned
                            ? "border-red-500/30 bg-red-500/10 text-red-300"
                            : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        }`}
                      >
                        {u.is_banned ? "Bị khóa" : "Hoạt động"}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Link
                        href={`/admin/orders?q=${encodeURIComponent(handle)}`}
                        className="rounded-lg border border-white/10 bg-[#121217] px-2.5 py-1 text-slate-200 hover:border-white/25"
                      >
                        Đơn hàng
                      </Link>
                      <Link
                        href={`/admin/transactions?q=${encodeURIComponent(handle)}`}
                        className="rounded-lg border border-white/10 bg-[#121217] px-2.5 py-1 text-slate-200 hover:border-white/25"
                      >
                        Giao dịch
                      </Link>
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => {
                          setBanTarget(u);
                          setBanReason("");
                        }}
                        className="rounded-lg border border-white/10 px-2.5 py-1 text-slate-200 disabled:opacity-40"
                      >
                        {u.is_banned ? "Mở khóa" : "Khóa"}
                      </button>
                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setBalanceTarget(u);
                              setBalanceDelta("");
                              setBalanceReason("");
                            }}
                            className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-1 text-blue-200"
                          >
                            Điều chỉnh ví
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPwTarget(u);
                              setPwNewValue("");
                              setPwReason("");
                            }}
                            className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-amber-200"
                          >
                            Đổi MK
                          </button>
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => {
                              setRoleTarget(u);
                              setNextRole(u.role);
                              setStaffPerms(
                                normalizePermissions(u.staff_permissions)
                              );
                              setRoleReason("");
                            }}
                            className="rounded-lg border border-[#8B5CF6]/30 bg-[#8B5CF6]/15 px-2.5 py-1 text-purple-200 disabled:opacity-40"
                          >
                            Phân quyền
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
                  <tr className="border-b border-white/10 uppercase text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">Tài khoản</th>
                    <th className="py-2.5 pr-4 font-medium">Vai trò</th>
                    <th className="py-2.5 pr-4 font-medium">Số dư ví</th>
                    <th className="py-2.5 pr-4 font-medium">Trạng thái</th>
                    <th className="py-2.5 text-right font-medium">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {users.map((u) => {
                    const isSelf = u.id === currentUserId;
                    const handle = formatAccountHandle(u);
                    return (
                      <tr key={u.id} className="text-slate-200">
                        <td className="py-3 pr-4">
                          <div className="font-semibold text-[#FAFAFA]">
                            {u.full_name || `@${handle}`}
                            {isSelf && (
                              <span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">
                                Bạn
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[11px] text-slate-400">
                            @{handle}
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          <span className="rounded-full border border-[#8B5CF6]/30 bg-[#8B5CF6]/15 px-2.5 py-0.5 font-mono text-[11px] uppercase text-purple-200">
                            {u.role}
                          </span>
                        </td>
                        <td className="py-3 pr-4 font-mono font-semibold text-[#c084fc] tabular-nums">
                          {u.balance.toLocaleString("vi-VN")} ₫
                        </td>
                        <td className="py-3 pr-4">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
                              u.is_banned
                                ? "border-red-500/30 bg-red-500/10 text-red-300"
                                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                            }`}
                          >
                            {u.is_banned ? "Bị khóa" : "Hoạt động"}
                          </span>
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                            <Link
                              href={`/admin/orders?q=${encodeURIComponent(handle)}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#09090B] px-2 py-1.5 text-slate-300 hover:border-white/25 hover:text-white"
                            >
                              <span>Đơn hàng</span>
                            </Link>
                            <Link
                              href={`/admin/transactions?q=${encodeURIComponent(handle)}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#09090B] px-2 py-1.5 text-slate-300 hover:border-white/25 hover:text-white"
                            >
                              <span>Giao dịch</span>
                            </Link>
                            <button
                              type="button"
                              disabled={isSelf}
                              onClick={() => {
                                setBanTarget(u);
                                setBanReason("");
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1.5 text-slate-200 hover:border-white/25 disabled:cursor-not-allowed disabled:opacity-40"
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
                                    setBalanceTarget(u);
                                    setBalanceDelta("");
                                    setBalanceReason("");
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-1.5 text-blue-200 hover:bg-blue-500/20"
                                >
                                  <Coins className="h-3.5 w-3.5" />
                                  <span>Số dư</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPwTarget(u);
                                    setPwNewValue("");
                                    setPwReason("");
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-amber-200 hover:bg-amber-500/20"
                                >
                                  <KeyRound className="h-3.5 w-3.5" />
                                  <span>Đổi MK</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isSelf}
                                  onClick={() => {
                                    setRoleTarget(u);
                                    setNextRole(u.role);
                                    setStaffPerms(
                                      normalizePermissions(u.staff_permissions)
                                    );
                                    setRoleReason("");
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#8B5CF6]/30 bg-[#8B5CF6]/15 px-2.5 py-1.5 text-purple-200 hover:bg-[#8B5CF6]/25 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  <Shield className="h-3.5 w-3.5" />
                                  <span>Phân quyền</span>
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
      {banTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Khóa hoặc mở khóa tài khoản"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121217] p-6">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-[#FAFAFA]">
                {banTarget.is_banned ? "Mở khóa tài khoản" : "Khóa tài khoản"}
              </h2>
              <button
                type="button"
                onClick={() => setBanTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleBanSubmit} className="space-y-4 text-xs">
              <p className="text-slate-300">
                Tài khoản:{" "}
                <span className="font-mono text-[#FAFAFA]">
                  @{formatAccountHandle(banTarget)}
                </span>
              </p>
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  Lý do (tối thiểu 5 ký tự)
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  maxLength={500}
                  value={banReason}
                  onChange={(e) => setBanReason(e.target.value)}
                  placeholder="Nhập lý do chi tiết..."
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBanTarget(null)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-slate-300"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-4 py-2 font-semibold text-white"
                >
                  {isPending ? "Đang xử lý..." : "Xác nhận"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Adjust Balance Modal */}
      {balanceTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Điều chỉnh số dư ví"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121217] p-6">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-[#FAFAFA]">
                Điều chỉnh số dư ví (Admin)
              </h2>
              <button
                type="button"
                onClick={() => setBalanceTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleBalanceSubmit} className="space-y-4 text-xs">
              <div className="rounded-xl border border-white/10 bg-[#09090B] p-3">
                <p className="font-mono text-slate-300">
                  @{formatAccountHandle(balanceTarget)}
                </p>
                <p className="mt-1 text-slate-400">
                  Số dư hiện tại:{" "}
                  <span className="font-mono font-bold text-[#c084fc]">
                    {balanceTarget.balance.toLocaleString("vi-VN")} ₫
                  </span>
                </p>
              </div>
              <div className="space-y-1.5">
                <label className="block font-medium text-slate-200">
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
                          ? "border-[#8B5CF6] bg-[#8B5CF6]/20 text-white"
                          : preset.value < 0
                            ? "border-red-500/25 bg-red-500/10 text-red-200 hover:border-red-400/50"
                            : "border-white/10 bg-[#09090B] text-slate-200 hover:border-[#8B5CF6]/50"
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
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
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
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBalanceTarget(null)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-slate-300"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-4 py-2 font-semibold text-white"
                >
                  {isPending ? "Đang xử lý..." : "Xác nhận điều chỉnh"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update Role & Permissions Modal */}
      {roleTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Phân quyền người dùng"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-[#121217] p-6">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-[#FAFAFA]">
                Phân quyền vai trò &amp; Staff Permissions
              </h2>
              <button
                type="button"
                onClick={() => setRoleTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleRoleSubmit} className="space-y-4 text-xs">
              <p className="font-mono text-slate-300">
                @{formatAccountHandle(roleTarget)}
              </p>

              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  Vai trò tài khoản
                </label>
                <select
                  value={nextRole}
                  onChange={(e) => setNextRole(e.target.value as UserRole)}
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                >
                  <option value="member">member (Thành viên thường)</option>
                  <option value="staff">staff (Nhân viên phân quyền)</option>
                  <option value="admin">admin (Quản trị viên toàn quyền)</option>
                </select>
              </div>

              {nextRole === "staff" && (
                <div className="space-y-2 rounded-xl border border-white/10 bg-[#09090B] p-3.5">
                  <p className="font-medium text-slate-200">
                    Chọn quyền chi tiết cho nhân viên (9 quyền):
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {STAFF_PERMISSION_KEYS.map((permKey) => (
                      <label
                        key={permKey}
                        className="flex items-start gap-2 rounded-lg border border-white/5 bg-[#121217] p-2 text-slate-200"
                      >
                        <input
                          type="checkbox"
                          checked={staffPerms[permKey]}
                          onChange={(e) =>
                            setStaffPerms((prev) => ({
                              ...prev,
                              [permKey]: e.target.checked,
                            }))
                          }
                          className="mt-0.5"
                        />
                        <span>
                          <span className="block font-medium">
                            {STAFF_PERMISSION_LABELS[permKey]}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {permKey}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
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
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRoleTarget(null)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-slate-300"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-4 py-2 font-semibold text-white"
                >
                  {isPending ? "Đang lưu..." : "Lưu phân quyền"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset User Password Modal */}
      {pwTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Đặt lại mật khẩu tài khoản"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121217] p-6">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-[#FAFAFA]">
                Đặt lại mật khẩu (Admin)
              </h2>
              <button
                type="button"
                onClick={() => setPwTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleResetPasswordSubmit} className="space-y-4 text-xs">
              <div className="rounded-xl border border-white/10 bg-[#09090B] p-3">
                <p className="font-semibold text-[#FAFAFA]">
                  {pwTarget.full_name || `@${formatAccountHandle(pwTarget)}`}
                </p>
                <p className="mt-0.5 font-mono text-slate-400">
                  @{formatAccountHandle(pwTarget)}
                </p>
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  Mật khẩu mới (tối thiểu 8 ký tự)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={pwNewValue}
                  onChange={(e) => setPwNewValue(e.target.value)}
                  placeholder="Nhập mật khẩu mới..."
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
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
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPwTarget(null)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-slate-300"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-4 py-2 font-semibold text-white"
                >
                  {isPending ? "Đang cập nhật..." : "Lưu mật khẩu mới"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

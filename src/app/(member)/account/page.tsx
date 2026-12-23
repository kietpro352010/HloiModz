import {
  ArrowRight,
  LogOut,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Swords,
  UserCheck,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import { AccountProfileForm } from "@/components/member/AccountProfileForm";
import { ChangePasswordForm } from "@/components/member/ChangePasswordForm";
import { RecoveryPinForm } from "@/components/member/RecoveryPinForm";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { requireUserOrRedirect } from "@/lib/auth/guards";

export const metadata: Metadata = {
  title: "Tài khoản & Bảo mật",
  description:
    "Quản lý thông tin hồ sơ hiển thị, theo dõi số dư ví và cập nhật mật khẩu bảo mật.",
};

const ROLE_LABELS: Record<string, string> = {
  member: "Thành viên",
  staff: "Nhân viên",
  admin: "Quản trị viên",
};

const VN_JOIN_DATE_FORMATTER = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "medium",
  timeZone: "Asia/Ho_Chi_Minh",
});

async function AccountContent() {
  const ctx = await requireUserOrRedirect("/account");
  const bonusBalance = ctx.profile.bonus_balance ?? 0;
  const withdrawableCash = Math.max(0, ctx.profile.balance - bonusBalance);
  const hasRecoveryPin = Boolean(ctx.hasRecoveryPin);
  const recoveryPinUpdatedAt = ctx.recoveryPinUpdatedAt ?? null;

  return (
    <div className="space-y-3.5 sm:space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-3.5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 pb-3.5 sm:gap-4 sm:pb-6">
          <div className="flex items-center gap-2.5 sm:gap-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15 sm:h-12 sm:w-12 sm:rounded-2xl">
              <UserCheck
                className="h-5 w-5 text-[var(--accent-text,var(--accent-primary))] sm:h-6 sm:w-6"
                aria-hidden="true"
              />
            </div>

            <div>
              <h1 className="font-mono text-base font-bold text-[var(--text-primary)] sm:text-xl">
                @{ctx.username}
              </h1>
              <p className="text-[11px] text-slate-500 sm:text-xs">
                {ctx.profile.full_name?.trim()
                  ? `${ctx.profile.full_name} · Tài khoản thành viên`
                  : "Tài khoản thành viên KetStore"}
              </p>
            </div>
          </div>

          <form action={logoutAction}>
            <button
              type="submit"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-medium text-slate-800 transition hover:border-rose-200 hover:text-rose-700 sm:min-h-10 sm:gap-2 sm:px-3.5 sm:py-2"
            >
              <LogOut className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              <span>Đăng xuất</span>
            </button>
          </form>
        </div>

        <div className="mt-3.5 grid grid-cols-2 gap-2 sm:mt-6 sm:grid-cols-3 sm:gap-4">
          <div className="col-span-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3 sm:col-span-1 sm:p-4">
            <p className="text-[11px] text-slate-500 sm:text-xs">Số dư ví hiện tại</p>
            <p className="mt-0.5 font-mono text-base font-bold text-[var(--accent-text,var(--accent-primary))] tabular-nums sm:mt-1 sm:text-lg">
              {ctx.profile.balance.toLocaleString("vi-VN")} ₫
            </p>
            {bonusBalance > 0 && (
              <p className="mt-0.5 text-[10.5px] text-slate-500 tabular-nums sm:mt-1 sm:text-[11px]">
                Tiền nạp: {withdrawableCash.toLocaleString("vi-VN")} ₫ · Thưởng:{" "}
                <span className="text-emerald-700">
                  {bonusBalance.toLocaleString("vi-VN")} ₫
                </span>
              </p>
            )}
            <Link
              href="/deposit"
              className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 hover:text-sky-700 sm:mt-2"
            >
              <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ví &amp; Nạp tiền</span>
            </Link>
          </div>

          <div className="rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3 sm:p-4">
            <p className="text-[11px] text-slate-500 sm:text-xs">Vai trò</p>
            <p className="mt-0.5 text-xs font-semibold text-[var(--text-primary)] sm:mt-1 sm:text-sm">
              {ROLE_LABELS[ctx.profile.role] ?? ctx.profile.role}
            </p>
            <p className="mt-1 text-[10.5px] text-slate-500 sm:mt-2 sm:text-xs">
              Tham gia:{" "}
              {VN_JOIN_DATE_FORMATTER.format(new Date(ctx.profile.created_at))}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3 sm:p-4">
            <p className="text-[11px] text-slate-500 sm:text-xs">Trạng thái</p>
            <div className="mt-1 flex items-center gap-1.5 sm:mt-1.5 sm:gap-2">
              {ctx.profile.is_banned ? (
                <>
                  <ShieldAlert className="h-3.5 w-3.5 text-red-400 sm:h-4 sm:w-4" aria-hidden="true" />
                  <span className="text-xs font-semibold text-rose-700 sm:text-sm">
                    Đã bị khóa
                  </span>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 sm:h-4 sm:w-4" aria-hidden="true" />
                  <span className="text-xs font-semibold text-emerald-700 sm:text-sm">
                    Đang hoạt động
                  </span>
                </>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] sm:mt-2 sm:gap-3 sm:text-xs">
              <Link
                href="/orders"
                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900"
              >
                <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Đơn hàng</span>
              </Link>
              <Link
                href="/tickets"
                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900"
              >
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Chat hỗ trợ</span>
              </Link>
            </div>
          </div>
        </div>

        {/* 1-Tap Member Quick Shortcuts */}
        <div
          data-testid="account-quick-actions"
          className="mt-3.5 grid grid-cols-2 gap-2 border-t border-slate-200 pt-3.5 sm:mt-5 sm:grid-cols-4 sm:gap-3 sm:pt-5"
        >
          <Link
            href="/store?service=boosting"
            className="group flex items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2.5 text-xs font-semibold text-[#1447E6] transition hover:border-[#1447E6] hover:bg-blue-50 dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-blue-300"
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              <Swords className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Đặt gói cày</span>
            </span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
          <Link
            href="/deposit"
            className="group flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-xs font-semibold text-emerald-700 transition hover:border-emerald-400 hover:bg-emerald-50 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300"
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              <Wallet className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Nạp ví VietQR</span>
            </span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
          <Link
            href="/orders"
            className="group flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-2.5 text-xs font-semibold text-slate-800 transition hover:border-[#1447E6]/45 hover:text-[#1447E6]"
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              <ShoppingBag className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
              <span className="truncate">Theo dõi đơn</span>
            </span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
          <Link
            href="/tickets"
            className="group flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-2.5 text-xs font-semibold text-slate-800 transition hover:border-[#1447E6]/45 hover:text-[#1447E6]"
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              <MessageSquare className="h-4 w-4 shrink-0 text-sky-600" aria-hidden="true" />
              <span className="truncate">Chat hỗ trợ</span>
            </span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        </div>
      </section>

      <section
        id="profile-info"
        className="scroll-mt-8 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-6 sm:p-8"
      >
        <div className="mb-5">
          <h2 className="text-lg font-bold text-[var(--text-primary)]">
            Thông tin hồ sơ hiển thị
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Cập nhật họ tên hiển thị và ảnh đại diện cá nhân trên cổng thành viên.
          </p>
        </div>

        <AccountProfileForm
          initialFullName={ctx.profile.full_name ?? ""}
          initialAvatarUrl={ctx.profile.avatar_url ?? null}
        />
      </section>

      <section
        id="change-password"
        className="scroll-mt-8 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-6 sm:p-8"
      >
        <div className="mb-5">
          <h2 className="text-lg font-bold text-[var(--text-primary)]">
            Đổi mật khẩu tài khoản
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Mật khẩu mới trên 6 ký tự, gồm ít nhất 1 chữ cái và 1 chữ số. Khi đổi mật khẩu thành công, các phiên đăng nhập trên thiết bị khác sẽ tự động được đăng xuất để bảo vệ tài khoản.
          </p>
        </div>

        <ChangePasswordForm />
      </section>

      <section
        id="recovery-pin"
        className="scroll-mt-8 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-6 sm:p-8"
      >
        <div className="mb-5">
          <h2 className="text-lg font-bold text-[var(--text-primary)]">
            Mã PIN khôi phục mật khẩu (6 chữ số)
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Mã PIN 6 số được băm bảo mật một chiều (scrypt) giúp bạn tự đặt lại mật khẩu tức thì tại trang Quên mật khẩu mà không cần liên kết email hay chờ Admin xử lý thủ công.
          </p>
        </div>

        <RecoveryPinForm
          hasRecoveryPin={hasRecoveryPin}
          updatedAt={recoveryPinUpdatedAt}
        />
      </section>
    </div>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <AccountContent />
    </Suspense>
  );
}

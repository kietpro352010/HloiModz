import {
  LogOut,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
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
import { tryCreateClient } from "@/lib/supabase/server";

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

  const supabase = await tryCreateClient();
  let hasRecoveryPin = false;
  let recoveryPinUpdatedAt: string | null = null;
  if (supabase) {
    try {
      const { data: userRes } = await supabase.auth.getUser();
      const rawPin = userRes?.user?.user_metadata?.recovery_pin_v1 as
        | { hash?: unknown; updated_at?: unknown }
        | undefined;
      hasRecoveryPin =
        typeof rawPin?.hash === "string" && rawPin.hash.length >= 32;
      recoveryPinUpdatedAt =
        typeof rawPin?.updated_at === "string" ? rawPin.updated_at : null;
    } catch {
      // Fallback gracefully if auth metadata lookup fails transiently
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-6">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15">
              <UserCheck
                className="h-6 w-6 text-[var(--accent-text,var(--accent-primary))]"
                aria-hidden="true"
              />
            </div>

            <div>
              <h1 className="font-mono text-xl font-bold text-[var(--text-primary)]">
                @{ctx.username}
              </h1>
              <p className="text-xs text-slate-500">
                {ctx.profile.full_name?.trim()
                  ? `${ctx.profile.full_name} · Tên đăng nhập định danh duy nhất`
                  : "Tên đăng nhập duy nhất định danh tài khoản của bạn"}
              </p>
            </div>
          </div>

          <form action={logoutAction}>
            <button
              type="submit"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3.5 py-2 text-xs font-medium text-slate-800 transition hover:border-rose-200 hover:text-rose-700"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Đăng xuất</span>
            </button>
          </form>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-4">
            <p className="text-xs text-slate-500">Tổng số dư ví khả dụng</p>
            <p className="mt-1 font-mono text-lg font-bold text-[var(--accent-text,var(--accent-primary))] tabular-nums">
              {ctx.profile.balance.toLocaleString("vi-VN")} ₫
            </p>
            {bonusBalance > 0 && (
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                Tiền nạp: {withdrawableCash.toLocaleString("vi-VN")} ₫ · Thưởng:{" "}
                <span className="text-emerald-700">
                  {bonusBalance.toLocaleString("vi-VN")} ₫
                </span>
              </p>
            )}
            <Link
              href="/deposit"
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 hover:text-sky-700"
            >
              <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ví, Nạp &amp; Rút tiền</span>
            </Link>
          </div>

          <div className="rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-4">
            <p className="text-xs text-slate-500">Vai trò</p>
            <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
              {ROLE_LABELS[ctx.profile.role] ?? ctx.profile.role}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Tham gia:{" "}
              {VN_JOIN_DATE_FORMATTER.format(new Date(ctx.profile.created_at))}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-4">
            <p className="text-xs text-slate-500">Trạng thái tài khoản</p>
            <div className="mt-1.5 flex items-center gap-2">
              {ctx.profile.is_banned ? (
                <>
                  <ShieldAlert className="h-4 w-4 text-red-400" aria-hidden="true" />
                  <span className="text-sm font-semibold text-rose-700">
                    Đã bị khóa
                  </span>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <span className="text-sm font-semibold text-emerald-700">
                    Đang hoạt động
                  </span>
                </>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-3 text-xs">
              <Link
                href="/orders"
                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900"
              >
                <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Đơn hàng &amp; Key</span>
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

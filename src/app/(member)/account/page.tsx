import {
  History,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  UserCheck,
  Wallet,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { AccountProfileForm } from "@/components/member/AccountProfileForm";
import { ChangePasswordForm } from "@/components/member/ChangePasswordForm";
import { requireUserOrRedirect } from "@/lib/auth/guards";

const ROLE_LABELS: Record<string, string> = {
  member: "Thành viên",
  staff: "Nhân viên",
  admin: "Quản trị viên",
};

function isSafeHttpsUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

async function AccountContent() {
  const ctx = await requireUserOrRedirect("/account");
  const safeAvatarUrl = isSafeHttpsUrl(ctx.profile.avatar_url)
    ? ctx.profile.avatar_url
    : null;

  return (
    <main className="space-y-6">
        <section className="rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
            <div className="flex items-center gap-4">
              {safeAvatarUrl ? (
                <Image
                  src={safeAvatarUrl}
                  alt={ctx.profile.full_name || ctx.email}
                  width={56}
                  height={56}
                  unoptimized
                  className="h-14 w-14 rounded-2xl border border-white/15 object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15">
                  <UserCheck className="h-6 w-6 text-[var(--accent-primary)]" />
                </div>
              )}

              <div>
                <h1 className="text-xl font-bold text-[var(--text-primary)]">
                  {ctx.profile.full_name || `@${ctx.username}`}
                </h1>
                <p className="font-mono text-sm text-[var(--accent-primary)]">
                  @{ctx.username}
                </p>
              </div>
            </div>

            <form action={logoutAction}>
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-red-500/40 hover:text-red-300"
              >
                <LogOut className="h-4 w-4" />
                <span>Đăng xuất</span>
              </button>
            </form>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4">
              <p className="text-xs text-slate-400">Số dư ví khả dụng</p>
              <p className="mt-1 font-mono text-lg font-bold text-[var(--accent-primary)]">
                {ctx.profile.balance.toLocaleString("vi-VN")} ₫
              </p>
              <Link
                href="/deposit"
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300"
              >
                <Wallet className="h-3.5 w-3.5" />
                <span>Nạp tiền vào ví</span>
              </Link>
            </div>

            <div className="rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4">
              <p className="text-xs text-slate-400">Vai trò</p>
              <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                {ROLE_LABELS[ctx.profile.role] ?? ctx.profile.role}
              </p>
              <p className="mt-2 text-xs text-slate-400">
                Tham gia:{" "}
                {new Intl.DateTimeFormat("vi-VN", {
                  dateStyle: "medium",
                  timeZone: "Asia/Ho_Chi_Minh",
                }).format(new Date(ctx.profile.created_at))}
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4">
              <p className="text-xs text-slate-400">Trạng thái tài khoản</p>
              <div className="mt-1.5 flex items-center gap-2">
                {ctx.profile.is_banned ? (
                  <>
                    <ShieldAlert className="h-4 w-4 text-red-400" />
                    <span className="text-sm font-semibold text-red-300">
                      Đã bị khóa
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    <span className="text-sm font-semibold text-emerald-300">
                      Đang hoạt động
                    </span>
                  </>
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-3 text-xs">
                <Link
                  href="/transactions"
                  className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
                >
                  <History className="h-3.5 w-3.5" />
                  <span>Biến động số dư</span>
                </Link>
                <Link
                  href="/orders"
                  className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  <span>Đơn đã mua</span>
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-6 sm:p-8">
          <div className="mb-5">
            <h2 className="text-lg font-bold text-[var(--text-primary)]">
              Chỉnh sửa hồ sơ
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Bạn chỉ có thể cập nhật tên hiển thị và ảnh đại diện. Tên đăng
              nhập, vai trò và số dư ví được bảo vệ ở cấp độ máy chủ.
            </p>
          </div>

          <AccountProfileForm
            initialFullName={ctx.profile.full_name}
            initialAvatarUrl={ctx.profile.avatar_url}
          />
        </section>

        <section
          id="change-password"
          className="scroll-mt-8 rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-6 sm:p-8"
        >
          <div className="mb-5">
            <h2 className="text-lg font-bold text-[var(--text-primary)]">
              Đổi mật khẩu tài khoản
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Xác minh mật khẩu hiện tại trước khi cập nhật mật khẩu mới (tối
              thiểu 8 ký tự).
            </p>
          </div>

          <ChangePasswordForm />
        </section>
    </main>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <AccountContent />
    </Suspense>
  );
}

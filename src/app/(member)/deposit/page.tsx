import Link from "next/link";
import { Suspense } from "react";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { DepositClient } from "@/components/member/DepositClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { isZaloPayConfigured } from "@/lib/payments/zalopay";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateClient } from "@/lib/supabase/server";

async function DepositContent() {
  const [ctx, settings, supabase] = await Promise.all([
    requireUserOrRedirect("/deposit"),
    getSiteSettings(),
    tryCreateClient(),
  ]);
  const zalopayConfigured = isZaloPayConfigured();
  if (!supabase) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-10">
        <ErrorState
          title="Chưa cấu hình cơ sở dữ liệu"
          message="Không thể tải danh sách giao dịch nạp tiền do thiếu cấu hình Supabase."
        />
      </main>
    );
  }

  const { data: deposits, error } = await supabase
    .from("deposits")
    .select("*")
    .eq("user_id", ctx.userId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-10">
        <ErrorState
          title="Không thể tải dữ liệu nạp ví"
          message="Hệ thống không thể truy vấn lịch sử nạp tiền lúc này. Vui lòng thử lại."
        />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:py-12">
      <div className="space-y-6">
        <nav
          aria-label="Điều hướng thành viên"
          className="flex flex-wrap items-center gap-2 text-xs font-medium"
        >
          <Link
            href="/account"
            className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 text-slate-300 transition hover:border-white/25 hover:text-white"
          >
            Tài khoản
          </Link>
          <Link
            href="/deposit"
            className="rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-3.5 py-2 text-[var(--text-primary)]"
          >
            Nạp tiền
          </Link>
          <Link
            href="/transactions"
            className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 text-slate-300 transition hover:border-white/25 hover:text-white"
          >
            Lịch sử ví
          </Link>
          <Link
            href="/orders"
            className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 text-slate-300 transition hover:border-white/25 hover:text-white"
          >
            Đơn hàng
          </Link>
          <Link
            href="/store"
            className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 text-slate-300 transition hover:border-white/25 hover:text-white"
          >
            Cửa hàng
          </Link>
        </nav>

        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">
            Nạp tiền vào ví
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Hỗ trợ chuyển khoản ngân hàng (Admin duyệt tay) và thanh toán qua
            ZaloPay QR tự động.
          </p>
        </div>

        <DepositClient
          initialBalance={ctx.profile.balance}
          minAmount={settings.deposit_min_vnd}
          maxAmount={settings.deposit_max_vnd}
          zalopayConfigured={zalopayConfigured}
          bankInfo={settings.bank_info}
          initialDeposits={deposits ?? []}
        />
      </div>
    </main>
  );
}

export default function DepositPage() {
  return (
    <Suspense
      fallback={
        <PageSectionSkeleton className="mx-auto max-w-5xl px-4 py-8 sm:py-12" />
      }
    >
      <DepositContent />
    </Suspense>
  );
}

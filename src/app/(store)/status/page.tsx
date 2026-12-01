import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database as DatabaseIcon,
  Wrench,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { StatusBoardClient } from "@/components/store/StatusBoardClient";
import { getStoreStatusSnapshot } from "@/lib/catalog/store-catalog";

export const metadata: Metadata = {
  title: "Trạng thái Mod & License Key",
  description:
    "Theo dõi trạng thái hoạt động, phiên bản mới nhất, tồn kho key và link tải Loader chính thức của từng dịch vụ tại HLoi Mods.",
  alternates: {
    canonical: "/status",
  },
};

async function StatusPageContent() {
  const snapshot = await getStoreStatusSnapshot();

  if (!snapshot.configured) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-8 text-center">
        <DatabaseIcon className="mx-auto mb-3 h-8 w-8 text-[var(--accent-primary)]" />
        <p className="text-sm text-slate-300">
          Chưa kết nối cơ sở dữ liệu Supabase nên chưa thể tải bảng trạng thái.
        </p>
      </div>
    );
  }

  if (snapshot.error) {
    return (
      <ErrorState
        title="Không thể tải bảng trạng thái"
        message={snapshot.error}
      />
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div className="space-y-2">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            Live Service Status
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Trạng thái Mod &amp; License Key
          </h1>
          <p className="max-w-2xl text-sm text-slate-400">
            Kiểm tra nhanh tình trạng hoạt động, phiên bản Loader mới nhất và mức tồn kho key trước khi nạp ví hoặc gia hạn.
          </p>
        </div>

        <Link
          href="/tickets"
          className="inline-flex h-10 shrink-0 whitespace-nowrap items-center gap-2 rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-4 text-xs font-semibold text-slate-200 transition hover:border-[var(--accent-primary)]/50 hover:text-white"
        >
          <span>Báo lỗi / Mở Ticket hỗ trợ</span>
        </Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-emerald-500/25 bg-[var(--bg-secondary)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">Hoạt động bình thường</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-emerald-300 tabular-nums">
            {snapshot.stats.working}
          </p>
        </div>

        <div className="rounded-2xl border border-amber-400/25 bg-[var(--bg-secondary)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">Đang cập nhật</span>
            <AlertTriangle className="h-4 w-4 text-amber-400" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-amber-300 tabular-nums">
            {snapshot.stats.updating}
          </p>
        </div>

        <div className="rounded-2xl border border-rose-500/25 bg-[var(--bg-secondary)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">Đang bảo trì</span>
            <Wrench className="h-4 w-4 text-rose-400" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-rose-300 tabular-nums">
            {snapshot.stats.maintenance}
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">Tổng dịch vụ hiển thị</span>
            <Activity className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-[var(--text-primary)] tabular-nums">
            {snapshot.stats.total}
          </p>
        </div>
      </div>

      <StatusBoardClient
        products={snapshot.products}
        categories={snapshot.categories}
      />
    </div>
  );
}

export default function StatusPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Suspense fallback={<PageSectionSkeleton />}>
        <StatusPageContent />
      </Suspense>
    </div>
  );
}

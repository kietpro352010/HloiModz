import { ArrowLeft, ArrowRight, History } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import type { WalletTransactionType } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import {
  WALLET_TRANSACTION_TYPES,
  WALLET_TRANSACTION_TYPE_LABELS,
} from "@/lib/validation/payment";

interface TransactionsPageProps {
  searchParams: Promise<{
    type?: string;
    page?: string;
  }>;
}

function parseTransactionTypeFilter(
  raw: string | undefined
): WalletTransactionType | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return (WALLET_TRANSACTION_TYPES as readonly string[]).includes(trimmed)
    ? (trimmed as WalletTransactionType)
    : null;
}

function buildTransactionsHref(
  type: WalletTransactionType | null,
  page: number
): string {
  const params = new URLSearchParams();
  if (type) params.set("type", type);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/transactions?${query}` : "/transactions";
}

function getTypeBadgeClass(type: WalletTransactionType): string {
  switch (type) {
    case "deposit":
      return "border-emerald-500/30 bg-emerald-500/15 text-emerald-300";
    case "purchase":
      return "border-blue-500/30 bg-blue-500/15 text-blue-300";
    case "refund":
      return "border-purple-500/30 bg-purple-500/15 text-purple-300";
    case "admin_credit":
      return "border-emerald-500/30 bg-emerald-500/15 text-emerald-200";
    case "admin_debit":
      return "border-red-500/30 bg-red-500/15 text-red-300";
  }
}

async function TransactionsContent({ searchParams }: TransactionsPageProps) {
  const [ctx, resolvedParams, supabase] = await Promise.all([
    requireUserOrRedirect("/transactions"),
    searchParams,
    tryCreateClient(),
  ]);
  const activeType = parseTransactionTypeFilter(resolvedParams.type);

  if (!supabase) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-10">
        <ErrorState
          title="Chưa cấu hình cơ sở dữ liệu"
          message="Không thể tải lịch sử giao dịch ví do thiếu cấu hình Supabase."
        />
      </main>
    );
  }

  const initialPagination = getPaginationRange(
    resolvedParams.page,
    DEFAULT_PAGE_SIZE
  );

  const buildListQuery = (includeCount: boolean) => {
    let query = supabase
      .from("wallet_transactions")
      .select("*", includeCount ? { count: "exact" } : undefined)
      .eq("user_id", ctx.userId)
      .order("seq", { ascending: false });

    if (activeType) {
      query = query.eq("type", activeType);
    }
    return query;
  };

  const { data: rows, count, error: listError } = await buildListQuery(true).range(
    initialPagination.from,
    initialPagination.to
  );

  if (listError) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-10">
        <ErrorState
          title="Không thể tải danh sách giao dịch"
          message="Đã xảy ra lỗi khi đọc sổ cái ví của bạn. Vui lòng thử lại sau."
        />
      </main>
    );
  }

  const totalCount = count ?? 0;
  const pagination = getPaginationRange(
    resolvedParams.page,
    DEFAULT_PAGE_SIZE,
    totalCount
  );

  let transactions = rows ?? [];
  if (
    totalCount > 0 &&
    transactions.length === 0 &&
    pagination.page !== initialPagination.page
  ) {
    const { data: clampedRows } = await buildListQuery(false).range(
      pagination.from,
      pagination.to
    );
    transactions = clampedRows ?? [];
  }

  const totalPages = pagination.totalPages ?? 1;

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
            className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 text-slate-300 transition hover:border-white/25 hover:text-white"
          >
            Nạp tiền
          </Link>
          <Link
            href="/transactions"
            className="rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-3.5 py-2 text-[var(--text-primary)]"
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

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[var(--text-primary)]">
              Lịch sử giao dịch ví
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Sổ cái biến động số dư bất biến · Hiển thị {DEFAULT_PAGE_SIZE}{" "}
              dòng/trang
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-4 py-2.5 text-right">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">
              Số dư hiện tại
            </p>
            <p className="font-mono text-base font-bold text-[var(--accent-primary)]">
              {ctx.profile.balance.toLocaleString("vi-VN")} ₫
            </p>
          </div>
        </div>

        {/* URL-synced type filters */}
        <div
          aria-label="Lọc theo loại giao dịch"
          className="flex flex-wrap items-center gap-2"
        >
          <Link
            href={buildTransactionsHref(null, 1)}
            className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
              activeType === null
                ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-white"
                : "border-white/10 bg-[var(--bg-secondary)] text-slate-300 hover:border-white/25"
            }`}
          >
            Tất cả
          </Link>
          {WALLET_TRANSACTION_TYPES.map((txType) => (
            <Link
              key={txType}
              href={buildTransactionsHref(txType, 1)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                activeType === txType
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-white"
                  : "border-white/10 bg-[var(--bg-secondary)] text-slate-300 hover:border-white/25"
              }`}
            >
              {WALLET_TRANSACTION_TYPE_LABELS[txType]}
            </Link>
          ))}
        </div>

        {transactions.length === 0 ? (
          <EmptyState
            icon={History}
            title="Chưa có giao dịch ví"
            description={
              activeType
                ? `Không tìm thấy giao dịch nào thuộc loại "${WALLET_TRANSACTION_TYPE_LABELS[activeType]}".`
                : "Khi bạn nạp tiền vào ví hoặc mua sản phẩm, lịch sử biến động số dư sẽ hiển thị tại đây."
            }
            actionLabel="Nạp tiền"
            actionHref="/deposit"
          />
        ) : (
          <section className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-4 sm:p-6">
            {/* Mobile card layout */}
            <div className="space-y-3 md:hidden">
              {transactions.map((tx) => {
                const isPositive = tx.amount >= 0;
                return (
                  <div
                    key={tx.id}
                    className="space-y-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${getTypeBadgeClass(tx.type)}`}
                      >
                        {WALLET_TRANSACTION_TYPE_LABELS[tx.type]}
                      </span>
                      <span
                        className={`font-mono text-sm font-bold ${
                          isPositive ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        {isPositive ? "+" : ""}
                        {tx.amount.toLocaleString("vi-VN")} ₫
                      </span>
                    </div>
                    <p className="text-slate-300">{tx.note || "—"}</p>
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="font-mono">
                        {tx.balance_before.toLocaleString("vi-VN")} →{" "}
                        {tx.balance_after.toLocaleString("vi-VN")} ₫
                      </span>
                      <span>
                        {new Intl.DateTimeFormat("vi-VN", {
                          dateStyle: "short",
                          timeStyle: "short",
                          timeZone: "Asia/Ho_Chi_Minh",
                        }).format(new Date(tx.created_at))}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-xs uppercase text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">Loại</th>
                    <th className="py-2.5 pr-4 font-medium">Biến động</th>
                    <th className="py-2.5 pr-4 font-medium">Số dư trước → sau</th>
                    <th className="py-2.5 pr-4 font-medium">Ghi chú</th>
                    <th className="py-2.5 text-right font-medium">Thời gian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {transactions.map((tx) => {
                    const isPositive = tx.amount >= 0;
                    return (
                      <tr key={tx.id} className="text-slate-200">
                        <td className="py-3 pr-4">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${getTypeBadgeClass(tx.type)}`}
                          >
                            {WALLET_TRANSACTION_TYPE_LABELS[tx.type]}
                          </span>
                        </td>
                        <td
                          className={`py-3 pr-4 font-mono font-bold ${
                            isPositive ? "text-emerald-400" : "text-red-400"
                          }`}
                        >
                          {isPositive ? "+" : ""}
                          {tx.amount.toLocaleString("vi-VN")} ₫
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs text-slate-300">
                          {tx.balance_before.toLocaleString("vi-VN")} ₫ →{" "}
                          <span className="font-semibold text-[var(--text-primary)]">
                            {tx.balance_after.toLocaleString("vi-VN")} ₫
                          </span>
                        </td>
                        <td className="max-w-xs py-3 pr-4 text-xs text-slate-300">
                          {tx.note || "—"}
                        </td>
                        <td className="py-3 text-right text-xs text-slate-400">
                          {new Intl.DateTimeFormat("vi-VN", {
                            dateStyle: "short",
                            timeStyle: "short",
                            timeZone: "Asia/Ho_Chi_Minh",
                          }).format(new Date(tx.created_at))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4 text-xs text-slate-300">
                <span>
                  Trang {pagination.page} / {totalPages} ({totalCount} giao dịch)
                </span>
                <div className="flex items-center gap-2">
                  {pagination.page > 1 ? (
                    <Link
                      href={buildTransactionsHref(
                        activeType,
                        pagination.page - 1
                      )}
                      className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3 py-1.5 font-medium transition hover:border-white/25"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Trước</span>
                    </Link>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-xl border border-white/5 bg-[var(--bg-primary)]/50 px-3 py-1.5 text-slate-500">
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Trước</span>
                    </span>
                  )}

                  {pagination.page < totalPages ? (
                    <Link
                      href={buildTransactionsHref(
                        activeType,
                        pagination.page + 1
                      )}
                      className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3 py-1.5 font-medium transition hover:border-white/25"
                    >
                      <span>Sau</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-xl border border-white/5 bg-[var(--bg-primary)]/50 px-3 py-1.5 text-slate-500">
                      <span>Sau</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  )}
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}

export default function TransactionsPage(props: TransactionsPageProps) {
  return (
    <Suspense
      fallback={
        <PageSectionSkeleton className="mx-auto max-w-5xl px-4 py-8 sm:py-12" />
      }
    >
      <TransactionsContent searchParams={props.searchParams} />
    </Suspense>
  );
}

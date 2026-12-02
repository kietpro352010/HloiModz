"use client";

import { History } from "lucide-react";
import { useMemo, useState } from "react";
import type { WalletTransaction, WalletTransactionType } from "@/lib/supabase/types";
import {
  WALLET_TRANSACTION_TYPES,
  WALLET_TRANSACTION_TYPE_LABELS,
} from "@/lib/validation/payment";

function getTypeBadgeClass(type: WalletTransactionType): string {
  switch (type) {
    case "deposit":
      return "border-emerald-500/35 bg-emerald-500/15 text-emerald-200";
    case "purchase":
      return "border-violet-500/35 bg-violet-500/15 text-violet-200";
    case "refund":
      return "border-cyan-500/35 bg-cyan-500/15 text-cyan-200";
    default:
      return "border-amber-500/35 bg-amber-500/15 text-amber-200";
  }
}

export function WalletLedgerSection({
  transactions,
}: {
  transactions: WalletTransaction[];
}) {
  const [activeType, setActiveType] = useState<WalletTransactionType | null>(
    null
  );

  const filteredTransactions = useMemo(() => {
    if (!activeType) return transactions;
    return transactions.filter((tx) => tx.type === activeType);
  }, [transactions, activeType]);

  return (
    <section
      id="lich-su-vi"
      aria-labelledby="wallet-ledger-heading"
      className="space-y-4 rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <History
            className="h-4 w-4 text-[var(--accent-primary)]"
            aria-hidden="true"
          />
          <h2
            id="wallet-ledger-heading"
            className="text-base font-bold text-[var(--text-primary)]"
          >
            Lịch sử biến động số dư ví ({filteredTransactions.length})
          </h2>
        </div>

        <div
          aria-label="Lọc theo loại giao dịch"
          className="flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            onClick={() => setActiveType(null)}
            className={`rounded-xl border px-3 py-1 text-xs font-medium transition ${
              activeType === null
                ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-white"
                : "border-white/10 bg-[var(--bg-primary)] text-slate-300 hover:border-white/25"
            }`}
          >
            Tất cả
          </button>
          {WALLET_TRANSACTION_TYPES.map((txType) => (
            <button
              key={txType}
              type="button"
              onClick={() => setActiveType(txType)}
              className={`rounded-xl border px-3 py-1 text-xs font-medium transition ${
                activeType === txType
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-white"
                  : "border-white/10 bg-[var(--bg-primary)] text-slate-300 hover:border-white/25"
              }`}
            >
              {WALLET_TRANSACTION_TYPE_LABELS[txType]}
            </button>
          ))}
        </div>
      </div>

      {filteredTransactions.length === 0 ? (
        <p className="rounded-xl border border-white/10 bg-[var(--bg-primary)] p-5 text-center text-xs text-slate-400">
          {activeType
            ? `Chưa có giao dịch thuộc loại "${WALLET_TRANSACTION_TYPE_LABELS[activeType]}".`
            : "Khi bạn nạp tiền hoặc mua sản phẩm, mọi biến động số dư ví sẽ hiển thị tại đây."}
        </p>
      ) : (
        <>
          <div className="space-y-2.5 md:hidden">
            {filteredTransactions.map((tx) => {
              const isPositive = tx.amount >= 0;
              return (
                <div
                  key={tx.id}
                  className="space-y-1.5 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${getTypeBadgeClass(tx.type)}`}
                    >
                      {WALLET_TRANSACTION_TYPE_LABELS[tx.type]}
                    </span>
                    <span
                      className={`font-mono text-sm font-bold tabular-nums ${
                        isPositive ? "text-emerald-400" : "text-red-400"
                      }`}
                    >
                      {isPositive ? "+" : ""}
                      {tx.amount.toLocaleString("vi-VN")} ₫
                    </span>
                  </div>
                  <p className="text-slate-300">{tx.note || "—"}</p>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span className="font-mono tabular-nums">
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
                {filteredTransactions.map((tx) => {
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
                        className={`py-3 pr-4 font-mono font-bold tabular-nums ${
                          isPositive ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        {isPositive ? "+" : ""}
                        {tx.amount.toLocaleString("vi-VN")} ₫
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-slate-300 tabular-nums">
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
        </>
      )}
    </section>
  );
}

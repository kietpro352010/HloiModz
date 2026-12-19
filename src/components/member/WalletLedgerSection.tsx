"use client";

import { History } from "lucide-react";
import { useMemo, useState } from "react";
import type { WalletTransaction, WalletTransactionType } from "@/lib/supabase/types";
import {
  WALLET_TRANSACTION_TYPES,
  WALLET_TRANSACTION_TYPE_LABELS,
} from "@/lib/constants/payment";

const VN_LEDGER_DTF = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

function getTypeBadgeClass(type: WalletTransactionType): string {
  switch (type) {
    case "deposit":
      return "border-emerald-200 bg-emerald-500/15 text-emerald-700";
    case "purchase":
      return "border-blue-200 bg-blue-50 text-[#1447E6]";
    case "refund":
      return "border-sky-200 bg-cyan-500/15 text-sky-700";
    default:
      return "border-amber-200 bg-amber-500/15 text-amber-800";
  }
}

function resolveLedgerPoolAnnotation(tx: WalletTransaction): {
  label: string;
  className: string;
} {
  const explicitIsBonus = (
    tx as WalletTransaction & { is_bonus?: boolean | null }
  ).is_bonus;
  const note = tx.note ?? "";

  switch (tx.type) {
    case "deposit":
      if (explicitIsBonus === true) {
        return {
          label: "Thưởng nạp KM (Mua hàng)",
          className: "border-amber-200 bg-amber-500/15 text-amber-800",
        };
      }
      return {
        label: "Tiền nạp ví",
        className: "border-emerald-200 bg-emerald-500/10 text-emerald-700",
      };
    case "withdrawal":
    case "withdrawal_refund":
      return {
        label: "Ngăn tiền nạp",
        className: "border-sky-200 bg-cyan-500/10 text-sky-700",
      };
    case "admin_credit":
      if (typeof explicitIsBonus === "boolean") {
        return explicitIsBonus
          ? {
              label: "Thưởng KM (Chỉ mua hàng)",
              className: "border-amber-200 bg-amber-500/15 text-amber-800",
            }
          : {
              label: "Tiền mặt cộng ví",
              className:
                "border-emerald-200 bg-emerald-500/10 text-emerald-700",
            };
      }
      if (/thưởng|bonus|khuyến mãi|km\b|vip|sự kiện/i.test(note)) {
        return {
          label: "Thưởng KM (Chỉ mua hàng)",
          className: "border-amber-200 bg-amber-500/15 text-amber-800",
        };
      }
      return {
        label: "Tiền mặt cộng ví",
        className: "border-emerald-200 bg-emerald-500/10 text-emerald-700",
      };
    case "admin_debit":
      if (typeof explicitIsBonus === "boolean") {
        return explicitIsBonus
          ? {
              label: "Thu hồi Ví thưởng KM",
              className: "border-amber-200 bg-amber-500/15 text-amber-800",
            }
          : {
              label: "Trừ Ví tiền nạp thực",
              className: "border-rose-200 bg-rose-500/10 text-rose-700",
            };
      }
      return {
        label: "Điều chỉnh trừ ví",
        className: "border-rose-200 bg-rose-500/10 text-rose-700",
      };
    case "refund":
      if (typeof explicitIsBonus === "boolean" && explicitIsBonus) {
        return {
          label: "Hoàn về Ví thưởng KM",
          className: "border-amber-200 bg-amber-500/15 text-amber-800",
        };
      }
      return {
        label: "Hoàn đúng ngăn gốc",
        className: "border-sky-200 bg-cyan-500/10 text-sky-700",
      };
    case "purchase":
      return {
        label: "Trừ Thưởng trước → Tiền nạp",
        className: "border-slate-200 bg-slate-50 text-slate-600",
      };
    default:
      if (explicitIsBonus === true) {
        return {
          label: "Thưởng KM (Chỉ mua hàng)",
          className: "border-amber-200 bg-amber-500/15 text-amber-800",
        };
      }
      return {
        label: "Tiền nạp ví",
        className: "border-emerald-200 bg-emerald-500/10 text-emerald-700",
      };
  }
}

export function WalletLedgerSection({
  transactions,
  balance,
  bonusBalance = 0,
}: {
  transactions: WalletTransaction[];
  balance?: number;
  bonusBalance?: number;
}) {
  const [activeType, setActiveType] = useState<WalletTransactionType | null>(
    null
  );

  const hasHistoricalWithdrawals = useMemo(
    () =>
      transactions.some(
        (tx) => tx.type === "withdrawal" || tx.type === "withdrawal_refund"
      ),
    [transactions]
  );

  const visibleTxTypes = useMemo(
    () =>
      WALLET_TRANSACTION_TYPES.filter(
        (txType) =>
          hasHistoricalWithdrawals ||
          (txType !== "withdrawal" && txType !== "withdrawal_refund")
      ),
    [hasHistoricalWithdrawals]
  );

  const filteredTransactions = useMemo(() => {
    if (!activeType) return transactions;
    return transactions.filter((tx) => tx.type === activeType);
  }, [transactions, activeType]);

  return (
    <section
      id="lich-su-vi"
      aria-labelledby="wallet-ledger-heading"
      className="space-y-4 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-5 sm:p-6"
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
                ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-[var(--accent-primary)] font-semibold"
                : "border-slate-200 bg-[var(--bg-primary)] text-slate-600 hover:border-slate-200"
            }`}
          >
            Tất cả
          </button>
          {visibleTxTypes.map((txType) => (
            <button
              key={txType}
              type="button"
              onClick={() => setActiveType(txType)}
              className={`rounded-xl border px-3 py-1 text-xs font-medium transition ${
                activeType === txType
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-[var(--accent-primary)] font-semibold"
                  : "border-slate-200 bg-[var(--bg-primary)] text-slate-600 hover:border-slate-200"
              }`}
            >
              {WALLET_TRANSACTION_TYPE_LABELS[txType]}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3.5 py-2.5 text-xs text-slate-600">
        <p className="leading-relaxed">
          <strong className="text-emerald-700">Số dư nạp</strong> &amp;{" "}
          <strong className="text-amber-800">Tiền thưởng KM</strong> dùng thanh toán mọi đơn hàng trên shop (hệ thống tự ưu tiên trừ Ví thưởng trước).
        </p>
        {typeof balance === "number" && (
          <p className="font-mono text-[11px] text-slate-600 tabular-nums">
            Số dư khả dụng:{" "}
            <strong className="text-emerald-700">
              {balance.toLocaleString("vi-VN")} ₫
            </strong>
            {bonusBalance > 0 && (
              <>
                {" "}
                · Thưởng KM:{" "}
                <strong className="text-amber-800">
                  {bonusBalance.toLocaleString("vi-VN")} ₫
                </strong>
              </>
            )}
          </p>
        )}
      </div>

      {filteredTransactions.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-5 text-center text-xs text-slate-500">
          {activeType
            ? `Chưa có giao dịch thuộc loại "${WALLET_TRANSACTION_TYPE_LABELS[activeType]}".`
            : "Khi bạn nạp tiền hoặc mua sản phẩm, mọi biến động số dư ví sẽ hiển thị tại đây."}
        </p>
      ) : (
        <>
          <div className="space-y-2.5 md:hidden">
            {filteredTransactions.map((tx) => {
              const isPositive = tx.amount >= 0;
              const poolTag = resolveLedgerPoolAnnotation(tx);
              return (
                <div
                  key={tx.id}
                  className="space-y-1.5 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${getTypeBadgeClass(tx.type)}`}
                      >
                        {WALLET_TRANSACTION_TYPE_LABELS[tx.type]}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${poolTag.className}`}
                      >
                        {poolTag.label}
                      </span>
                    </div>
                    <span
                      className={`font-mono text-sm font-bold tabular-nums ${
                        isPositive ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      {isPositive ? "+" : ""}
                      {tx.amount.toLocaleString("vi-VN")} ₫
                    </span>
                  </div>
                  <p className="text-slate-600">{tx.note || "—"}</p>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="font-mono tabular-nums">
                      {tx.balance_before.toLocaleString("vi-VN")} →{" "}
                      {tx.balance_after.toLocaleString("vi-VN")} ₫
                    </span>
                    <span>
                      {VN_LEDGER_DTF.format(new Date(tx.created_at))}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th scope="col" className="py-2.5 pr-4 font-medium">
                    Loại
                  </th>
                  <th scope="col" className="py-2.5 pr-4 font-medium">
                    Biến động
                  </th>
                  <th scope="col" className="py-2.5 pr-4 font-medium">
                    Số dư trước → sau
                  </th>
                  <th scope="col" className="py-2.5 pr-4 font-medium">
                    Ghi chú
                  </th>
                  <th scope="col" className="py-2.5 text-right font-medium">
                    Thời gian
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredTransactions.map((tx) => {
                  const isPositive = tx.amount >= 0;
                  const poolTag = resolveLedgerPoolAnnotation(tx);
                  return (
                    <tr key={tx.id} className="text-slate-800">
                      <td className="py-3 pr-4">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${getTypeBadgeClass(tx.type)}`}
                          >
                            {WALLET_TRANSACTION_TYPE_LABELS[tx.type]}
                          </span>
                          <span
                            className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-medium ${poolTag.className}`}
                          >
                            {poolTag.label}
                          </span>
                        </div>
                      </td>
                      <td
                        className={`py-3 pr-4 font-mono font-bold tabular-nums ${
                          isPositive ? "text-emerald-700" : "text-rose-700"
                        }`}
                      >
                        {isPositive ? "+" : ""}
                        {tx.amount.toLocaleString("vi-VN")} ₫
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-slate-600 tabular-nums">
                        {tx.balance_before.toLocaleString("vi-VN")} ₫ →{" "}
                        <span className="font-semibold text-[var(--text-primary)]">
                          {tx.balance_after.toLocaleString("vi-VN")} ₫
                        </span>
                      </td>
                      <td className="max-w-xs py-3 pr-4 text-xs text-slate-600">
                        {tx.note || "—"}
                      </td>
                      <td className="py-3 text-right text-xs text-slate-500">
                        {VN_LEDGER_DTF.format(new Date(tx.created_at))}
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

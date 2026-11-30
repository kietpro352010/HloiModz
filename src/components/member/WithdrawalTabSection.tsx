"use client";

import {
  AlertCircle,
  ArrowDownToLine,
  Ban,
  Building2,
  CheckCircle2,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { useState, useTransition } from "react";
import {
  cancelMyWithdrawalAction,
  createWithdrawalRequestAction,
} from "@/app/(member)/deposit/actions";
import { VIETQR_SUPPORTED_BANKS } from "@/lib/payments/vietqr";
import type { WithdrawalRequest, WithdrawalStatus } from "@/lib/supabase/types";
import { WITHDRAWAL_STATUS_LABELS } from "@/lib/validation/payment";

export interface WithdrawalTabSectionProps {
  balance: number;
  withdrawals: WithdrawalRequest[];
  onBalanceChange: (nextBalance: number) => void;
  onWithdrawalsChange: (nextRows: WithdrawalRequest[]) => void;
}

function getWithdrawalBadgeClass(status: WithdrawalStatus): string {
  switch (status) {
    case "pending":
      return "border-amber-500/35 bg-amber-500/15 text-amber-200";
    case "completed":
      return "border-emerald-500/35 bg-emerald-500/15 text-emerald-300";
    case "rejected":
    case "cancelled":
      return "border-rose-500/35 bg-rose-500/15 text-rose-200";
  }
}

export function WithdrawalTabSection({
  balance,
  withdrawals,
  onBalanceChange,
  onWithdrawalsChange,
}: WithdrawalTabSectionProps) {
  const [amountInput, setAmountInput] = useState("50000");
  const [bankName, setBankName] = useState("Vietcombank (VCB)");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountHolder, setAccountHolder] = useState("");
  const [userNote, setUserNote] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const parsedAmount = Number.parseInt(amountInput.replace(/[^\d]/g, ""), 10);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 10_000) {
      setErrorMsg("Số tiền rút tối thiểu là 10.000 ₫.");
      return;
    }

    startTransition(async () => {
      const res = await createWithdrawalRequestAction({
        amount: parsedAmount,
        bankName: bankName.trim(),
        accountNumber: accountNumber.trim(),
        accountHolder: accountHolder.trim().toUpperCase(),
        userNote: userNote.trim(),
      });

      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }

      if (typeof res.balanceAfter === "number") {
        onBalanceChange(res.balanceAfter);
      }
      if (res.withdrawal) {
        onWithdrawalsChange([res.withdrawal, ...withdrawals].slice(0, 20));
      }
      setAccountNumber("");
      setUserNote("");
      setSuccessMsg(res.message);
    });
  };

  const handleCancel = (reqId: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setCancellingId(reqId);

    startTransition(async () => {
      try {
        const res = await cancelMyWithdrawalAction(reqId);
        if (!res.ok) {
          setErrorMsg(res.message);
          return;
        }
        if (typeof res.balanceAfter === "number") {
          onBalanceChange(res.balanceAfter);
        }
        onWithdrawalsChange(
          withdrawals.map((item) =>
            item.id === reqId
              ? {
                  ...item,
                  status: "cancelled",
                  admin_note: "Thành viên tự hủy yêu cầu rút tiền",
                }
              : item
          )
        );
        setSuccessMsg(res.message);
      } finally {
        setCancellingId(null);
      }
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <section className="space-y-4 rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5 sm:p-6 lg:col-span-6">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Số dư có thể rút
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-[var(--accent-primary)] tabular-nums">
              {balance.toLocaleString("vi-VN")} ₫
            </p>
          </div>
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-500/35 bg-cyan-500/10 text-cyan-300">
            <ArrowDownToLine className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 text-xs text-emerald-200">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          <span>
            Khi gửi yêu cầu, số tiền sẽ được <strong>tạm giữ ngay</strong> để đảm bảo đối soát. Nếu bạn tự hủy hoặc Admin từ chối, 100% số tiền được hoàn lại vào Ví ngay lập tức.
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-200">
              Số tiền muốn rút (tối thiểu 10.000 ₫)
            </label>
            <input
              type="number"
              min={10000}
              max={100000000}
              step={1000}
              required
              disabled={isPending}
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3 py-2.5 font-mono text-sm font-semibold text-white"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-200">
              Ngân hàng nhận tiền
            </label>
            <select
              value={bankName}
              disabled={isPending}
              onChange={(e) => setBankName(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3 py-2.5 text-xs text-white"
            >
              {VIETQR_SUPPORTED_BANKS.map((b) => (
                <option key={b.code} value={b.label}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-200">
                Số tài khoản
              </label>
              <input
                type="text"
                required
                minLength={4}
                maxLength={40}
                disabled={isPending}
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder="VD: 1012345678"
                className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3 py-2.5 font-mono text-xs text-white placeholder:text-slate-500"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-200">
                Chủ tài khoản (IN HOA)
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                disabled={isPending}
                value={accountHolder}
                onChange={(e) => setAccountHolder(e.target.value.toUpperCase())}
                placeholder="NGUYEN VAN A"
                className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3 py-2.5 text-xs uppercase text-white placeholder:normal-case placeholder:text-slate-500"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-200">
              Ghi chú (không bắt buộc)
            </label>
            <input
              type="text"
              maxLength={300}
              disabled={isPending}
              value={userNote}
              onChange={(e) => setUserNote(e.target.value)}
              placeholder="Ghi chú thêm cho Admin nếu có..."
              className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3 py-2 text-xs text-white placeholder:text-slate-500"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isPending || balance < 10_000}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-xs font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Đang gửi yêu cầu...</span>
              </>
            ) : (
              <>
                <Building2 className="h-4 w-4" aria-hidden="true" />
                <span>Gửi yêu cầu rút tiền về ngân hàng</span>
              </>
            )}
          </button>
        </form>
      </section>

      <section className="space-y-4 rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5 sm:p-6 lg:col-span-6">
        <h2 className="text-base font-bold text-white">
          Lịch sử yêu cầu rút tiền ({withdrawals.length})
        </h2>

        {withdrawals.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">
            Bạn chưa gửi yêu cầu rút tiền nào.
          </p>
        ) : (
          <ul className="space-y-3">
            {withdrawals.map((req) => (
              <li
                key={req.id}
                className="space-y-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-violet-300">
                    {req.request_code}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getWithdrawalBadgeClass(req.status)}`}
                  >
                    {WITHDRAWAL_STATUS_LABELS[req.status]}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-300">
                    {req.bank_name} ·{" "}
                    <span className="font-mono text-white">
                      {req.account_number}
                    </span>{" "}
                    ({req.account_holder})
                  </span>
                  <span className="font-mono text-sm font-bold text-white tabular-nums">
                    {req.amount.toLocaleString("vi-VN")} ₫
                  </span>
                </div>

                {req.admin_note && (
                  <p className="rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-2.5 py-1.5 text-[11px] text-slate-300">
                    Phản hồi: {req.admin_note}
                  </p>
                )}

                {req.status === "pending" && (
                  <div className="pt-1">
                    <button
                      type="button"
                      disabled={isPending && cancellingId === req.id}
                      onClick={() => handleCancel(req.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      {isPending && cancellingId === req.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Hủy yêu cầu &amp; Hoàn ví</span>
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

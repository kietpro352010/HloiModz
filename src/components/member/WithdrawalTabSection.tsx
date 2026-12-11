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
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import {
  cancelMyWithdrawalAction,
  createWithdrawalRequestAction,
} from "@/app/(member)/deposit/actions";
import { VIETQR_SUPPORTED_BANKS } from "@/lib/payments/vietqr";
import type { WithdrawalRequest, WithdrawalStatus } from "@/lib/supabase/types";
import { WITHDRAWAL_STATUS_LABELS } from "@/lib/validation/payment";

const WALLET_BALANCE_SYNC_EVENT = "hloi:wallet-balance-sync";
const LAST_WITHDRAWAL_BANK_STORAGE_KEY = "hloi_last_withdrawal_bank_v1";

function sanitizeWithdrawalAmountDigits(raw: string): string {
  return raw
    .replace(/[^\d]/g, "")
    .replace(/^0+(?=\d)/, "")
    .slice(0, 10);
}

function formatWithdrawalAmountDots(rawDigits: string): string {
  const digits = sanitizeWithdrawalAmountDigits(rawDigits);
  if (!digits) return "";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function dispatchWithdrawalWalletSync(
  nextBalance: number,
  bonusBalance: number
): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(
      new CustomEvent(WALLET_BALANCE_SYNC_EVENT, {
        detail: { balance: nextBalance, bonusBalance },
      })
    );
  } catch {
    // Ignore outside browser environments
  }
}

export interface WithdrawalTabSectionProps {
  balance: number;
  bonusBalance?: number;
  withdrawals: WithdrawalRequest[];
  hasRecoveryPin?: boolean;
  onBalanceChange: (nextBalance: number) => void;
  onWithdrawalsChange: (nextRows: WithdrawalRequest[]) => void;
}

function getWithdrawalBadgeClass(status: WithdrawalStatus): string {
  switch (status) {
    case "pending":
      return "border-amber-200 bg-amber-500/15 text-amber-800";
    case "completed":
      return "border-emerald-200 bg-emerald-500/15 text-emerald-700";
    case "rejected":
    case "cancelled":
      return "border-rose-200 bg-rose-500/15 text-rose-700";
  }
}

export function WithdrawalTabSection({
  balance,
  bonusBalance = 0,
  withdrawals,
  hasRecoveryPin = false,
  onBalanceChange,
  onWithdrawalsChange,
}: WithdrawalTabSectionProps) {
  const router = useRouter();
  const withdrawableCash = Math.max(0, balance - bonusBalance);
  const latestSavedWithdrawal = withdrawals[0];
  const [amountInput, setAmountInput] = useState("50000");
  const [bankName, setBankName] = useState(
    () => latestSavedWithdrawal?.bank_name || "Vietcombank (VCB)"
  );
  const [accountNumber, setAccountNumber] = useState(
    () => latestSavedWithdrawal?.account_number || ""
  );
  const [accountHolder, setAccountHolder] = useState(
    () => latestSavedWithdrawal?.account_holder || ""
  );
  const [userNote, setUserNote] = useState("");
  const [withdrawalPin, setWithdrawalPin] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  useEffect(() => {
    if (latestSavedWithdrawal) return;
    const timer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(
          LAST_WITHDRAWAL_BANK_STORAGE_KEY
        );
        if (!raw) return;
        const parsed = JSON.parse(raw) as {
          bankName?: unknown;
          accountNumber?: unknown;
          accountHolder?: unknown;
        };
        if (typeof parsed.bankName === "string" && parsed.bankName.trim()) {
          setBankName(parsed.bankName.trim());
        }
        if (
          typeof parsed.accountNumber === "string" &&
          parsed.accountNumber.trim()
        ) {
          setAccountNumber(parsed.accountNumber.trim());
        }
        if (
          typeof parsed.accountHolder === "string" &&
          parsed.accountHolder.trim()
        ) {
          setAccountHolder(parsed.accountHolder.trim().toUpperCase());
        }
      } catch {
        // Ignore storage access errors
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [latestSavedWithdrawal]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const parsedAmount = Number.parseInt(amountInput.replace(/[^\d]/g, ""), 10);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 10_000) {
      setErrorMsg("Số tiền rút tối thiểu là 10.000 ₫.");
      return;
    }
    if (parsedAmount % 10_000 !== 0) {
      setErrorMsg(
        "Số tiền rút phải là bội số chẵn 10.000 ₫ (10k, 20k, 50k, 100k...)."
      );
      return;
    }
    if (parsedAmount > withdrawableCash) {
      setErrorMsg(
        bonusBalance > 0
          ? `Số dư tiền nạp thực có thể rút là ${withdrawableCash.toLocaleString("vi-VN")} ₫ (không bao gồm ${bonusBalance.toLocaleString("vi-VN")} ₫ thưởng mua hàng).`
          : "Số dư ví khả dụng không đủ để rút mức này."
      );
      return;
    }

    if (hasRecoveryPin && !/^[0-9]{6}$/.test(withdrawalPin.trim())) {
      setErrorMsg("Vui lòng nhập đủ 6 chữ số Mã PIN bảo mật để xác nhận rút tiền.");
      return;
    }

    startTransition(async () => {
      const res = await createWithdrawalRequestAction({
        amount: parsedAmount,
        bankName: bankName.trim(),
        accountNumber: accountNumber.trim(),
        accountHolder: accountHolder.trim().toUpperCase(),
        userNote: userNote.trim(),
        withdrawalPin: withdrawalPin.trim(),
      });

      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }

      if (typeof res.balanceAfter === "number") {
        onBalanceChange(res.balanceAfter);
        dispatchWithdrawalWalletSync(res.balanceAfter, bonusBalance);
      }
      if (res.withdrawal) {
        onWithdrawalsChange([res.withdrawal, ...withdrawals].slice(0, 20));
      }
      try {
        window.localStorage.setItem(
          LAST_WITHDRAWAL_BANK_STORAGE_KEY,
          JSON.stringify({
            bankName: bankName.trim(),
            accountNumber: accountNumber.trim(),
            accountHolder: accountHolder.trim().toUpperCase(),
          })
        );
      } catch {
        // Ignore storage quota / privacy mode errors
      }
      setUserNote("");
      setWithdrawalPin("");
      setSuccessMsg(res.message);
      router.refresh();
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
          dispatchWithdrawalWalletSync(res.balanceAfter, bonusBalance);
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
        router.refresh();
      } finally {
        setCancellingId(null);
      }
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-5 sm:p-6 lg:col-span-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Số dư tiền nạp có thể rút
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-[var(--accent-text,var(--accent-primary))] tabular-nums">
              {withdrawableCash.toLocaleString("vi-VN")} ₫
            </p>
            {bonusBalance > 0 && (
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                Tổng ví: {balance.toLocaleString("vi-VN")} ₫ (riêng{" "}
                <span className="text-emerald-700">
                  {bonusBalance.toLocaleString("vi-VN")} ₫ thưởng
                </span>{" "}
                chỉ dùng để mua sản phẩm)
              </p>
            )}
          </div>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-sky-200 bg-cyan-500/10 text-sky-700">
            <ArrowDownToLine className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-500/5 p-3 text-xs text-emerald-700">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          <span>
            Khi gửi yêu cầu, số tiền chẵn 10k sẽ được <strong>tạm giữ ngay</strong> để đối soát. Nếu bạn tự hủy hoặc Admin từ chối, 100% số tiền hoàn lại vào Ví ngay lập tức.
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs" noValidate>
          <div>
            <label
              htmlFor="withdraw-amount-input"
              className="mb-1 block font-medium text-slate-800"
            >
              Số tiền muốn rút (bội số chẵn 10.000 ₫)
            </label>
            <input
              id="withdraw-amount-input"
              type="text"
              inputMode="numeric"
              min={10000}
              max={100000000}
              step={10000}
              required
              disabled={isPending}
              value={formatWithdrawalAmountDots(amountInput)}
              onChange={(e) =>
                setAmountInput(sanitizeWithdrawalAmountDigits(e.target.value))
              }
              className="w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3.5 py-2.5 font-mono text-sm font-semibold text-slate-900 tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="withdraw-bank-select"
              className="mb-1 block font-medium text-slate-800"
            >
              Ngân hàng nhận tiền
            </label>
            <select
              id="withdraw-bank-select"
              value={bankName}
              disabled={isPending}
              onChange={(e) => setBankName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-2.5 text-xs text-slate-900"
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
              <label
                htmlFor="withdraw-account-number"
                className="mb-1 block font-medium text-slate-800"
              >
                Số tài khoản
              </label>
              <input
                id="withdraw-account-number"
                type="text"
                required
                minLength={4}
                maxLength={40}
                disabled={isPending}
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder="VD: 1012345678"
                className="w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-2.5 font-mono text-xs text-slate-900 placeholder:text-slate-500"
              />
            </div>
            <div>
              <label
                htmlFor="withdraw-account-holder"
                className="mb-1 block font-medium text-slate-800"
              >
                Chủ tài khoản (IN HOA)
              </label>
              <input
                id="withdraw-account-holder"
                type="text"
                required
                minLength={2}
                maxLength={100}
                disabled={isPending}
                value={accountHolder}
                onChange={(e) => setAccountHolder(e.target.value.toUpperCase())}
                placeholder="NGUYEN VAN A"
                className="w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-2.5 text-xs uppercase text-slate-900 placeholder:normal-case placeholder:text-slate-500"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="withdraw-user-note"
              className="mb-1 block font-medium text-slate-800"
            >
              Ghi chú (không bắt buộc)
            </label>
            <input
              id="withdraw-user-note"
              type="text"
              maxLength={300}
              disabled={isPending}
              value={userNote}
              onChange={(e) => setUserNote(e.target.value)}
              placeholder="Ghi chú thêm cho Admin nếu có..."
              className="w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-2.5 text-xs text-slate-900 placeholder:text-slate-500"
            />
          </div>

          {hasRecoveryPin ? (
            <div>
              <label
                htmlFor="withdraw-pin-input"
                className="mb-1 block font-medium text-slate-800"
              >
                Mã PIN bảo mật 6 số (Xác nhận rút tiền){" "}
                <span className="text-rose-400">*</span>
              </label>
              <input
                id="withdraw-pin-input"
                type="password"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                disabled={isPending}
                autoComplete="off"
                value={withdrawalPin}
                onChange={(e) =>
                  setWithdrawalPin(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="Nhập 6 chữ số PIN của tài khoản"
                className="w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-2.5 font-mono text-sm tracking-widest text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500"
              />
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)]/70 px-3 py-2 text-xs text-slate-500">
              <span>
                Mẹo bảo mật: Cài đặt Mã PIN 6 số để yêu cầu xác nhận khi rút tiền.
              </span>
              <Link
                href="/account"
                className="font-semibold text-[var(--accent-text)] hover:underline"
              >
                Cài PIN ngay →
              </Link>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-500/10 p-3 text-rose-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-500/10 p-3 text-emerald-700"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isPending || withdrawableCash < 10_000}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid,var(--accent-primary))] px-4 py-2.5 text-xs font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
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

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-5 sm:p-6 lg:col-span-6">
        <h2 className="text-base font-bold text-slate-900">
          Lịch sử yêu cầu rút tiền ({withdrawals.length})
        </h2>

        {withdrawals.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            Bạn chưa gửi yêu cầu rút tiền nào.
          </p>
        ) : (
          <ul className="space-y-3">
            {withdrawals.map((req) => (
              <li
                key={req.id}
                className="space-y-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[var(--accent-text,var(--accent-primary))]">
                    {req.request_code}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getWithdrawalBadgeClass(req.status)}`}
                  >
                    {WITHDRAWAL_STATUS_LABELS[req.status]}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-600">
                    {req.bank_name} ·{" "}
                    <span className="font-mono text-slate-900">
                      {req.account_number}
                    </span>{" "}
                    ({req.account_holder})
                  </span>
                  <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    {req.amount.toLocaleString("vi-VN")} ₫
                  </span>
                </div>

                {req.admin_note && (
                  <p className="rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1.5 text-[11px] text-slate-600">
                    Phản hồi: {req.admin_note}
                  </p>
                )}

                {req.status === "pending" && (
                  <div className="pt-1">
                    <button
                      type="button"
                      disabled={isPending && cancellingId === req.id}
                      onClick={() => handleCancel(req.id)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-500/20 disabled:opacity-50"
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

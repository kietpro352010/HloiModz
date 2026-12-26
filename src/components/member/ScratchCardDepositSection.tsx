"use client";

import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  Send,
  ShieldCheck,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { createScratchCardDepositAction } from "@/app/(member)/deposit/actions";
import type { Deposit } from "@/lib/supabase/types";
import {
  DEFAULT_SCRATCH_CARD_WRONG_DENOM_PENALTY_PERCENT,
  MAX_PENDING_DEPOSITS_PER_USER,
  SCRATCH_CARD_TELCOS,
  SCRATCH_CARD_VALUES,
  calculateScratchCardCreditVnd,
  resolveScratchCardRatePercent,
  type ScratchCardRatesMap,
  type ScratchCardTelco,
} from "@/lib/constants/payment";

export interface ScratchCardDepositSectionProps {
  balance: number;
  bonusBalance?: number;
  pendingCount: number;
  shortfallAmount?: number;
  initialSuggestedAmount?: number;
  scratchCardRates?: Partial<ScratchCardRatesMap>;
  wrongDenomPenaltyPercent?: number;
  cardGatewayAutoEnabled?: boolean;
  onSubmitted: (deposit: Deposit) => void;
}

function pickInitialCardValue(
  suggestedAmount: number | undefined,
  ratePercent: number
): number {
  if (!suggestedAmount || suggestedAmount <= 0) return 50_000;
  for (const val of SCRATCH_CARD_VALUES) {
    if (calculateScratchCardCreditVnd(val, ratePercent) >= suggestedAmount) {
      return val;
    }
  }
  return SCRATCH_CARD_VALUES[SCRATCH_CARD_VALUES.length - 1] ?? 100_000;
}

export function ScratchCardDepositSection({
  balance,
  bonusBalance = 0,
  pendingCount,
  shortfallAmount,
  initialSuggestedAmount,
  scratchCardRates,
  wrongDenomPenaltyPercent = DEFAULT_SCRATCH_CARD_WRONG_DENOM_PENALTY_PERCENT,
  cardGatewayAutoEnabled = false,
  onSubmitted,
}: ScratchCardDepositSectionProps) {
  const router = useRouter();
  const [telco, setTelco] = useState<ScratchCardTelco>("VIETTEL");
  const initialRate = resolveScratchCardRatePercent("VIETTEL", scratchCardRates);
  const [cardValue, setCardValue] = useState<number>(() =>
    pickInitialCardValue(shortfallAmount ?? initialSuggestedAmount, initialRate)
  );
  const [serialNumber, setSerialNumber] = useState("");
  const [cardPin, setCardPin] = useState("");
  const [userNote, setUserNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const activeRatePercent = useMemo(
    () => resolveScratchCardRatePercent(telco, scratchCardRates),
    [telco, scratchCardRates]
  );
  const netCredit = useMemo(
    () => calculateScratchCardCreditVnd(cardValue, activeRatePercent),
    [cardValue, activeRatePercent]
  );
  const feeAmount = Math.max(0, cardValue - netCredit);
  const withdrawableCash = Math.max(0, balance - bonusBalance);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (pendingCount >= MAX_PENDING_DEPOSITS_PER_USER) {
      setErrorMsg(
        `Bạn đang có ${pendingCount}/${MAX_PENDING_DEPOSITS_PER_USER} yêu cầu nạp chờ xử lý. Vui lòng đợi Admin duyệt hoặc hủy bớt trước khi gửi thêm.`
      );
      return;
    }

    const cleanSerial = serialNumber.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    const cleanPin = cardPin.replace(/[^A-Za-z0-9]/g, "").toUpperCase();

    if (cleanSerial.length < 8 || cleanSerial.length > 24) {
      setErrorMsg("Số Seri thẻ phải gồm 8 đến 24 ký tự chữ hoặc số.");
      return;
    }
    if (cleanPin.length < 8 || cleanPin.length > 24) {
      setErrorMsg("Mã thẻ cào phải gồm 8 đến 24 ký tự chữ hoặc số.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await createScratchCardDepositAction({
        telco,
        cardValue,
        serialNumber: cleanSerial,
        cardPin: cleanPin,
        userNote: userNote.trim(),
      });

      if (!res.ok || !res.deposit) {
        setErrorMsg(res.message);
        return;
      }

      setSerialNumber("");
      setCardPin("");
      setUserNote("");
      setSuccessMsg(res.message);
      onSubmitted(res.deposit);
      router.refresh();
    } catch {
      setErrorMsg("Lỗi kết nối máy chủ khi gửi thẻ cào. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid gap-3.5 sm:gap-6 lg:grid-cols-12">
      <section className="vault-card min-w-0 rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)] p-3.5 sm:p-6 lg:col-span-7">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-2.5 sm:items-start sm:gap-4 sm:pb-4">
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 sm:text-xs">
              Số dư ví hiện tại
            </p>
            <p className="mt-0.5 font-mono text-xl font-bold text-[var(--accent-text,var(--accent-primary))] tabular-nums sm:mt-1 sm:text-2xl">
              {balance.toLocaleString("vi-VN")} ₫
            </p>
            {bonusBalance > 0 && (
              <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums sm:mt-1">
                Tiền nạp: {withdrawableCash.toLocaleString("vi-VN")} ₫ · Thưởng:{" "}
                <span className="text-emerald-700">
                  {bonusBalance.toLocaleString("vi-VN")} ₫
                </span>
              </p>
            )}
          </div>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15 sm:h-11 sm:w-11">
            <CreditCard
              className="h-4 w-4 text-[var(--accent-text,var(--accent-primary))] sm:h-5 sm:w-5"
              aria-hidden="true"
            />
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-3.5 space-y-3 sm:mt-5 sm:space-y-4">
          <div className="space-y-1.5 sm:space-y-2">
            <label
              htmlFor="scratch-card-telco"
              className="block text-xs font-medium text-slate-800 sm:text-sm"
            >
              Loại thẻ / Nhà mạng
            </label>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 sm:gap-2">
              {SCRATCH_CARD_TELCOS.map((item) => {
                const active = telco === item.value;
                const itemRate = resolveScratchCardRatePercent(
                  item.value,
                  scratchCardRates
                );
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => {
                      setTelco(item.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    aria-pressed={active}
                    className={`flex min-h-9 flex-col items-center justify-center rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition sm:min-h-11 sm:px-3 sm:py-2 ${
                      active
                        ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]"
                        : "border-slate-200 bg-[var(--bg-primary)] text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    <span>{item.label}</span>
                    <span className="font-mono text-[10px] font-medium opacity-80 tabular-nums">
                      Nhận {itemRate}%
                    </span>
                  </button>
                );
              })}
            </div>
            <select
              id="scratch-card-telco"
              value={telco}
              onChange={(e) => setTelco(e.target.value as ScratchCardTelco)}
              className="sr-only"
              aria-label="Chọn nhà mạng thẻ cào"
            >
              {SCRATCH_CARD_TELCOS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5 sm:space-y-2">
            <label className="block text-xs font-medium text-slate-800 sm:text-sm">
              Mệnh giá thẻ cào (Thực nhận {activeRatePercent}%)
            </label>
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
              {SCRATCH_CARD_VALUES.map((val) => {
                const active = cardValue === val;
                const credit = calculateScratchCardCreditVnd(
                  val,
                  activeRatePercent
                );
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setCardValue(val);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    aria-pressed={active}
                    className={`flex min-h-12 flex-col items-center justify-center rounded-xl border px-1.5 py-1.5 transition sm:min-h-14 sm:px-2 sm:py-2 ${
                      active
                        ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]"
                        : "border-slate-200 bg-[var(--bg-primary)] text-slate-700 hover:border-slate-300"
                    }`}
                  >
                    <span className="whitespace-nowrap font-mono text-[11px] font-bold tabular-nums sm:text-xs">
                      {val.toLocaleString("vi-VN")} ₫
                    </span>
                    <span className="mt-0.5 whitespace-nowrap font-mono text-[9.5px] text-emerald-700 tabular-nums sm:text-[10px]">
                      +{credit.toLocaleString("vi-VN")} ₫
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3">
            <div className="space-y-1">
              <label
                htmlFor="scratch-card-serial"
                className="block text-xs font-medium text-slate-800 sm:text-sm"
              >
                Số Seri thẻ <span className="text-rose-500">*</span>
              </label>
              <input
                id="scratch-card-serial"
                type="text"
                required
                autoComplete="off"
                spellCheck={false}
                maxLength={32}
                value={serialNumber}
                onChange={(e) => {
                  setSerialNumber(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Nhập đúng số Seri trên thẻ"
                className="min-h-10 w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)] placeholder:text-slate-500 focus:border-[var(--accent-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)] sm:min-h-11 sm:px-3.5 sm:py-2 sm:text-sm"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="scratch-card-pin"
                className="block text-xs font-medium text-slate-800 sm:text-sm"
              >
                Mã thẻ cào (PIN) <span className="text-rose-500">*</span>
              </label>
              <input
                id="scratch-card-pin"
                type="text"
                required
                autoComplete="off"
                spellCheck={false}
                maxLength={32}
                value={cardPin}
                onChange={(e) => {
                  setCardPin(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Nhập mã thẻ cào"
                className="min-h-10 w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)] placeholder:text-slate-500 focus:border-[var(--accent-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)] sm:min-h-11 sm:px-3.5 sm:py-2 sm:text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="scratch-card-note"
              className="block text-xs font-medium text-slate-600"
            >
              Ghi chú cho Admin (không bắt buộc)
            </label>
            <input
              id="scratch-card-note"
              type="text"
              maxLength={200}
              value={userNote}
              onChange={(e) => setUserNote(e.target.value)}
              placeholder="Ví dụ: Đã kiểm tra kỹ mệnh giá..."
              className="min-h-10 w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-slate-500 focus:border-[var(--accent-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)]"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-500/10 p-3 text-xs text-rose-700"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-500"
                aria-hidden="true"
              />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-500/10 p-3 text-xs text-emerald-700"
            >
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                aria-hidden="true"
              />
              <span>{successMsg}</span>
            </div>
          )}

          <button
            type="submit"
            data-testid="submit-scratch-card-btn"
            disabled={
              submitting || pendingCount >= MAX_PENDING_DEPOSITS_PER_USER
            }
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid,var(--accent-primary))] px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Đang gửi thẻ cào...</span>
              </>
            ) : (
              <>
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>
                  Gửi thẻ cào — Nhận {netCredit.toLocaleString("vi-VN")} ₫ vào Ví
                </span>
              </>
            )}
          </button>
        </form>
      </section>

      <aside className="vault-card min-w-0 space-y-3 rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)] p-3.5 sm:space-y-4 sm:p-6 lg:col-span-5">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2.5 sm:pb-3">
          <ShieldCheck
            className="h-4 w-4 text-[var(--accent-text,var(--accent-primary))] sm:h-5 sm:w-5"
            aria-hidden="true"
          />
          <h2 className="text-sm font-bold text-[var(--text-primary)] sm:text-base">
            Chi tiết quy đổi thẻ cào
          </h2>
        </div>

        <div className="space-y-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3 text-xs sm:space-y-2.5 sm:p-4">
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Nhà mạng</span>
            <span className="font-semibold text-[var(--text-primary)]">
              {SCRATCH_CARD_TELCOS.find((t) => t.value === telco)?.label ?? telco}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Mệnh giá thẻ</span>
            <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
              {cardValue.toLocaleString("vi-VN")} ₫
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">
              Khấu hao đổi thẻ ({100 - activeRatePercent}%)
            </span>
            <span className="font-mono font-semibold text-rose-700 tabular-nums">
              -{feeAmount.toLocaleString("vi-VN")} ₫
            </span>
          </div>
          <div className="flex items-center justify-between border-t border-slate-200 pt-2.5">
            <span className="font-semibold text-[var(--text-primary)]">
              Thực nhận vào Ví ({activeRatePercent}%)
            </span>
            <span
              data-testid="scratch-card-net-credit"
              className="font-mono text-base font-bold text-emerald-700 tabular-nums"
            >
              +{netCredit.toLocaleString("vi-VN")} ₫
            </span>
          </div>
        </div>

        {typeof shortfallAmount === "number" && shortfallAmount > 0 && (
          <div
            data-testid="scratch-card-shortfall-indicator"
            className={`rounded-xl border p-3 text-xs ${
              netCredit >= shortfallAmount
                ? "border-emerald-200 bg-emerald-500/10 text-emerald-800"
                : "border-amber-200 bg-amber-500/10 text-amber-800"
            }`}
          >
            {netCredit >= shortfallAmount ? (
              <p className="leading-relaxed">
                Đơn hàng đang cần thêm{" "}
                <strong className="font-mono tabular-nums">
                  {shortfallAmount.toLocaleString("vi-VN")} ₫
                </strong>{" "}
                → Thẻ này nhận{" "}
                <strong className="font-mono tabular-nums">
                  +{netCredit.toLocaleString("vi-VN")} ₫
                </strong>{" "}
                (đủ thanh toán sau khi Admin duyệt).
              </p>
            ) : (
              <p className="leading-relaxed">
                Đơn hàng đang cần thêm{" "}
                <strong className="font-mono tabular-nums">
                  {shortfallAmount.toLocaleString("vi-VN")} ₫
                </strong>{" "}
                → Thẻ này nhận{" "}
                <strong className="font-mono tabular-nums">
                  +{netCredit.toLocaleString("vi-VN")} ₫
                </strong>{" "}
                — còn thiếu{" "}
                <strong className="font-mono tabular-nums">
                  {(shortfallAmount - netCredit).toLocaleString("vi-VN")} ₫
                </strong>
                . Chọn mệnh giá lớn hơn hoặc gửi thêm thẻ.
              </p>
            )}
          </div>
        )}

        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-500/10 p-3.5 text-xs text-amber-800">
          <p className="inline-flex items-center gap-1.5 font-semibold">
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {cardGatewayAutoEnabled
                ? "Gạch thẻ tự động 24/7 (15 – 60 giây)"
                : "Quy trình duyệt tay minh bạch"}
            </span>
          </p>
          <ul className="list-disc space-y-1 pl-4 text-[11px] leading-relaxed">
            <li>
              {cardGatewayAutoEnabled ? (
                <>
                  Hệ thống tự động kiểm tra thẻ cào qua cổng đối tác và cộng{" "}
                  <strong>{activeRatePercent}% mệnh giá</strong> vào Ví trong 15–60 giây.
                </>
              ) : (
                <>
                  Thẻ cào sau khi gửi sẽ ở trạng thái <strong>Chờ Admin duyệt</strong> và cộng{" "}
                  <strong>{activeRatePercent}% mệnh giá</strong> ngay khi hợp lệ.
                </>
              )}
            </li>
            <li>
              <strong>Lưu ý sai mệnh giá:</strong> Chọn sai mệnh giá so với thẻ thực sẽ bị phạt{" "}
              <strong>{wrongDenomPenaltyPercent}%</strong> tính trên{" "}
              <strong>mệnh giá nhỏ hơn</strong> (theo quy định nhà mạng). Hãy kiểm tra kỹ trước khi gửi!
            </li>
            <li>
              Muốn nhận <strong>100% không mất phí</strong> và cộng tiền tức thì, hãy chọn tab{" "}
              <strong>Nạp VietQR</strong>.
            </li>
          </ul>
        </div>
      </aside>
    </div>
  );
}

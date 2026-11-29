"use client";

import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  QrCode,
  RefreshCw,
  Wallet,
} from "lucide-react";
import Image from "next/image";
import QRCode from "qrcode";
import { useCallback, useEffect, useMemo, useState } from "react";
import { cancelPendingDepositAction } from "@/app/(member)/deposit/actions";
import type { Deposit, DepositStatus } from "@/lib/supabase/types";
import {
  DEPOSIT_STATUS_LABELS,
  MAX_PENDING_DEPOSITS_PER_USER,
  createDepositAmountSchema,
} from "@/lib/validation/payment";

interface DepositClientProps {
  initialBalance: number;
  minAmount: number;
  maxAmount: number;
  zalopayConfigured: boolean;
  initialDeposits: Deposit[];
}

const PRESET_AMOUNTS = [20_000, 50_000, 100_000, 200_000, 500_000];
const POLL_INTERVAL_MS = 4_000;

function isSafeHttpsUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function getStatusBadgeClass(status: DepositStatus): string {
  switch (status) {
    case "paid":
      return "border-emerald-500/30 bg-emerald-500/15 text-emerald-300";
    case "pending":
      return "border-amber-500/30 bg-amber-500/15 text-amber-200";
    case "expired":
      return "border-slate-500/30 bg-slate-500/15 text-slate-300";
    case "failed":
    case "cancelled":
      return "border-red-500/30 bg-red-500/15 text-red-300";
  }
}

function formatCountdown(expiresAtIso: string, nowMs: number): string {
  const expiresMs = new Date(expiresAtIso).getTime();
  if (!Number.isFinite(expiresMs)) return "00:00";
  const remainingSec = Math.max(0, Math.floor((expiresMs - nowMs) / 1000));
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function DepositClient({
  initialBalance,
  minAmount,
  maxAmount,
  zalopayConfigured,
  initialDeposits,
}: DepositClientProps) {
  const [balance, setBalance] = useState(initialBalance);
  const [deposits, setDeposits] = useState<Deposit[]>(initialDeposits);
  const [amountInput, setAmountInput] = useState<string>(
    String(Math.max(minAmount, 50_000 <= maxAmount ? 50_000 : minAmount))
  );
  const [submitting, setSubmitting] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [cancellingDepositId, setCancellingDepositId] = useState<string | null>(
    null
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{
    type: "success" | "info" | "error";
    text: string;
  } | null>(null);

  const [activeDepositId, setActiveDepositId] = useState<string | null>(
    () => initialDeposits.find((d) => d.status === "pending")?.id ?? null
  );
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const activeDeposit = useMemo(
    () => deposits.find((d) => d.id === activeDepositId) ?? null,
    [deposits, activeDepositId]
  );

  const pendingCount = useMemo(
    () => deposits.filter((d) => d.status === "pending").length,
    [deposits]
  );

  const presetOptions = useMemo(
    () => PRESET_AMOUNTS.filter((val) => val >= minAmount && val <= maxAmount),
    [minAmount, maxAmount]
  );

  const upsertDeposit = useCallback((updated: Deposit) => {
    setDeposits((prev) => {
      const exists = prev.some((d) => d.id === updated.id);
      if (!exists) return [updated, ...prev].slice(0, 20);
      return prev.map((d) => (d.id === updated.id ? updated : d));
    });
  }, []);

  const pollDepositStatus = useCallback(
    async (depositId: string, manual = false) => {
      if (manual) setCheckingStatus(true);
      try {
        const response = await fetch(
          `/api/payments/zalopay/status?depositId=${encodeURIComponent(depositId)}`,
          {
            method: "GET",
            cache: "no-store",
          }
        );

        if (!response.ok) {
          if (manual) {
            const errBody = (await response.json().catch(() => null)) as {
              error?: string;
            } | null;
            setStatusNotice({
              type: "error",
              text:
                errBody?.error ?? "Không thể kiểm tra trạng thái giao dịch.",
            });
          }
          return;
        }

        const payload = (await response.json()) as {
          deposit?: Deposit;
          balance?: number;
        };

        if (typeof payload.balance === "number") {
          setBalance(payload.balance);
        }

        if (payload.deposit) {
          upsertDeposit(payload.deposit);
          if (payload.deposit.status === "paid") {
            setStatusNotice({
              type: "success",
              text: `Nạp thành công ${payload.deposit.amount.toLocaleString("vi-VN")} ₫ vào ví!`,
            });
          } else if (payload.deposit.status === "expired") {
            setStatusNotice({
              type: "info",
              text: "Giao dịch nạp tiền đã hết hạn thanh toán.",
            });
          } else if (payload.deposit.status === "failed") {
            setStatusNotice({
              type: "error",
              text:
                payload.deposit.error_note ||
                "Giao dịch nạp tiền không thành công.",
            });
          } else if (payload.deposit.status === "cancelled") {
            setStatusNotice({
              type: "info",
              text:
                payload.deposit.error_note ||
                "Giao dịch nạp tiền đang chờ đã được hủy.",
            });
          } else if (manual) {
            setStatusNotice({
              type: "info",
              text: "Giao dịch vẫn đang chờ thanh toán trên ZaloPay.",
            });
          }
        }
      } catch {
        if (manual) {
          setStatusNotice({
            type: "error",
            text: "Lỗi mạng khi kiểm tra trạng thái giao dịch.",
          });
        }
      } finally {
        if (manual) setCheckingStatus(false);
      }
    },
    [upsertDeposit]
  );

  // Render QR code from ZaloPay qr_code string
  useEffect(() => {
    const rawQr = activeDeposit?.qr_code;
    if (!rawQr) {
      return;
    }

    let cancelled = false;
    QRCode.toDataURL(rawQr, {
      width: 240,
      margin: 2,
      color: {
        dark: "#06060A",
        light: "#FFFFFF",
      },
    })
      .then((dataUrl) => {
        if (!cancelled) {
          setQrDataUrl(dataUrl);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQrDataUrl(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeDeposit?.id, activeDeposit?.qr_code]);

  // Countdown tick & 4s polling while active deposit is pending
  const activeDepositIdForPoll = activeDeposit?.id ?? null;
  const activeDepositStatusForPoll = activeDeposit?.status ?? null;

  useEffect(() => {
    if (!activeDepositIdForPoll || activeDepositStatusForPoll !== "pending") {
      return;
    }

    const tickTimer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    const pollTimer = setInterval(() => {
      void pollDepositStatus(activeDepositIdForPoll, false);
    }, POLL_INTERVAL_MS);

    return () => {
      clearInterval(tickTimer);
      clearInterval(pollTimer);
    };
  }, [activeDepositIdForPoll, activeDepositStatusForPoll, pollDepositStatus]);

  async function handleCancelPendingDeposit(depositId: string) {
    setFormError(null);
    setStatusNotice(null);
    setCancellingDepositId(depositId);

    try {
      const res = await cancelPendingDepositAction(depositId);
      if (!res.ok) {
        setStatusNotice({
          type: "error",
          text: res.message,
        });
        return;
      }

      setDeposits((prev) =>
        prev.map((d) =>
          d.id === depositId
            ? {
                ...d,
                status: "cancelled",
                error_note: "Người dùng chủ động hủy giao dịch chờ",
              }
            : d
        )
      );

      if (activeDepositId === depositId) {
        setQrDataUrl(null);
      }

      setStatusNotice({
        type: "info",
        text: res.message,
      });
    } catch {
      setStatusNotice({
        type: "error",
        text: "Lỗi kết nối khi hủy giao dịch chờ.",
      });
    } finally {
      setCancellingDepositId(null);
    }
  }

  async function handleCreateDeposit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    setStatusNotice(null);

    if (!zalopayConfigured) {
      setFormError("Chưa cấu hình khóa ZaloPay API");
      return;
    }

    if (pendingCount >= MAX_PENDING_DEPOSITS_PER_USER) {
      setFormError(
        `Bạn đang có ${pendingCount} giao dịch chờ thanh toán (tối đa ${MAX_PENDING_DEPOSITS_PER_USER}).`
      );
      return;
    }

    const trimmedAmount = amountInput.trim();
    const numericAmount =
      trimmedAmount === "" ? Number.NaN : Number(trimmedAmount);
    const validator = createDepositAmountSchema(minAmount, maxAmount);
    const parsed = validator.safeParse(numericAmount);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Số tiền không hợp lệ.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/payments/zalopay/create", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ amount: parsed.data }),
      });

      const payload = (await response.json().catch(() => null)) as {
        deposit?: Deposit;
        error?: string;
      } | null;

      if (!response.ok || !payload?.deposit) {
        setFormError(
          payload?.error ?? "Không thể khởi tạo giao dịch ZaloPay."
        );
        return;
      }

      upsertDeposit(payload.deposit);
      setQrDataUrl(null);
      setActiveDepositId(payload.deposit.id);
      setNowMs(Date.now());
      setStatusNotice({
        type: "info",
        text: "Đã tạo đơn nạp tiền ZaloPay. Vui lòng quét mã QR hoặc mở ứng dụng ZaloPay để hoàn tất trong 15 phút.",
      });
    } catch {
      setFormError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  const safeOrderUrl = isSafeHttpsUrl(activeDeposit?.order_url ?? null)
    ? activeDeposit!.order_url!
    : null;

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Deposit Creation Form */}
        <section className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5 sm:p-6 lg:col-span-6">
          <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                Số dư ví hiện tại
              </p>
              <p
                data-testid="wallet-balance"
                className="mt-1 font-mono text-2xl font-bold text-[var(--accent-primary)]"
              >
                {balance.toLocaleString("vi-VN")} ₫
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15">
              <Wallet className="h-5 w-5 text-[var(--accent-primary)]" />
            </div>
          </div>

          {!zalopayConfigured && (
            <div
              data-testid="zalopay-unconfigured"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div>
                <p className="font-semibold">Chưa cấu hình khóa ZaloPay API</p>
                <p className="mt-0.5 text-amber-200/80">
                  Cổng thanh toán ZaloPay hiện chưa sẵn sàng trên môi trường này.
                  Tiền chỉ được cộng qua callback hoặc đối soát ZaloPay hợp lệ.
                </p>
              </div>
            </div>
          )}

          {pendingCount >= MAX_PENDING_DEPOSITS_PER_USER && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>
                Bạn đang có {pendingCount}/{MAX_PENDING_DEPOSITS_PER_USER} giao
                dịch chờ thanh toán. Vui lòng hoàn tất hoặc chờ hết hạn trước
                khi tạo đơn mới.
              </span>
            </div>
          )}

          {formError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{formError}</span>
            </div>
          )}

          {statusNotice && (
            <div
              role={statusNotice.type === "error" ? "alert" : "status"}
              className={`mt-4 flex items-start gap-2.5 rounded-xl border p-3 text-sm ${
                statusNotice.type === "success"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                  : statusNotice.type === "error"
                    ? "border-red-500/30 bg-red-500/10 text-red-200"
                    : "border-blue-500/30 bg-blue-500/10 text-blue-200"
              }`}
            >
              {statusNotice.type === "success" ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
              )}
              <span>{statusNotice.text}</span>
            </div>
          )}

          <form onSubmit={handleCreateDeposit} className="mt-5 space-y-4">
            <div className="space-y-2">
              <label
                htmlFor="deposit-amount"
                className="block text-sm font-medium text-slate-200"
              >
                Số tiền muốn nạp (VND)
              </label>
              <input
                id="deposit-amount"
                type="number"
                inputMode="numeric"
                min={minAmount}
                max={maxAmount}
                step={1000}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3.5 py-2.5 font-mono text-base text-[var(--text-primary)] placeholder:text-slate-500 focus:border-[var(--accent-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)]"
              />
              <p className="text-xs text-slate-400">
                Hạn mức: {minAmount.toLocaleString("vi-VN")} ₫ –{" "}
                {maxAmount.toLocaleString("vi-VN")} ₫
              </p>
            </div>

            {presetOptions.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-slate-300">
                  Chọn nhanh mệnh giá
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {presetOptions.map((preset) => {
                    const selected = Number(amountInput) === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAmountInput(String(preset))}
                        className={`rounded-xl border px-2.5 py-2 font-mono text-xs font-medium transition ${
                          selected
                            ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-white"
                            : "border-white/10 bg-[var(--bg-primary)] text-slate-300 hover:border-white/25"
                        }`}
                      >
                        {preset.toLocaleString("vi-VN")} ₫
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={
                submitting ||
                !zalopayConfigured ||
                pendingCount >= MAX_PENDING_DEPOSITS_PER_USER
              }
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang tạo mã thanh toán...</span>
                </>
              ) : (
                <>
                  <QrCode className="h-4 w-4" />
                  <span>Tạo mã nạp ZaloPay</span>
                </>
              )}
            </button>
          </form>
        </section>

        {/* Active QR / Payment Status Panel */}
        <section className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5 sm:p-6 lg:col-span-6">
          <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Chi tiết thanh toán ZaloPay
            </h2>
            {activeDeposit && (
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${getStatusBadgeClass(activeDeposit.status)}`}
              >
                {DEPOSIT_STATUS_LABELS[activeDeposit.status]}
              </span>
            )}
          </div>

          {!activeDeposit ? (
            <div className="flex min-h-[260px] flex-col items-center justify-center text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-[var(--bg-primary)]">
                <QrCode className="h-6 w-6 text-[var(--accent-primary)]" />
              </div>
              <p className="text-sm font-medium text-slate-200">
                Chưa có giao dịch đang mở
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-400">
                Nhập số tiền bên cạnh và bấm &ldquo;Tạo mã nạp ZaloPay&rdquo; để
                hiển thị mã QR thanh toán.
              </p>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5 text-xs">
                <div>
                  <p className="text-slate-400">Mã giao dịch</p>
                  <p className="mt-0.5 font-mono font-semibold text-[var(--text-primary)]">
                    {activeDeposit.app_trans_id}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-slate-400">Số tiền</p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-[var(--accent-primary)]">
                    {activeDeposit.amount.toLocaleString("vi-VN")} ₫
                  </p>
                </div>
              </div>

              {activeDeposit.status === "pending" && (
                <>
                  <div className="flex items-center justify-between rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-4 w-4 text-amber-400" />
                      <span>Thời gian còn lại</span>
                    </span>
                    <span className="font-mono text-sm font-bold">
                      {formatCountdown(activeDeposit.expires_at, nowMs)}
                    </span>
                  </div>

                  {qrDataUrl && activeDeposit.qr_code ? (
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-white p-4">
                      <Image
                        src={qrDataUrl}
                        alt={`Mã QR ZaloPay ${activeDeposit.app_trans_id}`}
                        width={224}
                        height={224}
                        unoptimized
                        className="h-56 w-56"
                      />
                    </div>
                  ) : (
                    <div className="rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4 text-center text-xs text-slate-400">
                      {activeDeposit.qr_code
                        ? "Đang tạo ảnh mã QR..."
                        : "Không có chuỗi QR trực tiếp; vui lòng mở cổng thanh toán ZaloPay bên dưới."}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2.5">
                    {safeOrderUrl && (
                      <a
                        href={safeOrderUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-95"
                      >
                        <span>Mở cổng ZaloPay</span>
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={checkingStatus}
                      onClick={() => void pollDepositStatus(activeDeposit.id, true)}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] px-4 py-2.5 text-xs font-medium text-slate-200 transition hover:border-white/25 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-4 w-4 ${checkingStatus ? "animate-spin" : ""}`}
                      />
                      <span>Kiểm tra trạng thái</span>
                    </button>
                    <button
                      type="button"
                      disabled={cancellingDepositId === activeDeposit.id}
                      onClick={() =>
                        void handleCancelPendingDeposit(activeDeposit.id)
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs font-medium text-red-200 transition hover:bg-red-500/20 disabled:opacity-50"
                    >
                      {cancellingDepositId === activeDeposit.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Ban className="h-4 w-4" />
                      )}
                      <span>
                        {cancellingDepositId === activeDeposit.id
                          ? "Đang hủy..."
                          : "Hủy giao dịch chờ"}
                      </span>
                    </button>
                  </div>

                  <p className="text-center text-xs text-slate-400">
                    Hệ thống tự động kiểm tra trạng thái thanh toán mỗi 4 giây.
                  </p>
                </>
              )}

              {activeDeposit.status === "paid" && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200">
                  Giao dịch đã được xác nhận và cộng tiền vào ví thành công.
                </div>
              )}

              {activeDeposit.status !== "pending" &&
                activeDeposit.status !== "paid" && (
                  <div className="rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4 text-sm text-slate-300">
                    {activeDeposit.error_note ||
                      `Giao dịch đang ở trạng thái: ${DEPOSIT_STATUS_LABELS[activeDeposit.status]}.`}
                  </div>
                )}
            </div>
          )}
        </section>
      </div>

      {/* Recent Deposits History */}
      <section className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5 sm:p-6">
        <h2 className="text-base font-bold text-[var(--text-primary)]">
          Giao dịch nạp ví gần đây
        </h2>

        {deposits.length === 0 ? (
          <p className="mt-4 text-sm text-slate-400">
            Bạn chưa có giao dịch nạp ví nào.
          </p>
        ) : (
          <>
            {/* Mobile card list (zero horizontal scroll at 375px) */}
            <div className="mt-4 space-y-3 md:hidden">
              {deposits.map((dep) => (
                <div
                  key={dep.id}
                  className="space-y-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono font-medium text-[var(--text-primary)]">
                      {dep.app_trans_id}
                    </span>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${getStatusBadgeClass(dep.status)}`}
                    >
                      {DEPOSIT_STATUS_LABELS[dep.status]}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="font-mono text-sm font-semibold text-[var(--accent-primary)]">
                      {dep.amount.toLocaleString("vi-VN")} ₫
                    </span>
                    <span>
                      {new Intl.DateTimeFormat("vi-VN", {
                        dateStyle: "short",
                        timeStyle: "short",
                        timeZone: "Asia/Ho_Chi_Minh",
                      }).format(new Date(dep.created_at))}
                    </span>
                  </div>
                  {dep.status === "pending" && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setQrDataUrl(null);
                          setActiveDepositId(dep.id);
                        }}
                        className="rounded-lg border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15 py-1.5 text-center font-medium text-[var(--text-primary)]"
                      >
                        Xem QR thanh toán
                      </button>
                      <button
                        type="button"
                        disabled={cancellingDepositId === dep.id}
                        onClick={() => void handleCancelPendingDeposit(dep.id)}
                        className="rounded-lg border border-red-500/30 bg-red-500/10 py-1.5 text-center font-medium text-red-200 disabled:opacity-50"
                      >
                        {cancellingDepositId === dep.id
                          ? "Đang hủy..."
                          : "Hủy giao dịch chờ"}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-xs uppercase text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">Mã giao dịch</th>
                    <th className="py-2.5 pr-4 font-medium">Số tiền</th>
                    <th className="py-2.5 pr-4 font-medium">Trạng thái</th>
                    <th className="py-2.5 pr-4 font-medium">Thời gian</th>
                    <th className="py-2.5 text-right font-medium">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {deposits.map((dep) => (
                    <tr key={dep.id} className="text-slate-200">
                      <td className="py-3 pr-4 font-mono text-xs">
                        {dep.app_trans_id}
                      </td>
                      <td className="py-3 pr-4 font-mono font-semibold text-[var(--accent-primary)]">
                        {dep.amount.toLocaleString("vi-VN")} ₫
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${getStatusBadgeClass(dep.status)}`}
                        >
                          {DEPOSIT_STATUS_LABELS[dep.status]}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-400">
                        {new Intl.DateTimeFormat("vi-VN", {
                          dateStyle: "short",
                          timeStyle: "short",
                          timeZone: "Asia/Ho_Chi_Minh",
                        }).format(new Date(dep.created_at))}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setQrDataUrl(null);
                              setActiveDepositId(dep.id);
                            }}
                            className="rounded-lg border border-white/10 bg-[var(--bg-primary)] px-3 py-1 text-xs font-medium text-slate-200 transition hover:border-[var(--accent-primary)]/50"
                          >
                            {dep.status === "pending" ? "Mở QR" : "Chi tiết"}
                          </button>
                          {dep.status === "pending" && (
                            <button
                              type="button"
                              disabled={cancellingDepositId === dep.id}
                              onClick={() =>
                                void handleCancelPendingDeposit(dep.id)
                              }
                              className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1 text-xs font-medium text-red-200 transition hover:bg-red-500/20 disabled:opacity-50"
                            >
                              {cancellingDepositId === dep.id
                                ? "Đang hủy..."
                                : "Hủy giao dịch chờ"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

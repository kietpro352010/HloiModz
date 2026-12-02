"use client";

import {
  AlertCircle,
  Ban,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  QrCode,
  RefreshCw,
  Send,
  Wallet,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  cancelPendingDepositAction,
  createManualDepositAction,
} from "@/app/(member)/deposit/actions";
import {
  buildVietQrImageUrl,
  resolveVietQrBankId,
} from "@/lib/payments/vietqr";
import type {
  Deposit,
  DepositStatus,
  WithdrawalRequest,
} from "@/lib/supabase/types";
import {
  DEPOSIT_STATUS_LABELS,
  MAX_PENDING_DEPOSITS_PER_USER,
  createDepositAmountSchema,
} from "@/lib/validation/payment";
import {
  DEFAULT_BANK_INFO_SETTINGS,
  type BankInfoSettings,
} from "@/lib/validation/settings";

type DepositMethodTab = "manual_bank" | "zalopay";

interface DepositClientProps {
  initialBalance: number;
  minAmount: number;
  maxAmount: number;
  zalopayConfigured: boolean;
  bankWebhookConfigured?: boolean;
  bankInfo?: BankInfoSettings;
  initialDeposits: Deposit[];
  initialWithdrawals?: WithdrawalRequest[];
  initialWalletSection?: "deposit" | "withdraw";
  initialRequestedAmount?: number;
}

const PRESET_AMOUNTS = [20_000, 50_000, 100_000, 200_000, 500_000];
const ZALOPAY_POLL_INTERVAL_MS = 8_000;
const MANUAL_BANK_POLL_INTERVAL_MS = 10_000;

function isSafeHttpsUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function isSafeBankQrUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed || /[\u0000-\u001F\u007F\\]/.test(trimmed)) return false;
  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//");
  }
  try {
    return new URL(trimmed).protocol === "https:";
  } catch {
    return false;
  }
}

function getProviderLabel(
  provider: string,
  bankWebhookConfigured = false
): string {
  if (provider === "manual_bank") {
    return bankWebhookConfigured ? "Chuyển khoản VietQR" : "Chuyển khoản duyệt tay";
  }
  return "ZaloPay QR";
}

function getDepositStatusLabel(
  dep: Deposit,
  bankWebhookConfigured = false
): string {
  if (dep.provider === "manual_bank" && dep.status === "pending") {
    return bankWebhookConfigured ? "Chờ chuyển khoản" : "Chờ Admin duyệt";
  }
  return DEPOSIT_STATUS_LABELS[dep.status];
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

function formatCountdown(expiresAtIso: string, nowMs: number | null): string {
  if (nowMs === null) return "--:--";
  const expiresMs = new Date(expiresAtIso).getTime();
  if (!Number.isFinite(expiresMs)) return "00:00";
  const remainingSec = Math.max(0, Math.floor((expiresMs - nowMs) / 1000));
  const hours = Math.floor(remainingSec / 3600);
  const mins = Math.floor((remainingSec % 3600) / 60);
  const secs = remainingSec % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatVnShortDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

export function DepositClient({
  initialBalance,
  minAmount,
  maxAmount,
  zalopayConfigured,
  bankWebhookConfigured = false,
  bankInfo,
  initialDeposits,
  initialRequestedAmount,
}: DepositClientProps) {
  const resolvedBankInfo = useMemo<BankInfoSettings>(
    () => ({
      ...DEFAULT_BANK_INFO_SETTINGS,
      ...bankInfo,
    }),
    [bankInfo]
  );

  const [activeTab, setActiveTab] = useState<DepositMethodTab>(() =>
    !zalopayConfigured || resolvedBankInfo.enabled ? "manual_bank" : "zalopay"
  );
  const [balance, setBalance] = useState(initialBalance);
  const [deposits, setDeposits] = useState<Deposit[]>(initialDeposits);
  const [amountInput, setAmountInput] = useState<string>(() => {
    if (
      typeof initialRequestedAmount === "number" &&
      Number.isFinite(initialRequestedAmount) &&
      initialRequestedAmount > 0
    ) {
      return String(
        Math.min(maxAmount, Math.max(minAmount, initialRequestedAmount))
      );
    }
    return String(
      Math.max(minAmount, 50_000 <= maxAmount ? 50_000 : minAmount)
    );
  });
  const [amountTouched, setAmountTouched] = useState(false);
  const [userNote, setUserNote] = useState<string>("");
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
  const [failedVietQrUrl, setFailedVietQrUrl] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const manualAmountInputRef = useRef<HTMLInputElement | null>(null);
  const zaloAmountInputRef = useRef<HTMLInputElement | null>(null);
  const formErrorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const copyValue = useCallback(async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopiedKey(null);
      }, 2000);
    } catch {
      setStatusNotice({
        type: "error",
        text: "Trình duyệt không hỗ trợ sao chép tự động. Vui lòng chọn nội dung và sao chép thủ công.",
      });
    }
  }, []);

  const activeDeposit = useMemo(
    () => deposits.find((d) => d.id === activeDepositId) ?? null,
    [deposits, activeDepositId]
  );

  const pendingManualDeposit = useMemo(() => {
    if (
      activeDeposit &&
      activeDeposit.provider === "manual_bank" &&
      activeDeposit.status === "pending"
    ) {
      return activeDeposit;
    }
    return (
      deposits.find(
        (d) => d.provider === "manual_bank" && d.status === "pending"
      ) ?? null
    );
  }, [activeDeposit, deposits]);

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
              text:
                payload.deposit.provider === "manual_bank"
                  ? "Chưa ghi nhận chuyển khoản khớp mã lúc này. Nếu bạn vừa chuyển khoản, hãy chờ vài giây rồi kiểm tra lại."
                  : "Giao dịch vẫn đang chờ thanh toán trên ZaloPay.",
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

  // Lazy-load qrcode encoder only when rendering a ZaloPay QR
  useEffect(() => {
    if (activeDeposit?.provider !== "zalopay" || !activeDeposit.qr_code) {
      return;
    }

    const qrText = activeDeposit.qr_code;
    let cancelled = false;

    void import("qrcode")
      .then((QRCodeModule) =>
        QRCodeModule.toDataURL(qrText, {
          width: 240,
          margin: 2,
          color: {
            dark: "#09090B",
            light: "#FFFFFF",
          },
        })
      )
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
  }, [activeDeposit?.id, activeDeposit?.provider, activeDeposit?.qr_code]);

  // Countdown tick & live status polling while active deposit is pending (stops when tab hidden)
  const activeDepositIdForPoll = activeDeposit?.id ?? null;
  const activeDepositStatusForPoll = activeDeposit?.status ?? null;
  const activeDepositProviderForPoll = activeDeposit?.provider ?? null;

  useEffect(() => {
    if (!activeDepositIdForPoll || activeDepositStatusForPoll !== "pending") {
      return;
    }

    const initTimer = window.setTimeout(() => {
      setNowMs(Date.now());
    }, 0);

    const tickTimer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    const intervalMs =
      activeDepositProviderForPoll === "zalopay"
        ? ZALOPAY_POLL_INTERVAL_MS
        : MANUAL_BANK_POLL_INTERVAL_MS;

    const pollTimer = setInterval(() => {
      if (typeof document === "undefined" || !document.hidden) {
        void pollDepositStatus(activeDepositIdForPoll, false);
      }
    }, intervalMs);

    return () => {
      window.clearTimeout(initTimer);
      clearInterval(tickTimer);
      clearInterval(pollTimer);
    };
  }, [
    activeDepositIdForPoll,
    activeDepositStatusForPoll,
    activeDepositProviderForPoll,
    pollDepositStatus,
  ]);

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

  const safeBankQrUrl = isSafeBankQrUrl(resolvedBankInfo.qr_image_url)
    ? resolvedBankInfo.qr_image_url.trim()
    : null;

  const detectedVietQrBankId = resolveVietQrBankId(
    resolvedBankInfo.bank_code,
    resolvedBankInfo.bank_name
  );

  const baseVietQrUrl = resolvedBankInfo.enabled
    ? buildVietQrImageUrl({
        bankCode: resolvedBankInfo.bank_code,
        bankName: resolvedBankInfo.bank_name,
        accountNumber: resolvedBankInfo.account_number,
        accountHolder: resolvedBankInfo.account_holder,
      })
    : null;

  const summaryQrUrl =
    baseVietQrUrl && failedVietQrUrl !== baseVietQrUrl
      ? baseVietQrUrl
      : safeBankQrUrl;

  const activeManualVietQrUrl =
    activeDeposit?.provider === "manual_bank" &&
    activeDeposit.status === "pending" &&
    resolvedBankInfo.enabled
      ? buildVietQrImageUrl({
          bankCode: resolvedBankInfo.bank_code,
          bankName: resolvedBankInfo.bank_name,
          accountNumber: resolvedBankInfo.account_number,
          accountHolder: resolvedBankInfo.account_holder,
          amount: activeDeposit.amount,
          transferNote:
            activeDeposit.transfer_note || activeDeposit.app_trans_id,
        })
      : null;

  const activeManualQrSrc =
    activeManualVietQrUrl && failedVietQrUrl !== activeManualVietQrUrl
      ? activeManualVietQrUrl
      : safeBankQrUrl;

  const isDynamicActiveVietQr =
    Boolean(activeManualVietQrUrl) &&
    activeManualQrSrc === activeManualVietQrUrl;

  const hasConfiguredBankFields =
    resolvedBankInfo.enabled &&
    Boolean(
      resolvedBankInfo.bank_name.trim() ||
        resolvedBankInfo.account_number.trim() ||
        resolvedBankInfo.account_holder.trim() ||
        summaryQrUrl
    );

  const safeOrderUrl = isSafeHttpsUrl(activeDeposit?.order_url ?? null)
    ? activeDeposit!.order_url!
    : null;

  useEffect(() => {
    if (formError && formErrorRef.current) {
      formErrorRef.current.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [formError]);

  const liveAmountError = useMemo(() => {
    const trimmed = amountInput.trim();
    if (!trimmed) {
      return "Vui lòng nhập số tiền muốn nạp.";
    }
    const numeric = Number(trimmed);
    if (!Number.isFinite(numeric) || !Number.isInteger(numeric)) {
      return "Số tiền nạp phải là số nguyên dương (VND).";
    }
    if (numeric < minAmount) {
      return `Số tiền nạp tối thiểu là ${minAmount.toLocaleString("vi-VN")} ₫.`;
    }
    if (numeric > maxAmount) {
      return `Số tiền nạp tối đa mỗi giao dịch là ${maxAmount.toLocaleString("vi-VN")} ₫.`;
    }
    if (numeric % 1000 !== 0) {
      return "Số tiền nạp cần là bội số của 1.000 ₫.";
    }
    return null;
  }, [amountInput, minAmount, maxAmount]);

  function parseValidatedAmount(
    inputRef?: React.RefObject<HTMLInputElement | null>
  ): number | null {
    const trimmedAmount = amountInput.trim();
    const numericAmount =
      trimmedAmount === "" ? Number.NaN : Number(trimmedAmount);
    const validator = createDepositAmountSchema(minAmount, maxAmount);
    const parsed = validator.safeParse(numericAmount);
    if (!parsed.success) {
      const msg =
        liveAmountError ??
        parsed.error.issues[0]?.message ??
        "Số tiền không hợp lệ.";
      setFormError(msg);
      inputRef?.current?.focus();
      return null;
    }
    return parsed.data;
  }

  async function handleCreateManualDeposit(
    e: React.FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();
    setFormError(null);
    setStatusNotice(null);

    if (!hasConfiguredBankFields) {
      setFormError(
        "Kênh chuyển khoản ngân hàng đang cập nhật thông tin tài khoản, tạm thời chưa thể tạo yêu cầu."
      );
      return;
    }

    if (pendingCount >= MAX_PENDING_DEPOSITS_PER_USER) {
      setFormError(
        `Bạn đang có ${pendingCount} giao dịch chờ duyệt/thanh toán (tối đa ${MAX_PENDING_DEPOSITS_PER_USER}).`
      );
      return;
    }

    setAmountTouched(true);
    const validAmount = parseValidatedAmount(manualAmountInputRef);
    if (validAmount === null) return;

    const trimmedNote = userNote.trim();
    if (trimmedNote.length > 300) {
      setFormError("Ghi chú người chuyển tối đa 300 ký tự.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await createManualDepositAction({
        amount: validAmount,
        userNote: trimmedNote,
      });

      if (!res.ok || !res.deposit) {
        setFormError(res.message);
        return;
      }

      upsertDeposit(res.deposit);
      setQrDataUrl(null);
      setActiveDepositId(res.deposit.id);
      setUserNote("");
      setNowMs(Date.now());
      setStatusNotice({
        type: "success",
        text: res.message,
      });
    } catch {
      setFormError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateZaloPayDeposit(
    e: React.FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();
    setFormError(null);
    setStatusNotice(null);

    if (!zalopayConfigured) {
      setFormError("Chưa cấu hình khóa ZaloPay API.");
      return;
    }

    if (pendingCount >= MAX_PENDING_DEPOSITS_PER_USER) {
      setFormError(
        `Bạn đang có ${pendingCount} giao dịch chờ thanh toán (tối đa ${MAX_PENDING_DEPOSITS_PER_USER}).`
      );
      return;
    }

    setAmountTouched(true);
    const validAmount = parseValidatedAmount(zaloAmountInputRef);
    if (validAmount === null) return;

    setSubmitting(true);
    try {
      const response = await fetch("/api/payments/zalopay/create", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ amount: validAmount }),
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

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left column: Method Tabs + Deposit Form */}
        <section className="min-w-0 rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-4 sm:p-6 lg:col-span-6">
          <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                Số dư ví hiện tại
              </p>
              <p
                data-testid="wallet-balance"
                className="mt-1 font-mono text-2xl font-bold text-[var(--accent-text)] tabular-nums"
              >
                {balance.toLocaleString("vi-VN")} ₫
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15">
              <Wallet className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
            </div>
          </div>

          {/* Deposit Method Tabs (only render when both channels are enabled) */}
          {zalopayConfigured && resolvedBankInfo.enabled && (
            <div
              role="tablist"
              aria-label="Phương thức nạp tiền"
              className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2"
            >
              <button
                type="button"
                role="tab"
                id="tab-manual-bank"
                aria-selected={activeTab === "manual_bank"}
                aria-controls="panel-manual-bank"
                onClick={() => {
                  setActiveTab("manual_bank");
                  setFormError(null);
                }}
                className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-center text-xs font-semibold leading-snug transition ${
                  activeTab === "manual_bank"
                    ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-white"
                    : "border-white/10 bg-[var(--bg-primary)] text-slate-300 hover:border-white/25 hover:text-white"
                }`}
              >
                <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {bankWebhookConfigured
                    ? "Chuyển khoản Ngân hàng VietQR (Tự động)"
                    : "Chuyển khoản Ngân hàng (Admin duyệt tay)"}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                id="tab-zalopay"
                aria-selected={activeTab === "zalopay"}
                aria-controls="panel-zalopay"
                onClick={() => {
                  setActiveTab("zalopay");
                  setFormError(null);
                }}
                className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-center text-xs font-semibold leading-snug transition ${
                  activeTab === "zalopay"
                    ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-white"
                    : "border-white/10 bg-[var(--bg-primary)] text-slate-300 hover:border-white/25 hover:text-white"
                }`}
              >
                <QrCode className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>ZaloPay QR (Tự động)</span>
              </button>
            </div>
          )}

          {pendingCount >= MAX_PENDING_DEPOSITS_PER_USER && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>
                Bạn đang có {pendingCount}/{MAX_PENDING_DEPOSITS_PER_USER} yêu
                cầu đang chờ xử lý. Vui lòng hoàn tất hoặc hủy bớt yêu cầu cũ
                trước khi tạo mới.
              </span>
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

          {activeTab === "manual_bank" ? (
            <div
              id="panel-manual-bank"
              role="tabpanel"
              aria-labelledby="tab-manual-bank"
              className="mt-4 space-y-4"
            >
              {/* Bank Info Box */}
              {hasConfiguredBankFields ? (
                <div className="space-y-3 rounded-xl border border-blue-500/25 bg-[var(--bg-primary)] p-4 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-blue-200">
                    <Building2 className="h-4 w-4 text-blue-400" />
                    <span>Thông tin tài khoản ngân hàng nhận tiền</span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-12">
                    <div
                      className={`space-y-2 ${summaryQrUrl ? "sm:col-span-7" : "sm:col-span-12"}`}
                    >
                      {resolvedBankInfo.bank_name.trim() && (
                        <div>
                          <p className="text-slate-400">Ngân hàng</p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-semibold text-[var(--text-primary)]">
                              {resolvedBankInfo.bank_name}
                            </p>
                            {detectedVietQrBankId && (
                              <span className="rounded-md border border-indigo-400/30 bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-200">
                                VietQR · {detectedVietQrBankId}
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      {resolvedBankInfo.account_number.trim() && (
                        <div>
                          <p className="text-slate-400">Số tài khoản</p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[var(--accent-primary)]">
                              {resolvedBankInfo.account_number}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void copyValue(
                                  resolvedBankInfo.account_number,
                                  "bank-account-number"
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-2 py-1 text-[11px] font-medium text-slate-200 transition hover:border-white/25"
                            >
                              {copiedKey === "bank-account-number" ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-400" />
                                  <span>Đã chép</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )}

                      {resolvedBankInfo.account_holder.trim() && (
                        <div>
                          <p className="text-slate-400">Chủ tài khoản</p>
                          <p className="font-semibold uppercase text-[var(--text-primary)]">
                            {resolvedBankInfo.account_holder}
                          </p>
                        </div>
                      )}
                    </div>

                    {summaryQrUrl && (
                      <div className="flex items-center justify-center rounded-xl border border-white/10 bg-white p-2.5 sm:col-span-5">
                        <Image
                          src={summaryQrUrl}
                          alt="Mã QR ngân hàng chuyển khoản"
                          width={144}
                          height={144}
                          unoptimized
                          onError={() => {
                            if (baseVietQrUrl && summaryQrUrl === baseVietQrUrl) {
                              setFailedVietQrUrl(baseVietQrUrl);
                            }
                          }}
                          className="h-36 w-36 object-contain"
                        />
                      </div>
                    )}
                  </div>

                  {resolvedBankInfo.note.trim() && (
                    <p className="rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-3 py-2 text-[11px] text-slate-300">
                      {resolvedBankInfo.note}
                    </p>
                  )}
                </div>
              ) : (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                  <div className="space-y-1.5">
                    <p className="font-semibold">
                      Kênh chuyển khoản ngân hàng đang được cập nhật
                    </p>
                    <p className="text-amber-200/85 leading-relaxed">
                      {zalopayConfigured
                        ? "Thông tin số tài khoản ngân hàng chưa mở lúc này. Bạn có thể chọn ZaloPay QR hoặc liên hệ Trung tâm hỗ trợ để được hướng dẫn nạp số dư."
                        : "Thông tin số tài khoản và mã VietQR chưa được bật lúc này, nên nút tạo yêu cầu nạp tiền tạm khóa. Vui lòng liên hệ Trung tâm hỗ trợ để được hướng dẫn trực tiếp."}
                    </p>
                    <Link
                      href="/support"
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/25"
                    >
                      <span>Mở Trung tâm hỗ trợ</span>
                    </Link>
                  </div>
                </div>
              )}

              {/* Prominent Pending Manual Transfer Note Banner */}
              {pendingManualDeposit && (
                <div className="space-y-3 rounded-xl border border-amber-400/40 bg-amber-500/10 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-amber-200">
                      Yêu cầu chuyển khoản đang chờ duyệt (
                      {pendingManualDeposit.amount.toLocaleString("vi-VN")} ₫)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setQrDataUrl(null);
                        setActiveDepositId(pendingManualDeposit.id);
                      }}
                      className="font-medium text-amber-100 underline hover:text-white"
                    >
                      Xem chi tiết
                    </button>
                  </div>

                  <div className="rounded-lg border border-amber-400/30 bg-[var(--bg-primary)] p-3">
                    <p className="text-[11px] text-slate-400">
                      Nội dung chuyển khoản bắt buộc
                    </p>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                      <span
                        data-testid="manual-transfer-note"
                        className="font-mono text-base font-bold tracking-wide text-amber-300"
                      >
                        {pendingManualDeposit.transfer_note ||
                          pendingManualDeposit.app_trans_id}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void copyValue(
                            pendingManualDeposit.transfer_note ||
                              pendingManualDeposit.app_trans_id,
                            `manual-note-banner-${pendingManualDeposit.id}`
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/25"
                      >
                        {copiedKey ===
                        `manual-note-banner-${pendingManualDeposit.id}` ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span>Đã chép</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy nội dung</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-amber-200/80">
                      Mã đơn: {pendingManualDeposit.app_trans_id}
                    </span>
                    <button
                      type="button"
                      disabled={
                        cancellingDepositId === pendingManualDeposit.id
                      }
                      onClick={() =>
                        void handleCancelPendingDeposit(pendingManualDeposit.id)
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-200 transition hover:bg-red-500/20 disabled:opacity-50"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      <span>
                        {cancellingDepositId === pendingManualDeposit.id
                          ? "Đang hủy..."
                          : "Hủy yêu cầu chờ"}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Manual Deposit Request Form */}
              <form noValidate onSubmit={handleCreateManualDeposit} className="space-y-4">
                <div className="space-y-2">
                  <label
                    htmlFor="manual-deposit-amount"
                    className="block text-sm font-medium text-slate-200"
                  >
                    Số tiền muốn nạp (VND)
                  </label>
                  <input
                    ref={manualAmountInputRef}
                    id="manual-deposit-amount"
                    type="number"
                    inputMode="numeric"
                    min={minAmount}
                    max={maxAmount}
                    step={1000}
                    value={amountInput}
                    aria-invalid={Boolean(amountTouched && liveAmountError)}
                    aria-describedby={
                      amountTouched && liveAmountError
                        ? "manual-deposit-amount-error"
                        : undefined
                    }
                    onChange={(e) => {
                      setAmountInput(e.target.value);
                      setAmountTouched(true);
                      if (formError) setFormError(null);
                    }}
                    className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3.5 py-2.5 font-mono text-base text-[var(--text-primary)] placeholder:text-slate-500 focus:border-[var(--accent-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)]"
                  />
                  {amountTouched && liveAmountError ? (
                    <p
                      id="manual-deposit-amount-error"
                      role="alert"
                      className="text-xs font-medium text-red-300"
                    >
                      {liveAmountError}
                    </p>
                  ) : (
                    <p className="text-xs text-slate-400">
                      Hạn mức: {minAmount.toLocaleString("vi-VN")} ₫ –{" "}
                      {maxAmount.toLocaleString("vi-VN")} ₫ (bội số 1.000 ₫)
                    </p>
                  )}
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
                            onClick={() => {
                              setAmountInput(String(preset));
                              setAmountTouched(true);
                              if (formError) setFormError(null);
                            }}
                            className={`min-h-11 rounded-xl border px-2.5 py-2 font-mono text-xs font-medium transition ${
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

                <div className="space-y-1.5">
                  <label
                    htmlFor="manual-deposit-note"
                    className="block text-sm font-medium text-slate-200"
                  >
                    Ghi chú người chuyển (tùy chọn)
                  </label>
                  <input
                    id="manual-deposit-note"
                    type="text"
                    maxLength={300}
                    value={userNote}
                    onChange={(e) => setUserNote(e.target.value)}
                    placeholder="VD: Tên chủ TK NGUYEN VAN A · 4 số cuối 1234"
                    className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-slate-500 focus:border-[var(--accent-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)]"
                  />
                  <p className="text-xs text-slate-400">
                    Giúp Admin đối chiếu giao dịch ngân hàng nhanh hơn (tối đa
                    300 ký tự).
                  </p>
                </div>

                {formError && (
                  <div
                    ref={formErrorRef}
                    role="alert"
                    aria-live="assertive"
                    className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200 sm:text-sm"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                    <span>{formError}</span>
                  </div>
                )}

                {!hasConfiguredBankFields && (
                  <p className="text-xs font-medium text-amber-300">
                    Nút tạo yêu cầu đang tạm khóa do kênh chuyển khoản ngân hàng chưa được quản trị viên kích hoạt số tài khoản.
                  </p>
                )}

                <button
                  type="submit"
                  disabled={
                    submitting ||
                    !hasConfiguredBankFields ||
                    pendingCount >= MAX_PENDING_DEPOSITS_PER_USER
                  }
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Đang tạo yêu cầu...</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {bankWebhookConfigured
                          ? "Tạo mã VietQR nạp tiền (Tự động)"
                          : "Tạo yêu cầu nạp tiền (Chờ duyệt)"}
                      </span>
                    </>
                  )}
                </button>
              </form>
            </div>
          ) : (
            <div
              id="panel-zalopay"
              role="tabpanel"
              aria-labelledby="tab-zalopay"
              className="mt-4 space-y-4"
            >
              {!zalopayConfigured && (
                <div
                  data-testid="zalopay-unconfigured"
                  className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div>
                    <p className="font-semibold">Chưa cấu hình khóa ZaloPay API</p>
                    <p className="mt-0.5 text-amber-200/80">
                      Cổng thanh toán ZaloPay hiện chưa sẵn sàng trên môi trường
                      này. Bạn có thể chuyển sang tab Chuyển khoản Ngân hàng
                      (Admin duyệt tay).
                    </p>
                  </div>
                </div>
              )}

              <form noValidate onSubmit={handleCreateZaloPayDeposit} className="space-y-4">
                <div className="space-y-2">
                  <label
                    htmlFor="deposit-amount"
                    className="block text-sm font-medium text-slate-200"
                  >
                    Số tiền muốn nạp (VND)
                  </label>
                  <input
                    ref={zaloAmountInputRef}
                    id="deposit-amount"
                    type="number"
                    inputMode="numeric"
                    min={minAmount}
                    max={maxAmount}
                    step={1000}
                    value={amountInput}
                    aria-invalid={Boolean(amountTouched && liveAmountError)}
                    aria-describedby={
                      amountTouched && liveAmountError
                        ? "zalopay-deposit-amount-error"
                        : undefined
                    }
                    onChange={(e) => {
                      setAmountInput(e.target.value);
                      setAmountTouched(true);
                      if (formError) setFormError(null);
                    }}
                    className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3.5 py-2.5 font-mono text-base text-[var(--text-primary)] placeholder:text-slate-500 focus:border-[var(--accent-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)]"
                  />
                  {amountTouched && liveAmountError ? (
                    <p
                      id="zalopay-deposit-amount-error"
                      role="alert"
                      className="text-xs font-medium text-red-300"
                    >
                      {liveAmountError}
                    </p>
                  ) : (
                    <p className="text-xs text-slate-400">
                      Hạn mức: {minAmount.toLocaleString("vi-VN")} ₫ –{" "}
                      {maxAmount.toLocaleString("vi-VN")} ₫ (bội số 1.000 ₫)
                    </p>
                  )}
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
                            onClick={() => {
                              setAmountInput(String(preset));
                              setAmountTouched(true);
                              if (formError) setFormError(null);
                            }}
                            className={`min-h-11 rounded-xl border px-2.5 py-2 font-mono text-xs font-medium transition ${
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

                {formError && (
                  <div
                    ref={formErrorRef}
                    role="alert"
                    aria-live="assertive"
                    className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200 sm:text-sm"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                    <span>{formError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    submitting ||
                    !zalopayConfigured ||
                    pendingCount >= MAX_PENDING_DEPOSITS_PER_USER
                  }
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Đang tạo mã thanh toán...</span>
                    </>
                  ) : (
                    <>
                      <QrCode className="h-4 w-4" aria-hidden="true" />
                      <span>Tạo mã nạp ZaloPay</span>
                    </>
                  )}
                </button>
              </form>
            </div>
          )}
        </section>

        {/* Right column: Active Deposit Detail Panel */}
        <section className="min-w-0 rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-4 sm:p-6 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              {activeDeposit
                ? activeDeposit.provider === "manual_bank"
                  ? bankWebhookConfigured
                    ? "Chi tiết nạp VietQR"
                    : "Chi tiết chuyển khoản duyệt tay"
                  : "Chi tiết thanh toán ZaloPay"
                : activeTab === "manual_bank"
                  ? bankWebhookConfigured
                    ? "Chi tiết chuyển khoản VietQR"
                    : "Chi tiết chuyển khoản ngân hàng"
                  : "Chi tiết thanh toán ZaloPay"}
            </h2>
            {activeDeposit && (
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${getStatusBadgeClass(activeDeposit.status)}`}
              >
                {getDepositStatusLabel(activeDeposit, bankWebhookConfigured)}
              </span>
            )}
          </div>

          {!activeDeposit ? (
            <div className="flex min-h-[260px] flex-col items-center justify-center px-2 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-[var(--bg-primary)]">
                <QrCode className="h-6 w-6 text-[var(--accent-text)]" aria-hidden="true" />
              </div>
              <p className="text-sm font-medium text-slate-200">
                Chưa có giao dịch đang mở
              </p>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-400">
                {activeTab === "zalopay"
                  ? "Chọn mệnh giá hoặc nhập số tiền ở cột bên trái và bấm Tạo mã nạp ZaloPay để mở mã QR thanh toán tự động (hiệu lực 15 phút), hoặc chọn một giao dịch trong lịch sử bên dưới."
                  : !hasConfiguredBankFields
                    ? "Hệ thống đang cập nhật thông tin tài khoản ngân hàng nhận tiền. Sau khi mở kênh nạp, mã VietQR tự điền số tiền và nội dung chuyển khoản sẽ hiển thị tại đây."
                    : "Nhập số tiền ở cột bên trái và bấm Tạo yêu cầu nạp tiền để nhận mã VietQR kèm nội dung chuyển khoản đối soát, hoặc chọn một giao dịch trong lịch sử bên dưới."}
              </p>
              {activeTab === "manual_bank" && !hasConfiguredBankFields && (
                <Link
                  href="/support"
                  className="mt-4 inline-flex min-h-11 items-center rounded-xl border border-white/15 bg-[var(--bg-primary)] px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:text-white"
                >
                  Liên hệ Trung tâm hỗ trợ
                </Link>
              )}
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5 text-xs">
                <div className="min-w-0">
                  <p className="text-slate-400">
                    Mã giao dịch · {getProviderLabel(activeDeposit.provider, bankWebhookConfigured)}
                  </p>
                  <p className="mt-0.5 break-all font-mono font-semibold text-[var(--text-primary)]">
                    {activeDeposit.app_trans_id}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-slate-400">Số tiền</p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-[var(--accent-primary)] tabular-nums">
                    {activeDeposit.amount.toLocaleString("vi-VN")} ₫
                  </p>
                </div>
              </div>

              {activeDeposit.provider === "manual_bank" ? (
                <>
                  {activeDeposit.status === "pending" && (
                    <>
                      <div className="flex items-center justify-between rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="h-4 w-4 text-amber-400" />
                          <span>Hiệu lực yêu cầu còn lại</span>
                        </span>
                        <span className="font-mono text-sm font-bold tabular-nums">
                          {formatCountdown(activeDeposit.expires_at, nowMs)}
                        </span>
                      </div>

                      {activeManualQrSrc && (
                        <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[var(--bg-primary)] p-4">
                          <div className="rounded-xl bg-white p-2.5">
                            <Image
                              src={activeManualQrSrc}
                              alt={`Mã QR chuyển khoản ${activeDeposit.app_trans_id}`}
                              width={192}
                              height={192}
                              unoptimized
                              onError={() => {
                                if (
                                  isDynamicActiveVietQr &&
                                  activeManualVietQrUrl
                                ) {
                                  setFailedVietQrUrl(activeManualVietQrUrl);
                                }
                              }}
                              className="h-48 w-48 object-contain"
                            />
                          </div>
                          <p className="text-center text-[11px] font-medium text-emerald-300">
                            {isDynamicActiveVietQr
                              ? "Mã VietQR đã tự động điền sẵn số tiền & nội dung chuyển khoản"
                              : "Quét mã QR và nhập đúng số tiền & nội dung chuyển khoản bên dưới"}
                          </p>
                        </div>
                      )}

                      <div className="space-y-2.5 rounded-xl border border-amber-400/40 bg-[var(--bg-primary)] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
                          <span className="text-xs text-slate-400">
                            Số tiền chuyển chính xác
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
                              {activeDeposit.amount.toLocaleString("vi-VN")} ₫
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void copyValue(
                                  String(activeDeposit.amount),
                                  `detail-amount-${activeDeposit.id}`
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-2 py-1 text-[11px] font-medium text-slate-200 hover:border-white/25"
                            >
                              {copiedKey === `detail-amount-${activeDeposit.id}` ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-400" />
                                  <span>Đã chép</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        <p className="text-xs font-medium text-amber-200">
                          Nội dung chuyển khoản bắt buộc
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-lg font-bold tracking-wider text-amber-300">
                            {activeDeposit.transfer_note ||
                              activeDeposit.app_trans_id}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void copyValue(
                                activeDeposit.transfer_note ||
                                  activeDeposit.app_trans_id,
                                `detail-transfer-${activeDeposit.id}`
                              )
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/25"
                          >
                            {copiedKey ===
                            `detail-transfer-${activeDeposit.id}` ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                                <span>Đã chép</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Copy nội dung</span>
                              </>
                            )}
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-400">
                          Vui lòng giữ nguyên mã nội dung trên khi chuyển khoản để hệ thống xác nhận nhanh chóng.
                        </p>
                      </div>

                      {activeDeposit.user_note && (
                        <div className="rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3 text-xs">
                          <p className="text-slate-400">Ghi chú bạn đã gửi</p>
                          <p className="mt-1 text-slate-200">
                            {activeDeposit.user_note}
                          </p>
                        </div>
                      )}

                      <div className="flex flex-wrap gap-2.5">
                        <button
                          type="button"
                          disabled={checkingStatus}
                          onClick={() =>
                            void pollDepositStatus(activeDeposit.id, true)
                          }
                          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`h-4 w-4 ${checkingStatus ? "animate-spin" : ""}`}
                          />
                          <span>Tôi đã chuyển khoản — Kiểm tra ngay</span>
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
                              : "Hủy yêu cầu chờ"}
                          </span>
                        </button>
                      </div>

                      {bankWebhookConfigured && (
                        <p className="text-center text-xs text-emerald-300/90">
                          Ngân hàng tự động đang bật: tiền thường vào ví sau vài giây khi chuyển đúng số tiền &amp; nội dung.
                        </p>
                      )}
                    </>
                  )}

                  {activeDeposit.status === "paid" && (
                    <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200">
                      <p>
                        {bankWebhookConfigured
                          ? "Giao dịch chuyển khoản VietQR đã được xác nhận và cộng vào ví thành công."
                          : "Yêu cầu nạp tiền chuyển khoản đã được Admin duyệt và cộng vào ví thành công."}
                      </p>
                      {activeDeposit.transfer_note && (
                        <p className="font-mono text-xs text-emerald-300/90">
                          Nội dung CK: {activeDeposit.transfer_note}
                        </p>
                      )}
                    </div>
                  )}

                  {activeDeposit.status !== "pending" &&
                    activeDeposit.status !== "paid" && (
                      <div className="rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4 text-sm text-slate-300">
                        {activeDeposit.error_note ||
                          `Yêu cầu đang ở trạng thái: ${getDepositStatusLabel(activeDeposit, bankWebhookConfigured)}.`}
                      </div>
                    )}
                </>
              ) : (
                <>
                  {activeDeposit.status === "pending" && (
                    <>
                      <div className="flex items-center justify-between rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="h-4 w-4 text-amber-400" />
                          <span>Thời gian còn lại</span>
                        </span>
                        <span className="font-mono text-sm font-bold tabular-nums">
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
                          onClick={() =>
                            void pollDepositStatus(activeDeposit.id, true)
                          }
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
                        Hệ thống tự động kiểm tra trạng thái thanh toán định kỳ.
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
                          `Giao dịch đang ở trạng thái: ${getDepositStatusLabel(activeDeposit, bankWebhookConfigured)}.`}
                      </div>
                    )}
                </>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Recent Deposits History (20 rows) */}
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
              {deposits.map((dep) => {
                const isManual = dep.provider === "manual_bank";
                const displayCode = dep.transfer_note || dep.app_trans_id;
                return (
                  <div
                    key={dep.id}
                    className="space-y-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-2 py-0.5 text-[11px] font-medium text-slate-300">
                        {getProviderLabel(dep.provider, bankWebhookConfigured)}
                      </span>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${getStatusBadgeClass(dep.status)}`}
                      >
                        {getDepositStatusLabel(dep, bankWebhookConfigured)}
                      </span>
                    </div>

                    <div className="space-y-0.5">
                      <p className="break-all font-mono font-semibold text-[var(--text-primary)]">
                        {displayCode}
                      </p>
                      {dep.transfer_note &&
                        dep.transfer_note !== dep.app_trans_id && (
                          <p className="break-all font-mono text-[11px] text-slate-400">
                            Mã GD: {dep.app_trans_id}
                          </p>
                        )}
                    </div>

                    <div className="flex items-center justify-between text-slate-400">
                      <span className="font-mono text-sm font-semibold text-[var(--accent-primary)] tabular-nums">
                        {dep.amount.toLocaleString("vi-VN")} ₫
                      </span>
                      <span>{formatVnShortDateTime(dep.created_at)}</span>
                    </div>

                    {dep.error_note && (
                      <p className="rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-2.5 py-1.5 text-[11px] text-slate-300">
                        Ghi chú: {dep.error_note}
                      </p>
                    )}

                    {dep.status === "pending" && (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setQrDataUrl(null);
                            setActiveDepositId(dep.id);
                          }}
                          className="rounded-lg border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15 py-1.5 text-center font-medium text-[var(--text-primary)]"
                        >
                          {isManual ? "Xem nội dung CK" : "Xem QR thanh toán"}
                        </button>
                        <button
                          type="button"
                          disabled={cancellingDepositId === dep.id}
                          onClick={() => void handleCancelPendingDeposit(dep.id)}
                          className="rounded-lg border border-red-500/30 bg-red-500/10 py-1.5 text-center font-medium text-red-200 disabled:opacity-50"
                        >
                          {cancellingDepositId === dep.id
                            ? "Đang hủy..."
                            : "Hủy yêu cầu"}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-xs uppercase text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">Kênh nạp</th>
                    <th className="py-2.5 pr-4 font-medium">
                      Mã chuyển khoản / GD
                    </th>
                    <th className="py-2.5 pr-4 font-medium">Số tiền</th>
                    <th className="py-2.5 pr-4 font-medium">Trạng thái</th>
                    <th className="py-2.5 pr-4 font-medium">
                      Ghi chú / Phản hồi
                    </th>
                    <th className="py-2.5 pr-4 font-medium">Thời gian</th>
                    <th className="py-2.5 text-right font-medium">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {deposits.map((dep) => {
                    const isManual = dep.provider === "manual_bank";
                    return (
                      <tr key={dep.id} className="text-slate-200">
                        <td className="py-3 pr-4 text-xs font-medium text-slate-300">
                          {getProviderLabel(dep.provider, bankWebhookConfigured)}
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs">
                          <p className="font-semibold text-[var(--text-primary)]">
                            {dep.transfer_note || dep.app_trans_id}
                          </p>
                          {dep.transfer_note && (
                            <p className="text-[11px] text-slate-400">
                              {dep.app_trans_id}
                            </p>
                          )}
                        </td>
                        <td className="py-3 pr-4 font-mono font-semibold text-[var(--accent-primary)] tabular-nums">
                          <span>{dep.amount.toLocaleString("vi-VN")} ₫</span>
                          {typeof dep.requested_amount === "number" &&
                            dep.requested_amount !== dep.amount && (
                              <span className="block text-[10px] font-normal text-amber-300">
                                (Yêu cầu {dep.requested_amount.toLocaleString("vi-VN")} ₫)
                              </span>
                            )}
                        </td>
                        <td className="py-3 pr-4">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${getStatusBadgeClass(dep.status)}`}
                          >
                            {getDepositStatusLabel(dep, bankWebhookConfigured)}
                          </span>
                        </td>
                        <td className="max-w-xs py-3 pr-4 text-xs text-slate-300">
                          {dep.error_note ? (
                            <span>{dep.error_note}</span>
                          ) : dep.user_note ? (
                            <span className="text-slate-400">
                              {dep.user_note}
                            </span>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-400">
                          {formatVnShortDateTime(dep.created_at)}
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
                              {dep.status === "pending"
                                ? isManual
                                  ? "Nội dung CK"
                                  : "Mở QR"
                                : "Chi tiết"}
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
                                  : "Hủy yêu cầu"}
                              </button>
                            )}
                          </div>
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
    </div>
  );
}

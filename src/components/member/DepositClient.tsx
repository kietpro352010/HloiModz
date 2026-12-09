"use client";

import {
  AlertCircle,
  ArrowDownToLine,
  ArrowRight,
  Ban,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  PackageCheck,
  QrCode,
  RefreshCw,
  Send,
  Wallet,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  cancelPendingDepositAction,
  confirmManualDepositTransferredAction,
  createManualDepositAction,
} from "@/app/(member)/deposit/actions";
import { WithdrawalTabSection } from "@/components/member/WithdrawalTabSection";
import { TactileCopyIcon } from "@/components/motion/MotionPrimitives";
import { dispatchToast } from "@/components/shared/ToastProvider";
import { TransferProgressStepper } from "@/components/shared/TransferProgressStepper";
import { downloadVietQrReceiptPng } from "@/components/store/vietqr-receipt-card";
import {
  buildVietQrImageUrl,
  resolveVietQrBankId,
} from "@/lib/payments/vietqr";
import { DEFAULT_BANK_INFO_SETTINGS } from "@/lib/settings/defaults";
import type {
  Deposit,
  DepositStatus,
  WithdrawalRequest,
} from "@/lib/supabase/types";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";
import {
  DEPOSIT_STATUS_LABELS,
  MAX_PENDING_DEPOSITS_PER_USER,
  createDepositAmountSchema,
} from "@/lib/validation/payment";
import type { BankInfoSettings } from "@/lib/validation/settings";

export interface DepositClientProps {
  initialBalance: number;
  initialBonusBalance?: number;
  minAmount: number;
  maxAmount: number;
  zalopayConfigured?: boolean;
  bankWebhookConfigured?: boolean;
  bankInfo?: BankInfoSettings;
  storeName?: string;
  serverNowMs?: number;
  initialDeposits: Deposit[];
  initialWithdrawals?: WithdrawalRequest[];
  withdrawalsEnabled?: boolean;
  initialWalletSection?: "deposit" | "withdraw";
  initialRequestedAmount?: number;
  requestedAmountRoundedFrom?: number;
  hasRecoveryPin?: boolean;
}

const PRESET_AMOUNTS = [
  10_000,
  20_000,
  50_000,
  100_000,
  200_000,
  500_000,
  1_000_000,
  2_000_000,
];
function resolveInitialDepositReferenceNowMs(serverNowMs?: number): number {
  if (typeof serverNowMs === "number" && Number.isFinite(serverNowMs)) {
    return serverNowMs;
  }
  return Date.now();
}

function isDepositStillUnexpiredPending(
  dep: Deposit,
  refNowMs: number | null
): boolean {
  if (dep.status !== "pending") return false;
  if (!dep.expires_at || refNowMs === null) return true;
  const expMs = Date.parse(dep.expires_at);
  return !Number.isFinite(expMs) || expMs > refNowMs;
}
const DEPOSIT_FAST_POLL_INTERVAL_MS = 4_000;
const DEPOSIT_FAST_POLL_WINDOW_MS = 32_000;
const DEPOSIT_POLL_INTERVAL_MS = 15_000;
export const WALLET_BALANCE_SYNC_EVENT = "hloi:wallet-balance-sync";

function sanitizeAmountDigits(raw: string): string {
  return raw
    .replace(/[^\d]/g, "")
    .replace(/^0+(?=\d)/, "")
    .slice(0, 10);
}

function formatDigitsWithVnDots(rawDigits: string): string {
  const digits = sanitizeAmountDigits(rawDigits);
  if (!digits) return "";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function broadcastWalletBalanceSync(
  nextBalance: number,
  nextBonusBalance?: number
): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(
      new CustomEvent(WALLET_BALANCE_SYNC_EVENT, {
        detail: {
          balance: nextBalance,
          ...(typeof nextBonusBalance === "number"
            ? { bonusBalance: nextBonusBalance }
            : {}),
        },
      })
    );
  } catch {
    // Ignore outside browser environments
  }
}

function isSafeHttpsExternalUrl(
  value: string | null | undefined
): value is string {
  return Boolean(
    value && isSafePublicMediaUrl(value, { allowRootRelative: false })
  );
}

const VN_SHORT_DTF = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

function isSafeBankQrUrl(value: string | null | undefined): value is string {
  return Boolean(value && isSafePublicMediaUrl(value));
}

function getProviderLabel(
  provider: string,
  bankWebhookConfigured = false
): string {
  if (provider === "zalopay") {
    return "ZaloPay QR / Cổng tự động";
  }
  if (provider === "manual_bank") {
    return bankWebhookConfigured
      ? "VietQR Ngân hàng (Tự động)"
      : "VietQR Ngân hàng";
  }
  return "Cổng QR tự động";
}

function getDepositStatusLabel(
  dep: Deposit,
  bankWebhookConfigured = false
): string {
  if (dep.provider === "zalopay" && dep.status === "pending") {
    return "Chờ thanh toán ZaloPay";
  }
  if (dep.provider === "manual_bank" && dep.status === "pending") {
    if (dep.user_confirmed_at) {
      return bankWebhookConfigured ? "Đang đối soát sao kê" : "Chờ Admin duyệt";
    }
    return bankWebhookConfigured ? "Chờ quét VietQR" : "Chờ chuyển khoản";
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
  return VN_SHORT_DTF.format(d);
}

function buildDepositServerSyncSignature(
  bal: number,
  bonus: number,
  deps: Deposit[],
  wds: WithdrawalRequest[]
): string {
  const depSig = deps
    .map(
      (d) =>
        `${d.id}:${d.status}:${d.user_confirmed_at ?? ""}:${d.fulfilled_order_id ?? ""}:${d.fulfilled_batch_code ?? ""}:${d.error_note ?? ""}`
    )
    .join(",");
  const wdSig = wds
    .map((w) => `${w.id}:${w.status}:${w.admin_note ?? ""}`)
    .join(",");
  return `${bal}|${bonus}|${depSig}|${wdSig}`;
}

function resolveFulfilledOrderHref(dep: Deposit): string | null {
  if (dep.fulfilled_order_id) {
    return `/orders/${encodeURIComponent(dep.fulfilled_order_id)}`;
  }
  if (dep.fulfilled_batch_code) {
    return `/orders?q=${encodeURIComponent(dep.fulfilled_batch_code)}`;
  }
  return null;
}

/**
 * Isolated leaf countdown badge so 1s ticks never re-render the parent 1,000+ line DepositClient tree.
 */
const DepositExpiryCountdown = memo(function DepositExpiryCountdown({
  expiresAt,
  serverNowMs,
}: {
  expiresAt: string;
  serverNowMs?: number;
}) {
  const [nowMs, setNowMs] = useState<number | null>(null);
  const clockOffsetRef = useRef(0);

  useEffect(() => {
    clockOffsetRef.current =
      typeof serverNowMs === "number" && Number.isFinite(serverNowMs)
        ? serverNowMs - Date.now()
        : 0;
    const readSyncedNow = () => Date.now() + clockOffsetRef.current;

    const init = window.setTimeout(() => setNowMs(readSyncedNow()), 0);
    const timer = window.setInterval(() => {
      if (typeof document === "undefined" || !document.hidden) {
        setNowMs(readSyncedNow());
      }
    }, 1000);
    const onVis = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        setNowMs(readSyncedNow());
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearTimeout(init);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [expiresAt, serverNowMs]);

  return (
    <span className="font-mono text-sm font-bold tabular-nums">
      {formatCountdown(expiresAt, nowMs)}
    </span>
  );
});

export function DepositClient({
  initialBalance,
  initialBonusBalance = 0,
  minAmount,
  maxAmount,
  bankWebhookConfigured = false,
  bankInfo,
  storeName = "HLoi Mods",
  serverNowMs,
  initialDeposits,
  initialWithdrawals = [],
  withdrawalsEnabled = true,
  initialWalletSection = "deposit",
  initialRequestedAmount,
  requestedAmountRoundedFrom,
  hasRecoveryPin = false,
}: DepositClientProps) {
  const router = useRouter();
  const resolvedBankInfo = useMemo<BankInfoSettings>(
    () => ({
      ...DEFAULT_BANK_INFO_SETTINGS,
      ...bankInfo,
    }),
    [bankInfo]
  );

  const effectiveMinAmount = Math.max(
    10_000,
    Math.ceil(minAmount / 10_000) * 10_000
  );
  const effectiveMaxAmount = Math.max(
    effectiveMinAmount,
    Math.floor(maxAmount / 10_000) * 10_000
  );

  const [walletTab, setWalletTab] = useState<"deposit" | "withdraw">(
    withdrawalsEnabled && initialWalletSection === "withdraw"
      ? "withdraw"
      : "deposit"
  );
  const [balance, setBalance] = useState(initialBalance);
  const [bonusBalance, setBonusBalance] = useState(initialBonusBalance);
  const [deposits, setDeposits] = useState<Deposit[]>(initialDeposits);
  const [withdrawals, setWithdrawals] =
    useState<WithdrawalRequest[]>(initialWithdrawals);

  // Sync local state when server props refresh via router.refresh()
  const prevServerSigRef = useRef(
    buildDepositServerSyncSignature(
      initialBalance,
      initialBonusBalance,
      initialDeposits,
      initialWithdrawals
    )
  );
  useEffect(() => {
    const nextSig = buildDepositServerSyncSignature(
      initialBalance,
      initialBonusBalance,
      initialDeposits,
      initialWithdrawals
    );
    if (prevServerSigRef.current !== nextSig) {
      prevServerSigRef.current = nextSig;
      setBalance(initialBalance);
      setBonusBalance(initialBonusBalance);
      setDeposits(initialDeposits);
      setWithdrawals(initialWithdrawals);
    }
  }, [
    initialBalance,
    initialBonusBalance,
    initialDeposits,
    initialWithdrawals,
  ]);

  const [amountInput, setAmountInput] = useState<string>(() => {
    if (
      typeof initialRequestedAmount === "number" &&
      Number.isFinite(initialRequestedAmount) &&
      initialRequestedAmount > 0
    ) {
      const rounded = Math.ceil(initialRequestedAmount / 10_000) * 10_000;
      return String(
        Math.min(effectiveMaxAmount, Math.max(effectiveMinAmount, rounded))
      );
    }
    return String(
      Math.max(
        effectiveMinAmount,
        50_000 <= effectiveMaxAmount ? 50_000 : effectiveMinAmount
      )
    );
  });
  const [amountTouched, setAmountTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmingTransferred, setConfirmingTransferred] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [cancellingDepositId, setCancellingDepositId] = useState<string | null>(
    null
  );
  const [confirmCancelDepositId, setConfirmCancelDepositId] = useState<
    string | null
  >(null);
  const [downloadingPngCard, setDownloadingPngCard] = useState(false);
  const [clientClockNowMs, setClientClockNowMs] = useState<number | null>(null);
  const [pollBurstTick, setPollBurstTick] = useState(0);
  const clockOffsetRef = useRef(0);
  const fastPollUntilRef = useRef(0);

  // Sync wallet balance across Header, Sidebar, Deposit & Withdrawal tabs in <16ms
  useEffect(() => {
    const handleWalletSync = (event: Event) => {
      const custom = event as CustomEvent<{
        balance?: unknown;
        bonusBalance?: unknown;
      }>;
      const detail = custom.detail;
      if (detail && typeof detail === "object") {
        if (typeof detail.balance === "number") {
          setBalance(detail.balance);
        }
        if (typeof detail.bonusBalance === "number") {
          setBonusBalance(detail.bonusBalance);
        }
      }
    };
    window.addEventListener(WALLET_BALANCE_SYNC_EVENT, handleWalletSync);
    return () => {
      window.removeEventListener(WALLET_BALANCE_SYNC_EVENT, handleWalletSync);
    };
  }, []);

  // Periodic server-offset clock snapshot (15s cadence, 0 per-second parent re-renders)
  useEffect(() => {
    clockOffsetRef.current =
      typeof serverNowMs === "number" && Number.isFinite(serverNowMs)
        ? serverNowMs - Date.now()
        : 0;
    const syncClock = () => setClientClockNowMs(Date.now() + clockOffsetRef.current);
    const init = window.setTimeout(syncClock, 0);
    const timer = window.setInterval(syncClock, 15_000);
    const onVis = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        syncClock();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearTimeout(init);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [serverNowMs]);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{
    type: "success" | "info" | "error";
    text: string;
  } | null>(null);

  const [activeDepositId, setActiveDepositId] = useState<string | null>(() => {
    const initialRefNow = resolveInitialDepositReferenceNowMs(serverNowMs);
    return (
      initialDeposits.find((d) =>
        isDepositStillUnexpiredPending(d, initialRefNow)
      )?.id ?? null
    );
  });
  const [failedVietQrUrl, setFailedVietQrUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const manualAmountInputRef = useRef<HTMLInputElement | null>(null);
  const detailPanelRef = useRef<HTMLElement | null>(null);
  const formErrorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const copyValue = useCallback(
    async (text: string, key: string, toastTitle?: string) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedKey(key);
        dispatchToast({
          title: toastTitle || "Đã sao chép vào khay nhớ tạm!",
          tone: "success",
          durationMs: 2400,
        });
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
    },
    []
  );

  const activeDeposit = useMemo(
    () => deposits.find((d) => d.id === activeDepositId) ?? null,
    [deposits, activeDepositId]
  );

  const effectiveNowMs = clientClockNowMs ?? serverNowMs ?? null;

  const pendingManualDeposit = useMemo(() => {
    const isUnexpiredPending = (d: Deposit) => {
      if (d.status !== "pending") return false;
      if (!d.expires_at || effectiveNowMs === null) return true;
      const expMs = Date.parse(d.expires_at);
      return !Number.isFinite(expMs) || expMs > effectiveNowMs;
    };

    if (
      activeDeposit &&
      activeDeposit.provider === "manual_bank" &&
      isUnexpiredPending(activeDeposit)
    ) {
      return activeDeposit;
    }
    return (
      deposits.find(
        (d) => d.provider === "manual_bank" && isUnexpiredPending(d)
      ) ?? null
    );
  }, [activeDeposit, deposits, effectiveNowMs]);

  const pendingCount = useMemo(
    () =>
      deposits.filter((d) => {
        if (d.status !== "pending") return false;
        if (!d.expires_at || effectiveNowMs === null) return true;
        const expMs = Date.parse(d.expires_at);
        return !Number.isFinite(expMs) || expMs > effectiveNowMs;
      }).length,
    [deposits, effectiveNowMs]
  );

  const presetOptions = useMemo(
    () =>
      PRESET_AMOUNTS.filter(
        (val) => val >= effectiveMinAmount && val <= effectiveMaxAmount
      ),
    [effectiveMinAmount, effectiveMaxAmount]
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
                errBody?.error ?? "Không thể kiểm tra trạng thái đơn nạp tiền.",
            });
          }
          return;
        }

        const payload = (await response.json()) as {
          deposit?: Deposit;
          balance?: number;
          bonusBalance?: number;
        };

        if (typeof payload.balance === "number") {
          setBalance(payload.balance);
        }
        if (typeof payload.bonusBalance === "number") {
          setBonusBalance(payload.bonusBalance);
        }
        if (typeof payload.balance === "number") {
          broadcastWalletBalanceSync(
            payload.balance,
            typeof payload.bonusBalance === "number"
              ? payload.bonusBalance
              : undefined
          );
        }

        if (payload.deposit) {
          upsertDeposit(payload.deposit);
          if (payload.deposit.status === "paid") {
            setStatusNotice({
              type: "success",
              text: `Nạp thành công ${payload.deposit.amount.toLocaleString("vi-VN")} ₫ vào ví!`,
            });
            router.refresh();
          } else if (payload.deposit.status === "expired") {
            setStatusNotice({
              type: "info",
              text: "Đơn nạp tiền đã hết hạn thanh toán.",
            });
            router.refresh();
          } else if (payload.deposit.status === "failed") {
            setStatusNotice({
              type: "error",
              text:
                payload.deposit.error_note ||
                "Đơn nạp tiền không được duyệt.",
            });
            router.refresh();
          } else if (payload.deposit.status === "cancelled") {
            setStatusNotice({
              type: "info",
              text:
                payload.deposit.error_note ||
                "Đơn nạp tiền đang chờ đã được hủy.",
            });
            router.refresh();
          } else if (manual) {
            setStatusNotice({
              type: "info",
              text: "Chưa ghi nhận biến động khớp mã đối soát lúc này. Nếu bạn vừa chuyển khoản, hãy bấm nút Báo Admin duyệt hoặc chờ ít giây.",
            });
          }
        }
      } catch {
        if (manual) {
          setStatusNotice({
            type: "error",
            text: "Lỗi mạng khi kiểm tra trạng thái đơn nạp tiền.",
          });
        }
      } finally {
        if (manual) setCheckingStatus(false);
      }
    },
    [router, upsertDeposit]
  );

  // Two-stage adaptive live polling (`4s` for `32s` after transfer confirm or tab return, then `15s`)
  const activeDepositIdForPoll = activeDeposit?.id ?? null;
  const activeDepositStatusForPoll = activeDeposit?.status ?? null;
  const lastFocusSyncAtRef = useRef<number>(0);

  useEffect(() => {
    if (!activeDepositIdForPoll || activeDepositStatusForPoll !== "pending") {
      return;
    }

    let cancelled = false;
    let pollTimeout: number | null = null;

    const scheduleNextPoll = () => {
      if (cancelled) return;
      const delay =
        Date.now() < fastPollUntilRef.current
          ? DEPOSIT_FAST_POLL_INTERVAL_MS
          : DEPOSIT_POLL_INTERVAL_MS;
      pollTimeout = window.setTimeout(async () => {
        if (cancelled) return;
        if (typeof document === "undefined" || !document.hidden) {
          await pollDepositStatus(activeDepositIdForPoll, false);
        }
        scheduleNextPoll();
      }, delay);
    };

    scheduleNextPoll();

    const triggerImmediateReturnSync = () => {
      if (cancelled) return;
      if (typeof document !== "undefined" && document.hidden) return;
      const now = Date.now();
      if (now - lastFocusSyncAtRef.current < 3000) return;
      lastFocusSyncAtRef.current = now;
      fastPollUntilRef.current = now + DEPOSIT_FAST_POLL_WINDOW_MS;
      if (pollTimeout !== null) {
        window.clearTimeout(pollTimeout);
        pollTimeout = null;
      }
      void pollDepositStatus(activeDepositIdForPoll, false).finally(() => {
        scheduleNextPoll();
      });
    };

    window.addEventListener("focus", triggerImmediateReturnSync);
    document.addEventListener("visibilitychange", triggerImmediateReturnSync);

    return () => {
      cancelled = true;
      if (pollTimeout !== null) {
        window.clearTimeout(pollTimeout);
      }
      window.removeEventListener("focus", triggerImmediateReturnSync);
      document.removeEventListener(
        "visibilitychange",
        triggerImmediateReturnSync
      );
    };
  }, [
    activeDepositIdForPoll,
    activeDepositStatusForPoll,
    pollBurstTick,
    pollDepositStatus,
  ]);

  function requestCancelPendingDeposit(dep: Deposit) {
    if (dep.user_confirmed_at && confirmCancelDepositId !== dep.id) {
      setConfirmCancelDepositId(dep.id);
      return;
    }
    setConfirmCancelDepositId(null);
    void handleCancelPendingDeposit(dep.id);
  }

  async function handleCancelPendingDeposit(depositId: string) {
    setFormError(null);
    setStatusNotice(null);
    setConfirmCancelDepositId(null);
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
                error_note: "Người dùng chủ động hủy đơn nạp chờ",
              }
            : d
        )
      );

      setStatusNotice({
        type: "info",
        text: res.message,
      });
      router.refresh();
    } catch {
      setStatusNotice({
        type: "error",
        text: "Lỗi kết nối khi hủy đơn nạp chờ.",
      });
    } finally {
      setCancellingDepositId(null);
    }
  }

  async function handleConfirmTransferred(depositId: string) {
    setFormError(null);
    setStatusNotice(null);
    setConfirmingTransferred(true);
    try {
      const res = await confirmManualDepositTransferredAction(depositId);
      if (!res.ok) {
        setStatusNotice({ type: "error", text: res.message });
        return;
      }

      setDeposits((prev) =>
        prev.map((d) =>
          d.id === depositId
            ? {
                ...d,
                status: res.alreadyPaid ? "paid" : d.status,
                user_confirmed_at:
                  res.userConfirmedAt ?? new Date().toISOString(),
              }
            : d
        )
      );

      setStatusNotice({
        type: "success",
        text: res.message,
      });

      fastPollUntilRef.current = Date.now() + DEPOSIT_FAST_POLL_WINDOW_MS;
      setPollBurstTick((prev) => prev + 1);
      void pollDepositStatus(depositId, false);
      router.refresh();
    } catch {
      setStatusNotice({
        type: "error",
        text: "Lỗi kết nối khi gửi xác nhận chuyển khoản.",
      });
    } finally {
      setConfirmingTransferred(false);
    }
  }

  const safeBankQrUrl = isSafeBankQrUrl(resolvedBankInfo.qr_image_url)
    ? resolvedBankInfo.qr_image_url.trim()
    : null;

  const detectedVietQrBankId = resolveVietQrBankId(
    resolvedBankInfo.bank_code,
    resolvedBankInfo.bank_name
  );
  const cleanBankAccountNumber = resolvedBankInfo.account_number.replace(
    /\s+/g,
    ""
  );
  const depositProgressStep: 1 | 2 | 3 = !activeDeposit
    ? 1
    : activeDeposit.status === "paid" || Boolean(activeDeposit.user_confirmed_at)
      ? 3
      : 2;

  const activeDepositTransferCode = activeDeposit
    ? activeDeposit.transfer_note || activeDeposit.app_trans_id
    : null;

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
          transferNote: activeDepositTransferCode,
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
        safeBankQrUrl
    );
  const shouldHideManualDepositForm =
    !resolvedBankInfo.enabled && !pendingManualDeposit;

  useEffect(() => {
    if (formError && formErrorRef.current) {
      formErrorRef.current.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [formError]);

  const liveAmountError = useMemo(() => {
    const cleanDigits = sanitizeAmountDigits(amountInput);
    if (!cleanDigits) {
      return "Vui lòng nhập số tiền muốn nạp.";
    }
    const numeric = Number(cleanDigits);
    if (!Number.isFinite(numeric) || !Number.isInteger(numeric)) {
      return "Số tiền nạp phải là số nguyên dương (VND).";
    }
    if (numeric < effectiveMinAmount) {
      return `Số tiền nạp tối thiểu là ${effectiveMinAmount.toLocaleString("vi-VN")} ₫.`;
    }
    if (numeric > effectiveMaxAmount) {
      return `Số tiền nạp tối đa mỗi giao dịch là ${effectiveMaxAmount.toLocaleString("vi-VN")} ₫.`;
    }
    if (numeric % 10_000 !== 0) {
      return "Mệnh giá nạp vào ví phải chẵn hàng chục nghìn (10k, 20k, 50k, 100k...).";
    }
    return null;
  }, [amountInput, effectiveMinAmount, effectiveMaxAmount]);

  function parseValidatedAmount(
    inputRef?: React.RefObject<HTMLInputElement | null>
  ): number | null {
    const cleanDigits = sanitizeAmountDigits(amountInput);
    const numericAmount =
      cleanDigits === "" ? Number.NaN : Number(cleanDigits);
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

  async function handleDownloadVietQrPngCard(
    dep: Deposit,
    qrSrc: string | null,
    transferCode: string
  ) {
    if (downloadingPngCard || typeof document === "undefined") return;
    setDownloadingPngCard(true);
    try {
      const exported = await downloadVietQrReceiptPng({
        storeName,
        bankCode: resolvedBankInfo.bank_code,
        bankName: resolvedBankInfo.bank_name,
        accountNumber: resolvedBankInfo.account_number,
        accountHolder: resolvedBankInfo.account_holder,
        amount: dep.amount,
        transferCode,
        expiresAt: dep.expires_at,
        qrImageUrl: qrSrc,
      });
      if (!exported) {
        throw new Error("VIETQR_PNG_EXPORT_FAILED");
      }

      setStatusNotice({
        type: "success",
        text: "Đã tải thẻ ảnh VietQR (.PNG)! Bạn hãy mở App Ngân hàng → Quét QR → Chọn ảnh vừa tải từ Thư viện.",
      });
    } catch {
      setStatusNotice({
        type: "error",
        text: "Không thể tạo thẻ ảnh QR trên trình duyệt này. Vui lòng chụp màn hình hoặc sao chép số tài khoản & nội dung.",
      });
    } finally {
      setDownloadingPngCard(false);
    }
  }

  async function handleCreateManualDeposit(
    e: React.FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();
    setFormError(null);
    setStatusNotice(null);

    if (!hasConfiguredBankFields) {
      setFormError(
        "Kênh chuyển khoản ngân hàng đang cập nhật thông tin tài khoản, tạm thời chưa thể tạo đơn nạp."
      );
      return;
    }

    if (pendingCount >= MAX_PENDING_DEPOSITS_PER_USER) {
      setFormError(
        `Bạn đang có ${pendingCount} đơn nạp chờ xử lý (tối đa ${MAX_PENDING_DEPOSITS_PER_USER}). Vui lòng mở đơn cũ bên dưới hoặc hủy bớt trước khi tạo mới.`
      );
      return;
    }

    setAmountTouched(true);
    const validAmount = parseValidatedAmount(manualAmountInputRef);
    if (validAmount === null) return;

    setSubmitting(true);
    try {
      // DB-first: lock `HLM` + 9 digits in Postgres BEFORE rendering QR; suppress Telegram spam until Step 2
      const res = await createManualDepositAction({
        amount: validAmount,
        suppressInitialAlert: !bankWebhookConfigured,
      });

      if (!res.ok || !res.deposit) {
        setFormError(res.message);
        return;
      }

      upsertDeposit(res.deposit);
      setActiveDepositId(res.deposit.id);
      setStatusNotice({
        type: "success",
        text: res.message,
      });
      router.refresh();

      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        window.requestAnimationFrame(() => {
          detailPanelRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        });
      }
    } catch {
      setFormError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  const withdrawableCash = Math.max(0, balance - bonusBalance);

  return (
    <div className="space-y-6">
      {withdrawalsEnabled && (
        <div
          role="tablist"
          aria-label="Chuyển đổi Nạp ví và Rút tiền"
          className="inline-flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={walletTab === "deposit"}
            onClick={() => setWalletTab("deposit")}
            className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              walletTab === "deposit"
                ? "bg-[var(--accent-solid,var(--accent-primary))] text-white"
                : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
            }`}
          >
            <QrCode className="h-4 w-4" aria-hidden="true" />
            <span>Nạp tiền VietQR</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={walletTab === "withdraw"}
            onClick={() => setWalletTab("withdraw")}
            className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              walletTab === "withdraw"
                ? "bg-[var(--accent-solid,var(--accent-primary))] text-white"
                : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
            }`}
          >
            <ArrowDownToLine className="h-4 w-4" aria-hidden="true" />
            <span>Rút tiền về Ngân hàng</span>
          </button>
        </div>
      )}

      {withdrawalsEnabled && walletTab === "withdraw" ? (
        <WithdrawalTabSection
          balance={balance}
          bonusBalance={bonusBalance}
          withdrawals={withdrawals}
          hasRecoveryPin={hasRecoveryPin}
          onBalanceChange={(nextBal) => {
            setBalance(nextBal);
            broadcastWalletBalanceSync(nextBal, bonusBalance);
          }}
          onWithdrawalsChange={setWithdrawals}
        />
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left column: Bank Account & DB-First Deposit Creation Form */}
            <section className="vault-card min-w-0 rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)] p-4 sm:p-6 lg:col-span-6">
              <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
                <div className="min-w-0">
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                    Số dư ví hiện tại
                  </p>
                  <p
                    data-testid="wallet-balance"
                    className="mt-1 font-mono text-2xl font-bold text-[var(--accent-text,var(--accent-primary))] tabular-nums"
                  >
                    {balance.toLocaleString("vi-VN")} ₫
                  </p>
                  {bonusBalance > 0 && (
                    <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
                      Tiền nạp rút được: {withdrawableCash.toLocaleString("vi-VN")} ₫ · Thưởng mua hàng:{" "}
                      <span className="text-emerald-300">
                        {bonusBalance.toLocaleString("vi-VN")} ₫
                      </span>
                    </p>
                  )}
                </div>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15">
                  <Wallet
                    className="h-5 w-5 text-[var(--accent-text,var(--accent-primary))]"
                    aria-hidden="true"
                  />
                </div>
              </div>

              {typeof requestedAmountRoundedFrom === "number" &&
                typeof initialRequestedAmount === "number" && (
                  <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3 text-xs text-cyan-100">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300"
                      aria-hidden="true"
                    />
                    <span>
                      Số tiền cần nạp{" "}
                      <strong>
                        {requestedAmountRoundedFrom.toLocaleString("vi-VN")} ₫
                      </strong>{" "}
                      đã được làm tròn lên mệnh giá chẵn{" "}
                      <strong>
                        {initialRequestedAmount.toLocaleString("vi-VN")} ₫
                      </strong>{" "}
                      (phần dư giữ nguyên trong Ví để mua đơn tiếp theo).
                    </span>
                  </div>
                )}

              {pendingCount >= MAX_PENDING_DEPOSITS_PER_USER && (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <span>
                    Bạn đang có {pendingCount}/{MAX_PENDING_DEPOSITS_PER_USER} đơn
                    nạp chờ xử lý. Vui lòng hoàn tất hoặc hủy bớt đơn cũ trước khi
                    tạo mới.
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
                  ) : statusNotice.type === "error" ? (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
                  )}
                  <span>{statusNotice.text}</span>
                </div>
              )}

              <div className="mt-4 space-y-4">
                {hasConfiguredBankFields ? (
                  <div className="space-y-3 rounded-xl border border-blue-500/25 bg-[var(--bg-primary)] p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-semibold text-blue-200">
                        <Building2 className="h-4 w-4 text-blue-400" />
                        <span>
                          Tài khoản nhận tiền (
                          {bankWebhookConfigured
                            ? "VietQR Tự động"
                            : "VietQR Duyệt nhanh"}
                          )
                        </span>
                      </div>
                      {detectedVietQrBankId && (
                        <span className="rounded-md border border-indigo-400/30 bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-200">
                          VietQR · {detectedVietQrBankId}
                        </span>
                      )}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      {resolvedBankInfo.bank_name.trim() && (
                        <div>
                          <p className="text-slate-400">Ngân hàng</p>
                          <p className="mt-0.5 font-semibold text-[var(--text-primary)]">
                            {resolvedBankInfo.bank_name}
                          </p>
                        </div>
                      )}

                      {resolvedBankInfo.account_holder.trim() && (
                        <div>
                          <p className="text-slate-400">Chủ tài khoản</p>
                          <p className="mt-0.5 font-semibold uppercase text-[var(--text-primary)]">
                            {resolvedBankInfo.account_holder}
                          </p>
                        </div>
                      )}

                      {resolvedBankInfo.account_number.trim() && (
                        <div className="sm:col-span-2">
                          <p className="text-slate-400">Số tài khoản</p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[var(--accent-text,var(--accent-primary))]">
                              {resolvedBankInfo.account_number}
                            </span>
                            <button
                              type="button"
                              aria-label="Sao chép số tài khoản nhận"
                              onClick={() =>
                                void copyValue(
                                  cleanBankAccountNumber,
                                  "bank-account-number",
                                  `Đã chép số TK ${cleanBankAccountNumber}!`
                                )
                              }
                              className="vault-surface inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-3 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-white/25 hover:text-white sm:min-h-9"
                            >
                              <TactileCopyIcon
                                copied={copiedKey === "bank-account-number"}
                                idleIcon={
                                  <Copy className="h-3 w-3" aria-hidden="true" />
                                }
                                copiedIcon={
                                  <Check
                                    className="h-3 w-3 text-emerald-400"
                                    aria-hidden="true"
                                  />
                                }
                              />
                              <span>
                                {copiedKey === "bank-account-number"
                                  ? "Đã chép!"
                                  : "Copy số TK"}
                              </span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    <p className="rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-3 py-2 text-[11px] leading-relaxed text-slate-300">
                      Chọn mệnh giá và bấm tạo mã — hệ thống khóa cứng{" "}
                      <strong className="text-white">
                        mã đối soát HLM + 9 chữ số
                      </strong>{" "}
                      trên máy chủ trước khi hiển thị QR, không bao giờ đổi mã khi tải lại trang trên điện thoại.
                    </p>

                    {resolvedBankInfo.note.trim() && (
                      <p className="text-[11px] text-slate-400">
                        Lưu ý từ Shop: {resolvedBankInfo.note}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                      aria-hidden="true"
                    />
                    <div className="space-y-2.5">
                      <p className="text-sm font-semibold text-amber-100">
                        Kênh chuyển khoản VietQR đang được cập nhật
                      </p>
                      <p className="leading-relaxed text-amber-200/90">
                        Thông tin tài khoản ngân hàng nhận tiền hiện đang tạm khóa cập nhật. Vui lòng mở Chat hỗ trợ trực tiếp hoặc xem Trung tâm hỗ trợ để được hướng dẫn nạp số dư.
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <Link
                          href="/tickets"
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/20 px-3.5 py-2 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/30"
                        >
                          <span>Mở Chat hỗ trợ trực tiếp</span>
                        </Link>
                        <Link
                          href="/support"
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 bg-[var(--bg-primary)] px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:border-white/30 hover:text-white"
                        >
                          <span>Xem Trung tâm hỗ trợ</span>
                        </Link>
                      </div>
                    </div>
                  </div>
                )}

                {pendingManualDeposit && (
                  <div className="space-y-3 rounded-xl border border-amber-400/40 bg-amber-500/10 p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-amber-200">
                        Đơn nạp đang chờ chuyển khoản (
                        {pendingManualDeposit.amount.toLocaleString("vi-VN")} ₫)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDepositId(pendingManualDeposit.id);
                        }}
                        className="font-medium text-amber-100 underline hover:text-white"
                      >
                        Mở mã VietQR
                      </button>
                    </div>

                    <div className="rounded-lg border border-amber-400/30 bg-[var(--bg-primary)] p-3">
                      <p className="text-[11px] text-slate-400">
                        Mã chuyển khoản đã khóa trên hệ thống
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
                              `manual-note-banner-${pendingManualDeposit.id}`,
                              "Đã chép mã nội dung chuyển khoản!"
                            )
                          }
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-500/25 sm:min-h-9"
                        >
                          {copiedKey ===
                          `manual-note-banner-${pendingManualDeposit.id}` ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                              <span>Đã chép!</span>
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
                        Mã đơn nạp: {pendingManualDeposit.app_trans_id}
                      </span>
                      <button
                        type="button"
                        disabled={
                          cancellingDepositId === pendingManualDeposit.id
                        }
                        onClick={() =>
                          requestCancelPendingDeposit(pendingManualDeposit)
                        }
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-200 transition hover:bg-red-500/20 disabled:opacity-50"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        <span>
                          {cancellingDepositId === pendingManualDeposit.id
                            ? "Đang hủy..."
                            : "Hủy đơn chờ"}
                        </span>
                      </button>
                    </div>
                    {confirmCancelDepositId === pendingManualDeposit.id && (
                      <div
                        role="alert"
                        className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-100"
                      >
                        <p className="font-semibold text-rose-200">
                          Cảnh báo: Bạn đã bấm xác nhận chuyển khoản cho đơn này!
                        </p>
                        <p className="leading-relaxed text-rose-100/90">
                          Nếu tiền đã trừ khỏi ngân hàng mà bạn hủy đơn, khoản chuyển sẽ rơi vào hộp đối soát treo và không tự cộng ví. Chỉ xác nhận hủy nếu bạn chắc chắn chưa chuyển tiền.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmCancelDepositId(null)}
                            className="inline-flex min-h-9 items-center rounded-lg border border-white/20 bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:border-white/40"
                          >
                            Giữ đơn chờ đối soát
                          </button>
                          <button
                            type="button"
                            disabled={
                              cancellingDepositId === pendingManualDeposit.id
                            }
                            onClick={() =>
                              void handleCancelPendingDeposit(
                                pendingManualDeposit.id
                              )
                            }
                            className="inline-flex min-h-9 items-center rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
                          >
                            Xác nhận vẫn hủy đơn
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {!shouldHideManualDepositForm && (
                  <form
                    noValidate
                    onSubmit={handleCreateManualDeposit}
                    className="space-y-4"
                  >
                    <fieldset
                      disabled={!hasConfiguredBankFields}
                      className="space-y-4 disabled:opacity-60"
                    >
                      <div className="space-y-2">
                        <label
                          htmlFor="manual-deposit-amount"
                          className="block text-sm font-medium text-slate-200"
                        >
                          Số tiền muốn nạp vào Ví (VND)
                        </label>
                        <input
                          ref={manualAmountInputRef}
                          id="manual-deposit-amount"
                          type="text"
                          inputMode="numeric"
                          min={effectiveMinAmount}
                          max={effectiveMaxAmount}
                          step={10_000}
                          value={formatDigitsWithVnDots(amountInput)}
                          aria-invalid={Boolean(
                            (amountTouched || Boolean(liveAmountError)) &&
                              liveAmountError
                          )}
                          aria-describedby={
                            liveAmountError
                              ? "manual-deposit-amount-error"
                              : undefined
                          }
                          onChange={(e) => {
                            setAmountInput(sanitizeAmountDigits(e.target.value));
                            setAmountTouched(true);
                            if (formError) setFormError(null);
                          }}
                          className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3.5 py-2.5 font-mono text-base text-[var(--text-primary)] tabular-nums placeholder:text-slate-500 focus:border-[var(--accent-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)] disabled:cursor-not-allowed"
                        />
                        {liveAmountError ? (
                          <p
                            id="manual-deposit-amount-error"
                            role="alert"
                            className="text-xs font-medium text-red-300"
                          >
                            {liveAmountError}
                          </p>
                        ) : (
                          <p className="text-xs text-slate-400">
                            Hạn mức: {effectiveMinAmount.toLocaleString("vi-VN")} ₫ –{" "}
                            {effectiveMaxAmount.toLocaleString("vi-VN")} ₫ (mệnh giá chẵn 10k, 20k, 50k, 100k...)
                          </p>
                        )}
                      </div>

                      {presetOptions.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-xs font-medium text-slate-300">
                            Chọn nhanh mệnh giá chẵn
                          </p>
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            {presetOptions.map((preset) => {
                              const selected =
                                Number(sanitizeAmountDigits(amountInput)) ===
                                preset;
                              return (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() => {
                                    setAmountInput(String(preset));
                                    setAmountTouched(true);
                                    if (formError) setFormError(null);
                                  }}
                                  className={`min-h-11 rounded-xl border px-2.5 py-2 font-mono text-xs font-medium tabular-nums transition disabled:cursor-not-allowed ${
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
                    </fieldset>

                    <div className="rounded-xl border border-indigo-400/25 bg-indigo-500/[0.07] px-3.5 py-2.5 text-xs text-indigo-100">
                      <p className="font-semibold text-indigo-200">
                        {bankWebhookConfigured
                          ? "Quy trình nạp VietQR tự động 24/7"
                          : "Quy trình nạp VietQR 2 pha an toàn (Khóa mã trước — Báo duyệt sau)"}
                      </p>
                      <p className="mt-1 leading-relaxed text-indigo-100/80">
                        {bankWebhookConfigured ? (
                          <>
                            Nhấn nút bên dưới để hệ thống cấp{" "}
                            <strong className="text-white">
                              mã VietQR kèm mã HLM + 9 chữ số
                            </strong>
                            . Khi bạn chuyển đúng số tiền và nội dung, hệ thống tự động cộng ví trong vài giây.
                          </>
                        ) : (
                          <>
                            Bước 1: Nhấn tạo đơn để hệ thống khóa cứng{" "}
                            <strong className="text-white">
                              mã HLM + 9 chữ số
                            </strong>{" "}
                            và hiển thị mã VietQR. Bước 2: Sau khi quét QR chuyển khoản xong, nhấn{" "}
                            <strong className="text-white">
                              Tôi đã chuyển khoản — Gửi Admin duyệt
                            </strong>{" "}
                            ở khung bên cạnh.
                          </>
                        )}
                      </p>
                    </div>

                    {formError && (
                      <div
                        ref={formErrorRef}
                        role="alert"
                        aria-live="assertive"
                        className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200 sm:text-sm"
                      >
                        <AlertCircle
                          className="mt-0.5 h-4 w-4 shrink-0 text-red-400"
                          aria-hidden="true"
                        />
                        <span>{formError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      data-testid="create-vietqr-btn"
                      disabled={
                        submitting ||
                        !hasConfiguredBankFields ||
                        pendingCount >= MAX_PENDING_DEPOSITS_PER_USER ||
                        Boolean(liveAmountError)
                      }
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid,var(--accent-primary))] px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Đang khóa mã đối soát &amp; tạo VietQR...</span>
                        </>
                      ) : (
                        <>
                          <QrCode className="h-4 w-4" aria-hidden="true" />
                          <span>
                            Lấy mã VietQR thanh toán{" "}
                            {!liveAmountError
                              ? `${Number(sanitizeAmountDigits(amountInput)).toLocaleString("vi-VN")} ₫`
                              : ""}
                          </span>
                        </>
                      )}
                    </button>
                  </form>
                )}
              </div>
            </section>

            {/* Right column: Active DB-Locked Deposit Order Panel */}
            <section
              ref={detailPanelRef}
              className="vault-card min-w-0 rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)] p-4 sm:p-6 lg:col-span-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  {activeDeposit
                    ? activeDeposit.provider === "zalopay"
                      ? "Chi tiết giao dịch ZaloPay QR"
                      : "Mã VietQR & Mã đối soát của đơn nạp"
                    : "Khung nhận mã VietQR thanh toán"}
                </h2>
                {activeDeposit && (
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${getStatusBadgeClass(activeDeposit.status)}`}
                  >
                    {getDepositStatusLabel(activeDeposit, bankWebhookConfigured)}
                  </span>
                )}
              </div>

              <div className="mt-4">
                <TransferProgressStepper
                  mode="deposit"
                  currentStep={depositProgressStep}
                />
              </div>

              {!activeDeposit ? (
                <div className="flex min-h-[280px] flex-col items-center justify-center px-3 text-center">
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-[var(--bg-primary)]">
                    <QrCode
                      className="h-6 w-6 text-[var(--accent-text,var(--accent-primary))]"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="text-sm font-semibold text-slate-200">
                    {!hasConfiguredBankFields
                      ? "Kênh chuyển khoản VietQR đang được cập nhật"
                      : "Bấm “Lấy mã VietQR thanh toán” ở cột trái để hiện QR"}
                  </p>
                  <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-400">
                    {!hasConfiguredBankFields
                      ? "Thông tin tài khoản ngân hàng nhận tiền sẽ hiển thị tại đây ngay khi Admin bật lại kênh nạp VietQR. Vui lòng mở Chat hỗ trợ nếu bạn cần nạp số dư gấp."
                      : "Mã VietQR chỉ hiển thị sau khi hệ thống lưu mã HLM + 9 chữ số vào cơ sở dữ liệu — giúp bạn chuyển sang App Ngân hàng trên điện thoại không bao giờ bị mất hoặc lệch mã đối soát."}
                  </p>
                  {!hasConfiguredBankFields && (
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      <Link
                        href="/tickets"
                        className="inline-flex min-h-11 items-center rounded-xl border border-amber-400/35 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/25"
                      >
                        Mở Chat hỗ trợ trực tiếp
                      </Link>
                      <Link
                        href="/support"
                        className="inline-flex min-h-11 items-center rounded-xl border border-white/15 bg-[var(--bg-primary)] px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:text-white"
                      >
                        Xem Trung tâm hỗ trợ
                      </Link>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5 text-xs">
                    <div className="min-w-0">
                      <p className="text-slate-400">
                        Mã đơn nạp ·{" "}
                        {getProviderLabel(
                          activeDeposit.provider,
                          bankWebhookConfigured
                        )}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2">
                        <p
                          data-testid="active-deposit-order-code"
                          className="break-all font-mono font-semibold text-[var(--text-primary)]"
                        >
                          {activeDeposit.app_trans_id}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            void copyValue(
                              activeDeposit.app_trans_id,
                              `detail-order-code-${activeDeposit.id}`
                            )
                          }
                          className="inline-flex min-h-8 items-center gap-1 rounded-md border border-white/10 bg-[var(--bg-secondary)] px-2 py-0.5 text-[10px] font-medium text-slate-300 hover:border-white/25"
                        >
                          {copiedKey ===
                          `detail-order-code-${activeDeposit.id}` ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-400" />
                              <span>Đã chép</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copy mã đơn</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-slate-400">Số tiền</p>
                      <p className="mt-0.5 font-mono text-sm font-bold text-[var(--accent-text,var(--accent-primary))] tabular-nums">
                        {activeDeposit.amount.toLocaleString("vi-VN")} ₫
                      </p>
                    </div>
                  </div>

                  {activeDeposit.status === "pending" &&
                    activeDeposit.provider === "zalopay" && (
                      <>
                        <div className="flex items-center justify-between rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="h-4 w-4 text-amber-400" />
                            <span>Hiệu lực cổng ZaloPay còn lại</span>
                          </span>
                          <DepositExpiryCountdown
                            expiresAt={activeDeposit.expires_at}
                            serverNowMs={serverNowMs}
                          />
                        </div>

                        <div className="space-y-3 rounded-xl border border-cyan-500/30 bg-[var(--bg-primary)] p-4 text-xs">
                          <p className="font-semibold text-cyan-200">
                            ZaloPay QR / Cổng thanh toán tự động
                          </p>
                          <p className="leading-relaxed text-slate-300">
                            Giao dịch này thuộc cổng ZaloPay tự động (không chuyển khoản vào số tài khoản VietQR ngân hàng và không dùng mã HLM). Hãy mở trang thanh toán ZaloPay bên dưới hoặc hủy để tạo mã VietQR mới.
                          </p>
                          {isSafeHttpsExternalUrl(activeDeposit.order_url) && (
                            <a
                              href={activeDeposit.order_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              referrerPolicy="no-referrer"
                              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:brightness-110"
                            >
                              <span>Mở cổng thanh toán ZaloPay</span>
                              <ExternalLink className="h-4 w-4" aria-hidden="true" />
                            </a>
                          )}
                        </div>

                        <div className="space-y-2.5">
                          <div className="flex flex-wrap gap-2.5">
                            <button
                              type="button"
                              disabled={checkingStatus}
                              onClick={() =>
                                void pollDepositStatus(activeDeposit.id, true)
                              }
                              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                            >
                              <RefreshCw
                                className={`h-4 w-4 ${checkingStatus ? "animate-spin" : ""}`}
                              />
                              <span>Kiểm tra trạng thái ngay</span>
                            </button>

                            <button
                              type="button"
                              disabled={cancellingDepositId === activeDeposit.id}
                              onClick={() =>
                                requestCancelPendingDeposit(activeDeposit)
                              }
                              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs font-medium text-red-200 transition hover:bg-red-500/20 disabled:opacity-50"
                            >
                              {cancellingDepositId === activeDeposit.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Ban className="h-4 w-4" />
                              )}
                              <span>
                                {cancellingDepositId === activeDeposit.id
                                  ? "Đang hủy..."
                                  : "Hủy đơn chờ"}
                              </span>
                            </button>
                          </div>
                        </div>
                      </>
                    )}

                  {activeDeposit.status === "pending" &&
                    activeDeposit.provider !== "zalopay" && (
                    <>
                      <div className="flex items-center justify-between rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="h-4 w-4 text-amber-400" />
                          <span>Hiệu lực đơn nạp còn lại</span>
                        </span>
                        <DepositExpiryCountdown
                          expiresAt={activeDeposit.expires_at}
                          serverNowMs={serverNowMs}
                        />
                      </div>

                      {activeManualQrSrc && (
                        <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-white/10 bg-[var(--bg-primary)] p-4">
                          <div className="rounded-xl bg-white p-2.5 shadow-md">
                            <Image
                              src={activeManualQrSrc}
                              alt={`Mã VietQR đơn ${activeDeposit.app_trans_id}`}
                              width={216}
                              height={216}
                              unoptimized
                              onError={() => {
                                if (
                                  isDynamicActiveVietQr &&
                                  activeManualVietQrUrl
                                ) {
                                  setFailedVietQrUrl(activeManualVietQrUrl);
                                }
                              }}
                              className="h-52 w-52 object-contain"
                            />
                          </div>
                          <p className="text-center text-[11px] font-medium text-emerald-300">
                            {isDynamicActiveVietQr
                              ? `Mã VietQR đã gắn sẵn ${activeDeposit.amount.toLocaleString("vi-VN")} ₫ & mã ${activeDepositTransferCode}`
                              : "Quét mã QR ngân hàng và nhập đúng số tiền & nội dung chuyển khoản bên dưới"}
                          </p>
                          <button
                            type="button"
                            data-testid="download-vietqr-png-btn"
                            disabled={downloadingPngCard}
                            onClick={() =>
                              void handleDownloadVietQrPngCard(
                                activeDeposit,
                                activeManualQrSrc,
                                activeDepositTransferCode ??
                                  activeDeposit.app_trans_id
                              )
                            }
                            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50"
                          >
                            {downloadingPngCard ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>
                              {downloadingPngCard
                                ? "Đang tạo thẻ ảnh QR..."
                                : "Tải thẻ ảnh QR (.PNG) — Quét từ Thư viện"}
                            </span>
                          </button>
                        </div>
                      )}

                      <div className="vault-surface space-y-3 rounded-xl border border-amber-400/40 bg-[var(--bg-primary)] p-4">
                        {(resolvedBankInfo.bank_name.trim() ||
                          cleanBankAccountNumber) && (
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5 text-xs">
                            <div className="min-w-0">
                              <span className="block text-[11px] text-zinc-400">
                                Số tài khoản nhận
                              </span>
                              <span className="mt-0.5 block font-mono text-sm font-bold text-zinc-100">
                                {resolvedBankInfo.bank_name ||
                                  detectedVietQrBankId}
                                {cleanBankAccountNumber
                                  ? ` · ${resolvedBankInfo.account_number.trim()}`
                                  : ""}
                              </span>
                            </div>
                            {cleanBankAccountNumber && (
                              <button
                                type="button"
                                aria-label="Sao chép số tài khoản ngân hàng"
                                onClick={() =>
                                  void copyValue(
                                    cleanBankAccountNumber,
                                    `detail-account-${activeDeposit.id}`,
                                    `Đã chép số TK ${cleanBankAccountNumber}!`
                                  )
                                }
                                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-white/12 bg-[var(--bg-secondary)] px-3 py-1.5 text-[11px] font-semibold text-zinc-200 transition hover:border-white/25 hover:text-white sm:min-h-10"
                              >
                                <TactileCopyIcon
                                  copied={
                                    copiedKey ===
                                    `detail-account-${activeDeposit.id}`
                                  }
                                  idleIcon={
                                    <Copy
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  }
                                  copiedIcon={
                                    <Check
                                      className="h-3.5 w-3.5 text-emerald-400"
                                      aria-hidden="true"
                                    />
                                  }
                                />
                                <span>
                                  {copiedKey ===
                                  `detail-account-${activeDeposit.id}`
                                    ? "Đã chép!"
                                    : "Copy số TK"}
                                </span>
                              </button>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
                          <div className="min-w-0">
                            <span className="block text-[11px] text-zinc-400">
                              Số tiền chuyển chính xác
                            </span>
                            <span className="mt-0.5 block font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
                              {activeDeposit.amount.toLocaleString("vi-VN")} ₫
                            </span>
                          </div>
                          <button
                            type="button"
                            aria-label="Sao chép số tiền chuyển khoản"
                            onClick={() =>
                              void copyValue(
                                String(activeDeposit.amount),
                                `detail-amount-${activeDeposit.id}`,
                                `Đã chép số tiền ${activeDeposit.amount.toLocaleString("vi-VN")} ₫!`
                              )
                            }
                            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-white/12 bg-[var(--bg-secondary)] px-3 py-1.5 text-[11px] font-semibold text-zinc-200 transition hover:border-white/25 hover:text-white sm:min-h-10"
                          >
                            <TactileCopyIcon
                              copied={
                                copiedKey ===
                                `detail-amount-${activeDeposit.id}`
                              }
                              idleIcon={
                                <Copy
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              }
                              copiedIcon={
                                <Check
                                  className="h-3.5 w-3.5 text-emerald-400"
                                  aria-hidden="true"
                                />
                              }
                            />
                            <span>
                              {copiedKey === `detail-amount-${activeDeposit.id}`
                                ? "Đã chép!"
                                : "Copy số tiền"}
                            </span>
                          </button>
                        </div>

                        <div className="space-y-1.5">
                          <p className="text-xs font-medium text-amber-200">
                            Nội dung chuyển khoản bắt buộc (mã HLM + 9 chữ số)
                          </p>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-lg font-bold tracking-wider text-amber-300">
                              {activeDepositTransferCode}
                            </span>
                            <button
                              type="button"
                              aria-label="Sao chép nội dung chuyển khoản"
                              onClick={() =>
                                void copyValue(
                                  activeDepositTransferCode ??
                                    activeDeposit.app_trans_id,
                                  `detail-transfer-${activeDeposit.id}`,
                                  `Đã chép mã nội dung ${activeDepositTransferCode ?? activeDeposit.app_trans_id}!`
                                )
                              }
                              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-1.5 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/25 sm:min-h-10"
                            >
                              <TactileCopyIcon
                                copied={
                                  copiedKey ===
                                  `detail-transfer-${activeDeposit.id}`
                                }
                                idleIcon={
                                  <Copy
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                }
                                copiedIcon={
                                  <Check
                                    className="h-3.5 w-3.5 text-emerald-400"
                                    aria-hidden="true"
                                  />
                                }
                              />
                              <span>
                                {copiedKey ===
                                `detail-transfer-${activeDeposit.id}`
                                  ? "Đã chép!"
                                  : "Copy nội dung"}
                              </span>
                            </button>
                          </div>
                        </div>
                        <p className="text-[11px] text-zinc-400">
                          Giữ nguyên chính xác mã nội dung trên khi chuyển khoản để
                          hệ thống đối soát đúng đơn nạp ví của bạn.
                        </p>
                      </div>

                      {activeDeposit.user_confirmed_at && (
                        <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                          <CheckCircle2
                            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                            aria-hidden="true"
                          />
                          <span>
                            Đã gửi thông báo xác nhận chuyển khoản lúc{" "}
                            {formatVnShortDateTime(
                              activeDeposit.user_confirmed_at
                            )}
                            . Hệ thống sẽ tự động báo tại Chuông ngay khi tiền được cộng.
                          </span>
                        </div>
                      )}

                      <div className="space-y-2.5">
                        {!activeDeposit.user_confirmed_at ? (
                          <button
                            type="button"
                            data-testid="confirm-transferred-btn"
                            disabled={confirmingTransferred}
                            onClick={() =>
                              void handleConfirmTransferred(activeDeposit.id)
                            }
                            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:brightness-110 disabled:opacity-50"
                          >
                            {confirmingTransferred ? (
                              <>
                                <Loader2 className="h-4 w-4 animate-spin" />
                                <span>Đang gửi xác nhận tới Admin...</span>
                              </>
                            ) : (
                              <>
                                <Send className="h-4 w-4" aria-hidden="true" />
                                <span>
                                  Tôi đã chuyển khoản — Gửi Admin duyệt
                                </span>
                              </>
                            )}
                          </button>
                        ) : null}

                        <div className="flex flex-wrap gap-2.5">
                          <button
                            type="button"
                            disabled={checkingStatus}
                            onClick={() =>
                              void pollDepositStatus(activeDeposit.id, true)
                            }
                            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`h-4 w-4 ${checkingStatus ? "animate-spin" : ""}`}
                            />
                            <span>Kiểm tra trạng thái ngay</span>
                          </button>

                          <button
                            type="button"
                            disabled={cancellingDepositId === activeDeposit.id}
                            onClick={() =>
                              requestCancelPendingDeposit(activeDeposit)
                            }
                            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs font-medium text-red-200 transition hover:bg-red-500/20 disabled:opacity-50"
                          >
                            {cancellingDepositId === activeDeposit.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Ban className="h-4 w-4" />
                            )}
                            <span>
                              {cancellingDepositId === activeDeposit.id
                                ? "Đang hủy..."
                                : "Hủy đơn chờ"}
                            </span>
                          </button>
                        </div>

                        {confirmCancelDepositId === activeDeposit.id && (
                          <div
                            role="alert"
                            className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-100"
                          >
                            <p className="font-semibold text-rose-200">
                              Cảnh báo: Bạn đã bấm xác nhận chuyển khoản cho đơn này!
                            </p>
                            <p className="leading-relaxed text-rose-100/90">
                              Nếu bạn đã chuyển tiền mà hủy đơn lúc này, giao dịch ngân hàng về sau sẽ rơi vào hộp đối soát treo và không tự cộng ví. Bạn chắc chắn chưa chuyển khoản?
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmCancelDepositId(null)}
                                className="inline-flex min-h-9 items-center rounded-lg border border-white/20 bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:border-white/40"
                              >
                                Giữ đơn chờ đối soát
                              </button>
                              <button
                                type="button"
                                disabled={
                                  cancellingDepositId === activeDeposit.id
                                }
                                onClick={() =>
                                  void handleCancelPendingDeposit(
                                    activeDeposit.id
                                  )
                                }
                                className="inline-flex min-h-9 items-center rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
                              >
                                Xác nhận vẫn hủy đơn
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {bankWebhookConfigured && (
                        <p className="text-center text-xs text-emerald-300/90">
                          Đối soát ngân hàng tự động đang bật: tiền thường vào ví sau vài giây khi chuyển đúng số tiền &amp; mã nội dung.
                        </p>
                      )}
                    </>
                  )}

                  {activeDeposit.status === "paid" && (
                    <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200">
                      <p>
                        {activeDeposit.provider === "zalopay"
                          ? "Đơn nạp ZaloPay QR đã được đối soát tự động và cộng vào ví thành công."
                          : bankWebhookConfigured
                            ? "Đơn nạp VietQR đã được đối soát tự động và cộng vào ví thành công."
                            : "Đơn nạp VietQR đã được Admin duyệt và cộng vào ví thành công."}
                      </p>
                      {activeDeposit.transfer_note && (
                        <p className="font-mono text-xs text-emerald-300/90">
                          Nội dung CK: {activeDeposit.transfer_note}
                        </p>
                      )}
                      {(activeDeposit.fulfilled_order_id ||
                        activeDeposit.fulfilled_batch_code) && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-400/40 bg-black/30 p-3 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                            <PackageCheck className="h-4 w-4 text-emerald-400" />
                            <span>
                              Đơn hàng chờ của bạn đã được tự động thanh toán!
                            </span>
                          </span>
                          <Link
                            href={
                              resolveFulfilledOrderHref(activeDeposit) ??
                              "/orders"
                            }
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 font-bold text-slate-950 hover:brightness-110"
                          >
                            <span>Nhận sản phẩm ngay</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      )}
                    </div>
                  )}

                  {activeDeposit.status !== "pending" &&
                    activeDeposit.status !== "paid" && (
                      <div
                        role="alert"
                        className={`rounded-xl border p-4 text-sm ${
                          activeDeposit.status === "failed" ||
                          activeDeposit.status === "cancelled"
                            ? "border-rose-500/35 bg-rose-500/10 text-rose-100"
                            : "border-white/10 bg-[var(--bg-primary)] text-slate-300"
                        }`}
                      >
                        <p className="font-semibold">
                          Trạng thái:{" "}
                          {getDepositStatusLabel(
                            activeDeposit,
                            bankWebhookConfigured
                          )}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed">
                          {activeDeposit.error_note
                            ? `Lý do / Ghi chú từ Admin: ${activeDeposit.error_note}`
                            : "Đơn nạp này không được cộng tiền vào ví."}
                        </p>
                      </div>
                    )}
                </div>
              )}
            </section>
          </div>

          {/* Recent Deposits History */}
          <section className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5 sm:p-6">
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Đơn nạp ví gần đây
            </h2>

            {deposits.length === 0 ? (
              <p className="mt-4 text-sm text-slate-400">
                Bạn chưa có đơn nạp ví nào.
              </p>
            ) : (
              <>
                <div className="mt-4 space-y-3 md:hidden">
                  {deposits.map((dep) => {
                    const displayCode = dep.transfer_note || dep.app_trans_id;
                    return (
                      <div
                        key={dep.id}
                        className="space-y-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-2 py-0.5 text-[11px] font-medium text-slate-300">
                            {getProviderLabel(
                              dep.provider,
                              bankWebhookConfigured
                            )}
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
                                Mã đơn: {dep.app_trans_id}
                              </p>
                            )}
                        </div>

                        <div className="flex items-center justify-between text-slate-400">
                          <span className="font-mono text-sm font-semibold text-[var(--accent-text,var(--accent-primary))] tabular-nums">
                            {dep.amount.toLocaleString("vi-VN")} ₫
                          </span>
                          <span>{formatVnShortDateTime(dep.created_at)}</span>
                        </div>

                        {dep.error_note ? (
                          <p
                            className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
                              dep.status === "failed" ||
                              dep.status === "cancelled"
                                ? "border-rose-500/30 bg-rose-500/10 text-rose-200"
                                : "border-white/10 bg-[var(--bg-secondary)] text-slate-300"
                            }`}
                          >
                            Lý do / Ghi chú: {dep.error_note}
                          </p>
                        ) : resolveFulfilledOrderHref(dep) ? (
                          <Link
                            href={resolveFulfilledOrderHref(dep)!}
                            className="inline-flex items-center gap-1 font-semibold text-emerald-300 hover:underline"
                          >
                            <span>
                              {dep.fulfilled_batch_code
                                ? `Đã tự mua giỏ (${dep.fulfilled_batch_code}) →`
                                : "Đã tự mua đơn →"}
                            </span>
                          </Link>
                        ) : null}

                        {dep.status === "pending" && (
                          <div className="space-y-2 pt-1">
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveDepositId(dep.id);
                                }}
                                className="min-h-10 rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15 py-1.5 text-center font-medium text-[var(--text-primary)]"
                              >
                                Xem QR &amp; Mã CK
                              </button>
                              <button
                                type="button"
                                disabled={cancellingDepositId === dep.id}
                                onClick={() => requestCancelPendingDeposit(dep)}
                                className="min-h-10 rounded-xl border border-red-500/30 bg-red-500/10 py-1.5 text-center font-medium text-red-200 disabled:opacity-50"
                              >
                                {cancellingDepositId === dep.id
                                  ? "Đang hủy..."
                                  : "Hủy đơn"}
                              </button>
                            </div>
                            {confirmCancelDepositId === dep.id && (
                              <div
                                role="alert"
                                className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-500/15 p-2.5 text-[11px] text-rose-100"
                              >
                                <p className="font-semibold text-rose-200">
                                  Bạn đã báo chuyển khoản! Hủy đơn sẽ làm tiền về sau rơi vào đối soát treo.
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmCancelDepositId(null)
                                    }
                                    className="min-h-9 rounded-lg border border-white/20 bg-[var(--bg-primary)] px-2.5 py-1 font-semibold text-white"
                                  >
                                    Giữ đơn
                                  </button>
                                  <button
                                    type="button"
                                    disabled={cancellingDepositId === dep.id}
                                    onClick={() =>
                                      void handleCancelPendingDeposit(dep.id)
                                    }
                                    className="min-h-9 rounded-lg bg-rose-500 px-2.5 py-1 font-bold text-white disabled:opacity-50"
                                  >
                                    Xác nhận vẫn hủy
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="mt-4 hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-white/10 text-xs uppercase text-zinc-400">
                        <th scope="col" className="py-2.5 pr-4 font-medium">
                          Kênh nạp
                        </th>
                        <th scope="col" className="py-2.5 pr-4 font-medium">
                          Mã chuyển khoản / Mã đơn
                        </th>
                        <th scope="col" className="py-2.5 pr-4 font-medium">
                          Số tiền
                        </th>
                        <th scope="col" className="py-2.5 pr-4 font-medium">
                          Trạng thái
                        </th>
                        <th scope="col" className="py-2.5 pr-4 font-medium">
                          Ghi chú / Phản hồi
                        </th>
                        <th scope="col" className="py-2.5 pr-4 font-medium">
                          Thời gian
                        </th>
                        <th scope="col" className="py-2.5 text-right font-medium">
                          Thao tác
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {deposits.map((dep) => (
                        <tr key={dep.id} className="text-slate-200">
                          <td className="py-3 pr-4 text-xs font-medium text-slate-300">
                            {getProviderLabel(
                              dep.provider,
                              bankWebhookConfigured
                            )}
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
                          <td className="py-3 pr-4 font-mono font-semibold text-[var(--accent-text,var(--accent-primary))] tabular-nums">
                            <span>{dep.amount.toLocaleString("vi-VN")} ₫</span>
                            {typeof dep.requested_amount === "number" &&
                              dep.requested_amount !== dep.amount && (
                                <span className="block text-[10px] font-normal text-amber-300">
                                  (Yêu cầu{" "}
                                  {dep.requested_amount.toLocaleString("vi-VN")}{" "}
                                  ₫)
                                </span>
                              )}
                          </td>
                          <td className="py-3 pr-4">
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${getStatusBadgeClass(dep.status)}`}
                            >
                              {getDepositStatusLabel(
                                dep,
                                bankWebhookConfigured
                              )}
                            </span>
                          </td>
                          <td className="max-w-xs py-3 pr-4 text-xs text-slate-300">
                            {dep.error_note ? (
                              <span
                                className={
                                  dep.status === "failed" ||
                                  dep.status === "cancelled"
                                    ? "font-medium text-rose-300"
                                    : undefined
                                }
                              >
                                {dep.error_note}
                              </span>
                            ) : resolveFulfilledOrderHref(dep) ? (
                              <Link
                                href={resolveFulfilledOrderHref(dep)!}
                                className="font-semibold text-emerald-300 hover:underline"
                              >
                                {dep.fulfilled_batch_code
                                  ? `Đã tự mua giỏ (${dep.fulfilled_batch_code}) →`
                                  : "Đã tự mua đơn →"}
                              </Link>
                            ) : dep.user_note ? (
                              <span className="text-slate-400">
                                {dep.user_note}
                              </span>
                            ) : (
                              <span className="text-zinc-400">—</span>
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
                                  setActiveDepositId(dep.id);
                                }}
                                className="min-h-9 rounded-lg border border-white/10 bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-[var(--accent-primary)]/50"
                              >
                                {dep.status === "pending"
                                  ? dep.provider === "zalopay"
                                    ? "Mở ZaloPay"
                                    : "Mở QR & Mã CK"
                                  : "Chi tiết"}
                              </button>
                              {dep.status === "pending" &&
                                (confirmCancelDepositId === dep.id ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmCancelDepositId(null)
                                      }
                                      className="min-h-9 rounded-lg border border-white/20 bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs font-semibold text-white"
                                    >
                                      Giữ đơn
                                    </button>
                                    <button
                                      type="button"
                                      disabled={cancellingDepositId === dep.id}
                                      onClick={() =>
                                        void handleCancelPendingDeposit(dep.id)
                                      }
                                      className="min-h-9 rounded-lg bg-rose-500 px-2.5 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
                                    >
                                      Xác nhận vẫn hủy
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={cancellingDepositId === dep.id}
                                    onClick={() =>
                                      requestCancelPendingDeposit(dep)
                                    }
                                    className="min-h-9 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-200 transition hover:bg-red-500/20 disabled:opacity-50"
                                  >
                                    {cancellingDepositId === dep.id
                                      ? "Đang hủy..."
                                      : "Hủy đơn"}
                                  </button>
                                ))}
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
        </>
      )}
    </div>
  );
}

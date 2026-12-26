"use client";

import {
  AlertCircle,
  ArrowRight,
  Ban,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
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
import { ScratchCardDepositSection } from "@/components/member/ScratchCardDepositSection";
import { TactileCopyIcon } from "@/components/motion/MotionPrimitives";
import { dispatchToast } from "@/components/shared/ToastProvider";
import { TransferProgressStepper } from "@/components/shared/TransferProgressStepper";
import { downloadVietQrReceiptPng } from "@/components/store/vietqr-receipt-card";
import {
  buildEffectiveTransferMemo,
  buildShopQrImageUrls,
  resolveEffectiveBankAccount,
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
  DEPOSIT_STEP_VND,
  MAX_PENDING_DEPOSITS_PER_USER,
  type ScratchCardRatesMap,
} from "@/lib/constants/payment";
import {
  WALLET_BALANCE_SYNC_EVENT,
  broadcastWalletBalanceSync as emitStoreWalletSync,
  subscribeWalletBalanceSync,
} from "@/lib/events/store-sync";
import type { BankInfoSettings } from "@/lib/validation/settings";

export interface DepositClientProps {
  initialBalance: number;
  initialBonusBalance?: number;
  minAmount: number;
  maxAmount: number;
  bankWebhookConfigured?: boolean;
  bankInfo?: BankInfoSettings;
  storeName?: string;
  serverNowMs?: number;
  initialDeposits: Deposit[];
  initialWithdrawals?: WithdrawalRequest[];
  withdrawalsEnabled?: boolean;
  initialWalletSection?: "deposit" | "card" | "withdraw";
  initialRequestedAmount?: number;
  requestedAmountRoundedFrom?: number;
  shortfallAmount?: number;
  returnToHref?: string;
  hasRecoveryPin?: boolean;
  scratchCardRates?: ScratchCardRatesMap;
  scratchCardPenaltyPercent?: number;
  cardGatewayAutoEnabled?: boolean;
}

const PRESET_AMOUNTS = [
  20_000,
  50_000,
  100_000,
  200_000,
  500_000,
  1_000_000,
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
const DEPOSIT_FAST_POLL_INTERVAL_MS = 3_000;
const DEPOSIT_FAST_POLL_WINDOW_MS = 45_000;
const DEPOSIT_AUTO_SEPAY_POLL_INTERVAL_MS = 3_500;
const DEPOSIT_POLL_INTERVAL_MS = 15_000;
export { WALLET_BALANCE_SYNC_EVENT };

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
  emitStoreWalletSync({
    balance: nextBalance,
    ...(typeof nextBonusBalance === "number"
      ? { bonusBalance: nextBonusBalance }
      : {}),
  });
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
  if (provider === "scratch_card") {
    return "Thẻ cào (75%)";
  }
  if (provider === "manual_bank") {
    return bankWebhookConfigured
      ? "VietQR Ngân hàng (Tự động)"
      : "VietQR Ngân hàng";
  }
  return "Chuyển khoản QR";
}

function getDepositStatusLabel(
  dep: Deposit,
  bankWebhookConfigured = false
): string {
  if (dep.provider === "scratch_card" && dep.status === "pending") {
    return "Chờ Admin duyệt";
  }
  if (dep.provider === "manual_bank" && dep.status === "pending") {
    if (dep.user_confirmed_at) {
      return bankWebhookConfigured ? "Đang kiểm tra chuyển khoản" : "Chờ Admin duyệt";
    }
    return bankWebhookConfigured ? "Chờ quét VietQR" : "Chờ chuyển khoản";
  }
  return DEPOSIT_STATUS_LABELS[dep.status];
}

function getStatusBadgeClass(status: DepositStatus): string {
  switch (status) {
    case "paid":
      return "border-emerald-200 bg-emerald-500/15 text-emerald-700";
    case "pending":
      return "border-amber-200 bg-amber-500/15 text-amber-800";
    case "expired":
      return "border-slate-500/30 bg-slate-500/15 text-slate-600";
    case "failed":
    case "cancelled":
      return "border-rose-200 bg-red-500/15 text-rose-700";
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
  deps: Deposit[]
): string {
  const depSig = deps
    .map(
      (d) =>
        `${d.id}:${d.status}:${d.user_confirmed_at ?? ""}:${d.fulfilled_order_id ?? ""}:${d.fulfilled_batch_code ?? ""}:${d.error_note ?? ""}`
    )
    .join(",");
  return `${bal}|${bonus}|${depSig}`;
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
    const expiryMs = expiresAt ? Date.parse(expiresAt) : Number.NaN;

    const init = window.setTimeout(() => setNowMs(readSyncedNow()), 0);
    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      const current = readSyncedNow();
      setNowMs(current);
      if (Number.isFinite(expiryMs) && current >= expiryMs) {
        window.clearInterval(timer);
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
  storeName = "Shop ZeroxHL",
  serverNowMs,
  initialDeposits,
  initialWalletSection = "deposit",
  initialRequestedAmount,
  requestedAmountRoundedFrom,
  shortfallAmount,
  returnToHref,
  scratchCardRates,
  scratchCardPenaltyPercent,
  cardGatewayAutoEnabled = false,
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
    DEPOSIT_STEP_VND,
    Math.ceil(minAmount / DEPOSIT_STEP_VND) * DEPOSIT_STEP_VND
  );
  const effectiveMaxAmount = Math.max(
    effectiveMinAmount,
    Math.floor(maxAmount / DEPOSIT_STEP_VND) * DEPOSIT_STEP_VND
  );

  const [walletTab, setWalletTab] = useState<"deposit" | "card">(
    initialWalletSection === "card" ? "card" : "deposit"
  );
  const prevWalletSectionRef = useRef(initialWalletSection);
  useEffect(() => {
    if (prevWalletSectionRef.current !== initialWalletSection) {
      prevWalletSectionRef.current = initialWalletSection;
      setWalletTab(initialWalletSection === "card" ? "card" : "deposit");
    }
  }, [initialWalletSection]);
  const [balance, setBalance] = useState(initialBalance);
  const [bonusBalance, setBonusBalance] = useState(initialBonusBalance);
  const [deposits, setDeposits] = useState<Deposit[]>(initialDeposits);

  // Sync local state when server props refresh via router.refresh()
  const prevServerSigRef = useRef(
    buildDepositServerSyncSignature(
      initialBalance,
      initialBonusBalance,
      initialDeposits
    )
  );
  useEffect(() => {
    const nextSig = buildDepositServerSyncSignature(
      initialBalance,
      initialBonusBalance,
      initialDeposits
    );
    if (prevServerSigRef.current !== nextSig) {
      prevServerSigRef.current = nextSig;
      setBalance(initialBalance);
      setBonusBalance(initialBonusBalance);
      setDeposits(initialDeposits);
    }
  }, [initialBalance, initialBonusBalance, initialDeposits]);

  const [amountInput, setAmountInput] = useState<string>(() => {
    if (
      typeof initialRequestedAmount === "number" &&
      Number.isFinite(initialRequestedAmount) &&
      initialRequestedAmount > 0
    ) {
      const rounded =
        Math.ceil(initialRequestedAmount / DEPOSIT_STEP_VND) * DEPOSIT_STEP_VND;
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

  // Sync wallet balance across Header, Sidebar, Deposit, Cart & other open tabs in <16ms
  useEffect(() => {
    return subscribeWalletBalanceSync((detail) => {
      if (typeof detail.balance === "number") {
        setBalance(detail.balance);
      }
      if (typeof detail.bonusBalance === "number") {
        setBonusBalance(detail.bonusBalance);
      }
    });
  }, []);

  const hasPendingDeposits = useMemo(
    () => deposits.some((d) => d.status === "pending"),
    [deposits]
  );

  // Periodic server-offset clock snapshot (15s cadence ONLY while a pending deposit exists & tab is visible)
  useEffect(() => {
    clockOffsetRef.current =
      typeof serverNowMs === "number" && Number.isFinite(serverNowMs)
        ? serverNowMs - Date.now()
        : 0;
    const syncClock = () => setClientClockNowMs(Date.now() + clockOffsetRef.current);
    const init = window.setTimeout(syncClock, 0);
    if (!hasPendingDeposits) {
      return () => {
        window.clearTimeout(init);
      };
    }
    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      syncClock();
    }, 15_000);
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
  }, [serverNowMs, hasPendingDeposits]);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{
    type: "success" | "info" | "error";
    text: string;
  } | null>(null);

  const [activeDepositId, setActiveDepositId] = useState<string | null>(() => {
    const initialRefNow = resolveInitialDepositReferenceNowMs(serverNowMs);
    return (
      initialDeposits.find(
        (d) =>
          d.provider === "manual_bank" &&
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
    () =>
      deposits.find(
        (d) => d.id === activeDepositId && d.provider === "manual_bank"
      ) ?? null,
    [deposits, activeDepositId]
  );

  const effectiveShortfallAmount =
    typeof shortfallAmount === "number" &&
    Number.isFinite(shortfallAmount) &&
    shortfallAmount > 0
      ? Math.ceil(shortfallAmount)
      : null;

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
        const query = manual
          ? `/api/payments/deposit-status?depositId=${encodeURIComponent(depositId)}&reconcile=1`
          : `/api/payments/deposit-status?depositId=${encodeURIComponent(depositId)}`;
        const response = await fetch(query, {
          method: "GET",
          cache: "no-store",
        });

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
          reconciled?: boolean;
          reconcileMessage?: string | null;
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
              text:
                payload.reconcileMessage ||
                "Chưa ghi nhận biến động khớp mã đối soát lúc này. Nếu bạn vừa chuyển khoản, hãy chờ 15 giây rồi kiểm tra lại hoặc bấm Báo Admin duyệt.",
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

  // Adaptive live polling for pending VietQR deposits only, with single-flight guard, backoff & expiry stop
  const activeDepositIdForPoll = activeDeposit?.id ?? null;
  const activeDepositStatusForPoll = activeDeposit?.status ?? null;
  const activeDepositProviderForPoll = activeDeposit?.provider ?? null;
  const activeDepositExpiresAtForPoll = activeDeposit?.expires_at ?? null;
  const lastFocusSyncAtRef = useRef<number>(0);

  useEffect(() => {
    if (
      !activeDepositIdForPoll ||
      activeDepositStatusForPoll !== "pending" ||
      activeDepositProviderForPoll !== "manual_bank"
    ) {
      return;
    }

    let cancelled = false;
    let inFlight = false;
    let pollTimeout: number | null = null;
    const pollStartedAt = Date.now();
    const MAX_POLL_WINDOW_MS = 20 * 60 * 1000;
    const expiresAtMs = activeDepositExpiresAtForPoll
      ? Date.parse(activeDepositExpiresAtForPoll)
      : Number.NaN;

    const clearPollTimeout = () => {
      if (pollTimeout !== null) {
        window.clearTimeout(pollTimeout);
        pollTimeout = null;
      }
    };

    const isBeyondPollingWindow = () => {
      const now = Date.now();
      if (now - pollStartedAt > MAX_POLL_WINDOW_MS) return true;
      if (Number.isFinite(expiresAtMs) && now > expiresAtMs + 60_000) return true;
      return false;
    };

    const computeNextDelay = () => {
      const now = Date.now();
      if (now < fastPollUntilRef.current) {
        return DEPOSIT_FAST_POLL_INTERVAL_MS;
      }
      if (!bankWebhookConfigured) {
        return DEPOSIT_POLL_INTERVAL_MS;
      }
      const elapsed = now - pollStartedAt;
      if (elapsed < 60_000) return DEPOSIT_AUTO_SEPAY_POLL_INTERVAL_MS;
      if (elapsed < 180_000) return 7_000;
      return DEPOSIT_POLL_INTERVAL_MS;
    };

    const scheduleNextPoll = () => {
      if (cancelled || isBeyondPollingWindow()) return;
      clearPollTimeout();
      pollTimeout = window.setTimeout(async () => {
        pollTimeout = null;
        if (cancelled || isBeyondPollingWindow()) return;
        if (!inFlight && (typeof document === "undefined" || !document.hidden)) {
          inFlight = true;
          try {
            await pollDepositStatus(activeDepositIdForPoll, false);
          } finally {
            inFlight = false;
          }
        }
        scheduleNextPoll();
      }, computeNextDelay());
    };

    scheduleNextPoll();

    const triggerImmediateReturnSync = () => {
      if (cancelled || inFlight || isBeyondPollingWindow()) return;
      if (typeof document !== "undefined" && document.hidden) return;
      const now = Date.now();
      if (now - lastFocusSyncAtRef.current < 3000) return;
      lastFocusSyncAtRef.current = now;
      fastPollUntilRef.current = now + DEPOSIT_FAST_POLL_WINDOW_MS;
      clearPollTimeout();
      inFlight = true;
      void pollDepositStatus(activeDepositIdForPoll, false).finally(() => {
        inFlight = false;
        scheduleNextPoll();
      });
    };

    window.addEventListener("focus", triggerImmediateReturnSync);
    document.addEventListener("visibilitychange", triggerImmediateReturnSync);

    return () => {
      cancelled = true;
      clearPollTimeout();
      window.removeEventListener("focus", triggerImmediateReturnSync);
      document.removeEventListener(
        "visibilitychange",
        triggerImmediateReturnSync
      );
    };
  }, [
    activeDepositExpiresAtForPoll,
    activeDepositIdForPoll,
    activeDepositProviderForPoll,
    activeDepositStatusForPoll,
    bankWebhookConfigured,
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
  const cleanBankAccountNumber = resolveEffectiveBankAccount(resolvedBankInfo);
  const usingOfficialVa = Boolean(resolvedBankInfo.va_account_number?.trim());
  const pendingEffectiveTransferMemo = pendingManualDeposit
    ? buildEffectiveTransferMemo(
        pendingManualDeposit.transfer_note || pendingManualDeposit.app_trans_id,
        resolvedBankInfo
      )
    : "";
  const depositProgressStep: 1 | 2 | 3 = !activeDeposit
    ? 1
    : activeDeposit.status === "paid" || Boolean(activeDeposit.user_confirmed_at)
      ? 3
      : 2;

  const activeDepositTransferCode = activeDeposit
    ? activeDeposit.transfer_note || activeDeposit.app_trans_id
    : null;

  const activeQrResolution =
    activeDeposit?.provider === "manual_bank" &&
    activeDeposit.status === "pending" &&
    resolvedBankInfo.enabled
      ? buildShopQrImageUrls({
          bankInfo: resolvedBankInfo,
          amount: activeDeposit.amount,
          transferCode: activeDepositTransferCode,
          storeName,
          preferSePay: bankWebhookConfigured,
        })
      : null;

  const activeEffectiveTransferMemo =
    activeQrResolution?.effectiveMemo || activeDepositTransferCode;

  const activeManualVietQrUrl = activeQrResolution?.primaryUrl ?? null;
  const activeFallbackVietQrUrl = activeQrResolution?.fallbackUrl ?? null;

  const activeManualQrSrc =
    activeManualVietQrUrl && failedVietQrUrl !== activeManualVietQrUrl
      ? activeManualVietQrUrl
      : activeFallbackVietQrUrl && failedVietQrUrl !== activeFallbackVietQrUrl
        ? activeFallbackVietQrUrl
        : safeBankQrUrl;

  const isDynamicActiveVietQr =
    Boolean(activeManualQrSrc) &&
    (activeManualQrSrc === activeManualVietQrUrl ||
      activeManualQrSrc === activeFallbackVietQrUrl);

  const hasConfiguredBankFields =
    resolvedBankInfo.enabled &&
    Boolean(
      resolvedBankInfo.bank_name.trim() ||
        cleanBankAccountNumber ||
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
    if (numeric % DEPOSIT_STEP_VND !== 0) {
      return "Số tiền nạp vào ví phải là bội số của 1.000 ₫ (ví dụ: 10.000 ₫, 15.000 ₫, 20.000 ₫...).";
    }
    return null;
  }, [amountInput, effectiveMinAmount, effectiveMaxAmount]);

  function parseValidatedAmount(
    inputRef?: React.RefObject<HTMLInputElement | null>
  ): number | null {
    const cleanDigits = sanitizeAmountDigits(amountInput);
    const numericAmount =
      cleanDigits === "" ? Number.NaN : Number(cleanDigits);
    const isValidAmount =
      Number.isInteger(numericAmount) &&
      numericAmount >= effectiveMinAmount &&
      numericAmount <= effectiveMaxAmount &&
      numericAmount % DEPOSIT_STEP_VND === 0;
    if (!isValidAmount) {
      const msg = liveAmountError ?? "Số tiền không hợp lệ.";
      setFormError(msg);
      inputRef?.current?.focus();
      return null;
    }
    return numericAmount;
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
        accountNumber: cleanBankAccountNumber || resolvedBankInfo.account_number,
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

  const cashBalance = Math.max(0, balance - bonusBalance);

  return (
    <div className="space-y-3.5 sm:space-y-6">
      <div
        role="tablist"
        aria-label="Chọn kênh nạp tiền"
        className="grid w-full grid-cols-2 items-center gap-1.5 rounded-xl border border-slate-200 bg-[var(--bg-secondary)] p-1 sm:inline-flex sm:w-auto sm:flex-wrap sm:gap-2 sm:rounded-2xl sm:p-1.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={walletTab === "deposit"}
          onClick={() => setWalletTab("deposit")}
          className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition sm:min-h-10 sm:gap-2 sm:rounded-xl sm:px-4 sm:py-2 sm:text-xs ${
            walletTab === "deposit"
              ? "bg-[var(--accent-solid,var(--accent-primary))] text-white"
              : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          }`}
        >
          <QrCode className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />
          <span className="truncate">Nạp VietQR (Tự động)</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={walletTab === "card"}
          onClick={() => setWalletTab("card")}
          className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition sm:min-h-10 sm:gap-2 sm:rounded-xl sm:px-4 sm:py-2 sm:text-xs ${
            walletTab === "card"
              ? "bg-[var(--accent-solid,var(--accent-primary))] text-white"
              : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          }`}
        >
          <CreditCard className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />
          <span className="truncate">Nạp Thẻ Cào (75%)</span>
        </button>
      </div>

      {returnToHref && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-[#1447E6] dark:border-blue-500/30 dark:bg-blue-950/30 dark:text-blue-200 sm:px-4 sm:py-3">
          <span className="min-w-0 flex-1 leading-snug">
            {effectiveShortfallAmount !== null &&
            effectiveShortfallAmount <= effectiveMaxAmount &&
            typeof initialRequestedAmount === "number" ? (
              <>
                Bạn đang thiếu{" "}
                <strong className="font-mono tabular-nums">
                  {effectiveShortfallAmount.toLocaleString("vi-VN")} ₫
                </strong>{" "}
                (đã điền sẵn{" "}
                <strong className="font-mono tabular-nums">
                  {initialRequestedAmount.toLocaleString("vi-VN")} ₫
                </strong>
                ). Nạp xong quay lại thanh toán ngay.
              </>
            ) : (
              "Sau khi nạp đủ tiền vào ví, quay lại trang sản phẩm/giỏ hàng để hoàn tất thanh toán."
            )}
          </span>
          <Link
            href={returnToHref}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent-solid,var(--accent-primary))] px-3.5 py-1.5 font-semibold text-white transition hover:brightness-110"
          >
            <span>Quay lại mua hàng</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {pendingCount >= MAX_PENDING_DEPOSITS_PER_USER && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-500/10 p-3 text-xs text-amber-800 dark:border-amber-500/35 dark:text-amber-300"
        >
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <span>
            Bạn đang có {pendingCount}/{MAX_PENDING_DEPOSITS_PER_USER} đơn nạp
            chờ xử lý. Vui lòng hoàn tất hoặc hủy bớt đơn cũ trước khi tạo yêu
            cầu nạp mới.
          </span>
        </div>
      )}

      {walletTab === "card" ? (
        <ScratchCardDepositSection
          balance={balance}
          bonusBalance={bonusBalance}
          pendingCount={pendingCount}
          shortfallAmount={effectiveShortfallAmount ?? undefined}
          initialSuggestedAmount={
            effectiveShortfallAmount ?? initialRequestedAmount
          }
          scratchCardRates={scratchCardRates}
          wrongDenomPenaltyPercent={scratchCardPenaltyPercent}
          cardGatewayAutoEnabled={cardGatewayAutoEnabled}
          onSubmitted={(createdDeposit) => {
            upsertDeposit(createdDeposit);
          }}
        />
      ) : (
        <div className="grid gap-3.5 sm:gap-6 lg:grid-cols-12">
            {/* Left column: Bank Account & DB-First Deposit Creation Form */}
            <section className="vault-card min-w-0 rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)] p-3 sm:p-6 lg:col-span-6">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2 sm:items-start sm:gap-4 sm:pb-4">
                <div className="flex min-w-0 flex-1 items-baseline justify-between gap-2 sm:block">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 sm:text-xs">
                    Số dư ví hiện tại
                  </p>
                  <p
                    data-testid="wallet-balance"
                    className="font-mono text-lg font-bold text-[var(--accent-text,var(--accent-primary))] tabular-nums sm:mt-1 sm:text-2xl"
                  >
                    {balance.toLocaleString("vi-VN")} ₫
                  </p>
                  {bonusBalance > 0 && (
                    <p className="mt-0.5 hidden text-[11px] text-slate-500 tabular-nums sm:mt-1 sm:block">
                      Số dư nạp: {cashBalance.toLocaleString("vi-VN")} ₫ · Thưởng mua hàng:{" "}
                      <span className="text-emerald-700">
                        {bonusBalance.toLocaleString("vi-VN")} ₫
                      </span>
                    </p>
                  )}
                </div>
                <div className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15 sm:flex">
                  <Wallet
                    className="h-5 w-5 text-[var(--accent-text,var(--accent-primary))]"
                    aria-hidden="true"
                  />
                </div>
              </div>

              {effectiveShortfallAmount !== null &&
              effectiveShortfallAmount > effectiveMaxAmount ? (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-500/10 p-3 text-xs text-amber-800">
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                    aria-hidden="true"
                  />
                  <span>
                    Bạn đang thiếu{" "}
                    <strong>
                      {effectiveShortfallAmount.toLocaleString("vi-VN")} ₫
                    </strong>{" "}
                    (vượt hạn mức tối đa{" "}
                    <strong>
                      {effectiveMaxAmount.toLocaleString("vi-VN")} ₫
                    </strong>
                    /lần nạp). Vui lòng chia thành nhiều lượt nạp để đủ số dư
                    thanh toán.
                  </span>
                </div>
              ) : (typeof requestedAmountRoundedFrom === "number" ||
                  (effectiveShortfallAmount !== null &&
                    typeof initialRequestedAmount === "number" &&
                    effectiveShortfallAmount < initialRequestedAmount)) &&
                typeof initialRequestedAmount === "number" ? (
                <div
                  data-testid="deposit-rounded-shortfall-notice"
                  className="mt-4 flex items-start gap-2.5 rounded-xl border border-sky-200 bg-cyan-500/10 p-3 text-xs text-sky-700"
                >
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-sky-700"
                    aria-hidden="true"
                  />
                  <span>
                    Số tiền cần nạp{" "}
                    <strong>
                      {(
                        requestedAmountRoundedFrom ?? effectiveShortfallAmount ?? 0
                      ).toLocaleString("vi-VN")}{" "}
                      ₫
                    </strong>{" "}
                    đã được làm tròn lên mệnh giá chẵn{" "}
                    <strong>
                      {initialRequestedAmount.toLocaleString("vi-VN")} ₫
                    </strong>{" "}
                    (phần dư giữ nguyên trong Ví để mua đơn tiếp theo).
                  </span>
                </div>
              ) : !returnToHref &&
                effectiveShortfallAmount !== null &&
                typeof initialRequestedAmount === "number" &&
                effectiveShortfallAmount === initialRequestedAmount ? (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-sky-200 bg-cyan-500/10 p-3 text-xs text-sky-700">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-sky-700"
                    aria-hidden="true"
                  />
                  <span>
                    Bạn đang thiếu{" "}
                    <strong>
                      {effectiveShortfallAmount.toLocaleString("vi-VN")} ₫
                    </strong>{" "}
                    cho đơn hàng — hệ thống đã điền sẵn đúng mệnh giá nạp bên
                    dưới.
                  </span>
                </div>
              ) : null}

              {statusNotice && (
                <div
                  role={statusNotice.type === "error" ? "alert" : "status"}
                  className={`mt-4 flex items-start gap-2.5 rounded-xl border p-3 text-sm ${
                    statusNotice.type === "success"
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : statusNotice.type === "error"
                        ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                        : "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300"
                  }`}
                >
                  {statusNotice.type === "success" ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : statusNotice.type === "error" ? (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  )}
                  <span>{statusNotice.text}</span>
                </div>
              )}

              <div className="mt-2.5 space-y-2.5 sm:mt-4 sm:space-y-4">
                {hasConfiguredBankFields ? (
                  <div className="space-y-1.5 rounded-xl border border-blue-200 bg-[var(--bg-primary)] p-2.5 text-xs sm:space-y-3 sm:p-4">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
                      <div className="flex items-center gap-1.5 font-semibold text-[#1447E6] sm:gap-2">
                        <Building2 className="h-3.5 w-3.5 shrink-0 text-blue-400 sm:h-4 sm:w-4" />
                        <span className="text-[11px] sm:text-xs">
                          Tài khoản nhận tiền (
                          {bankWebhookConfigured
                            ? "VietQR Tự động"
                            : "VietQR Duyệt nhanh"}
                          )
                        </span>
                      </div>
                      {detectedVietQrBankId && (
                        <span className="rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#1447E6] sm:px-2">
                          VietQR · {detectedVietQrBankId}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:gap-3">
                      {resolvedBankInfo.bank_name.trim() && (
                        <div className="min-w-0">
                          <p className="text-[10.5px] text-slate-500 sm:text-xs">Ngân hàng</p>
                          <p className="mt-0.5 truncate font-semibold text-[var(--text-primary)]">
                            {resolvedBankInfo.bank_name}
                          </p>
                        </div>
                      )}

                      {resolvedBankInfo.account_holder.trim() && (
                        <div className="min-w-0">
                          <p className="text-[10.5px] text-slate-500 sm:text-xs">Chủ tài khoản</p>
                          <p className="mt-0.5 truncate font-semibold uppercase text-[var(--text-primary)]">
                            {resolvedBankInfo.account_holder}
                          </p>
                        </div>
                      )}

                      {cleanBankAccountNumber && (
                        <div className="col-span-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-[10.5px] text-slate-500 sm:text-xs">
                              {usingOfficialVa
                                ? "Số tài khoản ảo (VA SePay)"
                                : "Số tài khoản"}
                            </p>
                            {usingOfficialVa && (
                              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                VA
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center justify-between gap-2 sm:justify-start">
                            <span className="font-mono text-sm font-bold text-[var(--accent-text,var(--accent-primary))]">
                              {cleanBankAccountNumber}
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
                              className="vault-surface inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1 text-[11px] font-medium text-slate-800 transition hover:border-slate-200 hover:text-slate-900 sm:min-h-9 sm:px-3 sm:py-1.5"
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

                    <p className="hidden rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 py-2 text-[11px] leading-relaxed text-slate-600 sm:block">
                      Chọn mệnh giá và bấm tạo mã — hệ thống khóa cứng{" "}
                      <strong className="text-slate-900">
                        mã đối soát HLM + 9 chữ số
                      </strong>{" "}
                      trên máy chủ trước khi hiển thị QR, không bao giờ đổi mã khi tải lại trang trên điện thoại.
                    </p>

                    {resolvedBankInfo.note.trim() && (
                      <p className="text-[11px] text-slate-500">
                        Lưu ý từ Shop: {resolvedBankInfo.note}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-500/10 p-4 text-xs text-amber-800">
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                      aria-hidden="true"
                    />
                    <div className="space-y-2.5">
                      <p className="text-sm font-semibold text-amber-800">
                        Kênh chuyển khoản VietQR đang được cập nhật
                      </p>
                      <p className="leading-relaxed text-amber-800 opacity-90">
                        Thông tin tài khoản ngân hàng nhận tiền hiện đang tạm khóa cập nhật. Vui lòng mở Chat hỗ trợ trực tiếp hoặc xem Trung tâm hỗ trợ để được hướng dẫn nạp số dư.
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <Link
                          href="/tickets"
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-500/20 px-3.5 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/30"
                        >
                          <span>Mở Chat hỗ trợ trực tiếp</span>
                        </Link>
                        <Link
                          href="/support"
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3.5 py-2 text-xs font-medium text-slate-800 transition hover:border-slate-200 hover:text-slate-900"
                        >
                          <span>Xem Trung tâm hỗ trợ</span>
                        </Link>
                      </div>
                    </div>
                  </div>
                )}

                {pendingManualDeposit && (
                  <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-500/10 p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-amber-800">
                        Đơn nạp đang chờ chuyển khoản (
                        {pendingManualDeposit.amount.toLocaleString("vi-VN")} ₫)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDepositId(pendingManualDeposit.id);
                        }}
                        className="inline-flex min-h-8 items-center py-1 font-medium text-amber-800 underline hover:text-slate-900"
                      >
                        Mở mã VietQR
                      </button>
                    </div>

                    <div className="rounded-lg border border-amber-200 bg-[var(--bg-primary)] p-3">
                      <p className="text-[11px] text-slate-500">
                        Mã chuyển khoản đã khóa trên hệ thống
                      </p>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                        <span
                          data-testid="manual-transfer-note"
                          className="font-mono text-base font-bold tracking-wide text-amber-800"
                        >
                          {pendingEffectiveTransferMemo}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void copyValue(
                              pendingEffectiveTransferMemo,
                              `manual-note-banner-${pendingManualDeposit.id}`,
                              "Đã chép mã nội dung chuyển khoản!"
                            )
                          }
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-500/25 sm:min-h-9"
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
                      <span className="text-[11px] text-amber-800 opacity-85">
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
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-rose-200 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-700 transition hover:bg-red-500/20 disabled:opacity-50"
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
                        className="space-y-2 rounded-xl border border-rose-200 bg-rose-500/15 p-3 text-xs text-rose-700"
                      >
                        <p className="font-semibold text-rose-700">
                          Cảnh báo: Bạn đã bấm xác nhận chuyển khoản cho đơn này!
                        </p>
                        <p className="leading-relaxed text-rose-700 opacity-90">
                          Nếu tiền đã trừ khỏi ngân hàng mà bạn hủy đơn, khoản chuyển sẽ rơi vào hộp đối soát treo và không tự cộng ví. Chỉ xác nhận hủy nếu bạn chắc chắn chưa chuyển tiền.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmCancelDepositId(null)}
                            className="inline-flex min-h-9 items-center rounded-lg border border-slate-200 bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-semibold text-slate-900 hover:border-[#1447E6]/40"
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
                            className="inline-flex min-h-9 items-center rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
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
                    className="space-y-3 sm:space-y-4"
                  >
                    <fieldset
                      disabled={!hasConfiguredBankFields}
                      className="space-y-3 disabled:opacity-60 sm:space-y-4"
                    >
                      <div className="space-y-2">
                        <label
                          htmlFor="manual-deposit-amount"
                          className="block text-sm font-medium text-slate-800"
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
                          step={DEPOSIT_STEP_VND}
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
                          className="w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3.5 py-2.5 font-mono text-base text-[var(--text-primary)] tabular-nums placeholder:text-slate-500 focus:border-[var(--accent-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)] disabled:cursor-not-allowed"
                        />
                        {liveAmountError ? (
                          <p
                            id="manual-deposit-amount-error"
                            role="alert"
                            className="text-xs font-medium text-rose-700"
                          >
                            {liveAmountError}
                          </p>
                        ) : (
                          <p className="text-xs text-slate-500">
                            Hạn mức: {effectiveMinAmount.toLocaleString("vi-VN")} ₫ –{" "}
                            {effectiveMaxAmount.toLocaleString("vi-VN")} ₫ (bội số 1.000 ₫)
                          </p>
                        )}
                      </div>

                      {presetOptions.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-xs font-medium text-slate-600">
                            Chọn nhanh mệnh giá gợi ý
                          </p>
                          <div className="grid grid-cols-3 gap-2">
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
                                  className={`min-h-9 whitespace-nowrap rounded-lg border px-1.5 py-1.5 font-mono text-[11px] font-medium tabular-nums transition disabled:cursor-not-allowed sm:min-h-11 sm:rounded-xl sm:px-2.5 sm:py-2 sm:text-xs ${
                                    selected
                                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-[var(--accent-primary)] font-semibold"
                                      : "border-slate-200 bg-[var(--bg-primary)] text-slate-600 hover:border-slate-300"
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

                    <div className="rounded-xl border border-blue-200 bg-[#1447E6]/[0.07] px-3 py-2 text-[11px] text-[#1447E6] sm:px-3.5 sm:py-2.5 sm:text-xs">
                      <p className="font-semibold text-[#1447E6]">
                        {bankWebhookConfigured
                          ? "Quy trình nạp VietQR tự động 24/7"
                          : "Quy trình nạp VietQR 2 pha an toàn (Khóa mã trước — Báo duyệt sau)"}
                      </p>
                      <p className="mt-1 leading-relaxed text-[#1447E6] opacity-90">
                        {bankWebhookConfigured ? (
                          <>
                            Nhấn nút bên dưới để hệ thống cấp{" "}
                            <strong className="text-slate-900">
                              mã VietQR kèm mã HLM + 9 chữ số
                            </strong>
                            . Khi bạn chuyển đúng số tiền và nội dung, hệ thống tự động cộng ví trong vài giây.
                          </>
                        ) : (
                          <>
                            Bước 1: Nhấn tạo đơn để hệ thống khóa cứng{" "}
                            <strong className="text-slate-900">
                              mã HLM + 9 chữ số
                            </strong>{" "}
                            và hiển thị mã VietQR. Bước 2: Sau khi quét QR chuyển khoản xong, nhấn{" "}
                            <strong className="text-slate-900">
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
                        className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-red-500/10 p-3 text-xs text-rose-700 sm:text-sm"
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
                          <span>Đang tạo mã VietQR...</span>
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
              className="vault-card min-w-0 rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)] p-3.5 sm:p-6 lg:col-span-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 sm:gap-3 sm:pb-4">
                <h2 className="text-sm font-bold text-[var(--text-primary)] sm:text-base">
                  {activeDeposit
                    ? "Mã VietQR & nội dung chuyển khoản"
                    : "Khung nhận mã VietQR nạp ví"}
                </h2>
                {activeDeposit && (
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${getStatusBadgeClass(activeDeposit.status)}`}
                  >
                    {getDepositStatusLabel(activeDeposit, bankWebhookConfigured)}
                  </span>
                )}
              </div>

              <div className="mt-3 sm:mt-4">
                <TransferProgressStepper
                  mode="deposit"
                  currentStep={depositProgressStep}
                />
              </div>

              {!activeDeposit ? (
                <div className="flex min-h-[150px] flex-col items-center justify-center px-3 py-4 text-center sm:min-h-[280px] sm:py-0">
                  <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-2xl border border-slate-200 bg-[var(--bg-primary)] sm:mb-3 sm:h-12 sm:w-12">
                    <QrCode
                      className="h-5 w-5 text-[var(--accent-text,var(--accent-primary))] sm:h-6 sm:w-6"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="text-sm font-semibold text-slate-800">
                    {!hasConfiguredBankFields
                      ? "Kênh chuyển khoản VietQR đang được cập nhật"
                      : "Bấm “Lấy mã VietQR thanh toán” ở khung tạo đơn để hiện QR"}
                  </p>
                  <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500">
                    {!hasConfiguredBankFields
                      ? "Thông tin tài khoản ngân hàng nhận tiền sẽ hiển thị tại đây ngay khi Admin bật lại kênh nạp VietQR. Vui lòng mở Chat hỗ trợ nếu bạn cần nạp số dư gấp."
                      : "Bấm nút tạo mã ở khung nhập số tiền để tạo mã QR và nội dung chuyển khoản riêng cho đơn nạp của bạn."}
                  </p>
                  {!hasConfiguredBankFields && (
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      <Link
                        href="/tickets"
                        className="inline-flex min-h-11 items-center rounded-xl border border-amber-200 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/25"
                      >
                        Mở Chat hỗ trợ trực tiếp
                      </Link>
                      <Link
                        href="/support"
                        className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-4 py-2 text-xs font-semibold text-slate-800 transition hover:border-slate-200 hover:text-slate-900"
                      >
                        Xem Trung tâm hỗ trợ
                      </Link>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3.5 text-xs">
                    <div className="min-w-0">
                      <p className="text-slate-500">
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
                          className="inline-flex min-h-8 items-center gap-1 rounded-md border border-slate-200 bg-[var(--bg-secondary)] px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:border-slate-200"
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
                      <p className="text-slate-500">Số tiền</p>
                      <p className="mt-0.5 font-mono text-sm font-bold text-[var(--accent-text,var(--accent-primary))] tabular-nums">
                        {activeDeposit.amount.toLocaleString("vi-VN")} ₫
                      </p>
                    </div>
                  </div>

                  {activeDeposit.status === "pending" && (
                    <>
                      <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800">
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
                        <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-[var(--bg-primary)] p-4">
                          <div className="qr-quiet-zone rounded-xl p-2.5 shadow-md">
                            <Image
                              src={activeManualQrSrc}
                              alt={`Mã VietQR đơn ${activeDeposit.app_trans_id}`}
                              width={216}
                              height={216}
                              unoptimized
                              onError={() => {
                                if (activeManualQrSrc) {
                                  setFailedVietQrUrl(activeManualQrSrc);
                                }
                              }}
                              className="h-44 w-44 object-contain sm:h-52 sm:w-52"
                            />
                          </div>
                          <p className="text-center text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                            {isDynamicActiveVietQr
                              ? `Mã VietQR đã gắn sẵn ${activeDeposit.amount.toLocaleString("vi-VN")} ₫ & mã ${activeEffectiveTransferMemo}`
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
                                activeEffectiveTransferMemo ??
                                  activeDeposit.app_trans_id
                              )
                            }
                            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-sky-700 transition hover:bg-cyan-500/25 disabled:opacity-50"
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

                      <div className="vault-surface space-y-3 rounded-xl border border-amber-200 bg-[var(--bg-primary)] p-4">
                        {(resolvedBankInfo.bank_name.trim() ||
                          cleanBankAccountNumber) && (
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 text-xs">
                            <div className="min-w-0">
                              <span className="block text-[11px] text-slate-500">
                                {usingOfficialVa
                                  ? "Số tài khoản ảo nhận (VA SePay)"
                                  : "Số tài khoản nhận"}
                              </span>
                              <span className="mt-0.5 block font-mono text-sm font-bold text-[var(--text-primary)]">
                                {resolvedBankInfo.bank_name ||
                                  detectedVietQrBankId}
                                {cleanBankAccountNumber
                                  ? ` · ${cleanBankAccountNumber}`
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
                                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 py-1.5 text-[11px] font-semibold text-slate-800 transition hover:border-slate-200 hover:text-slate-900 sm:min-h-10"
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

                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                          <div className="min-w-0">
                            <span className="block text-[11px] text-slate-500">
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
                            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 py-1.5 text-[11px] font-semibold text-slate-800 transition hover:border-slate-200 hover:text-slate-900 sm:min-h-10"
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
                          <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
                            Nội dung chuyển khoản bắt buộc (giữ nguyên không sửa)
                          </p>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-lg font-bold tracking-wider text-amber-800 dark:text-amber-300">
                              {activeEffectiveTransferMemo}
                            </span>
                            <button
                              type="button"
                              aria-label="Sao chép nội dung chuyển khoản"
                              onClick={() =>
                                void copyValue(
                                  activeEffectiveTransferMemo ??
                                    activeDeposit.app_trans_id,
                                  `detail-transfer-${activeDeposit.id}`,
                                  `Đã chép mã nội dung ${activeEffectiveTransferMemo ?? activeDeposit.app_trans_id}!`
                                )
                              }
                              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-500/15 px-3.5 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/25 dark:border-amber-500/30 dark:text-amber-300 sm:min-h-10"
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
                        <p className="text-[11px] text-slate-500">
                          Giữ nguyên nội dung chuyển khoản trên để hệ thống tự nhận đúng lệnh nạp ví của bạn.
                        </p>
                      </div>

                      {bankWebhookConfigured && (
                        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-500/30 dark:text-emerald-300">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500 motion-safe:animate-pulse"
                            aria-hidden="true"
                          />
                          <span>
                            <strong>Tự động SePay 24/7:</strong> Hệ thống đang tự kiểm tra biến động ngân hàng mỗi 3 giây và tự cộng ví ngay khi nhận đúng số tiền &amp; nội dung.
                          </span>
                        </div>
                      )}

                      {activeDeposit.user_confirmed_at && (
                        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:border-emerald-500/30 dark:text-emerald-300">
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
                        {bankWebhookConfigured ? (
                          <>
                            <div className="flex flex-wrap gap-2.5">
                              <button
                                type="button"
                                disabled={checkingStatus}
                                onClick={() => {
                                  fastPollUntilRef.current =
                                    Date.now() + DEPOSIT_FAST_POLL_WINDOW_MS;
                                  setPollBurstTick((prev) => prev + 1);
                                  void pollDepositStatus(activeDeposit.id, true);
                                }}
                                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                              >
                                <RefreshCw
                                  className={`h-4 w-4 ${checkingStatus ? "animate-spin" : ""}`}
                                />
                                <span>
                                  {checkingStatus
                                    ? "Đang kiểm tra giao dịch..."
                                    : "Đã chuyển khoản — Kiểm tra ngay"}
                                </span>
                              </button>

                              <button
                                type="button"
                                disabled={
                                  cancellingDepositId === activeDeposit.id
                                }
                                onClick={() =>
                                  requestCancelPendingDeposit(activeDeposit)
                                }
                                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-red-500/10 px-4 py-2.5 text-xs font-medium text-rose-700 transition hover:bg-red-500/20 dark:border-rose-500/30 dark:text-rose-300 disabled:opacity-50"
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

                            {!activeDeposit.user_confirmed_at && (
                              <button
                                type="button"
                                data-testid="confirm-transferred-btn"
                                disabled={confirmingTransferred}
                                onClick={() =>
                                  void handleConfirmTransferred(activeDeposit.id)
                                }
                                className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3.5 py-2 text-[11px] font-medium text-slate-600 transition hover:border-blue-300 hover:text-[#1447E6] dark:border-slate-700 dark:text-slate-300 dark:hover:text-blue-400 disabled:opacity-50"
                              >
                                {confirmingTransferred ? (
                                  <>
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    <span>Đang gửi báo Admin hỗ trợ...</span>
                                  </>
                                ) : (
                                  <>
                                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>
                                      Đã chuyển quá 2 phút chưa thấy cộng? Báo Admin kiểm tra giúp
                                    </span>
                                  </>
                                )}
                              </button>
                            )}
                          </>
                        ) : (
                          <>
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
                                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-500/25 dark:border-emerald-500/30 dark:text-emerald-300 disabled:opacity-50"
                              >
                                <RefreshCw
                                  className={`h-4 w-4 ${checkingStatus ? "animate-spin" : ""}`}
                                />
                                <span>Kiểm tra trạng thái ngay</span>
                              </button>

                              <button
                                type="button"
                                disabled={
                                  cancellingDepositId === activeDeposit.id
                                }
                                onClick={() =>
                                  requestCancelPendingDeposit(activeDeposit)
                                }
                                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-red-500/10 px-4 py-2.5 text-xs font-medium text-rose-700 transition hover:bg-red-500/20 dark:border-rose-500/30 dark:text-rose-300 disabled:opacity-50"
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
                          </>
                        )}

                        {confirmCancelDepositId === activeDeposit.id && (
                          <div
                            role="alert"
                            className="space-y-2 rounded-xl border border-rose-200 bg-rose-500/15 p-3 text-xs text-rose-700"
                          >
                            <p className="font-semibold text-rose-700">
                              Cảnh báo: Bạn đã bấm xác nhận chuyển khoản cho đơn này!
                            </p>
                            <p className="leading-relaxed text-rose-700 opacity-90">
                              Nếu bạn đã chuyển tiền mà hủy đơn lúc này, giao dịch ngân hàng về sau sẽ rơi vào hộp đối soát treo và không tự cộng ví. Bạn chắc chắn chưa chuyển khoản?
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmCancelDepositId(null)}
                                className="inline-flex min-h-9 items-center rounded-lg border border-slate-200 bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-semibold text-slate-900 hover:border-[#1447E6]/40"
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
                                className="inline-flex min-h-9 items-center rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
                              >
                                Xác nhận vẫn hủy đơn
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {bankWebhookConfigured && (
                        <p className="text-center text-xs text-emerald-700 opacity-90">
                          Hệ thống tự động cộng tiền sau vài giây khi bạn chuyển đúng số tiền và nội dung.
                        </p>
                      )}
                    </>
                  )}

                  {activeDeposit.status === "paid" && (
                    <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-500/10 p-4 text-sm text-emerald-700">
                      <p>
                        {bankWebhookConfigured
                          ? "Đã nhận chuyển khoản và cộng tiền vào ví thành công."
                          : "Admin đã duyệt và cộng tiền vào ví thành công."}
                      </p>
                      {activeDeposit.transfer_note && (
                        <p className="font-mono text-xs text-emerald-700 opacity-90">
                          Nội dung CK: {activeDeposit.transfer_note}
                        </p>
                      )}
                      {activeDeposit.fulfilled_order_id ||
                      activeDeposit.fulfilled_batch_code ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-slate-100/80 p-3 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                            <PackageCheck className="h-4 w-4 text-emerald-600" />
                            <span>
                              Đơn hàng chờ của bạn đã được tự động thanh toán!
                            </span>
                          </span>
                          <Link
                            href={
                              resolveFulfilledOrderHref(activeDeposit) ??
                              "/orders"
                            }
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-500"
                          >
                            <span>Nhận sản phẩm ngay</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      ) : returnToHref ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-slate-100/80 p-3 text-xs">
                          <span className="font-semibold text-slate-900">
                            Ví đã được cộng tiền — sẵn sàng quay lại chốt đơn!
                          </span>
                          <Link
                            href={returnToHref}
                            data-testid="deposit-paid-return-cta"
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-1.5 font-bold text-white hover:bg-emerald-500"
                          >
                            <span>Quay lại mua hàng ngay</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      ) : null}
                    </div>
                  )}

                  {activeDeposit.status !== "pending" &&
                    activeDeposit.status !== "paid" && (
                      <div
                        role="alert"
                        className={`rounded-xl border p-4 text-sm ${
                          activeDeposit.status === "failed" ||
                          activeDeposit.status === "cancelled"
                            ? "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                            : "border-slate-200 bg-[var(--bg-primary)] text-slate-600"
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
          )}

          {/* Recent Deposits History */}
          <section className="rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-5 sm:p-6">
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Đơn nạp ví gần đây
            </h2>

            {deposits.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">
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
                        className="space-y-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2 py-0.5 text-[11px] font-medium text-slate-600">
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
                              <p className="break-all font-mono text-[11px] text-slate-500">
                                Mã đơn: {dep.app_trans_id}
                              </p>
                            )}
                        </div>

                        <div className="flex items-start justify-between gap-2 text-slate-500">
                          <div>
                            <span className="font-mono text-sm font-semibold text-[var(--accent-text,var(--accent-primary))] tabular-nums">
                              {dep.amount.toLocaleString("vi-VN")} ₫
                            </span>
                            {typeof dep.requested_amount === "number" &&
                              dep.requested_amount !== dep.amount && (
                                <span className="block text-[10px] font-medium text-amber-800">
                                  {dep.provider === "scratch_card"
                                    ? `(Thẻ ${dep.requested_amount.toLocaleString("vi-VN")} ₫ · nhận 75%)`
                                    : `(Yêu cầu ${dep.requested_amount.toLocaleString("vi-VN")} ₫)`}
                                </span>
                              )}
                          </div>
                          <span className="shrink-0">
                            {formatVnShortDateTime(dep.created_at)}
                          </span>
                        </div>

                        {dep.error_note ? (
                          <p
                            className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
                              dep.status === "failed" ||
                              dep.status === "cancelled"
                                ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                                : "border-slate-200 bg-[var(--bg-secondary)] text-slate-600"
                            }`}
                          >
                            Lý do / Ghi chú: {dep.error_note}
                          </p>
                        ) : resolveFulfilledOrderHref(dep) ? (
                          <Link
                            href={resolveFulfilledOrderHref(dep)!}
                            className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                          >
                            <span>
                              {dep.fulfilled_batch_code
                                ? `Đã tự mua giỏ (${dep.fulfilled_batch_code}) →`
                                : "Đã tự mua đơn →"}
                            </span>
                          </Link>
                        ) : dep.user_note &&
                          dep.user_note.trim() !== (dep.transfer_note ?? "").trim() ? (
                          <p className="rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1.5 text-[11px] text-slate-600">
                            Ghi chú: {dep.user_note}
                          </p>
                        ) : null}

                        {dep.status === "pending" &&
                          dep.provider !== "scratch_card" && (
                          <div className="space-y-2 pt-1">
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setWalletTab("deposit");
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
                                className="min-h-10 rounded-xl border border-rose-200 bg-red-500/10 py-1.5 text-center font-medium text-rose-700 disabled:opacity-50"
                              >
                                {cancellingDepositId === dep.id
                                  ? "Đang hủy..."
                                  : "Hủy đơn"}
                              </button>
                            </div>
                            {confirmCancelDepositId === dep.id && (
                              <div
                                role="alert"
                                className="space-y-2 rounded-xl border border-rose-200 bg-rose-500/15 p-2.5 text-[11px] text-rose-700"
                              >
                                <p className="font-semibold text-rose-700">
                                  Bạn đã báo chuyển khoản! Hủy đơn sẽ làm tiền về sau rơi vào đối soát treo.
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmCancelDepositId(null)
                                    }
                                    className="min-h-9 rounded-lg border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-1 font-semibold text-slate-900"
                                  >
                                    Giữ đơn
                                  </button>
                                  <button
                                    type="button"
                                    disabled={cancellingDepositId === dep.id}
                                    onClick={() =>
                                      void handleCancelPendingDeposit(dep.id)
                                    }
                                    className="min-h-9 rounded-lg bg-rose-600 px-2.5 py-1 font-bold text-white disabled:opacity-50"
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
                      <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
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
                    <tbody className="divide-y divide-slate-200">
                      {deposits.map((dep) => (
                        <tr key={dep.id} className="text-slate-800">
                          <td className="py-3 pr-4 text-xs font-medium text-slate-600">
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
                              <p className="text-[11px] text-slate-500">
                                {dep.app_trans_id}
                              </p>
                            )}
                          </td>
                          <td className="py-3 pr-4 font-mono font-semibold text-[var(--accent-text,var(--accent-primary))] tabular-nums">
                            <span>{dep.amount.toLocaleString("vi-VN")} ₫</span>
                            {typeof dep.requested_amount === "number" &&
                              dep.requested_amount !== dep.amount && (
                                <span className="block text-[10px] font-normal text-amber-800">
                                  {dep.provider === "scratch_card"
                                    ? `(Thẻ ${dep.requested_amount.toLocaleString("vi-VN")} ₫ · nhận 75%)`
                                    : `(Yêu cầu ${dep.requested_amount.toLocaleString("vi-VN")} ₫)`}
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
                          <td className="max-w-xs py-3 pr-4 text-xs text-slate-600">
                            {dep.error_note ? (
                              <span
                                className={
                                  dep.status === "failed" ||
                                  dep.status === "cancelled"
                                    ? "font-medium text-rose-700"
                                    : undefined
                                }
                              >
                                {dep.error_note}
                              </span>
                            ) : resolveFulfilledOrderHref(dep) ? (
                              <Link
                                href={resolveFulfilledOrderHref(dep)!}
                                className="font-semibold text-emerald-700 hover:underline"
                              >
                                {dep.fulfilled_batch_code
                                  ? `Đã tự mua giỏ (${dep.fulfilled_batch_code}) →`
                                  : "Đã tự mua đơn →"}
                              </Link>
                            ) : dep.user_note ? (
                              <span className="text-slate-500">
                                {dep.user_note}
                              </span>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                          <td className="py-3 pr-4 text-xs text-slate-500">
                            {formatVnShortDateTime(dep.created_at)}
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-2">
                              {dep.provider !== "scratch_card" && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setWalletTab("deposit");
                                    setActiveDepositId(dep.id);
                                  }}
                                  className="min-h-9 rounded-lg border border-slate-200 bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-medium text-slate-800 transition hover:border-[var(--accent-primary)]/50"
                                >
                                  {dep.status === "pending"
                                    ? "Mở QR & Mã CK"
                                    : "Chi tiết"}
                                </button>
                              )}
                              {dep.provider === "scratch_card" &&
                              dep.status === "pending" ? (
                                <span className="text-[11px] text-slate-500">
                                  Chờ Admin duyệt
                                </span>
                              ) : dep.status === "pending" &&
                                (confirmCancelDepositId === dep.id ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmCancelDepositId(null)
                                      }
                                      className="min-h-9 rounded-lg border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                                    >
                                      Giữ đơn
                                    </button>
                                    <button
                                      type="button"
                                      disabled={cancellingDepositId === dep.id}
                                      onClick={() =>
                                        void handleCancelPendingDeposit(dep.id)
                                      }
                                      className="min-h-9 rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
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
                                    className="min-h-9 rounded-lg border border-rose-200 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-red-500/20 disabled:opacity-50"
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
    </div>
  );
}

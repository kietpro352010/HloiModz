"use client";

import {
  AlertCircle,
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  QrCode,
  RefreshCw,
  XCircle,
} from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  cancelPendingDepositAction,
  confirmManualDepositTransferredAction,
  createManualDepositAction,
  type CreateManualDepositInput,
} from "@/app/(member)/deposit/actions";
import {
  pollCheckoutWalletStatusAction,
  updatePendingDepositCheckoutIntentAction,
} from "@/app/(store)/store/[slug]/purchase-actions";
import { TactileCopyIcon } from "@/components/motion/MotionPrimitives";
import { dispatchToast } from "@/components/shared/ToastProvider";
import { TransferProgressStepper } from "@/components/shared/TransferProgressStepper";
import { downloadVietQrReceiptPng } from "@/components/store/vietqr-receipt-card";
import {
  buildShopQrImageUrls,
  resolveEffectiveBankAccount,
} from "@/lib/payments/vietqr";
import type { Deposit, Json } from "@/lib/supabase/types";
import { roundUpToDepositStep } from "@/lib/utils/product-media";
import type { BankInfoSettings } from "@/lib/validation/settings";

export interface FulfilledCheckoutIntentPayload {
  fulfilledOrderId: string | null;
  fulfilledOrderCode: string | null;
  fulfilledBatchCode: string | null;
  balance: number;
}

export interface DirectQrCheckoutBoxProps {
  shortfallAmount: number;
  requiredTotal: number;
  checkoutIntent?: Json | null;
  intentSyncPaused?: boolean;
  intentPausedReason?: string | null;
  storeName?: string;
  onSufficientBalance: (newBalance: number) => void | Promise<void>;
  onIntentFulfilled?: (
    payload: FulfilledCheckoutIntentPayload
  ) => void | Promise<void>;
  onWalletBalanceSync?: (
    newBalance: number,
    paidAmount?: number | null
  ) => void;
}

function broadcastWalletBalanceSync(balance: number) {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(
      new CustomEvent("hloi:wallet-balance-sync", {
        detail: { balance },
      })
    );
  } catch {
    // Ignore environments without CustomEvent
  }
}

export function DirectQrCheckoutBox({
  shortfallAmount,
  requiredTotal,
  checkoutIntent = null,
  intentSyncPaused = false,
  intentPausedReason = null,
  storeName = "Shop ZeroxHL",
  onSufficientBalance,
  onIntentFulfilled,
  onWalletBalanceSync,
}: DirectQrCheckoutBoxProps) {
  const [deposit, setDeposit] = useState<Deposit | null>(null);
  const [liveDepositStatus, setLiveDepositStatus] = useState<string>("pending");
  const [paidCreditedAmount, setPaidCreditedAmount] = useState<number | null>(
    null
  );
  const [bankInfo, setBankInfo] = useState<BankInfoSettings | null>(null);
  const [bankWebhookOn, setBankWebhookOn] = useState(false);
  const [loadedConfig, setLoadedConfig] = useState(false);
  const [minVnd, setMinVnd] = useState(1_000);
  const [creating, setCreating] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [confirmingTransferred, setConfirmingTransferred] = useState(false);
  const [confirmedAt, setConfirmedAt] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [downloadingCard, setDownloadingCard] = useState(false);
  const [downloadedCardDone, setDownloadedCardDone] = useState(false);
  const [statusHint, setStatusHint] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [failedQrUrl, setFailedQrUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [intentSyncState, setIntentSyncState] = useState<
    "idle" | "syncing" | "synced" | "error"
  >("idle");
  const [intentSyncErrorMsg, setIntentSyncErrorMsg] = useState<string | null>(
    null
  );
  const [lastSyncedJson, setLastSyncedJson] = useState<string>("");

  const hasAutoTriggeredRef = useRef(false);
  const lastSyncedIntentJsonRef = useRef<string>("");
  const requiredTotalRef = useRef(requiredTotal);
  const onSufficientBalanceRef = useRef(onSufficientBalance);
  const onIntentFulfilledRef = useRef(onIntentFulfilled);
  const onWalletBalanceSyncRef = useRef(onWalletBalanceSync);

  useEffect(() => {
    requiredTotalRef.current = requiredTotal;
  }, [requiredTotal]);

  useEffect(() => {
    onSufficientBalanceRef.current = onSufficientBalance;
  }, [onSufficientBalance]);

  useEffect(() => {
    onIntentFulfilledRef.current = onIntentFulfilled;
  }, [onIntentFulfilled]);

  useEffect(() => {
    onWalletBalanceSyncRef.current = onWalletBalanceSync;
  }, [onWalletBalanceSync]);

  const safeShortfall = Math.max(0, Math.ceil(shortfallAmount));
  const recommendedAmount = roundUpToDepositStep(safeShortfall, minVnd, 1_000);
  const surplusAmount = Math.max(0, recommendedAmount - safeShortfall);

  const bankReady = Boolean(
    bankInfo &&
      (resolveEffectiveBankAccount(bankInfo) !== "" ||
        (bankInfo.qr_image_url ?? "").trim() !== "")
  );
  const depositShortfallStale = Boolean(
    deposit &&
      liveDepositStatus === "pending" &&
      deposit.amount < safeShortfall
  );
  const depositAmountExcess = Boolean(
    deposit &&
      liveDepositStatus === "pending" &&
      !confirmedAt &&
      recommendedAmount > 0 &&
      recommendedAmount < deposit.amount
  );

  const handlePollOutcome = useCallback(
    async (res: Awaited<ReturnType<typeof pollCheckoutWalletStatusAction>>) => {
      if (!res.authenticated) return false;

      if (res.depositStatus) {
        setLiveDepositStatus(res.depositStatus);
      }

      if (hasAutoTriggeredRef.current) return false;

      if (
        (res.fulfilledOrderCode ||
          res.fulfilledBatchCode ||
          res.fulfilledOrderId) &&
        onIntentFulfilledRef.current
      ) {
        hasAutoTriggeredRef.current = true;
        if (res.depositStatus === "paid") {
          setPaidCreditedAmount(res.depositAmount ?? null);
          onWalletBalanceSyncRef.current?.(res.balance, res.depositAmount);
          broadcastWalletBalanceSync(res.balance);
        }
        setStatusHint("Đã nhận tiền & tự động chốt đơn thành công!");
        await onIntentFulfilledRef.current({
          fulfilledOrderId: res.fulfilledOrderId,
          fulfilledOrderCode: res.fulfilledOrderCode,
          fulfilledBatchCode: res.fulfilledBatchCode,
          balance: res.balance,
        });
        return true;
      }

      if (res.depositStatus === "paid") {
        setPaidCreditedAmount(res.depositAmount ?? null);
        onWalletBalanceSyncRef.current?.(res.balance, res.depositAmount);
        broadcastWalletBalanceSync(res.balance);
        setStatusHint(
          `Đã cộng ${(res.depositAmount ?? 0).toLocaleString("vi-VN")} ₫ vào Ví (số dư hiện tại: ${res.balance.toLocaleString("vi-VN")} ₫).`
        );

        if (res.balance >= requiredTotalRef.current) {
          hasAutoTriggeredRef.current = true;
          setStatusHint(
            "Đã nhận tiền vào Ví — đang tự động hoàn tất đơn hàng..."
          );
          await onSufficientBalanceRef.current(res.balance);
          return true;
        }
        return false;
      }

      if (res.balance >= requiredTotalRef.current) {
        hasAutoTriggeredRef.current = true;
        onWalletBalanceSyncRef.current?.(res.balance, null);
        broadcastWalletBalanceSync(res.balance);
        setStatusHint(
          "Đã nhận tiền vào Ví — đang tự động hoàn tất đơn hàng..."
        );
        await onSufficientBalanceRef.current(res.balance);
        return true;
      }

      return false;
    },
    []
  );

  // Load bank & deposit config once on mount without resetting when parent re-renders
  useEffect(() => {
    let active = true;
    hasAutoTriggeredRef.current = false;
    void pollCheckoutWalletStatusAction().then((res) => {
      if (!active) return;
      setBankInfo(res.bankInfo);
      setMinVnd(res.depositMinVnd);
      setBankWebhookOn(res.bankWebhookConfigured);
      setLoadedConfig(true);
      if (
        res.authenticated &&
        res.balance >= requiredTotalRef.current &&
        !hasAutoTriggeredRef.current
      ) {
        hasAutoTriggeredRef.current = true;
        void onSufficientBalanceRef.current(res.balance);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Two-stage adaptive poll: 4s for 32s right after confirming transfer or tab focus, otherwise 6s
  const depositId = deposit?.id ?? null;
  const [fastPollUntilMs, setFastPollUntilMs] = useState(0);

  useEffect(() => {
    if (!depositId || liveDepositStatus !== "pending") return;

    const handleVisOrFocus = () => {
      if (document.visibilityState === "hidden") return;
      setFastPollUntilMs(Date.now() + 32_000);
      void pollCheckoutWalletStatusAction(depositId).then((res) => {
        void handlePollOutcome(res);
      });
    };

    window.addEventListener("focus", handleVisOrFocus);
    document.addEventListener("visibilitychange", handleVisOrFocus);
    return () => {
      window.removeEventListener("focus", handleVisOrFocus);
      document.removeEventListener("visibilitychange", handleVisOrFocus);
    };
  }, [depositId, liveDepositStatus, handlePollOutcome]);

  useEffect(() => {
    if (!depositId || liveDepositStatus !== "pending") return;

    const intervalMs =
      Date.now() < fastPollUntilMs ? 3000 : bankWebhookOn ? 3500 : 6000;
    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void pollCheckoutWalletStatusAction(depositId).then((res) => {
        void handlePollOutcome(res);
      });
    }, intervalMs);

    return () => {
      window.clearInterval(timer);
    };
  }, [depositId, liveDepositStatus, fastPollUntilMs, bankWebhookOn, handlePollOutcome]);

  const serializedCheckoutIntent = JSON.stringify(checkoutIntent ?? null);
  const depositCoversShortfall = Boolean(
    deposit && deposit.amount >= safeShortfall
  );

  const flushIntentSyncNow = useCallback(
    async (
      targetDepositId: string,
      serializedPayload: string
    ): Promise<boolean> => {
      setIntentSyncState("syncing");
      setIntentSyncErrorMsg(null);
      try {
        const parsedIntent = JSON.parse(serializedPayload) as Json | null;
        const res = await updatePendingDepositCheckoutIntentAction(
          targetDepositId,
          parsedIntent
        );
        if (res.ok) {
          lastSyncedIntentJsonRef.current = serializedPayload;
          setLastSyncedJson(serializedPayload);
          setIntentSyncState("synced");
          return true;
        }
        setIntentSyncState("error");
        setIntentSyncErrorMsg(
          res.error || "Không thể đồng bộ thông tin đơn hàng vào mã QR."
        );
        return false;
      } catch {
        setIntentSyncState("error");
        setIntentSyncErrorMsg(
          "Mất kết nối mạng khi đồng bộ ưu đãi vào mã QR. Vui lòng bấm Thử đồng bộ lại."
        );
        return false;
      }
    },
    []
  );

  // Debounce-sync updated checkoutIntent into the active pending deposit (400ms),
  // pausing safely (never overwriting DB checkout_intent with null) while required fields are mid-edit
  useEffect(() => {
    if (
      !depositId ||
      liveDepositStatus !== "pending" ||
      !depositCoversShortfall ||
      intentSyncPaused
    ) {
      return;
    }

    if (serializedCheckoutIntent === lastSyncedIntentJsonRef.current) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      void flushIntentSyncNow(depositId, serializedCheckoutIntent);
    }, 400);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    depositId,
    liveDepositStatus,
    depositCoversShortfall,
    intentSyncPaused,
    serializedCheckoutIntent,
    flushIntentSyncNow,
  ]);

  const isIntentDirty = Boolean(
    depositId &&
      liveDepositStatus === "pending" &&
      depositCoversShortfall &&
      !intentSyncPaused &&
      (serializedCheckoutIntent !== lastSyncedJson ||
        intentSyncState === "syncing" ||
        intentSyncState === "error")
  );

  const handleCreateQr = async (replaceDepositId?: string) => {
    setCreating(true);
    setErrorMsg(null);
    setStatusHint(null);
    setIntentSyncState("idle");
    setIntentSyncErrorMsg(null);
    try {
      const effectiveInitialIntent = intentSyncPaused ? null : checkoutIntent;
      const payload: CreateManualDepositInput & {
        replacePendingDepositId?: string;
      } = {
        amount: recommendedAmount,
        userNote: "Nạp nhanh trực tiếp tại màn thanh toán",
        checkoutIntent: effectiveInitialIntent,
        suppressInitialAlert: true,
        ...(replaceDepositId
          ? { replacePendingDepositId: replaceDepositId }
          : {}),
      };
      const res = await createManualDepositAction(payload);
      if (!res.ok || !res.deposit) {
        setErrorMsg(res.message);
        return;
      }
      const initialSerialized = JSON.stringify(effectiveInitialIntent ?? null);
      hasAutoTriggeredRef.current = false;
      lastSyncedIntentJsonRef.current = initialSerialized;
      setLastSyncedJson(initialSerialized);
      setPaidCreditedAmount(null);
      setDownloadedCardDone(false);
      setLiveDepositStatus(res.deposit.status ?? "pending");
      setDeposit(res.deposit);
      setConfirmedAt(res.deposit.user_confirmed_at ?? null);
      const poll = await pollCheckoutWalletStatusAction(res.deposit.id);
      setBankInfo(poll.bankInfo);
      setBankWebhookOn(poll.bankWebhookConfigured);
    } catch {
      setErrorMsg("Không thể tạo mã QR thanh toán lúc này.");
    } finally {
      setCreating(false);
    }
  };

  const handleCancelCurrentQr = async () => {
    if (!deposit || confirmedAt || cancelling) return;
    setCancelling(true);
    setErrorMsg(null);
    try {
      const res = await cancelPendingDepositAction(deposit.id);
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setDeposit(null);
      setConfirmedAt(null);
      setLiveDepositStatus("pending");
      setIntentSyncState("idle");
      setIntentSyncErrorMsg(null);
      setStatusHint("Đã hủy mã VietQR tạm thời.");
    } catch {
      setErrorMsg("Không thể hủy mã QR lúc này.");
    } finally {
      setCancelling(false);
    }
  };

  const handleConfirmTransferred = async () => {
    if (!deposit) return;
    if (intentSyncPaused) {
      setErrorMsg(
        intentPausedReason ||
          "Vui lòng điền đầy đủ thông tin bắt buộc (*) trước khi xác nhận chuyển khoản."
      );
      return;
    }

    setConfirmingTransferred(true);
    setErrorMsg(null);
    try {
      if (
        depositCoversShortfall &&
        serializedCheckoutIntent !== lastSyncedIntentJsonRef.current
      ) {
        const synced = await flushIntentSyncNow(
          deposit.id,
          serializedCheckoutIntent
        );
        if (!synced) {
          setErrorMsg(
            "Chưa thể đồng bộ thông tin đơn hàng mới vào mã QR. Vui lòng thử lại."
          );
          return;
        }
      }

      const res = await confirmManualDepositTransferredAction(deposit.id);
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setConfirmedAt(res.userConfirmedAt ?? new Date().toISOString());
      setFastPollUntilMs(Date.now() + 32_000);
      setStatusHint(res.message);
      const poll = await pollCheckoutWalletStatusAction(deposit.id);
      await handlePollOutcome(poll);
    } catch {
      setErrorMsg("Không thể gửi xác nhận chuyển khoản lúc này.");
    } finally {
      setConfirmingTransferred(false);
    }
  };

  const handleCheckNow = async () => {
    setChecking(true);
    setStatusHint(null);
    try {
      const res = await pollCheckoutWalletStatusAction(deposit?.id);
      if (!res.authenticated) return;
      const done = await handlePollOutcome(res);
      if (!done && res.depositStatus !== "paid") {
        const remain = Math.max(0, requiredTotalRef.current - res.balance);
        setStatusHint(
          `Số dư hiện tại: ${res.balance.toLocaleString("vi-VN")} ₫ — còn thiếu ${remain.toLocaleString("vi-VN")} ₫.`
        );
      }
    } finally {
      setChecking(false);
    }
  };

  const copyValue = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      dispatchToast({
        title: `Đã sao chép ${label}`,
        description: value,
        tone: "success",
      });
      window.setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const safeStaticQrUrl = (() => {
    const raw = bankInfo?.qr_image_url?.trim() ?? "";
    if (!raw) return null;
    if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
    return raw.startsWith("https://") ? raw : null;
  })();

  const transferCode = deposit
    ? (deposit.transfer_note ?? deposit.app_trans_id)
    : "";

  const isDepositPaid = liveDepositStatus === "paid";
  const isDepositClosed =
    liveDepositStatus !== "pending" && liveDepositStatus !== "paid";

  const effectiveAccount = bankInfo
    ? resolveEffectiveBankAccount(bankInfo)
    : "";

  const qrResolution =
    deposit && !isDepositPaid && !isDepositClosed && bankInfo && effectiveAccount
      ? buildShopQrImageUrls({
          bankInfo,
          amount: deposit.amount,
          transferCode,
          storeName,
          preferSePay: bankWebhookOn,
        })
      : null;

  const effectiveTransferMemo = qrResolution?.effectiveMemo || transferCode;

  const qrUrl =
    deposit && !isDepositPaid && !isDepositClosed
      ? qrResolution?.primaryUrl && failedQrUrl !== qrResolution.primaryUrl
        ? qrResolution.primaryUrl
        : qrResolution?.fallbackUrl && failedQrUrl !== qrResolution.fallbackUrl
          ? qrResolution.fallbackUrl
          : safeStaticQrUrl
      : null;

  const handleDownloadQrCard = async () => {
    if (!deposit || downloadingCard) return;
    setDownloadingCard(true);
    setErrorMsg(null);
    try {
      const ok = await downloadVietQrReceiptPng({
        storeName,
        bankCode: bankInfo?.bank_code,
        bankName: bankInfo?.bank_name,
        accountNumber: effectiveAccount || bankInfo?.account_number || "",
        accountHolder: bankInfo?.account_holder,
        amount: deposit.amount,
        transferCode: effectiveTransferMemo,
        expiresAt: deposit.expires_at,
        qrImageUrl: qrUrl,
      });
      if (ok) {
        setDownloadedCardDone(true);
        window.setTimeout(() => setDownloadedCardDone(false), 2500);
      } else {
        setErrorMsg("Không thể xuất ảnh thẻ QR trên trình duyệt này.");
      }
    } catch {
      setErrorMsg("Không thể tải ảnh thẻ QR lúc này.");
    } finally {
      setDownloadingCard(false);
    }
  };

  const qrDimmed = creating || isIntentDirty || intentSyncPaused;
  const currentStepperStep: 1 | 2 | 3 =
    !deposit || isDepositClosed
      ? 1
      : isDepositPaid || Boolean(confirmedAt)
        ? 3
        : 2;

  return (
    <div
      data-testid="direct-qr-checkout-box"
      className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-500/5 p-3.5 text-xs"
    >
      <TransferProgressStepper mode="checkout" currentStep={currentStepperStep} />
      <div className="space-y-1">
        <p className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
          <QrCode className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <span>Quét VietQR nạp bù &amp; tự chốt đơn ngay tại đây</span>
        </p>
        <p className="text-[11px] leading-relaxed text-slate-600">
          {surplusAmount > 0 ? (
            <>
              Mệnh giá nạp bội số 1.000 ₫:{" "}
              <strong className="font-mono text-emerald-700 tabular-nums">
                {recommendedAmount.toLocaleString("vi-VN")} ₫
              </strong>{" "}
              (phần dư{" "}
              <strong className="font-mono text-emerald-700 tabular-nums">
                {surplusAmount.toLocaleString("vi-VN")} ₫
              </strong>{" "}
              giữ nguyên trong Ví để mua lần sau).
            </>
          ) : (
            <>
              Nạp đúng{" "}
              <strong className="font-mono text-emerald-700 tabular-nums">
                {recommendedAmount.toLocaleString("vi-VN")} ₫
              </strong>{" "}
              — tự động mở khóa đơn hàng ngay khi tiền vào Ví.
            </>
          )}
        </p>
      </div>

      {loadedConfig && !bankReady ? (
        <div className="rounded-lg border border-amber-200 bg-amber-500/10 p-3 text-[11px] text-amber-800">
          Kênh VietQR chuyển khoản hiện chưa được bật. Vui lòng mở trang Ví &amp; Nạp tiền hoặc liên hệ Admin.
        </div>
      ) : !deposit ? (
        <div className="space-y-2">
          {intentSyncPaused && (
            <p className="rounded-lg border border-amber-200 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-800">
              {intentPausedReason ||
                "Hãy điền đủ thông tin bắt buộc (*) ở trên trước khi tạo mã VietQR tự chốt đơn."}
            </p>
          )}
          <button
            type="button"
            disabled={creating || !loadedConfig || intentSyncPaused}
            onClick={() => void handleCreateQr()}
            className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-zinc-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {creating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Đang khóa mã đối soát VietQR...</span>
              </>
            ) : (
              <>
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  Lấy mã VietQR {recommendedAmount.toLocaleString("vi-VN")} ₫ ngay tại chỗ
                </span>
              </>
            )}
          </button>
        </div>
      ) : isDepositPaid ? (
        <div className="space-y-2.5 rounded-lg border border-emerald-200 bg-emerald-500/10 p-3 text-[11px] text-emerald-700">
          <p className="flex items-center gap-1.5 font-semibold text-emerald-700">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-emerald-400"
              aria-hidden="true"
            />
            <span>
              Đã cộng{" "}
              {(paidCreditedAmount ?? deposit.amount).toLocaleString("vi-VN")} ₫
              vào Ví an toàn!
            </span>
          </p>
          <p className="leading-relaxed text-slate-800">
            Mã chuyển khoản trước đó đã hoàn tất đối soát (đã ẩn QR để tránh quét trùng). Nếu đơn hàng cần nạp bù thêm{" "}
            <strong className="font-mono text-emerald-700 tabular-nums">
              {recommendedAmount.toLocaleString("vi-VN")} ₫
            </strong>
            , bạn có thể tạo mã VietQR mới bên dưới.
          </p>
          {safeShortfall > 0 && (
            <button
              type="button"
              disabled={creating || intentSyncPaused}
              onClick={() => void handleCreateQr()}
              className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              {creating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                Lấy mã VietQR mới cho {recommendedAmount.toLocaleString("vi-VN")} ₫
              </span>
            </button>
          )}
        </div>
      ) : isDepositClosed ? (
        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-500/10 p-3 text-[11px] text-amber-800">
          <p>
            Đơn nạp trước đó đã kết thúc ({liveDepositStatus}). Vui lòng lấy mã VietQR mới nếu bạn chưa chuyển khoản.
          </p>
          <button
            type="button"
            disabled={creating || intentSyncPaused}
            onClick={() => void handleCreateQr()}
            className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-md bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-zinc-950 transition hover:brightness-110 disabled:opacity-50"
          >
            {creating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              Lấy mã VietQR mới {recommendedAmount.toLocaleString("vi-VN")} ₫
            </span>
          </button>
        </div>
      ) : (
        <div className="space-y-2.5 rounded-lg border border-slate-200 bg-[var(--bg-primary)] p-3">
          {qrUrl && (
            <div className="flex flex-col items-center gap-2">
              <div className="qr-quiet-zone relative aspect-square w-48 overflow-hidden rounded-xl border border-slate-200 p-2">
                <Image
                  src={qrUrl}
                  alt="Mã VietQR nạp nhanh"
                  width={176}
                  height={176}
                  unoptimized
                  decoding="async"
                  onError={() => {
                    if (qrUrl) {
                      setFailedQrUrl(qrUrl);
                    }
                  }}
                  className={`h-full w-full object-contain transition duration-150 ${
                    qrDimmed ? "opacity-35 blur-[1.5px]" : "opacity-100"
                  }`}
                />
                {qrDimmed && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-50 p-2 text-center">
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 text-[11px] font-semibold text-slate-900 shadow-lg">
                      {creating || intentSyncState === "syncing" ? (
                        <Loader2
                          className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-400"
                          aria-hidden="true"
                        />
                      ) : (
                        <AlertCircle
                          className="h-3.5 w-3.5 shrink-0 text-amber-400"
                          aria-hidden="true"
                        />
                      )}
                      <span>
                        {creating
                          ? "Đang đổi mã QR mới..."
                          : intentSyncPaused
                            ? "Điền đủ ô bắt buộc (*)"
                            : intentSyncState === "error"
                              ? "Cần đồng bộ lại QR"
                              : "Đang khóa ưu đãi mới..."}
                      </span>
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={downloadingCard || qrDimmed || depositShortfallStale}
                onClick={() => void handleDownloadQrCard()}
                className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {downloadingCard ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : downloadedCardDone ? (
                  <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                ) : (
                  <Download className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                )}
                <span>
                  {downloadedCardDone
                    ? "Đã lưu thẻ ảnh VietQR (.PNG) vào máy!"
                    : "Tải thẻ ảnh QR về máy (Quét từ Ảnh)"}
                </span>
              </button>
            </div>
          )}

          {bankInfo && (
            <div className="space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Ngân hàng</span>
                <span className="font-semibold text-slate-900">
                  {bankInfo.bank_name || bankInfo.bank_code}
                </span>
              </div>
              {effectiveAccount && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Số tài khoản</span>
                  <button
                    type="button"
                    onClick={() =>
                      void copyValue("acc", effectiveAccount, "số tài khoản")
                    }
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1 font-mono font-semibold text-[var(--text-primary)] transition hover:border-emerald-200 hover:text-emerald-700 active:scale-[0.97] dark:border-slate-700 dark:hover:text-emerald-300 sm:min-h-10"
                  >
                    <span>{effectiveAccount}</span>
                    <TactileCopyIcon
                      copied={copiedKey === "acc"}
                      idleIcon={
                        <Copy className="h-3 w-3 text-slate-500" aria-hidden="true" />
                      }
                      copiedIcon={
                        <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                      }
                    />
                  </button>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Số tiền cần chuyển</span>
                <button
                  type="button"
                  onClick={() =>
                    void copyValue(
                      "amount",
                      String(deposit.amount),
                      "số tiền nguyên số"
                    )
                  }
                  aria-label={`Sao chép số tiền ${deposit.amount}`}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1 font-mono font-bold text-emerald-700 tabular-nums transition hover:border-emerald-200 hover:text-emerald-700 active:scale-[0.97] sm:min-h-10"
                >
                  <span>{deposit.amount.toLocaleString("vi-VN")} ₫</span>
                  <TactileCopyIcon
                    copied={copiedKey === "amount"}
                    idleIcon={
                      <Copy className="h-3 w-3 text-slate-500" aria-hidden="true" />
                    }
                    copiedIcon={
                      <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                    }
                  />
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Nội dung CK (bắt buộc)</span>
                <button
                  type="button"
                  onClick={() =>
                    void copyValue(
                      "note",
                      effectiveTransferMemo,
                      "nội dung chuyển khoản"
                    )
                  }
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-500/15 px-2.5 py-1 font-mono font-bold text-emerald-700 transition hover:bg-emerald-500/25 active:scale-[0.97] dark:border-emerald-500/30 dark:text-emerald-300 sm:min-h-10"
                >
                  <span>{effectiveTransferMemo}</span>
                  <TactileCopyIcon
                    copied={copiedKey === "note"}
                    idleIcon={<Copy className="h-3 w-3" aria-hidden="true" />}
                    copiedIcon={
                      <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                    }
                  />
                </button>
              </div>
            </div>
          )}

          {intentSyncPaused && (
            <p className="flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-800">
              <AlertCircle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400"
                aria-hidden="true"
              />
              <span>
                {intentPausedReason ||
                  "Tạm dừng đồng bộ đơn hàng: vui lòng điền đủ trường thông tin bắt buộc (*) trước khi quét QR."}
              </span>
            </p>
          )}

          {!intentSyncPaused && intentSyncState === "syncing" && (
            <p className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1.5 text-[11px] text-slate-600">
              <Loader2 className="h-3 w-3 shrink-0 animate-spin text-emerald-400" aria-hidden="true" />
              <span>Đang đồng bộ thông tin đơn hàng mới vào mã QR...</span>
            </p>
          )}
          {!intentSyncPaused && intentSyncState === "synced" && !isIntentDirty && (
            <p className="flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>Đã khóa đúng ưu đãi / thông tin đơn hàng vào mã QR hiện tại.</span>
            </p>
          )}
          {!intentSyncPaused && intentSyncState === "error" && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-rose-200 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-700"
            >
              <span className="inline-flex items-center gap-1.5">
                <AlertCircle
                  className="h-3.5 w-3.5 shrink-0 text-rose-400"
                  aria-hidden="true"
                />
                <span>
                  {intentSyncErrorMsg ||
                    "Lỗi mạng khi đồng bộ ưu đãi vào mã QR."}
                </span>
              </span>
              <button
                type="button"
                onClick={() =>
                  void flushIntentSyncNow(deposit.id, serializedCheckoutIntent)
                }
                className="inline-flex min-h-7 shrink-0 items-center gap-1 rounded bg-rose-500/25 px-2.5 py-1 font-semibold text-slate-900 transition hover:bg-rose-500/40"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>Thử đồng bộ lại</span>
              </button>
            </div>
          )}

          {bankWebhookOn && (
            <p className="flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-800 dark:border-emerald-500/30 dark:text-emerald-300">
              <span
                className="h-2 w-2 shrink-0 rounded-full bg-emerald-500 motion-safe:animate-pulse"
                aria-hidden="true"
              />
              <span>
                Tự động SePay: đang tự kiểm tra mỗi 3 giây &amp; chốt đơn ngay khi nhận tiền.
              </span>
            </p>
          )}

          <div className="grid gap-2 pt-1">
            {bankWebhookOn ? (
              <>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={checking || creating}
                    onClick={() => {
                      setFastPollUntilMs(Date.now() + 45_000);
                      void handleCheckNow();
                    }}
                    className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-[11px] font-bold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {checking ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {checking
                        ? "Đang kiểm tra sao kê..."
                        : "Đã chuyển khoản — Kiểm tra ngay"}
                    </span>
                  </button>

                  {!confirmedAt && (
                    <button
                      type="button"
                      disabled={cancelling || creating}
                      onClick={() => void handleCancelCurrentQr()}
                      className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1.5 text-[11px] font-medium text-slate-500 transition hover:border-rose-200 hover:text-rose-700 dark:border-slate-700 dark:text-slate-300 disabled:opacity-50"
                    >
                      {cancelling ? (
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Hủy mã QR</span>
                    </button>
                  )}
                </div>

                {!confirmedAt && (
                  <button
                    type="button"
                    disabled={
                      confirmingTransferred || intentSyncPaused || creating
                    }
                    onClick={() => void handleConfirmTransferred()}
                    className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 py-1.5 text-[11px] font-medium text-slate-600 transition hover:border-blue-300 hover:text-[#1447E6] dark:border-slate-700 dark:text-slate-300 disabled:opacity-50"
                  >
                    {confirmingTransferred ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      Chưa thấy tự cộng sau 2 phút? Báo Admin hỗ trợ
                    </span>
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={
                    confirmingTransferred ||
                    Boolean(confirmedAt) ||
                    intentSyncPaused ||
                    creating
                  }
                  onClick={() => void handleConfirmTransferred()}
                  className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-[11px] font-bold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-65"
                >
                  {confirmingTransferred ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : confirmedAt ? (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {confirmedAt
                      ? "Đã báo Admin kiểm tra — hệ thống đang tự check"
                      : "Tôi đã chuyển khoản — Báo hệ thống kiểm tra ngay"}
                  </span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={checking || creating}
                    onClick={() => void handleCheckNow()}
                    className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 py-1.5 text-[11px] font-medium text-slate-800 transition hover:border-emerald-200 hover:text-slate-900 dark:border-slate-700 dark:text-slate-200 disabled:opacity-50"
                  >
                    {checking ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Kiểm tra số dư</span>
                  </button>

                  {!confirmedAt && (
                    <button
                      type="button"
                      disabled={cancelling || creating}
                      onClick={() => void handleCancelCurrentQr()}
                      className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1.5 text-[11px] font-medium text-slate-500 transition hover:border-rose-200 hover:text-rose-700 dark:border-slate-700 dark:text-slate-300 disabled:opacity-50"
                    >
                      {cancelling ? (
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Hủy mã QR này</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          {depositAmountExcess && (
            <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-700">
              <p>
                Đơn sau ưu đãi chỉ cần nạp{" "}
                <strong className="font-mono text-emerald-700 tabular-nums">
                  {recommendedAmount.toLocaleString("vi-VN")} ₫
                </strong>{" "}
                (mã hiện tại {deposit.amount.toLocaleString("vi-VN")} ₫, phần dư giữ trong Ví).
              </p>
              <button
                type="button"
                disabled={creating || intentSyncPaused}
                onClick={() => void handleCreateQr(deposit.id)}
                className="inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-500/30 disabled:opacity-50"
              >
                {creating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <QrCode className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                )}
                <span>
                  Đổi mã QR đúng {recommendedAmount.toLocaleString("vi-VN")} ₫
                </span>
              </button>
            </div>
          )}

          {depositShortfallStale && (
            <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-500/10 p-2.5 text-[11px] text-amber-800">
              <p>
                Số tiền cần nạp đã thay đổi thành{" "}
                <strong className="font-mono tabular-nums">
                  {recommendedAmount.toLocaleString("vi-VN")} ₫
                </strong>{" "}
                (mã cũ {deposit.amount.toLocaleString("vi-VN")} ₫).
              </p>
              <button
                type="button"
                disabled={creating || intentSyncPaused}
                onClick={() =>
                  void handleCreateQr(!confirmedAt ? deposit.id : undefined)
                }
                className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-md bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-zinc-950 transition hover:brightness-110 disabled:opacity-50"
              >
                {creating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  Lấy mã VietQR mới cho {recommendedAmount.toLocaleString("vi-VN")} ₫
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {statusHint && (
        <p className="flex items-center gap-1.5 text-[11px] text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{statusHint}</span>
        </p>
      )}
      {errorMsg && (
        <p role="alert" className="text-[11px] text-rose-700">
          {errorMsg}
        </p>
      )}
    </div>
  );
}

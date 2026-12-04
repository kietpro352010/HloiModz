"use client";

import {
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  QrCode,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  confirmManualDepositTransferredAction,
  createManualDepositAction,
} from "@/app/(member)/deposit/actions";
import { pollCheckoutWalletStatusAction } from "@/app/(store)/store/[slug]/purchase-actions";
import { buildVietQrImageUrl } from "@/lib/payments/vietqr";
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
  onSufficientBalance: (newBalance: number) => void | Promise<void>;
  onIntentFulfilled?: (
    payload: FulfilledCheckoutIntentPayload
  ) => void | Promise<void>;
}

export function DirectQrCheckoutBox({
  shortfallAmount,
  requiredTotal,
  checkoutIntent = null,
  onSufficientBalance,
  onIntentFulfilled,
}: DirectQrCheckoutBoxProps) {
  const [deposit, setDeposit] = useState<Deposit | null>(null);
  const [bankInfo, setBankInfo] = useState<BankInfoSettings | null>(null);
  const [bankWebhookOn, setBankWebhookOn] = useState(false);
  const [loadedConfig, setLoadedConfig] = useState(false);
  const [minVnd, setMinVnd] = useState(10_000);
  const [creating, setCreating] = useState(false);
  const [confirmingTransferred, setConfirmingTransferred] = useState(false);
  const [confirmedAt, setConfirmedAt] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [statusHint, setStatusHint] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const hasAutoTriggeredRef = useRef(false);

  const safeShortfall = Math.max(0, Math.ceil(shortfallAmount));
  const recommendedAmount = roundUpToDepositStep(safeShortfall, minVnd, 10_000);
  const surplusAmount = Math.max(0, recommendedAmount - safeShortfall);

  const bankReady = Boolean(
    bankInfo &&
      (bankInfo.account_number.trim() !== "" ||
        (bankInfo.qr_image_url ?? "").trim() !== "")
  );
  const depositShortfallStale = Boolean(
    deposit && deposit.amount < safeShortfall
  );

  const handlePollOutcome = useCallback(
    async (res: Awaited<ReturnType<typeof pollCheckoutWalletStatusAction>>) => {
      if (!res.authenticated || hasAutoTriggeredRef.current) return false;
      if (
        (res.fulfilledOrderCode ||
          res.fulfilledBatchCode ||
          res.fulfilledOrderId) &&
        onIntentFulfilled
      ) {
        hasAutoTriggeredRef.current = true;
        setStatusHint("Đã nhận tiền & tự động chốt đơn thành công!");
        await onIntentFulfilled({
          fulfilledOrderId: res.fulfilledOrderId,
          fulfilledOrderCode: res.fulfilledOrderCode,
          fulfilledBatchCode: res.fulfilledBatchCode,
          balance: res.balance,
        });
        return true;
      }

      if (res.balance >= requiredTotal) {
        hasAutoTriggeredRef.current = true;
        setStatusHint(
          "Đã nhận tiền vào Ví — đang tự động hoàn tất đơn hàng..."
        );
        await onSufficientBalance(res.balance);
        return true;
      }

      if (res.depositStatus === "paid") {
        setStatusHint(
          `Đã cộng ${res.depositAmount?.toLocaleString("vi-VN") ?? ""} ₫ vào Ví (số dư hiện tại: ${res.balance.toLocaleString("vi-VN")} ₫).`
        );
      }
      return false;
    },
    [onIntentFulfilled, onSufficientBalance, requiredTotal]
  );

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
        res.balance >= requiredTotal &&
        !hasAutoTriggeredRef.current
      ) {
        hasAutoTriggeredRef.current = true;
        void onSufficientBalance(res.balance);
      }
    });
    return () => {
      active = false;
    };
  }, [requiredTotal, onSufficientBalance]);

  useEffect(() => {
    if (!deposit || deposit.status !== "pending") return;

    const timer = window.setInterval(() => {
      void pollCheckoutWalletStatusAction(deposit.id).then((res) => {
        void handlePollOutcome(res);
      });
    }, 6000);

    return () => {
      window.clearInterval(timer);
    };
  }, [deposit, handlePollOutcome]);

  const handleCreateQr = async () => {
    setCreating(true);
    setErrorMsg(null);
    setStatusHint(null);
    try {
      const res = await createManualDepositAction({
        amount: recommendedAmount,
        userNote: "Nạp nhanh trực tiếp tại màn thanh toán",
        checkoutIntent,
        suppressInitialAlert: true,
      });
      if (!res.ok || !res.deposit) {
        setErrorMsg(res.message);
        return;
      }
      hasAutoTriggeredRef.current = false;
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

  const handleConfirmTransferred = async () => {
    if (!deposit) return;
    setConfirmingTransferred(true);
    setErrorMsg(null);
    try {
      const res = await confirmManualDepositTransferredAction(deposit.id);
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setConfirmedAt(res.userConfirmedAt ?? new Date().toISOString());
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
      if (!done) {
        const remain = Math.max(0, requiredTotal - res.balance);
        setStatusHint(
          `Số dư hiện tại: ${res.balance.toLocaleString("vi-VN")} ₫ — còn thiếu ${remain.toLocaleString("vi-VN")} ₫.`
        );
      }
    } finally {
      setChecking(false);
    }
  };

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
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

  const qrUrl =
    deposit && bankInfo?.account_number
      ? (buildVietQrImageUrl({
          bankCode: bankInfo.bank_code,
          bankName: bankInfo.bank_name,
          accountNumber: bankInfo.account_number,
          accountHolder: bankInfo.account_holder,
          amount: deposit.amount,
          transferNote: transferCode,
        }) ?? safeStaticQrUrl)
      : deposit
        ? safeStaticQrUrl
        : null;

  return (
    <div
      data-testid="direct-qr-checkout-box"
      className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 text-xs"
    >
      <div className="space-y-1">
        <p className="inline-flex items-center gap-1.5 font-semibold text-emerald-200">
          <QrCode className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <span>Quét VietQR nạp bù &amp; tự chốt đơn ngay tại đây</span>
        </p>
        <p className="text-[11px] leading-relaxed text-zinc-300">
          {surplusAmount > 0 ? (
            <>
              Mệnh giá nạp chẵn 10k:{" "}
              <strong className="font-mono text-emerald-200 tabular-nums">
                {recommendedAmount.toLocaleString("vi-VN")} ₫
              </strong>{" "}
              (phần dư{" "}
              <strong className="font-mono text-emerald-200 tabular-nums">
                {surplusAmount.toLocaleString("vi-VN")} ₫
              </strong>{" "}
              giữ nguyên trong Ví để mua lần sau).
            </>
          ) : (
            <>
              Nạp đúng{" "}
              <strong className="font-mono text-emerald-200 tabular-nums">
                {recommendedAmount.toLocaleString("vi-VN")} ₫
              </strong>{" "}
              — tự động mở khóa đơn hàng ngay khi tiền vào Ví.
            </>
          )}
        </p>
      </div>

      {loadedConfig && !bankReady ? (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-200">
          Kênh VietQR chuyển khoản hiện chưa được bật. Vui lòng mở trang Ví &amp; Nạp tiền hoặc liên hệ Admin.
        </div>
      ) : !deposit ? (
        <button
          type="button"
          disabled={creating || !loadedConfig}
          onClick={() => void handleCreateQr()}
          className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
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
      ) : (
        <div className="space-y-2.5 rounded-lg border border-white/10 bg-[var(--bg-primary)] p-3">
          {qrUrl && (
            <div className="flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrUrl}
                alt="Mã VietQR nạp nhanh"
                className="h-44 w-44 rounded-lg border border-white/10 bg-white p-1.5 object-contain"
              />
            </div>
          )}

          {bankInfo && (
            <div className="space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-400">Ngân hàng</span>
                <span className="font-semibold text-white">
                  {bankInfo.bank_name || bankInfo.bank_code}
                </span>
              </div>
              {bankInfo.account_number && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-400">Số tài khoản</span>
                  <button
                    type="button"
                    onClick={() =>
                      void copyValue("acc", bankInfo.account_number)
                    }
                    className="inline-flex min-h-8 items-center gap-1 font-mono font-semibold text-white hover:text-emerald-300"
                  >
                    <span>{bankInfo.account_number}</span>
                    {copiedKey === "acc" ? (
                      <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3 w-3 text-zinc-400" aria-hidden="true" />
                    )}
                  </button>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-400">Số tiền cần chuyển</span>
                <span className="font-mono font-bold text-emerald-300 tabular-nums">
                  {deposit.amount.toLocaleString("vi-VN")} ₫
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-400">Nội dung CK (bắt buộc)</span>
                <button
                  type="button"
                  onClick={() => void copyValue("note", transferCode)}
                  className="inline-flex min-h-8 items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 font-mono font-bold text-emerald-200 hover:bg-emerald-500/25"
                >
                  <span>{transferCode}</span>
                  {copiedKey === "note" ? (
                    <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          )}

          <div className="grid gap-2 pt-1">
            <button
              type="button"
              disabled={confirmingTransferred || Boolean(confirmedAt)}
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
                  ? bankWebhookOn
                    ? "Đã ghi nhận — hệ thống đang tự đối soát sao kê (mỗi 6s)"
                    : "Đã báo Admin kiểm tra — hệ thống đang tự check (mỗi 6s)"
                  : "Tôi đã chuyển khoản — Báo hệ thống kiểm tra ngay"}
              </span>
            </button>

            <button
              type="button"
              disabled={checking}
              onClick={() => void handleCheckNow()}
              className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-[var(--bg-secondary)] px-3 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-emerald-400/40 hover:text-white disabled:opacity-50"
            >
              {checking ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Kiểm tra lại số dư ngay</span>
            </button>
          </div>

          {depositShortfallStale && (
            <div className="space-y-2 rounded-lg border border-amber-500/35 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
              <p>
                Số tiền cần nạp đã thay đổi thành{" "}
                <strong className="font-mono tabular-nums">
                  {recommendedAmount.toLocaleString("vi-VN")} ₫
                </strong>{" "}
                (mã cũ {deposit.amount.toLocaleString("vi-VN")} ₫).
              </p>
              <button
                type="button"
                disabled={creating}
                onClick={() => {
                  setDeposit(null);
                  setConfirmedAt(null);
                  void handleCreateQr();
                }}
                className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-md bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-zinc-950 transition hover:brightness-110 disabled:opacity-50"
              >
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  Lấy mã VietQR mới cho {recommendedAmount.toLocaleString("vi-VN")} ₫
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {statusHint && (
        <p className="flex items-center gap-1.5 text-[11px] text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{statusHint}</span>
        </p>
      )}
      {errorMsg && (
        <p role="alert" className="text-[11px] text-rose-300">
          {errorMsg}
        </p>
      )}
    </div>
  );
}

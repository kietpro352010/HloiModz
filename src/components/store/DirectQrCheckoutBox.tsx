"use client";

import {
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  QrCode,
  RefreshCw,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createManualDepositAction } from "@/app/(member)/deposit/actions";
import { pollCheckoutWalletStatusAction } from "@/app/(store)/store/[slug]/purchase-actions";
import { buildVietQrImageUrl } from "@/lib/payments/vietqr";
import type { Deposit } from "@/lib/supabase/types";
import type { BankInfoSettings } from "@/lib/validation/settings";

export interface DirectQrCheckoutBoxProps {
  shortfallAmount: number;
  requiredTotal: number;
  onSufficientBalance: (newBalance: number) => void | Promise<void>;
}

export function DirectQrCheckoutBox({
  shortfallAmount,
  requiredTotal,
  onSufficientBalance,
}: DirectQrCheckoutBoxProps) {
  const [deposit, setDeposit] = useState<Deposit | null>(null);
  const [bankInfo, setBankInfo] = useState<BankInfoSettings | null>(null);
  const [loadedConfig, setLoadedConfig] = useState(false);
  const [minVnd, setMinVnd] = useState(10_000);
  const [creating, setCreating] = useState(false);
  const [checking, setChecking] = useState(false);
  const [statusHint, setStatusHint] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const hasAutoTriggeredRef = useRef(false);

  const recommendedAmount = Math.max(minVnd, shortfallAmount);
  const bankReady = Boolean(
    bankInfo &&
      (bankInfo.account_number.trim() !== "" ||
        (bankInfo.qr_image_url ?? "").trim() !== "")
  );
  const depositShortfallStale = Boolean(
    deposit && deposit.amount < shortfallAmount
  );

  useEffect(() => {
    let active = true;
    hasAutoTriggeredRef.current = false;
    void pollCheckoutWalletStatusAction().then((res) => {
      if (!active) return;
      setBankInfo(res.bankInfo);
      setMinVnd(res.depositMinVnd);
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
        if (!res.authenticated) return;
        if (res.balance >= requiredTotal) {
          if (!hasAutoTriggeredRef.current) {
            hasAutoTriggeredRef.current = true;
            setStatusHint(
              "Đã nhận tiền vào Ví — đang tự động hoàn tất đơn hàng..."
            );
            void onSufficientBalance(res.balance);
          }
        } else if (res.depositStatus === "paid") {
          setStatusHint(
            `Đã cộng ${res.depositAmount?.toLocaleString("vi-VN") ?? ""} ₫ vào Ví (số dư hiện tại: ${res.balance.toLocaleString("vi-VN")} ₫).`
          );
        }
      });
    }, 6000);

    return () => {
      window.clearInterval(timer);
    };
  }, [deposit, requiredTotal, onSufficientBalance]);

  const handleCreateQr = async () => {
    setCreating(true);
    setErrorMsg(null);
    setStatusHint(null);
    try {
      const res = await createManualDepositAction({
        amount: recommendedAmount,
        userNote: "Nạp nhanh 1 bước từ thanh toán đơn hàng",
      });
      if (!res.ok || !res.deposit) {
        setErrorMsg(res.message);
        return;
      }
      hasAutoTriggeredRef.current = false;
      setDeposit(res.deposit);
      const poll = await pollCheckoutWalletStatusAction(res.deposit.id);
      setBankInfo(poll.bankInfo);
    } catch {
      setErrorMsg("Không thể tạo mã QR thanh toán lúc này.");
    } finally {
      setCreating(false);
    }
  };

  const handleCheckNow = async () => {
    setChecking(true);
    setStatusHint(null);
    try {
      const res = await pollCheckoutWalletStatusAction(deposit?.id);
      if (!res.authenticated) return;
      if (res.balance >= requiredTotal) {
        if (!hasAutoTriggeredRef.current) {
          hasAutoTriggeredRef.current = true;
          setStatusHint("Số dư đã đủ — đang hoàn tất thanh toán...");
          await onSufficientBalance(res.balance);
        }
      } else {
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

  const qrUrl =
    deposit && bankInfo?.account_number
      ? (buildVietQrImageUrl({
          bankCode: bankInfo.bank_code,
          bankName: bankInfo.bank_name,
          accountNumber: bankInfo.account_number,
          accountHolder: bankInfo.account_holder,
          amount: deposit.amount,
          transferNote: deposit.transfer_note ?? deposit.app_trans_id,
        }) ?? safeStaticQrUrl)
      : deposit
        ? safeStaticQrUrl
        : null;

  return (
    <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="inline-flex items-center gap-1.5 font-semibold text-emerald-200">
            <QrCode className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <span>Quét VietQR nạp nhanh đúng phần thiếu (1 bước)</span>
          </p>
          <p className="mt-0.5 text-[11px] text-slate-300">
            Chuyển dư sẽ tự giữ lại trong Ví; chuyển thiếu hệ thống vẫn cộng đúng số tiền thực nhận.
          </p>
        </div>
      </div>

      {loadedConfig && !bankReady ? (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-200">
          Kênh VietQR / chuyển khoản hiện chưa được cấu hình. Vui lòng nạp ví qua trang Nạp tiền hoặc liên hệ Admin.
        </div>
      ) : !deposit ? (
        <button
          type="button"
          disabled={creating || !loadedConfig}
          onClick={() => void handleCreateQr()}
          className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 transition hover:brightness-110 disabled:opacity-50"
        >
          {creating ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span>Đang tạo mã VietQR...</span>
            </>
          ) : (
            <>
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Tạo mã VietQR {recommendedAmount.toLocaleString("vi-VN")} ₫ ngay tại đây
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
                <span className="text-slate-400">Ngân hàng</span>
                <span className="font-semibold text-white">
                  {bankInfo.bank_name || bankInfo.bank_code}
                </span>
              </div>
              {bankInfo.account_number && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Số tài khoản</span>
                  <button
                    type="button"
                    onClick={() =>
                      void copyValue("acc", bankInfo.account_number)
                    }
                    className="inline-flex items-center gap-1 font-mono font-semibold text-white hover:text-emerald-300"
                  >
                    <span>{bankInfo.account_number}</span>
                    {copiedKey === "acc" ? (
                      <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3 w-3 text-slate-400" aria-hidden="true" />
                    )}
                  </button>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Số tiền cần chuyển</span>
                <span className="font-mono font-bold text-emerald-300">
                  {deposit.amount.toLocaleString("vi-VN")} ₫
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Nội dung CK (bắt buộc)</span>
                <button
                  type="button"
                  onClick={() =>
                    void copyValue(
                      "note",
                      deposit.transfer_note ?? deposit.app_trans_id
                    )
                  }
                  className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 font-mono font-bold text-emerald-200 hover:bg-emerald-500/25"
                >
                  <span>{deposit.transfer_note ?? deposit.app_trans_id}</span>
                  {copiedKey === "note" ? (
                    <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={checking}
            onClick={() => void handleCheckNow()}
            className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
          >
            {checking ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Tôi đã chuyển khoản — Kiểm tra ngay (tự check mỗi 6s)</span>
          </button>

          {depositShortfallStale && (
            <div className="space-y-2 rounded-lg border border-amber-500/35 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
              <p>
                Số tiền cần nạp đã tăng lên{" "}
                <strong>{recommendedAmount.toLocaleString("vi-VN")} ₫</strong> (mã cũ{" "}
                {deposit.amount.toLocaleString("vi-VN")} ₫).
              </p>
              <button
                type="button"
                disabled={creating}
                onClick={() => {
                  setDeposit(null);
                  void handleCreateQr();
                }}
                className="inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-md bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-slate-950 transition hover:brightness-110 disabled:opacity-50"
              >
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  Tạo mã QR mới cho {recommendedAmount.toLocaleString("vi-VN")} ₫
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

"use client";

import {
  AlertCircle,
  Loader2,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import { purchaseProductAction } from "@/app/(store)/store/[slug]/purchase-actions";
import { MAX_PURCHASE_QUANTITY } from "@/lib/validation/order";

export interface PurchaseModalProps {
  productId: string;
  productName: string;
  productSlug: string;
  unitPrice: number;
  availableKeys: number;
  currentBalance: number;
  maxPerOrder?: number;
  productMode?: "paid_manual" | "paid_auto";
}

function createIdempotencyKey(): string {
  return crypto.randomUUID();
}

export function PurchaseModal({
  productId,
  productName,
  productSlug,
  unitPrice,
  availableKeys,
  currentBalance,
  maxPerOrder = MAX_PURCHASE_QUANTITY,
  productMode = "paid_auto",
}: PurchaseModalProps) {
  const router = useRouter();
  const titleId = useId();
  const descriptionId = useId();
  const noteId = useId();

  const [isOpen, setIsOpen] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [customerNote, setCustomerNote] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const submitLockRef = useRef(false);

  const isManualMode = productMode === "paid_manual";
  const effectiveMax = isManualMode
    ? Math.max(0, Math.min(maxPerOrder, MAX_PURCHASE_QUANTITY))
    : Math.max(0, Math.min(maxPerOrder, availableKeys, MAX_PURCHASE_QUANTITY));
  const clampedQuantity =
    effectiveMax > 0 ? Math.min(Math.max(1, quantity), effectiveMax) : 1;
  const totalAmount = unitPrice * clampedQuantity;
  const remainingBalance = currentBalance - totalAmount;
  const insufficientBalance = remainingBalance < 0;
  const quickQuantityPresets =
    effectiveMax > 1
      ? Array.from(
          new Set(
            [1, 2, 5, effectiveMax].filter((q) => q >= 1 && q <= effectiveMax)
          )
        )
      : [];

  const openModal = () => {
    setQuantity(1);
    setCustomerNote("");
    setErrorMsg(null);
    setIdempotencyKey(createIdempotencyKey());
    setIsOpen(true);
  };

  const closeModal = useCallback(() => {
    if (isPending || submitLockRef.current) return;
    setIsOpen(false);
    setErrorMsg(null);
    requestAnimationFrame(() => {
      triggerRef.current?.focus();
    });
  }, [isPending]);

  const updateQuantity = (nextQuantity: number) => {
    if (isPending || submitLockRef.current || effectiveMax < 1) return;
    const bounded = Math.min(Math.max(1, nextQuantity), effectiveMax);
    if (bounded === clampedQuantity) return;
    setQuantity(bounded);
    setErrorMsg(null);
    setIdempotencyKey(createIdempotencyKey());
  };

  useEffect(() => {
    if (!isOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = requestAnimationFrame(() => {
      const container = dialogRef.current;
      if (!container) return;
      const firstFocusable = container.querySelector<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      (firstFocusable ?? container).focus();
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeModal();
        return;
      }

      if (e.key === "Tab") {
        const container = dialogRef.current;
        if (!container) return;
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!first || !last) return;

        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      cancelAnimationFrame(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, closeModal]);

  const handleConfirmPurchase = () => {
    if (
      isPending ||
      submitLockRef.current ||
      insufficientBalance ||
      effectiveMax < 1
    ) {
      return;
    }

    const activeKey = idempotencyKey || createIdempotencyKey();
    if (!idempotencyKey) {
      setIdempotencyKey(activeKey);
    }

    setErrorMsg(null);
    submitLockRef.current = true;

    startTransition(async () => {
      try {
        const trimmedNote = customerNote.trim();
        const result = await purchaseProductAction({
          productId,
          productSlug,
          quantity: clampedQuantity,
          idempotencyKey: activeKey,
          ...(isManualMode && trimmedNote ? { customerNote: trimmedNote } : {}),
        });

        if (!result.ok) {
          setErrorMsg(result.error);
          return;
        }

        setIsOpen(false);
        router.push(`/orders/${result.data.orderCode}`);
      } catch {
        setErrorMsg(
          "Không thể kết nối máy chủ thanh toán. Vui lòng thử lại."
        );
      } finally {
        submitLockRef.current = false;
      }
    });
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={openModal}
        disabled={effectiveMax < 1}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <ShoppingBag className="h-4 w-4" aria-hidden="true" />
        <span>Mua ngay</span>
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              closeModal();
            }
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
            tabIndex={-1}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-white/15 bg-[var(--bg-secondary)] p-5 text-[var(--text-primary)] shadow-2xl outline-none sm:p-6"
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <h2 id={titleId} className="text-lg font-bold text-[var(--text-primary)]">
                  {isManualMode ? "Xác nhận đặt mua (Duyệt tay)" : "Xác nhận mua License Key"}
                </h2>
                <p id={descriptionId} className="mt-1 text-xs text-slate-400">
                  {isManualMode
                    ? "Thanh toán bằng số dư ví, Admin sẽ kiểm tra và cấp mã thủ công."
                    : "Thanh toán trực tiếp bằng số dư ví, bàn giao key ngay lập tức."}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                disabled={isPending}
                aria-label="Đóng hộp thoại mua hàng"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[var(--bg-primary)] text-slate-300 transition-colors hover:border-white/25 hover:text-white disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5 space-y-2">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {productName}
                </p>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Đơn giá</span>
                  <span className="font-mono font-semibold text-slate-200 tabular-nums">
                    {unitPrice.toLocaleString("vi-VN")} ₫
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="block text-xs font-medium text-slate-200">
                      Số lượng mua
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {isManualMode
                        ? `Tối đa ${effectiveMax} gói/lần (Admin duyệt thủ công)`
                        : `Tối đa ${effectiveMax} key/lần (còn ${availableKeys} key)`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateQuantity(clampedQuantity - 1)}
                      disabled={isPending || clampedQuantity <= 1}
                      aria-label="Giảm số lượng"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[var(--bg-secondary)] text-slate-200 transition-colors hover:border-white/25 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Minus className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <span
                      data-testid="purchase-quantity"
                      aria-live="polite"
                      className="min-w-8 text-center font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums"
                    >
                      {clampedQuantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(clampedQuantity + 1)}
                      disabled={isPending || clampedQuantity >= effectiveMax}
                      aria-label="Tăng số lượng"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[var(--bg-secondary)] text-slate-200 transition-colors hover:border-white/25 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {quickQuantityPresets.length > 1 && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2.5">
                    <span className="mr-1 text-[11px] text-slate-400">
                      Chọn nhanh:
                    </span>
                    {quickQuantityPresets.map((preset) => {
                      const active = clampedQuantity === preset;
                      const isMaxPreset =
                        preset === effectiveMax && ![1, 2, 5].includes(preset);
                      return (
                        <button
                          key={preset}
                          type="button"
                          disabled={isPending}
                          onClick={() => updateQuantity(preset)}
                          className={`rounded-lg border px-2 py-0.5 font-mono text-[11px] font-semibold transition ${
                            active
                              ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-white"
                              : "border-white/10 bg-[var(--bg-secondary)] text-slate-300 hover:border-white/25 hover:text-white"
                          }`}
                        >
                          {isMaxPreset ? `Tối đa (${preset})` : `x${preset}`}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {isManualMode && (
                <>
                  <div className="flex items-start gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3.5 text-xs leading-relaxed text-sky-200">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
                    <p>
                      Đơn hàng sẽ ở trạng thái <strong>Chờ Admin duyệt</strong> sau khi trừ số dư ví. Admin sẽ cấp mã hoặc hoàn tiền 100% nếu hết suất.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor={noteId}
                        className="text-xs font-medium text-slate-200"
                      >
                        Ghi chú cho Admin / Thông tin tài khoản kích hoạt
                      </label>
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {customerNote.length}/500
                      </span>
                    </div>
                    <textarea
                      id={noteId}
                      rows={3}
                      maxLength={500}
                      disabled={isPending}
                      value={customerNote}
                      onChange={(e) => setCustomerNote(e.target.value)}
                      placeholder="Nhập UID, email tài khoản kích hoạt hoặc yêu cầu riêng (không bắt buộc)..."
                      className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-slate-500 disabled:opacity-60"
                    />
                  </div>
                </>
              )}

              <div className="space-y-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Tổng thanh toán</span>
                  <span className="font-mono text-base font-bold text-[var(--text-primary)] tabular-nums">
                    {totalAmount.toLocaleString("vi-VN")} ₫
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Số dư ví hiện tại</span>
                  <span className="font-mono font-medium text-slate-200 tabular-nums">
                    {currentBalance.toLocaleString("vi-VN")} ₫
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-white/10 pt-2">
                  <span className="text-slate-400">Số dư còn lại sau mua</span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      insufficientBalance ? "text-rose-400" : "text-emerald-400"
                    }`}
                  >
                    {remainingBalance.toLocaleString("vi-VN")} ₫
                  </span>
                </div>
              </div>

              {insufficientBalance && (
                <div
                  role="alert"
                  className="space-y-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                    <p>
                      Số dư ví hiện tại không đủ để thanh toán{" "}
                      <span className="font-mono font-semibold">
                        {totalAmount.toLocaleString("vi-VN")} ₫
                      </span>{" "}
                      (còn thiếu{" "}
                      <span className="font-mono font-semibold">
                        {Math.abs(remainingBalance).toLocaleString("vi-VN")} ₫
                      </span>
                      ).
                    </p>
                  </div>
                  <Link
                    href={`/deposit?amount=${Math.abs(remainingBalance)}`}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/20 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-primary)]/30"
                  >
                    <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      Nạp thêm {Math.abs(remainingBalance).toLocaleString("vi-VN")} ₫ vào ví
                    </span>
                  </Link>
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={isPending}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/10 bg-[var(--bg-primary)] px-4 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleConfirmPurchase}
                  disabled={isPending || insufficientBalance || effectiveMax < 1}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Đang thanh toán...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      <span>Xác nhận thanh toán</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

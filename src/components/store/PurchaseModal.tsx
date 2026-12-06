"use client";

import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Flame,
  Loader2,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tag,
  TicketPercent,
  Wallet,
  Wrench,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  pollCheckoutWalletStatusAction,
  purchaseProductAction,
  validateCouponPreviewAction,
} from "@/app/(store)/store/[slug]/purchase-actions";
import { InlineQuickAuth } from "@/components/auth/InlineQuickAuth";
import { DirectQrCheckoutBox } from "@/components/store/DirectQrCheckoutBox";
import { isSensitiveServiceField } from "@/lib/store/cart";
import type {
  Json,
  PublicHintCoupon,
  ServiceFieldConfig,
  VolumeTierConfig,
} from "@/lib/supabase/types";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";
import {
  roundUpToDepositStep,
  safeRandomUUID,
} from "@/lib/utils/product-media";
import {
  MAX_PURCHASE_QUANTITY,
  type CouponPreviewSuccessData,
} from "@/lib/validation/order";

export interface PurchaseModalProps {
  productId: string;
  productName: string;
  productSlug: string;
  unitPrice: number;
  availableKeys: number;
  currentBalance: number;
  maxPerOrder?: number;
  productMode?: "paid_manual" | "paid_auto" | "service";
  publicCoupons?: PublicHintCoupon[];
  isAuthenticated?: boolean;
  serviceFields?: ServiceFieldConfig[];
  slaHours?: number | null;
  slaLabel?: string;
  volumeTiers?: VolumeTierConfig[];
  allowPreorder?: boolean;
  isFixedAuto?: boolean;
  hasFiniteStock?: boolean;
  flashSalePrice?: number | null;
  flashSaleEndsAt?: string | null;
  triggerLabel?: string;
  triggerClassName?: string;
}

function createIdempotencyKey(): string {
  return safeRandomUUID();
}

export const PURCHASE_MODAL_OPEN_EVENT = "hloi:open-purchase-modal";

export interface VolumeTierQuickSelectProps {
  productId: string;
  volumeTiers: VolumeTierConfig[];
  isAvailable: boolean;
  maxPurchasableQty?: number | null;
}

export function VolumeTierQuickSelect({
  productId,
  volumeTiers,
  isAvailable,
  maxPurchasableQty = null,
}: VolumeTierQuickSelectProps) {
  if (volumeTiers.length === 0) return null;

  const handleSelectTier = (minQty: number) => {
    if (!isAvailable || typeof window === "undefined") return;
    if (typeof maxPurchasableQty === "number" && minQty > maxPurchasableQty) {
      return;
    }
    window.dispatchEvent(
      new CustomEvent(PURCHASE_MODAL_OPEN_EVENT, {
        detail: { productId, quantity: minQty },
      })
    );
  };

  return (
    <div className="vault-surface space-y-2 rounded-xl border border-[var(--accent-primary)]/25 bg-[var(--bg-primary)] p-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent-text)]">
          <Tag
            className="h-3.5 w-3.5 text-[var(--accent-primary)]"
            aria-hidden="true"
          />
          <span>Bảng giá sỉ theo số lượng</span>
        </p>
        {isAvailable && (
          <span className="text-[10px] text-zinc-400">
            Chạm để chọn nhanh số lượng
          </span>
        )}
      </div>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {volumeTiers.map((tier) => {
          const exceedsStock =
            typeof maxPurchasableQty === "number" &&
            tier.min_qty > maxPurchasableQty;

          if (!isAvailable || exceedsStock) {
            return (
              <button
                key={tier.min_qty}
                type="button"
                disabled
                aria-disabled="true"
                className="flex min-h-10 cursor-not-allowed items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[var(--bg-secondary)]/60 px-2.5 py-1.5 text-left opacity-55"
              >
                <span className="min-w-0">
                  <span className="block text-zinc-400">
                    Từ x{tier.min_qty} gói
                  </span>
                  {exceedsStock && maxPurchasableQty !== null && (
                    <span className="block text-[10px] text-amber-300/90 tabular-nums">
                      (Còn {maxPurchasableQty} sản phẩm)
                    </span>
                  )}
                </span>
                <span className="shrink-0 font-mono font-bold text-zinc-400 tabular-nums">
                  {tier.unit_price.toLocaleString("vi-VN")} ₫/gói
                </span>
              </button>
            );
          }

          return (
            <button
              key={tier.min_qty}
              type="button"
              onClick={() => handleSelectTier(tier.min_qty)}
              className="flex min-h-10 items-center justify-between rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-2.5 py-1.5 text-left transition hover:border-[var(--accent-primary)]/50 hover:bg-white/[0.04]"
            >
              <span className="font-medium text-zinc-200">
                Từ x{tier.min_qty} gói
              </span>
              <span className="font-mono font-bold text-emerald-300 tabular-nums">
                {tier.unit_price.toLocaleString("vi-VN")} ₫/gói
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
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
  publicCoupons = [],
  isAuthenticated = true,
  serviceFields = [],
  slaHours = null,
  slaLabel = "",
  volumeTiers = [],
  allowPreorder = false,
  isFixedAuto = false,
  hasFiniteStock = false,
  flashSalePrice = null,
  flashSaleEndsAt = null,
  triggerLabel,
  triggerClassName,
}: PurchaseModalProps) {
  const router = useRouter();
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const descriptionId = `${baseId}-desc`;
  const noteId = `${baseId}-note`;
  const couponInputId = `${baseId}-coupon`;

  const [isOpen, setIsOpen] = useState(false);
  const [liveAuth, setLiveAuth] = useState(isAuthenticated);
  const [liveBalance, setLiveBalance] = useState(currentBalance);
  const [quantity, setQuantity] = useState(1);
  const [customerNote, setCustomerNote] = useState("");
  const [serviceInputs, setServiceInputs] = useState<Record<string, string>>({});
  const [revealedServiceFields, setRevealedServiceFields] = useState<
    Record<string, boolean>
  >({});
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] =
    useState<CouponPreviewSuccessData | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponMsg, setCouponMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [walletCreditedNotice, setWalletCreditedNotice] = useState<
    string | null
  >(null);
  const [priceExpiredNotice, setPriceExpiredNotice] = useState<string | null>(
    null
  );
  const [, setPriceClockTick] = useState(0);
  const [isPending, startTransition] = useTransition();

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const pointerDownOnBackdropRef = useRef(false);
  const submitLockRef = useRef(false);

  const isManualMode = productMode === "paid_manual";
  const isServiceMode = productMode === "service";
  const effectiveAllowPreorder = !isFixedAuto && allowPreorder;
  const effectiveMax =
    isManualMode || isServiceMode || isFixedAuto
      ? hasFiniteStock
        ? Math.max(0, Math.min(maxPerOrder, availableKeys, MAX_PURCHASE_QUANTITY))
        : Math.max(0, Math.min(maxPerOrder, MAX_PURCHASE_QUANTITY))
      : effectiveAllowPreorder
        ? Math.max(0, Math.min(maxPerOrder, MAX_PURCHASE_QUANTITY))
        : Math.max(
            0,
            Math.min(maxPerOrder, availableKeys, MAX_PURCHASE_QUANTITY)
          );
  const clampedQuantity =
    effectiveMax > 0 ? Math.min(Math.max(1, quantity), effectiveMax) : 1;

  const isPreorderFlow =
    productMode === "paid_auto" &&
    !isFixedAuto &&
    effectiveAllowPreorder &&
    clampedQuantity > availableKeys;
  const isDeferredFulfillment =
    isManualMode || isServiceMode || isPreorderFlow;

  const priceResolution = resolveEffectiveUnitPriceClient(
    {
      price: unitPrice,
      flash_sale_price: flashSalePrice,
      flash_sale_ends_at: flashSaleEndsAt,
      volume_tiers: volumeTiers,
    },
    clampedQuantity
  );
  const effectiveUnitPrice = priceResolution.unitPrice;
  const subtotalAmount = effectiveUnitPrice * clampedQuantity;
  const discountAmount =
    appliedCoupon && appliedCoupon.subtotalAmount === subtotalAmount
      ? appliedCoupon.discountAmount
      : 0;
  const totalAmount = Math.max(0, subtotalAmount - discountAmount);
  const remainingBalance = liveBalance - totalAmount;
  const insufficientBalance = liveAuth && remainingBalance < 0;
  const shortfallAbs = Math.max(0, Math.abs(remainingBalance));
  const roundedDepositAmount = roundUpToDepositStep(shortfallAbs, 10_000, 10_000);

  const missingRequiredServiceField =
    isServiceMode &&
    serviceFields.some(
      (field) =>
        field.required !== false && !(serviceInputs[field.id] ?? "").trim()
    );

  const nextVolumeTierUpsell = useMemo(() => {
    for (const tier of volumeTiers) {
      if (
        tier.min_qty > clampedQuantity &&
        tier.min_qty <= effectiveMax &&
        tier.unit_price < effectiveUnitPrice &&
        tier.min_qty - clampedQuantity <= 3
      ) {
        return tier;
      }
    }
    return null;
  }, [volumeTiers, clampedQuantity, effectiveMax, effectiveUnitPrice]);

  const quickQuantityPresets =
    effectiveMax > 1
      ? Array.from(
          new Set(
            [
              1,
              2,
              5,
              effectiveMax,
              ...volumeTiers.map((t) => t.min_qty),
            ].filter((q) => q >= 1 && q <= effectiveMax)
          )
        ).sort((a, b) => a - b)
      : [];

  const applyCouponCode = useCallback(
    async (rawCode: string, qtyOverride?: number) => {
      const cleanCode = rawCode.trim().toUpperCase();
      if (!cleanCode) {
        setAppliedCoupon(null);
        setCouponMsg(null);
        return;
      }

      setCouponInput(cleanCode);
      setCouponLoading(true);
      setCouponMsg(null);
      setErrorMsg(null);

      try {
        const res = await validateCouponPreviewAction({
          couponCode: cleanCode,
          productId,
          quantity: qtyOverride ?? clampedQuantity,
        });

        if (!res.ok) {
          setAppliedCoupon(null);
          setCouponMsg({ type: "error", text: res.error });
          return;
        }

        setAppliedCoupon(res.data);
        setIdempotencyKey(createIdempotencyKey());
        setCouponMsg({
          type: "success",
          text: `Đã áp dụng mã ${res.data.code} (-${res.data.discountAmount.toLocaleString("vi-VN")} ₫).`,
        });
      } catch {
        setAppliedCoupon(null);
        setCouponMsg({
          type: "error",
          text: "Không thể kiểm tra mã giảm giá lúc này.",
        });
      } finally {
        setCouponLoading(false);
      }
    },
    [productId, clampedQuantity]
  );

  // Schedule exact recomputation when an active Flash Sale expires while modal is open
  useEffect(() => {
    if (!isOpen || !priceResolution.isFlashSaleActive) return;
    const endMs = priceResolution.flashSaleEndsAtMs;
    if (endMs === null) return;
    const delayMs = Math.max(0, endMs - Date.now()) + 60;
    if (delayMs > 86_400_000) return;

    const timer = window.setTimeout(() => {
      setPriceClockTick((n) => n + 1);
      setIdempotencyKey(createIdempotencyKey());
      setPriceExpiredNotice(
        "Khung giờ Flash Sale vừa kết thúc — đơn giá đã được cập nhật về mức hiện hành. Vui lòng kiểm tra lại tổng tiền trước khi xác nhận."
      );
      if (appliedCoupon) {
        void applyCouponCode(appliedCoupon.code, clampedQuantity);
      }
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    isOpen,
    priceResolution.isFlashSaleActive,
    priceResolution.flashSaleEndsAtMs,
    appliedCoupon,
    applyCouponCode,
    clampedQuantity,
  ]);

  const clearCoupon = () => {
    setCouponInput("");
    setAppliedCoupon(null);
    setCouponMsg(null);
    setIdempotencyKey(createIdempotencyKey());
  };

  const openModalWithQuantity = useCallback(
    (initialQuantity = 1) => {
      const boundedInitial =
        effectiveMax > 0
          ? Math.min(Math.max(1, initialQuantity), effectiveMax)
          : 1;
      setLiveAuth(isAuthenticated);
      setLiveBalance(currentBalance);
      setQuantity(boundedInitial);
      setCustomerNote("");
      setServiceInputs({});
      setCouponInput("");
      setAppliedCoupon(null);
      setCouponMsg(null);
      setCouponLoading(false);
      setErrorMsg(null);
      setWalletCreditedNotice(null);
      setPriceExpiredNotice(null);
      setPriceClockTick((n) => n + 1);
      setIdempotencyKey(createIdempotencyKey());
      setIsOpen(true);
    },
    [effectiveMax, isAuthenticated, currentBalance]
  );

  const openModal = () => {
    openModalWithQuantity(1);
  };

  useEffect(() => {
    if (effectiveMax < 1) return;
    const handleExternalOpen = (event: Event) => {
      const custom = event as CustomEvent<{
        productId?: string;
        quantity?: number;
      }>;
      if (custom.detail?.productId !== productId) return;
      const requestedQty =
        typeof custom.detail.quantity === "number" &&
        Number.isFinite(custom.detail.quantity)
          ? custom.detail.quantity
          : 1;
      openModalWithQuantity(requestedQty);
    };
    window.addEventListener(PURCHASE_MODAL_OPEN_EVENT, handleExternalOpen);
    return () => {
      window.removeEventListener(PURCHASE_MODAL_OPEN_EVENT, handleExternalOpen);
    };
  }, [effectiveMax, productId, openModalWithQuantity]);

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
    if (appliedCoupon) {
      void applyCouponCode(appliedCoupon.code, bounded);
    }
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
        if (document.querySelector("dialog[open]")) return;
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

  const executePurchase = useCallback(() => {
    if (isPending || submitLockRef.current || effectiveMax < 1) {
      return;
    }

    if (missingRequiredServiceField) {
      setErrorMsg(
        "Vui lòng điền đầy đủ các trường thông tin dịch vụ bắt buộc (*)."
      );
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
          expectedTotalAmount: totalAmount,
          ...(isDeferredFulfillment && trimmedNote
            ? { customerNote: trimmedNote }
            : {}),
          ...(appliedCoupon ? { couponCode: appliedCoupon.code } : {}),
          ...(isServiceMode ? { serviceInputs } : {}),
        });

        if (!result.ok) {
          setPriceClockTick((n) => n + 1);
          setIdempotencyKey(createIdempotencyKey());
          setErrorMsg(result.error);
          router.refresh();
          return;
        }

        setIsOpen(false);
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("hloi:wallet-balance-sync", {
              detail: { balance: result.data.balanceAfter },
            })
          );
        }
        router.push(`/orders/${result.data.orderCode}`);
      } catch {
        setErrorMsg(
          "Không thể kết nối máy chủ thanh toán. Vui lòng thử lại."
        );
      } finally {
        submitLockRef.current = false;
      }
    });
  }, [
    isPending,
    effectiveMax,
    missingRequiredServiceField,
    idempotencyKey,
    customerNote,
    productId,
    productSlug,
    clampedQuantity,
    totalAmount,
    isDeferredFulfillment,
    appliedCoupon,
    isServiceMode,
    serviceInputs,
    router,
  ]);

  const handleConfirmPurchase = () => {
    if (!liveAuth || insufficientBalance) return;
    executePurchase();
  };

  const handleQuickAuthenticated = async () => {
    const status = await pollCheckoutWalletStatusAction();
    if (status.authenticated) {
      setLiveAuth(true);
      setLiveBalance(status.balance);
      router.refresh();
    }
  };

  const singleCheckoutIntent = useMemo<Json>(
    () => ({
      kind: "single",
      product_id: productId,
      quantity: clampedQuantity,
      customer_note: isDeferredFulfillment ? customerNote.trim() : "",
      coupon_code: appliedCoupon?.code ?? null,
      service_inputs: isServiceMode ? serviceInputs : {},
      expected_total_amount: totalAmount,
    }),
    [
      productId,
      clampedQuantity,
      isDeferredFulfillment,
      customerNote,
      appliedCoupon,
      isServiceMode,
      serviceInputs,
      totalAmount,
    ]
  );

  const defaultCtaLabel =
    triggerLabel ||
    (isServiceMode
      ? "Đặt dịch vụ ngay"
      : isPreorderFlow
        ? "Đặt trước ngay"
        : "Mua ngay");

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={openModal}
        disabled={effectiveMax < 1}
        className={
          triggerClassName ||
          "inline-flex h-11 w-full shrink-0 whitespace-nowrap items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-4 text-sm font-semibold text-white transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
        }
      >
        <ShoppingBag className="h-4 w-4" aria-hidden="true" />
        <span>{defaultCtaLabel}</span>
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onPointerDown={(e) => {
            pointerDownOnBackdropRef.current = e.target === e.currentTarget;
          }}
          onClick={(e) => {
            if (
              e.target === e.currentTarget &&
              pointerDownOnBackdropRef.current
            ) {
              closeModal();
            }
            pointerDownOnBackdropRef.current = false;
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
            tabIndex={-1}
            className="vault-card flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[var(--border-specular,rgba(255,255,255,0.16))] bg-[var(--bg-secondary)] text-[var(--text-primary)] shadow-2xl outline-none sm:max-h-[90dvh]"
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/10 px-5 pt-5 pb-4 sm:px-6 sm:pt-6">
              <div>
                <h2
                  id={titleId}
                  className="text-lg font-bold text-[var(--text-primary)]"
                >
                  {isServiceMode
                    ? "Xác nhận đặt dịch vụ"
                    : isManualMode
                      ? "Xác nhận đặt mua (Duyệt tay)"
                      : isPreorderFlow
                        ? "Xác nhận Đặt trước (Pre-order)"
                        : isFixedAuto
                          ? "Xác nhận mua & Nhận tự động"
                          : "Xác nhận mua License Key"}
                </h2>
                <p id={descriptionId} className="mt-1 text-xs text-zinc-400">
                  {isServiceMode
                    ? slaHours || slaLabel
                      ? "Điền thông tin yêu cầu và thanh toán bằng Ví — có cam kết hoàn thành SLA."
                      : "Điền thông tin cần thiết và thanh toán bằng số dư ví, Admin sẽ kiểm tra và xử lý thủ công."
                    : isManualMode
                      ? "Thanh toán bằng số dư ví, Admin sẽ kiểm tra và cấp mã thủ công."
                      : isPreorderFlow
                        ? "Kho hiện chưa đủ sẵn — đơn được ưu tiên bàn giao ngay khi có hàng."
                        : isFixedAuto
                          ? "Thanh toán bằng số dư ví, nhận link / nội dung bàn giao ngay lập tức."
                          : "Thanh toán trực tiếp bằng số dư ví, bàn giao key ngay lập tức."}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                disabled={isPending}
                aria-label="Đóng hộp thoại mua hàng"
                className="vault-surface inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[var(--bg-primary)] text-zinc-300 transition-colors hover:border-white/25 hover:text-white sm:h-9 sm:w-9 disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="scroll-panel min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
              {priceExpiredNotice && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                    aria-hidden="true"
                  />
                  <span>{priceExpiredNotice}</span>
                </div>
              )}

              <div className="vault-surface space-y-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {productName}
                </p>
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span>Đơn giá áp dụng</span>
                    {priceResolution.isFlashSaleActive && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-orange-500/20 px-1.5 py-0.5 text-[10px] font-bold text-orange-200">
                        <Flame className="h-3 w-3" aria-hidden="true" />
                        Flash Sale
                      </span>
                    )}
                    {priceResolution.appliedTier && (
                      <span className="rounded bg-[var(--accent-primary)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                        Giá sỉ x{priceResolution.appliedTier.min_qty}+
                      </span>
                    )}
                  </span>
                  <span className="font-mono font-semibold text-zinc-200 tabular-nums">
                    {effectiveUnitPrice.toLocaleString("vi-VN")} ₫
                  </span>
                </div>
              </div>

              <div className="vault-surface rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="block text-xs font-medium text-zinc-200">
                      Số lượng mua
                    </span>
                    <span className="text-[11px] text-zinc-400 tabular-nums">
                      {isServiceMode
                        ? hasFiniteStock
                          ? `Còn ${availableKeys} suất · Tối đa ${effectiveMax}/lần`
                          : `Tối đa ${effectiveMax} gói/lần`
                        : isManualMode
                          ? hasFiniteStock
                            ? `Còn ${availableKeys} suất · Giao thủ công`
                            : `Tối đa ${effectiveMax} gói/lần (Giao thủ công)`
                          : isFixedAuto
                            ? hasFiniteStock
                              ? `Còn ${availableKeys} suất · Giao tự động tức thì`
                              : `Tối đa ${effectiveMax} gói/lần (Giao tự động tức thì)`
                            : effectiveAllowPreorder
                              ? `Kho sẵn ${availableKeys} key · Hỗ trợ Đặt trước tối đa ${effectiveMax}`
                              : `Tối đa ${effectiveMax} · Kho còn ${availableKeys} key`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateQuantity(clampedQuantity - 1)}
                      disabled={isPending || clampedQuantity <= 1}
                      aria-label="Giảm số lượng"
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[var(--bg-secondary)] text-zinc-200 transition-colors hover:border-white/25 disabled:cursor-not-allowed disabled:opacity-40"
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
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[var(--bg-secondary)] text-zinc-200 transition-colors hover:border-white/25 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {nextVolumeTierUpsell && (
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-2 text-[11px] text-emerald-200">
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles
                        className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                        aria-hidden="true"
                      />
                      <span>
                        Mua x{nextVolumeTierUpsell.min_qty} giảm còn{" "}
                        <strong className="font-mono tabular-nums">
                          {nextVolumeTierUpsell.unit_price.toLocaleString(
                            "vi-VN"
                          )}{" "}
                          ₫/gói
                        </strong>
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => updateQuantity(nextVolumeTierUpsell.min_qty)}
                      className="shrink-0 rounded-md bg-emerald-500 px-2 py-1 text-[10px] font-bold text-zinc-950 hover:bg-emerald-400"
                    >
                      Chọn x{nextVolumeTierUpsell.min_qty}
                    </button>
                  </div>
                )}

                {quickQuantityPresets.length > 1 && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2.5">
                    <span className="mr-1 text-[11px] text-zinc-400">
                      Chọn nhanh:
                    </span>
                    {quickQuantityPresets.map((preset) => {
                      const active = clampedQuantity === preset;
                      const tier = volumeTiers.find((t) => t.min_qty === preset);
                      return (
                        <button
                          key={preset}
                          type="button"
                          disabled={isPending}
                          onClick={() => updateQuantity(preset)}
                          className={`min-h-8 rounded-lg border px-2.5 py-0.5 font-mono text-[11px] font-semibold transition ${
                            active
                              ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-white"
                              : "border-white/10 bg-[var(--bg-secondary)] text-zinc-300 hover:border-white/25 hover:text-white"
                          }`}
                        >
                          {tier
                            ? `x${preset} (${tier.unit_price.toLocaleString("vi-VN")}₫)`
                            : `x${preset}`}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {isServiceMode && (
                <div className="space-y-3 rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-3.5">
                  <div className="flex items-start gap-2 text-xs text-cyan-200">
                    <Wrench
                      className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold">
                        Thông tin cần cung cấp khi đặt đơn
                      </p>
                      {(slaLabel || slaHours) && (
                        <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-cyan-300">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          <span>
                            {slaLabel ||
                              `Cam kết xử lý trong ${slaHours} giờ — Quá hạn tự hủy hoàn ví 100%`}
                          </span>
                        </p>
                      )}
                      {clampedQuantity > 1 && serviceFields.length > 0 && (
                        <p className="mt-1 text-[11px] text-cyan-100/90">
                          Bạn đang đặt x{clampedQuantity} suất: nếu mỗi suất áp dụng cho tài khoản khác nhau, hãy ghi rõ danh sách từng suất ở ô Ghi chú bên dưới.
                        </p>
                      )}
                    </div>
                  </div>

                  {serviceFields.map((field) => {
                    const fieldInputId = `${baseId}-sf-${field.id}`;
                    const isSensitive = isSensitiveServiceField(
                      field.id,
                      field.label
                    );
                    const isRevealed = Boolean(revealedServiceFields[field.id]);
                    return (
                      <div key={field.id} className="space-y-1">
                        <label
                          htmlFor={fieldInputId}
                          className="block text-[11px] font-medium text-zinc-200"
                        >
                          {field.label}{" "}
                          {field.required !== false && (
                            <span className="text-rose-400">*</span>
                          )}
                        </label>
                        <div className="relative flex items-center">
                          <input
                            id={fieldInputId}
                            type={
                              isSensitive && !isRevealed ? "password" : "text"
                            }
                            required={field.required !== false}
                            maxLength={500}
                            disabled={isPending}
                            autoComplete={
                              isSensitive ? "new-password" : "off"
                            }
                            autoCorrect="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            value={serviceInputs[field.id] ?? ""}
                            onChange={(e) =>
                              setServiceInputs((prev) => ({
                                ...prev,
                                [field.id]: e.target.value,
                              }))
                            }
                            placeholder={
                              field.placeholder ||
                              `Nhập ${field.label.toLowerCase()}...`
                            }
                            className={`w-full rounded-lg border border-white/10 bg-[var(--bg-primary)] py-2 pl-3 text-xs text-white placeholder:text-zinc-500 ${
                              isSensitive ? "pr-10" : "pr-3"
                            }`}
                          />
                          {isSensitive && (
                            <button
                              type="button"
                              aria-pressed={isRevealed}
                              aria-label={
                                isRevealed
                                  ? `Ẩn ${field.label}`
                                  : `Hiện ${field.label}`
                              }
                              onClick={() =>
                                setRevealedServiceFields((prev) => ({
                                  ...prev,
                                  [field.id]: !prev[field.id],
                                }))
                              }
                              className="absolute right-1 inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
                            >
                              {isRevealed ? (
                                <EyeOff
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Eye
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {isDeferredFulfillment && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={noteId}
                      className="text-xs font-medium text-zinc-200"
                    >
                      Dữ liệu / Ghi chú gửi Admin xử lý (không bắt buộc)
                    </label>
                    <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                      {customerNote.length}/500
                    </span>
                  </div>
                  <textarea
                    id={noteId}
                    rows={2}
                    maxLength={500}
                    disabled={isPending}
                    value={customerNote}
                    onChange={(e) => setCustomerNote(e.target.value)}
                    placeholder="Nhập UID, tên nhân vật, link hoặc thông tin bạn muốn gửi kèm..."
                    className="vault-surface w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-zinc-500 disabled:opacity-60"
                  />
                </div>
              )}

              <div className="vault-surface space-y-2.5 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={couponInputId}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200"
                  >
                    <TicketPercent
                      className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                      aria-hidden="true"
                    />
                    <span>Mã giảm giá / Voucher</span>
                  </label>
                  {appliedCoupon && (
                    <button
                      type="button"
                      onClick={clearCoupon}
                      disabled={isPending || couponLoading}
                      className="text-[11px] font-medium text-rose-300 hover:underline disabled:opacity-50"
                    >
                      Gỡ mã
                    </button>
                  )}
                </div>

                {publicCoupons.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {publicCoupons.map((coupon) => {
                      const active = appliedCoupon?.code === coupon.code;
                      const discountTag =
                        coupon.discount_type === "percent"
                          ? `-${coupon.discount_value}%`
                          : `-${coupon.discount_value.toLocaleString("vi-VN")}₫`;
                      return (
                        <button
                          key={coupon.id}
                          type="button"
                          disabled={isPending || couponLoading}
                          onClick={() => void applyCouponCode(coupon.code)}
                          className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                            active
                              ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                              : "border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/10 text-[var(--accent-text)] hover:bg-[var(--accent-primary)]/20"
                          }`}
                        >
                          <span className="font-mono">{coupon.code}</span>
                          <span className="text-[10px] opacity-85">
                            ({discountTag})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    id={couponInputId}
                    type="text"
                    maxLength={40}
                    disabled={isPending || couponLoading}
                    value={couponInput}
                    onChange={(e) =>
                      setCouponInput(e.target.value.toUpperCase())
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (
                          !isPending &&
                          !couponLoading &&
                          couponInput.trim().length > 0
                        ) {
                          void applyCouponCode(couponInput);
                        }
                      }
                    }}
                    placeholder="Nhập mã voucher..."
                    className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3 py-2 font-mono text-xs uppercase text-[var(--text-primary)] placeholder:normal-case placeholder:text-zinc-500 disabled:opacity-60"
                  />
                  <button
                    type="button"
                    disabled={
                      isPending ||
                      couponLoading ||
                      couponInput.trim().length === 0
                    }
                    onClick={() => void applyCouponCode(couponInput)}
                    className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-[var(--bg-secondary)] px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:border-[var(--accent-primary)]/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {couponLoading ? (
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      "Áp dụng"
                    )}
                  </button>
                </div>

                {couponMsg && (
                  <p
                    className={`flex items-center gap-1.5 text-[11px] ${
                      couponMsg.type === "success"
                        ? "text-emerald-300"
                        : "text-rose-300"
                    }`}
                  >
                    {couponMsg.type === "success" ? (
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertCircle
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span>{couponMsg.text}</span>
                  </p>
                )}
              </div>

              <div className="vault-surface space-y-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5 text-xs">
                {discountAmount > 0 && appliedCoupon && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">Tạm tính</span>
                      <span className="font-mono text-zinc-300 tabular-nums">
                        {subtotalAmount.toLocaleString("vi-VN")} ₫
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-emerald-300">
                        Giảm giá ({appliedCoupon.code})
                      </span>
                      <span className="font-mono font-semibold text-emerald-300 tabular-nums">
                        -{discountAmount.toLocaleString("vi-VN")} ₫
                      </span>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">Tổng thanh toán</span>
                  <span className="font-mono text-base font-bold text-[var(--text-primary)] tabular-nums">
                    {totalAmount.toLocaleString("vi-VN")} ₫
                  </span>
                </div>
                {liveAuth && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">Số dư ví hiện tại</span>
                      <span className="font-mono font-medium text-zinc-200 tabular-nums">
                        {liveBalance.toLocaleString("vi-VN")} ₫
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-t border-white/10 pt-2">
                      <span className="text-zinc-400">Số dư còn lại sau mua</span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          insufficientBalance
                            ? "text-rose-400"
                            : "text-emerald-400"
                        }`}
                      >
                        {remainingBalance.toLocaleString("vi-VN")} ₫
                      </span>
                    </div>
                  </>
                )}
              </div>

              {walletCreditedNotice && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-200"
                >
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>{walletCreditedNotice}</span>
                </div>
              )}

              {!liveAuth ? (
                <InlineQuickAuth onAuthenticated={handleQuickAuthenticated} />
              ) : (
                insufficientBalance && (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
                      <p className="font-semibold text-amber-200">
                        Số dư ví chưa đủ — còn thiếu{" "}
                        <span className="font-mono tabular-nums">
                          {shortfallAbs.toLocaleString("vi-VN")} ₫
                        </span>
                      </p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-amber-100/85">
                        Bạn có thể quét VietQR ngay bên dưới để hệ thống tự cộng ví &amp; mở khóa đơn hàng, hoặc mở trang Ví để nạp qua các kênh khác.
                      </p>
                    </div>

                    <DirectQrCheckoutBox
                      shortfallAmount={shortfallAbs}
                      requiredTotal={totalAmount}
                      checkoutIntent={singleCheckoutIntent}
                      intentSyncPaused={Boolean(missingRequiredServiceField)}
                      intentPausedReason="Vui lòng điền đủ thông tin dịch vụ bắt buộc (*) ở trên để khóa vào mã QR."
                      onWalletBalanceSync={(newBalance, paidAmount) => {
                        setLiveBalance(newBalance);
                        setWalletCreditedNotice(
                          paidAmount
                            ? `Đã cộng +${paidAmount.toLocaleString("vi-VN")} ₫ vào Ví thành công (Số dư hiện tại: ${newBalance.toLocaleString("vi-VN")} ₫). Tiền của bạn đã nằm an toàn trong Ví!`
                            : `Số dư Ví đã cập nhật: ${newBalance.toLocaleString("vi-VN")} ₫.`
                        );
                        router.refresh();
                      }}
                      onIntentFulfilled={({ fulfilledOrderCode, balance }) => {
                        setLiveBalance(balance);
                        router.refresh();
                        if (fulfilledOrderCode) {
                          setIsOpen(false);
                          router.push(`/orders/${fulfilledOrderCode}`);
                        }
                      }}
                      onSufficientBalance={(newBalance) => {
                        setLiveBalance(newBalance);
                        router.refresh();
                        if (!missingRequiredServiceField) {
                          executePurchase();
                        }
                      }}
                    />

                    <Link
                      href={`/deposit?amount=${roundedDepositAmount}`}
                      className="vault-surface inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-white/12 bg-[var(--bg-primary)] px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:border-[var(--accent-primary)]/50 hover:text-white tabular-nums"
                    >
                      <Wallet
                        className="h-4 w-4 text-[var(--accent-text)]"
                        aria-hidden="true"
                      />
                      <span>
                        Mở trang Ví nạp {roundedDepositAmount.toLocaleString("vi-VN")} ₫
                      </span>
                    </Link>
                  </div>
                )
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
                    aria-hidden="true"
                  />
                  <span>{errorMsg}</span>
                </div>
              )}

            </div>

            <div className="flex shrink-0 items-center gap-2.5 border-t border-white/10 bg-[var(--bg-secondary)] px-5 py-3.5 sm:px-6">
              <button
                type="button"
                onClick={closeModal}
                disabled={isPending}
                className="vault-surface inline-flex min-h-11 items-center justify-center rounded-xl border border-white/10 bg-[var(--bg-primary)] px-4 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleConfirmPurchase}
                disabled={
                  !liveAuth ||
                  isPending ||
                  insufficientBalance ||
                  effectiveMax < 1 ||
                  missingRequiredServiceField
                }
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-sm font-semibold text-white transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isPending ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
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
      )}
    </>
  );
}

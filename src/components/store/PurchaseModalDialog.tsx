"use client";

import { AutoHeight } from "@animate-ui/react/primitives/effects/auto-height";
import { SlidingNumber } from "@animate-ui/react/primitives/texts/sliding-number";
import {
  motionTokens,
  useShouldReduceMotion,
} from "@animate-ui/react/utils/motion";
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
  Sparkles,
  TicketPercent,
  Wallet,
  Wrench,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import dynamic from "next/dynamic";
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
import { createPortal } from "react-dom";
import {
  pollCheckoutWalletStatusAction,
  purchaseProductAction,
  validateCouponPreviewAction,
} from "@/app/(store)/store/[slug]/purchase-actions";
import {
  getPurchaseServiceFieldAttrs,
  PURCHASE_DIALOG_PANEL_CLASS,
  PURCHASE_DIALOG_SCROLL_CLASS,
  type PurchaseModalProps,
} from "@/components/store/PurchaseModal";
import { isSensitiveServiceField } from "@/lib/store/cart";
import type { Json } from "@/lib/supabase/types";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";
import {
  roundUpToDepositStep,
  safeRandomUUID,
} from "@/lib/utils/product-media";
import {
  MAX_PURCHASE_QUANTITY,
  type CouponPreviewSuccessData,
} from "@/lib/validation/order";
import {
  isEmailServiceField,
  validateServiceInputsForProduct,
} from "@/lib/validation/service-inputs";

const LazyInlineQuickAuth = dynamic(
  () =>
    import("@/components/auth/InlineQuickAuth").then((m) => m.InlineQuickAuth),
  { ssr: false }
);

const LazyDirectQrCheckoutBox = dynamic(
  () =>
    import("@/components/store/DirectQrCheckoutBox").then(
      (m) => m.DirectQrCheckoutBox
    ),
  { ssr: false }
);

function createIdempotencyKey(): string {
  return safeRandomUUID();
}

export interface PurchaseModalDialogProps
  extends Omit<PurchaseModalProps, "triggerLabel" | "triggerClassName"> {
  open: boolean;
  initialQuantity: number;
  openSeq: number;
  onRequestClose: () => void;
}

export default function PurchaseModalDialog({
  open,
  initialQuantity,
  openSeq,
  onRequestClose,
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
}: PurchaseModalDialogProps) {
  const router = useRouter();
  const shouldReduceMotion = useShouldReduceMotion();
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const descriptionId = `${baseId}-desc`;
  const noteId = `${baseId}-note`;
  const couponInputId = `${baseId}-coupon`;
  const couponFeedbackId = `${baseId}-coupon-feedback`;
  const modalErrorId = `${baseId}-modal-error`;

  const [liveAuth, setLiveAuth] = useState(isAuthenticated);
  const [liveBalance, setLiveBalance] = useState(currentBalance);
  const [quantity, setQuantity] = useState(initialQuantity);
  const [qtyDraft, setQtyDraft] = useState(String(initialQuantity));
  const [customerNote, setCustomerNote] = useState("");
  const [serviceInputs, setServiceInputs] = useState<Record<string, string>>({});
  const [revealedServiceFields, setRevealedServiceFields] = useState<
    Record<string, boolean>
  >({});
  const [touchedServiceFields, setTouchedServiceFields] = useState<
    Record<string, boolean>
  >({});
  const [serviceConfirmChecked, setServiceConfirmChecked] = useState(false);
  const [showValidationErrors, setShowValidationErrors] = useState(false);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] =
    useState<CouponPreviewSuccessData | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponMsg, setCouponMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    createIdempotencyKey()
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [walletCreditedNotice, setWalletCreditedNotice] = useState<
    string | null
  >(null);
  const [priceExpiredNotice, setPriceExpiredNotice] = useState<string | null>(
    null
  );
  const [, setPriceClockTick] = useState(0);
  const [isPending, startTransition] = useTransition();

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const shortfallSectionRef = useRef<HTMLDivElement | null>(null);
  const pointerDownOnBackdropRef = useRef(false);
  const submitLockRef = useRef(false);
  const couponReqSeqRef = useRef(0);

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

  const initialQuantityRef = useRef(initialQuantity);
  const effectiveMaxRef = useRef(effectiveMax);
  const authPropRef = useRef(isAuthenticated);
  const balancePropRef = useRef(currentBalance);

  const [prevAuthProp, setPrevAuthProp] = useState(isAuthenticated);
  if (prevAuthProp !== isAuthenticated) {
    setPrevAuthProp(isAuthenticated);
    setLiveAuth(isAuthenticated);
  }

  const [prevBalanceProp, setPrevBalanceProp] = useState(currentBalance);
  if (prevBalanceProp !== currentBalance) {
    setPrevBalanceProp(currentBalance);
    setLiveBalance(currentBalance);
  }

  useEffect(() => {
    initialQuantityRef.current = initialQuantity;
    effectiveMaxRef.current = effectiveMax;
    authPropRef.current = isAuthenticated;
    balancePropRef.current = currentBalance;
  }, [initialQuantity, effectiveMax, isAuthenticated, currentBalance]);

  // Reset form state ONLY when opening a fresh modal session — never wipe user inputs or notices on auth/balance refresh
  useEffect(() => {
    if (!open) return;
    couponReqSeqRef.current += 1;
    const maxAllowed = effectiveMaxRef.current;
    const boundedInitial =
      maxAllowed > 0
        ? Math.min(Math.max(1, initialQuantityRef.current), maxAllowed)
        : 1;
    const resetRaf = requestAnimationFrame(() => {
      setLiveAuth(authPropRef.current);
      setLiveBalance(balancePropRef.current);
      setQuantity(boundedInitial);
      setQtyDraft(String(boundedInitial));
      setCustomerNote("");
      setServiceInputs({});
      setRevealedServiceFields({});
      setTouchedServiceFields({});
      setServiceConfirmChecked(false);
      setShowValidationErrors(false);
      setCouponInput("");
      setAppliedCoupon(null);
      setCouponMsg(null);
      setCouponLoading(false);
      setErrorMsg(null);
      setWalletCreditedNotice(null);
      setPriceExpiredNotice(null);
      setPriceClockTick((n) => n + 1);
      setIdempotencyKey(createIdempotencyKey());
    });
    return () => cancelAnimationFrame(resetRaf);
  }, [open, openSeq]);

  const clampedQuantity =
    effectiveMax > 0 ? Math.min(Math.max(1, quantity), effectiveMax) : 1;

  const isPreorderFlow =
    productMode === "paid_auto" &&
    !isFixedAuto &&
    effectiveAllowPreorder &&
    clampedQuantity > availableKeys;
  const isDeferredFulfillment =
    isManualMode || isServiceMode || isPreorderFlow;

  const singleUnitResolution = resolveEffectiveUnitPriceClient(
    {
      price: unitPrice,
      flash_sale_price: flashSalePrice,
      flash_sale_ends_at: flashSaleEndsAt,
      volume_tiers: [],
    },
    1
  );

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
  const retailBaselineSubtotal = singleUnitResolution.unitPrice * clampedQuantity;
  const subtotalAmount = effectiveUnitPrice * clampedQuantity;
  const wholesaleDiscountAmount = Math.max(
    0,
    retailBaselineSubtotal - subtotalAmount
  );
  const discountAmount =
    appliedCoupon && appliedCoupon.subtotalAmount === subtotalAmount
      ? appliedCoupon.discountAmount
      : 0;
  const totalAmount = Math.max(0, subtotalAmount - discountAmount);
  const remainingBalance = liveBalance - totalAmount;
  const insufficientBalance = liveAuth && remainingBalance < 0;
  const shortfallAbs = Math.max(0, Math.abs(remainingBalance));
  const roundedDepositAmount = roundUpToDepositStep(shortfallAbs, 10_000, 10_000);

  const serviceValidation = useMemo(
    () =>
      isServiceMode && serviceFields.length > 0
        ? validateServiceInputsForProduct(serviceFields, serviceInputs)
        : {
            ok: true,
            fieldErrors: {},
            fieldWarnings: {},
            suggestedValues: {},
            firstError: null,
          },
    [isServiceMode, serviceFields, serviceInputs]
  );

  const missingRequiredServiceField =
    isServiceMode && serviceFields.length > 0 && !serviceValidation.ok;
  const needsServiceStep2Confirm =
    isServiceMode && serviceFields.length > 0 && serviceValidation.ok;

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
              10,
              ...(effectiveMax <= 20 ? [effectiveMax] : []),
              ...volumeTiers.map((t) => t.min_qty),
            ].filter((q) => q >= 1 && q <= effectiveMax)
          )
        ).sort((a, b) => a - b)
      : [];

  const applyCouponCode = useCallback(
    async (rawCode: string, qtyOverride?: number) => {
      const reqSeq = ++couponReqSeqRef.current;
      const cleanCode = rawCode.trim().toUpperCase();
      if (!cleanCode) {
        setAppliedCoupon(null);
        setCouponMsg(null);
        setCouponLoading(false);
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
        if (couponReqSeqRef.current !== reqSeq) return;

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
        if (couponReqSeqRef.current !== reqSeq) return;
        setAppliedCoupon(null);
        setCouponMsg({
          type: "error",
          text: "Không thể kiểm tra mã giảm giá lúc này.",
        });
      } finally {
        if (couponReqSeqRef.current === reqSeq) {
          setCouponLoading(false);
        }
      }
    },
    [productId, clampedQuantity]
  );

  useEffect(() => {
    if (!open || !priceResolution.isFlashSaleActive) return;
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
    open,
    priceResolution.isFlashSaleActive,
    priceResolution.flashSaleEndsAtMs,
    appliedCoupon,
    applyCouponCode,
    clampedQuantity,
  ]);

  const clearCoupon = () => {
    couponReqSeqRef.current += 1;
    setCouponLoading(false);
    setCouponInput("");
    setAppliedCoupon(null);
    setCouponMsg(null);
    setIdempotencyKey(createIdempotencyKey());
  };

  const closeModal = useCallback(() => {
    if (isPending || submitLockRef.current) return;
    setErrorMsg(null);
    onRequestClose();
  }, [isPending, onRequestClose]);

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

  // Lock body scroll, mark background chrome inert, and trap Tab focus inside dialog
  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const backgroundNodes = Array.from(
      document.querySelectorAll<HTMLElement>(
        "header, main#main-content, footer, nav[aria-label]"
      )
    );
    const prevInertStates = backgroundNodes.map((node) => ({
      node,
      inert: node.inert,
    }));
    for (const entry of prevInertStates) {
      entry.node.inert = true;
    }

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
      for (const entry of prevInertStates) {
        entry.node.inert = entry.inert;
      }
    };
  }, [open, closeModal]);

  const executePurchase = useCallback(() => {
    if (isPending || submitLockRef.current || effectiveMax < 1) {
      return;
    }

    if (missingRequiredServiceField) {
      setShowValidationErrors(true);
      setErrorMsg(
        serviceValidation.firstError ??
          "Vui lòng điền đầy đủ các trường thông tin dịch vụ bắt buộc (*)."
      );
      return;
    }
    if (needsServiceStep2Confirm && !serviceConfirmChecked) {
      setShowValidationErrors(true);
      setErrorMsg(
        "Vui lòng kiểm tra và tích xác nhận lại thông tin dịch vụ bên trên trước khi thanh toán."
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

        onRequestClose();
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
    needsServiceStep2Confirm,
    serviceConfirmChecked,
    serviceValidation.firstError,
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
    onRequestClose,
    router,
  ]);

  const handleConfirmPurchase = () => {
    if (!liveAuth) return;
    if (insufficientBalance) {
      setErrorMsg(
        `Số dư ví không đủ — cần nạp thêm ${shortfallAbs.toLocaleString("vi-VN")} ₫. Hãy quét mã VietQR ở trên hoặc bấm Nạp thêm.`
      );
      shortfallSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
      return;
    }
    if (missingRequiredServiceField) {
      setShowValidationErrors(true);
      setErrorMsg(
        serviceValidation.firstError ??
          "Vui lòng điền đầy đủ các trường thông tin dịch vụ bắt buộc (*)."
      );
      return;
    }
    if (needsServiceStep2Confirm && !serviceConfirmChecked) {
      setShowValidationErrors(true);
      setErrorMsg(
        "Vui lòng kiểm tra và tích xác nhận lại thông tin nhận dịch vụ trước khi thanh toán."
      );
      return;
    }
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

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="purchase-modal-backdrop"
          data-purchase-modal-portal="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{
            opacity: 0,
            transition: shouldReduceMotion
              ? motionTokens.transition.instant
              : motionTokens.transition.dismiss,
          }}
          transition={
            shouldReduceMotion
              ? motionTokens.transition.instant
              : motionTokens.transition.fade
          }
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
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
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
            tabIndex={-1}
            initial={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: motionTokens.scale.dialog, y: 12 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              shouldReduceMotion
                ? {
                    opacity: 0,
                    transition: motionTokens.transition.instant,
                  }
                : {
                    opacity: 0,
                    scale: 0.96,
                    y: 8,
                    transition: motionTokens.transition.dismiss,
                  }
            }
            transition={
              shouldReduceMotion
                ? motionTokens.transition.instant
                : motionTokens.spring.dialog
            }
            className={PURCHASE_DIALOG_PANEL_CLASS}
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-5 pt-5 pb-4 sm:px-6 sm:pt-6">
              <div>
                <h2
                  id={titleId}
                  className="text-lg font-bold text-[var(--text-primary)]"
                >
                  {isServiceMode
                    ? "Xác nhận đặt sản phẩm thủ công"
                    : isManualMode
                      ? "Xác nhận đặt mua (Thủ công)"
                      : isPreorderFlow
                        ? "Xác nhận Đặt trước (Pre-order)"
                        : isFixedAuto
                          ? "Xác nhận mua & Nhận tự động"
                          : "Xác nhận mua sản phẩm"}
                </h2>
                <p id={descriptionId} className="mt-1 text-xs text-slate-500">
                  {isServiceMode
                    ? slaHours || slaLabel
                      ? "Điền thông tin yêu cầu và thanh toán bằng Ví — cam kết hoàn thành đúng hẹn."
                      : "Điền thông tin cần thiết và thanh toán bằng Ví để shop xử lý."
                    : isManualMode
                      ? "Thanh toán bằng Ví, shop kiểm tra và giao thủ công vào hóa đơn."
                      : isPreorderFlow
                        ? "Đặt trước giữ suất — ưu tiên giao ngay khi kho có hàng."
                        : isFixedAuto
                          ? "Thanh toán bằng Ví và nhận nội dung ngay lập tức."
                          : "Thanh toán bằng Ví và nhận sản phẩm ngay lập tức."}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                disabled={isPending}
                aria-label="Đóng hộp thoại mua hàng"
                className="vault-surface inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-[var(--bg-primary)] text-slate-600 transition-colors hover:border-slate-200 hover:text-slate-900 sm:h-9 sm:w-9 disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className={PURCHASE_DIALOG_SCROLL_CLASS}>
              {priceExpiredNotice && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-500/10 p-3 text-xs text-amber-800"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                    aria-hidden="true"
                  />
                  <span>{priceExpiredNotice}</span>
                </div>
              )}

              <div className="vault-surface space-y-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3.5">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {productName}
                </p>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span>Đơn giá áp dụng</span>
                    {priceResolution.isFlashSaleActive && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-orange-500/20 px-1.5 py-0.5 text-[10px] font-bold text-orange-700">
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
                  <span className="font-mono font-semibold text-slate-800 tabular-nums">
                    {effectiveUnitPrice.toLocaleString("vi-VN")} ₫
                  </span>
                </div>
              </div>

              <div className="vault-surface rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="block text-xs font-medium text-slate-800">
                      Số lượng mua
                    </span>
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {isServiceMode
                        ? hasFiniteStock
                          ? `Kho còn ${availableKeys} suất`
                          : "Không giới hạn tồn kho"
                        : isManualMode
                          ? hasFiniteStock
                            ? `Kho còn ${availableKeys} suất · Giao thủ công`
                            : "Không giới hạn tồn kho (Giao thủ công)"
                          : isFixedAuto
                            ? hasFiniteStock
                              ? `Kho còn ${availableKeys} suất · Giao tự động tức thì`
                              : "Không giới hạn tồn kho (Giao tự động tức thì)"
                            : effectiveAllowPreorder
                              ? `Kho sẵn ${availableKeys} sản phẩm · Hỗ trợ Đặt trước`
                              : `Kho còn ${availableKeys} sản phẩm`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.max(1, clampedQuantity - 1);
                        setQtyDraft(String(next));
                        updateQuantity(next);
                      }}
                      disabled={isPending || clampedQuantity <= 1}
                      aria-label="Giảm số lượng"
                      className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-[var(--bg-secondary)] text-slate-800 transition-colors hover:border-slate-200 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 sm:h-10 sm:w-10"
                    >
                      <Minus className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <input
                      data-testid="purchase-quantity"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={Math.max(1, effectiveMax)}
                      disabled={isPending || effectiveMax < 1}
                      aria-label="Số lượng mua"
                      value={qtyDraft}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === "") {
                          setQtyDraft("");
                          return;
                        }
                        const digits = raw.replace(/[^\d]/g, "");
                        if (!digits) {
                          setQtyDraft("");
                          return;
                        }
                        const parsed = Number.parseInt(digits, 10);
                        if (Number.isFinite(parsed) && parsed >= 1) {
                          const bounded = Math.min(
                            Math.max(1, parsed),
                            Math.max(1, effectiveMax)
                          );
                          setQtyDraft(String(bounded));
                          updateQuantity(bounded);
                        } else {
                          setQtyDraft(digits);
                        }
                      }}
                      onBlur={() => {
                        const parsed = Number.parseInt(qtyDraft, 10);
                        const bounded =
                          Number.isFinite(parsed) && parsed >= 1
                            ? Math.min(parsed, Math.max(1, effectiveMax))
                            : 1;
                        setQtyDraft(String(bounded));
                        updateQuantity(bounded);
                      }}
                      className="h-11 w-14 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-1.5 text-center font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums focus:border-[var(--accent-primary)] focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/35 disabled:opacity-50 sm:h-10 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.min(
                          Math.max(1, effectiveMax),
                          clampedQuantity + 1
                        );
                        setQtyDraft(String(next));
                        updateQuantity(next);
                      }}
                      disabled={isPending || clampedQuantity >= effectiveMax}
                      aria-label="Tăng số lượng"
                      className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-[var(--bg-secondary)] text-slate-800 transition-colors hover:border-slate-200 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 sm:h-10 sm:w-10"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {nextVolumeTierUpsell && (
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-500/10 px-2.5 py-2 text-[11px] text-emerald-700">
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
                      onClick={() => {
                        setQtyDraft(String(nextVolumeTierUpsell.min_qty));
                        updateQuantity(nextVolumeTierUpsell.min_qty);
                      }}
                      className="inline-flex min-h-9 shrink-0 items-center rounded-md bg-emerald-500 px-2.5 py-1 text-[10px] font-bold text-zinc-950 hover:bg-emerald-400 active:scale-[0.97]"
                    >
                      Chọn x{nextVolumeTierUpsell.min_qty}
                    </button>
                  </div>
                )}

                {quickQuantityPresets.length > 1 && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-200 pt-2.5">
                    <span className="mr-1 text-[11px] text-slate-500">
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
                          aria-pressed={active}
                          onClick={() => {
                            setQtyDraft(String(preset));
                            updateQuantity(preset);
                          }}
                          className={`min-h-11 rounded-lg border px-3 py-1 font-mono text-[11px] font-semibold transition active:scale-[0.97] sm:min-h-8 sm:px-2.5 sm:py-0.5 ${
                            active
                              ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-[var(--accent-primary)] font-semibold"
                              : "border-slate-200 bg-[var(--bg-secondary)] text-slate-600 hover:border-slate-200 hover:text-slate-900"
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
                <div className="space-y-3 rounded-xl border border-sky-200 bg-cyan-500/5 p-3.5">
                  <div className="flex items-start gap-2 text-xs text-sky-700">
                    <Wrench
                      className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold">
                        Thông tin cần cung cấp khi đặt đơn
                      </p>
                      {(slaLabel || slaHours) && (
                        <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-sky-700">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          <span>
                            {slaLabel ||
                              `Cam kết xử lý trong ${slaHours} giờ — Quá hạn tự hủy hoàn ví 100%`}
                          </span>
                        </p>
                      )}
                      {clampedQuantity > 1 && serviceFields.length > 0 && (
                        <p className="mt-1 text-[11px] text-sky-700/90">
                          Bạn đang đặt x{clampedQuantity} suất: nếu mỗi suất áp dụng cho tài khoản khác nhau, hãy ghi rõ danh sách từng suất ở ô Ghi chú bên dưới.
                        </p>
                      )}
                    </div>
                  </div>

                  {serviceFields.map((field) => {
                    const fieldInputId = `${baseId}-sf-${field.id}`;
                    const fieldErrId = `${baseId}-sf-err-${field.id}`;
                    const isRevealed = Boolean(revealedServiceFields[field.id]);
                    const inputAttrs = getPurchaseServiceFieldAttrs(
                      field.id,
                      field.label,
                      isRevealed
                    );
                    const isEmailField =
                      !inputAttrs.isSensitive &&
                      isEmailServiceField(field.id, field.label);
                    const fieldVal = serviceInputs[field.id] ?? "";
                    const validationErr = serviceValidation.fieldErrors[field.id];
                    const validationWarn = serviceValidation.fieldWarnings[field.id];
                    const suggestedValue =
                      serviceValidation.suggestedValues[field.id];
                    const showErr =
                      Boolean(validationErr) &&
                      (showValidationErrors ||
                        Boolean(touchedServiceFields[field.id]) ||
                        (fieldVal.trim().length > 0 && Boolean(suggestedValue)));

                    return (
                      <div key={field.id} className="space-y-1">
                        <label
                          htmlFor={fieldInputId}
                          className="block text-[11px] font-medium text-slate-800"
                        >
                          {field.label}{" "}
                          {field.required !== false && (
                            <span className="text-rose-400">*</span>
                          )}
                        </label>
                        <div className="relative flex items-center">
                          {inputAttrs.isSensitive ? (
                            <input
                              id={fieldInputId}
                              type={inputAttrs.type}
                              required={field.required !== false}
                              maxLength={500}
                              disabled={isPending}
                              autoComplete={inputAttrs.autoComplete}
                              autoCorrect="off"
                              autoCapitalize="none"
                              spellCheck={false}
                              aria-invalid={showErr || undefined}
                              aria-describedby={showErr ? fieldErrId : undefined}
                              value={fieldVal}
                              onBlur={() =>
                                setTouchedServiceFields((prev) => ({
                                  ...prev,
                                  [field.id]: true,
                                }))
                              }
                              onChange={(e) => {
                                const nextVal = e.target.value;
                                setServiceInputs((prev) => ({
                                  ...prev,
                                  [field.id]: nextVal,
                                }));
                                setServiceConfirmChecked(false);
                                setErrorMsg(null);
                              }}
                              placeholder={
                                field.placeholder ||
                                `Nhập ${field.label.toLowerCase()}...`
                              }
                              className={`w-full rounded-lg border bg-[var(--bg-primary)] py-2.5 pr-12 pl-3 text-xs text-slate-900 placeholder:text-slate-500 ${
                                showErr
                                  ? "border-rose-500/70 focus:border-rose-400 focus:outline-none focus:ring-1 focus:ring-rose-500/30"
                                  : "border-slate-200"
                              }`}
                            />
                          ) : (
                            <textarea
                              id={fieldInputId}
                              rows={2}
                              required={field.required !== false}
                              maxLength={500}
                              disabled={isPending}
                              autoComplete={
                                isEmailField ? "email" : inputAttrs.autoComplete
                              }
                              autoCorrect="off"
                              autoCapitalize="none"
                              spellCheck={false}
                              aria-invalid={showErr || undefined}
                              aria-describedby={showErr ? fieldErrId : undefined}
                              value={fieldVal}
                              onBlur={() =>
                                setTouchedServiceFields((prev) => ({
                                  ...prev,
                                  [field.id]: true,
                                }))
                              }
                              onChange={(e) => {
                                const nextVal = e.target.value;
                                setServiceInputs((prev) => ({
                                  ...prev,
                                  [field.id]: nextVal,
                                }));
                                setServiceConfirmChecked(false);
                                setErrorMsg(null);
                              }}
                              placeholder={
                                field.placeholder ||
                                (isEmailField
                                  ? "tenban@gmail.com (nhấn Enter để xuống dòng nếu nhiều tài khoản)"
                                  : `Nhập ${field.label.toLowerCase()} (nhấn Enter để xuống dòng)...`)
                              }
                              className={`w-full resize-y rounded-lg border bg-[var(--bg-primary)] px-3 py-2 text-xs leading-relaxed text-slate-900 placeholder:text-slate-500 ${
                                showErr
                                  ? "border-rose-500/70 focus:border-rose-400 focus:outline-none focus:ring-1 focus:ring-rose-500/30"
                                  : "border-slate-200"
                              }`}
                            />
                          )}
                          {inputAttrs.isSensitive && (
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
                              className="absolute right-0.5 inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100/80 hover:text-slate-900 sm:h-8 sm:w-8"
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
                        {showErr && validationErr && (
                          <div id={fieldErrId} className="space-y-1">
                            <p role="alert" className="text-[11px] text-rose-700">
                              {validationErr}
                            </p>
                            {suggestedValue && (
                              <button
                                type="button"
                                onClick={() => {
                                  setServiceInputs((prev) => ({
                                    ...prev,
                                    [field.id]: suggestedValue,
                                  }));
                                  setServiceConfirmChecked(false);
                                  setErrorMsg(null);
                                }}
                                className="inline-flex min-h-8 items-center rounded-md border border-emerald-200 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-500/25"
                              >
                                Sửa nhanh thành {suggestedValue}
                              </button>
                            )}
                          </div>
                        )}
                        {!showErr && validationWarn && (
                          <p className="text-[11px] text-amber-800">
                            {validationWarn}
                          </p>
                        )}
                      </div>
                    );
                  })}

                  {needsServiceStep2Confirm && (
                    <label
                      className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-[11px] leading-relaxed transition ${
                        showValidationErrors && !serviceConfirmChecked
                          ? "border-rose-500/70 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                          : serviceConfirmChecked
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "border-slate-200 bg-[var(--bg-primary)]/90 text-slate-800"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={serviceConfirmChecked}
                        disabled={isPending}
                        onChange={(e) => {
                          setServiceConfirmChecked(e.target.checked);
                          if (e.target.checked) setErrorMsg(null);
                        }}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-200 accent-[var(--accent-primary)]"
                      />
                      <span>
                        <strong className="text-slate-900">Bước 2 · Xác nhận:</strong>{" "}
                        {serviceFields
                          .filter(
                            (f) =>
                              !isSensitiveServiceField(f.id, f.label) &&
                              Boolean((serviceInputs[f.id] ?? "").trim())
                          )
                          .map(
                            (f) =>
                              `${f.label}: ${(serviceInputs[f.id] ?? "")
                                .trim()
                                .replace(/\s*\r?\n\s*/g, ", ")}`
                          )
                          .join(" · ") || "Thông tin yêu cầu"}{" "}
                        — tôi xác nhận chính xác để nhận dịch vụ.
                      </span>
                    </label>
                  )}
                </div>
              )}

              {isDeferredFulfillment && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={noteId}
                      className="text-xs font-medium text-slate-800"
                    >
                      Dữ liệu / Ghi chú gửi Admin xử lý (không bắt buộc)
                    </label>
                    <span className="font-mono text-[10px] text-slate-500 tabular-nums">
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
                    className="vault-surface w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-slate-500 disabled:opacity-60"
                  />
                </div>
              )}

              <div className="vault-surface space-y-2.5 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={couponInputId}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800"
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
                      className="min-h-9 px-2 text-[11px] font-medium text-rose-700 hover:underline disabled:opacity-50"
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
                          aria-pressed={active}
                          onClick={() => void applyCouponCode(coupon.code)}
                          className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition active:scale-[0.97] sm:min-h-8 ${
                            active
                              ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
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
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    disabled={isPending || couponLoading}
                    aria-invalid={couponMsg?.type === "error" || undefined}
                    aria-describedby={couponMsg ? couponFeedbackId : undefined}
                    value={couponInput}
                    onChange={(e) =>
                      setCouponInput(e.target.value.toUpperCase())
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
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
                    className={`min-w-0 flex-1 rounded-xl border bg-[var(--bg-secondary)] px-3 py-2 font-mono text-xs uppercase text-[var(--text-primary)] placeholder:normal-case placeholder:text-slate-500 disabled:opacity-60 ${
                      couponMsg?.type === "error"
                        ? "border-rose-500/60"
                        : "border-slate-200"
                    }`}
                  />
                  <button
                    type="button"
                    disabled={
                      isPending ||
                      couponLoading ||
                      couponInput.trim().length === 0
                    }
                    onClick={() => void applyCouponCode(couponInput)}
                    className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:border-[var(--accent-primary)]/50 hover:text-slate-900 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9"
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

                <AutoHeight
                  deps={[couponMsg?.text ?? ""]}
                  transition={motionTokens.spring.height}
                >
                  {couponMsg && (
                    <p
                      id={couponFeedbackId}
                      className={`flex items-center gap-1.5 pt-1 text-[11px] ${
                        couponMsg.type === "success"
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-rose-700 dark:text-rose-300"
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
                </AutoHeight>
              </div>

              <div className="vault-surface space-y-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3.5 text-xs">
                {wholesaleDiscountAmount > 0 && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">
                        Giá lẻ ({clampedQuantity} gói)
                      </span>
                      <span className="font-mono text-slate-500 line-through tabular-nums">
                        {retailBaselineSubtotal.toLocaleString("vi-VN")} ₫
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-emerald-700">Ưu đãi mua sỉ:</span>
                      <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                        -{wholesaleDiscountAmount.toLocaleString("vi-VN")} ₫
                      </span>
                    </div>
                  </>
                )}

                {discountAmount > 0 && appliedCoupon && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Tạm tính</span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        {subtotalAmount.toLocaleString("vi-VN")} ₫
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-emerald-700">
                        Giảm giá ({appliedCoupon.code})
                      </span>
                      <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                        -{discountAmount.toLocaleString("vi-VN")} ₫
                      </span>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Tổng thanh toán</span>
                  <span className="inline-flex items-baseline font-mono text-base font-bold text-[var(--text-primary)] tabular-nums">
                    {shouldReduceMotion ? (
                      totalAmount.toLocaleString("vi-VN")
                    ) : (
                      <SlidingNumber
                        number={totalAmount}
                        thousandSeparator="."
                        initiallyStable
                      />
                    )}
                    <span>&nbsp;₫</span>
                  </span>
                </div>
                {liveAuth && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Số dư ví hiện tại</span>
                      <span className="font-mono font-medium text-slate-800 tabular-nums">
                        {liveBalance.toLocaleString("vi-VN")} ₫
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-t border-slate-200 pt-2">
                      <span className="text-slate-500">Số dư còn lại sau mua</span>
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
                  className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-500/10 p-3 text-xs text-emerald-700"
                >
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>{walletCreditedNotice}</span>
                </div>
              )}

              <AutoHeight
                deps={[liveAuth, insufficientBalance, shortfallAbs]}
                transition={motionTokens.spring.height}
              >
                {!liveAuth ? (
                  <LazyInlineQuickAuth
                    onAuthenticated={handleQuickAuthenticated}
                  />
                ) : (
                  insufficientBalance && (
                    <div ref={shortfallSectionRef} className="space-y-3">
                      <div className="rounded-xl border border-amber-200 bg-amber-500/10 p-3 text-xs">
                        <p className="font-semibold text-amber-800">
                          Số dư ví chưa đủ — còn thiếu{" "}
                          <span className="font-mono tabular-nums">
                            {shortfallAbs.toLocaleString("vi-VN")} ₫
                          </span>
                        </p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-amber-800/85">
                          Bạn có thể quét VietQR ngay bên dưới để hệ thống tự cộng ví &amp; mở khóa đơn hàng, hoặc mở trang Ví để nạp qua các kênh khác.
                        </p>
                      </div>

                      <LazyDirectQrCheckoutBox
                        shortfallAmount={shortfallAbs}
                        requiredTotal={totalAmount}
                        checkoutIntent={singleCheckoutIntent}
                        intentSyncPaused={Boolean(
                          missingRequiredServiceField ||
                            (needsServiceStep2Confirm && !serviceConfirmChecked)
                        )}
                        intentPausedReason={
                          missingRequiredServiceField
                            ? serviceValidation.firstError ||
                              "Vui lòng điền đủ thông tin dịch vụ bắt buộc (*) ở trên để khóa vào mã QR."
                            : "Vui lòng tích xác nhận lại Email / thông tin dịch vụ ở trên trước khi tạo mã QR tự động chốt đơn."
                        }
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
                            onRequestClose();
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
                        className="vault-surface inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-4 py-2 text-xs font-semibold text-slate-800 transition hover:border-[var(--accent-primary)]/50 hover:text-slate-900 tabular-nums"
                      >
                        <Wallet
                          className="h-4 w-4 text-[var(--accent-text)]"
                          aria-hidden="true"
                        />
                        <span>
                          Mở trang Ví nạp{" "}
                          {roundedDepositAmount.toLocaleString("vi-VN")} ₫
                        </span>
                      </Link>
                    </div>
                  )
                )}
              </AutoHeight>

              {errorMsg && (
                <div
                  id={modalErrorId}
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-500/10 p-3 text-xs text-rose-700"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
                    aria-hidden="true"
                  />
                  <span>{errorMsg}</span>
                </div>
              )}
            </div>

            {liveAuth && insufficientBalance && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200 bg-amber-500/12 px-5 py-2 text-xs text-amber-800 sm:px-6"
              >
                <span className="font-medium tabular-nums">
                  Số dư không đủ, cần nạp thêm{" "}
                  <strong className="font-mono text-slate-900">
                    {shortfallAbs.toLocaleString("vi-VN")} ₫
                  </strong>
                </span>
                <Link
                  href={`/deposit?amount=${roundedDepositAmount}`}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-zinc-950 hover:bg-amber-300"
                >
                  Nạp thêm ngay
                </Link>
              </div>
            )}

            <div className="flex shrink-0 items-center gap-2.5 border-t border-slate-200 bg-[var(--bg-secondary)] px-5 py-3.5 sm:px-6">
              <button
                type="button"
                onClick={closeModal}
                disabled={isPending}
                className="vault-surface inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-4 py-2 text-xs font-medium text-slate-600 transition-colors hover:border-slate-200 hover:text-slate-900 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleConfirmPurchase}
                aria-describedby={errorMsg ? modalErrorId : undefined}
                disabled={!liveAuth || isPending || effectiveMax < 1}
                className={`inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition hover:opacity-95 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${
                  insufficientBalance
                    ? "border border-amber-700/30 bg-amber-600 text-white hover:bg-amber-500 dark:border-amber-400/50 dark:bg-amber-500/25 dark:text-amber-200 dark:hover:bg-amber-500/35"
                    : "bg-[var(--accent-solid)] text-white"
                }`}
              >
                {isPending ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Đang thanh toán...</span>
                  </>
                ) : insufficientBalance ? (
                  <>
                    <Wallet className="h-4 w-4" aria-hidden="true" />
                    <span>
                      Thiếu {shortfallAbs.toLocaleString("vi-VN")} ₫ — Xem QR nạp ngay
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>Xác nhận thanh toán</span>
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

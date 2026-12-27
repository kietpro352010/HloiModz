"use client";

import { AutoHeight } from "@animate-ui/react/primitives/effects/auto-height";
import { SlidingNumber } from "@animate-ui/react/primitives/texts/sliding-number";
import {
  motionTokens,
  useShouldReduceMotion,
} from "@animate-ui/react/utils/motion";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Flame,
  Loader2,
  Lock,
  Minus,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TicketPercent,
  Wallet,
  Wrench,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import dynamic from "next/dynamic";
import Image from "next/image";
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
  confirmManualDepositTransferredAction,
  createManualDepositAction,
} from "@/app/(member)/deposit/actions";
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
import {
  RobloxUsernameVerifyCard,
  type RobloxVerifiedProfile,
} from "@/components/store/RobloxUsernameVerifyCard";
import { RobloxGamepassScanner } from "@/components/store/RobloxGamepassScanner";
import {
  extractRobux120hTargetFromProduct,
  isRobux120hGamepassField,
} from "@/lib/roblox/gamepass";
import { useOptionalPdpVariant } from "@/components/store/PdpVariantContext";
import { formatCleanVariantLabel } from "@/components/store/ProductVariantPicker";
import { buildShopQrImageUrls } from "@/lib/payments/vietqr";
import type { Deposit } from "@/lib/supabase/types";
import type { BankInfoSettings } from "@/lib/validation/settings";
import {
  isBoostingAccountFieldMatch,
  isSensitiveServiceField,
} from "@/lib/store/cart";
import {
  getQuickOrderNoteChips,
  hasQuickNoteChip,
  readRecentNonSensitiveGameId,
  saveRecentNonSensitiveGameId,
  toggleQuickNoteChip,
} from "@/lib/store/order-customization";
import {
  parseServiceFields,
  parseVolumeTiers,
  resolveEffectiveUnitPriceClient,
} from "@/lib/utils/credential-format";
import {
  getRemainingStockLimit,
  isFixedAutoProduct,
  parseProductSpecs,
  roundUpToDepositStep,
  safeRandomUUID,
} from "@/lib/utils/product-media";
import {
  MAX_PURCHASE_QUANTITY,
} from "@/lib/constants/order";
import {
  broadcastWalletBalanceSync,
  subscribeWalletBalanceSync,
} from "@/lib/events/store-sync";
import type { CouponPreviewSuccessData } from "@/lib/validation/order";
import {
  isEmailServiceField,
  validateServiceInputsForProduct,
} from "@/lib/validation/service-inputs";

const LazyInlineQuickAuth = dynamic(
  () =>
    import("@/components/auth/InlineQuickAuth").then((m) => m.InlineQuickAuth),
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
  gameServiceType,
  variantLabel = null,
  servicePrerequisite = null,
  variantSiblings = [],
}: PurchaseModalDialogProps) {
  const router = useRouter();
  const pdpCtx = useOptionalPdpVariant();
  const shouldReduceMotion = useShouldReduceMotion();
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const descriptionId = `${baseId}-desc`;
  const noteId = `${baseId}-note`;
  const variantSelectId = `${baseId}-variant-select`;
  const couponInputId = `${baseId}-coupon`;
  const couponFeedbackId = `${baseId}-coupon-feedback`;
  const modalErrorId = `${baseId}-modal-error`;

  const [selectedVariantId, setSelectedVariantId] = useState(productId);
  const [recentGameId, setRecentGameId] = useState("");
  const [liveAuth, setLiveAuth] = useState(isAuthenticated);
  const [liveBalance, setLiveBalance] = useState(currentBalance);
  const [quantity, setQuantity] = useState(initialQuantity);
  const [qtyDraft, setQtyDraft] = useState(String(initialQuantity));
  const [customerNote, setCustomerNote] = useState("");
  const [serviceInputs, setServiceInputs] = useState<Record<string, string>>({});
  const [verifiedRobloxProfile, setVerifiedRobloxProfile] =
    useState<RobloxVerifiedProfile | null>(null);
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
  const [priceExpiredNotice, setPriceExpiredNotice] = useState<string | null>(
    null
  );
  const [, setPriceClockTick] = useState(0);
  const [isPending, startTransition] = useTransition();

  // Inline VietQR shortage top-up state (preserves all filled Roblox inputs without leaving modal)
  const [inlineDeposit, setInlineDeposit] = useState<Deposit | null>(null);
  const [inlineBankInfo, setInlineBankInfo] = useState<BankInfoSettings | null>(
    null
  );
  const [inlineBankWebhookOn, setInlineBankWebhookOn] = useState(false);
  const [inlineQrUseFallback, setInlineQrUseFallback] = useState(false);
  const [inlineTopupBusy, setInlineTopupBusy] = useState(false);
  const [inlineCheckBusy, setInlineCheckBusy] = useState(false);
  const [inlineTopupError, setInlineTopupError] = useState<string | null>(null);
  const [inlineTopupNote, setInlineTopupNote] = useState<string | null>(null);
  const [inlineTopupSuccess, setInlineTopupSuccess] = useState<string | null>(
    null
  );
  const [copiedInlineField, setCopiedInlineField] = useState<string | null>(
    null
  );

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const pointerDownOnBackdropRef = useRef(false);
  const submitLockRef = useRef(false);
  const couponReqSeqRef = useRef(0);

  const switchableSiblings = useMemo(
    () =>
      variantSiblings.filter((sib) => {
        if (
          sib.product_mode !== "paid_auto" &&
          sib.product_mode !== "paid_manual" &&
          sib.product_mode !== "service"
        ) {
          return false;
        }
        if (sib.id === productId) return true;
        if (sib.operational_status === "maintenance") return false;
        if (sib.is_on_sale === false) return false;
        const sibFixedAuto = isFixedAutoProduct(sib);
        return (
          Boolean(sib.in_stock) ||
          (sib.product_mode === "paid_auto" &&
            !sibFixedAuto &&
            Boolean(sib.allow_preorder))
        );
      }),
    [variantSiblings, productId]
  );

  const activeSibling = useMemo(() => {
    if (selectedVariantId === productId) return null;
    return (
      switchableSiblings.find((sib) => sib.id === selectedVariantId) ?? null
    );
  }, [selectedVariantId, productId, switchableSiblings]);

  const activeProductId = activeSibling ? activeSibling.id : productId;
  const activeProductName = activeSibling ? activeSibling.name : productName;
  const activeProductSlug = activeSibling ? activeSibling.slug : productSlug;
  const activeUnitPrice = activeSibling ? activeSibling.price : unitPrice;
  const activeProductMode: "paid_manual" | "paid_auto" | "service" =
    activeSibling &&
    (activeSibling.product_mode === "paid_manual" ||
      activeSibling.product_mode === "paid_auto" ||
      activeSibling.product_mode === "service")
      ? activeSibling.product_mode
      : productMode;
  const activeIsFixedAuto = activeSibling
    ? isFixedAutoProduct(activeSibling)
    : isFixedAuto;
  const activeFiniteStock = activeSibling
    ? getRemainingStockLimit({
        product_mode: activeSibling.product_mode,
        stock_limit: activeSibling.stock_limit ?? null,
        product_specs: activeSibling.product_specs,
      })
    : null;
  const activeHasFiniteStock = activeSibling
    ? activeFiniteStock !== null
    : hasFiniteStock;
  const activeAvailableKeys = activeSibling
    ? activeFiniteStock !== null
      ? activeFiniteStock
      : activeSibling.available_keys
    : availableKeys;
  const activeAllowPreorder = activeSibling
    ? Boolean(activeSibling.allow_preorder)
    : allowPreorder;
  const activeFlashSalePrice = activeSibling
    ? (activeSibling.flash_sale_price ?? null)
    : flashSalePrice;
  const activeFlashSaleEndsAt = activeSibling
    ? (activeSibling.flash_sale_ends_at ?? null)
    : flashSaleEndsAt;
  const activeVolumeTiers = useMemo(
    () =>
      activeSibling
        ? parseVolumeTiers(activeSibling.volume_tiers)
        : volumeTiers,
    [activeSibling, volumeTiers]
  );
  const activeServiceFields = useMemo(
    () =>
      activeSibling
        ? activeSibling.service_fields !== undefined
          ? parseServiceFields(activeSibling.service_fields)
          : serviceFields
        : serviceFields,
    [activeSibling, serviceFields]
  );
  const activeSlaHours = activeSibling
    ? (activeSibling.sla_hours ?? null)
    : slaHours;
  const activeSlaLabel = activeSibling
    ? (activeSibling.sla_label ?? "")
    : slaLabel;
  const activeVariantLabel = activeSibling
    ? activeSibling.variant_label.trim() || activeSibling.name
    : variantLabel;
  const activeServicePrerequisite = activeSibling
    ? parseProductSpecs(activeSibling.product_specs).service_prerequisite ?? null
    : servicePrerequisite;

  const isManualMode = activeProductMode === "paid_manual";
  const isServiceMode = activeProductMode === "service";
  const effectiveAllowPreorder = !activeIsFixedAuto && activeAllowPreorder;
  const effectiveMax =
    isManualMode || isServiceMode || activeIsFixedAuto
      ? activeHasFiniteStock
        ? Math.max(
            0,
            Math.min(maxPerOrder, activeAvailableKeys, MAX_PURCHASE_QUANTITY)
          )
        : Math.max(0, Math.min(maxPerOrder, MAX_PURCHASE_QUANTITY))
      : effectiveAllowPreorder
        ? Math.max(0, Math.min(maxPerOrder, MAX_PURCHASE_QUANTITY))
        : Math.max(
            0,
            Math.min(maxPerOrder, activeAvailableKeys, MAX_PURCHASE_QUANTITY)
          );

  const initialQuantityRef = useRef(initialQuantity);
  const effectiveMaxRef = useRef(effectiveMax);
  const authPropRef = useRef(isAuthenticated);
  const balancePropRef = useRef(currentBalance);
  const productIdPropRef = useRef(productId);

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
    productIdPropRef.current = productId;
  }, [initialQuantity, effectiveMax, isAuthenticated, currentBalance, productId]);

  // Synchronize wallet balance in real time when the user tops up in another tab
  useEffect(() => {
    return subscribeWalletBalanceSync((detail) => {
      if (typeof detail.balance === "number") {
        balancePropRef.current = detail.balance;
        setLiveBalance(detail.balance);
      }
    });
  }, []);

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
      setSelectedVariantId(productIdPropRef.current);
      setRecentGameId(readRecentNonSensitiveGameId());
      setLiveAuth(authPropRef.current);
      setLiveBalance(balancePropRef.current);
      setQuantity(boundedInitial);
      setQtyDraft(String(boundedInitial));
      setCustomerNote("");
      setServiceInputs({});
      setVerifiedRobloxProfile(null);
      setRevealedServiceFields({});
      setTouchedServiceFields({});
      setServiceConfirmChecked(false);
      setShowValidationErrors(false);
      setCouponInput("");
      setAppliedCoupon(null);
      setCouponMsg(null);
      setCouponLoading(false);
      setErrorMsg(null);
      setPriceExpiredNotice(null);
      setPriceClockTick((n) => n + 1);
      setIdempotencyKey(createIdempotencyKey());
      setInlineDeposit(null);
      setInlineTopupError(null);
      setInlineTopupNote(null);
      setInlineTopupSuccess(null);
      setInlineQrUseFallback(false);
      setCopiedInlineField(null);
    });
    return () => cancelAnimationFrame(resetRaf);
  }, [open, openSeq]);

  const clampedQuantity =
    effectiveMax > 0 ? Math.min(Math.max(1, quantity), effectiveMax) : 1;

  const isPreorderFlow =
    activeProductMode === "paid_auto" &&
    !activeIsFixedAuto &&
    effectiveAllowPreorder &&
    clampedQuantity > activeAvailableKeys;
  const isDeferredFulfillment =
    isManualMode || isServiceMode || isPreorderFlow;

  const quickNoteChips = useMemo(
    () => getQuickOrderNoteChips(gameServiceType, activeProductMode),
    [gameServiceType, activeProductMode]
  );

  const singleUnitResolution = resolveEffectiveUnitPriceClient(
    {
      price: activeUnitPrice,
      flash_sale_price: activeFlashSalePrice,
      flash_sale_ends_at: activeFlashSaleEndsAt,
      volume_tiers: [],
    },
    1
  );

  const priceResolution = resolveEffectiveUnitPriceClient(
    {
      price: activeUnitPrice,
      flash_sale_price: activeFlashSalePrice,
      flash_sale_ends_at: activeFlashSaleEndsAt,
      volume_tiers: activeVolumeTiers,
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
  const roundedDepositAmount = roundUpToDepositStep(shortfallAbs, 1_000, 1_000);
  const depositRedirectHref = `/deposit?amount=${roundedDepositAmount}&shortfall=${shortfallAbs}&returnTo=${encodeURIComponent(`/store/${activeProductSlug}`)}`;

  const serviceValidation = useMemo(
    () =>
      isServiceMode && activeServiceFields.length > 0
        ? validateServiceInputsForProduct(activeServiceFields, serviceInputs)
        : {
            ok: true,
            fieldErrors: {},
            fieldWarnings: {},
            suggestedValues: {},
            firstError: null,
          },
    [isServiceMode, activeServiceFields, serviceInputs]
  );

  const missingRequiredServiceField =
    isServiceMode && activeServiceFields.length > 0 && !serviceValidation.ok;
  const needsServiceStep2Confirm =
    isServiceMode && activeServiceFields.length > 0 && serviceValidation.ok;

  const nextVolumeTierUpsell = useMemo(() => {
    for (const tier of activeVolumeTiers) {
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
  }, [activeVolumeTiers, clampedQuantity, effectiveMax, effectiveUnitPrice]);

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
              ...activeVolumeTiers.map((t) => t.min_qty),
            ].filter((q) => q >= 1 && q <= effectiveMax)
          )
        ).sort((a, b) => a - b)
      : [];

  const applyCouponCode = useCallback(
    async (rawCode: string, qtyOverride?: number, productIdOverride?: string) => {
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
          productId: productIdOverride ?? activeProductId,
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
    [activeProductId, clampedQuantity]
  );

  const handleSelectInlineVariant = (nextVariantId: string) => {
    if (isPending || submitLockRef.current || nextVariantId === activeProductId) {
      return;
    }
    setSelectedVariantId(nextVariantId);
    pdpCtx?.selectVariant(nextVariantId);
    setQuantity(1);
    setQtyDraft("1");
    setServiceConfirmChecked(false);
    setErrorMsg(null);
    setIdempotencyKey(createIdempotencyKey());
    if (appliedCoupon) {
      void applyCouponCode(appliedCoupon.code, 1, nextVariantId);
    }
  };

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
      const firstErrKey = Object.keys(serviceValidation.fieldErrors)[0];
      if (firstErrKey && typeof document !== "undefined") {
        window.requestAnimationFrame(() => {
          const el = document.getElementById(`${baseId}-sf-${firstErrKey}`);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            el.focus({ preventScroll: true });
          }
        });
      }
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
        if (isServiceMode && activeServiceFields.length > 0) {
          for (const field of activeServiceFields) {
            if (isSensitiveServiceField(field.id, field.label)) continue;
            if (isEmailServiceField(field.id, field.label)) continue;
            const candidate = (serviceInputs[field.id] ?? "").trim();
            if (
              candidate &&
              (isBoostingAccountFieldMatch(field, "username") ||
                field.id.toLowerCase().includes("uid") ||
                field.label.toLowerCase().includes("uid") ||
                field.label.toLowerCase().includes("tên nhân vật"))
            ) {
              saveRecentNonSensitiveGameId(candidate);
              break;
            }
          }
        }
        const trimmedNote = customerNote.trim();
        const result = await purchaseProductAction({
          productId: activeProductId,
          productSlug: activeProductSlug,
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
          if (result.error.includes("Số dư ví không đủ")) {
            const status = await pollCheckoutWalletStatusAction().catch(() => null);
            const actualBalance =
              status?.authenticated && typeof status.balance === "number"
                ? status.balance
                : liveBalance;
            const actualShortfall = Math.max(1, totalAmount - actualBalance);
            const nextRounded = roundUpToDepositStep(actualShortfall, 1_000, 1_000);
            onRequestClose();
            router.push(
              `/deposit?amount=${nextRounded}&shortfall=${actualShortfall}&returnTo=${encodeURIComponent(`/store/${activeProductSlug}`)}`
            );
            return;
          }
          setErrorMsg(result.error);
          router.refresh();
          return;
        }

        onRequestClose();
        broadcastWalletBalanceSync({ balance: result.data.balanceAfter });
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
    serviceValidation.fieldErrors,
    baseId,
    idempotencyKey,
    customerNote,
    activeProductId,
    activeProductSlug,
    activeServiceFields,
    clampedQuantity,
    totalAmount,
    liveBalance,
    isDeferredFulfillment,
    appliedCoupon,
    isServiceMode,
    serviceInputs,
    onRequestClose,
    router,
  ]);

  const applyInlinePaidBalance = useCallback(
    (newBalance: number) => {
      balancePropRef.current = newBalance;
      setLiveBalance(newBalance);
      broadcastWalletBalanceSync({ balance: newBalance });
      setInlineDeposit(null);
      setInlineTopupError(null);
      setInlineTopupNote(null);
      setInlineTopupSuccess(
        "Ví đã được cộng tiền! Bấm Xác nhận thanh toán bên dưới để hoàn tất đơn."
      );
      router.refresh();
    },
    [router]
  );

  // Auto-poll inline shortage deposit every 5s while pending inside modal
  useEffect(() => {
    if (!open || !inlineDeposit || inlineDeposit.status !== "pending") return;
    let cancelled = false;
    const depositId = inlineDeposit.id;

    const pollOnce = async () => {
      if (cancelled) return;
      try {
        const res = await fetch(
          `/api/payments/deposit-status?depositId=${encodeURIComponent(depositId)}`,
          { cache: "no-store" }
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          deposit?: { status?: string };
          balance?: number;
        };
        if (cancelled) return;
        if (data.deposit?.status === "paid") {
          if (typeof data.balance === "number") {
            applyInlinePaidBalance(data.balance);
          } else {
            const status = await pollCheckoutWalletStatusAction().catch(
              () => null
            );
            if (!cancelled && status?.authenticated) {
              applyInlinePaidBalance(status.balance);
            }
          }
        } else if (
          data.deposit?.status === "expired" ||
          data.deposit?.status === "cancelled" ||
          data.deposit?.status === "failed"
        ) {
          setInlineDeposit(null);
          setInlineTopupError(
            "Mã nạp nhanh đã hết hạn hoặc bị hủy. Bấm lại để tạo mã VietQR mới."
          );
        }
      } catch {
        // Silent retry on next tick
      }
    };

    const timer = window.setInterval(() => {
      void pollOnce();
    }, 5_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [open, inlineDeposit, applyInlinePaidBalance]);

  const handleStartInlineVietQr = useCallback(async () => {
    if (inlineTopupBusy || !liveAuth) return;
    setInlineTopupBusy(true);
    setInlineTopupError(null);
    setInlineTopupNote(null);
    setInlineTopupSuccess(null);
    try {
      const [depRes, walletRes] = await Promise.all([
        createManualDepositAction({
          amount: roundedDepositAmount,
          userNote: `Nạp nhanh cho ${activeProductSlug}`,
        }),
        pollCheckoutWalletStatusAction(),
      ]);
      if (walletRes.authenticated) {
        setInlineBankInfo(walletRes.bankInfo);
        setInlineBankWebhookOn(walletRes.bankWebhookConfigured);
        if (walletRes.balance !== liveBalance) {
          setLiveBalance(walletRes.balance);
        }
      }
      if (!depRes.ok || !depRes.deposit) {
        setInlineTopupError(depRes.message || "Không thể tạo mã VietQR lúc này.");
        return;
      }
      setInlineDeposit(depRes.deposit);
      setInlineQrUseFallback(false);
    } catch {
      setInlineTopupError(
        "Không thể kết nối máy chủ nạp tiền. Bạn có thể chuyển sang trang Nạp tiền."
      );
    } finally {
      setInlineTopupBusy(false);
    }
  }, [
    inlineTopupBusy,
    liveAuth,
    roundedDepositAmount,
    activeProductSlug,
    liveBalance,
  ]);

  const handleCheckInlineDepositNow = useCallback(async () => {
    if (!inlineDeposit || inlineCheckBusy) return;
    setInlineCheckBusy(true);
    setInlineTopupError(null);
    setInlineTopupNote(null);
    try {
      if (!inlineBankWebhookOn && !inlineDeposit.user_confirmed_at) {
        await confirmManualDepositTransferredAction(inlineDeposit.id).catch(() => null);
      }
      const res = await fetch(
        `/api/payments/deposit-status?depositId=${encodeURIComponent(inlineDeposit.id)}&reconcile=1`,
        { cache: "no-store" }
      );
      const data = (await res.json().catch(() => ({}))) as {
        deposit?: { status?: string };
        balance?: number;
        reconcileMessage?: string;
        error?: string;
      };
      if (!res.ok) {
        setInlineTopupError(
          data.error || "Chưa kiểm tra được trạng thái chuyển khoản. Thử lại sau giây lát."
        );
        return;
      }
      if (data.deposit?.status === "paid") {
        if (typeof data.balance === "number") {
          applyInlinePaidBalance(data.balance);
        } else {
          const status = await pollCheckoutWalletStatusAction().catch(
            () => null
          );
          if (status?.authenticated) {
            applyInlinePaidBalance(status.balance);
          }
        }
        return;
      }
      setInlineTopupNote(
        data.reconcileMessage ||
          (inlineBankWebhookOn
            ? "Đã kiểm tra sao kê ngân hàng — chưa ghi nhận giao dịch khớp. Nếu bạn vừa chuyển, vui lòng đợi 15 giây rồi kiểm tra lại."
            : "Đã gửi thông báo đã chuyển khoản tới Admin duyệt. Số dư sẽ tự cập nhật ngay tại đây.")
      );
    } catch {
      setInlineTopupError("Lỗi mạng khi kiểm tra trạng thái nạp tiền.");
    } finally {
      setInlineCheckBusy(false);
    }
  }, [
    inlineDeposit,
    inlineCheckBusy,
    inlineBankWebhookOn,
    applyInlinePaidBalance,
  ]);

  const copyInlineValue = useCallback((key: string, value: string) => {
    if (!value || typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    void navigator.clipboard.writeText(value).then(() => {
      setCopiedInlineField(key);
      window.setTimeout(() => {
        setCopiedInlineField((prev) => (prev === key ? null : prev));
      }, 1800);
    });
  }, []);

  const inlineQrResolution = useMemo(() => {
    if (!inlineDeposit || !inlineBankInfo) return null;
    return buildShopQrImageUrls({
      bankInfo: inlineBankInfo,
      amount: inlineDeposit.amount,
      transferCode: inlineDeposit.transfer_note ?? inlineDeposit.app_trans_id,
      preferSePay: inlineBankWebhookOn,
    });
  }, [inlineDeposit, inlineBankInfo, inlineBankWebhookOn]);

  const handleConfirmPurchase = () => {
    if (!liveAuth) return;
    if (insufficientBalance) {
      if (inlineDeposit) {
        void handleCheckInlineDepositNow();
      } else {
        void handleStartInlineVietQr();
      }
      return;
    }
    if (missingRequiredServiceField) {
      setShowValidationErrors(true);
      setErrorMsg(
        serviceValidation.firstError ??
          "Vui lòng điền đầy đủ các trường thông tin dịch vụ bắt buộc (*)."
      );
      const firstErrKey = Object.keys(serviceValidation.fieldErrors)[0];
      if (firstErrKey && typeof document !== "undefined") {
        window.requestAnimationFrame(() => {
          const el = document.getElementById(`${baseId}-sf-${firstErrKey}`);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            el.focus({ preventScroll: true });
          }
        });
      }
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
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-4 pt-4 pb-3 sm:px-6 sm:pt-5 sm:pb-3.5">
              <div>
                <h2
                  id={titleId}
                  className="text-lg font-bold text-[var(--text-primary)]"
                >
                  {gameServiceType === "boosting"
                    ? "Xác nhận đặt Cày thuê"
                    : gameServiceType === "item"
                      ? "Xác nhận mua Vật phẩm Ingame"
                      : gameServiceType === "account" ||
                          gameServiceType === "account_random"
                        ? "Xác nhận mua Acc Game"
                        : isServiceMode
                          ? "Xác nhận đặt sản phẩm thủ công"
                          : isManualMode
                            ? "Xác nhận đặt mua (Thủ công)"
                            : isPreorderFlow
                              ? "Xác nhận Đặt trước (Pre-order)"
                              : activeIsFixedAuto
                                ? "Xác nhận mua & Nhận tự động"
                                : "Xác nhận mua sản phẩm"}
                </h2>
                <p id={descriptionId} className="mt-0.5 text-xs text-slate-500">
                  {gameServiceType === "boosting"
                    ? "Điền thông tin acc (che bảo mật) & thanh toán bằng Ví."
                    : gameServiceType === "item"
                      ? "Chỉ cần Username Roblox — không cần mật khẩu."
                      : gameServiceType === "account" ||
                          gameServiceType === "account_random"
                        ? "Thanh toán Ví — nhận TK | MK tức thì."
                        : isServiceMode
                          ? activeSlaHours || activeSlaLabel
                            ? "Điền thông tin yêu cầu và thanh toán bằng Ví — cam kết hoàn thành đúng hẹn."
                            : "Điền thông tin cần thiết và thanh toán bằng Ví để shop xử lý."
                          : isManualMode
                            ? "Thanh toán bằng Ví, shop kiểm tra và giao thủ công vào hóa đơn."
                            : isPreorderFlow
                              ? "Đặt trước giữ suất — ưu tiên giao ngay khi kho có hàng."
                              : activeIsFixedAuto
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
              {!liveAuth && (
                <div
                  data-testid="purchase-guest-auth-top-banner"
                  className="flex items-center justify-between gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs text-[#1447E6] dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-blue-200"
                >
                  <span className="min-w-0 flex-1 font-medium leading-snug">
                    Đăng nhập hoặc tạo tài khoản 10 giây để thanh toán bằng Ví.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const authEl = document.getElementById(
                        `${baseId}-inline-auth`
                      );
                      authEl?.scrollIntoView({
                        behavior: "smooth",
                        block: "center",
                      });
                      const firstInput = authEl?.querySelector("input");
                      if (firstInput instanceof HTMLInputElement) {
                        firstInput.focus();
                      }
                    }}
                    className="inline-flex min-h-8 shrink-0 items-center rounded-lg bg-[var(--accent-solid)] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:brightness-110"
                  >
                    Đăng nhập ngay
                  </button>
                </div>
              )}

              {gameServiceType && gameServiceType !== "other" && (
                <div
                  data-testid="purchase-game-safety-box"
                  className={`rounded-xl border px-3 py-2 text-[11px] leading-snug ${
                    gameServiceType === "boosting"
                      ? "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-100"
                      : gameServiceType === "item"
                        ? "border-blue-200 bg-blue-50 text-slate-800 dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-slate-100"
                        : "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-100"
                  }`}
                >
                  {gameServiceType === "boosting" ? (
                    <p>
                      {activeServicePrerequisite ? (
                        <>
                          <strong>Điều kiện:</strong> {activeServicePrerequisite} ·{" "}
                        </>
                      ) : null}
                      <strong>Không vào game</strong> khi đơn đang cày (mật khẩu che bảo mật).
                    </p>
                  ) : gameServiceType === "item" ? (
                    <p>
                      <strong>Chỉ cần Username Roblox</strong> — không cần mật khẩu
                      {activeServicePrerequisite ? ` · ${activeServicePrerequisite}` : ""}.
                    </p>
                  ) : (
                    <p>
                      Trả <strong>TK | MK</strong> tự động ngay tại Đơn hàng — đổi mật khẩu &amp; bật 2FA ngay sau khi nhận.
                    </p>
                  )}
                </div>
              )}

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

              <div className="vault-surface space-y-2.5 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    {activeProductName}
                  </p>
                  {activeVariantLabel?.trim() && (
                    <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#1447E6] dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-blue-300">
                      Gói: {formatCleanVariantLabel(activeVariantLabel.trim())}
                    </span>
                  )}
                </div>

                {switchableSiblings.length >= 2 && (
                  <div
                    data-testid="purchase-inline-variant-switcher"
                    className="space-y-1.5 border-t border-slate-200/80 pt-2 dark:border-[#272D3D]"
                  >
                    <label
                      htmlFor={variantSelectId}
                      className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                    >
                      Đổi nhanh gói cùng nhóm ({switchableSiblings.length} gói):
                    </label>
                    {switchableSiblings.length <= 5 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {switchableSiblings.map((sib) => {
                          const isChosen = sib.id === activeProductId;
                          const sibPrice = resolveEffectiveUnitPriceClient(
                            {
                              price: sib.price,
                              flash_sale_price: sib.flash_sale_price ?? null,
                              flash_sale_ends_at:
                                sib.flash_sale_ends_at ?? null,
                              volume_tiers: [],
                            },
                            1
                          ).unitPrice;
                          const sibLabel = formatCleanVariantLabel(
                            sib.variant_label.trim() || sib.name
                          );
                          return (
                            <button
                              key={sib.id}
                              type="button"
                              disabled={isPending}
                              aria-pressed={isChosen}
                              onClick={() => handleSelectInlineVariant(sib.id)}
                              className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition active:scale-[0.98] ${
                                isChosen
                                  ? "border-[var(--accent-primary)] bg-blue-50 text-[var(--accent-primary)] dark:bg-blue-500/20 dark:text-blue-200"
                                  : "border-slate-200 bg-[var(--bg-secondary)] text-slate-700 hover:border-slate-300 dark:border-[#272D3D] dark:text-slate-200"
                              }`}
                            >
                              <span>{sibLabel}</span>
                              <span className="font-mono text-[10px] opacity-85 tabular-nums">
                                {sibPrice.toLocaleString("vi-VN")}₫
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <select
                        id={variantSelectId}
                        disabled={isPending}
                        value={activeProductId}
                        onChange={(e) =>
                          handleSelectInlineVariant(e.target.value)
                        }
                        className="h-9 w-full rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none dark:border-[#272D3D]"
                      >
                        {switchableSiblings.map((sib) => {
                          const sibPrice = resolveEffectiveUnitPriceClient(
                            {
                              price: sib.price,
                              flash_sale_price: sib.flash_sale_price ?? null,
                              flash_sale_ends_at:
                                sib.flash_sale_ends_at ?? null,
                              volume_tiers: [],
                            },
                            1
                          ).unitPrice;
                          const sibLabel = formatCleanVariantLabel(
                            sib.variant_label.trim() || sib.name
                          );
                          return (
                            <option key={sib.id} value={sib.id}>
                              {sibLabel} — {sibPrice.toLocaleString("vi-VN")} ₫
                            </option>
                          );
                        })}
                      </select>
                    )}
                  </div>
                )}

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

              <div className="vault-surface rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="block text-xs font-medium text-slate-800">
                      Số lượng mua
                    </span>
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {isServiceMode
                        ? activeHasFiniteStock
                          ? `Kho còn ${activeAvailableKeys} suất`
                          : "Tùy chỉnh số suất"
                        : isManualMode
                          ? activeHasFiniteStock
                            ? `Kho còn ${activeAvailableKeys} suất`
                            : "Tùy chỉnh số lượng"
                          : activeIsFixedAuto
                            ? activeHasFiniteStock
                              ? `Kho còn ${activeAvailableKeys} suất`
                              : "Giao tự động tức thì"
                            : effectiveAllowPreorder
                              ? `Sẵn ${activeAvailableKeys} · Hỗ trợ đặt trước`
                              : `Kho còn ${activeAvailableKeys} SP`}
                    </span>
                  </div>
                  {effectiveMax === 1 ? (
                    <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-xs font-bold text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300">
                      x1 (Duy nhất)
                    </span>
                  ) : (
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
                  )}
                </div>

                {nextVolumeTierUpsell && (
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-500/10 px-2.5 py-2 text-[11px] text-emerald-700">
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles
                        className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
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
                      const tier = activeVolumeTiers.find(
                        (t) => t.min_qty === preset
                      );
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
                          className={`min-h-9 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition active:scale-[0.97] sm:min-h-8 sm:px-2.5 sm:py-0.5 ${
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
                <div className="space-y-2.5 rounded-xl border border-sky-200 bg-cyan-500/5 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs text-sky-700">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <Wrench
                        className="h-3.5 w-3.5 shrink-0 text-cyan-500"
                        aria-hidden="true"
                      />
                      <span>Thông tin nhận đơn</span>
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeServiceFields.some((f) =>
                        isSensitiveServiceField(f.id, f.label)
                      ) && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:border-sky-500/35 dark:bg-[#111A2E] dark:text-sky-300">
                          <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                          <span>Che bảo mật</span>
                        </span>
                      )}
                      {(activeSlaLabel || activeSlaHours) && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-sky-700">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          <span>
                            {activeSlaLabel || `~${activeSlaHours} giờ`}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                  {clampedQuantity > 1 && activeServiceFields.length > 0 && (
                    <p className="text-[11px] text-sky-700 opacity-90">
                      Đặt x{clampedQuantity} suất cho nhiều tài khoản khác nhau? Ghi rõ từng tài khoản ở mục Ghi chú bên dưới.
                    </p>
                  )}

                  {activeServiceFields.map((field) => {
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
                    const isRobloxUsernameField =
                      !inputAttrs.isSensitive &&
                      !isEmailField &&
                      (field.id === "game_username" ||
                        isBoostingAccountFieldMatch(field, "username"));
                    const canOfferRecentIdFill =
                      !inputAttrs.isSensitive &&
                      !isEmailField &&
                      recentGameId.length > 0 &&
                      !(serviceInputs[field.id] ?? "").trim() &&
                      (isRobloxUsernameField ||
                        field.id.toLowerCase().includes("uid") ||
                        field.label.toLowerCase().includes("uid") ||
                        field.label.toLowerCase().includes("tên nhân vật"));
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
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <label
                            htmlFor={fieldInputId}
                            className="block text-[11px] font-medium text-slate-800"
                          >
                            {field.label}{" "}
                            {field.required !== false && (
                              <span className="text-rose-600">*</span>
                            )}
                          </label>
                          {canOfferRecentIdFill && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => {
                                setServiceInputs((prev) => ({
                                  ...prev,
                                  [field.id]: recentGameId,
                                }));
                                setServiceConfirmChecked(false);
                                setErrorMsg(null);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-primary)] hover:bg-blue-100 dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-blue-300"
                            >
                              Điền nhanh: {recentGameId}
                            </button>
                          )}
                        </div>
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
                          ) : isRobloxUsernameField ? (
                            <input
                              id={fieldInputId}
                              type="text"
                              required={field.required !== false}
                              maxLength={100}
                              disabled={isPending}
                              autoComplete="username"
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
                                "Nhập đúng Username Roblox (VD: ZeroxPlayerVN)"
                              }
                              className={`h-10 w-full rounded-lg border bg-[var(--bg-primary)] px-3 text-xs text-slate-900 placeholder:text-slate-500 ${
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
                        {isRobloxUsernameField && (
                          <RobloxUsernameVerifyCard
                            username={fieldVal}
                            disabled={isPending}
                            onProfileVerified={setVerifiedRobloxProfile}
                            onApplyCanonicalUsername={(canonical) => {
                              setServiceInputs((prev) => ({
                                ...prev,
                                [field.id]: canonical,
                              }));
                              setServiceConfirmChecked(false);
                              setErrorMsg(null);
                            }}
                          />
                        )}
                        {isRobux120hGamepassField(field.id, field.label) &&
                          (() => {
                            const robuxTarget =
                              extractRobux120hTargetFromProduct({
                                slug: activeProductSlug,
                                name: activeProductName,
                                variantLabel: activeVariantLabel,
                              });
                            const usernameFieldVal =
                              serviceInputs.game_username ??
                              Object.entries(serviceInputs).find(([k]) =>
                                k.toLowerCase().includes("username")
                              )?.[1] ??
                              "";
                            const matchedUserId =
                              verifiedRobloxProfile &&
                              verifiedRobloxProfile.username.toLowerCase() ===
                                usernameFieldVal
                                  .trim()
                                  .replace(/^@+/, "")
                                  .toLowerCase()
                                ? verifiedRobloxProfile.id
                                : null;
                            return (
                              <RobloxGamepassScanner
                                robloxUsername={usernameFieldVal}
                                robloxUserId={matchedUserId}
                                expectedRobuxNet={robuxTarget?.robuxNet ?? null}
                                expectedGamepassPrice={
                                  robuxTarget?.gamepassPrice ?? null
                                }
                                currentLinkValue={fieldVal}
                                disabled={isPending}
                                onSelectGamePassUrl={(url) => {
                                  setServiceInputs((prev) => ({
                                    ...prev,
                                    [field.id]: url,
                                  }));
                                  setServiceConfirmChecked(false);
                                  setErrorMsg(null);
                                }}
                              />
                            );
                          })()}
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
                        {activeServiceFields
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
                        {gameServiceType === "item"
                          ? "— tôi đã kiểm tra chính xác Tên nhân vật / Game ID (UID) để nhận vật phẩm."
                          : gameServiceType === "boosting"
                            ? "— tôi xác nhận đúng thông tin tài khoản và sẽ không đăng nhập game trong lúc đơn đang cày."
                            : "— tôi xác nhận chính xác để nhận dịch vụ."}
                      </span>
                    </label>
                  )}
                </div>
              )}

              {isDeferredFulfillment && (
                <details
                  open={customerNote.trim().length > 0 ? true : undefined}
                  className="group rounded-xl border border-slate-200/90 bg-[var(--bg-primary)] px-3 py-2 dark:border-[#272D3D]"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-0.5 text-xs font-medium text-slate-700 hover:text-[var(--accent-primary)] dark:text-slate-200 [&::-webkit-details-marker]:hidden">
                    <span className="inline-flex items-center gap-1.5">
                      <Plus className="h-3.5 w-3.5 text-[var(--accent-primary)] group-open:hidden" aria-hidden="true" />
                      <Minus className="hidden h-3.5 w-3.5 text-slate-400 group-open:inline" aria-hidden="true" />
                      <span>
                        {gameServiceType === "boosting"
                          ? "Thêm ghi chú cho thợ cày (tùy chọn)"
                          : "Thêm ghi chú cho Shop (tùy chọn)"}
                      </span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                      {customerNote.length > 0 ? (
                        `${customerNote.length}/500`
                      ) : (
                        <>
                          <span className="group-open:hidden">Mở</span>
                          <span className="hidden group-open:inline">Thu gọn</span>
                        </>
                      )}
                    </span>
                  </summary>
                  <div className="mt-2 space-y-2 border-t border-slate-200/70 pt-2 dark:border-[#272D3D]">
                    {quickNoteChips.length > 0 && (
                      <div
                        data-testid="purchase-quick-note-chips"
                        className="flex flex-wrap gap-1.5"
                      >
                        {quickNoteChips.map((chip) => {
                          const active = hasQuickNoteChip(
                            customerNote,
                            chip.text
                          );
                          return (
                            <button
                              key={chip.id}
                              type="button"
                              disabled={isPending}
                              aria-pressed={active}
                              onClick={() =>
                                setCustomerNote((prev) =>
                                  toggleQuickNoteChip(prev, chip.text)
                                )
                              }
                              className={`inline-flex min-h-7 items-center rounded-lg border px-2 py-0.5 text-[11px] font-medium transition active:scale-[0.98] ${
                                active
                                  ? "border-[var(--accent-primary)] bg-blue-50 text-[var(--accent-primary)] dark:bg-blue-500/20 dark:text-blue-200"
                                  : "border-slate-200 bg-[var(--bg-secondary)] text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-[#272D3D] dark:text-slate-300"
                              }`}
                            >
                              {active ? `✓ ${chip.label}` : `+ ${chip.label}`}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <label htmlFor={noteId} className="visually-hidden">
                      Ghi chú thêm cho Shop
                    </label>
                    <textarea
                      id={noteId}
                      rows={2}
                      maxLength={500}
                      disabled={isPending}
                      value={customerNote}
                      onChange={(e) => setCustomerNote(e.target.value)}
                      placeholder="Nhập yêu cầu riêng (hoặc bấm chọn nhanh các gợi ý phía trên)..."
                      className="vault-surface w-full rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-slate-500 disabled:opacity-60"
                    />
                  </div>
                </details>
              )}

              <details
                open={
                  publicCoupons.length > 0 ||
                  Boolean(appliedCoupon) ||
                  Boolean(couponMsg) ||
                  couponInput.trim().length > 0
                    ? true
                    : undefined
                }
                className="group vault-surface rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-2 dark:border-[#272D3D]"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-0.5 text-xs font-medium text-slate-700 hover:text-[var(--accent-primary)] dark:text-slate-200 [&::-webkit-details-marker]:hidden">
                  <span className="inline-flex items-center gap-1.5">
                    <TicketPercent
                      className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                      aria-hidden="true"
                    />
                    <span>
                      {appliedCoupon
                        ? `Mã giảm giá: ${appliedCoupon.code}`
                        : "Mã giảm giá / Voucher"}
                    </span>
                  </span>
                  <span className="text-[11px] font-medium text-slate-400 group-open:hidden">
                    Nhập mã
                  </span>
                  <span className="hidden text-[11px] font-medium text-slate-400 group-open:inline">
                    Thu gọn
                  </span>
                </summary>
                <div className="mt-2 space-y-2 border-t border-slate-200/70 pt-2 dark:border-[#272D3D]">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={couponInputId}
                      className="text-[11px] font-medium text-slate-600 dark:text-slate-300"
                    >
                      Chọn hoặc nhập mã ưu đãi
                    </label>
                    {appliedCoupon && (
                      <button
                        type="button"
                        onClick={clearCoupon}
                        disabled={isPending || couponLoading}
                        className="min-h-8 px-2 text-[11px] font-medium text-rose-700 hover:underline disabled:opacity-50"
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
                      if (e.key === "Process") return;
                      if (e.key === "Enter") {
                        if (e.nativeEvent.isComposing || e.keyCode === 229) {
                          return;
                        }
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
              </details>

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
                            ? "text-rose-700"
                            : "text-emerald-700"
                        }`}
                      >
                        {remainingBalance.toLocaleString("vi-VN")} ₫
                      </span>
                    </div>
                  </>
                )}
              </div>

              <AutoHeight
                deps={[
                  liveAuth,
                  insufficientBalance,
                  shortfallAbs,
                  inlineDeposit?.id ?? "",
                  inlineTopupError ?? "",
                  inlineTopupNote ?? "",
                  inlineTopupSuccess ?? "",
                ]}
                transition={motionTokens.spring.height}
              >
                {!liveAuth ? (
                  <div id={`${baseId}-inline-auth`}>
                    <LazyInlineQuickAuth
                      onAuthenticated={handleQuickAuthenticated}
                    />
                  </div>
                ) : inlineTopupSuccess && !insufficientBalance ? (
                  <div
                    role="status"
                    data-testid="purchase-inline-topup-success"
                    className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:border-emerald-500/35 dark:text-emerald-200"
                  >
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                      aria-hidden="true"
                    />
                    <span>{inlineTopupSuccess}</span>
                  </div>
                ) : (
                  insufficientBalance && (
                    <div
                      data-testid="purchase-inline-shortage-topup"
                      className="space-y-2.5"
                    >
                      <div className="rounded-xl border border-amber-200 bg-amber-500/10 p-3.5 text-xs dark:border-amber-500/35">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-amber-900 dark:text-amber-200">
                              Số dư ví còn thiếu{" "}
                              <span className="font-mono tabular-nums">
                                {shortfallAbs.toLocaleString("vi-VN")} ₫
                              </span>
                            </p>
                            <p className="mt-1 text-[11px] leading-relaxed text-amber-800/90 dark:text-amber-200/85">
                              Nạp nhanh đúng{" "}
                              <strong className="font-mono">
                                {roundedDepositAmount.toLocaleString("vi-VN")} ₫
                              </strong>{" "}
                              bằng VietQR ngay tại đây — giữ nguyên toàn bộ thông tin tài khoản game bạn vừa nhập.
                            </p>
                          </div>
                        </div>

                        {!inlineDeposit ? (
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              data-testid="purchase-inline-vietqr-start-btn"
                              disabled={inlineTopupBusy}
                              onClick={() => void handleStartInlineVietQr()}
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--accent-solid)] px-3 py-1.5 text-[11.5px] font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
                            >
                              {inlineTopupBusy ? (
                                <Loader2
                                  className="h-3.5 w-3.5 animate-spin"
                                  aria-hidden="true"
                                />
                              ) : (
                                <QrCode
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              )}
                              <span>
                                {inlineTopupBusy
                                  ? "Đang tạo mã VietQR..."
                                  : `Hiện mã VietQR ${roundedDepositAmount.toLocaleString("vi-VN")} ₫ tại đây`}
                              </span>
                            </button>
                            <Link
                              href={depositRedirectHref}
                              onClick={onRequestClose}
                              className="inline-flex min-h-9 items-center rounded-lg border border-amber-300 bg-white/80 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 transition hover:bg-white dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200"
                            >
                              Nạp thẻ cào / số khác →
                            </Link>
                          </div>
                        ) : (
                          <div
                            data-testid="purchase-inline-vietqr-panel"
                            className="mt-3 space-y-2.5 rounded-xl border border-blue-200 bg-white p-3 text-slate-800 dark:border-blue-500/35 dark:bg-[#0D1321] dark:text-slate-100"
                          >
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                              {(() => {
                                const qrSrc = inlineQrUseFallback
                                  ? inlineQrResolution?.fallbackUrl ||
                                    inlineBankInfo?.qr_image_url ||
                                    null
                                  : inlineQrResolution?.primaryUrl ||
                                    inlineBankInfo?.qr_image_url ||
                                    null;
                                if (!qrSrc) return null;
                                return (
                                  <div className="mx-auto shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white p-1.5 sm:mx-0">
                                    <Image
                                      src={qrSrc}
                                      alt="Mã VietQR nạp nhanh"
                                      width={128}
                                      height={128}
                                      unoptimized
                                      onError={() => {
                                        if (!inlineQrUseFallback) {
                                          setInlineQrUseFallback(true);
                                        }
                                      }}
                                      className="h-32 w-32 object-contain"
                                    />
                                  </div>
                                );
                              })()}

                              <div className="min-w-0 flex-1 space-y-1.5 text-[11px]">
                                <p className="font-semibold text-slate-900 dark:text-white">
                                  {inlineBankInfo?.bank_name || "Chuyển khoản ngân hàng"}
                                  {inlineBankInfo?.account_holder
                                    ? ` · ${inlineBankInfo.account_holder}`
                                    : ""}
                                </p>

                                {inlineQrResolution?.effectiveAccount && (
                                  <div className="flex items-center justify-between gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 dark:border-[#272D3D] dark:bg-[#161F33]">
                                    <span className="truncate font-mono font-semibold">
                                      STK: {inlineQrResolution.effectiveAccount}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        copyInlineValue(
                                          "acc",
                                          inlineQrResolution.effectiveAccount
                                        )
                                      }
                                      className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-semibold text-[var(--accent-primary)]"
                                    >
                                      {copiedInlineField === "acc" ? (
                                        <Check className="h-3 w-3" />
                                      ) : (
                                        <Copy className="h-3 w-3" />
                                      )}
                                      <span>
                                        {copiedInlineField === "acc" ? "Đã chép" : "Chép"}
                                      </span>
                                    </button>
                                  </div>
                                )}

                                <div className="flex items-center justify-between gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 dark:border-blue-500/35 dark:bg-blue-500/15">
                                  <span className="truncate font-mono font-bold text-[#1447E6] dark:text-blue-200">
                                    ND: {inlineQrResolution?.effectiveMemo || inlineDeposit.transfer_note || inlineDeposit.app_trans_id}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      copyInlineValue(
                                        "memo",
                                        inlineQrResolution?.effectiveMemo ||
                                          inlineDeposit.transfer_note ||
                                          inlineDeposit.app_trans_id
                                      )
                                    }
                                    className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-semibold text-[#1447E6] dark:text-blue-200"
                                  >
                                    {copiedInlineField === "memo" ? (
                                      <Check className="h-3 w-3" />
                                    ) : (
                                      <Copy className="h-3 w-3" />
                                    )}
                                    <span>
                                      {copiedInlineField === "memo" ? "Đã chép" : "Chép"}
                                    </span>
                                  </button>
                                </div>

                                <div className="flex items-center justify-between gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 dark:border-[#272D3D] dark:bg-[#161F33]">
                                  <span className="font-mono font-semibold tabular-nums">
                                    Số tiền: {inlineDeposit.amount.toLocaleString("vi-VN")} ₫
                                  </span>
                                  <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 dark:text-emerald-300">
                                    <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                    Tự kiểm tra 5s
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <button
                                type="button"
                                data-testid="purchase-inline-reconcile-btn"
                                disabled={inlineCheckBusy}
                                onClick={() => void handleCheckInlineDepositNow()}
                                className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                              >
                                {inlineCheckBusy ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <RefreshCw className="h-3.5 w-3.5" />
                                )}
                                <span>
                                  {inlineCheckBusy
                                    ? "Đang đối soát..."
                                    : "Tôi đã chuyển khoản — Kiểm tra ngay"}
                                </span>
                              </button>
                              <Link
                                href={depositRedirectHref}
                                onClick={onRequestClose}
                                className="inline-flex min-h-9 items-center rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:text-slate-900 dark:border-[#272D3D] dark:text-slate-300"
                              >
                                Trang Nạp tiền
                              </Link>
                            </div>
                          </div>
                        )}

                        {inlineTopupNote && (
                          <p
                            role="status"
                            className="mt-2 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] text-sky-800 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-200"
                          >
                            {inlineTopupNote}
                          </p>
                        )}
                        {inlineTopupError && (
                          <p
                            role="alert"
                            className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200"
                          >
                            {inlineTopupError}
                          </p>
                        )}
                      </div>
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
                    className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
                    aria-hidden="true"
                  />
                  <span>{errorMsg}</span>
                </div>
              )}
            </div>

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
                onClick={() => {
                  if (!liveAuth) {
                    const authEl = document.getElementById(
                      `${baseId}-inline-auth`
                    );
                    authEl?.scrollIntoView({
                      behavior: "smooth",
                      block: "center",
                    });
                    const firstInput = authEl?.querySelector("input");
                    if (firstInput instanceof HTMLInputElement) {
                      firstInput.focus();
                    }
                    return;
                  }
                  handleConfirmPurchase();
                }}
                aria-describedby={errorMsg ? modalErrorId : undefined}
                disabled={isPending || effectiveMax < 1}
                className={`inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition hover:opacity-95 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${
                  insufficientBalance
                    ? "border border-amber-700/30 bg-amber-700 text-white hover:bg-amber-600 dark:border-amber-400/50 dark:bg-amber-500/25 dark:text-amber-200 dark:hover:bg-amber-500/35"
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
                ) : !liveAuth ? (
                  <>
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>Đăng nhập / Đăng ký để đặt đơn</span>
                  </>
                ) : insufficientBalance ? (
                  inlineDeposit ? (
                    <>
                      <RefreshCw
                        className={`h-4 w-4 ${inlineCheckBusy ? "animate-spin" : ""}`}
                        aria-hidden="true"
                      />
                      <span>
                        {inlineCheckBusy
                          ? "Đang kiểm tra chuyển khoản..."
                          : "Kiểm tra số dư sau chuyển khoản"}
                      </span>
                    </>
                  ) : (
                    <>
                      <Wallet className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {inlineTopupBusy
                          ? "Đang tạo mã VietQR..."
                          : `Nạp nhanh ${roundedDepositAmount.toLocaleString("vi-VN")} ₫ tại đây`}
                      </span>
                    </>
                  )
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

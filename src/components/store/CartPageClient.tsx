"use client";

import { AutoHeight } from "@animate-ui/react/primitives/effects/auto-height";
import { SlidingNumber } from "@animate-ui/react/primitives/texts/sliding-number";
import {
  motionTokens,
  useShouldReduceMotion,
} from "@animate-ui/react/utils/motion";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  Flame,
  KeyRound,
  Loader2,
  Minus,
  Package,
  Plus,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  TicketPercent,
  Trash2,
  Wallet,
  Wrench,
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
import {
  checkoutCartAction,
  getCartViewerContextAction,
  getCompletedOrdersKeysBatchAction,
  getFulfilledCartBatchSummaryAction,
  previewCartCouponAction,
  syncCartProductsAction,
} from "@/app/(store)/cart/actions";
import {
  MOTION_SPRINGS,
  TactileCopyIcon,
} from "@/components/motion/MotionPrimitives";
import { dispatchToast } from "@/components/shared/ToastProvider";
import {
  clearCart,
  getCartItemMaxQuantity,
  isSensitiveServiceField,
  removeFromCart,
  syncCartCatalogProducts,
  updateCartItem,
  useCartHydrated,
  useCartItems,
  type CartItem,
} from "@/lib/store/cart";
import type { Json, PublicHintCoupon } from "@/lib/supabase/types";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";
import {
  roundUpToDepositStep,
  safeRandomUUID,
} from "@/lib/utils/product-media";
import type {
  CheckoutCartActionSuccessData,
  CouponPreviewSuccessData,
} from "@/lib/validation/order";
import {
  isEmailServiceField,
  validateServiceInputsForProduct,
} from "@/lib/validation/service-inputs";

export interface CartPageClientProps {
  initialAuthenticated: boolean;
  initialBalance: number;
  initialPublicCoupons: PublicHintCoupon[];
}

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

const LazyConfettiBurst = dynamic(
  () =>
    import("@/components/motion/ConfettiBurst").then((m) => m.ConfettiBurst),
  { ssr: false }
);

const CART_SERVICE_DRAFT_KEY = "hloi_cart_service_draft_v1";
const CART_SERVICE_DRAFT_TTL_MS = 30 * 60 * 1000;

interface StoredCartServiceDraft {
  savedAt: number;
  byProductId: Record<
    string,
    {
      customerNote?: string;
      serviceInputs?: Record<string, string>;
    }
  >;
}

function readCartServiceDraft(): StoredCartServiceDraft["byProductId"] {
  if (typeof window === "undefined" || !window.sessionStorage) return {};
  try {
    const raw = window.sessionStorage.getItem(CART_SERVICE_DRAFT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<StoredCartServiceDraft>;
    if (
      typeof parsed.savedAt !== "number" ||
      Date.now() - parsed.savedAt > CART_SERVICE_DRAFT_TTL_MS ||
      !parsed.byProductId ||
      typeof parsed.byProductId !== "object"
    ) {
      window.sessionStorage.removeItem(CART_SERVICE_DRAFT_KEY);
      return {};
    }
    return parsed.byProductId;
  } catch {
    return {};
  }
}

function writeCartServiceDraft(items: readonly CartItem[]): void {
  if (typeof window === "undefined" || !window.sessionStorage) return;
  try {
    const byProductId: StoredCartServiceDraft["byProductId"] = {
      ...readCartServiceDraft(),
    };
    for (const item of items) {
      const safeInputs: Record<string, string> = {};
      for (const field of item.serviceFields) {
        if (isSensitiveServiceField(field.id, field.label)) continue;
        const val = item.serviceInputs[field.id];
        if (typeof val === "string" && val.length > 0) {
          safeInputs[field.id] = val.slice(0, 500);
        }
      }
      const note = item.customerNote?.slice(0, 500) ?? "";
      if (note || Object.keys(safeInputs).length > 0) {
        byProductId[item.productId] = {
          ...(note ? { customerNote: note } : {}),
          ...(Object.keys(safeInputs).length > 0
            ? { serviceInputs: safeInputs }
            : {}),
        };
      } else {
        delete byProductId[item.productId];
      }
    }
    if (Object.keys(byProductId).length === 0) {
      window.sessionStorage.removeItem(CART_SERVICE_DRAFT_KEY);
      return;
    }
    window.sessionStorage.setItem(
      CART_SERVICE_DRAFT_KEY,
      JSON.stringify({ savedAt: Date.now(), byProductId })
    );
  } catch {
    // Ignore storage quota or private mode failures
  }
}

function clearCartServiceDraft(): void {
  if (typeof window === "undefined" || !window.sessionStorage) return;
  try {
    window.sessionStorage.removeItem(CART_SERVICE_DRAFT_KEY);
  } catch {
    // Ignore storage access errors
  }
}

function CartQuantityInput({
  value,
  max,
  disabled,
  ariaLabel,
  onCommit,
}: {
  value: number;
  max: number;
  disabled: boolean;
  ariaLabel: string;
  onCommit: (next: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [prevValue, setPrevValue] = useState(value);
  if (prevValue !== value) {
    setPrevValue(value);
    setDraft(String(value));
  }

  return (
    <input
      type="number"
      inputMode="numeric"
      min={1}
      max={Math.max(1, max)}
      disabled={disabled}
      aria-label={ariaLabel}
      value={draft}
      onChange={(e) => {
        const raw = e.target.value;
        if (raw === "") {
          setDraft("");
          return;
        }
        const digits = raw.replace(/[^\d]/g, "");
        if (!digits) {
          setDraft("");
          return;
        }
        const parsed = Number.parseInt(digits, 10);
        if (Number.isFinite(parsed) && parsed >= 1) {
          const bounded = Math.min(Math.max(1, parsed), Math.max(1, max));
          setDraft(String(bounded));
          onCommit(bounded);
        } else {
          setDraft(digits);
        }
      }}
      onBlur={() => {
        const parsed = Number.parseInt(draft, 10);
        const bounded =
          Number.isFinite(parsed) && parsed >= 1
            ? Math.min(parsed, Math.max(1, max))
            : 1;
        setDraft(String(bounded));
        onCommit(bounded);
      }}
      className="h-11 w-14 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-1 text-center font-mono text-xs font-bold text-slate-900 tabular-nums focus:border-[var(--accent-primary)] focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/35 disabled:opacity-45 sm:h-9 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
    />
  );
}

export function CartPageClient({
  initialAuthenticated,
  initialBalance,
  initialPublicCoupons,
}: CartPageClientProps) {
  const router = useRouter();
  const shouldReduceMotion = useShouldReduceMotion();
  const formIdPrefix = useId();
  const couponInputId = `${formIdPrefix}-cart-coupon`;
  const couponMsgId = `${formIdPrefix}-cart-coupon-msg`;
  const isCartHydrated = useCartHydrated();
  const items = useCartItems();
  const [revealedServiceFields, setRevealedServiceFields] = useState<
    Record<string, boolean>
  >({});
  const [showValidationErrors, setShowValidationErrors] = useState(false);
  const [liveAuth, setLiveAuth] = useState(initialAuthenticated);
  const [liveBalance, setLiveBalance] = useState(initialBalance);
  const [publicCoupons, setPublicCoupons] = useState(initialPublicCoupons);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] =
    useState<CouponPreviewSuccessData | null>(null);
  const [couponMsg, setCouponMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => safeRandomUUID());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [walletCreditedNotice, setWalletCreditedNotice] = useState<
    string | null
  >(null);
  const [priceExpiredNotice, setPriceExpiredNotice] = useState<string | null>(
    null
  );
  const [, setPriceClockTick] = useState(0);
  const [checkoutSuccess, setCheckoutSuccess] =
    useState<CheckoutCartActionSuccessData | null>(null);
  const [deliveredKeysByOrder, setDeliveredKeysByOrder] = useState<
    Record<string, string[]>
  >({});
  const [deliveredNotesByOrder, setDeliveredNotesByOrder] = useState<
    Record<string, string>
  >({});
  const [deliveredDownloadUrlsByOrder, setDeliveredDownloadUrlsByOrder] =
    useState<Record<string, string>>({});
  const [revealedOrders, setRevealedOrders] = useState<Record<string, boolean>>(
    {}
  );
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [touchedServiceFields, setTouchedServiceFields] = useState<
    Record<string, boolean>
  >({});
  const [serviceConfirmChecked, setServiceConfirmChecked] = useState(false);
  const [celebrateTrigger, setCelebrateTrigger] = useState(0);
  const [isPending, startTransition] = useTransition();
  const syncedProductIdsRef = useRef<Set<string>>(new Set());
  const restoredDraftIdsRef = useRef<Set<string>>(new Set());
  const hasHydratedDraftRef = useRef(false);
  const lastAutoCouponSyncKeyRef = useRef<string>("");
  const couponReqSeqRef = useRef(0);
  const itemsRef = useRef<CartItem[]>(items);
  const lastFocusSyncAtRef = useRef(0);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  // Restore non-sensitive 30-minute serviceInputs/customerNote draft BEFORE persisting
  useEffect(() => {
    const currentIds = new Set(items.map((entry) => entry.productId));
    for (const id of Array.from(restoredDraftIdsRef.current)) {
      if (!currentIds.has(id)) {
        restoredDraftIdsRef.current.delete(id);
      }
    }

    if (items.length === 0) {
      return;
    }

    const drafts = readCartServiceDraft();
    let restoredAnyItem = false;

    for (const item of items) {
      if (restoredDraftIdsRef.current.has(item.productId)) continue;
      restoredDraftIdsRef.current.add(item.productId);
      const saved = drafts[item.productId];
      if (!saved) continue;

      const patch: {
        customerNote?: string;
        serviceInputs?: Record<string, string>;
      } = {};
      if (!item.customerNote && saved.customerNote) {
        patch.customerNote = saved.customerNote;
      }
      if (saved.serviceInputs) {
        const mergedInputs = { ...item.serviceInputs };
        let restoredAny = false;
        for (const field of item.serviceFields) {
          if (isSensitiveServiceField(field.id, field.label)) continue;
          if (!mergedInputs[field.id] && saved.serviceInputs[field.id]) {
            mergedInputs[field.id] = saved.serviceInputs[field.id]!;
            restoredAny = true;
          }
        }
        if (restoredAny) {
          patch.serviceInputs = mergedInputs;
        }
      }
      if (patch.customerNote !== undefined || patch.serviceInputs !== undefined) {
        restoredAnyItem = true;
        updateCartItem(item.productId, patch);
      }
    }

    if (restoredAnyItem) {
      hasHydratedDraftRef.current = false;
      return;
    }
    hasHydratedDraftRef.current = true;
  }, [items]);

  useEffect(() => {
    if (!hasHydratedDraftRef.current || items.length === 0) return;
    writeCartServiceDraft(items);
  }, [items]);

  const refreshCartCatalog = useCallback(async () => {
    const currentProductIds = itemsRef.current.map((entry) => entry.productId);
    if (currentProductIds.length === 0) return;
    const res = await syncCartProductsAction(currentProductIds);
    if (res.ok) {
      syncCartCatalogProducts(res.items, res.missingIds);
      setPriceClockTick((n) => n + 1);
      setIdempotencyKey(safeRandomUUID());
    }
  }, []);

  useEffect(() => {
    const unsyncedIds = items
      .map((entry) => entry.productId)
      .filter((id) => !syncedProductIdsRef.current.has(id));
    if (unsyncedIds.length === 0) return;
    for (const id of unsyncedIds) {
      syncedProductIdsRef.current.add(id);
    }
    void refreshCartCatalog();
  }, [items, refreshCartCatalog]);

  useEffect(() => {
    const handleWindowFocus = () => {
      if (itemsRef.current.length === 0) return;
      const now = Date.now();
      if (now - lastFocusSyncAtRef.current < 5000) return;
      lastFocusSyncAtRef.current = now;
      void refreshCartCatalog();
    };
    window.addEventListener("focus", handleWindowFocus);
    return () => {
      window.removeEventListener("focus", handleWindowFocus);
    };
  }, [refreshCartCatalog]);

  // Load delivered license keys immediately when checkout succeeds
  useEffect(() => {
    if (!checkoutSuccess) return;
    const completedIds = checkoutSuccess.orders
      .filter((o) => o.status === "completed")
      .map((o) => o.orderId);
    if (completedIds.length === 0) return;

    let active = true;
    void getCompletedOrdersKeysBatchAction(completedIds).then((res) => {
      if (!active || !res.ok) return;
      setDeliveredKeysByOrder(res.keysByOrderId);
      setDeliveredNotesByOrder(res.notesByOrderId);
      setDeliveredDownloadUrlsByOrder(res.downloadUrlsByOrderId);
    });
    return () => {
      active = false;
    };
  }, [checkoutSuccess]);

  const itemCalculations = items.map((item) => {
    const resolved = resolveEffectiveUnitPriceClient(
      {
        price: item.unitPrice,
        flash_sale_price: item.flashSalePrice,
        flash_sale_ends_at: item.flashSaleEndsAt,
        volume_tiers: item.volumeTiers,
      },
      item.quantity
    );
    const lineSubtotal = resolved.unitPrice * item.quantity;
    return {
      item,
      resolved,
      lineSubtotal,
    };
  });

  // Only sum available items so subtotalAmount matches previewCartCouponAction
  const subtotalAmount = itemCalculations.reduce(
    (sum, entry) =>
      entry.item.isAvailable === false ? sum : sum + entry.lineSubtotal,
    0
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

  const hasUnavailableItems = items.some((item) => item.isAvailable === false);
  const serviceValidationByProductId = useMemo(() => {
    const map = new Map<
      string,
      ReturnType<typeof validateServiceInputsForProduct>
    >();
    for (const item of items) {
      if (item.isAvailable !== false && item.productMode === "service") {
        map.set(
          item.productId,
          validateServiceInputsForProduct(item.serviceFields, item.serviceInputs)
        );
      }
    }
    return map;
  }, [items]);

  let firstServiceValidationError: string | null = null;
  for (const summary of serviceValidationByProductId.values()) {
    if (!summary.ok && summary.firstError) {
      firstServiceValidationError = summary.firstError;
      break;
    }
  }
  const missingRequiredService = firstServiceValidationError !== null;
  const hasActiveServiceFields = items.some(
    (item) =>
      item.isAvailable !== false &&
      item.productMode === "service" &&
      item.serviceFields.length > 0
  );

  const applyCoupon = useCallback(
    async (rawCode: string, overrideItems?: CartItem[]) => {
      const reqSeq = ++couponReqSeqRef.current;
      const targetItems = (overrideItems ?? items).filter(
        (entry) => entry.isAvailable !== false
      );
      const clean = rawCode.trim().toUpperCase();
      if (!clean || targetItems.length === 0) {
        setAppliedCoupon(null);
        setCouponMsg(null);
        setCouponLoading(false);
        return;
      }
      setCouponInput(clean);
      setCouponLoading(true);
      setCouponMsg(null);
      setErrorMsg(null);

      try {
        const res = await previewCartCouponAction({
          couponCode: clean,
          items: targetItems.map((i) => ({
            productId: i.productId,
            quantity: i.quantity,
          })),
        });
        if (couponReqSeqRef.current !== reqSeq) return;
        if (!res.ok) {
          setAppliedCoupon(null);
          setCouponMsg({ type: "error", text: res.error });
          return;
        }
        setAppliedCoupon(res.data);
        setIdempotencyKey(safeRandomUUID());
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
    [items]
  );

  // Automatically re-validate appliedCoupon whenever subtotalAmount shifts dynamically
  // (e.g., cross-tab storage update, tab focus catalog sync, or Flash Sale expiry)
  useEffect(() => {
    if (!appliedCoupon || couponLoading) {
      lastAutoCouponSyncKeyRef.current = "";
      return;
    }
    if (appliedCoupon.subtotalAmount === subtotalAmount && subtotalAmount > 0) {
      lastAutoCouponSyncKeyRef.current = `${appliedCoupon.code}:${subtotalAmount}`;
      return;
    }
    const syncKey = `${appliedCoupon.code}:${subtotalAmount}`;
    if (lastAutoCouponSyncKeyRef.current === syncKey) {
      return;
    }
    lastAutoCouponSyncKeyRef.current = syncKey;
    const timer = window.setTimeout(() => {
      if (subtotalAmount <= 0) {
        couponReqSeqRef.current += 1;
        setCouponLoading(false);
        setAppliedCoupon(null);
        setCouponMsg(null);
        return;
      }
      void applyCoupon(appliedCoupon.code);
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [appliedCoupon, couponLoading, subtotalAmount, applyCoupon]);

  // Schedule exact recomputation when the earliest active Flash Sale in cart expires
  const earliestFlashEndMs = useMemo(() => {
    let minEnd: number | null = null;
    for (const calc of itemCalculations) {
      if (
        calc.item.isAvailable !== false &&
        calc.resolved.isFlashSaleActive &&
        calc.resolved.flashSaleEndsAtMs !== null
      ) {
        if (minEnd === null || calc.resolved.flashSaleEndsAtMs < minEnd) {
          minEnd = calc.resolved.flashSaleEndsAtMs;
        }
      }
    }
    return minEnd;
  }, [itemCalculations]);

  useEffect(() => {
    if (earliestFlashEndMs === null) return;
    const delayMs = Math.max(0, earliestFlashEndMs - Date.now()) + 60;
    if (delayMs > 86_400_000) return;

    const timer = window.setTimeout(() => {
      setPriceClockTick((n) => n + 1);
      setIdempotencyKey(safeRandomUUID());
      setPriceExpiredNotice(
        "Một chương trình Flash Sale trong giỏ vừa kết thúc — tổng tiền đã được cập nhật lại."
      );
      if (appliedCoupon) {
        void applyCoupon(appliedCoupon.code);
      }
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [earliestFlashEndMs, appliedCoupon, applyCoupon]);

  const smartCouponUpsell = useMemo(() => {
    if (appliedCoupon || subtotalAmount <= 0) return null;
    const candidates = publicCoupons
      .filter(
        (c) =>
          c.min_order_amount > subtotalAmount &&
          c.min_order_amount - subtotalAmount <= 300_000
      )
      .sort((a, b) => a.min_order_amount - b.min_order_amount);
    return candidates[0] ?? null;
  }, [appliedCoupon, publicCoupons, subtotalAmount]);

  const executeCheckout = useCallback(() => {
    if (isPending || items.length === 0) return;
    if (hasUnavailableItems) {
      setErrorMsg(
        "Vui lòng xóa sản phẩm đang bảo trì / ngừng bán / hết hàng khỏi giỏ trước khi thanh toán."
      );
      return;
    }
    if (missingRequiredService) {
      setShowValidationErrors(true);
      setErrorMsg(
        firstServiceValidationError ??
          "Vui lòng điền đầy đủ thông tin bắt buộc (*) cho các dịch vụ trong giỏ."
      );
      return;
    }
    if (hasActiveServiceFields && !serviceConfirmChecked) {
      setShowValidationErrors(true);
      setErrorMsg(
        "Vui lòng tích xác nhận lại thông tin dịch vụ ở khung thanh toán trước khi xác nhận đơn."
      );
      return;
    }

    setErrorMsg(null);
    const activeKey = idempotencyKey || safeRandomUUID();

    startTransition(async () => {
      const res = await checkoutCartAction({
        items: items.map((i) => ({
          productId: i.productId,
          quantity: i.quantity,
          customerNote: i.customerNote,
          serviceInputs: i.serviceInputs,
        })),
        idempotencyKey: activeKey,
        couponCode: appliedCoupon?.code ?? null,
        expectedTotalAmount: totalAmount,
      });

      if (!res.ok) {
        setPriceClockTick((n) => n + 1);
        setIdempotencyKey(safeRandomUUID());
        setErrorMsg(res.error);
        void refreshCartCatalog();
        router.refresh();
        return;
      }

      clearCart();
      clearCartServiceDraft();
      setLiveBalance(res.data.balanceAfter);
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("hloi:wallet-balance-sync", {
            detail: { balance: res.data.balanceAfter },
          })
        );
      }
      setCheckoutSuccess(res.data);
      setCelebrateTrigger((n) => n + 1);
      router.refresh();
    });
  }, [
    isPending,
    items,
    hasUnavailableItems,
    missingRequiredService,
    firstServiceValidationError,
    hasActiveServiceFields,
    serviceConfirmChecked,
    idempotencyKey,
    appliedCoupon,
    totalAmount,
    refreshCartCatalog,
    router,
  ]);

  const handleAuthenticated = async () => {
    const viewer = await getCartViewerContextAction();
    setLiveAuth(viewer.authenticated);
    setLiveBalance(viewer.balance);
    setPublicCoupons(viewer.publicCoupons);
    router.refresh();
  };

  const cartCheckoutIntent = useMemo<Json | null>(() => {
    const availableCartItems = items.filter((i) => i.isAvailable !== false);
    if (availableCartItems.length === 0) {
      return null;
    }
    return {
      kind: "cart",
      items: availableCartItems.map((i) => ({
        product_id: i.productId,
        quantity: i.quantity,
        customer_note: i.customerNote,
        service_inputs: i.serviceInputs,
      })),
      coupon_code: appliedCoupon?.code ?? null,
      expected_total_amount: totalAmount,
    };
  }, [items, appliedCoupon, totalAmount]);

  const copyText = async (tokenKey: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedToken(tokenKey);
      dispatchToast({
        title: "Đã sao chép vào bộ nhớ tạm",
        tone: "success",
      });
      window.setTimeout(() => setCopiedToken(null), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  if (checkoutSuccess) {
    return (
      <>
        <LazyConfettiBurst trigger={celebrateTrigger} />
        <div className="vault-card mx-auto max-w-3xl space-y-6 rounded-2xl border border-emerald-200 bg-[var(--bg-secondary)] p-6 sm:p-8">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-500/15 text-emerald-700">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                Thanh toán giỏ hàng thành công
              </p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900">
                Mã lô đơn:{" "}
                <span className="font-mono">{checkoutSuccess.batchCode}</span>
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Đã tạo {checkoutSuccess.orders.length} đơn hàng độc lập. Tổng thanh toán{" "}
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {checkoutSuccess.totalAmount.toLocaleString("vi-VN")} ₫
                </span>{" "}
                · Số dư ví còn{" "}
                <span className="font-mono font-bold text-emerald-700 tabular-nums">
                  {checkoutSuccess.balanceAfter.toLocaleString("vi-VN")} ₫
                </span>
                .
              </p>
            </div>
          </div>

          <ul className="space-y-3">
            {checkoutSuccess.orders.map((ord) => {
              const keys = deliveredKeysByOrder[ord.orderId] ?? [];
              const deliveryNote = deliveredNotesByOrder[ord.orderId] ?? "";
              const downloadUrl =
                deliveredDownloadUrlsByOrder[ord.orderId] ?? "";
              const isRevealed = Boolean(revealedOrders[ord.orderId]);
              return (
                <li
                  key={ord.orderId}
                  className="vault-surface space-y-3 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="font-semibold text-slate-900">
                        {ord.productName}{" "}
                        <span className="font-mono text-slate-500">
                          x{ord.quantity}
                        </span>
                      </p>
                      <p className="font-mono text-[11px] text-[var(--accent-text)]">
                        {ord.orderCode}
                        {ord.isPreorder ? " · Đặt trước" : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {ord.totalAmount.toLocaleString("vi-VN")} ₫
                      </span>
                      <Link
                        href={`/orders/${encodeURIComponent(ord.orderCode)}`}
                        className="inline-flex min-h-9 items-center rounded-lg bg-[var(--accent-solid)] px-3 py-1.5 font-semibold text-white transition hover:opacity-95"
                      >
                        Xem hóa đơn
                      </Link>
                    </div>
                  </div>

                  {(keys.length > 0 || deliveryNote || downloadUrl) && (
                    <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-500/5 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                          <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {keys.length > 0
                              ? `Đã giao ${keys.length} sản phẩm ngay lập tức`
                              : "Nội dung bàn giao tự động"}
                          </span>
                        </span>
                        {(keys.length > 0 || deliveryNote) && (
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedOrders((prev) => ({
                                ...prev,
                                [ord.orderId]: !prev[ord.orderId],
                              }))
                            }
                            className="inline-flex min-h-8 items-center gap-1 rounded-md border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1 text-[11px] font-medium text-slate-800 hover:text-slate-900"
                          >
                            {isRevealed ? (
                              <>
                                <EyeOff className="h-3 w-3" aria-hidden="true" />
                                <span>Ẩn mã</span>
                              </>
                            ) : (
                              <>
                                <Eye className="h-3 w-3" aria-hidden="true" />
                                <span>Hiện mã</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>

                      {keys.map((keyVal, idx) => {
                        const tokenId = `${ord.orderId}-k-${idx}`;
                        return (
                          <div
                            key={tokenId}
                            className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1.5"
                          >
                            <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-emerald-700">
                              {isRevealed
                                ? keyVal
                                : `${keyVal.slice(0, 4)}••••••••••••`}
                            </code>
                            <button
                              type="button"
                              onClick={() => void copyText(tokenId, keyVal)}
                              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-500/30 active:scale-[0.97]"
                            >
                              <TactileCopyIcon
                                copied={copiedToken === tokenId}
                                idleIcon={
                                  <Copy className="h-3 w-3" aria-hidden="true" />
                                }
                                copiedIcon={
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                }
                              />
                              <span>
                                {copiedToken === tokenId ? "Đã chép" : "Sao chép"}
                              </span>
                            </button>
                          </div>
                        );
                      })}

                      {deliveryNote && (
                        <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-2">
                          <p className="min-w-0 flex-1 break-all font-mono text-[11px] text-slate-800">
                            {isRevealed
                              ? deliveryNote
                              : "Nội dung bàn giao đang được che bảo vệ — bấm Hiện mã hoặc Sao chép."}
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              void copyText(`${ord.orderId}-note`, deliveryNote)
                            }
                            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-500/30 active:scale-[0.97]"
                          >
                            <TactileCopyIcon
                              copied={copiedToken === `${ord.orderId}-note`}
                              idleIcon={
                                <Copy className="h-3 w-3" aria-hidden="true" />
                              }
                              copiedIcon={
                                <Check className="h-3 w-3" aria-hidden="true" />
                              }
                            />
                            <span>
                              {copiedToken === `${ord.orderId}-note`
                                ? "Đã chép"
                                : "Sao chép"}
                            </span>
                          </button>
                        </div>
                      )}

                      {downloadUrl && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-sky-200 bg-cyan-500/10 px-2.5 py-2">
                          <span className="text-[11px] font-medium text-sky-700">
                            Tài nguyên / Bộ cài đi kèm đơn hàng:
                          </span>
                          <a
                            href={downloadUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1 text-[11px] font-bold text-zinc-950 transition hover:bg-cyan-400"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Tải tài nguyên</span>
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/orders"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 transition hover:bg-emerald-400 active:scale-[0.98]"
            >
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              <span>Mở Đơn hàng &amp; Kho Key đã mua</span>
            </Link>
            <Link
              href="/store"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-4 py-2 text-xs font-semibold text-slate-800 hover:border-slate-200"
            >
              <span>Tiếp tục mua sắm</span>
            </Link>
          </div>
        </div>
      </>
    );
  }

  return (
    <div className="min-h-[440px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/store"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tiếp tục mua sắm</span>
          </Link>
          <h1 className="mt-2 flex items-center gap-2.5 text-2xl font-bold text-slate-900 sm:text-3xl">
            <ShoppingCart
              className="h-6 w-6 text-[var(--accent-primary)]"
              aria-hidden="true"
            />
            <span>Giỏ hàng của bạn</span>
          </h1>
        </div>
      </div>

      {priceExpiredNotice && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-500/10 p-3.5 text-xs text-amber-800"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
            aria-hidden="true"
          />
          <span>{priceExpiredNotice}</span>
        </div>
      )}

      {!isCartHydrated ? (
        <div
          key="cart-hydrating"
          role="status"
          aria-label="Đang đồng bộ giỏ hàng"
          className="vault-card min-h-[calc(100dvh-11rem)] space-y-4 rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)] p-6"
        >
          <span className="visually-hidden">
            Đang tải giỏ hàng (Giỏ hàng đang trống nếu chưa chọn sản phẩm)...
          </span>
          <div className="h-6 w-48 animate-pulse rounded-lg bg-slate-100/80" />
          <div className="h-28 animate-pulse rounded-xl bg-slate-50" />
          <div className="h-28 animate-pulse rounded-xl bg-slate-50" />
          <div className="h-24 animate-pulse rounded-xl bg-slate-50" />
        </div>
      ) : items.length === 0 ? (
        <div
          key="cart-empty"
          className="vault-card commercial-grid-bg flex min-h-[460px] flex-col items-center justify-center rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)] p-10 text-center"
        >
          <Package
            className="mx-auto h-10 w-10 text-[var(--accent-primary)]/75"
            aria-hidden="true"
          />
          <h2 className="mt-3 text-lg font-bold text-slate-900">
            Giỏ hàng đang trống
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
            Hãy thêm các sản phẩm tự động hoặc thủ công từ cửa hàng để gộp thanh toán 1 lần và áp dụng mã giảm giá chung.
          </p>
          <Link
            href="/store"
            className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--accent-solid)] px-5 py-2.5 text-xs font-semibold text-white transition hover:opacity-95"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span>Khám phá cửa hàng</span>
          </Link>
        </div>
      ) : (
        <div key="cart-populated" className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500 tabular-nums">
                Sản phẩm đã chọn ({items.length})
              </p>
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  couponReqSeqRef.current += 1;
                  setCouponLoading(false);
                  clearCart();
                  clearCartServiceDraft();
                  setAppliedCoupon(null);
                  setCouponMsg(null);
                  setIdempotencyKey(safeRandomUUID());
                }}
                className="inline-flex min-h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-500/10 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-500/20 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Xóa toàn bộ giỏ</span>
              </button>
            </div>
            {smartCouponUpsell && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/10 px-4 py-3 text-xs text-slate-900">
                <span className="inline-flex items-center gap-2">
                  <Sparkles
                    className="h-4 w-4 shrink-0 text-[var(--accent-text)]"
                    aria-hidden="true"
                  />
                  <span>
                    Mua thêm{" "}
                    <strong className="font-mono text-slate-900 tabular-nums">
                      {(
                        smartCouponUpsell.min_order_amount - subtotalAmount
                      ).toLocaleString("vi-VN")}{" "}
                      ₫
                    </strong>{" "}
                    để mở khóa voucher{" "}
                    <code className="rounded bg-[var(--bg-primary)] px-1.5 py-0.5 font-mono font-bold text-[var(--accent-text)]">
                      {smartCouponUpsell.code}
                    </code>
                  </span>
                </span>
                <Link
                  href="/store"
                  className="font-semibold text-[var(--accent-text)] hover:underline"
                >
                  Chọn thêm +
                </Link>
              </div>
            )}

            <AnimatePresence initial={false}>
              {itemCalculations.map(({ item, resolved, lineSubtotal }) => {
                const effectiveMaxQty = Math.max(1, getCartItemMaxQuantity(item));
                const isItemUnavailable = item.isAvailable === false;
                const isFixedAutoLine =
                  item.productMode === "paid_auto" &&
                  item.autoDeliveryKind === "fixed";
                const isPreorderLine =
                  item.productMode === "paid_auto" &&
                  !isFixedAutoLine &&
                  item.allowPreorder &&
                  item.quantity > item.availableKeys;
                const nextLineTier = item.volumeTiers.find(
                  (t) =>
                    t.min_qty > item.quantity &&
                    t.min_qty <= effectiveMaxQty &&
                    t.unit_price < resolved.unitPrice &&
                    t.min_qty - item.quantity <= 2
                );
                const handleQtyStep = (nextQty: number) => {
                  const clamped = Math.min(
                    effectiveMaxQty,
                    Math.max(1, nextQty)
                  );
                  updateCartItem(item.productId, { quantity: clamped });
                  setIdempotencyKey(safeRandomUUID());
                  if (appliedCoupon) {
                    const nextItems = items.map((entry) =>
                      entry.productId === item.productId
                        ? { ...entry, quantity: clamped }
                        : entry
                    );
                    void applyCoupon(appliedCoupon.code, nextItems);
                  }
                };
                const handleRemove = () => {
                  removeFromCart(item.productId);
                  setIdempotencyKey(safeRandomUUID());
                  if (appliedCoupon) {
                    const nextItems = items.filter(
                      (entry) => entry.productId !== item.productId
                    );
                    if (nextItems.length === 0) {
                      couponReqSeqRef.current += 1;
                      setCouponLoading(false);
                      setAppliedCoupon(null);
                      setCouponMsg(null);
                    } else {
                      void applyCoupon(appliedCoupon.code, nextItems);
                    }
                  }
                };
                const noteFieldId = `${formIdPrefix}-note-${item.productId}`;
                return (
                  <motion.div
                    key={item.productId}
                    layout={!shouldReduceMotion}
                    initial={
                      shouldReduceMotion ? false : { opacity: 0, y: 10 }
                    }
                    animate={{ opacity: 1, y: 0 }}
                    exit={
                      shouldReduceMotion
                        ? { opacity: 0 }
                        : {
                            opacity: 0,
                            scale: 0.98,
                            y: -6,
                            transition: motionTokens.transition.dismiss,
                          }
                    }
                    transition={MOTION_SPRINGS.reflow}
                    className={`vault-card space-y-3 rounded-2xl border p-4 sm:p-5 ${
                      isItemUnavailable
                        ? "border-rose-500/35 bg-rose-500/5"
                        : "border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)]"
                    }`}
                  >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          href={`/store/${item.slug}`}
                          className="text-sm font-bold text-slate-900 hover:text-[var(--accent-primary)]"
                        >
                          {item.name}
                        </Link>
                        {isItemUnavailable && (
                          <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                            Ngừng bán / Hết hàng
                          </span>
                        )}
                        {resolved.isFlashSaleActive && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-orange-500/20 px-1.5 py-0.5 text-[10px] font-bold text-orange-700">
                            <Flame className="h-3 w-3" aria-hidden="true" />
                            Flash Sale
                          </span>
                        )}
                        {resolved.appliedTier && (
                          <span className="rounded bg-[var(--accent-primary)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                            Giá sỉ x{resolved.appliedTier.min_qty}+
                          </span>
                        )}
                        {item.productMode === "service" && (
                          <span className="inline-flex items-center gap-1 rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                            <Wrench className="h-3 w-3" aria-hidden="true" />
                            {item.slaHours || item.slaLabel
                              ? "Xử lý thủ công"
                              : "Dịch vụ theo yêu cầu"}
                          </span>
                        )}
                        {isPreorderLine && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            Đặt trước
                          </span>
                        )}
                      </div>

                      {isItemUnavailable && item.unavailableReason && (
                        <p className="text-[11px] font-medium text-rose-700">
                          {item.unavailableReason} Vui lòng bấm Xóa để tiếp tục thanh toán.
                        </p>
                      )}

                      <p className="font-mono text-xs text-slate-500 tabular-nums">
                        Đơn giá hiện tại:{" "}
                        <span className="font-semibold text-slate-800">
                          {resolved.unitPrice.toLocaleString("vi-VN")} ₫
                        </span>
                        {((item.productMode === "paid_auto" &&
                          !isFixedAutoLine &&
                          !item.allowPreorder) ||
                          item.hasFiniteStock) && (
                          <span className="ml-2 text-[11px] text-slate-500">
                            (Còn {item.availableKeys})
                          </span>
                        )}
                        {isFixedAutoLine && !item.hasFiniteStock && (
                          <span className="ml-2 text-[11px] text-emerald-700">
                            (Giao tự động tức thì)
                          </span>
                        )}
                      </p>

                      {!isItemUnavailable && nextLineTier && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleQtyStep(nextLineTier.min_qty)}
                          className="mt-1 inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-500/20"
                        >
                          <Sparkles className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                          <span>
                            Tăng lên x{nextLineTier.min_qty} giảm còn{" "}
                            {nextLineTier.unit_price.toLocaleString("vi-VN")} ₫/gói
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="flex w-full items-center justify-between gap-2 border-t border-slate-200 pt-2.5 sm:w-auto sm:shrink-0 sm:justify-end sm:border-t-0 sm:pt-0">
                      <div className="vault-surface flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-1">
                        <button
                          type="button"
                          disabled={isPending || item.quantity <= 1}
                          onClick={() => handleQtyStep(item.quantity - 1)}
                          aria-label={`Giảm số lượng ${item.name}`}
                          className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100/80 active:scale-[0.97] disabled:opacity-40 sm:h-9 sm:w-9"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <CartQuantityInput
                          value={item.quantity}
                          max={effectiveMaxQty}
                          disabled={isPending || effectiveMaxQty < 1}
                          ariaLabel={`Nhập số lượng ${item.name}`}
                          onCommit={(nextQty) => handleQtyStep(nextQty)}
                        />
                        <button
                          type="button"
                          disabled={
                            isPending || item.quantity >= effectiveMaxQty
                          }
                          onClick={() => handleQtyStep(item.quantity + 1)}
                          aria-label={`Tăng số lượng ${item.name}`}
                          className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100/80 active:scale-[0.97] disabled:opacity-40 sm:h-9 sm:w-9"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="min-w-20 text-right font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {lineSubtotal.toLocaleString("vi-VN")} ₫
                        </span>

                        <button
                          type="button"
                          disabled={isPending}
                          onClick={handleRemove}
                          aria-label={`Xóa ${item.name} khỏi giỏ`}
                          className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:border-rose-200 hover:text-rose-700 active:scale-[0.97] sm:h-9 sm:w-9"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {item.productMode === "service" &&
                    item.serviceFields.length > 0 && (
                      <div className="space-y-2 rounded-xl border border-sky-200 bg-cyan-500/5 p-3">
                        <p className="text-[11px] font-semibold text-sky-700">
                          Thông tin thực hiện dịch vụ
                          {item.slaLabel ? ` · ${item.slaLabel}` : ""}
                        </p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {item.serviceFields.map((field) => {
                            const fieldInputId = `${formIdPrefix}-sf-${item.productId}-${field.id}`;
                            const fieldErrorId = `${formIdPrefix}-sf-err-${item.productId}-${field.id}`;
                            const revealKey = `${item.productId}:${field.id}`;
                            const isSensitive = isSensitiveServiceField(
                              field.id,
                              field.label
                            );
                            const isEmailField =
                              !isSensitive &&
                              isEmailServiceField(field.id, field.label);
                            const isRevealed = Boolean(
                              revealedServiceFields[revealKey]
                            );
                            const fieldVal = item.serviceInputs[field.id] ?? "";
                            const itemValidation =
                              serviceValidationByProductId.get(item.productId);
                            const validationErr =
                              itemValidation?.fieldErrors[field.id];
                            const validationWarn =
                              itemValidation?.fieldWarnings[field.id];
                            const suggestedValue =
                              itemValidation?.suggestedValues[field.id];
                            const isFieldInvalid =
                              Boolean(validationErr) &&
                              item.isAvailable !== false &&
                              (showValidationErrors ||
                                Boolean(touchedServiceFields[revealKey]) ||
                                (fieldVal.trim().length > 0 &&
                                  Boolean(suggestedValue)));
                            return (
                              <div key={field.id}>
                                <label
                                  htmlFor={fieldInputId}
                                  className="mb-1 block text-[11px] text-slate-600"
                                >
                                  {field.label}{" "}
                                  {field.required !== false && (
                                    <span className="text-rose-400">*</span>
                                  )}
                                </label>
                                <div className="relative flex items-center">
                                  {isSensitive ? (
                                    <input
                                      id={fieldInputId}
                                      type={!isRevealed ? "password" : "text"}
                                      maxLength={500}
                                      disabled={isPending}
                                      autoComplete="new-password"
                                      autoCorrect="off"
                                      autoCapitalize="none"
                                      spellCheck={false}
                                      aria-invalid={isFieldInvalid || undefined}
                                      aria-describedby={
                                        isFieldInvalid ? fieldErrorId : undefined
                                      }
                                      value={fieldVal}
                                      onBlur={() =>
                                        setTouchedServiceFields((prev) => ({
                                          ...prev,
                                          [revealKey]: true,
                                        }))
                                      }
                                      onChange={(e) => {
                                        setServiceConfirmChecked(false);
                                        updateCartItem(item.productId, {
                                          serviceInputs: {
                                            ...item.serviceInputs,
                                            [field.id]: e.target.value,
                                          },
                                        });
                                      }}
                                      placeholder={field.placeholder || field.label}
                                      className={`w-full rounded-lg border bg-[var(--bg-primary)] py-2.5 pr-11 pl-2.5 text-xs text-slate-900 placeholder:text-slate-500 ${
                                        isFieldInvalid
                                          ? "border-rose-500/70 focus:border-rose-400 focus:outline-none focus:ring-1 focus:ring-rose-500/30"
                                          : "border-slate-200"
                                      }`}
                                    />
                                  ) : (
                                    <textarea
                                      id={fieldInputId}
                                      rows={2}
                                      maxLength={500}
                                      disabled={isPending}
                                      autoComplete={
                                        isEmailField ? "email" : "off"
                                      }
                                      autoCorrect="off"
                                      autoCapitalize="none"
                                      spellCheck={false}
                                      aria-invalid={isFieldInvalid || undefined}
                                      aria-describedby={
                                        isFieldInvalid ? fieldErrorId : undefined
                                      }
                                      value={fieldVal}
                                      onBlur={() =>
                                        setTouchedServiceFields((prev) => ({
                                          ...prev,
                                          [revealKey]: true,
                                        }))
                                      }
                                      onChange={(e) => {
                                        setServiceConfirmChecked(false);
                                        updateCartItem(item.productId, {
                                          serviceInputs: {
                                            ...item.serviceInputs,
                                            [field.id]: e.target.value,
                                          },
                                        });
                                      }}
                                      placeholder={
                                        field.placeholder ||
                                        (isEmailField
                                          ? "tenban@gmail.com (nhấn Enter để xuống dòng)"
                                          : `${field.label} (nhấn Enter để xuống dòng)`)
                                      }
                                      className={`w-full resize-y rounded-lg border bg-[var(--bg-primary)] px-2.5 py-2 text-xs leading-relaxed text-slate-900 placeholder:text-slate-500 ${
                                        isFieldInvalid
                                          ? "border-rose-500/70 focus:border-rose-400 focus:outline-none focus:ring-1 focus:ring-rose-500/30"
                                          : "border-slate-200"
                                      }`}
                                    />
                                  )}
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
                                          [revealKey]: !prev[revealKey],
                                        }))
                                      }
                                      className="absolute right-0.5 inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100/80 hover:text-slate-900 sm:h-7 sm:w-7"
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
                                {isFieldInvalid && validationErr && (
                                  <div id={fieldErrorId} className="mt-1 space-y-1">
                                    <p role="alert" className="text-[11px] text-rose-700">
                                      {validationErr}
                                    </p>
                                    {suggestedValue && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setServiceConfirmChecked(false);
                                          updateCartItem(item.productId, {
                                            serviceInputs: {
                                              ...item.serviceInputs,
                                              [field.id]: suggestedValue,
                                            },
                                          });
                                        }}
                                        className="inline-flex min-h-8 items-center rounded-md border border-emerald-200 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-500/25"
                                      >
                                        Sửa nhanh thành {suggestedValue}
                                      </button>
                                    )}
                                  </div>
                                )}
                                {!isFieldInvalid && validationWarn && (
                                  <p className="mt-1 text-[11px] text-amber-800">
                                    {validationWarn}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                  {(item.productMode === "paid_manual" ||
                    item.productMode === "service" ||
                    isPreorderLine) && (
                    <div>
                      <label htmlFor={noteFieldId} className="visually-hidden">
                        Ghi chú riêng cho {item.name}
                      </label>
                      <input
                        id={noteFieldId}
                        type="text"
                        maxLength={500}
                        disabled={isPending}
                        value={item.customerNote}
                        onChange={(e) =>
                          updateCartItem(item.productId, {
                            customerNote: e.target.value,
                          })
                        }
                        placeholder="Ghi chú riêng cho món này (không bắt buộc)..."
                        className="vault-surface w-full rounded-lg border border-slate-200 bg-[var(--bg-primary)] px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-500"
                      />
                    </div>
                  )}
                </motion.div>
              );
            })}
            </AnimatePresence>
          </div>

          <div className="space-y-4 lg:col-span-5 lg:sticky lg:top-24 lg:self-start">
            <div className="vault-card commercial-card-glow space-y-4 rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)] p-5">
              <h2 className="text-base font-bold text-slate-900">
                Tổng kết thanh toán
              </h2>

              <div className="vault-surface space-y-2.5 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor={couponInputId}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800"
                  >
                    <TicketPercent
                      className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                      aria-hidden="true"
                    />
                    <span>Mã giảm giá chung</span>
                  </label>
                  {appliedCoupon && (
                    <button
                      type="button"
                      onClick={() => {
                        couponReqSeqRef.current += 1;
                        setCouponLoading(false);
                        setCouponInput("");
                        setAppliedCoupon(null);
                        setCouponMsg(null);
                        setIdempotencyKey(safeRandomUUID());
                      }}
                      className="text-[11px] font-medium text-rose-700 hover:underline"
                    >
                      Gỡ mã
                    </button>
                  )}
                </div>

                {publicCoupons.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {publicCoupons.slice(0, 4).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        disabled={couponLoading || isPending}
                        onClick={() => void applyCoupon(c.code)}
                        className="min-h-8 rounded-lg border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-primary)]/20"
                      >
                        {c.code}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    id={couponInputId}
                    type="text"
                    value={couponInput}
                    maxLength={40}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-invalid={couponMsg?.type === "error" || undefined}
                    aria-describedby={couponMsg ? couponMsgId : undefined}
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
                          void applyCoupon(couponInput);
                        }
                      }
                    }}
                    placeholder="Nhập mã giảm giá..."
                    className={`min-w-0 flex-1 rounded-xl border bg-[var(--bg-secondary)] px-3 py-2 font-mono text-xs uppercase text-slate-900 placeholder:normal-case placeholder:text-slate-500 ${
                      couponMsg?.type === "error"
                        ? "border-rose-500/60"
                        : "border-slate-200"
                    }`}
                  />
                  <button
                    type="button"
                    disabled={couponLoading || !couponInput.trim()}
                    onClick={() => void applyCoupon(couponInput)}
                    className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center justify-center rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3.5 text-xs font-semibold text-slate-800 transition hover:border-[var(--accent-primary)]/50 hover:text-slate-900 active:scale-[0.97] disabled:opacity-50 sm:min-h-9"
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
                      id={couponMsgId}
                      className={`pt-1 text-[11px] ${
                        couponMsg.type === "success"
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-rose-700 dark:text-rose-300"
                      }`}
                    >
                      {couponMsg.text}
                    </p>
                  )}
                </AutoHeight>
              </div>

              <div className="vault-surface space-y-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3.5 text-xs">
                <div className="flex justify-between text-slate-500">
                  <span>
                    Tạm tính ({items.filter((i) => i.isAvailable !== false).length} dòng khả dụng)
                  </span>
                  <span className="font-mono text-slate-800 tabular-nums">
                    {subtotalAmount.toLocaleString("vi-VN")} ₫
                  </span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Giảm giá ({appliedCoupon?.code})</span>
                    <span className="font-mono font-semibold tabular-nums">
                      -{discountAmount.toLocaleString("vi-VN")} ₫
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-2">
                  <span className="font-semibold text-slate-800">
                    Tổng thanh toán
                  </span>
                  <span className="inline-flex items-baseline font-mono text-lg font-bold text-slate-900 tabular-nums">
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
                  <div className="flex justify-between text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Wallet
                        className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                        aria-hidden="true"
                      />
                      <span>Số dư ví hiện tại</span>
                    </span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        insufficientBalance
                          ? "text-rose-400"
                          : "text-emerald-700 dark:text-emerald-300"
                      }`}
                    >
                      {liveBalance.toLocaleString("vi-VN")} ₫
                    </span>
                  </div>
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
                  <LazyInlineQuickAuth onAuthenticated={handleAuthenticated} />
                ) : (
                  insufficientBalance && (
                    <div className="space-y-3">
                      <div className="rounded-xl border border-amber-200 bg-amber-500/10 p-3.5 text-xs">
                        <p className="font-semibold text-amber-800">
                          Số dư ví chưa đủ — còn thiếu{" "}
                          <span className="font-mono tabular-nums">
                            {shortfallAbs.toLocaleString("vi-VN")} ₫
                          </span>
                        </p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-amber-800/85">
                          Quét mã VietQR nạp bù ngay bên dưới để hệ thống tự chốt giỏ hàng &amp; hiển thị Key tại chỗ.
                        </p>
                      </div>

                      <LazyDirectQrCheckoutBox
                      shortfallAmount={shortfallAbs}
                      requiredTotal={totalAmount}
                      checkoutIntent={cartCheckoutIntent}
                      intentSyncPaused={
                        hasUnavailableItems ||
                        missingRequiredService ||
                        (hasActiveServiceFields && !serviceConfirmChecked)
                      }
                      intentPausedReason={
                        hasUnavailableItems
                          ? "Vui lòng xóa sản phẩm hết hàng / ngừng bán khỏi giỏ trước khi quét QR."
                          : missingRequiredService
                            ? firstServiceValidationError ||
                              "Vui lòng điền đủ thông tin dịch vụ bắt buộc (*) trong giỏ để khóa vào mã QR."
                            : "Vui lòng tích xác nhận lại Email / thông tin dịch vụ ở bên dưới trước khi tạo mã QR tự động chốt đơn."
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
                      onIntentFulfilled={async ({
                        fulfilledBatchCode,
                        balance,
                      }) => {
                        setLiveBalance(balance);
                        if (fulfilledBatchCode) {
                          clearCart();
                          clearCartServiceDraft();
                          try {
                            const summary =
                              await getFulfilledCartBatchSummaryAction(
                                fulfilledBatchCode
                              );
                            if (summary.ok && summary.data) {
                              setCheckoutSuccess(summary.data);
                              setCelebrateTrigger((n) => n + 1);
                              router.refresh();
                              return;
                            }
                          } catch {
                            // Fall back to orders list filtered by batchCode below
                          }
                          router.refresh();
                          router.push(
                            `/orders?q=${encodeURIComponent(fulfilledBatchCode)}`
                          );
                          return;
                        }
                        router.refresh();
                      }}
                      onSufficientBalance={(newBalance) => {
                        setLiveBalance(newBalance);
                        router.refresh();
                        if (!hasUnavailableItems && !missingRequiredService) {
                          executeCheckout();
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
                        Mở trang Ví nạp {roundedDepositAmount.toLocaleString("vi-VN")} ₫
                      </span>
                      </Link>
                    </div>
                  )
                )}
              </AutoHeight>

              {hasActiveServiceFields && !missingRequiredService && liveAuth && (
                <label
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs leading-relaxed transition ${
                    showValidationErrors && !serviceConfirmChecked
                      ? "border-rose-500/70 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                      : serviceConfirmChecked
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "border-slate-200 bg-[var(--bg-primary)] text-slate-800"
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
                    Tôi đã kiểm tra kỹ{" "}
                    <strong className="text-slate-900">Email / thông tin dịch vụ</strong>{" "}
                    đã nhập ở giỏ hàng và xác nhận chính xác để nhận hàng.
                  </span>
                </label>
              )}

              {errorMsg && (
                <div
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

              <button
                type="button"
                disabled={
                  !liveAuth ||
                  isPending ||
                  insufficientBalance ||
                  items.length === 0 ||
                  hasUnavailableItems ||
                  missingRequiredService
                }
                onClick={executeCheckout}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isPending ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Đang thanh toán giỏ hàng...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>
                      Thanh toán {totalAmount.toLocaleString("vi-VN")} ₫ ngay
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

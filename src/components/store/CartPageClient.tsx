"use client";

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
  Lock,
  Minus,
  Package,
  Plus,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Swords,
  TicketPercent,
  Trash2,
  Wallet,
  Wrench,
} from "lucide-react";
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
import {
  checkoutCartAction,
  getCartViewerContextAction,
  getCompletedOrdersKeysBatchAction,
  previewCartCouponAction,
  syncCartProductsAction,
} from "@/app/(store)/cart/actions";
import { TactileCopyIcon } from "@/components/motion/MotionPrimitives";
import { dispatchToast } from "@/components/shared/ToastProvider";
import { RobloxGamepassScanner } from "@/components/store/RobloxGamepassScanner";
import { RobloxUsernameVerifyCard } from "@/components/store/RobloxUsernameVerifyCard";
import {
  extractRobux120hTargetFromProduct,
  isRobux120hGamepassField,
} from "@/lib/roblox/gamepass";
import { formatCleanVariantLabel } from "@/components/store/ProductVariantPicker";
import {
  broadcastWalletBalanceSync,
  subscribeWalletBalanceSync,
} from "@/lib/events/store-sync";
import {
  applySharedBoostingCredentialsToCart,
  clearCart,
  getCartItemMaxQuantity,
  isBoostingAccountFieldMatch,
  isSensitiveServiceField,
  removeFromCart,
  removeMultipleFromCart,
  syncCartCatalogProducts,
  updateCartItem,
  useCartHydrated,
  useCartItems,
  type CartItem,
} from "@/lib/store/cart";
import {
  getQuickOrderNoteChips,
  hasQuickNoteChip,
  saveRecentNonSensitiveGameId,
  toggleQuickNoteChip,
} from "@/lib/store/order-customization";
import {
  classifySingleDeliveredItem,
  parseStructuredDeliveryPayload,
} from "@/lib/utils/delivery-payload";
import type { PublicHintCoupon } from "@/lib/supabase/types";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";
import {
  isSafeProductImageUrl,
  roundUpToDepositStep,
  safeRandomUUID,
  withLocalCatalogAssetVersion,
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
    // Only keep drafts for items still in cart (prunes removed products)
    const byProductId: StoredCartServiceDraft["byProductId"] = {};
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
      className="h-9 w-12 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-1 text-center font-mono text-xs font-bold text-slate-900 tabular-nums focus:border-[var(--accent-primary)] focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/35 disabled:opacity-45 sm:w-14 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
    />
  );
}

export function CartPageClient({
  initialAuthenticated,
  initialBalance,
  initialPublicCoupons,
}: CartPageClientProps) {
  const router = useRouter();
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
  const [sharedUsername, setSharedUsername] = useState("");
  const [sharedPassword, setSharedPassword] = useState("");
  const [sharedBackupCode, setSharedBackupCode] = useState("");
  const [showSharedPassword, setShowSharedPassword] = useState(false);
  const [showSharedBackup, setShowSharedBackup] = useState(false);
  const [sharedAppliedCount, setSharedAppliedCount] = useState<number | null>(
    null
  );
  const [deselectedIds, setDeselectedIds] = useState<Record<string, boolean>>(
    {}
  );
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

  // Synchronize wallet balance instantaneously across open tabs (e.g. topping up in /deposit unlocks /cart)
  useEffect(() => {
    return subscribeWalletBalanceSync((detail) => {
      if (typeof detail.balance === "number") {
        setLiveBalance(detail.balance);
      }
    });
  }, []);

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
    if (!hasHydratedDraftRef.current) return;
    if (items.length === 0) {
      clearCartServiceDraft();
      return;
    }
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
    void getCompletedOrdersKeysBatchAction(completedIds)
      .then((res) => {
        if (!active || !res.ok) return;
        setDeliveredKeysByOrder(res.keysByOrderId);
        setDeliveredNotesByOrder(res.notesByOrderId);
        setDeliveredDownloadUrlsByOrder(res.downloadUrlsByOrderId);
      })
      .catch(() => {});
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

  const availableItems = useMemo(
    () => items.filter((item) => item.isAvailable !== false),
    [items]
  );

  const selectedAvailableItems = useMemo(
    () =>
      availableItems.filter((item) => !deselectedIds[item.productId]),
    [availableItems, deselectedIds]
  );

  const selectedAvailableIdSet = useMemo(
    () => new Set(selectedAvailableItems.map((item) => item.productId)),
    [selectedAvailableItems]
  );

  const allAvailableSelected =
    availableItems.length > 0 &&
    selectedAvailableItems.length === availableItems.length;

  // Only sum selected available items so subtotalAmount matches previewCartCouponAction
  const subtotalAmount = itemCalculations.reduce(
    (sum, entry) =>
      !selectedAvailableIdSet.has(entry.item.productId)
        ? sum
        : sum + entry.lineSubtotal,
    0
  );
  const discountAmount =
    appliedCoupon && appliedCoupon.subtotalAmount === subtotalAmount
      ? appliedCoupon.discountAmount
      : 0;
  const totalAmount = Math.max(0, subtotalAmount - discountAmount);
  const remainingBalance = liveBalance - totalAmount;
  const insufficientBalance =
    liveAuth && selectedAvailableItems.length > 0 && remainingBalance < 0;
  const shortfallAbs = Math.max(0, Math.abs(remainingBalance));
  const roundedDepositAmount = roundUpToDepositStep(shortfallAbs, 1_000, 1_000);

  const hasUnavailableItems = items.some((item) => item.isAvailable === false);
  const serviceValidationByProductId = useMemo(() => {
    const map = new Map<
      string,
      ReturnType<typeof validateServiceInputsForProduct>
    >();
    for (const item of selectedAvailableItems) {
      if (item.productMode === "service") {
        map.set(
          item.productId,
          validateServiceInputsForProduct(item.serviceFields, item.serviceInputs)
        );
      }
    }
    return map;
  }, [selectedAvailableItems]);

  let firstServiceValidationError: string | null = null;
  let firstInvalidFieldDomId: string | null = null;
  let missingServiceFieldCount = 0;
  for (const item of selectedAvailableItems) {
    const summary = serviceValidationByProductId.get(item.productId);
    if (!summary || summary.ok) continue;
    const errorEntries = Object.entries(summary.fieldErrors);
    missingServiceFieldCount += errorEntries.length;
    if (!firstServiceValidationError && summary.firstError) {
      firstServiceValidationError = summary.firstError;
    }
    if (!firstInvalidFieldDomId && errorEntries[0]) {
      firstInvalidFieldDomId = `${formIdPrefix}-sf-${item.productId}-${errorEntries[0][0]}`;
    }
  }
  const missingRequiredService = firstServiceValidationError !== null;
  const hasActiveServiceFields = selectedAvailableItems.some(
    (item) =>
      item.productMode === "service" && item.serviceFields.length > 0
  );
  const sharedAccountEligibleItems = useMemo(
    () =>
      items.filter(
        (item) =>
          item.isAvailable !== false &&
          item.productMode === "service" &&
          (item.gameServiceType === "boosting" ||
            item.serviceFields.some((field) =>
              isBoostingAccountFieldMatch(field, "password")
            )) &&
          item.serviceFields.some(
            (field) =>
              isBoostingAccountFieldMatch(field, "username") ||
              isBoostingAccountFieldMatch(field, "password")
          )
      ),
    [items]
  );

  const handleApplySharedAccount = () => {
    if (sharedUsername.trim()) {
      saveRecentNonSensitiveGameId(sharedUsername.trim());
    }
    const count = applySharedBoostingCredentialsToCart({
      gameUsername: sharedUsername,
      gamePassword: sharedPassword,
      backupCode: sharedBackupCode,
    });
    if (count > 0) {
      setSharedAppliedCount(count);
      setServiceConfirmChecked(false);
      setErrorMsg(null);
      dispatchToast({
        title: `Đã đồng bộ tài khoản cho ${count} gói cày thuê`,
        description:
          "Mật khẩu & Mã dự phòng chỉ giữ tạm trên RAM, không lưu trình duyệt.",
        tone: "success",
      });
    } else {
      dispatchToast({
        title: "Chưa có thông tin để điền",
        description: "Hãy nhập ít nhất Tên tài khoản hoặc Mật khẩu Roblox trước.",
        tone: "info",
      });
    }
  };

  const applyCoupon = useCallback(
    async (rawCode: string, overrideItems?: CartItem[]) => {
      const reqSeq = ++couponReqSeqRef.current;
      const targetItems = (overrideItems ?? selectedAvailableItems).filter(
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
    [selectedAvailableItems]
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
    if (selectedAvailableItems.length === 0) {
      setErrorMsg(
        hasUnavailableItems
          ? "Vui lòng chọn ít nhất 1 sản phẩm khả dụng (hoặc xóa sản phẩm hết hàng) trước khi thanh toán."
          : "Vui lòng tích chọn ít nhất 1 sản phẩm trong giỏ để thanh toán."
      );
      return;
    }
    if (missingRequiredService) {
      setShowValidationErrors(true);
      setErrorMsg(
        missingServiceFieldCount > 1
          ? `Còn ${missingServiceFieldCount} mục thông tin dịch vụ cần điền hoặc kiểm tra lại — ${firstServiceValidationError ?? "vui lòng xem các ô viền đỏ."}`
          : (firstServiceValidationError ??
              "Vui lòng điền đầy đủ thông tin bắt buộc (*) cho các dịch vụ đã chọn trong giỏ.")
      );
      if (firstInvalidFieldDomId && typeof document !== "undefined") {
        window.requestAnimationFrame(() => {
          const el = document.getElementById(firstInvalidFieldDomId);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            el.focus({ preventScroll: true });
          }
        });
      }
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
    const targetCheckoutItems = selectedAvailableItems;

    startTransition(async () => {
      const res = await checkoutCartAction({
        items: targetCheckoutItems.map((i) => ({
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
        if (res.error.includes("Số dư ví không đủ")) {
          const viewer = await getCartViewerContextAction().catch(() => null);
          const actualBalance =
            viewer?.authenticated && typeof viewer.balance === "number"
              ? viewer.balance
              : liveBalance;
          const actualShortfall = Math.max(1, totalAmount - actualBalance);
          const nextRounded = roundUpToDepositStep(actualShortfall, 1_000, 1_000);
          router.push(
            `/deposit?amount=${nextRounded}&shortfall=${actualShortfall}&returnTo=${encodeURIComponent("/cart")}`
          );
          return;
        }
        setErrorMsg(res.error);
        void refreshCartCatalog();
        router.refresh();
        return;
      }

      if (targetCheckoutItems.length >= items.length) {
        clearCart();
        clearCartServiceDraft();
      } else {
        removeMultipleFromCart(targetCheckoutItems.map((entry) => entry.productId));
        setDeselectedIds({});
      }
      setLiveBalance(res.data.balanceAfter);
      broadcastWalletBalanceSync({ balance: res.data.balanceAfter });
      setCheckoutSuccess(res.data);
      setCelebrateTrigger((n) => n + 1);
      router.refresh();
    });
  }, [
    isPending,
    items.length,
    selectedAvailableItems,
    hasUnavailableItems,
    missingRequiredService,
    missingServiceFieldCount,
    firstInvalidFieldDomId,
    firstServiceValidationError,
    hasActiveServiceFields,
    serviceConfirmChecked,
    idempotencyKey,
    appliedCoupon,
    totalAmount,
    liveBalance,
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

  const cartDepositRedirectHref = `/deposit?amount=${roundedDepositAmount}&shortfall=${shortfallAbs}&returnTo=${encodeURIComponent("/cart")}`;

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
                        const classified = classifySingleDeliveredItem(keyVal);
                        if (classified.kind === "file") {
                          return (
                            <div
                              key={tokenId}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-sky-200 bg-sky-500/10 px-2.5 py-1.5"
                            >
                              <span className="min-w-0 flex-1 truncate font-mono text-[11px] font-medium text-sky-800 dark:text-sky-300">
                                {classified.fileName || "Tệp đính kèm"}
                              </span>
                              <a
                                href={classified.value}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-sky-500"
                              >
                                <Download className="h-3 w-3" aria-hidden="true" />
                                <span>Tải tệp</span>
                              </a>
                            </div>
                          );
                        }
                        if (classified.kind === "image") {
                          return (
                            <div
                              key={tokenId}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1.5"
                            >
                              <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-slate-700 dark:text-slate-200">
                                Ảnh bàn giao đơn hàng #{idx + 1}
                              </span>
                              <a
                                href={classified.value}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-500/30"
                              >
                                <Eye className="h-3 w-3" aria-hidden="true" />
                                <span>Xem ảnh</span>
                              </a>
                            </div>
                          );
                        }
                        return (
                          <div
                            key={tokenId}
                            className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1.5"
                          >
                            <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-emerald-700">
                              {isRevealed
                                ? classified.value
                                : `${classified.value.slice(0, 4)}••••••••••••`}
                            </code>
                            <button
                              type="button"
                              onClick={() => void copyText(tokenId, classified.value)}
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

                      {deliveryNote && (() => {
                        const parsedPayload =
                          parseStructuredDeliveryPayload(deliveryNote);
                        return (
                          <div className="space-y-1.5">
                            {parsedPayload.text && (
                              <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-2">
                                <p className="min-w-0 flex-1 break-all font-mono text-[11px] text-slate-800">
                                  {isRevealed
                                    ? parsedPayload.text
                                    : "Nội dung bàn giao đang được che bảo vệ — bấm Hiện mã hoặc Sao chép."}
                                </p>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void copyText(
                                      `${ord.orderId}-note`,
                                      parsedPayload.text
                                    )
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
                            {parsedPayload.files.map((f, fIdx) => (
                              <div
                                key={`${ord.orderId}-file-${fIdx}`}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-sky-200 bg-sky-500/10 px-2.5 py-1.5"
                              >
                                <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-sky-800 dark:text-sky-300">
                                  {f.name}
                                </span>
                                <a
                                  href={f.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-sky-500"
                                >
                                  <Download className="h-3 w-3" aria-hidden="true" />
                                  <span>Tải tệp</span>
                                </a>
                              </div>
                            ))}
                            {parsedPayload.images.length > 0 && (
                              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                                Kèm {parsedPayload.images.length} ảnh bàn giao — xem chi tiết trong hóa đơn đơn hàng.
                              </p>
                            )}
                          </div>
                        );
                      })()}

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
              <span>Mở Đơn hàng</span>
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
    <div className="space-y-3.5 sm:min-h-[440px] sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <div>
          <Link
            href="/store"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tiếp tục mua sắm</span>
          </Link>
          <h1 className="mt-1 flex items-center gap-2 text-lg font-bold text-slate-900 sm:mt-2 sm:gap-2.5 sm:text-3xl">
            <ShoppingCart
              className="h-5 w-5 text-[var(--accent-primary)] sm:h-6 sm:w-6"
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
          className="vault-card commercial-grid-bg flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)] p-5 text-center sm:min-h-[460px] sm:p-10"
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
        <div key="cart-populated" className="grid gap-3.5 sm:gap-6 lg:grid-cols-12">
          <div className="space-y-3 sm:space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 py-2 dark:border-[#272D3D]">
              <label
                data-testid="cart-select-all-label"
                className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100"
              >
                <input
                  type="checkbox"
                  data-testid="cart-select-all"
                  disabled={isPending || availableItems.length === 0}
                  checked={allAvailableSelected}
                  onChange={() => {
                    if (allAvailableSelected) {
                      const nextMap: Record<string, boolean> = {};
                      for (const entry of availableItems) {
                        nextMap[entry.productId] = true;
                      }
                      setDeselectedIds(nextMap);
                    } else {
                      setDeselectedIds({});
                    }
                    setServiceConfirmChecked(false);
                    setIdempotencyKey(safeRandomUUID());
                    setErrorMsg(null);
                  }}
                  className="h-4 w-4 rounded border-slate-300 accent-[var(--accent-primary)]"
                />
                <span className="tabular-nums">
                  Chọn thanh toán ({selectedAvailableItems.length}/{availableItems.length} món)
                </span>
              </label>

              <div className="flex items-center gap-1.5">
                <Link
                  href="/store"
                  className="inline-flex min-h-9 shrink-0 whitespace-nowrap items-center gap-1 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-2.5 text-xs font-semibold text-slate-700 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:text-slate-200"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Thêm gói</span>
                </Link>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => {
                    couponReqSeqRef.current += 1;
                    setCouponLoading(false);
                    clearCart();
                    clearCartServiceDraft();
                    setDeselectedIds({});
                    setAppliedCoupon(null);
                    setCouponMsg(null);
                    setIdempotencyKey(safeRandomUUID());
                  }}
                  className="inline-flex min-h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-500/10 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-500/20 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Xóa giỏ</span>
                </button>
              </div>
            </div>
            {sharedAccountEligibleItems.length >= 2 && (
              <div
                data-testid="cart-shared-account-sync"
                className="vault-card space-y-3 rounded-2xl border border-sky-300/80 bg-sky-50/75 p-3.5 text-xs dark:border-sky-500/35 dark:bg-sky-500/10 sm:p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <p className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                      <Swords
                        className="h-4 w-4 shrink-0 text-[#1447E6] dark:text-[#60A5FA]"
                        aria-hidden="true"
                      />
                      <span>
                        Điền nhanh tài khoản Roblox cho toàn bộ{" "}
                        {sharedAccountEligibleItems.length} gói cày
                      </span>
                    </p>
                    <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      Nhập 1 lần rồi bấm Áp dụng để tự điền vào tất cả các gói cày thuê trong giỏ. Mật khẩu &amp; Mã dự phòng chỉ giữ trên RAM (không lưu trình duyệt).
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:border-sky-500/35 dark:bg-[#111A2E] dark:text-sky-300">
                    <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                    <span>Chỉ lưu RAM</span>
                  </span>
                </div>

                <div className="grid gap-2 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor={`${formIdPrefix}-shared-user`}
                      className="mb-1 block text-[11px] font-medium text-slate-700 dark:text-slate-200"
                    >
                      Tài khoản Roblox
                    </label>
                    <input
                      id={`${formIdPrefix}-shared-user`}
                      type="text"
                      maxLength={120}
                      disabled={isPending}
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={sharedUsername}
                      onChange={(e) => {
                        setSharedUsername(e.target.value);
                        setSharedAppliedCount(null);
                      }}
                      placeholder="VD: ZeroxPlayerVN"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-white"
                    />
                    <RobloxUsernameVerifyCard
                      username={sharedUsername}
                      disabled={isPending}
                      onApplyCanonicalUsername={(canonical) => {
                        setSharedUsername(canonical);
                        setSharedAppliedCount(null);
                      }}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`${formIdPrefix}-shared-pass`}
                      className="mb-1 block text-[11px] font-medium text-slate-700 dark:text-slate-200"
                    >
                      Mật khẩu Roblox
                    </label>
                    <div className="relative flex items-center">
                      <input
                        id={`${formIdPrefix}-shared-pass`}
                        type={showSharedPassword ? "text" : "password"}
                        maxLength={200}
                        disabled={isPending}
                        autoComplete="new-password"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        value={sharedPassword}
                        onChange={(e) => {
                          setSharedPassword(e.target.value);
                          setSharedAppliedCount(null);
                        }}
                        placeholder="Nhập mật khẩu..."
                        className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-9 pl-2.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-white"
                      />
                      <button
                        type="button"
                        aria-label={
                          showSharedPassword
                            ? "Ẩn mật khẩu dùng chung"
                            : "Hiện mật khẩu dùng chung"
                        }
                        onClick={() => setShowSharedPassword((v) => !v)}
                        className="absolute right-1 inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:text-slate-900"
                      >
                        {showSharedPassword ? (
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor={`${formIdPrefix}-shared-2fa`}
                      className="mb-1 block text-[11px] font-medium text-slate-700 dark:text-slate-200"
                    >
                      Mã dự phòng 2FA (3–5 mã nếu bật)
                    </label>
                    <div className="relative flex items-center">
                      <input
                        id={`${formIdPrefix}-shared-2fa`}
                        type={showSharedBackup ? "text" : "password"}
                        maxLength={200}
                        disabled={isPending}
                        autoComplete="new-password"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        value={sharedBackupCode}
                        onChange={(e) => {
                          setSharedBackupCode(e.target.value);
                          setSharedAppliedCount(null);
                        }}
                        placeholder="3–5 mã dự phòng (tùy chọn)"
                        className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-9 pl-2.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-white"
                      />
                      <button
                        type="button"
                        aria-label={
                          showSharedBackup
                            ? "Ẩn mã dự phòng dùng chung"
                            : "Hiện mã dự phòng dùng chung"
                        }
                        onClick={() => setShowSharedBackup((v) => !v)}
                        className="absolute right-1 inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:text-slate-900"
                      >
                        {showSharedBackup ? (
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    data-testid="cart-apply-shared-account-btn"
                    disabled={
                      isPending ||
                      (!sharedUsername.trim() &&
                        !sharedPassword &&
                        !sharedBackupCode.trim())
                    }
                    onClick={handleApplySharedAccount}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[#1447E6] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      Áp dụng cho {sharedAccountEligibleItems.length} gói cày
                    </span>
                  </button>
                  {sharedAppliedCount !== null && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        Đã điền tự động cho {sharedAppliedCount} gói bên dưới
                      </span>
                    </span>
                  )}
                </div>
              </div>
            )}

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

              {itemCalculations.map(({ item, resolved, lineSubtotal }) => {
                const effectiveMaxQty = Math.max(1, getCartItemMaxQuantity(item));
                const isItemUnavailable = item.isAvailable === false;
                const isItemSelected =
                  !isItemUnavailable && !deselectedIds[item.productId];
                const isFixedAutoLine =
                  item.productMode === "paid_auto" &&
                  item.autoDeliveryKind === "fixed";
                const isPreorderLine =
                  item.productMode === "paid_auto" &&
                  !isFixedAutoLine &&
                  item.allowPreorder &&
                  item.quantity > item.availableKeys;
                const lineQuickNoteChips = getQuickOrderNoteChips(
                  item.gameServiceType ?? null,
                  item.productMode
                );
                const nextLineTier = item.volumeTiers.find(
                  (t) =>
                    t.min_qty > item.quantity &&
                    t.min_qty <= effectiveMaxQty &&
                    t.unit_price < resolved.unitPrice &&
                    t.min_qty - item.quantity <= 2
                );
                const handleToggleSelected = () => {
                  if (isItemUnavailable || isPending) return;
                  setDeselectedIds((prev) => {
                    const next = { ...prev };
                    if (next[item.productId]) {
                      delete next[item.productId];
                    } else {
                      next[item.productId] = true;
                    }
                    return next;
                  });
                  setServiceConfirmChecked(false);
                  setIdempotencyKey(safeRandomUUID());
                  setErrorMsg(null);
                };
                const handleQtyStep = (nextQty: number) => {
                  const clamped = Math.min(
                    effectiveMaxQty,
                    Math.max(1, nextQty)
                  );
                  updateCartItem(item.productId, { quantity: clamped });
                  setIdempotencyKey(safeRandomUUID());
                  if (appliedCoupon && isItemSelected) {
                    const nextItems = selectedAvailableItems.map((entry) =>
                      entry.productId === item.productId
                        ? { ...entry, quantity: clamped }
                        : entry
                    );
                    void applyCoupon(appliedCoupon.code, nextItems);
                  }
                };
                const handleRemove = () => {
                  removeFromCart(item.productId);
                  setDeselectedIds((prev) => {
                    if (!prev[item.productId]) return prev;
                    const next = { ...prev };
                    delete next[item.productId];
                    return next;
                  });
                  setIdempotencyKey(safeRandomUUID());
                  if (appliedCoupon) {
                    const nextItems = selectedAvailableItems.filter(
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
                  <div
                    key={item.productId}
                    data-cart-selected={isItemSelected ? "true" : "false"}
                    className={`ket-fade-up vault-card space-y-2.5 rounded-2xl border p-3 transition-opacity sm:space-y-3 sm:p-5 ${
                      isItemUnavailable
                        ? "border-rose-500/35 bg-rose-500/5"
                        : isItemSelected
                          ? "border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)]"
                          : "border-slate-200/80 bg-[var(--bg-secondary)]/70 opacity-70"
                    }`}
                  >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <input
                        type="checkbox"
                        data-testid={`cart-select-item-${item.slug}`}
                        aria-label={`Chọn thanh toán ${item.name}`}
                        disabled={isPending || isItemUnavailable}
                        checked={isItemSelected}
                        onChange={handleToggleSelected}
                        className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 accent-[var(--accent-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                      />
                      {isSafeProductImageUrl(item.thumbnailUrl) && (
                        <Link
                          href={`/store/${item.slug}`}
                          aria-label={`Xem chi tiết ${item.name}`}
                          className="relative mt-0.5 h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200/90 bg-slate-100 dark:border-[#272D3D] dark:bg-[#0D1321] sm:h-14 sm:w-20"
                        >
                          <Image
                            src={withLocalCatalogAssetVersion(item.thumbnailUrl)}
                            alt={item.name}
                            fill
                            sizes="80px"
                            className="object-cover"
                          />
                        </Link>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {!isItemUnavailable && !isItemSelected && (
                          <span className="inline-flex items-center rounded bg-slate-200/90 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                            Giữ lại trong giỏ
                          </span>
                        )}
                        {item.accountCode && (
                          <span className="inline-flex items-center rounded bg-[#0F172A] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-[#1E293B]">
                            #MS:{item.accountCode}
                          </span>
                        )}
                        <Link
                          href={`/store/${item.slug}`}
                          className="text-sm font-bold text-slate-900 hover:text-[var(--accent-primary)]"
                        >
                          {item.name}
                        </Link>
                        {item.variantLabel && (
                          <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#1447E6] dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-blue-300">
                            Gói: {formatCleanVariantLabel(item.variantLabel)}
                          </span>
                        )}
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
                            {item.gameServiceType === "item"
                              ? "Vật phẩm · Gift qua UID"
                              : item.gameServiceType === "boosting"
                                ? "Cày thuê · Bảo mật"
                                : item.slaHours || item.slaLabel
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
                          <Sparkles className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                          <span>
                            Tăng lên x{nextLineTier.min_qty} giảm còn{" "}
                            {nextLineTier.unit_price.toLocaleString("vi-VN")} ₫/gói
                          </span>
                        </button>
                      )}
                      </div>
                    </div>

                    <div className="flex w-full items-center justify-between gap-2 border-t border-slate-200 pt-2 sm:w-auto sm:shrink-0 sm:justify-end sm:border-t-0 sm:pt-0">
                      <div className="vault-surface flex items-center gap-1 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-0.5 sm:gap-1.5 sm:p-1">
                        <button
                          type="button"
                          disabled={isPending || item.quantity <= 1}
                          onClick={() => handleQtyStep(item.quantity - 1)}
                          aria-label={`Giảm số lượng ${item.name}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100/80 active:scale-[0.97] disabled:opacity-40"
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
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100/80 active:scale-[0.97] disabled:opacity-40"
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
                        <div className="space-y-0.5">
                          <p className="text-[11px] font-semibold text-sky-700">
                            Thông tin thực hiện dịch vụ
                            {item.slaLabel ? ` · ${item.slaLabel}` : ""}
                          </p>
                          {item.servicePrerequisite && (
                            <p className="text-[11px] text-amber-800 dark:text-amber-200">
                              Điều kiện: {item.servicePrerequisite}
                            </p>
                          )}
                          {item.serviceFields.some((f) =>
                            isSensitiveServiceField(f.id, f.label)
                          ) && (
                            <p className="text-[10.5px] text-slate-600 dark:text-slate-300">
                              Mật khẩu &amp; 2FA được che bảo mật, không lưu tạm trên trình duyệt.
                            </p>
                          )}
                        </div>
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
                            const isRobloxUsernameField =
                              !isSensitive &&
                              !isEmailField &&
                              (field.id === "game_username" ||
                                isBoostingAccountFieldMatch(field, "username"));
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
                                  ) : isRobloxUsernameField ? (
                                    <input
                                      id={fieldInputId}
                                      type="text"
                                      maxLength={100}
                                      disabled={isPending}
                                      autoComplete="username"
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
                                        "Username Roblox (VD: ZeroxPlayerVN)"
                                      }
                                      className={`h-10 w-full rounded-lg border bg-[var(--bg-primary)] px-2.5 text-xs text-slate-900 placeholder:text-slate-500 ${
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
                                {isRobloxUsernameField && (
                                  <RobloxUsernameVerifyCard
                                    username={fieldVal}
                                    disabled={isPending}
                                    onApplyCanonicalUsername={(canonical) => {
                                      setServiceConfirmChecked(false);
                                      updateCartItem(item.productId, {
                                        serviceInputs: {
                                          ...item.serviceInputs,
                                          [field.id]: canonical,
                                        },
                                      });
                                    }}
                                  />
                                )}
                                {isRobux120hGamepassField(field.id, field.label) &&
                                  (() => {
                                    const robuxTarget =
                                      extractRobux120hTargetFromProduct({
                                        slug: item.slug,
                                        name: item.name,
                                        variantLabel: item.variantLabel,
                                      });
                                    const usernameVal =
                                      item.serviceInputs.game_username ??
                                      Object.entries(item.serviceInputs).find(([k]) =>
                                        k.toLowerCase().includes("username")
                                      )?.[1] ??
                                      "";
                                    return (
                                      <RobloxGamepassScanner
                                        robloxUsername={usernameVal}
                                        expectedRobuxNet={
                                          robuxTarget?.robuxNet ?? null
                                        }
                                        expectedGamepassPrice={
                                          robuxTarget?.gamepassPrice ?? null
                                        }
                                        currentLinkValue={fieldVal}
                                        disabled={isPending}
                                        onSelectGamePassUrl={(url) => {
                                          setServiceConfirmChecked(false);
                                          updateCartItem(item.productId, {
                                            serviceInputs: {
                                              ...item.serviceInputs,
                                              [field.id]: url,
                                            },
                                          });
                                        }}
                                      />
                                    );
                                  })()}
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
                    <div className="space-y-1.5">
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
                      {lineQuickNoteChips.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {lineQuickNoteChips.map((chip) => {
                            const active = hasQuickNoteChip(
                              item.customerNote,
                              chip.text
                            );
                            return (
                              <button
                                key={chip.id}
                                type="button"
                                disabled={isPending}
                                aria-pressed={active}
                                onClick={() =>
                                  updateCartItem(item.productId, {
                                    customerNote: toggleQuickNoteChip(
                                      item.customerNote,
                                      chip.text
                                    ),
                                  })
                                }
                                className={`inline-flex min-h-7 items-center rounded-md border px-2 py-0.5 text-[10.5px] font-medium transition ${
                                  active
                                    ? "border-[var(--accent-primary)] bg-blue-50 text-[var(--accent-primary)] dark:bg-blue-500/20 dark:text-blue-200"
                                    : "border-slate-200 bg-[var(--bg-primary)] text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-[#272D3D] dark:text-slate-300"
                                }`}
                              >
                                {active ? `✓ ${chip.label}` : `+ ${chip.label}`}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="space-y-3 sm:space-y-4 lg:col-span-5 lg:sticky lg:top-24 lg:self-start">
            <div className="vault-card commercial-card-glow space-y-3 rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)] p-3.5 sm:space-y-4 sm:p-5">
              <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                Tổng kết thanh toán
              </h2>

              <div className="vault-surface space-y-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3 sm:space-y-2.5 sm:p-3.5">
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

                {couponMsg && (
                  <p
                    id={couponMsgId}
                    className={`ket-fade-up pt-1 text-[11px] ${
                      couponMsg.type === "success"
                        ? "text-emerald-700 dark:text-emerald-300"
                        : "text-rose-700 dark:text-rose-300"
                    }`}
                  >
                    {couponMsg.text}
                  </p>
                )}
              </div>

              <div className="vault-surface space-y-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3.5 text-xs">
                <div className="flex justify-between text-slate-500">
                  <span>
                    Tạm tính ({selectedAvailableItems.length} món đã chọn)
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
                    {totalAmount.toLocaleString("vi-VN")}
                    <span>&nbsp;₫</span>
                  </span>
                </div>
                {liveAuth && (
                  <>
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
                            ? "text-rose-700"
                            : "text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        {liveBalance.toLocaleString("vi-VN")} ₫
                      </span>
                    </div>
                    {!insufficientBalance && (
                      <div
                        data-testid="cart-balance-after"
                        className="flex justify-between text-slate-500"
                      >
                        <span>Số dư còn lại sau mua</span>
                        <span className="font-mono font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
                          {remainingBalance.toLocaleString("vi-VN")} ₫
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>

              {!liveAuth ? (
                <LazyInlineQuickAuth onAuthenticated={handleAuthenticated} />
              ) : (
                insufficientBalance && (
                  <div className="ket-fade-up space-y-3">
                    <div className="rounded-xl border border-amber-200 bg-amber-500/10 p-3.5 text-xs">
                      <p className="font-semibold text-amber-800">
                        Số dư ví chưa đủ — còn thiếu{" "}
                        <span className="font-mono tabular-nums">
                          {shortfallAbs.toLocaleString("vi-VN")} ₫
                        </span>
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-amber-800 opacity-90">
                        Giỏ hàng chỉ thanh toán bằng số dư Ví. Nạp thêm tối thiểu{" "}
                        <strong className="font-mono">
                          {roundedDepositAmount.toLocaleString("vi-VN")} ₫
                        </strong>{" "}
                        (bội số 1.000 ₫ gần nhất — hỗ trợ VietQR tự động hoặc Thẻ cào 75%).
                      </p>
                    </div>
                  </div>
                )
              )}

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
                    <strong className="text-slate-900">
                      Tên nhân vật / UID / thông tin nhận hàng
                    </strong>{" "}
                    đã nhập ở giỏ hàng và xác nhận chính xác.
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
                  selectedAvailableItems.length === 0
                }
                onClick={() => {
                  if (insufficientBalance) {
                    router.push(cartDepositRedirectHref);
                    return;
                  }
                  executeCheckout();
                }}
                className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50 ${
                  insufficientBalance
                    ? "border border-amber-700/30 bg-amber-700 text-white hover:bg-amber-600"
                    : "bg-[var(--accent-solid)] text-white"
                }`}
              >
                {isPending ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Đang thanh toán giỏ hàng...</span>
                  </>
                ) : selectedAvailableItems.length === 0 ? (
                  <>
                    <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                    <span>Chọn ít nhất 1 món để thanh toán</span>
                  </>
                ) : insufficientBalance ? (
                  <>
                    <Wallet className="h-4 w-4" aria-hidden="true" />
                    <span>
                      Thiếu {shortfallAbs.toLocaleString("vi-VN")} ₫ — Nạp{" "}
                      {roundedDepositAmount.toLocaleString("vi-VN")} ₫ vào Ví
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>
                      Thanh toán {selectedAvailableItems.length} món ·{" "}
                      {totalAmount.toLocaleString("vi-VN")} ₫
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

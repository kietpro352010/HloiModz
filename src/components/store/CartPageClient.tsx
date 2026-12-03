"use client";

import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Flame,
  Loader2,
  Minus,
  Package,
  Plus,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  TicketPercent,
  Trash2,
  Wallet,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  checkoutCartAction,
  getCartViewerContextAction,
  previewCartCouponAction,
  syncCartProductsAction,
} from "@/app/(store)/cart/actions";
import { InlineQuickAuth } from "@/components/auth/InlineQuickAuth";
import { ConfettiBurst } from "@/components/motion/ConfettiBurst";
import {
  clearCart,
  getCartItemMaxQuantity,
  removeFromCart,
  syncCartCatalogProducts,
  updateCartItem,
  useCartItems,
  type CartItem,
} from "@/lib/store/cart";
import type { PublicHintCoupon } from "@/lib/supabase/types";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";
import type {
  CheckoutCartActionSuccessData,
  CouponPreviewSuccessData,
} from "@/lib/validation/order";

export interface CartPageClientProps {
  initialAuthenticated: boolean;
  initialBalance: number;
  initialPublicCoupons: PublicHintCoupon[];
}

export function CartPageClient({
  initialAuthenticated,
  initialBalance,
  initialPublicCoupons,
}: CartPageClientProps) {
  const router = useRouter();
  const items = useCartItems();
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
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [checkoutSuccess, setCheckoutSuccess] =
    useState<CheckoutCartActionSuccessData | null>(null);
  const [celebrateTrigger, setCelebrateTrigger] = useState(0);
  const [isPending, startTransition] = useTransition();
  const hasSyncedCatalogRef = useRef(false);

  useEffect(() => {
    if (items.length === 0 || hasSyncedCatalogRef.current) return;
    hasSyncedCatalogRef.current = true;
    void syncCartProductsAction(items.map((entry) => entry.productId)).then(
      (res) => {
        if (res.ok) {
          syncCartCatalogProducts(res.items, res.missingIds);
        }
      }
    );
  }, [items]);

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

  const subtotalAmount = itemCalculations.reduce(
    (sum, entry) => sum + entry.lineSubtotal,
    0
  );
  const discountAmount =
    appliedCoupon && appliedCoupon.subtotalAmount === subtotalAmount
      ? appliedCoupon.discountAmount
      : 0;
  const totalAmount = Math.max(0, subtotalAmount - discountAmount);
  const remainingBalance = liveBalance - totalAmount;
  const insufficientBalance = liveAuth && remainingBalance < 0;

  const hasUnavailableItems = items.some((item) => item.isAvailable === false);
  const missingRequiredService = items.some(
    (item) =>
      item.isAvailable !== false &&
      item.productMode === "service" &&
      item.serviceFields.some(
        (f) => f.required !== false && !(item.serviceInputs[f.id] ?? "").trim()
      )
  );

  const applyCoupon = useCallback(
    async (rawCode: string, overrideItems?: CartItem[]) => {
      const targetItems = overrideItems ?? items;
      const clean = rawCode.trim().toUpperCase();
      if (!clean || targetItems.length === 0) {
        setAppliedCoupon(null);
        setCouponMsg(null);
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
        if (!res.ok) {
          setAppliedCoupon(null);
          setCouponMsg({ type: "error", text: res.error });
          return;
        }
        setAppliedCoupon(res.data);
        setIdempotencyKey(crypto.randomUUID());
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
    [items]
  );

  const executeCheckout = useCallback(() => {
    if (isPending || items.length === 0) return;
    if (hasUnavailableItems) {
      setErrorMsg(
        "Vui lòng xóa sản phẩm đang bảo trì / ngừng bán / hết hàng khỏi giỏ trước khi thanh toán."
      );
      return;
    }
    if (missingRequiredService) {
      setErrorMsg("Vui lòng điền đầy đủ thông tin bắt buộc (*) cho các dịch vụ trong giỏ.");
      return;
    }

    setErrorMsg(null);
    const activeKey = idempotencyKey || crypto.randomUUID();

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
      });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      clearCart();
      setLiveBalance(res.data.balanceAfter);
      setCheckoutSuccess(res.data);
      setCelebrateTrigger((n) => n + 1);
      router.refresh();
    });
  }, [
    isPending,
    items,
    hasUnavailableItems,
    missingRequiredService,
    idempotencyKey,
    appliedCoupon,
    router,
  ]);

  const handleAuthenticated = async () => {
    const viewer = await getCartViewerContextAction();
    setLiveAuth(viewer.authenticated);
    setLiveBalance(viewer.balance);
    setPublicCoupons(viewer.publicCoupons);
    router.refresh();
  };

  if (checkoutSuccess) {
    return (
      <>
        <ConfettiBurst trigger={celebrateTrigger} />
        <div className="mx-auto max-w-3xl space-y-6 rounded-2xl border border-emerald-500/30 bg-[var(--bg-secondary)] p-6 sm:p-8">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/15 text-emerald-300">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
              Thanh toán giỏ hàng thành công
            </p>
            <h1 className="mt-1 text-2xl font-bold text-white">
              Mã lô đơn: <span className="font-mono">{checkoutSuccess.batchCode}</span>
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              Đã tạo {checkoutSuccess.orders.length} đơn hàng độc lập. Tổng thanh toán{" "}
              <span className="font-mono font-bold text-white">
                {checkoutSuccess.totalAmount.toLocaleString("vi-VN")} ₫
              </span>{" "}
              · Số dư ví còn{" "}
              <span className="font-mono font-bold text-emerald-300">
                {checkoutSuccess.balanceAfter.toLocaleString("vi-VN")} ₫
              </span>
              .
            </p>
          </div>
        </div>

        <ul className="space-y-2.5">
          {checkoutSuccess.orders.map((ord) => (
            <li
              key={ord.orderId}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[var(--bg-primary)] px-4 py-3 text-xs"
            >
              <div className="space-y-0.5">
                <p className="font-semibold text-white">
                  {ord.productName}{" "}
                  <span className="font-mono text-slate-400">x{ord.quantity}</span>
                </p>
                <p className="font-mono text-[11px] text-violet-300">
                  {ord.orderCode}
                  {ord.isPreorder ? " · Đặt trước" : ""}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono font-bold text-white tabular-nums">
                  {ord.totalAmount.toLocaleString("vi-VN")} ₫
                </span>
                <Link
                  href={`/orders/${encodeURIComponent(ord.orderCode)}`}
                  className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 font-semibold text-white transition hover:brightness-110"
                >
                  Xem hóa đơn
                </Link>
              </div>
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap gap-3 pt-2">
          <Link
            href="/library"
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 transition hover:bg-emerald-400 active:scale-[0.98]"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span>Mở Kho đã mua (/library)</span>
          </Link>
          <Link
            href="/orders"
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/15 bg-[var(--bg-primary)] px-4 py-2 text-xs font-semibold text-zinc-200 hover:border-white/30"
          >
            <span>Tất cả đơn hàng</span>
          </Link>
        </div>
      </div>
      </>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/store"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tiếp tục mua sắm</span>
          </Link>
          <h1 className="mt-2 flex items-center gap-2.5 text-2xl font-bold text-white sm:text-3xl">
            <ShoppingCart className="h-6 w-6 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Giỏ hàng của bạn</span>
          </h1>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => {
              clearCart();
              setAppliedCoupon(null);
              setCouponMsg(null);
            }}
            className="inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Xóa toàn bộ giỏ</span>
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-10 text-center">
          <Package className="mx-auto h-10 w-10 text-[var(--accent-primary)]/75" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-bold text-white">Giỏ hàng đang trống</h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
            Hãy thêm các gói License Key, tài khoản kỹ thuật số hoặc dịch vụ từ cửa hàng để gộp thanh toán 1 lần và áp dụng mã giảm giá chung.
          </p>
          <Link
            href="/store"
            className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-xs font-semibold text-white transition hover:brightness-110"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span>Khám phá cửa hàng</span>
          </Link>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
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
              const handleQtyStep = (nextQty: number) => {
                const clamped = Math.min(effectiveMaxQty, Math.max(1, nextQty));
                updateCartItem(item.productId, { quantity: clamped });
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
                if (appliedCoupon) {
                  const nextItems = items.filter(
                    (entry) => entry.productId !== item.productId
                  );
                  if (nextItems.length === 0) {
                    setAppliedCoupon(null);
                    setCouponMsg(null);
                  } else {
                    void applyCoupon(appliedCoupon.code, nextItems);
                  }
                }
              };
              return (
              <div
                key={item.productId}
                className={`space-y-3 rounded-2xl border p-4 sm:p-5 ${
                  isItemUnavailable
                    ? "border-rose-500/35 bg-rose-500/5"
                    : "border-white/10 bg-[var(--bg-secondary)]"
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        href={`/store/${item.slug}`}
                        className="text-sm font-bold text-white hover:text-[var(--accent-primary)]"
                      >
                        {item.name}
                      </Link>
                      {isItemUnavailable && (
                        <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-200">
                          Ngừng bán / Hết hàng
                        </span>
                      )}
                      {resolved.isFlashSaleActive && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-orange-500/20 px-1.5 py-0.5 text-[10px] font-bold text-orange-200">
                          <Flame className="h-3 w-3" aria-hidden="true" />
                          Flash Sale
                        </span>
                      )}
                      {resolved.appliedTier && (
                        <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-bold text-violet-200">
                          Giá sỉ x{resolved.appliedTier.min_qty}+
                        </span>
                      )}
                      {item.productMode === "service" && (
                        <span className="inline-flex items-center gap-1 rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-200">
                          <Wrench className="h-3 w-3" aria-hidden="true" />
                          Dịch vụ SLA
                        </span>
                      )}
                      {isPreorderLine && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            Đặt trước
                          </span>
                        )}
                    </div>

                    {isItemUnavailable && item.unavailableReason && (
                      <p className="text-[11px] font-medium text-rose-300">
                        {item.unavailableReason} Vui lòng bấm Xóa để tiếp tục thanh toán.
                      </p>
                    )}

                    <p className="font-mono text-xs text-slate-400 tabular-nums">
                      Đơn giá hiện tại:{" "}
                      <span className="font-semibold text-slate-200">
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
                        <span className="ml-2 text-[11px] text-emerald-300">
                          (Giao tự động tức thì)
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex w-full items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 sm:w-auto sm:shrink-0 sm:justify-end sm:border-t-0 sm:pt-0">
                    <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-1">
                      <button
                        type="button"
                        disabled={isPending || item.quantity <= 1}
                        onClick={() => handleQtyStep(item.quantity - 1)}
                        aria-label={`Giảm số lượng ${item.name}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 disabled:opacity-40"
                      >
                        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <span className="min-w-6 text-center font-mono text-xs font-bold text-white tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={isPending || item.quantity >= effectiveMaxQty}
                        onClick={() => handleQtyStep(item.quantity + 1)}
                        aria-label={`Tăng số lượng ${item.name}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="min-w-20 text-right font-mono text-sm font-bold text-white tabular-nums">
                        {lineSubtotal.toLocaleString("vi-VN")} ₫
                      </span>

                      <button
                        type="button"
                        disabled={isPending}
                        onClick={handleRemove}
                        aria-label={`Xóa ${item.name} khỏi giỏ`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:border-rose-400/50 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>

                {item.productMode === "service" && item.serviceFields.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3">
                    <p className="text-[11px] font-semibold text-cyan-200">
                      Thông tin thực hiện dịch vụ
                      {item.slaLabel ? ` · ${item.slaLabel}` : ""}
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {item.serviceFields.map((field) => (
                        <div key={field.id}>
                          <label className="mb-1 block text-[11px] text-slate-300">
                            {field.label}{" "}
                            {field.required !== false && (
                              <span className="text-rose-400">*</span>
                            )}
                          </label>
                          <input
                            type="text"
                            maxLength={500}
                            disabled={isPending}
                            value={item.serviceInputs[field.id] ?? ""}
                            onChange={(e) =>
                              updateCartItem(item.productId, {
                                serviceInputs: {
                                  ...item.serviceInputs,
                                  [field.id]: e.target.value,
                                },
                              })
                            }
                            placeholder={field.placeholder || field.label}
                            className="w-full rounded-lg border border-white/10 bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(item.productMode === "paid_manual" ||
                  item.productMode === "service" ||
                  isPreorderLine) && (
                  <div>
                    <input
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
                      className="w-full rounded-lg border border-white/10 bg-[var(--bg-primary)] px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
                    />
                  </div>
                )}
              </div>
              );
            })}
          </div>

          <div className="space-y-4 lg:col-span-5 lg:sticky lg:top-24 lg:self-start">
            <div className="space-y-4 rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5">
              <h2 className="text-base font-bold text-white">
                Tổng kết thanh toán
              </h2>

              <div className="space-y-2.5 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200">
                    <TicketPercent
                      className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                      aria-hidden="true"
                    />
                    <span>Mã giảm giá chung</span>
                  </span>
                  {appliedCoupon && (
                    <button
                      type="button"
                      onClick={() => {
                        setCouponInput("");
                        setAppliedCoupon(null);
                        setCouponMsg(null);
                      }}
                      className="text-[11px] font-medium text-rose-300 hover:underline"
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
                        className="rounded-lg border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/10 px-2 py-1 font-mono text-[11px] font-semibold text-violet-200 hover:bg-[var(--accent-primary)]/20"
                      >
                        {c.code}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    maxLength={40}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Nhập mã giảm giá..."
                    className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3 py-2 font-mono text-xs uppercase text-white placeholder:normal-case placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    disabled={couponLoading || !couponInput.trim()}
                    onClick={() => void applyCoupon(couponInput)}
                    className="inline-flex h-9 shrink-0 whitespace-nowrap items-center justify-center rounded-xl border border-white/15 bg-[var(--bg-secondary)] px-3.5 text-xs font-semibold text-slate-200 hover:border-[var(--accent-primary)]/50 hover:text-white disabled:opacity-50"
                  >
                    {couponLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      "Áp dụng"
                    )}
                  </button>
                </div>

                {couponMsg && (
                  <p
                    className={`text-[11px] ${
                      couponMsg.type === "success"
                        ? "text-emerald-300"
                        : "text-rose-300"
                    }`}
                  >
                    {couponMsg.text}
                  </p>
                )}
              </div>

              <div className="space-y-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3.5 text-xs">
                <div className="flex justify-between text-slate-400">
                  <span>Tạm tính ({items.length} dòng)</span>
                  <span className="font-mono text-slate-200 tabular-nums">
                    {subtotalAmount.toLocaleString("vi-VN")} ₫
                  </span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-300">
                    <span>Giảm giá ({appliedCoupon?.code})</span>
                    <span className="font-mono font-semibold tabular-nums">
                      -{discountAmount.toLocaleString("vi-VN")} ₫
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-white/10 pt-2">
                  <span className="font-semibold text-slate-200">Tổng thanh toán</span>
                  <span className="font-mono text-lg font-bold text-white tabular-nums">
                    {totalAmount.toLocaleString("vi-VN")} ₫
                  </span>
                </div>
                {liveAuth && (
                  <div className="flex justify-between text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Wallet className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                      <span>Số dư ví hiện tại</span>
                    </span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        insufficientBalance ? "text-rose-400" : "text-emerald-300"
                      }`}
                    >
                      {liveBalance.toLocaleString("vi-VN")} ₫
                    </span>
                  </div>
                )}
              </div>

              {!liveAuth ? (
                <InlineQuickAuth onAuthenticated={handleAuthenticated} />
              ) : (
                insufficientBalance && (
                  <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs">
                    <div className="space-y-1">
                      <p className="font-semibold text-amber-200">
                        Số dư ví chưa đủ — còn thiếu{" "}
                        {Math.abs(remainingBalance).toLocaleString("vi-VN")} ₫
                      </p>
                      <p className="text-[11px] leading-relaxed text-amber-100/85">
                        Vào Ví trên web để tạo đơn nạp và quét mã QR ngân hàng (VietQR) gắn sẵn số tiền kèm mã đơn đối soát.
                      </p>
                    </div>
                    <Link
                      href={`/deposit?amount=${Math.max(10_000, Math.abs(remainingBalance))}`}
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-xs font-semibold text-white transition hover:bg-violet-500"
                    >
                      <Wallet className="h-4 w-4" aria-hidden="true" />
                      <span>
                        Vào Ví nạp thêm{" "}
                        {Math.abs(remainingBalance).toLocaleString("vi-VN")} ₫ qua VietQR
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
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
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
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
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

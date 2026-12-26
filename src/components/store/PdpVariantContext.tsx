"use client";

import {
  AlertTriangle,
  ArrowRight,
  ClipboardCheck,
  Clock,
  Cpu,
  Download,
  Gift,
  KeyRound,
  LifeBuoy,
  Link2,
  Lock,
  ShieldCheck,
  ShoppingBag,
  Star,
  Swords,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  CopyAccountCodePill,
  CopyProductLinkButton,
} from "@/components/store/SaveProductButton";
import { PDP_QUANTITY_CHANGE_EVENT } from "@/lib/events/store-sync";
import { GAME_SERVICE_TYPE_META } from "@/lib/game/presets";
import type { AddToCartInput } from "@/lib/store/cart";
import type {
  GameServiceType,
  OperationalStatus,
  ProductCustomSpecItem,
  ProductMode,
  ServiceFieldConfig,
  VolumeTierConfig,
} from "@/lib/supabase/types";
import { isSensitiveServiceField } from "@/lib/validation/service-inputs";

export interface ResolvedPdpVariant {
  id: string;
  slug: string;
  name: string;
  shortDescription: string;
  badgeText: string | null;
  isDemo: boolean;
  productMode: ProductMode;
  operationalStatus: OperationalStatus;
  isOnSale: boolean;
  isFree: boolean;
  isFreeLink: boolean;
  isFreeDirect: boolean;
  isManualMode: boolean;
  isServiceMode: boolean;
  isMaintenance: boolean;
  isUpdating: boolean;
  isFixedAuto: boolean;
  finiteStock: number | null;
  availableKeys: number;
  effectiveStock: number;
  allowPreorder: boolean;
  isPreorderReady: boolean;
  isAvailable: boolean;
  maxPurchasableQty: number;
  price: number;
  originalPrice: number | null;
  flashSalePrice: number | null;
  flashSaleEndsAt: string | null;
  effectiveBasePrice: number;
  isFlashSaleActive: boolean;
  soldCount: number;
  avgRating: number;
  reviewCount: number;
  variantLabel: string | null;
  slaHours: number | null;
  slaLabel: string;
  explicitWarranty: string;
  prePurchaseNote: string | null;
  publicDownloadUrl: string | null;
  isExternalPublicDownload: boolean;
  gameServiceType: GameServiceType;
  accountCode: string | null;
  servicePrerequisite: string | null;
  previewVideoUrl: string | null;
  gallery: string[];
  highlightSpecs: ProductCustomSpecItem[];
  configuredSpecs: ProductCustomSpecItem[];
  volumeTiers: VolumeTierConfig[];
  serviceFields: ServiceFieldConfig[];
  cartItem: Omit<AddToCartInput, "quantity"> | null;
  ctaLabel: string;
}

export interface PdpVariantContextValue {
  activeVariant: ResolvedPdpVariant;
  variants: ResolvedPdpVariant[];
  selectVariant: (nextId: string) => void;
  category: { name: string; slug: string } | null;
  isMultiComboMode: boolean;
  setIsMultiComboMode: (multi: boolean) => void;
}

const PdpVariantContext = createContext<PdpVariantContextValue | null>(null);

export function useOptionalPdpVariant(): PdpVariantContextValue | null {
  return useContext(PdpVariantContext);
}

export function PdpVariantProvider({
  initialProductId,
  storeName,
  category,
  variants,
  children,
}: {
  initialProductId: string;
  storeName: string;
  category: { name: string; slug: string } | null;
  variants: ResolvedPdpVariant[];
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [activeId, setActiveId] = useState(initialProductId);
  const [prevInitialId, setPrevInitialId] = useState(initialProductId);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const [isMultiComboMode, setIsMultiComboMode] = useState(false);

  if (prevInitialId !== initialProductId) {
    setPrevInitialId(initialProductId);
    setActiveId(initialProductId);
    setIsMultiComboMode(false);
  }

  const variantById = useMemo(() => {
    const map = new Map<string, ResolvedPdpVariant>();
    for (const v of variants) {
      map.set(v.id, v);
    }
    return map;
  }, [variants]);

  const variantBySlug = useMemo(() => {
    const map = new Map<string, ResolvedPdpVariant>();
    for (const v of variants) {
      map.set(v.slug, v);
    }
    return map;
  }, [variants]);

  const activeVariant =
    variantById.get(activeId) ??
    variantById.get(initialProductId) ??
    variants[0]!;

  const selectVariant = useCallback(
    (nextId: string) => {
      const next = variantById.get(nextId);
      if (!next || next.id === activeVariant.id) return;

      // Cross-mode free <-> paid transitions need the full server layout swap
      if (next.isFree !== activeVariant.isFree) {
        router.push(`/store/${encodeURIComponent(next.slug)}`);
        return;
      }

      setActiveId(next.id);

      const priceLabel = next.isFree
        ? "Miễn phí"
        : `${next.effectiveBasePrice.toLocaleString("vi-VN")} ₫`;
      setLiveAnnouncement(
        `Đã chọn gói ${next.variantLabel || next.name} — ${priceLabel}`
      );

      if (typeof window !== "undefined") {
        try {
          const nextPath = `/store/${encodeURIComponent(next.slug)}`;
          if (window.location.pathname !== nextPath) {
            window.history.replaceState(
              window.history.state,
              "",
              `${nextPath}${window.location.search}${window.location.hash}`
            );
          }
        } catch {
          // Ignore browser history restrictions
        }

        if (storeName) {
          document.title = `${next.name} | ${storeName}`;
        }

        window.dispatchEvent(
          new CustomEvent(PDP_QUANTITY_CHANGE_EVENT, {
            detail: { productId: next.id, quantity: 1 },
          })
        );
      }
    },
    [variantById, activeVariant.id, activeVariant.isFree, router, storeName]
  );

  // Keep active variant synced if user uses browser Back/Forward across slugs in this group
  useEffect(() => {
    if (typeof window === "undefined" || variants.length <= 1) return;
    const handlePopState = () => {
      const match = /^\/store\/([^/?#]+)/.exec(window.location.pathname);
      if (!match?.[1]) return;
      const decoded = decodeURIComponent(match[1]);
      const hit = variantBySlug.get(decoded);
      if (hit) {
        setActiveId(hit.id);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [variants.length, variantBySlug]);

  const value = useMemo<PdpVariantContextValue>(
    () => ({
      activeVariant,
      variants,
      selectVariant,
      category,
      isMultiComboMode,
      setIsMultiComboMode,
    }),
    [activeVariant, variants, selectVariant, category, isMultiComboMode]
  );

  return (
    <PdpVariantContext.Provider value={value}>
      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="visually-hidden"
      >
        {liveAnnouncement}
      </p>
      {children}
    </PdpVariantContext.Provider>
  );
}

export function PdpReactiveHeader() {
  const ctx = useOptionalPdpVariant();
  if (!ctx) return null;
  const v = ctx.activeVariant;
  const gameServiceMeta = GAME_SERVICE_TYPE_META[v.gameServiceType];
  const isSelectedAcc = v.gameServiceType === "account";
  const isRandomAcc = v.gameServiceType === "account_random";
  const isAccProduct = isSelectedAcc || isRandomAcc;
  const isItemProduct = v.gameServiceType === "item";
  const isBoostingProduct = v.gameServiceType === "boosting";

  return (
    <div className="space-y-2 sm:space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {v.accountCode && <CopyAccountCodePill code={v.accountCode} />}
        {!v.isFree && v.gameServiceType !== "other" && (
          <span
            data-testid="pdp-game-service-badge"
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
              isBoostingProduct
                ? "border-sky-200 bg-sky-50 text-sky-700"
                : isItemProduct
                  ? "border-blue-200 bg-blue-50 text-[var(--accent-primary)]"
                  : "border-emerald-200 bg-emerald-50 text-emerald-700"
            }`}
          >
            {isBoostingProduct ? (
              <Swords className="h-3.5 w-3.5" aria-hidden="true" />
            ) : isItemProduct ? (
              <Gift className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{gameServiceMeta.label}</span>
          </span>
        )}
        {v.badgeText && v.gallery.length > 0 && (
          <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-mono text-xs font-semibold uppercase text-[var(--accent-primary)]">
            {v.badgeText}
          </span>
        )}
        {v.isDemo && (
          <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-mono text-xs font-semibold uppercase text-amber-800">
            SAMPLE / DEMO
          </span>
        )}
        {v.isFree ? (
          <span
            className={
              v.isOnSale
                ? "inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700"
                : "inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700"
            }
          >
            {v.isFreeLink ? (
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Gift className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {!v.isOnSale
              ? "Tạm ngưng"
              : v.isFreeLink
                ? "Miễn phí · Vượt link"
                : "Miễn phí · Nhận ngay"}
          </span>
        ) : v.isServiceMode ? (
          <span
            className={
              v.isAvailable
                ? "inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-700 tabular-nums"
                : "inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700"
            }
          >
            <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
            {!v.isOnSale
              ? "Ngừng nhận đơn"
              : !v.isAvailable
                ? "Tạm hết suất"
                : v.finiteStock !== null
                  ? `Giao thủ công · Còn ${v.finiteStock} suất`
                  : "Mở nhận đơn (Giao thủ công)"}
          </span>
        ) : v.isManualMode ? (
          <span
            className={
              v.isAvailable
                ? "inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-primary)] tabular-nums"
                : "inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700"
            }
          >
            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {!v.isOnSale
              ? "Ngừng kinh doanh"
              : !v.isAvailable
                ? "Tạm hết suất"
                : v.finiteStock !== null
                  ? `Giao thủ công · Còn ${v.finiteStock} suất`
                  : "Mở nhận đơn (Giao thủ công)"}
          </span>
        ) : v.isPreorderReady ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            Cho phép Đặt trước (Pre-order)
          </span>
        ) : (
          <span
            className={
              v.isAvailable
                ? "inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 tabular-nums"
                : "inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700"
            }
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            {v.isAvailable
              ? isAccProduct
                ? v.isFixedAuto
                  ? v.finiteStock !== null
                    ? `Sẵn ${v.finiteStock} acc · Giao 24/7`
                    : "Sẵn acc · Giao tự động 24/7"
                  : `Còn ${v.availableKeys} acc`
                : v.isFixedAuto
                  ? v.finiteStock !== null
                    ? `Giao tự động · Còn ${v.finiteStock} suất`
                    : "Giao tự động tức thì"
                  : `Còn hàng (${v.availableKeys} sản phẩm)`
              : v.isOnSale
                ? isSelectedAcc
                  ? "Đã bán"
                  : "Tạm hết hàng"
                : "Ngừng kinh doanh"}
          </span>
        )}
        {v.isMaintenance ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
            <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
            Đang bảo trì
          </span>
        ) : (
          v.isUpdating && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              Đang cập nhật
            </span>
          )
        )}
        {v.reviewCount > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 tabular-nums">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
            <span>{Number(v.avgRating).toFixed(1)}</span>
            <span className="text-amber-800 opacity-85">({v.reviewCount})</span>
          </span>
        )}
      </div>

      <h1 className="text-lg font-bold leading-snug tracking-tight text-slate-900 sm:text-3xl">
        {v.name}
      </h1>

      <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
        {v.shortDescription}
      </p>
    </div>
  );
}

export function PdpReactiveOperationalAlerts() {
  const ctx = useOptionalPdpVariant();
  if (!ctx) return null;
  const v = ctx.activeVariant;

  return (
    <>
      {v.isUpdating && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
            aria-hidden="true"
          />
          <span>
            Sản phẩm đang trong đợt cập nhật phiên bản mới. Thời gian bàn giao có thể chậm hơn bình thường.
          </span>
        </div>
      )}

      {v.isMaintenance && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          <Wrench
            className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
            aria-hidden="true"
          />
          <span>
            Sản phẩm đang tạm khóa thanh toán để bảo trì kỹ thuật. Nếu cần hỗ trợ khẩn, vui lòng liên hệ{" "}
            <Link href="/support" className="font-semibold underline hover:text-rose-900">
              Trung tâm hỗ trợ
            </Link>
            .
          </span>
        </div>
      )}
    </>
  );
}

export function PdpReactiveBuySwitch({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = useOptionalPdpVariant();
  if (!ctx) return <>{children}</>;
  if (ctx.isMultiComboMode) {
    return (
      <div
        data-testid="pdp-multi-combo-cta-hint"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/75 px-3.5 py-2.5 text-xs text-slate-700 dark:border-blue-500/35 dark:bg-blue-500/12 dark:text-slate-200"
      >
        <span>
          Đang ở chế độ <strong>Gộp nhiều gói</strong> — bấm <strong>Đặt combo ngay</strong> ở khung chọn gói phía trên.
        </span>
        <button
          type="button"
          onClick={() => ctx.setIsMultiComboMode(false)}
          className="shrink-0 font-semibold text-[var(--accent-primary)] hover:underline"
        >
          Về đặt 1 gói
        </button>
      </div>
    );
  }
  const v = ctx.activeVariant;
  const isSelectedAcc = v.gameServiceType === "account";

  if (v.isAvailable) {
    return <>{children}</>;
  }

  return (
    <div className="space-y-2.5">
      <button
        type="button"
        disabled
        className="flex min-h-11 w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-500"
      >
        <ShoppingBag className="h-4 w-4" aria-hidden="true" />
        <span>
          {v.isMaintenance
            ? "Đang bảo trì — Tạm khóa mua"
            : !v.isOnSale
              ? "Ngừng kinh doanh"
              : isSelectedAcc
                ? "Acc này đã bán"
                : v.isServiceMode || v.isManualMode || v.finiteStock !== null
                  ? "Tạm hết suất nhận đơn"
                  : "Tạm hết hàng"}
        </span>
      </button>

      {!v.isMaintenance && v.isOnSale && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <LifeBuoy
              className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
              aria-hidden="true"
            />
            <span>
              {isSelectedAcc
                ? "Acc mã này đã có người mua. Xem thêm các Acc tương tự đang còn kho?"
                : "Cần đặt trước hoặc hỏi lịch nạp kho tiếp theo?"}
            </span>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {isSelectedAcc && (
              <Link
                href={
                  ctx.category
                    ? `/store?category=${encodeURIComponent(ctx.category.slug)}&service=acc`
                    : "/store?service=acc"
                }
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[var(--accent-solid)] px-3.5 text-xs font-semibold text-white transition hover:brightness-110"
              >
                <span>Xem Acc tương tự</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
            <Link
              href="/support"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-[var(--accent-primary)]"
            >
              <span>Liên hệ hỗ trợ</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

export function PdpReactiveBreadcrumbName({
  fallback,
}: {
  fallback: string;
}) {
  const ctx = useOptionalPdpVariant();
  return <>{ctx?.activeVariant.name ?? fallback}</>;
}

export function PdpReactiveCopyLinkButton({
  fallbackName,
}: {
  fallbackName: string;
}) {
  const ctx = useOptionalPdpVariant();
  return (
    <CopyProductLinkButton
      productName={ctx?.activeVariant.name ?? fallbackName}
    />
  );
}

export function PdpReactiveSlaBanner() {
  const ctx = useOptionalPdpVariant();
  if (!ctx) return null;
  const v = ctx.activeVariant;
  if (!(v.isServiceMode && (v.slaLabel || v.slaHours))) return null;

  return (
    <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-800">
      <Clock className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" aria-hidden="true" />
      <span>
        {v.slaLabel ||
          `Thời gian xử lý dự kiến trong ${v.slaHours} giờ — nếu quá giờ bạn có thể hủy đơn để hoàn tiền về ví.`}
      </span>
    </div>
  );
}

export function PdpReactiveRequiredFields({
  "data-testid": testId = "pdp-required-fields-preview",
}: {
  "data-testid"?: string;
}) {
  const ctx = useOptionalPdpVariant();
  if (!ctx) return null;
  const v = ctx.activeVariant;
  if (v.serviceFields.length === 0) return null;
  const isBoostingProduct = v.gameServiceType === "boosting";

  return (
    <div
      data-testid={testId}
      className="space-y-2 rounded-xl border border-blue-200/80 bg-blue-50/50 p-3 text-xs dark:border-blue-500/30 dark:bg-blue-500/10"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <p className="font-semibold text-slate-800 dark:text-slate-100">
          Chuẩn bị sẵn {v.serviceFields.length} thông tin khi đặt:
        </p>
        {v.serviceFields.some((f) => isSensitiveServiceField(f.id, f.label)) && (
          <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:border-sky-500/35 dark:bg-[#111A2E] dark:text-sky-300">
            <Lock className="h-2.5 w-2.5" aria-hidden="true" />
            <span>Che bảo mật · Không lưu trình duyệt</span>
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {v.serviceFields.map((field) => {
          const sensitive = isSensitiveServiceField(field.id, field.label);
          return (
            <span
              key={field.id}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                sensitive
                  ? "border-sky-200 bg-sky-50/90 text-sky-800 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-200"
                  : "border-blue-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-[#161F33] dark:text-slate-200"
              }`}
            >
              {sensitive && (
                <Lock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
              )}
              <span>{field.label}</span>
              {field.required !== false && (
                <span className="text-rose-600" aria-hidden="true">
                  *
                </span>
              )}
            </span>
          );
        })}
      </div>
      {isBoostingProduct && (
        <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
          Cày thủ công 100% · Hỗ trợ gộp nhiều gói vào Giỏ hàng và điền tài khoản Roblox 1 lần duy nhất.
        </p>
      )}
    </div>
  );
}

export function PdpReactiveClarityValue({
  slot,
}: {
  slot: "delivery" | "stock" | "payment";
}) {
  const ctx = useOptionalPdpVariant();
  if (!ctx) return null;
  const v = ctx.activeVariant;
  const isBoostingProduct = v.gameServiceType === "boosting";
  const isItemProduct = v.gameServiceType === "item";
  const isAccProduct =
    v.gameServiceType === "account" || v.gameServiceType === "account_random";

  if (slot === "delivery") {
    return (
      <>
        <dd className="mt-0.5 truncate font-bold text-slate-900 sm:mt-1">
          {v.isFreeLink
            ? "Vượt link"
            : v.isFreeDirect
              ? "Nhận trực tiếp"
              : isBoostingProduct
                ? "Cày thuê"
                : isItemProduct
                  ? "Gift qua UID"
                  : isAccProduct
                    ? "Trả TK|MK < 1s"
                    : v.isServiceMode || v.isManualMode
                      ? "Xử lý thủ công"
                      : v.isPreorderReady
                        ? "Đặt trước"
                        : "Giao tự động"}
        </dd>
        <p className="mt-0.5 hidden text-[11px] text-slate-500 sm:block">
          {v.isFree
            ? "Không cần đăng nhập"
            : v.isServiceMode || v.isManualMode
              ? v.slaLabel || "Shop xử lý & gửi vào đơn"
              : "Nhận ngay trong mục Đơn hàng"}
        </p>
      </>
    );
  }

  if (slot === "stock") {
    return (
      <>
        <dd className="mt-0.5 truncate font-bold text-slate-900 tabular-nums sm:mt-1">
          {v.isMaintenance
            ? "Đang bảo trì"
            : !v.isOnSale
              ? "Tạm ngưng"
              : v.isFree
                ? "Mở miễn phí"
                : !v.isAvailable
                  ? "Tạm hết hàng"
                  : v.isServiceMode || v.isManualMode
                    ? v.finiteStock !== null
                      ? `Còn ${v.finiteStock} suất`
                      : "Đang nhận đơn"
                    : v.isPreorderReady
                      ? "Mở đặt trước"
                      : v.isFixedAuto
                        ? v.finiteStock !== null
                          ? `Còn ${v.finiteStock} suất`
                          : "Sẵn hàng"
                        : `Còn ${v.availableKeys} SP`}
        </dd>
        <p className="mt-0.5 hidden text-[11px] text-slate-500 sm:block">
          {v.soldCount > 0
            ? `Đã giao ${v.soldCount.toLocaleString("vi-VN")} lượt`
            : "Cập nhật theo kho thực tế"}
        </p>
      </>
    );
  }

  return (
    <>
      <dd className="mt-0.5 truncate font-bold text-slate-900 sm:mt-1">
        {v.isFree ? "Miễn phí" : v.explicitWarranty || "Qua số dư Ví"}
      </dd>
      <p className="mt-0.5 hidden text-[11px] text-slate-500 sm:block">
        {v.isFree
          ? "Cần hỏi thêm? Nhắn mục Hỗ trợ"
          : v.explicitWarranty
            ? "Thanh toán bằng số dư Ví"
            : "Nạp VietQR hoặc thẻ cào"}
      </p>
    </>
  );
}

export function PdpReactiveSafetyAndNotes() {
  const ctx = useOptionalPdpVariant();
  if (!ctx) return null;
  const v = ctx.activeVariant;
  const isBoostingProduct = v.gameServiceType === "boosting";
  const isItemProduct = v.gameServiceType === "item";
  const isRandomAcc = v.gameServiceType === "account_random";

  return (
    <>
      {!v.isFree && v.gameServiceType !== "other" && (
        <div
          data-testid="pdp-game-safety-callout"
          className={`rounded-xl border p-3 text-xs leading-relaxed sm:p-3.5 ${
            isBoostingProduct
              ? "border-sky-200 bg-sky-50/80 text-sky-900 dark:border-sky-500/35 dark:bg-sky-500/10 dark:text-sky-100"
              : isItemProduct
                ? "border-blue-200 bg-blue-50/80 text-slate-800 dark:border-blue-500/35 dark:bg-blue-500/10 dark:text-slate-100"
                : "border-emerald-200 bg-emerald-50/80 text-emerald-950 dark:border-emerald-500/35 dark:bg-emerald-500/10 dark:text-emerald-100"
          }`}
        >
          {isBoostingProduct ? (
            <div className="space-y-1.5">
              <p className="inline-flex items-center gap-1.5 font-bold text-sky-800 dark:text-sky-200">
                <Swords className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Lưu ý an toàn khi đặt Cày thuê</span>
              </p>
              {v.servicePrerequisite && (
                <p className="font-semibold text-slate-900 dark:text-white">
                  Điều kiện tiên quyết: {v.servicePrerequisite}
                </p>
              )}
              <ul className="list-disc space-y-0.5 pl-4 text-[11.5px] opacity-95">
                <li>
                  Nếu tài khoản bật 2FA, hãy điền thêm <strong>Mã dự phòng (Backup Code)</strong> — trường nhập được che bảo mật và không lưu tạm trên trình duyệt.
                </li>
                <li>
                  <strong>Không đăng nhập game</strong> trong lúc trạng thái đơn đang là <strong>Đang cày</strong> để tránh văng phiên và chậm tiến độ.
                </li>
              </ul>
            </div>
          ) : isItemProduct ? (
            <div className="space-y-1">
              <p className="inline-flex items-center gap-1.5 font-bold text-[var(--accent-primary)]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Chỉ cần Username / UID — KHÔNG yêu cầu mật khẩu</span>
              </p>
              {v.servicePrerequisite && (
                <p className="font-semibold text-slate-900 dark:text-white">
                  Điều kiện nhận vật phẩm: {v.servicePrerequisite}
                </p>
              )}
              <p className="text-[11.5px] opacity-90">
                Vui lòng kiểm tra thật kỹ Tên nhân vật hoặc Game ID (UID) trước khi xác nhận để tránh gửi nhầm tài khoản.
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              <p className="inline-flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-200">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {isRandomAcc
                    ? "Acc Random trả TK | MK tức thì 24/7"
                    : "Acc tự chọn trả TK | MK tự động 24/7"}
                </span>
              </p>
              <p className="text-[11.5px] opacity-95">
                Sau khi đăng nhập thành công, hãy <strong>đổi mật khẩu, gắn Email/SĐT chính chủ và bật 2FA ngay</strong> để đảm bảo an toàn tài khoản.
              </p>
            </div>
          )}
        </div>
      )}

      {(v.prePurchaseNote || v.publicDownloadUrl) && (
        <div className="space-y-2 text-xs">
          {v.prePurchaseNote && (
            <details className="group rounded-xl border border-amber-200 bg-amber-50/90 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-100">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 font-bold [&::-webkit-details-marker]:hidden">
                <span className="inline-flex items-center gap-2">
                  <AlertTriangle
                    className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                    aria-hidden="true"
                  />
                  <span>Lưu ý trước khi mua</span>
                </span>
                <span className="text-[11px] font-semibold text-amber-700 underline-offset-2 group-open:hidden dark:text-amber-300">
                  Xem chi tiết
                </span>
                <span className="hidden text-[11px] font-semibold text-amber-700 group-open:inline dark:text-amber-300">
                  Thu gọn
                </span>
              </summary>
              <p className="border-t border-amber-200/70 px-3.5 py-2.5 leading-relaxed text-amber-800 dark:border-amber-500/25 dark:text-amber-200">
                {v.prePurchaseNote}
              </p>
            </details>
          )}

          {v.publicDownloadUrl && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              {v.isExternalPublicDownload ? (
                <a
                  href={v.publicDownloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 font-semibold text-sky-700 transition hover:bg-sky-100"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tải tệp / Hướng dẫn</span>
                </a>
              ) : (
                <Link
                  href={v.publicDownloadUrl}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 font-semibold text-sky-700 transition hover:bg-sky-100"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tải tệp / Hướng dẫn</span>
                </Link>
              )}

              <Link
                href="/support"
                className="inline-flex min-h-9 items-center gap-1 text-[11px] font-semibold text-[var(--accent-primary)] hover:underline"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cần hỗ trợ?</span>
              </Link>
            </div>
          )}
        </div>
      )}
    </>
  );
}

export function PdpReactiveSpecsSection() {
  const ctx = useOptionalPdpVariant();
  if (!ctx) return null;
  const v = ctx.activeVariant;
  if (v.configuredSpecs.length === 0) return null;

  const isAccProduct =
    v.gameServiceType === "account" || v.gameServiceType === "account_random";

  return (
    <section
      id="pdp-specs-section"
      aria-labelledby="product-specs-heading"
      data-testid="product-specs-matrix"
      className="vault-card scroll-mt-32 rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6"
    >
      <div className="mb-4 flex items-center gap-2.5 border-b border-slate-200 pb-3">
        <Cpu
          className="h-5 w-5 shrink-0 text-[var(--accent-primary)]"
          aria-hidden="true"
        />
        <h2
          id="product-specs-heading"
          className="text-lg font-bold text-slate-900"
        >
          {isAccProduct
            ? "Thông số tài khoản"
            : v.gameServiceType === "item" || v.gameServiceType === "boosting"
              ? "Chi tiết gói dịch vụ"
              : "Thông số sản phẩm"}
        </h2>
      </div>

      <dl className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3">
        {v.configuredSpecs.map((spec, idx) => (
          <div
            key={`${v.id}-${spec.label}-${idx}`}
            className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs"
          >
            <dt className="text-slate-500">{spec.label}</dt>
            <dd className="mt-1 break-words font-semibold text-slate-900">
              {spec.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function PdpReactiveDescriptionBody({
  descriptionsById,
  fallback,
}: {
  descriptionsById: Record<string, React.ReactNode>;
  fallback: React.ReactNode;
}) {
  const ctx = useOptionalPdpVariant();
  if (!ctx) return <>{fallback}</>;
  return <>{descriptionsById[ctx.activeVariant.id] ?? fallback}</>;
}

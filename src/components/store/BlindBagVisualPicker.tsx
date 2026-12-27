"use client";

import {
  ArrowRight,
  Gift,
  KeyRound,
  RotateCcw,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { dispatchToast } from "@/components/shared/ToastProvider";
import type { RandomAccSlug } from "@/lib/game/blind-bag";
import { addToCart } from "@/lib/store/cart";
import type { ProductPublic } from "@/lib/supabase/types";
import { parseServiceFields, parseVolumeTiers } from "@/lib/utils/credential-format";
import {
  getRemainingStockLimit,
  isFixedAutoProduct,
  parseProductSpecs,
} from "@/lib/utils/product-media";

interface TierMeta {
  slug: RandomAccSlug;
  shortName: string;
  fallbackPrice: number;
  tagline: string;
  badge: string;
  accentBorder: string;
  bagGradient: string;
  demoPool: readonly { title: string; rarity: "common" | "rare" | "epic" | "mythic" }[];
}

const TIER_METAS: readonly TierMeta[] = [
  {
    slug: "bf-acc-random-mini-9k",
    shortName: "Túi Mini 9K",
    fallbackPrice: 9_000,
    tagline: "Khởi đầu nhanh · Trải nghiệm Blox Fruits giá học sinh",
    badge: "9K",
    accentBorder: "border-sky-300 bg-sky-50/75 text-sky-800 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200",
    bagGradient: "from-sky-500 to-blue-600",
    demoPool: [
      { title: "Acc Sea 2 · Lv 1.150 + 4M Beli + Trái Light", rarity: "common" },
      { title: "Acc Sea 2 · Lv 1.480 + 8M Beli + Trái Buddha", rarity: "rare" },
      { title: "Acc Sea 3 · Lv 2.200 + 15M Beli + Trái Portal", rarity: "epic" },
      { title: "Acc Max Lv 2.800 + Godhuman + Trái Dough Rương", rarity: "mythic" },
      { title: "Acc Sea 2 · Lv 950 + 3M Beli + Trái Magma", rarity: "common" },
      { title: "Acc Sea 3 · Lv 1.850 + 10K Frag + Trái Rumble", rarity: "rare" },
      { title: "Acc Sea 3 · Lv 2.400 + Yama + 12M Beli", rarity: "epic" },
      { title: "Acc Sea 2 · Lv 1.320 + 6M Beli + Trái Ice V2", rarity: "common" },
    ],
  },
  {
    slug: "bf-acc-random-pro-29k",
    shortName: "Túi Pro 29K",
    fallbackPrice: 29_000,
    tagline: "Cân bằng nhất · Tỷ lệ cao Sea 3, Võ V2 & Trái hiếm",
    badge: "29K · HOT",
    accentBorder: "border-blue-300 bg-blue-50/80 text-blue-800 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-200",
    bagGradient: "from-[#1447E6] to-indigo-600",
    demoPool: [
      { title: "Acc Max Lv 2.800 + Godhuman + 25M Beli", rarity: "rare" },
      { title: "Acc Max Lv 2.800 + Godhuman + CDK + Trái Dough", rarity: "epic" },
      { title: "Acc Sea 3 · Lv 2.550 + 35K Frag + Trái Buddha + Portal", rarity: "rare" },
      { title: "Acc Max Lv 2.800 + V4 1 Gear + Trái Yeti Rương", rarity: "mythic" },
      { title: "Acc Max Lv 2.800 + Soul Guitar + 40M Beli", rarity: "epic" },
      { title: "Acc Sea 3 · Lv 2.300 + Electric Claw + Trái T-Rex", rarity: "rare" },
      { title: "Acc Max Lv 2.800 + Godhuman + Trái Spirit & Venom", rarity: "epic" },
      { title: "Acc Max Lv 2.800 + Sanguine Art + Trái Kitsune Rương", rarity: "mythic" },
    ],
  },
  {
    slug: "bf-acc-random-ultra-49k",
    shortName: "Túi Ultra 49K",
    fallbackPrice: 49_000,
    tagline: "Phân khúc VIP · Săn Max Lv, CDK, Tộc V4 & Mythical",
    badge: "49K · VIP",
    accentBorder: "border-amber-300 bg-amber-50/80 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200",
    bagGradient: "from-amber-500 to-orange-600",
    demoPool: [
      { title: "Acc Max Lv 2.800 + Godhuman + CDK + Soul Guitar", rarity: "epic" },
      { title: "Acc Max Lv 2.800 + Tộc Shark V4 Full Gear + 60M Beli", rarity: "mythic" },
      { title: "Acc Max Lv 2.800 + CDK + Trái Kitsune + Dough Rương", rarity: "mythic" },
      { title: "Acc Max Lv 2.800 + Sanguine Art + Tộc Cyborg V4", rarity: "epic" },
      { title: "Acc Max Lv 2.800 + Godhuman + Trái Yeti + Gas", rarity: "epic" },
      { title: "Acc Max Lv 2.800 + 80M Beli + 50K Frag + CDK", rarity: "rare" },
      { title: "Acc Max Lv 2.800 + Gamepass 2x Money + V4 Full Gear", rarity: "mythic" },
      { title: "Acc Max Lv 2.800 + Godhuman + TTK + Trái Leopard", rarity: "epic" },
    ],
  },
] as const;

const DEFAULT_TIER_META: TierMeta = TIER_METAS[1]!;

function resolveTierMeta(slug: string): TierMeta {
  return TIER_METAS.find((t) => t.slug === slug) ?? DEFAULT_TIER_META;
}

export interface BlindBagVisualPickerProps {
  products: ProductPublic[];
  initialSlug?: string;
  compact?: boolean;
}

export function BlindBagVisualPicker({
  products,
  initialSlug,
  compact = false,
}: BlindBagVisualPickerProps) {
  const router = useRouter();
  const initialTier =
    TIER_METAS.find((t) => t.slug === initialSlug)?.slug ??
    "bf-acc-random-pro-29k";
  const [selectedSlug, setSelectedSlug] =
    useState<RandomAccSlug>(initialTier);
  const [demoMode, setDemoMode] = useState(true);
  const [selectedBagIdx, setSelectedBagIdx] = useState<number | null>(null);
  const [revealedDemoBags, setRevealedDemoBags] = useState<
    Record<number, { title: string; rarity: string }>
  >({});
  const [shuffleSeed, setShuffleSeed] = useState(0);

  const productsBySlug = useMemo(
    () => new Map(products.map((p) => [p.slug, p])),
    [products]
  );

  const activeTier = resolveTierMeta(selectedSlug);
  const activeProduct = productsBySlug.get(activeTier.slug) ?? null;
  const livePrice = activeProduct?.effective_price ?? activeProduct?.price ?? activeTier.fallbackPrice;
  const liveStock = activeProduct
    ? (getRemainingStockLimit(activeProduct) ?? activeProduct.available_keys)
    : 0;
  const canPurchaseNow = Boolean(
    activeProduct &&
      activeProduct.is_on_sale !== false &&
      (liveStock > 0 || activeProduct.allow_preorder)
  );

  const handleBagClick = (bagIdx: number) => {
    setSelectedBagIdx(bagIdx);
    if (demoMode) {
      const pool = activeTier.demoPool;
      const pick = pool[(bagIdx + shuffleSeed * 3) % pool.length];
      if (!pick) return;
      setRevealedDemoBags((prev) => ({
        ...prev,
        [bagIdx]: { title: pick.title, rarity: pick.rarity },
      }));
    }
  };

  const handleResetDemo = () => {
    setRevealedDemoBags({});
    setSelectedBagIdx(null);
    setShuffleSeed((s) => s + 1);
  };

  const handleBuySelectedTier = (goToCart: boolean) => {
    if (!activeProduct) {
      router.push(`/store/${encodeURIComponent(activeTier.slug)}`);
      return;
    }
    const fixedAuto = isFixedAutoProduct(activeProduct);
    const finite = getRemainingStockLimit(activeProduct);
    const specs = parseProductSpecs(activeProduct.product_specs);
    const res = addToCart({
      productId: activeProduct.id,
      slug: activeProduct.slug,
      name: activeProduct.name,
      thumbnailUrl: activeProduct.thumbnail_url,
      productMode: "paid_auto",
      unitPrice: activeProduct.price,
      flashSalePrice: activeProduct.flash_sale_price,
      flashSaleEndsAt: activeProduct.flash_sale_ends_at,
      volumeTiers: parseVolumeTiers(activeProduct.volume_tiers),
      serviceFields: parseServiceFields(activeProduct.service_fields),
      slaHours: activeProduct.sla_hours,
      slaLabel: activeProduct.sla_label ?? "",
      allowPreorder: !fixedAuto && Boolean(activeProduct.allow_preorder),
      availableKeys: finite !== null ? finite : activeProduct.available_keys,
      autoDeliveryKind: fixedAuto ? "fixed" : "key_pool",
      hasFiniteStock: finite !== null,
      gameServiceType: "account_random",
      accountCode: specs.account_code ?? null,
      variantLabel: activeProduct.variant_label?.trim() || null,
      servicePrerequisite: specs.service_prerequisite ?? null,
      quantity: 1,
    });
    if (res.ok) {
      dispatchToast({
        title: `Đã chọn ${activeTier.shortName}${selectedBagIdx !== null ? ` (Túi #${selectedBagIdx + 1})` : ""} vào giỏ!`,
        tone: "success",
      });
      if (goToCart) {
        router.push("/cart");
      }
    } else {
      dispatchToast({
        title: res.error || "Không thể thêm vào giỏ lúc này.",
        tone: "error",
      });
    }
  };

  return (
    <section
      data-testid="blind-bag-visual-picker"
      aria-label="Xé Túi Mù Random Acc Blox Fruits"
      className="vault-card space-y-4 rounded-2xl bg-[var(--bg-secondary)] p-4 sm:p-6"
    >
      {/* Header + Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-xs">
            <Gift className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white sm:text-lg">
              Xé Túi Mù 8 Túi · Random Acc Blox Fruits
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Thử xé demo miễn phí hoặc mua thật nhận TK | MK tự động 24/7
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-[#272D3D] dark:bg-[#0D1321]">
          <button
            type="button"
            data-testid="blind-bag-mode-demo"
            aria-pressed={demoMode}
            onClick={() => setDemoMode(true)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              demoMode
                ? "bg-[var(--accent-solid)] text-white shadow-2xs"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
            }`}
          >
            Thử xé demo
          </button>
          <button
            type="button"
            data-testid="blind-bag-mode-real"
            aria-pressed={!demoMode}
            onClick={() => setDemoMode(false)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              !demoMode
                ? "bg-emerald-600 text-white shadow-2xs"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
            }`}
          >
            Chọn túi thật
          </button>
        </div>
      </div>

      {/* 3 Tier Selector Cards */}
      {!compact && (
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {TIER_METAS.map((tier) => {
            const active = tier.slug === selectedSlug;
            const prod = productsBySlug.get(tier.slug);
            const price = prod?.effective_price ?? prod?.price ?? tier.fallbackPrice;
            const stock = prod
              ? (getRemainingStockLimit(prod) ?? prod.available_keys)
              : 0;
            return (
              <button
                key={tier.slug}
                type="button"
                data-testid={`blind-bag-tier-${tier.slug}`}
                aria-pressed={active}
                onClick={() => {
                  setSelectedSlug(tier.slug);
                  setRevealedDemoBags({});
                  setSelectedBagIdx(null);
                }}
                className={`flex flex-col justify-between gap-1 rounded-xl border p-2.5 text-left transition active:scale-[0.98] sm:p-3.5 ${
                  active
                    ? "border-[var(--accent-primary)] bg-blue-50/75 ring-2 ring-[#1447E6]/25 dark:border-blue-400 dark:bg-blue-500/15"
                    : "border-slate-200 bg-white hover:border-[#1447E6]/45 dark:border-[#272D3D] dark:bg-[#111622]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span
                    className={`rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] font-bold ${tier.accentBorder}`}
                  >
                    {tier.badge}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                    {stock > 0 ? `Còn ${stock}` : "Đặt nhanh"}
                  </span>
                </div>
                <p className="mt-1 text-xs font-bold text-slate-900 dark:text-white sm:text-sm">
                  {tier.shortName}
                </p>
                <p className="font-mono text-xs font-extrabold text-[var(--accent-primary)] tabular-nums dark:text-sky-300 sm:text-base">
                  {price.toLocaleString("vi-VN")} ₫
                </p>
              </button>
            );
          })}
        </div>
      )}

      {/* Mode Banner */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
          demoMode
            ? "border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200"
            : "border-emerald-200 bg-emerald-50/80 text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200"
        }`}
      >
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {demoMode
              ? "Chế độ Thử xé Demo (Miễn phí · Không trừ tiền) — bấm vào bất kỳ túi #1–#8 bên dưới để xem thử!"
              : `Chế độ Mua Thật (${activeTier.shortName} · ${livePrice.toLocaleString("vi-VN")} ₫) — chọn 1 túi yêu thích rồi bấm Xé Túi Thật!`}
          </span>
        </span>
        {demoMode && Object.keys(revealedDemoBags).length > 0 && (
          <button
            type="button"
            onClick={handleResetDemo}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-[#0D1321] dark:text-amber-200"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Xáo lại 8 túi</span>
          </button>
        )}
      </div>

      {/* 8 Interactive Blind Bags Grid */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        {Array.from({ length: 8 }, (_, idx) => {
          const isPicked = selectedBagIdx === idx;
          const demoResult = demoMode ? revealedDemoBags[idx] : undefined;
          const rarityTone =
            demoResult?.rarity === "mythic"
              ? "border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-400/60 dark:bg-amber-500/20 dark:text-amber-100"
              : demoResult?.rarity === "epic"
                ? "border-purple-300 bg-purple-50 text-purple-900 dark:border-purple-500/50 dark:bg-purple-500/20 dark:text-purple-100"
                : "border-blue-200 bg-blue-50/70 text-slate-800 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-slate-100";

          return (
            <button
              key={idx}
              type="button"
              data-testid={`blind-bag-slot-${idx + 1}`}
              onClick={() => handleBagClick(idx)}
              className={`group relative flex min-h-28 flex-col items-center justify-center gap-1.5 rounded-2xl border p-3 text-center transition-[transform,border-color,background-color] duration-200 hover:-translate-y-0.5 active:scale-[0.97] motion-reduce:hover:translate-y-0 ${
                demoResult
                  ? rarityTone
                  : isPicked
                    ? "border-emerald-500 bg-emerald-50/80 ring-2 ring-emerald-500/25 dark:border-emerald-400 dark:bg-emerald-500/15"
                    : "border-slate-200 bg-slate-50/70 hover:border-[var(--accent-primary)] hover:bg-white dark:border-[#272D3D] dark:bg-[#111622] dark:hover:border-blue-400"
              }`}
            >
              {demoResult ? (
                <>
                  <span className="rounded-full bg-slate-900/10 px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase dark:bg-white/10">
                    DEMO · TÚI #{idx + 1}
                  </span>
                  <p className="text-[11px] font-bold leading-snug">
                    {demoResult.title}
                  </p>
                </>
              ) : (
                <>
                  <span
                    className={`flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-xs transition-transform duration-200 group-hover:scale-105 ${activeTier.bagGradient}`}
                  >
                    <Gift className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                    Túi Mù #{idx + 1}
                  </span>
                  <span className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                    {demoMode
                      ? "Bấm để xé thử"
                      : isPicked
                        ? "Đã chọn ✓"
                        : "Bấm chọn túi này"}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>

      {/* Purchase CTA Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 pt-3.5 dark:border-[#272D3D]">
        <div className="space-y-0.5">
          <p className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
            <KeyRound className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            <span>
              {activeTier.shortName} ·{" "}
              <span className="font-mono text-[var(--accent-primary)] tabular-nums dark:text-sky-300">
                {livePrice.toLocaleString("vi-VN")} ₫
              </span>
            </span>
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {activeTier.tagline}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/store/${encodeURIComponent(activeTier.slug)}`}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-200"
          >
            <span>Xem chi tiết</span>
          </Link>
          <button
            type="button"
            data-testid="blind-bag-buy-real-btn"
            disabled={!canPurchaseNow && Boolean(activeProduct)}
            onClick={() => handleBuySelectedTier(true)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-4 text-xs font-bold text-white shadow-sm transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {activeProduct ? (
              <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {activeProduct && !canPurchaseNow
                ? "Đang nhập thêm kho"
                : "Xé Túi Thật · Nhận ngay"}
            </span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Transparent Warranty Disclosure */}
      <div className="flex items-start gap-2 rounded-xl border border-slate-200/80 bg-slate-50/75 px-3 py-2 text-[11px] text-slate-600 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-300">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
        <span>
          Trả <strong>TK | MK tự động 24/7</strong> ngay tại mục Đơn hàng. Hãy{" "}
          <strong>quay video liền mạch từ lúc mở acc</strong> và đổi mật khẩu + bật 2FA ngay sau khi đăng nhập thành công.
        </span>
      </div>
    </section>
  );
}

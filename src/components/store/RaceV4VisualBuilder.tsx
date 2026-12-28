"use client";

import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Flame,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Swords,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { dispatchToast } from "@/components/shared/ToastProvider";
import { useOptionalPdpVariant } from "@/components/store/PdpVariantContext";
import {
  BLOX_FRUITS_RACES,
  getRaceOptionMeta,
  resolveRaceV4Build,
  type GearTargetChoice,
  type RaceId,
  type RaceV4BuilderSelection,
} from "@/lib/game/race-v4-builder";
import { addToCart } from "@/lib/store/cart";
import type { ProductPublic } from "@/lib/supabase/types";
import { parseServiceFields, parseVolumeTiers } from "@/lib/utils/credential-format";
import {
  getRemainingStockLimit,
  isFixedAutoProduct,
  parseProductSpecs,
} from "@/lib/utils/product-media";

export interface RaceV4VisualBuilderProps {
  products: ProductPublic[];
  initialRace?: RaceId;
  initialGearTarget?: GearTargetChoice;
  initialNeedGatCan?: boolean;
  initialNeedV1ToV3?: boolean;
  embeddedInPdp?: boolean;
}

const GEAR_CHOICES: readonly {
  id: GearTargetChoice;
  label: string;
  subLabel: string;
  filledSlots: number;
}[] = [
  { id: "none", label: "Không up Gear", subLabel: "Chỉ lấy V1–V3 / Gạt cần", filledSlots: 0 },
  { id: "1_gear", label: "Up 1 Gear", subLabel: "Mở form V4 cơ bản", filledSlots: 1 },
  { id: "2_gear", label: "Up 2 Gear", subLabel: "Mở 2 kỹ năng thức tỉnh", filledSlots: 2 },
  { id: "full_5", label: "Full 5 Gear", subLabel: "Tối đa sức mạnh V4", filledSlots: 5 },
] as const;

export function RaceV4VisualBuilder({
  products,
  initialRace = "shark",
  initialGearTarget = "full_5",
  initialNeedGatCan = true,
  initialNeedV1ToV3 = false,
  embeddedInPdp = false,
}: RaceV4VisualBuilderProps) {
  const router = useRouter();
  const pdpCtx = useOptionalPdpVariant();
  const [raceId, setRaceId] = useState<RaceId>(initialRace);
  const [needV1ToV3, setNeedV1ToV3] = useState(initialNeedV1ToV3);
  const [needGatCan, setNeedGatCan] = useState(initialNeedGatCan);
  const [needDojo8Belts, setNeedDojo8Belts] = useState(false);
  const [needDragonWeapons, setNeedDragonWeapons] = useState(false);
  const [dracoAllInOne, setDracoAllInOne] = useState(false);
  const [gearTarget, setGearTarget] = useState<GearTargetChoice>(initialGearTarget);
  const [addedFeedback, setAddedFeedback] = useState<string | null>(null);

  const productsBySlug = useMemo(
    () => new Map(products.map((p) => [p.slug, p])),
    [products]
  );

  const syncSelectionToPdp = (next: Partial<RaceV4BuilderSelection>) => {
    if (!embeddedInPdp || !pdpCtx) return;
    const merged: RaceV4BuilderSelection = {
      raceId: next.raceId ?? raceId,
      needV1ToV3: next.needV1ToV3 ?? needV1ToV3,
      needGatCan: next.needGatCan ?? needGatCan,
      needDojo8Belts: next.needDojo8Belts ?? needDojo8Belts,
      needDragonWeapons: next.needDragonWeapons ?? needDragonWeapons,
      dracoAllInOne: next.dracoAllInOne ?? dracoAllInOne,
      gearTarget: next.gearTarget ?? gearTarget,
    };
    const resolved = resolveRaceV4Build(merged, productsBySlug);
    if (resolved.items.length === 1) {
      const targetSlug = resolved.items[0]?.slug;
      const matched = pdpCtx.variants.find((v) => v.slug === targetSlug);
      if (matched) {
        pdpCtx.selectVariant(matched.id);
      }
    }
  };

  const selectedRace = useMemo(() => getRaceOptionMeta(raceId), [raceId]);

  const build = useMemo(
    () =>
      resolveRaceV4Build(
        {
          raceId,
          needV1ToV3,
          needGatCan,
          needDojo8Belts,
          needDragonWeapons,
          dracoAllInOne,
          gearTarget,
        },
        productsBySlug
      ),
    [
      raceId,
      needV1ToV3,
      needGatCan,
      needDojo8Belts,
      needDragonWeapons,
      dracoAllInOne,
      gearTarget,
      productsBySlug,
    ]
  );

  const activeGearSlots =
    GEAR_CHOICES.find((g) => g.id === gearTarget)?.filledSlots ?? 5;
  const filledGears =
    selectedRace.tier === "draco" && dracoAllInOne ? 5 : activeGearSlots;

  const pushItemsToCart = (goToCart: boolean) => {
    const validProducts = build.items
      .map((item) => item.product)
      .filter((p): p is ProductPublic => Boolean(p));

    if (validProducts.length === 0) {
      const firstSlug = build.items[0]?.slug;
      if (firstSlug) {
        router.push(`/store/${encodeURIComponent(firstSlug)}`);
        return;
      }
      dispatchToast({
        title: "Chưa chọn gói cày",
        description:
          "Vui lòng chọn ít nhất 1 hạng mục hoặc mở trực tiếp trang dịch vụ tương ứng.",
        tone: "info",
      });
      return;
    }

    let addedCount = 0;
    for (const prod of validProducts) {
      const finite = getRemainingStockLimit(prod);
      const fixedAuto = isFixedAutoProduct(prod);
      const specs = parseProductSpecs(prod.product_specs);
      const res = addToCart({
        productId: prod.id,
        slug: prod.slug,
        name: prod.name,
        thumbnailUrl: prod.thumbnail_url,
        productMode:
          prod.product_mode === "paid_manual"
            ? "paid_manual"
            : prod.product_mode === "service"
              ? "service"
              : "paid_auto",
        unitPrice: prod.price,
        flashSalePrice: prod.flash_sale_price,
        flashSaleEndsAt: prod.flash_sale_ends_at,
        volumeTiers: parseVolumeTiers(prod.volume_tiers),
        serviceFields: parseServiceFields(prod.service_fields),
        slaHours: prod.sla_hours,
        slaLabel: prod.sla_label ?? "",
        allowPreorder: !fixedAuto && Boolean(prod.allow_preorder),
        availableKeys: finite !== null ? finite : prod.available_keys,
        autoDeliveryKind: fixedAuto ? "fixed" : "key_pool",
        hasFiniteStock: finite !== null,
        gameServiceType: "boosting",
        accountCode: specs.account_code ?? null,
        variantLabel: prod.variant_label?.trim() || null,
        servicePrerequisite: specs.service_prerequisite ?? null,
        quantity: 1,
      });
      if (res.ok) addedCount += 1;
    }

    if (addedCount > 0) {
      const msg = `Đã thêm ${addedCount} gói (${selectedRace.vnName}) vào giỏ hàng!`;
      setAddedFeedback(msg);
      dispatchToast({
        title: msg,
        tone: "success",
        actionLabel: goToCart ? undefined : "Xem giỏ",
        actionHref: goToCart ? undefined : "/cart",
      });
      if (goToCart) {
        router.push("/cart");
      }
    }
  };

  return (
    <div
      data-testid="race-v4-visual-builder"
      className="grid gap-4 lg:grid-cols-12 lg:gap-6"
    >
      {/* Left Interactive Configurator (8 cols) */}
      <div className="space-y-4 lg:col-span-8">
        {/* Step 1: Visual Race Cards */}
        <section className="vault-card rounded-2xl bg-[var(--bg-secondary)] p-4 sm:p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-bold uppercase tracking-wider text-[var(--accent-primary)]">
                Bước 1 · Chọn Tộc
              </span>
              <h2 className="text-base font-bold text-slate-900 dark:text-white sm:text-lg">
                Chọn Tộc cần nâng cấp V4
              </h2>
            </div>
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-300">
              7 Tộc Blox Fruits
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Chọn tộc Blox Fruits"
            className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4"
          >
            {BLOX_FRUITS_RACES.map((race) => {
              const active = race.id === raceId;
              return (
                <button
                  key={race.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`race-card-${race.id}`}
                  onClick={() => {
                    const nextDracoAllInOne =
                      race.tier !== "draco" ? false : dracoAllInOne;
                    setRaceId(race.id);
                    setAddedFeedback(null);
                    if (race.tier !== "draco") {
                      setDracoAllInOne(false);
                    }
                    syncSelectionToPdp({
                      raceId: race.id,
                      dracoAllInOne: nextDracoAllInOne,
                    });
                  }}
                  className={`group relative flex flex-col justify-between gap-2 rounded-xl border p-3 text-left transition active:scale-[0.98] ${
                    active
                      ? "border-[var(--accent-primary)] bg-blue-50/75 ring-2 ring-[#1447E6]/25 dark:border-blue-400 dark:bg-blue-500/15"
                      : "border-slate-200 bg-white hover:border-[#1447E6]/45 dark:border-[#272D3D] dark:bg-[#111622]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg text-xs font-extrabold text-white shadow-2xs ${race.badgeBgClass}`}
                    >
                      {race.name.slice(0, 2).toUpperCase()}
                    </span>
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] transition ${
                        active
                          ? "border-[var(--accent-primary)] bg-[var(--accent-solid)] text-white"
                          : "border-slate-300 bg-transparent text-transparent dark:border-slate-600"
                      }`}
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                    </span>
                  </div>

                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white sm:text-sm">
                      {race.name}
                    </p>
                    <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      {race.vnName}
                    </p>
                    <span
                      className={`mt-1.5 inline-block rounded-md border px-1.5 py-0.5 text-[9.5px] font-semibold ${race.accentClass}`}
                    >
                      {race.tierLabel}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <p className="mt-3 rounded-xl border border-slate-200/80 bg-slate-50/75 px-3 py-2 text-xs text-slate-600 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-300">
            <strong className="text-slate-900 dark:text-white">
              {selectedRace.name} ({selectedRace.vnName}):
            </strong>{" "}
            {selectedRace.passiveHint}
          </p>
        </section>

        {/* Step 2: Visual 5-Gear Track & Prerequisites */}
        <section className="vault-card rounded-2xl bg-[var(--bg-secondary)] p-4 sm:p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-bold uppercase tracking-wider text-[var(--accent-primary)]">
                Bước 2 · Chọn Giai Đoạn &amp; Số Gear V4
              </span>
              <h2 className="text-base font-bold text-slate-900 dark:text-white sm:text-lg">
                Thanh trực quan 5 Gear thức tỉnh
              </h2>
            </div>
            <span className="font-mono text-xs font-bold text-[var(--accent-primary)] tabular-nums">
              {filledGears} / 5 Gear
            </span>
          </div>

          {/* Visual 5-slot Gear Bar */}
          <div
            data-testid="race-v4-gear-track"
            className="mb-4 rounded-xl border border-slate-200/90 bg-slate-50/80 p-3 dark:border-[#272D3D] dark:bg-[#0D1321]"
          >
            <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5">
              {[1, 2, 3, 4, 5].map((gearNum) => {
                const isLit = gearNum <= filledGears;
                const handleClickSlot = () => {
                  const nextDraco =
                    selectedRace.tier === "draco" ? false : dracoAllInOne;
                  const nextGear: GearTargetChoice =
                    gearNum === 1 ? "1_gear" : gearNum === 2 ? "2_gear" : "full_5";
                  if (selectedRace.tier === "draco") setDracoAllInOne(false);
                  setGearTarget(nextGear);
                  syncSelectionToPdp({
                    dracoAllInOne: nextDraco,
                    gearTarget: nextGear,
                  });
                };
                return (
                  <button
                    key={gearNum}
                    type="button"
                    onClick={handleClickSlot}
                    aria-label={`Chọn mức Gear ${gearNum}`}
                    className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2.5 transition active:scale-[0.97] ${
                      isLit
                        ? "border-[var(--accent-primary)] bg-[var(--accent-solid)] text-white shadow-xs"
                        : "border-slate-200 bg-white text-slate-500 hover:border-[#1447E6]/50 hover:text-slate-900 dark:border-[#272D3D] dark:bg-[#161B26] dark:text-slate-400"
                    }`}
                  >
                    <span className="font-mono text-[10px] font-bold opacity-85">
                      GEAR
                    </span>
                    <span className="font-mono text-base font-extrabold leading-none tabular-nums sm:text-lg">
                      {gearNum}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {GEAR_CHOICES.map((choice) => {
                const active =
                  !(selectedRace.tier === "draco" && dracoAllInOne) &&
                  gearTarget === choice.id;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    data-testid={`gear-choice-${choice.id}`}
                    aria-pressed={active}
                    onClick={() => {
                      const nextDraco =
                        selectedRace.tier === "draco" ? false : dracoAllInOne;
                      if (selectedRace.tier === "draco") setDracoAllInOne(false);
                      setGearTarget(choice.id);
                      setAddedFeedback(null);
                      syncSelectionToPdp({
                        dracoAllInOne: nextDraco,
                        gearTarget: choice.id,
                      });
                    }}
                    className={`rounded-xl border px-2.5 py-2 text-left transition active:scale-[0.98] ${
                      active
                        ? "border-[var(--accent-primary)] bg-blue-50 text-[var(--accent-primary)] dark:bg-blue-500/20 dark:text-sky-200"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-[#272D3D] dark:bg-[#161B26] dark:text-slate-200"
                    }`}
                  >
                    <p className="text-xs font-bold">{choice.label}</p>
                    <p className="mt-0.5 text-[10px] opacity-80">
                      {choice.subLabel}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Prerequisite Toggles */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Chọn thêm điều kiện tài khoản bạn chưa làm:
            </p>

            {selectedRace.tier === "draco" ? (
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-orange-300 bg-orange-50/75 p-3 text-xs transition hover:border-orange-400 dark:border-orange-500/40 dark:bg-orange-500/15 sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={dracoAllInOne}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setDracoAllInOne(next);
                      if (next) {
                        setNeedDojo8Belts(true);
                        setNeedV1ToV3(true);
                        setNeedDragonWeapons(true);
                        setGearTarget("full_5");
                      }
                      syncSelectionToPdp({
                        dracoAllInOne: next,
                        ...(next
                          ? {
                              needDojo8Belts: true,
                              needV1ToV3: true,
                              needDragonWeapons: true,
                              gearTarget: "full_5" as const,
                            }
                          : {}),
                      });
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-orange-600"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 font-bold text-orange-900 dark:text-orange-200">
                      <span>Trọn gói Draco Full A–Z (8 Đai + V1–V3 + Kiếm &amp; Súng Rồng + Full 5 Gear)</span>
                      <span className="inline-flex items-center gap-0.5 rounded bg-orange-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                        <Flame className="h-3 w-3" aria-hidden="true" />
                        Tiết kiệm 85K
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-orange-800/85 dark:text-orange-200/80">
                      Chỉ 385.000 ₫ thay vì đặt lẻ 470.000 ₫.
                    </p>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3 text-xs transition hover:border-[var(--accent-primary)]/45 dark:border-[#272D3D] dark:bg-[#111622]">
                  <input
                    type="checkbox"
                    checked={needDojo8Belts}
                    onChange={(e) => {
                      setDracoAllInOne(false);
                      setNeedDojo8Belts(e.target.checked);
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--accent-primary)]"
                  />
                  <span>
                    <strong className="block text-slate-900 dark:text-white">
                      Chưa đủ 8 Đai Dojo (+120K)
                    </strong>
                    <span className="text-[11px] text-slate-500">
                      Cày trọn bộ 8 đai từ Trắng đến Đen
                    </span>
                  </span>
                </label>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3 text-xs transition hover:border-[var(--accent-primary)]/45 dark:border-[#272D3D] dark:bg-[#111622]">
                  <input
                    type="checkbox"
                    checked={needV1ToV3}
                    onChange={(e) => {
                      setDracoAllInOne(false);
                      setNeedV1ToV3(e.target.checked);
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--accent-primary)]"
                  />
                  <span>
                    <strong className="block text-slate-900 dark:text-white">
                      Chưa có Draco V1→V3 (+75K)
                    </strong>
                    <span className="text-[11px] text-slate-500">
                      Gói gộp mở khóa &amp; nâng lên Draco V3
                    </span>
                  </span>
                </label>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3 text-xs transition hover:border-[var(--accent-primary)]/45 dark:border-[#272D3D] dark:bg-[#111622] sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={needDragonWeapons}
                    onChange={(e) => {
                      setDracoAllInOne(false);
                      setNeedDragonWeapons(e.target.checked);
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--accent-primary)]"
                  />
                  <span>
                    <strong className="block text-slate-900 dark:text-white">
                      Thêm Combo Kiếm Rồng + Súng Rồng (+115K)
                    </strong>
                    <span className="text-[11px] text-slate-500">
                      Dragonheart + Dragonstorm cần thiết để mở thử thách Draco V4
                    </span>
                  </span>
                </label>
              </div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3 text-xs transition hover:border-[var(--accent-primary)]/45 dark:border-[#272D3D] dark:bg-[#111622]">
                  <input
                    type="checkbox"
                    data-testid="toggle-need-v1-v3"
                    checked={needV1ToV3}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setNeedV1ToV3(next);
                      syncSelectionToPdp({ needV1ToV3: next });
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--accent-primary)]"
                  />
                  <span>
                    <strong className="block text-slate-900 dark:text-white">
                      {selectedRace.tier === "special"
                        ? `Chưa có ${selectedRace.name} V1→V3 (+105K)`
                        : `Chưa lên ${selectedRace.vnName} V1→V3 (+50K)`}
                    </strong>
                    <span className="text-[11px] text-slate-500">
                      {selectedRace.tier === "special"
                        ? "Lấy tộc đặc biệt và nâng trọn lên V3"
                        : "Hoàn thành chuỗi nhiệm vụ V2 + V3"}
                    </span>
                  </span>
                </label>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3 text-xs transition hover:border-[var(--accent-primary)]/45 dark:border-[#272D3D] dark:bg-[#111622]">
                  <input
                    type="checkbox"
                    data-testid="toggle-need-gat-can"
                    checked={needGatCan}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setNeedGatCan(next);
                      syncSelectionToPdp({ needGatCan: next });
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--accent-primary)]"
                  />
                  <span>
                    <strong className="block text-slate-900 dark:text-white">
                      Chưa Gạt Cần V4 (+50K · Gộp Full V4 giảm 20K)
                    </strong>
                    <span className="text-[11px] text-slate-500">
                      Tự động áp Combo Gạt Cần + Full V4 chỉ 170K
                    </span>
                  </span>
                </label>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Right Sticky Summary Panel (4 cols) */}
      <aside className="lg:col-span-4">
        <div className="vault-card sticky top-20 space-y-4 rounded-2xl bg-[var(--bg-secondary)] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 pb-3 dark:border-[#272D3D]">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[var(--accent-primary)] dark:bg-blue-500/15 dark:text-sky-300">
                <Swords className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Cấu hình {selectedRace.name}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {selectedRace.vnName} · {filledGears}/5 Gear
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-slate-700 dark:bg-[#0D1321] dark:text-slate-300">
              <Clock className="h-3 w-3" aria-hidden="true" />
              <span>{build.estimatedSla}</span>
            </span>
          </div>

          {build.comboAppliedLabel && build.savingsVnd > 0 && (
            <div
              data-testid="race-v4-combo-savings"
              className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200"
            >
              <Sparkles className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>
                {build.comboAppliedLabel} · Tiết kiệm{" "}
                <strong className="font-mono tabular-nums">
                  {build.savingsVnd.toLocaleString("vi-VN")} ₫
                </strong>
              </span>
            </div>
          )}

          {build.items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 px-3 py-5 text-center text-xs text-slate-500 dark:border-[#272D3D]">
              Hãy chọn số Gear V4 hoặc các điều kiện bạn cần cày ở cột bên trái.
            </div>
          ) : (
            <ul className="space-y-2">
              {build.items.map((item) => (
                <li
                  key={item.slug}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs dark:border-[#272D3D] dark:bg-[#0D1321]"
                >
                  <span className="min-w-0 truncate font-medium text-slate-800 dark:text-slate-100">
                    {item.label}
                  </span>
                  <span className="shrink-0 font-mono font-bold text-slate-900 tabular-nums dark:text-white">
                    {item.price.toLocaleString("vi-VN")} ₫
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div className="border-t border-slate-200/80 pt-3 dark:border-[#272D3D]">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Tổng cộng ({build.items.length} gói)
              </span>
              <span
                data-testid="race-v4-total-price"
                className="font-mono text-xl font-extrabold text-[var(--accent-primary)] tabular-nums dark:text-sky-300"
              >
                {build.totalVnd.toLocaleString("vi-VN")} ₫
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Vào Giỏ hàng đồng bộ TK/MK/2FA 1 lần duy nhất cho toàn bộ gói cày.
            </p>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              data-testid="race-v4-checkout-btn"
              disabled={build.items.length === 0}
              onClick={() => pushItemsToCart(true)}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-4 text-xs font-bold text-white shadow-sm transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ShoppingCart className="h-4 w-4" aria-hidden="true" />
              <span>Thêm vào Giỏ &amp; Thanh toán ngay</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={build.items.length === 0}
              onClick={() => pushItemsToCart(false)}
              className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] active:scale-[0.98] disabled:opacity-50 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-200"
            >
              <span>Chỉ thêm vào giỏ để chọn thêm dịch vụ</span>
            </button>
          </div>

          {addedFeedback && (
            <p
              role="status"
              className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200"
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{addedFeedback}</span>
            </p>
          )}

          <div className="flex items-start gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 text-[11px] text-slate-600 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-300">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>
              Cày tay an toàn, có ảnh bàn giao từng mốc tại{" "}
              <Link
                href="/orders"
                className="font-semibold text-[var(--accent-primary)] hover:underline"
              >
                Đơn hàng
              </Link>
              .
            </span>
          </div>
        </div>
      </aside>
    </div>
  );
}

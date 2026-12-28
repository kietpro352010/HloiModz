"use client";

import {
  Check,
  Coins,
  Compass,
  Eye,
  Flame,
  Gift,
  Search,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  X,
} from "lucide-react";
import { useId, useMemo, useState } from "react";
import { useOptionalPdpVariant } from "@/components/store/PdpVariantContext";
import { formatCleanVariantLabel } from "@/components/store/ProductVariantPicker";
import type { ProductVariantSibling } from "@/lib/catalog/store-catalog";
import {
  BOUNTY_PROGRESSION_STAGES,
  classifyFruitRarity,
  classifyGiftGamepassBucket,
  classifyMasteryRaidBucket,
  classifyWeaponQuestBucket,
  extractRobuxTagFromText,
  HAKI_KEN_SWATCHES,
  LEVEL_JOURNEY_STAGES,
  parseCurrencyVariant,
  type FruitRarityTier,
  type GiftGamepassBucket,
  type MasteryRaidBucket,
  type VisualConfiguratorKind,
  type WeaponQuestBucket,
} from "@/lib/game/visual-configurators";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";
import { matchesVietnameseSearch } from "@/lib/utils/store-search";

export interface ShopVisualConfiguratorProps {
  kind: Exclude<
    VisualConfiguratorKind,
    "race_v4" | "robux_120h" | "blind_bag"
  >;
  siblings: ProductVariantSibling[];
  currentProductId: string;
}

function getEffectivePrice(sib: ProductVariantSibling): number {
  return resolveEffectiveUnitPriceClient(
    {
      price: sib.price,
      flash_sale_price: sib.flash_sale_price ?? null,
      flash_sale_ends_at: sib.flash_sale_ends_at ?? null,
      volume_tiers: [],
    },
    1
  ).unitPrice;
}

function formatKPrice(vnd: number): string {
  if (vnd >= 1_000 && vnd % 1_000 === 0) {
    return `${(vnd / 1_000).toLocaleString("vi-VN")}K`;
  }
  return `${vnd.toLocaleString("vi-VN")} ₫`;
}

export function ShopVisualConfigurator({
  kind,
  siblings,
  currentProductId,
}: ShopVisualConfiguratorProps) {
  const pdpCtx = useOptionalPdpVariant();
  const activeId = pdpCtx?.activeVariant.id ?? currentProductId;
  const searchId = useId();

  const [currencyTab, setCurrencyTab] = useState<"beli" | "fragment">(() => {
    const active = siblings.find((s) => s.id === currentProductId);
    const parsed = active ? parseCurrencyVariant(active) : null;
    return parsed?.kind ?? "beli";
  });
  const [masteryTab, setMasteryTab] = useState<MasteryRaidBucket>(() => {
    const active = siblings.find((s) => s.id === currentProductId);
    return active ? classifyMasteryRaidBucket(active) : "mas_weapon";
  });
  const [giftTab, setGiftTab] = useState<GiftGamepassBucket>(() => {
    const active = siblings.find((s) => s.id === currentProductId);
    return active ? classifyGiftGamepassBucket(active) : "gamepass";
  });
  const [fruitRarityTab, setFruitRarityTab] = useState<"all" | FruitRarityTier>(
    "all"
  );
  const [weaponTab, setWeaponTab] = useState<"all" | WeaponQuestBucket>("all");
  const [quickSearch, setQuickSearch] = useState("");

  const siblingBySlug = useMemo(
    () => new Map(siblings.map((s) => [s.slug, s])),
    [siblings]
  );

  const handleSelect = (sib: ProductVariantSibling | undefined) => {
    if (!sib || !pdpCtx) return;
    pdpCtx.selectVariant(sib.id);
  };

  if (siblings.length <= 1 || !pdpCtx) return null;

  // 1. LEVEL JOURNEY VISUAL CONFIGURATOR
  if (kind === "level_journey") {
    const matchedStages = LEVEL_JOURNEY_STAGES.map((stage) => ({
      stage,
      sib: siblingBySlug.get(stage.slug),
    })).filter((item): item is { stage: (typeof LEVEL_JOURNEY_STAGES)[number]; sib: ProductVariantSibling } =>
      Boolean(item.sib)
    );
    if (matchedStages.length === 0) return null;

    return (
      <section
        data-testid="visual-configurator-level"
        aria-label="Bộ chọn lộ trình Cày Level Blox Fruits"
        className="space-y-3 rounded-2xl border border-blue-200/90 bg-gradient-to-br from-blue-50/70 via-white to-sky-50/60 p-3.5 dark:border-blue-500/30 dark:from-[#0F182D] dark:via-[#121C31] dark:to-[#0C1425] sm:p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-solid)] text-white shadow-2xs">
              <Compass className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-xs font-bold text-slate-900 dark:text-white sm:text-sm">
                Bộ Chọn Lộ Trình Sea 1 → Sea 3 &amp; Bonus Beli
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Bấm chặng cần cày để đổi giá &amp; mức tặng Beli trực tiếp
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300">
            Tặng đến +80M Beli
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {matchedStages.map(({ stage, sib }) => {
            const active = sib.id === activeId;
            const price = getEffectivePrice(sib);
            return (
              <button
                key={sib.id}
                type="button"
                data-testid={`visual-level-${stage.slug}`}
                aria-pressed={active}
                onClick={() => handleSelect(sib)}
                className={`relative flex min-h-24 flex-col justify-between rounded-xl border-2 p-2.5 text-left transition active:scale-[0.98] ${
                  active
                    ? "border-[var(--accent-primary)] bg-blue-50/90 shadow-xs dark:border-sky-400 dark:bg-blue-500/20"
                    : "border-slate-200/90 bg-white hover:border-[#1447E6]/45 dark:border-[#272D3D] dark:bg-[#0D1321]"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="rounded-md bg-slate-900/90 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-white dark:bg-sky-500/25 dark:text-sky-200">
                    {stage.code}
                  </span>
                  {active && (
                    <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-[var(--accent-solid)] text-white">
                      <Check className="h-2.5 w-2.5" aria-hidden="true" />
                    </span>
                  )}
                </div>

                <div className="mt-1.5">
                  <p className="font-mono text-xs font-extrabold text-slate-900 tabular-nums dark:text-white">
                    {stage.rangeLabel}
                  </p>
                  <p className="mt-0.5 line-clamp-1 text-[10px] text-slate-500 dark:text-slate-400">
                    {stage.seaLabel}
                  </p>
                </div>

                <div className="mt-2 flex items-center justify-between gap-1 border-t border-slate-200/70 pt-1.5 dark:border-[#243047]">
                  <span className="font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                    {stage.bonusBeli}
                  </span>
                  <span className="font-mono text-xs font-extrabold text-[var(--accent-primary)] tabular-nums dark:text-sky-300">
                    {formatKPrice(price)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  // 2. BELI & FRAGMENT VISUAL CONFIGURATOR
  if (kind === "currency_slider") {
    const parsedAll = siblings
      .map((sib) => ({ sib, meta: parseCurrencyVariant(sib) }))
      .filter(
        (x): x is { sib: ProductVariantSibling; meta: NonNullable<ReturnType<typeof parseCurrencyVariant>> } =>
          Boolean(x.meta)
      );
    const beliItems = parsedAll
      .filter((x) => x.meta.kind === "beli")
      .sort((a, b) => a.meta.amountNum - b.meta.amountNum);
    const fragItems = parsedAll
      .filter((x) => x.meta.kind === "fragment")
      .sort((a, b) => a.meta.amountNum - b.meta.amountNum);
    const visibleList = currencyTab === "beli" ? beliItems : fragItems;

    return (
      <section
        data-testid="visual-configurator-currency"
        aria-label="Bộ chọn gói Cày Beli và Fragment trực quan"
        className="space-y-3 rounded-2xl border border-amber-200/90 bg-gradient-to-br from-amber-50/70 via-white to-orange-50/45 p-3.5 dark:border-amber-500/30 dark:from-[#1B1711] dark:via-[#151822] dark:to-[#111521] sm:p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white shadow-2xs">
              <Coins className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-xs font-bold text-slate-900 dark:text-white sm:text-sm">
                Bộ Chọn Mốc Beli &amp; Fragment (Tự Tính Đơn Giá)
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Chọn loại tiền tệ &amp; mốc số lượng — gói càng lớn đơn giá càng rẻ
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Chọn loại tài nguyên"
            className="flex flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-0.5 dark:border-[#272D3D] dark:bg-[#0D1321]"
          >
            {(
              [
                { id: "beli" as const, label: `Cày Beli (${beliItems.length})` },
                {
                  id: "fragment" as const,
                  label: `Cày Fragment (${fragItems.length})`,
                },
              ] as const
            ).map((tab) => {
              const selected = currencyTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  data-testid={`currency-tab-${tab.id}`}
                  onClick={() => {
                    setCurrencyTab(tab.id);
                    const first =
                      tab.id === "beli" ? beliItems[0]?.sib : fragItems[0]?.sib;
                    if (first) handleSelect(first);
                  }}
                  className={`relative min-h-8 shrink-0 whitespace-nowrap rounded-lg px-3 py-1 text-xs font-semibold transition ${
                    selected
                      ? "bg-amber-600 text-white shadow-2xs"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
          {visibleList.map(({ sib, meta }, idx) => {
            const active = sib.id === activeId;
            const price = getEffectivePrice(sib);
            const isBestValue = idx === visibleList.length - 1;
            return (
              <button
                key={sib.id}
                type="button"
                data-testid={`visual-currency-${sib.slug}`}
                aria-pressed={active}
                onClick={() => handleSelect(sib)}
                className={`relative flex flex-col justify-between rounded-xl border-2 p-3 text-left transition active:scale-[0.98] ${
                  active
                    ? "border-amber-500 bg-amber-50/90 shadow-xs dark:border-amber-400 dark:bg-amber-500/20"
                    : "border-slate-200/90 bg-white hover:border-amber-400/60 dark:border-[#272D3D] dark:bg-[#0D1321]"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-sm font-extrabold text-slate-900 tabular-nums dark:text-white">
                    {meta.amountLabel}
                  </span>
                  {active ? (
                    <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-amber-600 text-white">
                      <Check className="h-2.5 w-2.5" aria-hidden="true" />
                    </span>
                  ) : isBestValue ? (
                    <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                      LỜI NHẤT
                    </span>
                  ) : null}
                </div>

                <div className="mt-2 flex items-baseline justify-between gap-1 border-t border-slate-200/70 pt-1.5 dark:border-[#243047]">
                  <span className="font-mono text-[10px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
                    {meta.unitRateLabel}
                  </span>
                  <span className="font-mono text-xs font-extrabold text-amber-700 tabular-nums dark:text-amber-300">
                    {formatKPrice(price)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  // 3. MASTERY & RAID V2 VISUAL CONFIGURATOR
  if (kind === "mastery_raid") {
    const groups: Record<MasteryRaidBucket, ProductVariantSibling[]> = {
      mas_weapon: [],
      mas_fruit: [],
      raid: [],
    };
    for (const sib of siblings) {
      groups[classifyMasteryRaidBucket(sib)].push(sib);
    }
    const activeItems = groups[masteryTab];

    return (
      <section
        data-testid="visual-configurator-mastery"
        aria-label="Bộ chọn Mastery và Raid V2 trực quan"
        className="space-y-3 rounded-2xl border border-indigo-200/90 bg-gradient-to-br from-indigo-50/70 via-white to-blue-50/50 p-3.5 dark:border-indigo-500/30 dark:from-[#14172D] dark:via-[#121829] dark:to-[#0E1424] sm:p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-2xs">
              <Flame className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-xs font-bold text-slate-900 dark:text-white sm:text-sm">
                Bộ Chọn Nhanh Mastery &amp; Raid Thức Tỉnh V2
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Tách rõ Vũ khí/Võ · Trái Ác Quỷ · Raid V2 (tặng kèm Beli)
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Chọn nhánh Mastery hoặc Raid"
            className="no-scrollbar flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-0.5 dark:border-[#272D3D] dark:bg-[#0D1321]"
          >
            {(
              [
                {
                  id: "mas_weapon" as const,
                  label: `Vũ Khí / Võ (${groups.mas_weapon.length})`,
                },
                {
                  id: "mas_fruit" as const,
                  label: `Trái Ác Quỷ (${groups.mas_fruit.length})`,
                },
                {
                  id: "raid" as const,
                  label: `Raid V2 (${groups.raid.length})`,
                },
              ] as const
            ).map((tab) => {
              const selected = masteryTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    setMasteryTab(tab.id);
                    const first = groups[tab.id][0];
                    if (first) handleSelect(first);
                  }}
                  className={`min-h-8 shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    selected
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {activeItems.map((sib) => {
            const active = sib.id === activeId;
            const price = getEffectivePrice(sib);
            const cleanLabel = formatCleanVariantLabel(
              sib.variant_label || sib.name
            );
            return (
              <button
                key={sib.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelect(sib)}
                className={`flex items-center justify-between gap-2 rounded-xl border-2 p-3 text-left transition active:scale-[0.98] ${
                  active
                    ? "border-indigo-500 bg-indigo-50/90 dark:border-indigo-400 dark:bg-indigo-500/20"
                    : "border-slate-200/90 bg-white hover:border-indigo-400/50 dark:border-[#272D3D] dark:bg-[#0D1321]"
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                    {cleanLabel}
                  </p>
                  {sib.sla_label && (
                    <p className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                      Xong trong {sib.sla_label}
                    </p>
                  )}
                </div>
                <span className="shrink-0 font-mono text-xs font-extrabold text-indigo-700 tabular-nums dark:text-indigo-300">
                  {formatKPrice(price)}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  // 4. BOUNTY / HONOR PROGRESSION SCALE
  if (kind === "bounty_scale") {
    const stages = BOUNTY_PROGRESSION_STAGES.map((st) => ({
      st,
      sib: siblingBySlug.get(st.slug),
    })).filter((x): x is { st: (typeof BOUNTY_PROGRESSION_STAGES)[number]; sib: ProductVariantSibling } =>
      Boolean(x.sib)
    );
    const activeStage =
      stages.find((s) => s.sib.id === activeId) ?? stages[0] ?? null;

    if (!activeStage) return null;

    return (
      <section
        data-testid="visual-configurator-bounty"
        aria-label="Thanh chọn mốc Bounty PvP trực quan"
        className="space-y-3 rounded-2xl border border-amber-200/90 bg-gradient-to-br from-amber-50/75 via-white to-rose-50/40 p-3.5 dark:border-amber-500/30 dark:from-[#1D1611] dark:via-[#161822] dark:to-[#131521] sm:p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white shadow-2xs">
              <Trophy className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-xs font-bold text-slate-900 dark:text-white sm:text-sm">
                Thanh Chọn Mốc Bounty / Honor &amp; Buff PvP
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                {activeStage.st.titleUnlock} · {activeStage.st.pvpPerk}
              </p>
            </div>
          </div>
          <span className="rounded-full border border-amber-300 bg-amber-100/80 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200">
            {activeStage.st.amountLabel}
          </span>
        </div>

        {/* Visual Power Progress Bar */}
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#242C40]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 transition-all duration-300"
            style={{ width: `${activeStage.st.fillPercent}%` }}
          />
        </div>

        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
          {stages.map(({ st, sib }) => {
            const active = sib.id === activeId;
            const price = getEffectivePrice(sib);
            return (
              <button
                key={sib.id}
                type="button"
                data-testid={`visual-bounty-${st.slug}`}
                aria-pressed={active}
                onClick={() => handleSelect(sib)}
                className={`flex flex-col items-start rounded-xl border-2 px-2.5 py-2 text-left transition active:scale-[0.98] ${
                  active
                    ? "border-amber-500 bg-amber-50/90 dark:border-amber-400 dark:bg-amber-500/20"
                    : "border-slate-200/90 bg-white hover:border-amber-400/60 dark:border-[#272D3D] dark:bg-[#0D1321]"
                }`}
              >
                <span className="font-mono text-xs font-extrabold text-slate-900 tabular-nums dark:text-white">
                  {st.amountLabel}
                </span>
                <span className="mt-0.5 font-mono text-[11px] font-bold text-amber-700 tabular-nums dark:text-amber-300">
                  {formatKPrice(price)}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  // 5. HAKI COLOR SWATCHES & KEN V2
  if (kind === "haki_ken") {
    const items = HAKI_KEN_SWATCHES.map((sw) => ({
      sw,
      sib: siblingBySlug.get(sw.slug),
    })).filter((x): x is { sw: (typeof HAKI_KEN_SWATCHES)[number]; sib: ProductVariantSibling } =>
      Boolean(x.sib)
    );
    if (items.length === 0) return null;

    return (
      <section
        data-testid="visual-configurator-haki"
        aria-label="Bảng chọn màu Haki và Quan Sát V2 trực quan"
        className="space-y-3 rounded-2xl border border-sky-200/90 bg-gradient-to-br from-sky-50/70 via-white to-indigo-50/50 p-3.5 dark:border-sky-500/30 dark:from-[#0E1A2B] dark:via-[#121A2B] dark:to-[#13172A] sm:p-4"
      >
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white shadow-2xs">
            <Eye className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-xs font-bold text-slate-900 dark:text-white sm:text-sm">
              Bảng Chọn Màu Haki &amp; Quan Sát V2 Trực Quan
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Chọn trực tiếp màu Haki hiếm hoặc gói 5.000 Điểm Né / Ken V2
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {items.map(({ sw, sib }) => {
            const active = sib.id === activeId;
            const price = getEffectivePrice(sib);
            return (
              <button
                key={sib.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelect(sib)}
                className={`flex items-center gap-2.5 rounded-xl border-2 p-2.5 text-left transition active:scale-[0.98] ${
                  active
                    ? "border-sky-500 bg-sky-50/90 dark:border-sky-400 dark:bg-sky-500/20"
                    : "border-slate-200/90 bg-white hover:border-sky-400/50 dark:border-[#272D3D] dark:bg-[#0D1321]"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-8 w-8 shrink-0 rounded-lg shadow-xs ${sw.swatchClass}`}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                    {sw.shortName}
                  </p>
                  <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                    {sw.subtitle}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] font-extrabold text-sky-700 tabular-nums dark:text-sky-300">
                    {formatKPrice(price)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  // 6. GIFT GAMEPASS / SCROLLS / BUNDLES VISUAL BOARD
  if (kind === "gift_gamepass_board") {
    const groups: Record<GiftGamepassBucket, ProductVariantSibling[]> = {
      gamepass: [],
      scrolls_exp: [],
      bundles: [],
    };
    for (const sib of siblings) {
      groups[classifyGiftGamepassBucket(sib)].push(sib);
    }
    const items = groups[giftTab];

    return (
      <section
        data-testid="visual-configurator-gamepass"
        aria-label="Bảng chọn Gamepass và gói Gift qua Username"
        className="space-y-3 rounded-2xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50/65 via-white to-sky-50/50 p-3.5 dark:border-emerald-500/30 dark:from-[#0E1E1B] dark:via-[#111A24] dark:to-[#0E1624] sm:p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-2xs">
              <Gift className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-xs font-bold text-slate-900 dark:text-white sm:text-sm">
                Bảng Chọn Gift Gamepass &amp; Vật Phẩm Robux
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Gift thẳng qua Username · 0% hỏi mật khẩu · Giá quy đổi tròn
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300">
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            <span>Chỉ cần Username</span>
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Nhóm vật phẩm Gift"
          className="no-scrollbar flex max-w-full flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5"
        >
          {(
            [
              { id: "gamepass" as const, label: `Gamepass (${groups.gamepass.length})` },
              { id: "scrolls_exp" as const, label: `Scrolls & 2x EXP (${groups.scrolls_exp.length})` },
              { id: "bundles" as const, label: `Bundle & Hộp Màu (${groups.bundles.length})` },
            ] as const
          ).map((tab) => {
            if (groups[tab.id].length === 0) return null;
            const selected = giftTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setGiftTab(tab.id)}
                className={`min-h-8.5 shrink-0 whitespace-nowrap rounded-xl border px-3 py-1 text-[11px] font-semibold transition ${
                  selected
                    ? "border-emerald-600 bg-emerald-600 text-white shadow-2xs"
                    : "border-slate-200 bg-white text-slate-600 hover:border-emerald-400 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-300"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {items.map((sib) => {
            const active = sib.id === activeId;
            const price = getEffectivePrice(sib);
            const robuxTag = extractRobuxTagFromText(`${sib.name} ${sib.variant_label}`);
            const label = formatCleanVariantLabel(sib.variant_label || sib.name);
            return (
              <button
                key={sib.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelect(sib)}
                className={`flex flex-col justify-between gap-1.5 rounded-xl border-2 p-2.5 text-left transition active:scale-[0.98] ${
                  active
                    ? "border-emerald-500 bg-emerald-50/90 dark:border-emerald-400 dark:bg-emerald-500/20"
                    : "border-slate-200/90 bg-white hover:border-emerald-400/55 dark:border-[#272D3D] dark:bg-[#0D1321]"
                }`}
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="line-clamp-2 text-xs font-bold leading-snug text-slate-900 dark:text-white">
                    {label}
                  </span>
                  {active && (
                    <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                      <Check className="h-2.5 w-2.5" aria-hidden="true" />
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-1 border-t border-slate-200/70 pt-1.5 dark:border-[#243047]">
                  <span className="font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    {robuxTag ?? "Gift 0% MK"}
                  </span>
                  <span className="font-mono text-xs font-extrabold text-emerald-700 tabular-nums dark:text-emerald-300">
                    {formatKPrice(price)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  // 7. PERM & CHEST FRUIT RARITY VISUAL BOARD
  if (kind === "fruit_rarity_board") {
    const counts = { mythical: 0, legendary: 0, rare: 0 };
    for (const sib of siblings) {
      counts[classifyFruitRarity(sib)] += 1;
    }

    const filtered = siblings.filter((sib) => {
      if (fruitRarityTab !== "all" && classifyFruitRarity(sib) !== fruitRarityTab) {
        return false;
      }
      if (!quickSearch.trim()) return true;
      return matchesVietnameseSearch(
        `${sib.variant_label} ${sib.name} ${sib.slug}`,
        quickSearch
      );
    });

    const rarityTone = (tier: FruitRarityTier): string => {
      if (tier === "mythical") {
        return "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200";
      }
      if (tier === "legendary") {
        return "border-purple-300 bg-purple-50 text-purple-700 dark:border-purple-500/40 dark:bg-purple-500/15 dark:text-purple-200";
      }
      return "border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200";
    };

    return (
      <section
        data-testid="visual-configurator-fruits"
        aria-label="Bảng chọn Trái Ác Quỷ theo độ hiếm"
        className="space-y-3 rounded-2xl border border-purple-200/90 bg-gradient-to-br from-purple-50/60 via-white to-rose-50/45 p-3.5 dark:border-purple-500/30 dark:from-[#1A1328] dark:via-[#141726] dark:to-[#1B1220] sm:p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-purple-600 text-white shadow-2xs">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-xs font-bold text-slate-900 dark:text-white sm:text-sm">
                Bảng Chọn Trái Ác Quỷ Theo Độ Hiếm ({siblings.length} trái)
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Lọc nhanh Mythical / Legendary / Rare hoặc gõ tên không dấu
              </p>
            </div>
          </div>

          <div className="relative w-full sm:w-52">
            <label htmlFor={searchId} className="sr-only">
              Tìm nhanh tên trái
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id={searchId}
              type="search"
              value={quickSearch}
              onChange={(e) => setQuickSearch(e.target.value)}
              placeholder="Tìm Dragon, Buddha, Kitsune..."
              className="h-8.5 w-full rounded-xl border border-slate-200 bg-white pr-7 pl-8 text-xs text-slate-900 placeholder:text-slate-400 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-white"
            />
            {quickSearch && (
              <button
                type="button"
                aria-label="Xóa tìm trái"
                onClick={() => setQuickSearch("")}
                className="absolute top-1/2 right-1.5 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Độ hiếm trái ác quỷ"
          className="no-scrollbar flex max-w-full flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5"
        >
          {(
            [
              { id: "all" as const, label: `Tất cả (${siblings.length})` },
              { id: "mythical" as const, label: `Mythical (${counts.mythical})` },
              { id: "legendary" as const, label: `Legendary (${counts.legendary})` },
              { id: "rare" as const, label: `Rare / Phổ thông (${counts.rare})` },
            ] as const
          ).map((tab) => {
            if (tab.id !== "all" && counts[tab.id] === 0) return null;
            const selected = fruitRarityTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setFruitRarityTab(tab.id)}
                className={`min-h-8 shrink-0 whitespace-nowrap rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition ${
                  selected
                    ? "border-purple-600 bg-purple-600 text-white shadow-2xs"
                    : "border-slate-200 bg-white text-slate-600 hover:border-purple-400 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-300"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="grid max-h-64 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-3 md:grid-cols-4">
          {filtered.slice(0, 16).map((sib) => {
            const active = sib.id === activeId;
            const tier = classifyFruitRarity(sib);
            const price = getEffectivePrice(sib);
            const label = formatCleanVariantLabel(sib.variant_label || sib.name);
            return (
              <button
                key={sib.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelect(sib)}
                className={`flex flex-col justify-between gap-1 rounded-xl border-2 p-2 text-left transition active:scale-[0.98] ${
                  active
                    ? "border-purple-500 bg-purple-50/90 dark:border-purple-400 dark:bg-purple-500/20"
                    : "border-slate-200/90 bg-white hover:border-purple-400/50 dark:border-[#272D3D] dark:bg-[#0D1321]"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`rounded border px-1 py-0.2 text-[8.5px] font-bold uppercase ${rarityTone(tier)}`}
                  >
                    {tier === "mythical"
                      ? "Mythic"
                      : tier === "legendary"
                        ? "Legend"
                        : "Rare"}
                  </span>
                  {active && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-purple-600 dark:text-purple-300" aria-hidden="true" />
                  )}
                </div>
                <p className="truncate text-[11.5px] font-bold text-slate-900 dark:text-white">
                  {label}
                </p>
                <span className="font-mono text-[11px] font-extrabold text-purple-700 tabular-nums dark:text-purple-300">
                  {formatKPrice(price)}
                </span>
              </button>
            );
          })}
        </div>
        {filtered.length > 16 && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Đang hiển thị 16/{filtered.length} trái — gõ tên vào ô tìm kiếm hoặc chọn thêm trong danh sách đầy đủ bên dưới.
          </p>
        )}
      </section>
    );
  }

  // 8. WEAPONS / FIGHTING STYLES / BOSS / UPDATE QUESTS VISUAL BOARD
  const wCounts = { weapons: 0, fighting: 0, boss_quest: 0, update: 0 };
  for (const sib of siblings) {
    wCounts[classifyWeaponQuestBucket(sib)] += 1;
  }
  const filteredWeapons = siblings.filter((sib) => {
    if (weaponTab !== "all" && classifyWeaponQuestBucket(sib) !== weaponTab) {
      return false;
    }
    if (!quickSearch.trim()) return true;
    return matchesVietnameseSearch(
      `${sib.variant_label} ${sib.name} ${sib.slug}`,
      quickSearch
    );
  });

  return (
    <section
      data-testid="visual-configurator-weapons"
      aria-label="Bộ chọn Vũ khí, Võ và Quest Blox Fruits trực quan"
      className="space-y-3 rounded-2xl border border-rose-200/90 bg-gradient-to-br from-rose-50/60 via-white to-amber-50/40 p-3.5 dark:border-rose-500/30 dark:from-[#1E131B] dark:via-[#141724] dark:to-[#1A151B] sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white shadow-2xs">
            <Swords className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-xs font-bold text-slate-900 dark:text-white sm:text-sm">
              Bộ Chọn Nhanh Vũ Khí, Võ &amp; Quest ({siblings.length} gói)
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Lọc theo nhánh Kiếm/Súng · Võ Melee · Boss Leviathan hoặc tìm nhanh
            </p>
          </div>
        </div>

        <div className="relative w-full sm:w-52">
          <label htmlFor={searchId} className="sr-only">
            Tìm nhanh vũ khí hoặc quest
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id={searchId}
            type="search"
            value={quickSearch}
            onChange={(e) => setQuickSearch(e.target.value)}
            placeholder="Tìm CDK, TTK, Godhuman, Levi..."
            className="h-8.5 w-full rounded-xl border border-slate-200 bg-white pr-7 pl-8 text-xs text-slate-900 placeholder:text-slate-400 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-white"
          />
          {quickSearch && (
            <button
              type="button"
              aria-label="Xóa tìm vũ khí"
              onClick={() => setQuickSearch("")}
              className="absolute top-1/2 right-1.5 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Nhóm vũ khí và quest"
        className="no-scrollbar flex max-w-full flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5"
      >
        {(
          [
            { id: "all" as const, label: `Tất cả (${siblings.length})` },
            { id: "weapons" as const, label: `Kiếm & Súng (${wCounts.weapons})` },
            { id: "fighting" as const, label: `Võ Melee (${wCounts.fighting})` },
            {
              id: "boss_quest" as const,
              label: `Boss & Leviathan (${wCounts.boss_quest})`,
            },
            {
              id: "update" as const,
              label: `Quest Update 26/27 (${wCounts.update})`,
            },
          ] as const
        ).map((tab) => {
          if (tab.id !== "all" && wCounts[tab.id] === 0) return null;
          const selected = weaponTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setWeaponTab(tab.id)}
              className={`min-h-8 shrink-0 whitespace-nowrap rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition ${
                selected
                  ? "border-rose-600 bg-rose-600 text-white shadow-2xs"
                  : "border-slate-200 bg-white text-slate-600 hover:border-rose-400 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-300"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="grid max-h-60 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-3">
        {filteredWeapons.slice(0, 12).map((sib) => {
          const active = sib.id === activeId;
          const price = getEffectivePrice(sib);
          const label = formatCleanVariantLabel(sib.variant_label || sib.name);
          return (
            <button
              key={sib.id}
              type="button"
              aria-pressed={active}
              onClick={() => handleSelect(sib)}
              className={`flex flex-col justify-between gap-1 rounded-xl border-2 p-2.5 text-left transition active:scale-[0.98] ${
                active
                  ? "border-rose-500 bg-rose-50/90 dark:border-rose-400 dark:bg-rose-500/20"
                  : "border-slate-200/90 bg-white hover:border-rose-400/50 dark:border-[#272D3D] dark:bg-[#0D1321]"
              }`}
            >
              <div className="flex items-start justify-between gap-1">
                <span className="line-clamp-2 text-[11.5px] font-bold leading-snug text-slate-900 dark:text-white">
                  {label}
                </span>
                {active && (
                  <Check className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-300" aria-hidden="true" />
                )}
              </div>
              <span className="font-mono text-[11px] font-extrabold text-rose-700 tabular-nums dark:text-rose-300">
                {formatKPrice(price)}
              </span>
            </button>
          );
        })}
      </div>
      {filteredWeapons.length > 12 && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Đang hiển thị 12/{filteredWeapons.length} gói nổi bật — gõ từ khóa hoặc mở danh sách bên dưới để gộp nhiều gói cùng lúc.
        </p>
      )}
    </section>
  );
}

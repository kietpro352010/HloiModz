import type { ProductPublic } from "@/lib/supabase/types";

export type RaceId =
  | "human"
  | "rabbit"
  | "shark"
  | "angel"
  | "cyborg"
  | "ghoul"
  | "draco";

export type RaceTier = "standard" | "special" | "draco";

export type GearTargetChoice = "none" | "1_gear" | "2_gear" | "full_5";

export interface RaceOptionMeta {
  id: RaceId;
  name: string;
  vnName: string;
  tier: RaceTier;
  tierLabel: string;
  passiveHint: string;
  accentClass: string;
  badgeBgClass: string;
}

export const BLOX_FRUITS_RACES: readonly RaceOptionMeta[] = [
  {
    id: "human",
    name: "Human",
    vnName: "Tộc Người",
    tier: "standard",
    tierLabel: "Tộc thường",
    passiveHint: "Tăng sát thương cực đại · PvP dồn dame",
    accentClass: "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200",
    badgeBgClass: "bg-rose-600",
  },
  {
    id: "rabbit",
    name: "Rabbit (Mink)",
    vnName: "Tộc Thỏ",
    tier: "standard",
    tierLabel: "Tộc thường",
    passiveHint: "Tốc độ chạy & né chiêu cực nhanh",
    accentClass: "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200",
    badgeBgClass: "bg-emerald-600",
  },
  {
    id: "shark",
    name: "Shark",
    vnName: "Tộc Cá",
    tier: "standard",
    tierLabel: "Tộc thường",
    passiveHint: "Giáp nước trâu · Săn Sea Beast & Leviathan",
    accentClass: "border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200",
    badgeBgClass: "bg-sky-600",
  },
  {
    id: "angel",
    name: "Angel",
    vnName: "Tộc Thiên Thần",
    tier: "standard",
    tierLabel: "Tộc thường",
    passiveHint: "Hồi máu liên tục · Bay & khống chế vùng",
    accentClass: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200",
    badgeBgClass: "bg-amber-500",
  },
  {
    id: "cyborg",
    name: "Cyborg",
    vnName: "Tộc Người Máy",
    tier: "special",
    tierLabel: "Tộc đặc biệt",
    passiveHint: "Phá Ken · Giáp điện phản dame đa mục tiêu",
    accentClass: "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200",
    badgeBgClass: "bg-indigo-600",
  },
  {
    id: "ghoul",
    name: "Ghoul",
    vnName: "Tộc Quỷ",
    tier: "special",
    tierLabel: "Tộc đặc biệt",
    passiveHint: "Hút máu · Giảm hồi chiêu siêu mạnh về đêm",
    accentClass: "border-purple-300 bg-purple-50 text-purple-700 dark:border-purple-500/40 dark:bg-purple-500/15 dark:text-purple-200",
    badgeBgClass: "bg-purple-600",
  },
  {
    id: "draco",
    name: "Draco",
    vnName: "Tộc Rồng (Update)",
    tier: "draco",
    tierLabel: "Tộc Update Rồng",
    passiveHint: "Cánh rồng · Phản đòn & buff sát thương tổ đội",
    accentClass: "border-orange-300 bg-orange-50 text-orange-800 dark:border-orange-500/40 dark:bg-orange-500/15 dark:text-orange-200",
    badgeBgClass: "bg-orange-600",
  },
] as const;

export const RACE_V4_BUILDER_SLUGS = [
  "bf-toc-thuong-v1-v3",
  "bf-toc-dac-biet-v1-v3",
  "bf-gat-can-a-z",
  "bf-v4-1-gear",
  "bf-v4-2-gear",
  "bf-v4-full-gear-toc-thuong",
  "bf-combo-gat-can-full-v4",
  "bf-lay-full-8-dai-dojo",
  "bf-draco-v1-v3-gop",
  "bf-combo-kiem-sung-rong",
  "bf-draco-v4-1-gear",
  "bf-draco-v4-2-gear",
  "bf-draco-v4-full-gear",
  "bf-combo-draco-full-az",
] as const;

export const RACE_V4_FALLBACK_PRICES: Record<string, { label: string; price: number }> = {
  "bf-toc-thuong-v1-v3": { label: "Up Tộc Thường V1→V3", price: 50_000 },
  "bf-toc-dac-biet-v1-v3": { label: "Lấy & Up Cyborg / Quỷ V1→V3", price: 105_000 },
  "bf-gat-can-a-z": { label: "Gạt Cần V4 A–Z", price: 50_000 },
  "bf-v4-1-gear": { label: "Up V4 · 1 Gear", price: 35_000 },
  "bf-v4-2-gear": { label: "Up V4 · 2 Gear", price: 65_000 },
  "bf-v4-full-gear-toc-thuong": { label: "Up Full Gear V4 (5 Gear)", price: 140_000 },
  "bf-combo-gat-can-full-v4": { label: "Combo Gạt Cần + Full Gear V4", price: 170_000 },
  "bf-lay-full-8-dai-dojo": { label: "Full 8 Đai Dojo", price: 120_000 },
  "bf-draco-v1-v3-gop": { label: "Gộp Draco V1→V3", price: 75_000 },
  "bf-combo-kiem-sung-rong": { label: "Combo Kiếm + Súng Rồng", price: 115_000 },
  "bf-draco-v4-1-gear": { label: "Draco V4 · 1 Gear", price: 50_000 },
  "bf-draco-v4-2-gear": { label: "Draco V4 · 2 Gear", price: 75_000 },
  "bf-draco-v4-full-gear": { label: "Draco V4 Full Gear (5 Gear)", price: 160_000 },
  "bf-combo-draco-full-az": { label: "Combo Draco Full A–Z (8 Đai + V1–V4 + Vũ khí)", price: 385_000 },
};

export interface RaceV4BuilderSelection {
  raceId: RaceId;
  needV1ToV3: boolean;
  needGatCan: boolean;
  needDojo8Belts: boolean;
  needDragonWeapons: boolean;
  dracoAllInOne: boolean;
  gearTarget: GearTargetChoice;
}

export interface ResolvedBuilderLineItem {
  slug: string;
  label: string;
  price: number;
  product: ProductPublic | null;
}

export interface ResolvedRaceV4Build {
  items: ResolvedBuilderLineItem[];
  totalVnd: number;
  savingsVnd: number;
  comboAppliedLabel: string | null;
  estimatedSla: string;
}

const FALLBACK_RACE: RaceOptionMeta = {
  id: "human",
  name: "Human",
  vnName: "Tộc Người",
  tier: "standard",
  tierLabel: "Tộc thường",
  passiveHint: "Tăng sát thương cực đại · PvP dồn dame",
  accentClass:
    "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200",
  badgeBgClass: "bg-rose-600",
};

export function getRaceOptionMeta(raceId: RaceId): RaceOptionMeta {
  return BLOX_FRUITS_RACES.find((r) => r.id === raceId) ?? FALLBACK_RACE;
}

export function resolveRaceV4Build(
  selection: RaceV4BuilderSelection,
  productsBySlug: ReadonlyMap<string, ProductPublic>
): ResolvedRaceV4Build {
  const race = getRaceOptionMeta(selection.raceId);

  const getPrice = (slug: string): number => {
    const live = productsBySlug.get(slug);
    if (live) {
      return typeof live.effective_price === "number" &&
        Number.isFinite(live.effective_price)
        ? live.effective_price
        : live.price;
    }
    return RACE_V4_FALLBACK_PRICES[slug]?.price ?? 0;
  };

  const makeItem = (slug: string): ResolvedBuilderLineItem => {
    const live = productsBySlug.get(slug) ?? null;
    return {
      slug,
      label:
        live?.variant_label?.trim() ||
        live?.name ||
        RACE_V4_FALLBACK_PRICES[slug]?.label ||
        slug,
      price: getPrice(slug),
      product: live,
    };
  };

  const items: ResolvedBuilderLineItem[] = [];
  let savingsVnd = 0;
  let comboAppliedLabel: string | null = null;

  if (race.tier === "draco") {
    const qualifiesFullCombo =
      selection.dracoAllInOne ||
      (selection.needDojo8Belts &&
        selection.needV1ToV3 &&
        selection.needDragonWeapons &&
        selection.gearTarget === "full_5");

    if (qualifiesFullCombo) {
      const fullItem = makeItem("bf-combo-draco-full-az");
      const separateSum =
        getPrice("bf-lay-full-8-dai-dojo") +
        getPrice("bf-draco-v1-v3-gop") +
        getPrice("bf-combo-kiem-sung-rong") +
        getPrice("bf-draco-v4-full-gear");
      items.push(fullItem);
      savingsVnd = Math.max(0, separateSum - fullItem.price);
      comboAppliedLabel = "Tự động áp Combo Draco Full A–Z";
    } else {
      if (selection.needDojo8Belts) {
        items.push(makeItem("bf-lay-full-8-dai-dojo"));
      }
      if (selection.needV1ToV3) {
        items.push(makeItem("bf-draco-v1-v3-gop"));
      }
      if (selection.needDragonWeapons) {
        items.push(makeItem("bf-combo-kiem-sung-rong"));
      }
      if (selection.gearTarget === "1_gear") {
        items.push(makeItem("bf-draco-v4-1-gear"));
      } else if (selection.gearTarget === "2_gear") {
        items.push(makeItem("bf-draco-v4-2-gear"));
      } else if (selection.gearTarget === "full_5") {
        items.push(makeItem("bf-draco-v4-full-gear"));
      }
    }
  } else {
    if (selection.needV1ToV3) {
      items.push(
        makeItem(
          race.tier === "special"
            ? "bf-toc-dac-biet-v1-v3"
            : "bf-toc-thuong-v1-v3"
        )
      );
    }

    if (selection.needGatCan && selection.gearTarget === "full_5") {
      const comboItem = makeItem("bf-combo-gat-can-full-v4");
      const separateSum =
        getPrice("bf-gat-can-a-z") + getPrice("bf-v4-full-gear-toc-thuong");
      items.push(comboItem);
      savingsVnd = Math.max(0, separateSum - comboItem.price);
      comboAppliedLabel = "Tự động gộp Combo Gạt Cần + Full V4";
    } else {
      if (selection.needGatCan) {
        items.push(makeItem("bf-gat-can-a-z"));
      }
      if (selection.gearTarget === "1_gear") {
        items.push(makeItem("bf-v4-1-gear"));
      } else if (selection.gearTarget === "2_gear") {
        items.push(makeItem("bf-v4-2-gear"));
      } else if (selection.gearTarget === "full_5") {
        items.push(makeItem("bf-v4-full-gear-toc-thuong"));
      }
    }
  }

  const totalVnd = items.reduce((sum, item) => sum + item.price, 0);
  const estimatedSla =
    items.length === 0
      ? "Chưa chọn hạng mục"
      : race.tier === "draco" && (selection.dracoAllInOne || items.length >= 3)
        ? "24 – 72 giờ"
        : selection.gearTarget === "full_5" || items.length >= 2
          ? "12 – 36 giờ"
          : "4 – 12 giờ";

  return {
    items,
    totalVnd,
    savingsVnd,
    comboAppliedLabel,
    estimatedSla,
  };
}

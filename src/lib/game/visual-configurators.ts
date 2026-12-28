import type { ProductVariantSibling } from "@/lib/catalog/store-catalog";
import type { GameServiceType } from "@/lib/supabase/types";

export type VisualConfiguratorKind =
  | "race_v4"
  | "robux_120h"
  | "blind_bag"
  | "level_journey"
  | "currency_slider"
  | "mastery_raid"
  | "bounty_scale"
  | "haki_ken"
  | "gift_gamepass_board"
  | "fruit_rarity_board"
  | "weapon_quest_board";

export function resolveVisualConfiguratorKind(input: {
  variantGroup?: string | null;
  slug: string;
  gameServiceType?: GameServiceType | null;
}): VisualConfiguratorKind | null {
  const vg = (input.variantGroup ?? "").trim().toLowerCase();
  const slug = input.slug.trim().toLowerCase();

  if (
    vg === "bf-nang-toc-v4" ||
    vg === "bf-toc-race" ||
    vg === "bf-draco-dojo" ||
    slug.includes("v4") ||
    slug.includes("draco") ||
    slug.includes("gat-can")
  ) {
    return "race_v4";
  }
  if (vg === "bf-robux-120h" || slug.startsWith("bf-robux-120h")) {
    return "robux_120h";
  }
  if (
    input.gameServiceType === "account_random" ||
    slug.startsWith("bf-acc-random")
  ) {
    return "blind_bag";
  }
  if (vg === "bf-cay-level" || slug.startsWith("bf-cay-level")) {
    return "level_journey";
  }
  if (vg === "bf-beli-fragment") {
    return "currency_slider";
  }
  if (vg === "bf-mastery-raid") {
    return "mastery_raid";
  }
  if (vg === "bf-bounty" || slug.startsWith("bf-bounty")) {
    return "bounty_scale";
  }
  if (vg === "bf-haki-ken") {
    return "haki_ken";
  }
  if (vg === "bf-gamepass") {
    return "gift_gamepass_board";
  }
  if (vg === "bf-perm-fruits" || vg === "bf-trai-ruong") {
    return "fruit_rarity_board";
  }
  if (vg === "bf-vu-khi-quest" || vg === "bf-update-quests") {
    return "weapon_quest_board";
  }
  return null;
}

export function getVisualConfiguratorBadgeLabel(
  kind: VisualConfiguratorKind | null
): string | null {
  switch (kind) {
    case "race_v4":
      return "Bộ chọn V4 · 7 Tộc";
    case "robux_120h":
      return "Quét GP · Thuế 30%";
    case "blind_bag":
      return "Xé Túi Mù 8 Túi";
    case "level_journey":
      return "Chọn lộ trình Sea";
    case "currency_slider":
      return "Chọn Beli / Frag";
    case "mastery_raid":
      return "Chọn Mastery / Raid";
    case "bounty_scale":
      return "Chọn mốc Bounty";
    case "haki_ken":
      return "Chọn màu Haki / Ken";
    case "gift_gamepass_board":
      return "Chọn Gift · 0% MK";
    case "fruit_rarity_board":
      return "Bảng trái theo hiếm";
    case "weapon_quest_board":
      return "Chọn vũ khí / Quest";
    default:
      return null;
  }
}

export interface LevelStageMeta {
  slug: string;
  code: string;
  rangeLabel: string;
  seaLabel: string;
  bonusBeli: string;
  highlight?: string;
}

export const LEVEL_JOURNEY_STAGES: readonly LevelStageMeta[] = [
  {
    slug: "bf-cay-level-1-700",
    code: "SEA 1",
    rangeLabel: "Lv 1 → 700",
    seaLabel: "Mở khóa Sea 2",
    bonusBeli: "+10M Beli",
  },
  {
    slug: "bf-cay-level-700-1500",
    code: "SEA 2",
    rangeLabel: "Lv 700 → 1500",
    seaLabel: "Mở khóa Sea 3",
    bonusBeli: "+20M Beli",
  },
  {
    slug: "bf-cay-level-1500-max",
    code: "SEA 3",
    rangeLabel: "Lv 1500 → 2800",
    seaLabel: "Chạm mốc Max Sea 3",
    bonusBeli: "+50M Beli",
  },
  {
    slug: "bf-cay-level-1-max",
    code: "TRỌN GÓI",
    rangeLabel: "Lv 1 → Max 2800",
    seaLabel: "Xuyên 3 Sea · Tiết kiệm 30K",
    bonusBeli: "+80M Beli",
    highlight: "Bán chạy nhất",
  },
  {
    slug: "bf-nhiem-vu-an-2800-3000",
    code: "BÍ ẨN",
    rangeLabel: "Lv 2800 → 3000",
    seaLabel: "40 bí mật đảo Sea 1",
    bonusBeli: "Max 3000",
  },
] as const;

export interface BountyStageMeta {
  slug: string;
  amountLabel: string;
  titleUnlock: string;
  pvpPerk: string;
  fillPercent: number;
}

export const BOUNTY_PROGRESSION_STAGES: readonly BountyStageMeta[] = [
  {
    slug: "bf-bounty-1m",
    amountLabel: "+1M",
    titleUnlock: "Khởi động PvP",
    pvpPerk: "Tăng công & thủ PvP cơ bản",
    fillPercent: 18,
  },
  {
    slug: "bf-bounty-5m",
    amountLabel: "+5M",
    titleUnlock: "Thợ săn Sea 3",
    pvpPerk: "Buff công thủ rõ rệt · Giảm 16%",
    fillPercent: 38,
  },
  {
    slug: "bf-bounty-10m",
    amountLabel: "+10M",
    titleUnlock: "Warlord of the Sea",
    pvpPerk: "Mở khóa gọi Sea Beast đồng minh",
    fillPercent: 58,
  },
  {
    slug: "bf-bounty-20m",
    amountLabel: "+20M",
    titleUnlock: "Emperor / Fleet Admiral",
    pvpPerk: "Buff sát thương & giáp vượt trội",
    fillPercent: 80,
  },
  {
    slug: "bf-bounty-30m",
    amountLabel: "30M MAX",
    titleUnlock: "Pirate King / Grand Admiral",
    pvpPerk: "Max Buff +22.5% ATK / +24.5% DEF",
    fillPercent: 100,
  },
] as const;

export interface HakiSwatchMeta {
  slug: string;
  shortName: string;
  subtitle: string;
  swatchClass: string;
}

export const HAKI_KEN_SWATCHES: readonly HakiSwatchMeta[] = [
  {
    slug: "bf-combo-5000-ne-ken-v2",
    shortName: "Combo 5K Né + Ken V2",
    subtitle: "Tiết kiệm · Nhìn đồ đối thủ",
    swatchClass: "bg-gradient-to-r from-sky-500 to-indigo-600",
  },
  {
    slug: "bf-haki-legend",
    shortName: "Haki Legend (x1)",
    subtitle: "Trắng / Đỏ / Xanh · Gọi Indra",
    swatchClass: "bg-gradient-to-r from-slate-200 via-rose-500 to-sky-400",
  },
  {
    slug: "bf-haki-dragon",
    shortName: "Haki Dragon",
    subtitle: "Màu Haki Rồng Update",
    swatchClass: "bg-gradient-to-r from-orange-500 to-red-600",
  },
  {
    slug: "bf-haki-rainbow",
    shortName: "Haki Rainbow",
    subtitle: "Cầu vồng · Điều kiện Draco V3",
    swatchClass:
      "bg-gradient-to-r from-rose-500 via-amber-400 via-emerald-400 to-indigo-500",
  },
  {
    slug: "bf-cay-5000-diem-ne",
    shortName: "5.000 Điểm Né",
    subtitle: "Max 8 lượt né Ken EXP",
    swatchClass: "bg-sky-600",
  },
  {
    slug: "bf-quan-sat-v2",
    shortName: "Up Quan Sát V2",
    subtitle: "Cho acc đã đủ 5K Né",
    swatchClass: "bg-emerald-600",
  },
] as const;

export interface CurrencyParsedItem {
  kind: "beli" | "fragment";
  amountNum: number;
  amountLabel: string;
  unitRateLabel: string;
}

export function parseCurrencyVariant(
  sibling: Pick<ProductVariantSibling, "slug" | "name" | "variant_label" | "price">
): CurrencyParsedItem | null {
  const text = `${sibling.slug} ${sibling.variant_label} ${sibling.name}`;
  const beliMatch = text.match(/(\d+)\s*m\b/i);
  if (/\bbeli\b/i.test(text) && beliMatch?.[1]) {
    const millions = Number.parseInt(beliMatch[1], 10);
    if (millions > 0) {
      const perM = Math.round(sibling.price / millions);
      return {
        kind: "beli",
        amountNum: millions,
        amountLabel: `${millions}M Beli`,
        unitRateLabel: `${(perM / 1_000).toFixed(1).replace(/\.0$/, "")}K / 1M`,
      };
    }
  }
  const fragMatch = text.match(/(\d+)\s*k\b/i);
  if (/\b(frag|fragment)\b/i.test(text) && fragMatch?.[1]) {
    const thousands = Number.parseInt(fragMatch[1], 10);
    if (thousands > 0) {
      const perK = Math.round(sibling.price / thousands);
      return {
        kind: "fragment",
        amountNum: thousands,
        amountLabel: `${thousands}K Frag`,
        unitRateLabel: `${(perK / 1_000).toFixed(1).replace(/\.0$/, "")}K / 1K`,
      };
    }
  }
  return null;
}

export type FruitRarityTier = "mythical" | "legendary" | "rare";

const MYTHICAL_RE =
  /\b(dragon|kitsune|yeti|leopard|spirit|control|venom|shadow|dough|mochi|t-?rex|mammoth|gravity|gas|tiger|mythical)\b/i;
const LEGENDARY_RE =
  /\b(portal|buddha|phat to|phật tổ|rumble|lightning|pain|blizzard|phoenix|sound|spider|love|quake|creation|legendary)\b/i;

export function classifyFruitRarity(
  sibling: Pick<ProductVariantSibling, "slug" | "name" | "variant_label">
): FruitRarityTier {
  const blob = `${sibling.slug} ${sibling.variant_label} ${sibling.name}`;
  if (MYTHICAL_RE.test(blob)) return "mythical";
  if (LEGENDARY_RE.test(blob)) return "legendary";
  return "rare";
}

export type MasteryRaidBucket = "mas_weapon" | "mas_fruit" | "raid";

export function classifyMasteryRaidBucket(
  sibling: Pick<ProductVariantSibling, "slug" | "name" | "variant_label">
): MasteryRaidBucket {
  const blob = `${sibling.slug} ${sibling.variant_label} ${sibling.name}`.toLowerCase();
  if (blob.includes("raid")) return "raid";
  if (blob.includes("trai") || blob.includes("trái") || blob.includes("fruit")) {
    return "mas_fruit";
  }
  return "mas_weapon";
}

export type GiftGamepassBucket = "gamepass" | "scrolls_exp" | "bundles";

export function classifyGiftGamepassBucket(
  sibling: Pick<ProductVariantSibling, "slug" | "name" | "variant_label">
): GiftGamepassBucket {
  const blob = `${sibling.slug} ${sibling.variant_label} ${sibling.name}`.toLowerCase();
  if (
    blob.includes("bundle") ||
    blob.includes("chromatic") ||
    blob.includes("box") ||
    blob.includes("hộp") ||
    blob.includes("hop")
  ) {
    return "bundles";
  }
  if (blob.includes("scroll") || blob.includes("exp")) {
    return "scrolls_exp";
  }
  return "gamepass";
}

export type WeaponQuestBucket = "weapons" | "fighting" | "boss_quest" | "update";

export function classifyWeaponQuestBucket(
  sibling: Pick<ProductVariantSibling, "slug" | "name" | "variant_label">
): WeaponQuestBucket {
  const blob = `${sibling.slug} ${sibling.variant_label} ${sibling.name}`.toLowerCase();
  if (
    blob.includes("u26") ||
    blob.includes("u27") ||
    blob.includes("tyrant") ||
    blob.includes("update 26") ||
    blob.includes("update 27")
  ) {
    return "update";
  }
  if (
    blob.includes("godhuman") ||
    blob.includes("sanguine") ||
    blob.includes("superhuman") ||
    blob.includes("death step") ||
    blob.includes("sharkman") ||
    blob.includes("electric claw") ||
    blob.includes("dragon talon") ||
    blob.includes("võ ") ||
    blob.includes("vo-")
  ) {
    return "fighting";
  }
  if (
    blob.includes("boss") ||
    blob.includes("levi") ||
    blob.includes("dao-cao") ||
    blob.includes("đảo cáo") ||
    blob.includes("indra") ||
    blob.includes("dough king") ||
    blob.includes("sea beast") ||
    blob.includes("vua biển") ||
    blob.includes("nguyệt thạch") ||
    blob.includes("tim ")
  ) {
    return "boss_quest";
  }
  return "weapons";
}

export function extractRobuxTagFromText(text: string): string | null {
  const m = text.match(/(\d[\d.,]*)\s*R\$/i);
  return m?.[1] ? `${m[1]} R$` : null;
}

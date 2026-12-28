import {
  calcNetRobuxFromGamepassPrice,
  calcRobux120hGamepassPrice,
  ROBUX_120H_PACKAGE_SPECS,
  type RobloxScannedGamePass,
} from "@/lib/roblox/gamepass";

const ROBLOX_USERNAME_REGEX = /^[A-Za-z0-9_]{3,20}$/;
const ROBLOX_PROFILE_URL_REGEX =
  /(?:https?:\/\/)?(?:www\.|web\.)?roblox\.com\/(?:[a-z]{2}\/)?users\/(\d{1,15})(?:\/|$|\?|#)/i;
const BARE_NUMERIC_ID_REGEX = /^\d{1,15}$/;

export type ParsedRobloxAccountQuery =
  | { kind: "id"; userId: number }
  | { kind: "username"; username: string };

/**
 * Parses a Roblox username (`@asimo3089` or `asimo3089`), numeric User ID (`2837719`),
 * or full Roblox profile URL (`https://www.roblox.com/users/2837719/profile`).
 */
export function parseRobloxAccountQuery(
  raw: unknown
): ParsedRobloxAccountQuery | null {
  if (typeof raw === "number" && Number.isSafeInteger(raw) && raw > 0) {
    return { kind: "id", userId: raw };
  }
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300) return null;

  const profileMatch = ROBLOX_PROFILE_URL_REGEX.exec(trimmed);
  if (profileMatch?.[1]) {
    const id = Number(profileMatch[1]);
    return Number.isSafeInteger(id) && id > 0 ? { kind: "id", userId: id } : null;
  }

  if (BARE_NUMERIC_ID_REGEX.test(trimmed)) {
    const id = Number(trimmed);
    return Number.isSafeInteger(id) && id > 0 ? { kind: "id", userId: id } : null;
  }

  const cleanUsername = trimmed.replace(/^@+/, "");
  if (ROBLOX_USERNAME_REGEX.test(cleanUsername)) {
    return { kind: "username", username: cleanUsername };
  }

  return null;
}

export interface RobloxAccountScanProfile {
  id: number;
  username: string;
  displayName: string;
  description: string;
  created: string | null;
  isBanned: boolean;
  hasVerifiedBadge: boolean;
  profileUrl: string;
  avatarHeadshotUrl: string | null;
  avatarHeadshotDataUrl: string | null;
  avatarFullUrl: string | null;
  avatarFullDataUrl: string | null;
}

export interface RobloxAccountScanStats {
  friendsCount: number | null;
  followersCount: number | null;
  followingsCount: number | null;
  canViewInventory: boolean | null;
}

export interface RobloxAccountPresence {
  status: "offline" | "online" | "in_game" | "in_studio" | "unknown";
  lastLocation: string | null;
}

export interface RobloxAccountScanResult {
  profile: RobloxAccountScanProfile;
  stats: RobloxAccountScanStats;
  presence: RobloxAccountPresence;
  gamesCount: number;
  gamePasses: RobloxScannedGamePass[];
  cached?: boolean;
}

export function formatRobloxAccountAge(
  createdIso: string | null | undefined,
  nowMs = Date.now()
): { createdDateText: string; ageText: string; totalDays: number } | null {
  if (!createdIso) return null;
  const createdMs = Date.parse(createdIso);
  if (!Number.isFinite(createdMs) || createdMs > nowMs) return null;

  const createdDate = new Date(createdMs);
  const dd = String(createdDate.getUTCDate()).padStart(2, "0");
  const mm = String(createdDate.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = createdDate.getUTCFullYear();
  const createdDateText = `${dd}/${mm}/${yyyy}`;

  const totalDays = Math.max(0, Math.floor((nowMs - createdMs) / 86_400_000));
  const years = Math.floor(totalDays / 365);
  const months = Math.floor((totalDays % 365) / 30);
  const remDays = totalDays % 30;

  let ageText: string;
  if (years > 0 && months > 0) {
    ageText = `${years} năm ${months} tháng`;
  } else if (years > 0) {
    ageText = `${years} năm`;
  } else if (months > 0) {
    ageText = `${months} tháng ${remDays > 0 ? `${remDays} ngày` : ""}`.trim();
  } else {
    ageText = `${Math.max(1, totalDays)} ngày`;
  }

  return { createdDateText, ageText, totalDays };
}

export interface Robux120hEstimate {
  robuxGross: number;
  taxDeducted: number;
  robuxNet: number;
  ratePer100: number;
  estimatedVnd: number;
  recommendedSlug: string;
  recommendedLabel: string;
}

/**
 * Estimates Shop ZeroxHL r20 Robux 120h (chưa qua thuế) pricing & payout for any custom Robux amount.
 * - < 1.000 R$: 22K / 100R$
 * - 1.000 – 4.999 R$: 21K / 100R$
 * - >= 5.000 R$: 20K / 100R$
 */
export function estimateRobux120hVnd(rawGrossRobux: number): Robux120hEstimate {
  const robuxGross = Number.isFinite(rawGrossRobux)
    ? Math.max(0, Math.min(1_000_000, Math.floor(rawGrossRobux)))
    : 0;
  const robuxNet = calcNetRobuxFromGamepassPrice(robuxGross);
  const taxDeducted = Math.max(0, robuxGross - robuxNet);

  const ratePer100 =
    robuxGross >= 5_000 ? 20_000 : robuxGross >= 1_000 ? 21_000 : 22_000;
  const estimatedVnd = Math.round((robuxGross / 100) * ratePer100);

  let recommended = ROBUX_120H_PACKAGE_SPECS[0]!;
  for (const spec of ROBUX_120H_PACKAGE_SPECS) {
    if (robuxGross >= spec.robuxGross) {
      recommended = spec;
    }
  }

  return {
    robuxGross,
    taxDeducted,
    robuxNet,
    ratePer100,
    estimatedVnd,
    recommendedSlug: recommended.slug,
    recommendedLabel: `Gói ${recommended.robuxGross.toLocaleString("vi-VN")} R$ (${(recommended.priceVnd / 1000).toLocaleString("vi-VN")}K)`,
  };
}

export function estimateGamepassForTargetNet(rawNetRobux: number): {
  targetNet: number;
  requiredGamepassPrice: number;
  taxDeducted: number;
  actualNet: number;
  estimate: Robux120hEstimate;
} {
  const targetNet = Number.isFinite(rawNetRobux)
    ? Math.max(0, Math.min(700_000, Math.floor(rawNetRobux)))
    : 0;
  const requiredGamepassPrice = calcRobux120hGamepassPrice(targetNet);
  const actualNet = calcNetRobuxFromGamepassPrice(requiredGamepassPrice);
  const taxDeducted = Math.max(0, requiredGamepassPrice - actualNet);
  return {
    targetNet,
    requiredGamepassPrice,
    taxDeducted,
    actualNet,
    estimate: estimateRobux120hVnd(requiredGamepassPrice),
  };
}

export interface BloxFruitBeliSpec {
  id: string;
  name: string;
  vnName: string;
  rarity: "Mythical" | "Legendary" | "Rare" | "Uncommon" | "Common";
  beli: number;
  chestSlug?: string;
}

/**
 * Verified Blox Fruits NPC Beli values aligned with Shop ZeroxHL's Chest Fruits catalog
 * plus common filler fruits used when balancing the 40% trade limit.
 */
export const BLOX_FRUITS_TRADE_FRUITS: readonly BloxFruitBeliSpec[] = [
  { id: "dragon", name: "Dragon", vnName: "Rồng", rarity: "Mythical", beli: 15_000_000, chestSlug: "bf-ruong-dragon" },
  { id: "control", name: "Control", vnName: "Kiểm Soát", rarity: "Mythical", beli: 9_000_000, chestSlug: "bf-ruong-control" },
  { id: "kitsune", name: "Kitsune", vnName: "Cáo Chín Đuôi", rarity: "Mythical", beli: 8_000_000, chestSlug: "bf-ruong-kitsune" },
  { id: "magnet", name: "Magnet", vnName: "Nam Châm", rarity: "Mythical", beli: 6_000_000, chestSlug: "bf-ruong-magnet" },
  { id: "venom", name: "Venom", vnName: "Độc Dược", rarity: "Mythical", beli: 6_000_000, chestSlug: "bf-ruong-venom" },
  { id: "yeti", name: "Yeti", vnName: "Người Tuyết", rarity: "Mythical", beli: 5_000_000, chestSlug: "bf-ruong-yeti" },
  { id: "leopard", name: "Tiger / Leopard", vnName: "Hổ / Báo", rarity: "Mythical", beli: 5_000_000, chestSlug: "bf-ruong-leopard" },
  { id: "spirit", name: "Spirit", vnName: "Linh Hồn", rarity: "Mythical", beli: 3_400_000, chestSlug: "bf-ruong-spirit" },
  { id: "gas", name: "Gas", vnName: "Khí Gas", rarity: "Mythical", beli: 3_200_000, chestSlug: "bf-ruong-gas" },
  { id: "shadow", name: "Shadow", vnName: "Bóng Tối", rarity: "Mythical", beli: 2_900_000, chestSlug: "bf-ruong-shadow" },
  { id: "dough", name: "Dough", vnName: "Mochi", rarity: "Mythical", beli: 2_800_000, chestSlug: "bf-ruong-dough" },
  { id: "trex", name: "T-Rex", vnName: "Khủng Long", rarity: "Mythical", beli: 2_700_000, chestSlug: "bf-ruong-trex" },
  { id: "mammoth", name: "Mammoth", vnName: "Voi Ma Mút", rarity: "Mythical", beli: 2_700_000, chestSlug: "bf-ruong-mammoth" },
  { id: "gravity", name: "Gravity", vnName: "Trọng Lực", rarity: "Mythical", beli: 2_500_000, chestSlug: "bf-ruong-gravity" },
  { id: "blizzard", name: "Blizzard", vnName: "Bão Tuyết", rarity: "Legendary", beli: 2_400_000, chestSlug: "bf-ruong-blizzard" },
  { id: "pain", name: "Pain", vnName: "Paw / Đau Đớn", rarity: "Legendary", beli: 2_300_000, chestSlug: "bf-ruong-pain" },
  { id: "rumble", name: "Rumble / Lightning", vnName: "Sấm Sét", rarity: "Legendary", beli: 2_100_000, chestSlug: "bf-ruong-rumble" },
  { id: "portal", name: "Portal", vnName: "Cổng Dịch Chuyển", rarity: "Legendary", beli: 1_900_000, chestSlug: "bf-ruong-portal" },
  { id: "phoenix", name: "Phoenix", vnName: "Phượng Hoàng", rarity: "Legendary", beli: 1_800_000, chestSlug: "bf-ruong-phoenix" },
  { id: "sound", name: "Sound", vnName: "Âm Thanh", rarity: "Legendary", beli: 1_700_000, chestSlug: "bf-ruong-sound" },
  { id: "spider", name: "Spider", vnName: "Nhện (Trái bù)", rarity: "Legendary", beli: 1_500_000 },
  { id: "love", name: "Love", vnName: "Tình Yêu (Trái bù)", rarity: "Legendary", beli: 1_300_000 },
  { id: "buddha", name: "Buddha", vnName: "Phật Tổ", rarity: "Legendary", beli: 1_200_000, chestSlug: "bf-ruong-buddha" },
  { id: "quake", name: "Quake", vnName: "Chấn Động (Trái bù)", rarity: "Legendary", beli: 1_000_000 },
  { id: "magma", name: "Magma", vnName: "Dung Nham (Trái bù)", rarity: "Rare", beli: 960_000 },
  { id: "ghost", name: "Ghost", vnName: "Ma (Trái bù)", rarity: "Rare", beli: 940_000 },
  { id: "rubber", name: "Rubber", vnName: "Cao Su (Trái bù)", rarity: "Rare", beli: 750_000 },
  { id: "light", name: "Light", vnName: "Ánh Sáng (Trái bù)", rarity: "Rare", beli: 650_000 },
  { id: "dark", name: "Dark", vnName: "Bóng Tối (Trái bù)", rarity: "Uncommon", beli: 500_000 },
  { id: "ice", name: "Ice", vnName: "Băng (Trái bù)", rarity: "Uncommon", beli: 350_000 },
  { id: "flame", name: "Flame", vnName: "Lửa (Trái bù)", rarity: "Uncommon", beli: 250_000 },
] as const;

export interface BloxFruitsTrade40Evaluation {
  wantTotalBeli: number;
  offerTotalBeli: number;
  diffBeli: number;
  diffPercent: number;
  minRequiredOfferBeli: number;
  shortfallBeli: number;
  isValid: boolean;
  status: "empty" | "valid" | "offer_too_low" | "offer_too_high";
}

/**
 * In Blox Fruits trading (Cafe Sea 2 / Mansion Sea 3), the absolute Beli difference
 * between both sides must be <= 40% of the higher side (i.e. lower >= 60% of higher).
 */
export function evaluateBloxFruitsTrade40(
  wantTotalBeli: number,
  offerTotalBeli: number
): BloxFruitsTrade40Evaluation {
  const want = Math.max(0, Math.floor(wantTotalBeli));
  const offer = Math.max(0, Math.floor(offerTotalBeli));
  const minRequiredOfferBeli = Math.ceil(want * 0.6);

  if (want === 0 && offer === 0) {
    return {
      wantTotalBeli: 0,
      offerTotalBeli: 0,
      diffBeli: 0,
      diffPercent: 0,
      minRequiredOfferBeli: 0,
      shortfallBeli: 0,
      isValid: false,
      status: "empty",
    };
  }

  const higher = Math.max(want, offer);
  const diffBeli = Math.abs(want - offer);
  const diffPercent = higher > 0 ? Math.round((diffBeli / higher) * 1000) / 10 : 0;
  const isValid = want > 0 && offer > 0 && diffBeli <= Math.floor(higher * 0.4);

  let status: BloxFruitsTrade40Evaluation["status"] = "valid";
  if (want === 0 || offer === 0 || offer < minRequiredOfferBeli) {
    status = "offer_too_low";
  } else if (!isValid && offer > want) {
    status = "offer_too_high";
  }

  const shortfallBeli =
    offer < minRequiredOfferBeli ? minRequiredOfferBeli - offer : 0;

  return {
    wantTotalBeli: want,
    offerTotalBeli: offer,
    diffBeli,
    diffPercent,
    minRequiredOfferBeli,
    shortfallBeli,
    isValid,
    status,
  };
}

export interface BloxFruitsLevelAnalysis {
  level: number;
  sea: 1 | 2 | 3;
  seaName: string;
  canTradeChestFruit: boolean;
  levelsToSea2: number;
  levelsToSea3: number;
  levelsToMax: number;
  progressPercent: number;
  recommendedSlug: string;
  recommendedName: string;
  recommendedNote: string;
}

export const BLOX_FRUITS_MAX_LEVEL = 2_800;

export function analyzeBloxFruitsLevel(rawLevel: number): BloxFruitsLevelAnalysis {
  const level = Number.isFinite(rawLevel)
    ? Math.max(1, Math.min(BLOX_FRUITS_MAX_LEVEL, Math.floor(rawLevel)))
    : 1;

  const sea: 1 | 2 | 3 = level < 700 ? 1 : level < 1_500 ? 2 : 3;
  const seaName =
    sea === 1
      ? "Sea 1 (Lv 1 – 699)"
      : sea === 2
        ? "Sea 2 (Lv 700 – 1.499)"
        : "Sea 3 (Lv 1.500 – 2.800)";

  const levelsToSea2 = Math.max(0, 700 - level);
  const levelsToSea3 = Math.max(0, 1_500 - level);
  const levelsToMax = Math.max(0, BLOX_FRUITS_MAX_LEVEL - level);
  const progressPercent = Math.min(
    100,
    Math.round((level / BLOX_FRUITS_MAX_LEVEL) * 100)
  );

  let recommendedSlug = "bf-cay-level-1-max";
  let recommendedName = "Cày Level 1 → Max (170K)";
  let recommendedNote = "Tặng +80M Beli (~280K) — tiết kiệm hơn đặt lẻ từng Sea.";

  if (level >= BLOX_FRUITS_MAX_LEVEL) {
    recommendedSlug = "bf-combo-gat-can-full-v4";
    recommendedName = "Nâng Tộc V4 · Combo Gạt Cần + Full V4 (170K)";
    recommendedNote = "Nick đã Max Level 2800 — sẵn sàng lên Tộc V4, CDK & săn Bounty!";
  } else if (level >= 1_500) {
    recommendedSlug = "bf-cay-level-1500-max";
    recommendedName = "Cày Level Sea 3 · 1500 → Max (100K)";
    recommendedNote = "Tặng kèm +50M Beli (~190K) khi cày xong Sea 3.";
  } else if (level >= 700) {
    recommendedSlug = "bf-cay-level-700-1500";
    recommendedName = "Cày Level Sea 2 · 700 → 1500 (50K)";
    recommendedNote = "Tặng kèm +20M Beli (~95K) + mở khóa sang Sea 3.";
  } else if (level > 150) {
    recommendedSlug = "bf-cay-level-1-700";
    recommendedName = "Cày Level Sea 1 · 1 → 700 (40K)";
    recommendedNote = "Tặng kèm +10M Beli (~50K) + mở khóa Trade tại Cafe Sea 2.";
  }

  return {
    level,
    sea,
    seaName,
    canTradeChestFruit: level >= 700,
    levelsToSea2,
    levelsToSea3,
    levelsToMax,
    progressPercent,
    recommendedSlug,
    recommendedName,
    recommendedNote,
  };
}

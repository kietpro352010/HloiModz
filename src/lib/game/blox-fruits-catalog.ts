import type {
  GameServiceType,
  ProductCustomSpecItem,
  ServiceFieldConfig,
  VolumeTierConfig,
} from "@/lib/supabase/types";

export const BLOX_FRUITS_CATEGORY_SLUG = "roblox-blox-fruits";
export const BLOX_FRUITS_CATALOG_VERSION = "2026-12-26-r16";
export const ROBUX_RATE_VND_PER_100 = 25_000;
export const ROBUX_RATE_VND_PER_UNIT = 250;

export function calcRobuxItemVnd(robuxCost: number): number {
  return Math.ceil((robuxCost * ROBUX_RATE_VND_PER_UNIT) / 1_000) * 1_000;
}

function buildRobuxGiftVolumeTiers(price: number): readonly VolumeTierConfig[] {
  const tier2 = Math.floor((price * 0.96) / 1_000) * 1_000;
  const tier3 = Math.floor((price * 0.94) / 1_000) * 1_000;
  const tiers: VolumeTierConfig[] = [];
  if (tier2 > 0 && tier2 < price) {
    tiers.push({ min_qty: 2, unit_price: tier2 });
  }
  if (tier3 > 0 && tier3 < tier2) {
    tiers.push({ min_qty: 3, unit_price: tier3 });
  }
  return tiers;
}

function buildChestFruitVolumeTiers(price: number): readonly VolumeTierConfig[] {
  const tier2 = Math.floor((price * 0.95) / 1_000) * 1_000;
  const tier3 = Math.floor((price * 0.92) / 1_000) * 1_000;
  const tiers: VolumeTierConfig[] = [];
  if (tier2 > 0 && tier2 < price) {
    tiers.push({ min_qty: 2, unit_price: tier2 });
  }
  if (tier3 > 0 && tier3 < tier2) {
    tiers.push({ min_qty: 3, unit_price: tier3 });
  }
  return tiers;
}

export type BloxFruitsGroupIconKey =
  | "level"
  | "beli"
  | "mastery"
  | "weapons"
  | "race_v4"
  | "draco"
  | "acc_random"
  | "robux"
  | "gamepass"
  | "perm_fruit"
  | "chest_fruit";

export interface BloxFruitsServicePackageSeed {
  slug: string;
  name: string;
  variantLabel: string;
  variantSortOrder: number;
  isPrimaryCard: boolean;
  price: number;
  originalPrice?: number | null;
  badgeText?: string | null;
  isFeatured?: boolean;
  productMode?: "service" | "paid_auto";
  gameServiceType?: Extract<
    GameServiceType,
    "boosting" | "item" | "account_random"
  >;
  thumbnailUrl?: string | null;
  galleryUrls?: readonly string[];
  volumeTiers?: readonly VolumeTierConfig[];
  shortDescription: string;
  description: string;
  slaHours: number;
  slaLabel: string;
  servicePrerequisite: string;
  prePurchaseNote: string;
  customSpecs: readonly ProductCustomSpecItem[];
  serviceFields: readonly ServiceFieldConfig[];
  allowMultiQuantity?: boolean;
}

export interface BloxFruitsServiceGroupSeed {
  id: string;
  variantGroup: string | null;
  title: string;
  shortTitle: string;
  icon: BloxFruitsGroupIconKey;
  thumbnailUrl: string;
  galleryUrls: readonly string[];
  summary: string;
  accentTone: "amber" | "blue" | "sky" | "emerald" | "rose" | "indigo";
  sortOrderBase: number;
  packages: readonly BloxFruitsServicePackageSeed[];
}

export const BLOX_FRUITS_BASE_ACCOUNT_FIELDS: readonly ServiceFieldConfig[] = [
  {
    id: "game_username",
    label: "Tài khoản Roblox (Username)",
    placeholder: "Tên đăng nhập Roblox (không nhập tên hiển thị)",
    required: true,
  },
  {
    id: "game_password",
    label: "Mật khẩu Roblox",
    placeholder: "Mật khẩu Roblox (phân biệt HOA/thường)",
    required: true,
  },
  {
    id: "backup_code",
    label: "Mã dự phòng 2FA (Backup Code)",
    placeholder: "2–3 mã dự phòng nếu bật 2FA (tùy chọn)",
    required: false,
  },
] as const;

export const BLOX_FRUITS_MASTERY_FIELDS: readonly ServiceFieldConfig[] = [
  ...BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
  {
    id: "mastery_target",
    label: "Tên Vũ khí / Trái ác quỷ cần cày Mastery",
    placeholder: "VD: Cursed Dual Katana, Soul Guitar, Kitsune, Dough...",
    required: true,
  },
] as const;

export const BLOX_FRUITS_RAID_FIELDS: readonly ServiceFieldConfig[] = [
  ...BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
  {
    id: "raid_fruit_name",
    label: "Trái ác quỷ đang ăn cần Raid thức tỉnh",
    placeholder: "VD: Buddha, Magma, Ice, Light, Dough (Mochi)...",
    required: true,
  },
] as const;

export const BLOX_FRUITS_RACE_FIELDS: readonly ServiceFieldConfig[] = [
  ...BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
  {
    id: "current_race_info",
    label: "Tộc hiện tại / Loại Gear muốn lắp (tùy chọn)",
    placeholder: "VD: Tộc Cá V3 đã gạt cần, muốn lắp Gear Đỏ / Xanh...",
    required: false,
  },
] as const;

export const BLOX_FRUITS_ROBUX_120H_FIELDS: readonly ServiceFieldConfig[] = [
  {
    id: "game_username",
    label: "Tài khoản Roblox nhận Robux (Username)",
    placeholder: "Nhập đúng Username Roblox (không cần mật khẩu)",
    required: true,
  },
  {
    id: "gamepass_link",
    label: "Link Gamepass Roblox đã tạo (hoặc Tên Experience)",
    placeholder:
      "https://www.roblox.com/game-pass/... (đã đặt đúng giá sau thuế 30%)",
    required: true,
  },
] as const;

export const BLOX_FRUITS_GIFT_UID_FIELDS: readonly ServiceFieldConfig[] = [
  {
    id: "game_username",
    label: "Tài khoản Roblox nhận quà (Username)",
    placeholder: "Nhập đúng Username Roblox (không yêu cầu mật khẩu)",
    required: true,
  },
  {
    id: "gift_delivery_mode",
    label: "Hình thức nhận quà (tùy chọn)",
    placeholder: "VD: Gift dùng ngay hoặc Bỏ vào Rương để Trade",
    required: false,
  },
] as const;

export const BLOX_FRUITS_CHEST_FRUIT_FIELDS: readonly ServiceFieldConfig[] = [
  {
    id: "game_username",
    label: "Tài khoản Roblox nhận trái (Username)",
    placeholder: "Nhập đúng Username Roblox (Sea 2 · Lv 700+, không cần MK)",
    required: true,
  },
  {
    id: "trade_sea_note",
    label: "Khu vực Trade & Khung giờ nhận (tùy chọn)",
    placeholder: "VD: Trade Cafe Sea 2 / Mansion Sea 3, rảnh lúc 20h",
    required: false,
  },
] as const;

const DEFAULT_BOOSTING_NOTE =
  "Không đăng nhập game khi đơn đang xử lý. Sau khi nhận ảnh bàn giao hoàn tất, vui lòng đổi lại mật khẩu Roblox.";

const DEFAULT_ACC_RANDOM_NOTE =
  "Trả TK|MK tự động 24/7 ngay tại mục Đơn hàng. Nên quay video mở acc và đổi mật khẩu bảo mật ngay sau khi đăng nhập.";

const DEFAULT_ROBUX_120H_NOTE =
  "Tạo sẵn Gamepass đúng giá yêu cầu (đã tính thuế 30% của Roblox) và bật Item for Sale. Không hỏi mật khẩu; Robux về sau 120 giờ (5 ngày).";

const DEFAULT_GIFT_ITEM_NOTE =
  "Chỉ cần nhập đúng Username Roblox nhận quà — không hỏi mật khẩu. Hỗ trợ Gift dùng ngay hoặc cất Rương Trade (08:00 – 23:00 GMT+7).";

const DEFAULT_CHEST_FRUIT_NOTE =
  "Chỉ cần nhập đúng Username Roblox — không hỏi mật khẩu. Yêu cầu tài khoản đạt Sea 2 (Lv 700+), còn trống slot rương cho trái cần mua và có sẵn trái rác bù chênh lệch ≤ 40% khi Trade tại Cafe Sea 2 / Mansion Sea 3.";

function buildBoostingDescription(opts: {
  summary: string;
  highlights: readonly string[];
  requirement: string;
  slaLabel: string;
}): string {
  return [
    `**${opts.summary}**`,
    ...opts.highlights.map((line) => `- ${line}`),
    `- **Yêu cầu:** ${opts.requirement}`,
    `- **Dự kiến:** ${opts.slaLabel}`,
  ].join("\n");
}

function buildRobux120hDescription(opts: {
  robuxReceive: number;
  gamepassPrice: number;
  rateLabel: string;
  extraNote?: string;
}): string {
  const receiveFmt = opts.robuxReceive.toLocaleString("vi-VN");
  const gpFmt = opts.gamepassPrice.toLocaleString("vi-VN");
  return [
    `**Nhận thực ${receiveFmt} Robux · ${opts.rateLabel}**`,
    `- Tạo Gamepass giá **${gpFmt} Robux** (đã tính thuế 30%) và bật *Item for Sale*.`,
    `- **Không hỏi mật khẩu** — duyệt mua sau 15 phút – 2 giờ, Robux về sau **120 giờ (5 ngày)**.`,
    ...(opts.extraNote ? [`- ${opts.extraNote}`] : []),
  ].join("\n");
}

function buildGiftItemDescription(opts: {
  title: string;
  robuxCost: number;
  highlights: readonly string[];
}): string {
  const robuxFmt = opts.robuxCost.toLocaleString("vi-VN");
  return [
    `**${opts.title} (${robuxFmt} Robux · Rate 25K/100R$)**`,
    `- Gift qua **Username Roblox**, không hỏi mật khẩu.`,
    ...opts.highlights.map((line) => `- ${line}`),
  ].join("\n");
}

function createPermFruitPackage(opts: {
  slug: string;
  fruitLabel: string;
  vnLabel: string;
  rarity: "Mythical" | "Legendary" | "Rare" | "Uncommon" | "Common";
  robuxCost: number;
  roleSummary: string;
  variantSortOrder: number;
  isPrimaryCard?: boolean;
  isFeatured?: boolean;
  badgeText?: string | null;
  customSpecs?: readonly ProductCustomSpecItem[];
}): BloxFruitsServicePackageSeed {
  const price = calcRobuxItemVnd(opts.robuxCost);
  const robuxFmt = opts.robuxCost.toLocaleString("vi-VN");
  const volumeTiers = buildRobuxGiftVolumeTiers(price);
  return {
    slug: opts.slug,
    name: `Trái Vĩnh Viễn Blox Fruits · Perm ${opts.fruitLabel} (${opts.vnLabel})`,
    variantLabel: `Perm ${opts.fruitLabel} (${robuxFmt}R$)`,
    variantSortOrder: opts.variantSortOrder,
    isPrimaryCard: Boolean(opts.isPrimaryCard),
    price,
    badgeText: opts.badgeText ?? null,
    isFeatured: Boolean(opts.isFeatured),
    gameServiceType: "item",
    allowMultiQuantity: true,
    volumeTiers,
    shortDescription: `Perm ${opts.fruitLabel} (${opts.vnLabel} · ${robuxFmt}R$) — Gift trực tiếp qua Username, đổi trái vĩnh viễn mọi lúc. Mua nhiều giảm -4% (x2) / -6% (x3).`,
    description: buildGiftItemDescription({
      title: `Trái Vĩnh Viễn ${opts.fruitLabel} (${opts.vnLabel})`,
      robuxCost: opts.robuxCost,
      highlights: [
        `Độ hiếm **${opts.rarity}** · ${opts.roleSummary}.`,
        "Hỗ trợ **Gift dùng ngay** hoặc **cất Rương** để Trade với người chơi khác.",
      ],
    }),
    slaHours: 2,
    slaLabel: "10 – 45 phút",
    servicePrerequisite: "Chỉ cần Username Roblox · Không cần mật khẩu",
    prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
    customSpecs: opts.customSpecs ?? [
      { label: "Giá game", value: `${robuxFmt} Robux (Rate 25K/100R$)` },
      { label: "Độ hiếm", value: opts.rarity },
    ],
    serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
  };
}

function createChestFruitPackage(opts: {
  slug: string;
  fruitLabel: string;
  vnLabel: string;
  rarity: "Mythical" | "Legendary";
  price: number;
  beliValueLabel: string;
  roleSummary: string;
  variantSortOrder: number;
  isPrimaryCard?: boolean;
  isFeatured?: boolean;
  badgeText?: string | null;
  customSpecs?: readonly ProductCustomSpecItem[];
}): BloxFruitsServicePackageSeed {
  const volumeTiers = buildChestFruitVolumeTiers(opts.price);
  return {
    slug: opts.slug,
    name: `Trái Rương Blox Fruits · ${opts.fruitLabel} (${opts.vnLabel})`,
    variantLabel: `${opts.fruitLabel} (${(opts.price / 1000).toLocaleString("vi-VN")}K)`,
    variantSortOrder: opts.variantSortOrder,
    isPrimaryCard: Boolean(opts.isPrimaryCard),
    price: opts.price,
    badgeText: opts.badgeText ?? null,
    isFeatured: Boolean(opts.isFeatured),
    gameServiceType: "item",
    allowMultiQuantity: true,
    volumeTiers,
    shortDescription: `Trái vật lý ${opts.fruitLabel} (${opts.vnLabel}) lưu sẵn trong rương — Trade trực tiếp Sea 2/3 qua Username, không cần mật khẩu. Mua nhiều giảm -5% (x2) / -8% (x3).`,
    description: [
      `**Trái Lưu Trữ Trong Rương · ${opts.fruitLabel} (${opts.vnLabel})**`,
      `- Độ hiếm **${opts.rarity}** (giá NPC ${opts.beliValueLabel}) · ${opts.roleSummary}.`,
      `- **Cách nhận:** Trade trực tiếp tại **Cafe Sea 2 / Mansion Sea 3** qua Username (**không hỏi mật khẩu**, chuẩn bị trái rác bù chênh lệch ≤ 40%).`,
      `- **Yêu cầu:** Tài khoản đạt **Lv 700+ (Sea 2)** và còn trống slot chứa trái ${opts.fruitLabel}.`,
    ].join("\n"),
    slaHours: 1,
    slaLabel: "10 – 45 phút",
    servicePrerequisite:
      "Sea 2 (Lv 700+) · Còn slot trống trong rương · Chỉ cần Username",
    prePurchaseNote: DEFAULT_CHEST_FRUIT_NOTE,
    customSpecs: opts.customSpecs ?? [
      { label: "Độ hiếm", value: `${opts.rarity} · NPC ${opts.beliValueLabel}` },
      { label: "Giao hàng", value: "Trade Sea 2/3 · Không cần MK" },
    ],
    serviceFields: BLOX_FRUITS_CHEST_FRUIT_FIELDS,
  };
}

/**
 * 11 nhóm mẫu Blox Fruits (13 thẻ trên /store · 127 gói đầy đủ), chia chuẩn 3 mục dọc:
 * - Mục 1 · Robux, Gamepass & Trái (4 thẻ — PC 4×1 · Mobile 2×2):
 *   Robux 120h (7) · Gamepass & Vật Phẩm Robux (14) · Trái Ác Quỷ Vĩnh Viễn ≥300R$ (36) · Trái Lưu Trữ Trong Rương (16)
 * - Mục 2 · Cày Thuê Chất Lượng (6 thẻ — PC 3×2 · Mobile 2×3):
 *   Level & NV Ẩn (5) · Beli & Fragment (8) · Mastery & Raid (6) · Vũ Khí/Võ/Boss (17) · Tộc Race V1–V4 (7) · Draco & Dojo (8)
 * - Mục 3 · Random Acc (3 thẻ riêng — PC 3×1 · Mobile 2+1 cân): Mini (9K) · Pro (29K) · Ultra (49K) giao tự động 24/7
 */
export const BLOX_FRUITS_TEMPLATE_GROUPS: readonly BloxFruitsServiceGroupSeed[] =
  [
    // 1. CÀY LEVEL & LEVEL BÍ ẨN — 5 gói
    {
      id: "bf_cay_level",
      variantGroup: "bf-cay-level",
      title: "Cày Level & Level Bí Ẩn (Sea 1–3 · 2800–3000)",
      shortTitle: "Cày Level & NV Ẩn",
      icon: "level",
      thumbnailUrl: "/images/catalog/bf-cay-level.webp",
      galleryUrls: [
        "/images/catalog/bf-cay-level-2.webp",
        "/images/catalog/bf-cay-level-3.webp",
        "/images/catalog/bf-cay-level-4.webp",
      ],
      summary:
        "Đủ 5 mốc cày cấp kèm tặng thêm Beli (10M → 100M Beli, trị giá thêm 30K–240K): Lv 1→700 (40K), 700→1500 (50K), Sea 3 · 1500→2800 (100K), trọn gói Lv 1→Max (160K) & NV Ẩn 2800→3000 (100K).",
      accentTone: "blue",
      sortOrderBase: 100,
      packages: [
        {
          slug: "bf-cay-level-1-max",
          name: "Cày Level Blox Fruits · Level 1 → Max (2800)",
          variantLabel: "Level 1 → Max (160K · +100M Beli)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 160_000,
          originalPrice: 190_000,
          badgeText: "5 GÓI · +100M BELI",
          isFeatured: true,
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 155_000 },
            { min_qty: 3, unit_price: 150_000 },
          ],
          shortDescription:
            "Cày xuyên suốt Lv 1 → Max 2800 qua đủ 3 Sea, tặng kèm +100M Beli (trị giá thêm ~240K–300K). Đặt nhiều acc còn 155K (x2) / 150K (x3).",
          description: buildBoostingDescription({
            summary: "Cày cấp liền mạch từ Lv 1 lên mốc Max 2800 (Sea 1 → Sea 3)",
            highlights: [
              "**Bonus tặng kèm +100M Beli** trong quá trình cày *(trị giá thêm ~240K–300K so với đặt farm Beli lẻ)*.",
              "Bao gồm toàn bộ nhiệm vụ mở qua Sea 2 & Sea 3, giữ nguyên Beli, Fragment và trái trong rương.",
              "Gói trọn bộ tiết kiệm 30K so với đặt từng Sea; đặt nhiều tài khoản giảm còn **155K (x2)** · **150K (x3)**.",
            ],
            requirement:
              "Nhận từ Lv 1 trở lên (có sẵn trái farm như Buddha / Light sẽ xong nhanh hơn).",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite:
            "Nhận từ Lv 1 · Mốc cày thường đến Lv 2800 (2800→3000 chọn gói riêng)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Phạm vi", value: "Lv 1 → 2800 & NV Ẩn 3000" },
            { label: "Bonus Beli", value: "+100M Beli (trị giá ~240K)" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-level-1-700",
          name: "Cày Level Blox Fruits · Lv 1 → 700 (Mở Sea 2)",
          variantLabel: "Lv 1 → 700 (40K · +10M Beli)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 40_000,
          shortDescription:
            "Cày từ Lv 1 lên Lv 700 tại Sea 1, mở khóa sang Sea 2 & tặng kèm +10M Beli (trị giá thêm ~30K).",
          description: buildBoostingDescription({
            summary: "Cày cấp Sea 1 lên Lv 700 & mở khóa sang Sea 2",
            highlights: [
              "**Bonus tặng kèm +10M Beli** *(trị giá thêm ~30K theo giá farm Beli)*.",
              "Cày đủ **Level 700**, đánh Boss **Ice Admiral** và đưa nhân vật sang Sea 2 hoàn chỉnh.",
            ],
            requirement: "Tài khoản đang ở Sea 1 (Lv 1 – 699).",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Tài khoản đang ở Sea 1 (Lv < 700)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc cày", value: "Lv 1 → 700 (Mở Sea 2)" },
            { label: "Bonus Beli", value: "+10M Beli (trị giá ~30K)" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-level-700-1500",
          name: "Cày Level Blox Fruits · Lv 700 → 1500 (Mở Sea 3)",
          variantLabel: "Lv 700 → 1500 (50K · +20M Beli)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 50_000,
          shortDescription:
            "Cày trọn Sea 2 từ Lv 700 lên 1500, mở khóa Sea 3 & tặng kèm +20M Beli (trị giá thêm ~60K).",
          description: buildBoostingDescription({
            summary: "Cày cấp Sea 2 lên Lv 1500 & hoàn tất mở khóa Sea 3",
            highlights: [
              "**Bonus tặng kèm +20M Beli** *(trị giá thêm ~60K theo giá farm Beli)*.",
              "Cày từ **Lv 700 → 1500**, hoàn thành chuỗi Bartilo, Don Swan & đánh Boss rip_indra sang Sea 3.",
            ],
            requirement: "Đã mở Sea 2 (Lv 700 – 1499).",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite: "Đã mở Sea 2 (Lv 700 – 1499)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc cày", value: "Lv 700 → 1500 (Mở Sea 3)" },
            { label: "Bonus Beli", value: "+20M Beli (trị giá ~60K)" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-level-1500-max",
          name: "Cày Level Blox Fruits · Sea 3 (Lv 1500 → 2800)",
          variantLabel: "Sea 3 · 1500 → 2800 (100K · +70M Beli)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 100_000,
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 95_000 },
            { min_qty: 3, unit_price: 92_000 },
          ],
          shortDescription:
            "Cày trọn Sea 3 từ Lv 1500 lên Max 2800, tặng kèm +70M Beli (trị giá thêm ~210K). Đặt nhiều acc còn 95K (x2) / 92K (x3).",
          description: buildBoostingDescription({
            summary: "Cày trọn cấp độ Sea 3 từ Lv 1500 lên Max 2800",
            highlights: [
              "**Bonus tặng kèm +70M Beli** trong quá trình cày *(trị giá thêm ~210K so với farm Beli lẻ)*.",
              "Đẩy cấp nhanh từ **Lv 1500 → 2800** tại Sea 3, bảo toàn toàn bộ đồ đạc & tài nguyên.",
              "Đặt nhiều tài khoản giảm trực tiếp còn **95K (x2)** · **92K (x3)**.",
            ],
            requirement: "Đã mở Sea 3 (Lv 1500 – 2799).",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite: "Đã mở Sea 3 (Lv 1500 – 2799)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc cày", value: "Lv 1500 → 2800 (Sea 3)" },
            { label: "Bonus Beli", value: "+70M Beli (trị giá ~210K)" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-nhiem-vu-an-2800-3000",
          name: "Cày Level Blox Fruits · Nhiệm Vụ Ẩn 2800 → 3000",
          variantLabel: "NV Ẩn 2800 → 3000 (100K)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 100_000,
          badgeText: "2800–3000",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 95_000 }],
          shortDescription:
            "Hoàn thành 40 bí mật đảo (Island Secrets) tại Sea 1 tăng cấp từ Lv 2800 lên Lv 3000. Đặt từ x2 acc còn 95K/acc.",
          description: buildBoostingDescription({
            summary: "Nhiệm vụ ẩn tăng cấp độ 2800 → 3000",
            highlights: [
              "Hoàn thành đủ **40 bí mật đảo (Island Secrets)** tại Sea 1 (+5 cấp/bí mật) đạt trọn **Lv 3000**.",
              "Đặt nhiều tài khoản giảm còn **95K/acc (x2+)**.",
            ],
            requirement: "Tài khoản đã đạt mốc **Lv 2800**.",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite: "Tài khoản đã đạt Lv 2800 tại Sea 3",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc cày", value: "Nhiệm vụ ẩn 2800 → 3000" },
            { label: "Mua nhiều", value: "x2+: 95K/acc" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
      ],
    },

    // 2. CÀY BELI & FRAGMENT — 8 gói (Đơn giá chuẩn 3K/1M Beli & 3K/1K Fragment · Giảm dần theo gói lớn & số lượng)
    {
      id: "bf_beli_fragment",
      variantGroup: "bf-beli-fragment",
      title: "Cày Beli (Money) & Cày Fragment",
      shortTitle: "Beli & Fragment",
      icon: "beli",
      thumbnailUrl: "/images/catalog/bf-beli-fragment.webp",
      galleryUrls: [
        "/images/catalog/bf-beli-fragment-2.webp",
        "/images/catalog/bf-beli-fragment-3.webp",
        "/images/catalog/bf-beli-fragment-4.webp",
      ],
      summary:
        "Chuẩn rate 3K/1M Beli & 3K/1K Fragment (8 gói): 5M/10M/50M/100M Beli (15K–240K) & 10K/20K/50K/100K Fragment (30K–240K) — gói lớn & mua nhiều giảm đến 20%.",
      accentTone: "amber",
      sortOrderBase: 110,
      packages: [
        {
          slug: "bf-cay-5m-beli",
          name: "Cày Beli & Fragment · 5M Beli",
          variantLabel: "5M Beli (15K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 15_000,
          badgeText: "8 GÓI",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 14_000 },
            { min_qty: 5, unit_price: 13_000 },
          ],
          shortDescription:
            "Cày cộng thêm 5.000.000 Beli sạch (chuẩn 3K/1M Beli). Mua nhiều tự giảm còn 14K/suất (x2 = 28K) · 13K/suất (x5 = 65K).",
          description: buildBoostingDescription({
            summary: "Cày cộng thêm +5.000.000 Beli sạch (Đơn giá chuẩn 3K / 1M Beli)",
            highlights: [
              "Săn Sea Beast / Sự kiện biển tích lũy đủ **+5M Beli** (đủ phí mua võ hoặc nâng cấp Tộc V3).",
              "Ưu đãi mua nhiều suất: **x2 còn 14K/suất (28K/10M)** · **x5 còn 13K/suất (65K/25M)**.",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Beli (3K/1M)", value: "5M (15K) · 10M (28K) · 50M (130K) · 100M (240K)" },
            { label: "Fragment (3K/1K)", value: "10K (30K) · 20K (55K) · 50K (130K) · 100K (240K)" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-10m-beli",
          name: "Cày Beli & Fragment · 10M Beli (-7%)",
          variantLabel: "10M Beli (28K · -7%)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 28_000,
          originalPrice: 30_000,
          badgeText: "-7%",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 3, unit_price: 27_000 },
            { min_qty: 5, unit_price: 26_000 },
          ],
          shortDescription:
            "Cày cộng thêm 10.000.000 Beli chỉ 28K (gốc 30K, 2.8K/1M) — mua nhiều còn 27K (x3) / 26K (x5 = 130K/50M).",
          description: buildBoostingDescription({
            summary: "Cày cộng thêm +10.000.000 Beli (Giảm 7% gói lớn · 2.8K/1M)",
            highlights: [
              "Cộng đủ **+10M Beli** sạch (đủ 8M ghép True Triple Katana + dư 2M up Tộc V3).",
              "Mua nhiều giảm thêm: **x3 còn 27K/suất** · **x5 còn 26K/suất (130K/50M)**.",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "4 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "4 – 10 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+10.000.000 Beli (2.8K/1M · -7%)" },
            { label: "Mua nhiều", value: "x3: 27K · x5: 26K/suất" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-50m-beli",
          name: "Cày Beli & Fragment · 50M Beli (-13%)",
          variantLabel: "50M Beli (130K · -13%)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 130_000,
          originalPrice: 150_000,
          badgeText: "-13%",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 120_000 }],
          shortDescription:
            "Gói lớn cộng thêm 50.000.000 Beli chỉ 130K (gốc 150K, tiết kiệm 20K · 2.6K/1M). Đặt x2 còn 120K/suất (240K/100M).",
          description: buildBoostingDescription({
            summary: "Gói lớn cộng thêm +50.000.000 Beli (Tiết kiệm 20.000 ₫ · 2.6K/1M)",
            highlights: [
              "Giá gói lớn giảm **13%** so với đơn giá 3K/1M; cày sạch giữ nguyên vật phẩm trong kho.",
              "Mua **x2 suất** tự động giảm còn **120K/suất (240K cho 100M Beli)**.",
            ],
            requirement: "Đã mở Sea 2/3 (khuyến nghị Lv 1500+).",
            slaLabel: "12 – 36 giờ",
          }),
          slaHours: 36,
          slaLabel: "12 – 36 giờ",
          servicePrerequisite: "Đã mở Sea 2/3 (khuyến nghị Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+50.000.000 Beli (2.6K/1M · -13%)" },
            { label: "Mua nhiều", value: "x2+: 120K/suất" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-100m-beli",
          name: "Cày Beli & Fragment · 100M Beli (-20%)",
          variantLabel: "100M Beli (240K · -20%)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 240_000,
          originalPrice: 300_000,
          badgeText: "-20%",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 230_000 }],
          shortDescription:
            "Gói đại gia cộng thêm 100.000.000 Beli chỉ 240K (gốc 300K, tiết kiệm 60K · 2.4K/1M). Đặt x2 còn 230K/suất.",
          description: buildBoostingDescription({
            summary: "Gói lớn cộng thêm +100.000.000 Beli (Tiết kiệm 60.000 ₫ · 2.4K/1M)",
            highlights: [
              "Mức ưu đãi gói lớn **-20%** tốt nhất cho nhu cầu tích trữ Beli dài hạn.",
              "Đặt từ **x2 suất** giảm thêm còn **230K/suất (460K cho 200M Beli)**.",
            ],
            requirement: "Đã mở Sea 3 (khuyến nghị Lv 1500+).",
            slaLabel: "24 – 72 giờ",
          }),
          slaHours: 72,
          slaLabel: "24 – 72 giờ",
          servicePrerequisite: "Đã mở Sea 3 (khuyến nghị Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+100.000.000 Beli (2.4K/1M · -20%)" },
            { label: "Mua nhiều", value: "x2+: 230K/suất" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-10k-fragment",
          name: "Cày Beli & Fragment · 10K Fragment",
          variantLabel: "10K Fragment (30K)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 30_000,
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 28_000 },
            { min_qty: 5, unit_price: 26_000 },
          ],
          shortDescription:
            "Kéo Raid cộng thêm 10.000 Fragment (chuẩn 3K/1K Frag). Mua nhiều giảm còn 28K/suất (x2) · 26K/suất (x5 = 130K/50K).",
          description: buildBoostingDescription({
            summary: "Kéo Raid tích lũy +10.000 Fragment sạch (Chuẩn 3K / 1K Frag · Bao chip)",
            highlights: [
              "Phù hợp chế Soul Guitar (5K), học Godhuman/Sanguine (5K), đổi tộc hoặc train Gear V4.",
              "Ưu đãi mua nhiều suất: **x2 còn 28K/suất (56K/20K)** · **x5 còn 26K/suất (130K/50K)**.",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "2 – 5 giờ",
          }),
          slaHours: 5,
          slaLabel: "2 – 5 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+10.000 Fragment (3K/1K)" },
            { label: "Mua nhiều", value: "x2: 28K · x5: 26K/suất" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-20k-fragment",
          name: "Cày Beli & Fragment · 20K Fragment (-8%)",
          variantLabel: "20K Fragment (55K · -8%)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 55_000,
          originalPrice: 60_000,
          badgeText: "-8%",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 53_000 },
            { min_qty: 3, unit_price: 52_000 },
          ],
          shortDescription:
            "Kéo Raid cộng thêm 20.000 Fragment chỉ 55K (gốc 60K, 2.75K/1K) — mua nhiều còn 53K (x2) / 52K (x3).",
          description: buildBoostingDescription({
            summary: "Kéo Raid tích lũy +20.000 Fragment (Giảm 8% gói lớn · 2.75K/1K)",
            highlights: [
              "Đủ thức tỉnh trọn trái Mochi V2 (18.5K Frag) hoặc chuẩn bị train Gear V4; shop tự mở chip Raid.",
              "Mua nhiều giảm thêm: **x2 còn 53K/suất (106K/40K)** · **x3 còn 52K/suất (156K/60K)**.",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "3 – 8 giờ",
          }),
          slaHours: 8,
          slaLabel: "3 – 8 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+20.000 Fragment (2.75K/1K · -8%)" },
            { label: "Mua nhiều", value: "x2: 53K · x3: 52K/suất" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-50k-fragment",
          name: "Cày Beli & Fragment · 50K Fragment (-13%)",
          variantLabel: "50K Fragment (130K · -13%)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 130_000,
          originalPrice: 150_000,
          badgeText: "-13%",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 120_000 }],
          shortDescription:
            "Gói lớn kéo Raid cộng thêm 50.000 Fragment chỉ 130K (gốc 150K, tiết kiệm 20K · 2.6K/1K). Đặt x2 còn 120K/suất.",
          description: buildBoostingDescription({
            summary: "Gói lớn tích lũy +50.000 Fragment (Tiết kiệm 20.000 ₫ · 2.6K/1K)",
            highlights: [
              "Đủ train Full Gear V4 (26.750 Frag) cho gần 2 tộc hoặc thức tỉnh nhiều trái V2 liên tiếp.",
              "Đặt **x2 suất** tự giảm còn **120K/suất (240K cho 100K Fragment)**.",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "6 – 18 giờ",
          }),
          slaHours: 18,
          slaLabel: "6 – 18 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+50.000 Fragment (2.6K/1K · -13%)" },
            { label: "Mua nhiều", value: "x2+: 120K/suất" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-100k-fragment",
          name: "Cày Beli & Fragment · 100K Fragment (-20%)",
          variantLabel: "100K Fragment (240K · -20%)",
          variantSortOrder: 7,
          isPrimaryCard: false,
          price: 240_000,
          originalPrice: 300_000,
          badgeText: "-20%",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 230_000 }],
          shortDescription:
            "Gói lớn nhất cộng thêm 100.000 Fragment chỉ 240K (gốc 300K, tiết kiệm 60K · 2.4K/1K). Đặt x2 còn 230K/suất.",
          description: buildBoostingDescription({
            summary: "Gói lớn nhất tích lũy +100.000 Fragment (Tiết kiệm 60.000 ₫ · 2.4K/1K)",
            highlights: [
              "Mức ưu đãi gói lớn **-20%** tốt nhất cho nhu cầu train nhiều tộc V4 & thức tỉnh mọi trái.",
              "Đặt từ **x2 suất** giảm thêm còn **230K/suất (460K cho 200K Fragment)**.",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "12 – 36 giờ",
          }),
          slaHours: 36,
          slaLabel: "12 – 36 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+100.000 Fragment (2.4K/1K · -20%)" },
            { label: "Mua nhiều", value: "x2+: 230K/suất" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
      ],
    },

    // 3. CÀY MASTERY & RAID THỨC TỈNH — 6 gói
    {
      id: "bf_mastery_raid",
      variantGroup: "bf-mastery-raid",
      title: "Cày Mastery & Raid Thức Tỉnh Trái V2",
      shortTitle: "Mastery & Raid V2",
      icon: "mastery",
      thumbnailUrl: "/images/catalog/bf-mastery-raid.webp",
      galleryUrls: [
        "/images/catalog/bf-mastery-raid-2.webp",
        "/images/catalog/bf-mastery-raid-3.webp",
        "/images/catalog/bf-mastery-raid-4.webp",
      ],
      summary:
        "Đủ 6 gói nâng cấp chiêu thức kèm bonus Beli (+5M → +20M Beli, trị giá thêm 15K–60K): Mastery Vũ Khí 1→300 (25K) / 1→600 (60K), Trái 1→300 (40K) / 1→600 (100K), Raid Thường Full bao Chip & Fragment (60K) & Raid Đặc Biệt Mochi/Phoenix (80K).",
      accentTone: "indigo",
      sortOrderBase: 120,
      packages: [
        {
          slug: "bf-mastery-1-600-vu-khi",
          name: "Mastery & Raid · Mastery 1 → 600 (Vũ Khí / Võ)",
          variantLabel: "Mas 1→600 Vũ Khí (60K · +15M Beli)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 60_000,
          badgeText: "6 GÓI · BONUS BELI",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 57_000 },
            { min_qty: 4, unit_price: 55_000 },
          ],
          shortDescription:
            "Đẩy mốc tối đa 600 Mastery cho Kiếm, Súng hoặc Võ — tặng kèm +15M Beli (trị giá thêm ~45K). Cày nhiều món còn 57K (x2) / 55K (x4).",
          description: buildBoostingDescription({
            summary: "Cày Max 600 Mastery cho 1 món Kiếm, Súng hoặc Võ",
            highlights: [
              "**Bonus tặng kèm +15M Beli** thu được khi cày *(trị giá thêm ~45K theo giá farm Beli)*.",
              "Giữ nguyên trái đang ăn và tài nguyên; acc có 2x Mastery hoàn thành nhanh hơn.",
              "Đặt từ **2 món** còn **57K**, từ **4 món** còn **55K/món**.",
            ],
            requirement: "Đã có sẵn Vũ khí / Võ cần cày và mở Sea 2 hoặc Sea 3.",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite: "Đã có sẵn Vũ khí / Võ cần cày · Sea 2+",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mastery", value: "Vũ Khí 25K/60K · Trái 40K/100K" },
            { label: "Bonus Beli", value: "+5M → +20M Beli (trị giá ~15K–60K)" },
          ],
          serviceFields: BLOX_FRUITS_MASTERY_FIELDS,
        },
        {
          slug: "bf-mastery-1-300-vu-khi",
          name: "Mastery & Raid · Mastery 1 → 300 (Vũ Khí / Võ)",
          variantLabel: "Mas 1→300 Vũ Khí (25K · +5M Beli)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 25_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 3, unit_price: 23_000 }],
          shortDescription:
            "Cày mốc 300 Mastery mở đủ chiêu cơ bản cho Kiếm, Súng hoặc Võ — tặng kèm +5M Beli (trị giá thêm ~15K). Cày từ 3 món còn 23K/món.",
          description: buildBoostingDescription({
            summary: "Cày 300 Mastery cho 1 món Kiếm, Súng hoặc Võ",
            highlights: [
              "**Bonus tặng kèm +5M Beli** thu được khi cày *(trị giá thêm ~15K theo giá farm Beli)*.",
              "Mở khóa trọn chiêu thức cơ bản (phù hợp ghép TTK hoặc chuẩn bị lên 350/400).",
              "Đặt từ **3 món** giảm nhẹ còn **23K/món**.",
            ],
            requirement: "Đã sở hữu sẵn Vũ khí / Võ cần cày.",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite: "Đã sở hữu sẵn Vũ khí / Võ cần cày",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc Mastery", value: "1 → 300 (Vũ Khí / Võ)" },
            { label: "Bonus Beli", value: "+5M Beli (trị giá ~15K)" },
          ],
          serviceFields: BLOX_FRUITS_MASTERY_FIELDS,
        },
        {
          slug: "bf-mastery-1-300-trai",
          name: "Mastery & Raid · Mastery 1 → 300 (Trái Ác Quỷ)",
          variantLabel: "Mas 1→300 Trái (40K · +8M Beli)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 40_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 3, unit_price: 37_000 }],
          shortDescription:
            "Cày đủ 300 Mastery mở trọn bộ chiêu Z, X, C, V, F cho Trái Ác Quỷ — tặng kèm +8M Beli (trị giá thêm ~24K). Đặt từ 3 gói còn 37K.",
          description: buildBoostingDescription({
            summary: "Cày 300 Mastery cho Trái Ác Quỷ đang sử dụng",
            highlights: [
              "**Bonus tặng kèm +8M Beli** thu được khi cày *(trị giá thêm ~24K theo giá farm Beli)*.",
              "Mở khóa đầy đủ kỹ năng chiến đấu & di chuyển của trái đang ăn hoặc Perm Fruit.",
              "Đặt từ **3 gói** giảm nhẹ còn **37K/gói**.",
            ],
            requirement: "Đang ăn sẵn Trái cần cày (hoặc có Perm Fruit) · Sea 2+.",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Đang ăn sẵn Trái cần cày (hoặc có Perm Fruit)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc Mastery", value: "1 → 300 (Trái Ác Quỷ)" },
            { label: "Bonus Beli", value: "+8M Beli (trị giá ~24K)" },
          ],
          serviceFields: BLOX_FRUITS_MASTERY_FIELDS,
        },
        {
          slug: "bf-mastery-1-600-trai",
          name: "Mastery & Raid · Mastery 1 → 600 (Trái Ác Quỷ)",
          variantLabel: "Mas 1→600 Trái (100K · +20M Beli)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 100_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 95_000 }],
          shortDescription:
            "Đẩy mốc tối đa 600 Mastery cho Trái Ác Quỷ tại Sea 3 — tặng kèm +20M Beli (trị giá thêm ~60K). Đặt từ 2 gói giảm còn 95K/gói.",
          description: buildBoostingDescription({
            summary: "Cày Max 600 Mastery cho Trái Ác Quỷ tại Sea 3",
            highlights: [
              "**Bonus tặng kèm +20M Beli** thu được khi cày *(trị giá thêm ~60K theo giá farm Beli)*.",
              "Tối đa hóa sát thương và lực chiến cho trái đang ăn tại Sea 3.",
              "Đặt từ **2 gói** giảm nhẹ còn **95K/gói**.",
            ],
            requirement: "Đang ăn sẵn Trái cần cày và đã mở Sea 3 (Lv 1500+).",
            slaLabel: "8 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "8 – 24 giờ",
          servicePrerequisite: "Đang ăn sẵn Trái cần cày · Đã mở Sea 3",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc Mastery", value: "1 → 600 (Trái Ác Quỷ)" },
            { label: "Bonus Beli", value: "+20M Beli (trị giá ~60K)" },
          ],
          serviceFields: BLOX_FRUITS_MASTERY_FIELDS,
        },
        {
          slug: "bf-raid-thuong-v2-full",
          name: "Mastery & Raid · Raid Thường V2 Full (Bao Chip & Fragment)",
          variantLabel: "Raid Thường Full (60K)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 60_000,
          badgeText: "BAO CHIP + FRAG",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 57_000 }],
          shortDescription:
            "Thức tỉnh trọn bộ chiêu V2 cho Trái thường (Buddha, Magma, Light, Ice, Rumble...) — bao trọn Chip & Fragment. Đặt x2 còn 57K/trái.",
          description: buildBoostingDescription({
            summary: "Kéo Raid thức tỉnh trọn bộ chiêu V2 (Bao trọn Chip & Fragment)",
            highlights: [
              "Áp dụng cho **Buddha, Magma, Light, Ice, Flame, Rumble, Dark, Quake, Sand, Spider**.",
              "Shop tự mở chip & cày đủ toàn bộ **Fragment** thức tỉnh từ 0; đặt **x2 trái** còn **57K/trái**.",
            ],
            requirement: "Đã mở Sea 2 (Lv 700+) và đang ăn sẵn Trái cần thức tỉnh.",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite: "Sea 2 (Lv 700+) · Đang ăn sẵn Trái cần thức tỉnh",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Phạm vi", value: "Full V2 · Bao Chip & Fragment" },
            { label: "Mua nhiều", value: "x2+: 57K/trái" },
          ],
          serviceFields: BLOX_FRUITS_RAID_FIELDS,
        },
        {
          slug: "bf-raid-mochi-v2-full",
          name: "Mastery & Raid · Raid Đặc Biệt V2 Full (Mochi / Phoenix / ...)",
          variantLabel: "Raid Đặc Biệt Full (80K)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 80_000,
          badgeText: "RAID ĐẶC BIỆT",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 76_000 }],
          shortDescription:
            "Thức tỉnh trọn bộ chiêu V2 cho các Trái Raid đặc biệt (Mochi / Dough, Phoenix...) — shop bao trọn Chip đặc biệt & đủ 18.500 Fragment. Đặt x2 còn 76K/trái.",
          description: buildBoostingDescription({
            summary: "Kéo Raid đặc biệt thức tỉnh full chiêu V2 (Mochi / Dough, Phoenix...)",
            highlights: [
              "Áp dụng cho các Raid nâng cao: **Dough (Mochi) V2, Phoenix V2** và các trái Raid đặc biệt khác.",
              "Shop tự mở **Chip Raid đặc biệt** (không cần acc mở sẵn Red Key / 400 Mas) & bao đủ **18.500 Fragments**.",
            ],
            requirement: "Đã mở Sea 2 (Lv 700+) và đang ăn sẵn Trái đặc biệt cần thức tỉnh.",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Sea 2 (Lv 700+) · Đang ăn sẵn Trái Mochi / Phoenix cần thức tỉnh",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Trái áp dụng", value: "Mochi (Dough) · Phoenix · Raid đặc biệt" },
            { label: "Bao trọn", value: "Chip đặc biệt + Đủ Fragment" },
          ],
          serviceFields: BLOX_FRUITS_RAID_FIELDS,
        },
      ],
    },

    // 4. SĂN VŨ KHÍ, VÕ & QUEST BOSS — 17 gói đầy đủ
    {
      id: "bf_vu_khi_quest",
      variantGroup: "bf-vu-khi-quest",
      title: "Săn Vũ Khí, Võ & Nhiệm Vụ Boss (Quest)",
      shortTitle: "Vũ Khí, Võ & Quest",
      icon: "weapons",
      thumbnailUrl: "/images/catalog/bf-vu-khi-vo.webp",
      galleryUrls: [
        "/images/catalog/bf-vu-khi-vo-2.webp",
        "/images/catalog/bf-vu-khi-vo-3.webp",
        "/images/catalog/bf-vu-khi-vo-4.webp",
      ],
      summary:
        "Đủ 17 Quest trang bị & Boss: Yama, Tushita, CDK, Mỏ Neo, TTK, Soul Guitar, Fox Lamp, Full Đảo Cáo, Yoru V2/V3, Godhuman, Sanguine, Tim Leviathan (Tiki/Hydra), Nguyệt Thạch & Boss Rip Indra/Dough King.",
      accentTone: "rose",
      sortOrderBase: 130,
      packages: [
        {
          slug: "bf-lay-cdk",
          name: "Vũ Khí & Quest · Song Kiếm Oden (CDK)",
          variantLabel: "CDK (85K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 85_000,
          badgeText: "17 GÓI",
          isFeatured: true,
          shortDescription:
            "Hoàn thành trọn 6 cuộn giấy Yama & Tushita tại Floating Turtle Mansion và nhận Song Kiếm Oden (CDK).",
          description: buildBoostingDescription({
            summary: "Lấy Song Kiếm Oden — Cursed Dual Katana (CDK)",
            highlights: [
              "Hoàn thành đủ **3 cuộn giấy Yama + 3 cuộn giấy Tushita**, hạ **Cursed Skeleton** nhận kiếm Mythical **CDK**.",
            ],
            requirement:
              "Sea 3 (**Lv 2200+**) và đã có sẵn **Yama & Tushita đạt 350+ Mastery**.",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite:
            "Sea 3 (Lv 2200+) · Đã có Yama & Tushita đạt 350+ Mastery",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Trang bị", value: "CDK · Mỏ Neo · TTK · Yoru" },
            { label: "Quest", value: "Võ · Tim Levi · Boss" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-yama",
          name: "Vũ Khí & Quest · Kiếm Yama",
          variantLabel: "Yama (50K)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 50_000,
          shortDescription:
            "Săn đủ 30 Elite Hunter tại Sea 3 và rút thành công Kiếm Yama ở đền thác nước Đảo Hydra.",
          description: buildBoostingDescription({
            summary: "Săn 30 Elite Hunter & rút Kiếm Yama tại Đảo Hydra",
            highlights: [
              "Săn đủ **30 Elite Hunter** và rút thanh kiếm **Yama** (điều kiện ghép CDK).",
            ],
            requirement: "Đã mở Sea 3 (Lv 1500+).",
            slaLabel: "3 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "3 – 10 giờ",
          servicePrerequisite: "Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "Kiếm Yama (Legendary)" },
            { label: "Nhiệm vụ", value: "30 Elite Hunter · Đảo Hydra" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-tushita",
          name: "Vũ Khí & Quest · Kiếm Tushita",
          variantLabel: "Tushita (50K)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 50_000,
          shortDescription:
            "Đốt đủ 5 ngọn đuốc khi có rip_indra True Form và hạ Boss Longma lấy Kiếm Tushita.",
          description: buildBoostingDescription({
            summary: "Giải đố 5 đuốc & hạ Longma lấy Kiếm Tushita",
            highlights: [
              "Vào cổng bí mật Đảo Hydra khi **rip_indra** xuất hiện, đốt đủ 5 đuốc & hạ **Longma** nhận **Tushita**.",
            ],
            requirement: "Đã mở Sea 3 (bắt buộc **Lv 2000+**).",
            slaLabel: "3 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "3 – 12 giờ",
          servicePrerequisite: "Sea 3 (bắt buộc Lv 2000+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "Kiếm Tushita (Legendary)" },
            { label: "Yêu cầu", value: "Sea 3 · Lv 2000+" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-mo-neo-shark-anchor",
          name: "Vũ Khí & Quest · Mỏ Neo (Shark Anchor)",
          variantLabel: "Mỏ Neo (105K)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 105_000,
          shortDescription:
            "Farm nguyên liệu biển chế tạo Monster Magnet tại Tiki Outpost và hạ Anchored Terrorshark lấy Shark Anchor.",
          description: buildBoostingDescription({
            summary: "Săn & lấy vũ khí Shark Anchor (Mỏ Neo Sea 3)",
            highlights: [
              "Farm nguyên liệu chế tạo **Monster Magnet** và hạ **Anchored Terrorshark** nhận **Shark Anchor**.",
            ],
            requirement: "Đã mở Sea 3 (khuyến nghị Lv 2000+).",
            slaLabel: "6 – 18 giờ",
          }),
          slaHours: 18,
          slaLabel: "6 – 18 giờ",
          servicePrerequisite: "Sea 3 (khuyến nghị Lv 2000+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "Shark Anchor (Legendary)" },
            { label: "Thời gian", value: "6 – 18 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-tam-bao-kiem-ttk",
          name: "Vũ Khí & Quest · Tam Bảo Kiếm (TTK)",
          variantLabel: "Tam Bảo Kiếm (85K)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 85_000,
          shortDescription:
            "Săn đủ 3 thanh Shisui, Saddi, Wando, cày 300 Mastery cả 3 và ghép True Triple Katana.",
          description: buildBoostingDescription({
            summary: "Săn 3 kiếm huyền thoại & ghép Tam Bảo Kiếm (TTK)",
            highlights: [
              "Mua đủ **Shisui, Saddi, Wando**, cày đủ **300 Mastery** cả 3 thanh và ghép **TTK**.",
            ],
            requirement:
              "Đã mở Sea 2 và có sẵn **8.000.000 Beli** trong acc (6M mua 3 kiếm + 2M phí ghép).",
            slaLabel: "8 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "8 – 24 giờ",
          servicePrerequisite: "Sea 2 · Sẵn 8.000.000 Beli trong tài khoản",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "True Triple Katana (Mythical)" },
            { label: "Beli sẵn", value: "8.000.000 Beli" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-soul-guitar",
          name: "Vũ Khí & Quest · Súng Soul Guitar",
          variantLabel: "Soul Guitar (55K)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 55_000,
          shortDescription:
            "Giải chuỗi câu đố Trăng Tròn tại Haunted Castle và farm đủ nguyên liệu chế Soul Guitar.",
          description: buildBoostingDescription({
            summary: "Giải đố Trăng Tròn & chế tạo Soul Guitar (Mythical Gun)",
            highlights: [
              "Hoàn tất toàn bộ câu đố Haunted Castle và farm **500 Bones + 250 Ectoplasm + 1 Dark Fragment**.",
            ],
            requirement: "Đạt **Lv 2300+ (Sea 3)** và sẵn **5.000 Fragments**.",
            slaLabel: "3 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "3 – 12 giờ",
          servicePrerequisite: "Sea 3 (Lv 2300+) · Có sẵn 5.000 Fragments",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "Soul Guitar (Mythical)" },
            { label: "Yêu cầu", value: "Lv 2300+ · Sẵn 5K Frag" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-fox-lamp",
          name: "Vũ Khí & Quest · Fox Lamp (Đèn Cáo)",
          variantLabel: "Fox Lamp (55K)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 55_000,
          shortDescription:
            "Săn Kitsune Island lúc Trăng Xanh, dâng 15+ Azure Embers lặp lại đến khi ra Fox Lamp.",
          description: buildBoostingDescription({
            summary: "Săn Miếu Cáo (Kitsune Shrine) lấy kiếm Fox Lamp",
            highlights: [
              "Đi thuyền vào Sea Danger 6 lúc Trăng Xanh, dâng Azure Embers lặp lại đến khi nhận đủ **Fox Lamp**.",
            ],
            requirement: "Đã mở Sea 3 (khuyến nghị Lv 2000+).",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite: "Sea 3 (khuyến nghị Lv 2000+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "Fox Lamp (Legendary)" },
            { label: "Sự kiện", value: "Kitsune Island · Blue Moon" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-full-dao-cao",
          name: "Vũ Khí & Quest · Full Đảo Cáo (Kitsune Shrine)",
          variantLabel: "Full Đảo Cáo (105K)",
          variantSortOrder: 7,
          isPrimaryCard: false,
          price: 105_000,
          shortDescription:
            "Săn Miếu Cáo lấy đủ trọn bộ: Fox Lamp, Kitsune Mask, Kitsune Ribbon & Danh hiệu.",
          description: buildBoostingDescription({
            summary: "Trọn bộ phần thưởng Miếu Cáo (Kitsune Shrine)",
            highlights: [
              "Gồm đầy đủ: **Fox Lamp, Kitsune Mask, Kitsune Ribbon và Danh hiệu** (không bao gồm Trái Kitsune vật lý).",
            ],
            requirement: "Đã mở Sea 3 (khuyến nghị Lv 2000+).",
            slaLabel: "12 – 36 giờ",
          }),
          slaHours: 36,
          slaLabel: "12 – 36 giờ",
          servicePrerequisite: "Sea 3 (khuyến nghị Lv 2000+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Trọn bộ", value: "Fox Lamp + Mask + Ribbon + Title" },
            { label: "Thời gian", value: "12 – 36 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-up-yoru-v2",
          name: "Vũ Khí & Quest · Up Yoru V2 (Dark Blade V2)",
          variantLabel: "Yoru V2 (50K)",
          variantSortOrder: 8,
          isPrimaryCard: false,
          price: 50_000,
          shortDescription:
            "Hoàn thành chuỗi nhiệm vụ Love Letter nâng cấp Gamepass Dark Blade lên Yoru V2.",
          description: buildBoostingDescription({
            summary: "Nâng cấp Gamepass Dark Blade lên Yoru V2",
            highlights: [
              "Thực hiện chuỗi nhiệm vụ Thư tình (Love Letter Quest) mở khóa **Dark Blade V2**.",
            ],
            requirement: "Đã sở hữu sẵn **Gamepass Dark Blade (Yoru V1)**.",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Bắt buộc đã có sẵn Gamepass Dark Blade",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Dark Blade V2 (Yoru V2)" },
            { label: "Thời gian", value: "2 – 6 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-up-yoru-v3",
          name: "Vũ Khí & Quest · Up Yoru V3 (Slayer Skin)",
          variantLabel: "Yoru V3 (130K)",
          variantSortOrder: 9,
          isPrimaryCard: false,
          price: 130_000,
          shortDescription:
            "Săn Fist of Darkness & triệu hồi Darkbeard tại Sea 2 mở khóa Skin trắng Slayer Skin cho Yoru.",
          description: buildBoostingDescription({
            summary: "Mở khóa Yoru V3 — Slayer Skin hiệu ứng trắng",
            highlights: [
              "Săn **Fist of Darkness**, triệu hồi **Darkbeard** và kích hoạt nút ẩn Graveyard mở **Slayer Skin**.",
            ],
            requirement:
              "Đã có **Dark Blade V2**, mở **Sea 2** và đã lên **Tộc V3**.",
            slaLabel: "8 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "8 – 24 giờ",
          servicePrerequisite: "Đã có Yoru V2 + Sea 2 + Tộc V3",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Slayer Skin (Yoru V3)" },
            { label: "Thời gian", value: "8 – 24 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-vo-godhuman",
          name: "Vũ Khí & Quest · Lấy Võ Godhuman",
          variantLabel: "Võ Godhuman (115K)",
          variantSortOrder: 10,
          isPrimaryCard: false,
          price: 115_000,
          isFeatured: true,
          shortDescription:
            "Cày đủ 400 Mastery 5 võ tiền đề, farm nguyên liệu và mua Võ Godhuman tại Floating Turtle.",
          description: buildBoostingDescription({
            summary: "Hoàn thiện điều kiện 400 Mastery 5 võ & mở Godhuman",
            highlights: [
              "Đủ **400+ Mastery** trên *Superhuman, Death Step, Sharkman Karate, Electric Claw & Dragon Talon*.",
              "Farm đủ **10 Dragon Scales, 20 Magma Ores, 10 Mystic Droplets, 20 Fish Tails** và mua **Godhuman**.",
            ],
            requirement: "Sea 3 · Sẵn **5.000.000 Beli + 5.000 Fragments**.",
            slaLabel: "12 – 36 giờ",
          }),
          slaHours: 36,
          slaLabel: "12 – 36 giờ",
          servicePrerequisite: "Sea 3 · Sẵn 5M Beli & 5K Fragments",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Môn võ", value: "Godhuman (Sea 3)" },
            { label: "Phí mua game", value: "5M Beli + 5K Frag" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-vo-sanguine-art",
          name: "Vũ Khí & Quest · Lấy Võ Sanguine Art",
          variantLabel: "Sanguine Art (35K)",
          variantSortOrder: 11,
          isPrimaryCard: false,
          price: 35_000,
          shortDescription:
            "Farm 20 Demonic Wisps, 20 Vampire Fangs, 2 Dark Fragments và mua Sanguine Art (chưa gồm kéo Tim).",
          description: buildBoostingDescription({
            summary: "Farm nguyên liệu & mua Võ Sanguine Art (chưa gồm Tim Leviathan)",
            highlights: [
              "Farm đủ **20 Demonic Wisps, 20 Vampire Fangs, 2 Dark Fragments** và mua **Sanguine Art** tại Tiki Outpost.",
              "Không yêu cầu Mastery các võ cũ.",
            ],
            requirement:
              "Sea 3 · Đã có **1 Tim Leviathan (kéo về Tiki)** + **5M Beli & 5K Frag**.",
            slaLabel: "3 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "3 – 10 giờ",
          servicePrerequisite:
            "Sea 3 · Đã có 1 Tim Leviathan (Tiki) + 5M Beli & 5K Frag",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Lưu ý", value: "Chưa bao gồm kéo Tim Leviathan" },
            { label: "Phí mua game", value: "5M Beli + 5K Frag" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-keo-tim-leviathan-tiki",
          name: "Vũ Khí & Quest · Kéo Tim Leviathan về Tiki",
          variantLabel: "Tim Levi → Tiki (115K)",
          variantSortOrder: 12,
          isPrimaryCard: false,
          price: 115_000,
          shortDescription:
            "Ghép nhóm 5+ người săn Boss Leviathan tại Danger 6 và kéo Tim về Tiki Outpost (mở Sanguine Art).",
          description: buildBoostingDescription({
            summary: "Săn Leviathan & kéo Leviathan Heart về Tiki Outpost",
            highlights: [
              "Ghép nhóm cùng tàu **Beast Hunter** săn Leviathan và kéo Tim an toàn về **Tiki Outpost**.",
            ],
            requirement:
              "Sea 3 (khuyến nghị Lv 2000+) · Không đang bị cooldown săn Leviathan.",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite: "Sea 3 (Lv 2000+) · Không cooldown Leviathan",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Điểm đến", value: "Tiki Outpost (Mở Sanguine Art)" },
            { label: "Thời gian", value: "6 – 24 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-keo-tim-leviathan-hydra",
          name: "Vũ Khí & Quest · Kéo Tim Leviathan về Hydra",
          variantLabel: "Tim Levi → Hydra (135K)",
          variantSortOrder: 13,
          isPrimaryCard: false,
          price: 135_000,
          shortDescription:
            "Săn Leviathan và kéo Tim vượt biển về tận thác Đảo Hydra để đóng băng hồ mở chuỗi Draco V4.",
          description: buildBoostingDescription({
            summary: "Săn Leviathan & kéo Tim về thác Đảo Hydra (Mở Draco V4)",
            highlights: [
              "Săn **Leviathan** tại Sea Danger 6 và kéo Tim thẳng về **thác nước Đảo Hydra** hoàn tất điều kiện Draco V4.",
            ],
            requirement:
              "Sea 3 (khuyến nghị Lv 2000+) · Không đang bị cooldown săn Leviathan.",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite: "Sea 3 (Lv 2000+) · Phục vụ chuỗi Draco V4",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Điểm đến", value: "Đảo Hydra (Mở chuỗi Draco V4)" },
            { label: "Thời gian", value: "6 – 24 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-nguyet-thach-bong-toi",
          name: "Vũ Khí & Quest · Nguyệt Thạch / Bóng Tối (20K/Cái)",
          variantLabel: "Nguyệt Thạch (20K/cái)",
          variantSortOrder: 14,
          isPrimaryCard: false,
          price: 20_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 5, unit_price: 18_000 }],
          shortDescription:
            "Săn Nguyệt Thạch (Tyrant of the Skies) hoặc Mảnh Bóng Tối (Darkbeard) — 20K/cái, đặt từ 5 cái còn 18K.",
          description: buildBoostingDescription({
            summary: "Săn Nguyệt Thạch (Moonstone) hoặc Mảnh Bóng Tối (Dark Fragment)",
            highlights: [
              "Đơn giá **20.000 ₫ / cái** — chọn số lượng tùy nhu cầu; đặt từ **5 cái** giảm còn **18K/cái**.",
              "Ghi rõ loại cần săn ở ghi chú: **Nguyệt Thạch** (Tyrant of the Skies · Sea 3) hoặc **Mảnh Bóng Tối** (Darkbeard · Sea 2+).",
            ],
            requirement:
              "Sea 3 (Nguyệt Thạch) hoặc Sea 2+ (Mảnh Bóng Tối).",
            slaLabel: "1 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "1 – 6 giờ",
          servicePrerequisite:
            "Sea 3 (Nguyệt Thạch) hoặc Sea 2+ (Bóng Tối) · Ghi rõ loại",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Đơn giá", value: "20.000 ₫ / cái (x5+: 18K)" },
            { label: "Nguồn Boss", value: "Tyrant of the Skies / Darkbeard" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-danh-boss-rip-indra",
          name: "Vũ Khí & Quest · Đánh Boss Rip Indra (True Form)",
          variantLabel: "Đánh Rip Indra (30K)",
          variantSortOrder: 15,
          isPrimaryCard: false,
          price: 30_000,
          shortDescription:
            "Triệu hồi & hạ Boss rip_indra True Form nhận Valkyrie Helm, mở hệ thống Portal Sea 3 & điều kiện V4.",
          description: buildBoostingDescription({
            summary: "Triệu hồi & hạ Boss rip_indra True Form tại Castle on the Sea",
            highlights: [
              "Triệu hồi bằng God's Chalice + đủ 3 màu Haki, hạ Boss nhận **Valkyrie Helm** và mở **Portal Sea 3**.",
            ],
            requirement: "Đã mở Sea 3 (Lv 1500+).",
            slaLabel: "1 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "1 – 6 giờ",
          servicePrerequisite: "Đã mở Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Boss", value: "rip_indra True Form (Sea 3)" },
            { label: "Phần thưởng", value: "Valkyrie Helm + Portal + Mốc V4" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-danh-boss-dough-king",
          name: "Vũ Khí & Quest · Đánh Boss Dough King",
          variantLabel: "Đánh Dough King (30K)",
          variantSortOrder: 16,
          isPrimaryCard: false,
          price: 30_000,
          shortDescription:
            "Chế Sweet Chalice, triệu hồi & hạ Boss Dough King nhận Mirror Fractal (làm V4), Red Key & Pale Scarf.",
          description: buildBoostingDescription({
            summary: "Triệu hồi & hạ Boss Dough King (Vua Bột Sea 3)",
            highlights: [
              "Chế **Sweet Chalice**, mở cổng hạ **Dough King** lấy **Mirror Fractal, Red Key** và mở **Dough Raid**.",
            ],
            requirement: "Đã mở Sea 3 (Lv 1500+).",
            slaLabel: "1 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "1 – 6 giờ",
          servicePrerequisite: "Đã mở Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Boss", value: "Dough King (Sea 3)" },
            { label: "Phần thưởng", value: "Mirror Fractal + Red Key + Scarf" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
      ],
    },

    // 5. TỘC RACE V1–V3 (GỘP GỌN) & UP V4 GEAR (KHÔNG PHÂN BIỆT TỘC) — 7 gói
    {
      id: "bf_toc_race",
      variantGroup: "bf-toc-race",
      title: "Tộc Race (V1–V3) & Up V4 Gear",
      shortTitle: "Tộc Race & V4 Gear",
      icon: "race_v4",
      thumbnailUrl: "/images/catalog/bf-toc-race.webp",
      galleryUrls: [
        "/images/catalog/bf-toc-race-2.webp",
        "/images/catalog/bf-toc-race-3.webp",
        "/images/catalog/bf-toc-race-4.webp",
      ],
      summary:
        "7 gói siêu gọn: Gộp V1→V3 Tộc Thường (Người/Thỏ/Cá/Thiên Thần: 40K) & Tộc Đặc Biệt (Cyborg/Quỷ: 100K), Gạt Cần A–Z (50K) & Up 1/2/3/Full Gear V4 (35K–140K, áp dụng mọi tộc).",
      accentTone: "sky",
      sortOrderBase: 160,
      packages: [
        {
          slug: "bf-gat-can-a-z",
          name: "Tộc Race & V4 · Gạt Cần A–Z (Mở Khóa Trial V4)",
          variantLabel: "Gạt Cần A–Z (50K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 50_000,
          badgeText: "7 GÓI",
          isFeatured: true,
          shortDescription:
            "Hạ Rip Indra & Dough King lấy Mirror Fractal, tìm Mirage nhặt Blue Gear và gạt cần mở cửa Trial V4.",
          description: buildBoostingDescription({
            summary: "Gạt Cần A–Z — Mở khóa hoàn chỉnh Temple of Time (V4)",
            highlights: [
              "Hỗ trợ hạ **rip_indra** & **Dough King** lấy **Mirror Fractal** nếu acc chưa có.",
              "Tìm **Mirage Island**, cộng hưởng mặt trăng nhặt **Blue Gear** và gạt cần tại Great Tree.",
            ],
            requirement: "Đã mở **Sea 3 (Lv 1500+)** và đã nâng **Tộc V3**.",
            slaLabel: "4 – 16 giờ",
          }),
          slaHours: 16,
          slaLabel: "4 – 16 giờ",
          servicePrerequisite: "Sea 3 (Lv 1500+) · Đã nâng Tộc lên V3",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "V1 → V3", value: "Thường 40K · Cyborg/Quỷ 100K" },
            { label: "Up V4 (Mọi tộc)", value: "1–3 Gear & Full 140K" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-thuong-v1-v3",
          name: "Tộc Race & V4 · Up Trọn V1 → V3 Tộc Thường (Người / Thỏ / Cá / Thiên Thần)",
          variantLabel: "Tộc Thường V1→V3 (40K)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 40_000,
          shortDescription:
            "Gộp trọn gói nâng cấp từ V1 lên V2 → V3 cho 1 trong 4 tộc thường: Người (Human), Thỏ (Mink), Cá (Shark) hoặc Thiên Thần (Angel).",
          description: buildBoostingDescription({
            summary: "Nâng trọn gói V1 → V2 → V3 cho Tộc Thường (Human / Mink / Shark / Angel)",
            highlights: [
              "Tìm đủ 3 bông hoa Alchemist lên **V2** và hoàn thành thử thách Arowe mở kỹ năng **V3**.",
              "Ghi chú rõ tộc đang dùng (**Người / Thỏ / Cá / Thiên Thần**).",
            ],
            requirement:
              "Sea 2 (**Lv 1000+**) · Xong Bartilo & Don Swan · Sẵn **2.500.000 Beli** (500K V2 + 2M V3).",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite: "Sea 2 (Lv 1000+) · Xong Bartilo & Don Swan · Sẵn 2.5M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Áp dụng", value: "Người · Thỏ · Cá · Thiên Thần" },
            { label: "Phí game", value: "2.500.000 Beli (V2 + V3)" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-dac-biet-v1-v3",
          name: "Tộc Race & V4 · Lấy & Up Trọn V1 → V3 Tộc Đặc Biệt (Cyborg / Quỷ)",
          variantLabel: "Cyborg / Quỷ V1→V3 (100K)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 100_000,
          badgeText: "V1 → V3",
          shortDescription:
            "Gộp trọn gói mở khóa V1 + up thẳng V2 → V3 cho Tộc Cyborg (Core Brain + Energy Core) hoặc Tộc Quỷ / Ghoul (Hellfire Torch + Heightened Senses).",
          description: buildBoostingDescription({
            summary: "Trọn gói mở V1 & nâng cấp thẳng V2 → V3 cho Tộc Cyborg hoặc Tộc Quỷ (Ghoul)",
            highlights: [
              "**Cyborg:** Săn Fist of Darkness + Law Raid lấy **Core Brain**, mở Cyborg V1 rồi up trọn V2 → V3.",
              "**Quỷ (Ghoul):** Farm 100 Ectoplasm + săn Cursed Captain lấy **Hellfire Torch**, mở Ghoul V1 rồi up trọn V2 → V3.",
            ],
            requirement:
              "Sea 2 (**Lv 1000+**) · Xong Bartilo & Don Swan · Sẵn **2.5M Beli** (+ **2.500 Frag** & 1 trái rác nếu lấy Cyborg).",
            slaLabel: "4 – 18 giờ",
          }),
          slaHours: 18,
          slaLabel: "4 – 18 giờ",
          servicePrerequisite: "Sea 2 (Lv 1000+) · Sẵn 2.5M Beli (+ 2.5K Frag nếu lấy Cyborg)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Áp dụng", value: "Tộc Cyborg hoặc Tộc Quỷ (Ghoul)" },
            { label: "Phạm vi", value: "Mở V1 + Up trọn V2 → V3" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-v4-1-gear",
          name: "Tộc Race & V4 · Up 1 Gear V4 (Mọi Tộc)",
          variantLabel: "Up 1 Gear (35K)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 35_000,
          shortDescription:
            "Đi Trial Trăng Tròn & train Ancient One lắp thêm 1 Gear V4 (áp dụng đồng giá mọi tộc, không phân biệt tộc).",
          description: buildBoostingDescription({
            summary: "Đi Trial Trăng Tròn & lắp thêm +1 Gear V4 (Đồng giá mọi tộc)",
            highlights: [
              "Áp dụng cho **tất cả các tộc** (Người, Thỏ, Cá, Thiên Thần, Quỷ, Cyborg) — không phụ thu phân biệt tộc.",
              "Hoàn thành 1 lượt Trial + train Ancient One và lắp đúng Gear Đỏ / Xanh theo ghi chú.",
            ],
            requirement:
              "Đã gạt cần V4 và có sẵn Fragment theo bậc train (Stage 2: 1K · Stage 3: 1.5K · Stage 4: 6.75K · Stage 5: 17.5K).",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Đã gạt cần V4 · Sẵn Fragment theo bậc train",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc nâng", value: "+1 Gear V4 (Đồng giá mọi tộc)" },
            { label: "Thời gian", value: "2 – 6 giờ" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-v4-2-gear",
          name: "Tộc Race & V4 · Up 2 Gear V4 (Mọi Tộc · -7%)",
          variantLabel: "Up 2 Gear (65K · -7%)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 65_000,
          originalPrice: 70_000,
          badgeText: "-7%",
          shortDescription:
            "Đi 2 lượt Trial Trăng Tròn & train Ancient One lắp thêm 2 Gear V4 chỉ 65K (gốc 70K · đồng giá mọi tộc).",
          description: buildBoostingDescription({
            summary: "Đi 2 lượt Trial Trăng Tròn & lắp thêm +2 Gear V4 (Mọi tộc · -7%)",
            highlights: [
              "Áp dụng đồng giá cho mọi tộc (kể cả Cyborg); lắp đúng nhánh Gear yêu cầu của bạn.",
            ],
            requirement: "Đã gạt cần V4 và sẵn đủ Fragment theo bậc train.",
            slaLabel: "4 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "4 – 10 giờ",
          servicePrerequisite: "Đã gạt cần V4 · Sẵn Fragment theo bậc train",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc nâng", value: "+2 Gear V4 (Mọi tộc · -7%)" },
            { label: "Thời gian", value: "4 – 10 giờ" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-v4-3-gear",
          name: "Tộc Race & V4 · Up 3 Gear V4 (Mọi Tộc · -10%)",
          variantLabel: "Up 3 Gear (95K · -10%)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 95_000,
          originalPrice: 105_000,
          badgeText: "-10%",
          shortDescription:
            "Đi 3 lượt Trial Trăng Tròn & train Ancient One lắp thêm 3 Gear V4 chỉ 95K (gốc 105K · đồng giá mọi tộc).",
          description: buildBoostingDescription({
            summary: "Đi 3 lượt Trial Trăng Tròn & lắp thêm +3 Gear V4 (Mọi tộc · -10%)",
            highlights: [
              "Hoàn thiện 3 lần Trial liên tiếp & train bậc tương ứng cho mọi tộc, lắp Gear đúng ghi chú.",
            ],
            requirement: "Đã gạt cần V4 và sẵn đủ Fragment theo bậc train.",
            slaLabel: "6 – 16 giờ",
          }),
          slaHours: 16,
          slaLabel: "6 – 16 giờ",
          servicePrerequisite: "Đã gạt cần V4 · Sẵn Fragment theo bậc train",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc nâng", value: "+3 Gear V4 (Mọi tộc · -10%)" },
            { label: "Thời gian", value: "6 – 16 giờ" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-v4-full-gear-toc-thuong",
          name: "Tộc Race & V4 · Full Gear V4 (Mọi Tộc · 5 Trials)",
          variantLabel: "Full Gear V4 (140K)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 140_000,
          originalPrice: 175_000,
          badgeText: "5 TRIALS",
          shortDescription:
            "Trọn bộ Full Gear V4 (5 Trial · 10 bậc train) đồng giá 140K cho mọi tộc (Người, Thỏ, Cá, Thiên Thần, Quỷ, Cyborg).",
          description: buildBoostingDescription({
            summary: "Full Gear V4 đồng giá cho mọi tộc (Human / Mink / Shark / Angel / Ghoul / Cyborg)",
            highlights: [
              "Không phân biệt tộc — hoàn thành đủ **5 Trial Trăng Tròn** và **10 bậc train** (Stage 1→5), lắp Gear đúng ghi chú.",
            ],
            requirement:
              "Đã gạt cần V4 và sẵn **26.750 Fragments** cho đủ 10 bậc train.",
            slaLabel: "12 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "12 – 24 giờ",
          servicePrerequisite: "Đã gạt cần V4 · Sẵn 26.750 Fragments",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Áp dụng", value: "Mọi tộc (kể cả Cyborg)" },
            { label: "Chi phí game", value: "26.750 Fragments (10 bậc)" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
      ],
    },

    // 6. TỘC DRACO & ĐAI DOJO (UPDATE RỒNG) — 8 gói đầy đủ
    {
      id: "bf_draco_dojo",
      variantGroup: "bf-draco-dojo",
      title: "Tộc Draco & Đai Dojo (Update Rồng)",
      shortTitle: "Tộc Draco & Dojo",
      icon: "draco",
      thumbnailUrl: "/images/catalog/bf-toc-draco-boss.webp",
      galleryUrls: [
        "/images/catalog/bf-toc-draco-boss-2.webp",
        "/images/catalog/bf-toc-draco-boss-3.webp",
        "/images/catalog/bf-toc-draco-boss-4.webp",
      ],
      summary:
        "Đủ 8 gói nhánh Update Rồng: Draco V1 (40K), V2 (40K), V3 (30K), V4 1 Gear (35K), V4 Full Gear (160K), Súng Rồng (45K), Kiếm Rồng (55K) & Full 8 Đai Dojo (120K).",
      accentTone: "rose",
      sortOrderBase: 190,
      packages: [
        {
          slug: "bf-draco-v4-full-gear",
          name: "Tộc Draco & Dojo · Draco V4 Full Gear",
          variantLabel: "Draco V4 Full (160K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 160_000,
          originalPrice: 175_000,
          badgeText: "8 GÓI",
          isFeatured: true,
          shortDescription:
            "Săn Prehistoric Island vượt chuỗi Trial of Flames và nâng trọn bộ Draco V4 Full Gear — gói lớn 160K.",
          description: buildBoostingDescription({
            summary: "Up Tộc Draco V4 Full Gear (Trial of Flames)",
            highlights: [
              "Săn **Prehistoric Island** vượt chuỗi **Trial of Flames** và hoàn thiện **Draco V4 Full Gear** đúng ghi chú.",
            ],
            requirement:
              "Đã có **Draco V3**, **500 Mastery Dragonheart & Dragonstorm**, đã kéo **Tim Leviathan về Hydra** và sẵn Fragment.",
            slaLabel: "18 – 48 giờ",
          }),
          slaHours: 48,
          slaLabel: "18 – 48 giờ",
          servicePrerequisite:
            "Draco V3 + 500 Mastery 2 vũ khí Rồng + Tim về Hydra + Frag",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Tộc Draco", value: "V1 · V2 · V3 · V4 Full Gear" },
            { label: "Dojo", value: "Súng/Kiếm Rồng · 8 Đai" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-draco-v1",
          name: "Tộc Draco & Dojo · Lấy Tộc Draco V1",
          variantLabel: "Draco V1 (40K)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 40_000,
          shortDescription:
            "Học Dragon Tether, săn Prehistoric Island bảo vệ di tích lấy Dragon Egg và đổi Tộc Draco V1.",
          description: buildBoostingDescription({
            summary: "Mở khóa Tộc Rồng Draco V1 tại Đảo Hydra",
            highlights: [
              "Săn **Prehistoric Island** thu thập **Dragon Egg** và trò chuyện Dragon Wizard đổi sang **Draco V1**.",
            ],
            requirement:
              "Sea 3 · Đã có **Đai Đen (Full 8 Đai Dojo)** và **Dragon Talon 500+ Mastery**.",
            slaLabel: "2 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "2 – 10 giờ",
          servicePrerequisite: "Sea 3 · Đai Đen Dojo + Dragon Talon 500+ Mastery",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Tộc mở khóa", value: "Draco V1 (Dragon Egg)" },
            { label: "Thời gian", value: "2 – 10 giờ" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-draco-v2",
          name: "Tộc Draco & Dojo · Up Tộc Draco V2",
          variantLabel: "Draco V2 (40K)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 40_000,
          shortDescription:
            "Săn đủ 5 Fire Flowers trên các đảo Sea 3 và nâng cấp Tộc Draco V2 (tăng sải cánh bay lượn).",
          description: buildBoostingDescription({
            summary: "Nâng cấp Tộc Rồng Draco lên V2 (5 Fire Flowers)",
            highlights: [
              "Tìm đủ **5 Fire Flowers** theo nhiệm vụ Dragon Wizard để lên **Draco V2**.",
            ],
            requirement: "Đang là **Draco V1** và có sẵn **1.000.000 Beli**.",
            slaLabel: "2 – 8 giờ",
          }),
          slaHours: 8,
          slaLabel: "2 – 8 giờ",
          servicePrerequisite: "Draco V1 · Sẵn 1.000.000 Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Draco V2 (5 Fire Flowers)" },
            { label: "Phí game", value: "1.000.000 Beli" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-draco-v3",
          name: "Tộc Draco & Dojo · Up Tộc Draco V3",
          variantLabel: "Draco V3 (30K)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 30_000,
          shortDescription:
            "Hạ Terrorshark và nâng cấp Tộc Draco V3 (cần Draco V2, xong Horned Man Quest & 3M Beli).",
          description: buildBoostingDescription({
            summary: "Nâng cấp Tộc Rồng Draco lên V3 (Primordial Reign)",
            highlights: [
              "Đi biển hạ **Terrorshark** theo nhiệm vụ Dragon Wizard và kích hoạt kỹ năng **Draco V3**.",
            ],
            requirement:
              "Đang là **Draco V2**, đã xong **Horned Man Quest (Rainbow Haki)** và sẵn **3.000.000 Beli**.",
            slaLabel: "2 – 8 giờ",
          }),
          slaHours: 8,
          slaLabel: "2 – 8 giờ",
          servicePrerequisite:
            "Draco V2 · Xong Horned Man Quest (Rainbow Haki) · Sẵn 3M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Draco V3 (Primordial Reign)" },
            { label: "Phí game", value: "3.000.000 Beli" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-draco-v4-1-gear",
          name: "Tộc Draco & Dojo · Draco V4 · 1 Gear",
          variantLabel: "Draco V4 · 1 Gear (35K)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 35_000,
          shortDescription:
            "Đi 1 lượt Prehistoric Island vượt Trial of Flames và lắp thêm +1 Gear cho Tộc Draco V4.",
          description: buildBoostingDescription({
            summary: "Vượt 1 lượt Trial of Flames lắp +1 Gear Draco V4",
            highlights: [
              "Săn **Prehistoric Island**, hoàn thành 1 lượt **Trial of Flames** và lắp Gear theo yêu cầu.",
            ],
            requirement:
              "Draco V3 · Đủ 500 Mastery Dragonheart & Dragonstorm · Đã kéo Tim về Hydra · Sẵn Fragment.",
            slaLabel: "3 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "3 – 12 giờ",
          servicePrerequisite: "Đủ điều kiện Trial of Flames · Sẵn Fragment",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "+1 Gear Draco V4 (Trial of Flames)" },
            { label: "Thời gian", value: "3 – 12 giờ" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-lay-sung-rong-dragonstorm",
          name: "Tộc Draco & Dojo · Lấy Súng Rồng (Dragonstorm)",
          variantLabel: "Súng Rồng (45K)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 45_000,
          shortDescription:
            "Farm đủ 2 Dragon Eggs, 10 Dinosaur Bones, 5 Dragon Scales & 30 Blaze Embers chế Súng Rồng.",
          description: buildBoostingDescription({
            summary: "Farm trọn nguyên liệu & chế tạo Súng Rồng (Dragonstorm)",
            highlights: [
              "Gom đủ **2 Dragon Eggs, 10 Dinosaur Bones, 5 Dragon Scales, 30 Blaze Embers** và chế tại Hydra.",
            ],
            requirement: "Sea 3 · Đã đạt **Đai Đỏ / Đai Đen Dojo**.",
            slaLabel: "4 – 14 giờ",
          }),
          slaHours: 14,
          slaLabel: "4 – 14 giờ",
          servicePrerequisite: "Sea 3 · Đã đạt Đai Đỏ / Đai Đen Dojo",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vũ khí", value: "Dragonstorm (Legendary Gun)" },
            { label: "Thời gian", value: "4 – 14 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-kiem-rong-dragonheart",
          name: "Tộc Draco & Dojo · Lấy Kiếm Rồng (Dragonheart)",
          variantLabel: "Kiếm Rồng (55K)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 55_000,
          shortDescription:
            "Farm đủ 1 Dragon Egg, 6 Dinosaur Bones & 15 Blaze Embers chế Kiếm Rồng (Dragonheart).",
          description: buildBoostingDescription({
            summary: "Farm trọn nguyên liệu & chế tạo Kiếm Rồng (Dragonheart)",
            highlights: [
              "Gom đủ **1 Dragon Egg, 6 Dinosaur Bones, 15 Blaze Embers** và chế tạo vào kho đồ.",
            ],
            requirement: "Sea 3 · Đã đạt **Đai Đỏ / Đai Đen Dojo**.",
            slaLabel: "4 – 14 giờ",
          }),
          slaHours: 14,
          slaLabel: "4 – 14 giờ",
          servicePrerequisite: "Sea 3 · Đã đạt Đai Đỏ / Đai Đen Dojo",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vũ khí", value: "Dragonheart (Legendary Sword)" },
            { label: "Thời gian", value: "4 – 14 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-full-8-dai-dojo",
          name: "Tộc Draco & Dojo · Full 8 Đai Dojo (Trắng → Đen)",
          variantLabel: "Full 8 Đai Dojo (120K)",
          variantSortOrder: 7,
          isPrimaryCard: false,
          price: 120_000,
          badgeText: "8 ĐAI",
          shortDescription:
            "Hoàn thành tuần tự đủ 8 nhiệm vụ Dojo Trainer từ Đai Trắng đến Đai Đen (mở Draco V1 & vũ khí Rồng).",
          description: buildBoostingDescription({
            summary: "Hoàn thành trọn bộ 8 Đai Dojo (White → Black Belt)",
            highlights: [
              "Mở khóa quyền lấy **Draco V1, Súng Rồng và Kiếm Rồng** tại Đảo Hydra.",
              "Game giới hạn tối đa **3 đai / 12 giờ**, vì vậy hoàn tất đủ 8 đai cần khoảng 24–48 giờ.",
            ],
            requirement: "Đã mở **Sea 3** và **Dragon Talon 500+ Mastery**.",
            slaLabel: "24 – 48 giờ",
          }),
          slaHours: 48,
          slaLabel: "24 – 48 giờ",
          servicePrerequisite:
            "Sea 3 · Dragon Talon 500+ Mastery (giới hạn 3 đai / 12 giờ)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Hoàn thiện", value: "Full 8 Đai (White → Black)" },
            { label: "Giới hạn game", value: "3 đai / 12 giờ · 24–48h" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
      ],
    },

    // 7. RANDOM ACC BLOX FRUITS (3 THẺ RIÊNG: MINI 9K · PRO 29K · ULTRA 49K · GIAO TỰ ĐỘNG 24/7) — 3 sản phẩm
    {
      id: "bf_acc_random",
      variantGroup: null,
      title: "Random Acc Blox Fruits (Mini · Pro · Ultra)",
      shortTitle: "Random Acc",
      icon: "acc_random",
      thumbnailUrl: "/images/catalog/bf-acc-random.webp",
      galleryUrls: [
        "/images/catalog/bf-acc-random-mini.webp",
        "/images/catalog/bf-acc-random-pro.webp",
        "/images/catalog/bf-acc-random-ultra.webp",
      ],
      summary:
        "3 thẻ sản phẩm riêng biệt hiển thị trực tiếp trong mục Random Acc (giao TK|MK tự động 24/7 từ kho FIFO): Mini (9K), Pro (29K), Ultra (49K).",
      accentTone: "emerald",
      sortOrderBase: 210,
      packages: [
        {
          slug: "bf-acc-random-mini-9k",
          name: "Acc Random Blox Fruits · Hạng Mini",
          variantLabel: "Mini (9K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 9_000,
          badgeText: "MINI · 24/7",
          isFeatured: true,
          productMode: "paid_auto",
          gameServiceType: "account_random",
          thumbnailUrl: "/images/catalog/bf-acc-random-mini.webp",
          galleryUrls: [
            "/images/catalog/bf-acc-random-mini-2.webp",
            "/images/catalog/bf-acc-random-mini-3.webp",
            "/images/catalog/bf-acc-random-mini-4.webp",
          ],
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 10, unit_price: 8_000 }],
          shortDescription:
            "Acc Random Blox Fruits hạng Mini (9K) — trả TK|MK tự động 24/7 ngay sau thanh toán. Mua x10 còn 8K/acc.",
          description: [
            "**Acc Random Blox Fruits — Hạng Mini (9.000 ₫)**",
            "- Giao **TK | MK tự động 24/7** ngay tại mục Đơn hàng sau khi thanh toán.",
            "- Hạng **Mini** (ngẫu nhiên theo kho shop nạp, không cam kết trước vật phẩm cố định).",
            "- Mua từ **10 acc** còn **8.000 ₫/acc**.",
          ].join("\n"),
          slaHours: 0,
          slaLabel: "",
          servicePrerequisite: "",
          prePurchaseNote: DEFAULT_ACC_RANDOM_NOTE,
          customSpecs: [
            { label: "Hạng túi mù", value: "Mini · Ngẫu nhiên theo kho" },
            { label: "Giao hàng", value: "Tự động TK|MK 24/7" },
          ],
          serviceFields: [],
        },
        {
          slug: "bf-acc-random-pro-29k",
          name: "Acc Random Blox Fruits · Hạng Pro",
          variantLabel: "Pro (29K)",
          variantSortOrder: 1,
          isPrimaryCard: true,
          price: 29_000,
          badgeText: "PRO · PHỔ BIẾN",
          isFeatured: true,
          productMode: "paid_auto",
          gameServiceType: "account_random",
          thumbnailUrl: "/images/catalog/bf-acc-random-pro.webp",
          galleryUrls: [
            "/images/catalog/bf-acc-random-pro-2.webp",
            "/images/catalog/bf-acc-random-pro-3.webp",
            "/images/catalog/bf-acc-random-pro-4.webp",
          ],
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 3, unit_price: 28_000 },
            { min_qty: 5, unit_price: 27_000 },
          ],
          shortDescription:
            "Acc Random Blox Fruits hạng Pro (29K) — phân khúc tầm trung giao TK|MK tự động 24/7. Mua x3 còn 28K, x5 còn 27K.",
          description: [
            "**Acc Random Blox Fruits — Hạng Pro (29.000 ₫)**",
            "- Giao **TK | MK tự động 24/7** ngay tại mục Đơn hàng sau khi thanh toán.",
            "- Hạng **Pro** phân khúc tầm trung, ngẫu nhiên theo lô kho shop nạp.",
            "- Mua nhiều: **x3 còn 28K/acc**, **x5 còn 27K/acc**.",
          ].join("\n"),
          slaHours: 0,
          slaLabel: "",
          servicePrerequisite: "",
          prePurchaseNote: DEFAULT_ACC_RANDOM_NOTE,
          customSpecs: [
            { label: "Hạng túi mù", value: "Pro · Tầm trung theo kho" },
            { label: "Mua nhiều", value: "x3: 28K · x5: 27K/acc" },
          ],
          serviceFields: [],
        },
        {
          slug: "bf-acc-random-ultra-49k",
          name: "Acc Random Blox Fruits · Hạng Ultra",
          variantLabel: "Ultra (49K)",
          variantSortOrder: 2,
          isPrimaryCard: true,
          price: 49_000,
          badgeText: "ULTRA · 24/7",
          productMode: "paid_auto",
          gameServiceType: "account_random",
          thumbnailUrl: "/images/catalog/bf-acc-random-ultra.webp",
          galleryUrls: [
            "/images/catalog/bf-acc-random-ultra-2.webp",
            "/images/catalog/bf-acc-random-ultra-3.webp",
            "/images/catalog/bf-acc-random-ultra-4.webp",
          ],
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 3, unit_price: 47_000 },
            { min_qty: 5, unit_price: 46_000 },
          ],
          shortDescription:
            "Acc Random Blox Fruits hạng Ultra (49K) — phân khúc cao cấp giao TK|MK tự động 24/7. Mua x3 còn 47K, x5 còn 46K.",
          description: [
            "**Acc Random Blox Fruits — Hạng Ultra (49.000 ₫)**",
            "- Giao **TK | MK tự động 24/7** ngay tại mục Đơn hàng sau khi thanh toán.",
            "- Hạng **Ultra** phân khúc cao nhất trong 3 hạng Random, ngẫu nhiên theo lô kho shop nạp.",
            "- Mua nhiều: **x3 còn 47K/acc**, **x5 còn 46K/acc**.",
          ].join("\n"),
          slaHours: 0,
          slaLabel: "",
          servicePrerequisite: "",
          prePurchaseNote: DEFAULT_ACC_RANDOM_NOTE,
          customSpecs: [
            { label: "Hạng túi mù", value: "Ultra · Cao cấp theo kho" },
            { label: "Mua nhiều", value: "x3: 47K · x5: 46K/acc" },
          ],
          serviceFields: [],
        },
      ],
    },

    // 8. NẠP ROBUX 120H CHÍNH HÃNG (3 BẬC RATE: 25K → 22.5K → 20K / 100 ROBUX) — 7 gói
    {
      id: "bf_robux_120h",
      variantGroup: "bf-robux-120h",
      title: "Nạp Robux 120h Chính Hãng (25K → 22.5K → 20K)",
      shortTitle: "Robux 120h",
      icon: "robux",
      thumbnailUrl: "/images/catalog/bf-robux-120h.webp",
      galleryUrls: [
        "/images/catalog/bf-robux-120h-2.webp",
        "/images/catalog/bf-robux-120h-3.webp",
        "/images/catalog/bf-robux-120h-4.webp",
      ],
      summary:
        "3 bậc rate minh bạch (chịu thuế 30%, chờ 120h, không hỏi mật khẩu): Lẻ 25K/100R$ · Từ 1.000R$ còn 22.5K/100R$ · Từ 5.000R$ còn 20K/100R$.",
      accentTone: "emerald",
      sortOrderBase: 10,
      packages: [
        {
          slug: "bf-robux-120h-100",
          name: "Robux 120h Chính Hãng · 100 Robux (Rate 25K)",
          variantLabel: "100 Robux (25K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 25_000,
          badgeText: "25K → 20K",
          isFeatured: true,
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 10, unit_price: 22_500 },
            { min_qty: 50, unit_price: 20_000 },
          ],
          shortDescription:
            "Nhận thực 100 Robux sau 120h (tạo Gamepass 143 R$) — Rate 25K. Mua x10 còn 22.5K · x50 còn 20K/100R$.",
          description: buildRobux120hDescription({
            robuxReceive: 100,
            gamepassPrice: 143,
            rateLabel: "Rate lẻ 25K / 100R$",
            extraNote:
              "Tự động giảm rate khi mua nhiều: **x10 (1.000R$) còn 22.5K/100R$** · **x50 (5.000R$) còn 20K/100R$**.",
          }),
          slaHours: 2,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite:
            "Tạo sẵn Gamepass giá 143 Robux (đã tính thuế 30%) · Không cần MK",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Bảng rate", value: "25K → 22.5K → 20K / 100R$" },
            { label: "Thời gian", value: "Về sau 120h · Không cần MK" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-200",
          name: "Robux 120h Chính Hãng · 200 Robux (Rate 25K)",
          variantLabel: "200 Robux (50K)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 50_000,
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 5, unit_price: 45_000 },
            { min_qty: 25, unit_price: 40_000 },
          ],
          shortDescription:
            "Nhận thực 200 Robux sau 120h (Gamepass 286 R$) — 50K. Mua x5 còn 45K (rate 22.5K), x25 còn 40K (rate 20K).",
          description: buildRobux120hDescription({
            robuxReceive: 200,
            gamepassPrice: 286,
            rateLabel: "Rate 25K / 100R$",
            extraNote:
              "Mua **x5 (1.000R$)** giảm còn **45K/gói (22.5K/100R$)** · **x25 (5.000R$)** còn **40K/gói (20K/100R$)**.",
          }),
          slaHours: 2,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass 286 Robux · Không cần MK",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Nhận thực", value: "200 Robux (Rate 25K/100R$)" },
            { label: "Giá Gamepass", value: "286 Robux (đã trừ thuế 30%)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-500",
          name: "Robux 120h Chính Hãng · 500 Robux (Rate 25K)",
          variantLabel: "500 Robux (125K)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 125_000,
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 112_500 },
            { min_qty: 10, unit_price: 100_000 },
          ],
          shortDescription:
            "Nhận thực 500 Robux sau 120h (Gamepass 715 R$) — 125K. Mua x2 còn 225K (22.5K/100R$), x10 còn 1.000K (20K/100R$).",
          description: buildRobux120hDescription({
            robuxReceive: 500,
            gamepassPrice: 715,
            rateLabel: "Rate 25K / 100R$",
            extraNote:
              "Mua **x2 (1.000R$)** giảm còn **112.5K/gói (22.5K/100R$)** · **x10 (5.000R$)** còn **100K/gói (20K/100R$)**.",
          }),
          slaHours: 2,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass 715 Robux · Không cần MK",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Nhận thực", value: "500 Robux (Rate 25K/100R$)" },
            { label: "Giá Gamepass", value: "715 Robux (đã trừ thuế 30%)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-1000",
          name: "Robux 120h Chính Hãng · 1.000 Robux (Rate 22.5K · -10%)",
          variantLabel: "1.000 Robux (225K · -10%)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 225_000,
          originalPrice: 250_000,
          badgeText: "22.5K · -10%",
          isFeatured: true,
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 5, unit_price: 200_000 }],
          shortDescription:
            "Nhận thực 1.000 Robux sau 120h (Gamepass 1.429 R$) — 225K (rate 22.5K/100R$, tiết kiệm 25K). Mua x5 còn 200K/gói.",
          description: buildRobux120hDescription({
            robuxReceive: 1_000,
            gamepassPrice: 1_429,
            rateLabel: "Rate ưu đãi 22.5K / 100R$ (-10%)",
            extraNote:
              "Tiết kiệm **25.000 ₫** so với rate lẻ; mua **x5 (5.000R$)** giảm tiếp còn **200K/gói (rate 20K/100R$)**.",
          }),
          slaHours: 2,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass 1.429 Robux · Không cần MK",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Nhận thực", value: "1.000 Robux (Rate 22.5K/100R$)" },
            { label: "Giá Gamepass", value: "1.429 Robux (đã trừ thuế 30%)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-2000",
          name: "Robux 120h Chính Hãng · 2.000 Robux (Rate 22.5K · -10%)",
          variantLabel: "2.000 Robux (450K · -10%)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 450_000,
          originalPrice: 500_000,
          badgeText: "22.5K · -10%",
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 3, unit_price: 400_000 }],
          shortDescription:
            "Nhận thực 2.000 Robux sau 120h (Gamepass 2.858 R$) — 450K (rate 22.5K/100R$, tiết kiệm 50K). Mua x3 còn 400K/gói.",
          description: buildRobux120hDescription({
            robuxReceive: 2_000,
            gamepassPrice: 2_858,
            rateLabel: "Rate ưu đãi 22.5K / 100R$ (-10%)",
            extraNote:
              "Tiết kiệm **50.000 ₫** so với rate lẻ; mua **x3 (6.000R$)** giảm tiếp còn **400K/gói (rate 20K/100R$)**.",
          }),
          slaHours: 3,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass 2.858 Robux · Không cần MK",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Nhận thực", value: "2.000 Robux (Rate 22.5K/100R$)" },
            { label: "Giá Gamepass", value: "2.858 Robux (đã trừ thuế 30%)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-5000",
          name: "Robux 120h Chính Hãng · 5.000 Robux (Rate 20K · -20%)",
          variantLabel: "5.000 Robux (1.000K · -20%)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 1_000_000,
          originalPrice: 1_250_000,
          badgeText: "20K · -20%",
          gameServiceType: "item",
          allowMultiQuantity: true,
          shortDescription:
            "Nhận thực 5.000 Robux sau 120h (Gamepass 7.143 R$) — 1.000K (chạm rate tốt nhất 20K/100R$, tiết kiệm 250K).",
          description: buildRobux120hDescription({
            robuxReceive: 5_000,
            gamepassPrice: 7_143,
            rateLabel: "Rate gói lớn 20K / 100R$ (-20%)",
            extraNote: "Tiết kiệm **250.000 ₫** so với giá lẻ 25K/100R$.",
          }),
          slaHours: 4,
          slaLabel: "30 phút – 3 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass 7.143 Robux · Không cần MK",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Nhận thực", value: "5.000 Robux (Rate 20K/100R$)" },
            { label: "Giá Gamepass", value: "7.143 Robux (đã trừ thuế 30%)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-10000",
          name: "Robux 120h Chính Hãng · 10.000 Robux (Rate 20K · -20%)",
          variantLabel: "10.000 Robux (2.000K · -20%)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 2_000_000,
          originalPrice: 2_500_000,
          badgeText: "20K · -20%",
          gameServiceType: "item",
          allowMultiQuantity: true,
          shortDescription:
            "Nhận thực 10.000 Robux sau 120h (Gamepass 14.286 R$) — 2.000K (rate 20K/100R$, tiết kiệm 500K).",
          description: buildRobux120hDescription({
            robuxReceive: 10_000,
            gamepassPrice: 14_286,
            rateLabel: "Rate gói lớn 20K / 100R$ (-20%)",
            extraNote: "Tiết kiệm **500.000 ₫** so với giá lẻ 25K/100R$.",
          }),
          slaHours: 4,
          slaLabel: "30 phút – 4 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass 14.286 Robux · Không cần MK",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Nhận thực", value: "10.000 Robux (Rate 20K/100R$)" },
            { label: "Giá Gamepass", value: "14.286 Robux (đã trừ thuế 30%)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
      ],
    },

    // 9. GAMEPASS & VẬT PHẨM ROBUX BLOX FRUITS (7 GAMEPASS + 7 VẬT PHẨM · RATE 25K/100R$) — 14 gói
    {
      id: "bf_gamepass",
      variantGroup: "bf-gamepass",
      title: "Gamepass & Vật Phẩm Robux (Gift)",
      shortTitle: "Gamepass & Vật Phẩm",
      icon: "gamepass",
      thumbnailUrl: "/images/catalog/bf-gamepass.webp",
      galleryUrls: [
        "/images/catalog/bf-gamepass-2.webp",
        "/images/catalog/bf-gamepass-3.webp",
        "/images/catalog/bf-gamepass-4.webp",
      ],
      summary:
        "Đủ 7 Gamepass (Dark Blade, 2x Mastery/Money, +1 Storage, 2x Boss Drops, Fast Boats, Fruit Notifier) & 7 Vật phẩm Robux (Cuộn Scrolls, 2x EXP 1–12h, Stat Refund, Race Reroll) theo rate 25K/100R$ (19K – 675K).",
      accentTone: "emerald",
      sortOrderBase: 20,
      packages: [
        {
          slug: "bf-gp-dark-blade-yoru",
          name: "Gamepass Blox Fruits · Dark Blade (Kiếm Yoru · 1.200 R$)",
          variantLabel: "GP Dark Blade (300K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: calcRobuxItemVnd(1_200),
          badgeText: "14 MÓN GIFT",
          isFeatured: true,
          gameServiceType: "item",
          shortDescription:
            "Gift Gamepass Dark Blade (Kiếm Yoru · 1.200 R$) qua Username — không cần mật khẩu.",
          description: buildGiftItemDescription({
            title: "Gamepass Dark Blade (Kiếm Yoru)",
            robuxCost: 1_200,
            highlights: [
              "Mở khóa thanh kiếm Mythical **Dark Blade (Yoru)** (nâng cấp được Yoru V2 / V3).",
              "Hỗ trợ Gift dùng ngay hoặc cất Rương để Trade.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [
            { label: "Đủ 14 món", value: "7 GP · Scrolls · 2x EXP" },
            { label: "Hình thức", value: "Gift Username · Không cần MK" },
          ],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-2x-mastery",
          name: "Gamepass & Perm · 2x Mastery (450 R$)",
          variantLabel: "GP 2x Mastery (113K)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(450),
          gameServiceType: "item",
          shortDescription:
            "Gift Gamepass 2x Mastery (450 R$) — nhân đôi tốc độ cày Mastery cho Trái, Kiếm, Súng & Võ.",
          description: buildGiftItemDescription({
            title: "Gamepass 2x Mastery",
            robuxCost: 450,
            highlights: [
              "Nhân đôi EXP Mastery vĩnh viễn cho mọi Trái Ác Quỷ, Kiếm, Súng và Võ.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [
            { label: "Giá game", value: "450 Robux (Rate 25K/100R$)" },
            { label: "Hiệu lực", value: "Vĩnh viễn" },
          ],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-2x-money",
          name: "Gamepass & Perm · 2x Money (450 R$)",
          variantLabel: "GP 2x Money (113K)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(450),
          gameServiceType: "item",
          shortDescription:
            "Gift Gamepass 2x Money (450 R$) — nhân đôi Beli nhận từ Quest, Boss và Sea Beast.",
          description: buildGiftItemDescription({
            title: "Gamepass 2x Money",
            robuxCost: 450,
            highlights: [
              "Nhân đôi toàn bộ lượng Beli nhận từ Quest, Boss, Rương và săn Sea Beast.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [
            { label: "Giá game", value: "450 Robux (Rate 25K/100R$)" },
            { label: "Hiệu lực", value: "Vĩnh viễn" },
          ],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-fruit-storage",
          name: "Gamepass & Perm · +1 Fruit Storage (400 R$)",
          variantLabel: "GP +1 Storage (100K)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(400),
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 3, unit_price: 98_000 },
            { min_qty: 5, unit_price: 96_000 },
          ],
          shortDescription:
            "Gift +1 Fruit Storage (400 R$) tăng slot rương trái. Mua từ x3 còn 98K, x5 còn 96K/slot.",
          description: buildGiftItemDescription({
            title: "Gamepass +1 Fruit Storage",
            robuxCost: 400,
            highlights: [
              "Tăng thêm **+1 sức chứa** cho mỗi loại Trái trong rương (mua nhiều: **x3 còn 98K**, **x5 còn 96K/slot**).",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [
            { label: "Giá game", value: "400 Robux (Rate 25K/100R$)" },
            { label: "Mua nhiều", value: "x3: 98K · x5: 96K/slot" },
          ],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-2x-boss-drops",
          name: "Gamepass & Perm · 2x Boss Drops (350 R$)",
          variantLabel: "GP 2x Boss Drops (88K)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(350),
          gameServiceType: "item",
          shortDescription:
            "Gift Gamepass 2x Boss Drops (350 R$) — nhân đôi tỷ lệ rơi vũ khí và phụ kiện hiếm từ Boss.",
          description: buildGiftItemDescription({
            title: "Gamepass 2x Boss Drops Chance",
            robuxCost: 350,
            highlights: [
              "Nhân đôi tỷ lệ rơi kiếm, súng và phụ kiện hiếm từ toàn bộ Boss trong 3 Sea.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "350 Robux (Rate 25K/100R$)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-fast-boats",
          name: "Gamepass & Perm · Fast Boats (350 R$)",
          variantLabel: "GP Fast Boats (88K)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(350),
          gameServiceType: "item",
          shortDescription:
            "Gift Gamepass Fast Boats (350 R$) — mở khóa thuyền Miracle & The Sentinel tốc độ cao.",
          description: buildGiftItemDescription({
            title: "Gamepass Fast Boats (Thuyền Nhanh)",
            robuxCost: 350,
            highlights: [
              "Mở khóa thuyền Miracle & The Sentinel đi săn Sea Beast, Mirage & Đảo Cáo siêu nhanh.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "350 Robux (Rate 25K/100R$)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-fruit-notifier",
          name: "Gamepass & Perm · Fruit Notifier (2.700 R$)",
          variantLabel: "GP Fruit Notifier (675K)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(2_700),
          badgeText: "2.700 R$",
          gameServiceType: "item",
          shortDescription:
            "Gift Gamepass Fruit Notifier (2.700 R$) — định vị chính xác khoảng cách khi Trái Ác Quỷ mọc.",
          description: buildGiftItemDescription({
            title: "Gamepass Fruit Notifier (Định Vị Trái)",
            robuxCost: 2_700,
            highlights: [
              "Thông báo ngay bằng âm thanh & khoảng cách (mét) mỗi khi Trái Ác Quỷ xuất hiện trên bản đồ.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "2.700 Robux (Rate 25K/100R$)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-item-legendary-scrolls-5x",
          name: "Vật Phẩm Robux · 5x Legendary Scrolls (800 R$)",
          variantLabel: "5x Legendary Scrolls (200K)",
          variantSortOrder: 7,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(800),
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 194_000 },
            { min_qty: 3, unit_price: 190_000 },
          ],
          shortDescription:
            "Gift gói 5x Legendary Scrolls (800 R$) ép phù phép Enchant vũ khí tại Dragon Talon Sage (Sea 3). Mua nhiều còn 194K (x2) / 190K (x3).",
          description: buildGiftItemDescription({
            title: "5x Legendary Scrolls (Cuộn Phù Phép Huyền Thoại)",
            robuxCost: 800,
            highlights: [
              "Dùng tại **Dragon Talon Sage (Tiki Outpost · Sea 3)** để roll chỉ số Enchant hiếm & lời nguyền cho Kiếm / Súng.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Dùng tại Sea 3",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "800 Robux (Rate 25K/100R$)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-item-mythical-scrolls-3x",
          name: "Vật Phẩm Robux · 3x Mythical Scrolls (1.500 R$)",
          variantLabel: "3x Mythical Scrolls (375K)",
          variantSortOrder: 8,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(1_500),
          badgeText: "MYTHICAL",
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 360_000 },
            { min_qty: 3, unit_price: 352_000 },
          ],
          shortDescription:
            "Gift gói 3x Mythical Scrolls (1.500 R$) tỷ lệ cao ra Blessing / Curse cực mạnh cho Kiếm & Súng. Mua nhiều còn 360K (x2) / 352K (x3).",
          description: buildGiftItemDescription({
            title: "3x Mythical Scrolls (Cuộn Phù Phép Thần Thoại)",
            robuxCost: 1_500,
            highlights: [
              "Cuộn ép Enchant cấp cao nhất Blox Fruits, tăng mạnh cơ hội ra **Blessing / Curse** tại Tiki Outpost (Sea 3).",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Dùng tại Sea 3",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "1.500 Robux (Rate 25K/100R$)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-item-2x-exp-1h",
          name: "Vật Phẩm Robux · 2x EXP (1 Giờ · 99 R$)",
          variantLabel: "2x EXP 1 Giờ (25K)",
          variantSortOrder: 9,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(99),
          gameServiceType: "item",
          allowMultiQuantity: true,
          shortDescription:
            "Gift 2x EXP trong 1 giờ (99 R$) — nhân đôi kinh nghiệm cày cấp nhanh.",
          description: buildGiftItemDescription({
            title: "2x EXP · 1 Giờ",
            robuxCost: 99,
            highlights: [
              "Nhân đôi kinh nghiệm từ Quest & quái trong **60 phút** (cộng dồn thời gian khi kích hoạt nhiều lần).",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "99 Robux (Rate 25K/100R$)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-item-2x-exp-6h",
          name: "Vật Phẩm Robux · 2x EXP (6 Giờ · 450 R$)",
          variantLabel: "2x EXP 6 Giờ (113K)",
          variantSortOrder: 10,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(450),
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 108_000 }],
          shortDescription:
            "Gift 2x EXP trong 6 giờ (450 R$) — tối ưu cho các phiên cày cấp liên tục. Mua x2 còn 108K/gói.",
          description: buildGiftItemDescription({
            title: "2x EXP · 6 Giờ",
            robuxCost: 450,
            highlights: [
              "Nhân đôi kinh nghiệm suốt **6 giờ** cày quái & nhiệm vụ (có thể Gift cất Rương để dùng dần).",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "450 Robux (Rate 25K/100R$)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-item-2x-exp-12h",
          name: "Vật Phẩm Robux · 2x EXP (12 Giờ · 850 R$)",
          variantLabel: "2x EXP 12 Giờ (213K)",
          variantSortOrder: 11,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(850),
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 204_000 }],
          shortDescription:
            "Gift 2x EXP trong 12 giờ (850 R$) — gói x2 kinh nghiệm dài nhất trong shop. Mua x2 còn 204K/gói.",
          description: buildGiftItemDescription({
            title: "2x EXP · 12 Giờ",
            robuxCost: 850,
            highlights: [
              "Nhân đôi kinh nghiệm **12 giờ** liên tục (chỉ tính thời gian online trong game).",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "850 Robux (Rate 25K/100R$)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-item-stat-refund",
          name: "Vật Phẩm Robux · Stat Refund / Tẩy Chỉ Số (75 R$)",
          variantLabel: "Stat Refund (19K)",
          variantSortOrder: 12,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(75),
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 3, unit_price: 18_000 }],
          shortDescription:
            "Gift Stat Refund (75 R$) — hoàn lại toàn bộ điểm chỉ số để build lại Trái / Kiếm / Súng. Mua x3 còn 18K/lượt.",
          description: buildGiftItemDescription({
            title: "Stat Refund (Tẩy Điểm Chỉ Số)",
            robuxCost: 75,
            highlights: [
              "Reset toàn bộ điểm Melee / Defense / Sword / Gun / Blox Fruit ngay lập tức.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "75 Robux (Rate 25K/100R$)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-item-race-reroll",
          name: "Vật Phẩm Robux · Race Reroll / Đổi Tộc (90 R$)",
          variantLabel: "Race Reroll (23K)",
          variantSortOrder: 13,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(90),
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 3, unit_price: 22_000 }],
          shortDescription:
            "Gift Race Reroll (90 R$) — xoay ngẫu nhiên sang Human, Rabbit (Mink), Shark hoặc Angel. Mua x3 còn 22K/lượt.",
          description: buildGiftItemDescription({
            title: "Race Reroll (Xoay Đổi Tộc Ngẫu Nhiên)",
            robuxCost: 90,
            highlights: [
              "Xoay đổi sang 1 trong 4 tộc cơ bản (Human, Rabbit, Shark, Angel) mà không tốn 3.000 Fragments.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "90 Robux (Rate 25K/100R$)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
      ],
    },

    // 10. TRÁI ÁC QUỶ VĨNH VIỄN (ĐỦ 36 TRÁI MỚI NHẤT TỪ 300 ROBUX TRỞ LÊN · GIFT QUA USERNAME · RATE 25K/100R$) — 36 gói
    {
      id: "bf_perm_fruits",
      variantGroup: "bf-perm-fruits",
      title: "Trái Ác Quỷ Vĩnh Viễn (Perm Fruit)",
      shortTitle: "Trái Vĩnh Viễn",
      icon: "perm_fruit",
      thumbnailUrl: "/images/catalog/bf-perm-fruits.webp",
      galleryUrls: [
        "/images/catalog/bf-perm-fruits-2.webp",
        "/images/catalog/bf-perm-fruits-3.webp",
        "/images/catalog/bf-perm-fruits-4.webp",
      ],
      summary:
        "Đủ 36 Trái Vĩnh Viễn mới nhất từ 300 Robux trở lên theo rate 25K/100R$ (Spike 95K → Dragon 1.250K): Dragon, Control Rework, Kitsune, Magnet, Yeti, Tiger, Spirit, Gas, Dough, Buddha, Portal, Lightning, Creation, Eagle...",
      accentTone: "indigo",
      sortOrderBase: 40,
      packages: [
        // 14 Trái Mythical (5.000 R$ → 2.300 R$)
        createPermFruitPackage({
          slug: "bf-perm-dragon",
          fruitLabel: "Dragon",
          vnLabel: "Rồng Đông / Tây",
          rarity: "Mythical",
          robuxCost: 5_000,
          roleSummary: "Trái Mythical đỉnh cao Update Rồng (hóa thân Đông / Tây)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          badgeText: "36 TRÁI PERM",
          isFeatured: true,
          customSpecs: [
            { label: "36 Trái ≥300R$", value: "Spike 95K → Dragon 1.250K" },
            { label: "Hình thức", value: "Gift Username · Không cần MK" },
          ],
        }),
        createPermFruitPackage({
          slug: "bf-perm-control",
          fruitLabel: "Control",
          vnLabel: "Kiểm Soát · Rework",
          rarity: "Mythical",
          robuxCost: 4_000,
          roleSummary: "Bản Control Rework mới nhất, mở phòng không gian khống chế & combo cực mạnh",
          variantSortOrder: 1,
          isFeatured: true,
        }),
        createPermFruitPackage({
          slug: "bf-perm-kitsune",
          fruitLabel: "Kitsune",
          vnLabel: "Cáo Chín Đuôi",
          rarity: "Mythical",
          robuxCost: 4_000,
          roleSummary: "Tốc độ chạy nhanh hàng đầu, cực mạnh cả PvP lẫn săn biển",
          variantSortOrder: 2,
          isFeatured: true,
        }),
        createPermFruitPackage({
          slug: "bf-perm-magnet",
          fruitLabel: "Magnet",
          vnLabel: "Nam Châm · Update 30",
          rarity: "Mythical",
          robuxCost: 3_500,
          roleSummary: "Trái Mythical mới nhất Update 30 tích tụ kim loại & từ trường diện rộng",
          variantSortOrder: 3,
          isFeatured: true,
        }),
        createPermFruitPackage({
          slug: "bf-perm-yeti",
          fruitLabel: "Yeti",
          vnLabel: "Người Tuyết",
          rarity: "Mythical",
          robuxCost: 3_000,
          roleSummary: "Hóa hình Yeti công thủ toàn diện, đi trên mặt nước khỏe săn biển",
          variantSortOrder: 4,
        }),
        createPermFruitPackage({
          slug: "bf-perm-leopard",
          fruitLabel: "Tiger / Leopard",
          vnLabel: "Hổ / Báo",
          rarity: "Mythical",
          robuxCost: 3_000,
          roleSummary: "Chuyên spam chiêu tốc độ cao trong PvP và săn Bounty",
          variantSortOrder: 5,
        }),
        createPermFruitPackage({
          slug: "bf-perm-spirit",
          fruitLabel: "Spirit",
          vnLabel: "Linh Hồn",
          rarity: "Mythical",
          robuxCost: 2_550,
          roleSummary: "Dồn sát thương băng/lửa diện rộng kèm tinh linh hồi máu & tăng tốc",
          variantSortOrder: 6,
        }),
        createPermFruitPackage({
          slug: "bf-perm-gas",
          fruitLabel: "Gas",
          vnLabel: "Khí Gas",
          rarity: "Mythical",
          robuxCost: 2_500,
          roleSummary: "Trái Elemental Mythical có dạng biến hình đánh tay mạnh",
          variantSortOrder: 7,
        }),
        createPermFruitPackage({
          slug: "bf-perm-venom",
          fruitLabel: "Venom",
          vnLabel: "Độc Dược",
          rarity: "Mythical",
          robuxCost: 2_450,
          roleSummary: "Hóa hình Rồng Độc gây sát thương độc liên tục, cực khỏe săn Boss & farm",
          variantSortOrder: 8,
        }),
        createPermFruitPackage({
          slug: "bf-perm-shadow",
          fruitLabel: "Shadow",
          vnLabel: "Bóng Tối",
          rarity: "Mythical",
          robuxCost: 2_425,
          roleSummary: "Hút máu & khóa chiêu liên hoàn trong PvP tầm gần",
          variantSortOrder: 9,
        }),
        createPermFruitPackage({
          slug: "bf-perm-dough",
          fruitLabel: "Dough",
          vnLabel: "Mochi / Bột",
          rarity: "Mythical",
          robuxCost: 2_400,
          roleSummary: "Top đầu combo PvP khi thức tỉnh đủ 6 chiêu V2",
          variantSortOrder: 10,
        }),
        createPermFruitPackage({
          slug: "bf-perm-trex",
          fruitLabel: "T-Rex",
          vnLabel: "Khủng Long",
          rarity: "Mythical",
          robuxCost: 2_350,
          roleSummary: "Đánh thường M1 diện rộng, khỏe cả farm lẫn PvP",
          variantSortOrder: 11,
        }),
        createPermFruitPackage({
          slug: "bf-perm-mammoth",
          fruitLabel: "Mammoth",
          vnLabel: "Voi Ma Mút",
          rarity: "Mythical",
          robuxCost: 2_350,
          roleSummary: "Hóa hình Voi giảm mạnh sát thương nhận vào, cực trâu khi săn Sea Beast",
          variantSortOrder: 12,
        }),
        createPermFruitPackage({
          slug: "bf-perm-gravity",
          fruitLabel: "Gravity",
          vnLabel: "Trọng Lực",
          rarity: "Mythical",
          robuxCost: 2_300,
          roleSummary: "Kéo trọng lực & gọi thiên thạch diện rộng sau bản nâng cấp mới",
          variantSortOrder: 13,
        }),
        // 11 Trái Legendary (2.250 R$ → 1.500 R$)
        createPermFruitPackage({
          slug: "bf-perm-blizzard",
          fruitLabel: "Blizzard",
          vnLabel: "Bão Tuyết",
          rarity: "Legendary",
          robuxCost: 2_250,
          roleSummary: "Logia bão tuyết diện rộng cực dễ farm quái, kéo Raid & săn Sea Beast",
          variantSortOrder: 14,
        }),
        createPermFruitPackage({
          slug: "bf-perm-pain",
          fruitLabel: "Pain",
          vnLabel: "Đau Đớn / Paw",
          rarity: "Legendary",
          robuxCost: 2_200,
          roleSummary: "Bộ chiêu tầm xa tốc độ cao, chuyên cấu rỉa & sốc sát thương PvP",
          variantSortOrder: 15,
        }),
        createPermFruitPackage({
          slug: "bf-perm-rumble",
          fruitLabel: "Lightning / Rumble",
          vnLabel: "Sấm Sét",
          rarity: "Legendary",
          robuxCost: 2_100,
          roleSummary: "Khống chế choáng diện rộng & lướt 3 nhịp cực hot cho build Kiếm PvP",
          variantSortOrder: 16,
        }),
        createPermFruitPackage({
          slug: "bf-perm-portal",
          fruitLabel: "Portal",
          vnLabel: "Cổng Dịch Chuyển",
          rarity: "Legendary",
          robuxCost: 2_000,
          roleSummary: "Dịch chuyển tức thời khắp đảo & cực mạnh săn Bounty",
          variantSortOrder: 17,
          isFeatured: true,
        }),
        createPermFruitPackage({
          slug: "bf-perm-phoenix",
          fruitLabel: "Phoenix",
          vnLabel: "Phượng Hoàng",
          rarity: "Legendary",
          robuxCost: 2_000,
          roleSummary: "Hồi máu liên tục & bay lửa diện rộng sau khi thức tỉnh V2",
          variantSortOrder: 18,
        }),
        createPermFruitPackage({
          slug: "bf-perm-sound",
          fruitLabel: "Sound",
          vnLabel: "Âm Thanh",
          rarity: "Legendary",
          robuxCost: 1_900,
          roleSummary: "Tích nhịp Tempo buff tốc chạy & sát thương đồng đội, farm/PvP đều tốt",
          variantSortOrder: 19,
        }),
        createPermFruitPackage({
          slug: "bf-perm-spider",
          fruitLabel: "Spider",
          vnLabel: "Nhện",
          rarity: "Legendary",
          robuxCost: 1_800,
          roleSummary: "Cơ động bắn tơ trên không & dồn sát thương xuyên giáp bản V2",
          variantSortOrder: 20,
        }),
        createPermFruitPackage({
          slug: "bf-perm-creation",
          fruitLabel: "Creation",
          vnLabel: "Kiến Tạo / Barrier",
          rarity: "Legendary",
          robuxCost: 1_750,
          roleSummary: "Bản nâng cấp Creation xây công trình, khóa góc & khống chế sáng tạo",
          variantSortOrder: 21,
        }),
        createPermFruitPackage({
          slug: "bf-perm-love",
          fruitLabel: "Love",
          vnLabel: "Tình Yêu",
          rarity: "Legendary",
          robuxCost: 1_700,
          roleSummary: "Gọi Flamingo bay trên không, triệu hồi bạn đồng hành & giảm sát thương địch",
          variantSortOrder: 22,
        }),
        createPermFruitPackage({
          slug: "bf-perm-buddha",
          fruitLabel: "Buddha",
          vnLabel: "Phật Tổ",
          rarity: "Legendary",
          robuxCost: 1_650,
          roleSummary: "Trái farm Level, kéo Raid & săn Boss số 1 Blox Fruits",
          variantSortOrder: 23,
          isFeatured: true,
        }),
        createPermFruitPackage({
          slug: "bf-perm-quake",
          fruitLabel: "Quake",
          vnLabel: "Chấn Động",
          rarity: "Legendary",
          robuxCost: 1_500,
          roleSummary: "Gọi sóng thần & chấn động diện rộng phá Ken cực mạnh khi lên V2",
          variantSortOrder: 24,
        }),
        // 4 Trái Rare (1.300 R$ → 1.100 R$)
        createPermFruitPackage({
          slug: "bf-perm-magma",
          fruitLabel: "Magma",
          vnLabel: "Dung Nham",
          rarity: "Rare",
          robuxCost: 1_300,
          roleSummary: "Vua săn Sea Beast & kiếm Beli nhanh nhất khi thức tỉnh V2",
          variantSortOrder: 25,
        }),
        createPermFruitPackage({
          slug: "bf-perm-ghost",
          fruitLabel: "Ghost",
          vnLabel: "Bóng Ma",
          rarity: "Rare",
          robuxCost: 1_275,
          roleSummary: "Tự hồi sinh thêm 1 mạng & gọi 2 phân thân đánh cùng rất khó chịu",
          variantSortOrder: 26,
        }),
        createPermFruitPackage({
          slug: "bf-perm-rubber",
          fruitLabel: "Rubber",
          vnLabel: "Cao Su",
          rarity: "Rare",
          robuxCost: 1_200,
          roleSummary: "Miễn nhiễm điện & súng, kích Gear 2 tốc độ đánh nhanh",
          variantSortOrder: 27,
        }),
        createPermFruitPackage({
          slug: "bf-perm-light",
          fruitLabel: "Light",
          vnLabel: "Ánh Sáng",
          rarity: "Rare",
          robuxCost: 1_100,
          roleSummary: "Bay nhanh nhất Sea 1–2, có kiếm ánh sáng M1 farm mượt",
          variantSortOrder: 28,
        }),
        // 6 Trái Uncommon (1.000 R$ → 550 R$)
        createPermFruitPackage({
          slug: "bf-perm-diamond",
          fruitLabel: "Diamond",
          vnLabel: "Kim Cương",
          rarity: "Uncommon",
          robuxCost: 1_000,
          roleSummary: "Bọc giáp kim cương giảm sát thương cực trâu cho build Kiếm/Võ",
          variantSortOrder: 29,
        }),
        createPermFruitPackage({
          slug: "bf-perm-eagle",
          fruitLabel: "Eagle",
          vnLabel: "Đại Bàng / Falcon",
          rarity: "Uncommon",
          robuxCost: 975,
          roleSummary: "Bản rework Eagle đánh lông vũ trên không & cơ động cao",
          variantSortOrder: 30,
        }),
        createPermFruitPackage({
          slug: "bf-perm-dark",
          fruitLabel: "Dark",
          vnLabel: "Bóng Đêm",
          rarity: "Uncommon",
          robuxCost: 950,
          roleSummary: "Logia khống chế choáng mạnh giá mềm cho người chơi build Kiếm PvP",
          variantSortOrder: 31,
        }),
        createPermFruitPackage({
          slug: "bf-perm-sand",
          fruitLabel: "Sand",
          vnLabel: "Cát",
          rarity: "Uncommon",
          robuxCost: 850,
          roleSummary: "Logia khống chế lốc cát & nối combo mượt khi thức tỉnh V2",
          variantSortOrder: 32,
        }),
        createPermFruitPackage({
          slug: "bf-perm-ice",
          fruitLabel: "Ice",
          vnLabel: "Băng",
          rarity: "Uncommon",
          robuxCost: 750,
          roleSummary: "Đóng băng mặt nước đi bộ & combo mặt đất dễ chơi",
          variantSortOrder: 33,
        }),
        createPermFruitPackage({
          slug: "bf-perm-flame",
          fruitLabel: "Flame",
          vnLabel: "Lửa",
          rarity: "Uncommon",
          robuxCost: 550,
          roleSummary: "Logia giá mềm sát thương đốt mạnh, dễ farm Sea 1–2 & thức tỉnh V2",
          variantSortOrder: 34,
        }),
        // 1 Trái Common ≥ 300 R$ (380 R$)
        createPermFruitPackage({
          slug: "bf-perm-spike",
          fruitLabel: "Spike",
          vnLabel: "Gai",
          rarity: "Common",
          robuxCost: 380,
          roleSummary: "Trái Common duy nhất từ 300R$ trở lên, có chiêu kéo khóa mục tiêu",
          variantSortOrder: 35,
        }),
      ],
    },

    // 11. TRÁI LƯU TRỮ TRONG RƯƠNG (16 TRÁI VẬT LÝ HOT NHẤT · TRADE SEA 2/3 HOẶC BỎ RƯƠNG) — 16 gói
    {
      id: "bf_trai_ruong",
      variantGroup: "bf-trai-ruong",
      title: "Trái Lưu Trữ Trong Rương (Trade Sea 2–3)",
      shortTitle: "Trái Rương",
      icon: "chest_fruit",
      thumbnailUrl: "/images/catalog/bf-trai-ruong.webp",
      galleryUrls: [
        "/images/catalog/bf-trai-ruong-2.webp",
        "/images/catalog/bf-trai-ruong-3.webp",
        "/images/catalog/bf-trai-ruong-4.webp",
      ],
      summary:
        "16 Trái Ác Quỷ vật lý lưu sẵn trong rương (20K – 580K): Dragon, Kitsune, Yeti, Control, Leopard/Tiger, Gas, Venom, Dough, Spirit, Rumble/Lightning, Mammoth, Gravity, T-Rex, Portal, Buddha & Blizzard.",
      accentTone: "amber",
      sortOrderBase: 80,
      packages: [
        createChestFruitPackage({
          slug: "bf-ruong-dragon",
          fruitLabel: "Dragon",
          vnLabel: "Rồng Đông / Tây",
          rarity: "Mythical",
          price: 580_000,
          beliValueLabel: "15.000.000 Beli",
          roleSummary: "Trái vật lý giá trị cao nhất Blox Fruits — ăn hoặc giữ Trade cực giá trị",
          variantSortOrder: 0,
          isPrimaryCard: true,
          badgeText: "16 TRÁI RƯƠNG",
          isFeatured: true,
          customSpecs: [
            { label: "16 Trái hot", value: "Blizzard 20K → Dragon 580K" },
            { label: "Giao hàng", value: "Trade Sea 2/3 · Không cần MK" },
          ],
        }),
        createChestFruitPackage({
          slug: "bf-ruong-kitsune",
          fruitLabel: "Kitsune",
          vnLabel: "Cáo Chín Đuôi",
          rarity: "Mythical",
          price: 175_000,
          beliValueLabel: "8.000.000 Beli",
          roleSummary: "Tốc độ chạy & spam combo top đầu, độ thanh khoản Trade rất cao",
          variantSortOrder: 1,
          isFeatured: true,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-yeti",
          fruitLabel: "Yeti",
          vnLabel: "Người Tuyết",
          rarity: "Mythical",
          price: 95_000,
          beliValueLabel: "5.000.000 Beli",
          roleSummary: "Hóa hình Yeti công thủ toàn diện, đi trên mặt nước khỏe săn biển",
          variantSortOrder: 2,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-control",
          fruitLabel: "Control",
          vnLabel: "Kiểm Soát",
          rarity: "Mythical",
          price: 85_000,
          beliValueLabel: "9.000.000 Beli",
          roleSummary: "Trái Mythical giá trị NPC 9M Beli, dễ ghép Trade lấy trái cao cấp",
          variantSortOrder: 3,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-leopard",
          fruitLabel: "Leopard / Tiger",
          vnLabel: "Báo / Hổ",
          rarity: "Mythical",
          price: 65_000,
          beliValueLabel: "5.000.000 Beli",
          roleSummary: "Trái Beast PvP spam chiêu tốc độ cao, luôn giữ giá tốt khi Trade",
          variantSortOrder: 4,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-gas",
          fruitLabel: "Gas",
          vnLabel: "Khí Gas",
          rarity: "Mythical",
          price: 55_000,
          beliValueLabel: "3.200.000 Beli",
          roleSummary: "Trái Elemental Mythical có dạng biến hình đánh tay farm & săn biển mượt",
          variantSortOrder: 5,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-venom",
          fruitLabel: "Venom",
          vnLabel: "Độc Dược",
          rarity: "Mythical",
          price: 55_000,
          beliValueLabel: "6.000.000 Beli",
          roleSummary: "Gây sát thương độc diện rộng, giá trị Trade cao (6M Beli)",
          variantSortOrder: 6,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-dough",
          fruitLabel: "Dough",
          vnLabel: "Mochi / Bột",
          rarity: "Mythical",
          price: 50_000,
          beliValueLabel: "2.800.000 Beli",
          roleSummary: "Top đầu combo PvP sau khi thức tỉnh đủ 6 chiêu Dough V2",
          variantSortOrder: 7,
          isFeatured: true,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-spirit",
          fruitLabel: "Spirit",
          vnLabel: "Linh Hồn",
          rarity: "Mythical",
          price: 35_000,
          beliValueLabel: "3.400.000 Beli",
          roleSummary: "Dồn sát thương diện rộng mạnh kèm tinh linh hồi máu / tăng tốc",
          variantSortOrder: 8,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-rumble",
          fruitLabel: "Rumble / Lightning",
          vnLabel: "Sấm Sét",
          rarity: "Legendary",
          price: 35_000,
          beliValueLabel: "2.100.000 Beli",
          roleSummary: "Khống chế choáng diện rộng cực ưa chuộng cho build Kiếm PvP",
          variantSortOrder: 9,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-mammoth",
          fruitLabel: "Mammoth",
          vnLabel: "Voi Ma Mút",
          rarity: "Mythical",
          price: 30_000,
          beliValueLabel: "2.700.000 Beli",
          roleSummary: "Hóa hình Voi giảm sát thương nhận vào, đi săn Sea Beast bền bỉ",
          variantSortOrder: 10,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-gravity",
          fruitLabel: "Gravity",
          vnLabel: "Trọng Lực",
          rarity: "Mythical",
          price: 30_000,
          beliValueLabel: "2.500.000 Beli",
          roleSummary: "Trái Mythical thả thiên thạch diện rộng, tiện ghép Trade",
          variantSortOrder: 11,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-trex",
          fruitLabel: "T-Rex",
          vnLabel: "Khủng Long",
          rarity: "Mythical",
          price: 28_000,
          beliValueLabel: "2.700.000 Beli",
          roleSummary: "Đánh thường M1 diện rộng + vết cắn đốt máu mạnh cả farm lẫn PvP",
          variantSortOrder: 12,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-portal",
          fruitLabel: "Portal",
          vnLabel: "Cổng Dịch Chuyển",
          rarity: "Legendary",
          price: 22_000,
          beliValueLabel: "1.900.000 Beli",
          roleSummary: "Dịch chuyển tức thời khắp đảo, cực hot với người chơi săn Bounty",
          variantSortOrder: 13,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-buddha",
          fruitLabel: "Buddha",
          vnLabel: "Phật Tổ",
          rarity: "Legendary",
          price: 22_000,
          beliValueLabel: "1.200.000 Beli",
          roleSummary: "Trái farm Level, kéo Raid & săn Boss số 1 trong Blox Fruits",
          variantSortOrder: 14,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-blizzard",
          fruitLabel: "Blizzard",
          vnLabel: "Bão Tuyết",
          rarity: "Legendary",
          price: 20_000,
          beliValueLabel: "2.400.000 Beli",
          roleSummary: "Logia bão tuyết diện rộng dễ farm quái, kéo Raid và săn Sea Beast",
          variantSortOrder: 15,
        }),
      ],
    },
  ] as const;

/**
 * Các slug cũ đã được bỏ (Combo, 5K Fragment, các gói Tộc lẻ đã gộp & các Trái Perm dưới 300 Robux).
 * Khi Admin bấm "Đồng bộ giá & mẫu mới ngay", hệ thống tự xóa (nếu chưa có đơn)
 * hoặc ẩn an toàn (nếu đã có lịch sử đơn) để Cửa hàng luôn sạch gọn 13 thẻ / 127 gói.
 */
export const RETIRED_BLOX_FRUITS_TEMPLATE_SLUGS: readonly string[] = [
  "bf-combo-tron-goi-70k",
  "bf-cay-5k-fragment",
  "bf-v4-full-gear-cyborg",
  "bf-lay-toc-cyborg-v1",
  "bf-lay-toc-quy-v1",
  "bf-toc-nguoi-v2",
  "bf-toc-nguoi-v3",
  "bf-toc-tho-v2",
  "bf-toc-tho-v3",
  "bf-toc-ca-v2",
  "bf-toc-ca-v3",
  "bf-toc-thien-than-v2",
  "bf-toc-thien-than-v3",
  "bf-toc-quy-v2",
  "bf-toc-quy-v3",
  "bf-toc-cyborg-v2-free-v3",
  // Các Trái Vĩnh Viễn dưới 300 Robux (bị loại khỏi shop)
  "bf-perm-rocket",
  "bf-perm-spin",
  "bf-perm-blade",
  "bf-perm-spring",
  "bf-perm-bomb",
  "bf-perm-smoke",
] as const;

const BLOX_FRUITS_PACKAGE_REAL_MEDIA_OVERRIDES: Partial<
  Record<string, { thumbnailUrl: string; galleryUrls: readonly string[] }>
> = {
  // Vũ khí, Võ & Quest (ảnh thật từng vật phẩm / boss)
  "bf-keo-tim-leviathan-tiki": {
    thumbnailUrl: "/images/catalog/bf-vu-khi-vo-2.webp",
    galleryUrls: [
      "/images/catalog/bf-item-leviathan-boss.webp",
      "/images/catalog/bf-item-beast-hunter.webp",
      "/images/catalog/bf-vu-khi-vo-4.webp",
    ],
  },
  "bf-keo-tim-leviathan-hydra": {
    thumbnailUrl: "/images/catalog/bf-vu-khi-vo-2.webp",
    galleryUrls: [
      "/images/catalog/bf-item-leviathan-boss.webp",
      "/images/catalog/bf-item-beast-hunter.webp",
      "/images/catalog/bf-toc-draco-boss.webp",
    ],
  },
  "bf-lay-soul-guitar": {
    thumbnailUrl: "/images/catalog/bf-vu-khi-vo-3.webp",
    galleryUrls: [
      "/images/catalog/bf-vu-khi-vo.webp",
      "/images/catalog/bf-vu-khi-vo-4.webp",
      "/images/catalog/bf-vu-khi-vo-2.webp",
    ],
  },
  "bf-lay-fox-lamp": {
    thumbnailUrl: "/images/catalog/bf-item-kitsune-shrine.webp",
    galleryUrls: [
      "/images/catalog/bf-vu-khi-vo-4.webp",
      "/images/catalog/bf-vu-khi-vo.webp",
      "/images/catalog/bf-vu-khi-vo-3.webp",
    ],
  },
  "bf-full-dao-cao": {
    thumbnailUrl: "/images/catalog/bf-item-kitsune-shrine.webp",
    galleryUrls: [
      "/images/catalog/bf-vu-khi-vo-4.webp",
      "/images/catalog/bf-vu-khi-vo.webp",
      "/images/catalog/bf-vu-khi-vo-3.webp",
    ],
  },
  "bf-up-yoru-v2": {
    thumbnailUrl: "/images/catalog/bf-gamepass.webp",
    galleryUrls: [
      "/images/catalog/bf-gamepass-4.webp",
      "/images/catalog/bf-vu-khi-vo.webp",
      "/images/catalog/bf-vu-khi-vo-4.webp",
    ],
  },
  "bf-up-yoru-v3": {
    thumbnailUrl: "/images/catalog/bf-gamepass-4.webp",
    galleryUrls: [
      "/images/catalog/bf-gamepass.webp",
      "/images/catalog/bf-vu-khi-vo.webp",
      "/images/catalog/bf-vu-khi-vo-4.webp",
    ],
  },
  "bf-lay-vo-godhuman": {
    thumbnailUrl: "/images/catalog/bf-item-godhuman.webp",
    galleryUrls: [
      "/images/catalog/bf-vu-khi-vo.webp",
      "/images/catalog/bf-vu-khi-vo-4.webp",
      "/images/catalog/bf-vu-khi-vo-3.webp",
    ],
  },
  "bf-lay-vo-sanguine-art": {
    thumbnailUrl: "/images/catalog/bf-item-sanguine-art.webp",
    galleryUrls: [
      "/images/catalog/bf-vu-khi-vo-2.webp",
      "/images/catalog/bf-item-leviathan-boss.webp",
      "/images/catalog/bf-vu-khi-vo-4.webp",
    ],
  },
  "bf-danh-boss-rip-indra": {
    thumbnailUrl: "/images/catalog/bf-item-rip-indra.webp",
    galleryUrls: [
      "/images/catalog/bf-item-dough-king.webp",
      "/images/catalog/bf-vu-khi-vo.webp",
      "/images/catalog/bf-vu-khi-vo-4.webp",
    ],
  },
  "bf-danh-boss-dough-king": {
    thumbnailUrl: "/images/catalog/bf-item-dough-king.webp",
    galleryUrls: [
      "/images/catalog/bf-item-rip-indra.webp",
      "/images/catalog/bf-vu-khi-vo.webp",
      "/images/catalog/bf-vu-khi-vo-4.webp",
    ],
  },
  // Tộc Draco & Đai Dojo (ảnh thật Draco V4, NPC Dragon Wizard, Dojo Trainer, Prehistoric, Súng/Kiếm Rồng)
  "bf-draco-v1": {
    thumbnailUrl: "/images/catalog/bf-item-prehistoric.webp",
    galleryUrls: [
      "/images/catalog/bf-toc-draco-boss-2.webp",
      "/images/catalog/bf-toc-draco-boss.webp",
      "/images/catalog/bf-item-dojo-trainer.webp",
    ],
  },
  "bf-draco-v2": {
    thumbnailUrl: "/images/catalog/bf-item-draco-wings.webp",
    galleryUrls: [
      "/images/catalog/bf-toc-draco-boss-2.webp",
      "/images/catalog/bf-toc-draco-boss.webp",
      "/images/catalog/bf-item-prehistoric.webp",
    ],
  },
  "bf-draco-v3": {
    thumbnailUrl: "/images/catalog/bf-toc-draco-boss-2.webp",
    galleryUrls: [
      "/images/catalog/bf-toc-draco-boss.webp",
      "/images/catalog/bf-item-draco-wings.webp",
      "/images/catalog/bf-toc-draco-boss-3.webp",
    ],
  },
  "bf-draco-v4-1-gear": {
    thumbnailUrl: "/images/catalog/bf-toc-draco-boss-3.webp",
    galleryUrls: [
      "/images/catalog/bf-toc-draco-boss.webp",
      "/images/catalog/bf-toc-draco-boss-2.webp",
      "/images/catalog/bf-item-prehistoric.webp",
    ],
  },
  "bf-lay-sung-rong-dragonstorm": {
    thumbnailUrl: "/images/catalog/bf-item-dragonstorm-craft.webp",
    galleryUrls: [
      "/images/catalog/bf-toc-draco-boss-4.webp",
      "/images/catalog/bf-item-prehistoric.webp",
      "/images/catalog/bf-toc-draco-boss.webp",
    ],
  },
  "bf-lay-kiem-rong-dragonheart": {
    thumbnailUrl: "/images/catalog/bf-toc-draco-boss-4.webp",
    galleryUrls: [
      "/images/catalog/bf-item-dragonstorm-craft.webp",
      "/images/catalog/bf-item-prehistoric.webp",
      "/images/catalog/bf-toc-draco-boss.webp",
    ],
  },
  "bf-lay-full-8-dai-dojo": {
    thumbnailUrl: "/images/catalog/bf-item-dojo-trainer.webp",
    galleryUrls: [
      "/images/catalog/bf-toc-draco-boss-2.webp",
      "/images/catalog/bf-toc-draco-boss.webp",
      "/images/catalog/bf-item-prehistoric.webp",
    ],
  },
  // Tộc Race V1-V3 & V4 Gear
  "bf-toc-dac-biet-v1-v3": {
    thumbnailUrl: "/images/catalog/bf-toc-race-4.webp",
    galleryUrls: [
      "/images/catalog/bf-toc-race.webp",
      "/images/catalog/bf-toc-race-2.webp",
      "/images/catalog/bf-toc-race-3.webp",
    ],
  },
  // Mastery & Raid Thức Tỉnh
  "bf-raid-thuong-v2-full": {
    thumbnailUrl: "/images/catalog/bf-mastery-raid-2.webp",
    galleryUrls: [
      "/images/catalog/bf-mastery-raid-3.webp",
      "/images/catalog/bf-mastery-raid.webp",
      "/images/catalog/bf-mastery-raid-4.webp",
    ],
  },
  "bf-raid-mochi-v2-full": {
    thumbnailUrl: "/images/catalog/bf-mastery-raid-3.webp",
    galleryUrls: [
      "/images/catalog/bf-item-dough-king.webp",
      "/images/catalog/bf-mastery-raid-2.webp",
      "/images/catalog/bf-mastery-raid-4.webp",
    ],
  },
  // Gamepass & Vật phẩm Robux (ảnh thật in-game Gamepass Bundle & Gift 2x Money)
  "bf-gp-2x-money": {
    thumbnailUrl: "/images/catalog/bf-gamepass-3.webp",
    galleryUrls: [
      "/images/catalog/bf-gamepass-2.webp",
      "/images/catalog/bf-gamepass.webp",
      "/images/catalog/bf-gamepass-4.webp",
    ],
  },
  "bf-gp-2x-mastery": {
    thumbnailUrl: "/images/catalog/bf-gamepass-2.webp",
    galleryUrls: [
      "/images/catalog/bf-gamepass-3.webp",
      "/images/catalog/bf-gamepass.webp",
      "/images/catalog/bf-gamepass-4.webp",
    ],
  },
  "bf-gp-fruit-storage": {
    thumbnailUrl: "/images/catalog/bf-gamepass-2.webp",
    galleryUrls: [
      "/images/catalog/bf-gamepass-3.webp",
      "/images/catalog/bf-trai-ruong-2.webp",
      "/images/catalog/bf-gamepass.webp",
    ],
  },
  "bf-gp-2x-boss-drops": {
    thumbnailUrl: "/images/catalog/bf-gamepass-2.webp",
    galleryUrls: [
      "/images/catalog/bf-gamepass-3.webp",
      "/images/catalog/bf-gamepass.webp",
      "/images/catalog/bf-gamepass-4.webp",
    ],
  },
  "bf-gp-fast-boats": {
    thumbnailUrl: "/images/catalog/bf-gamepass-2.webp",
    galleryUrls: [
      "/images/catalog/bf-gamepass-3.webp",
      "/images/catalog/bf-item-beast-hunter.webp",
      "/images/catalog/bf-gamepass.webp",
    ],
  },
  "bf-gp-fruit-notifier": {
    thumbnailUrl: "/images/catalog/bf-gamepass-2.webp",
    galleryUrls: [
      "/images/catalog/bf-gamepass-3.webp",
      "/images/catalog/bf-gamepass.webp",
      "/images/catalog/bf-gamepass-4.webp",
    ],
  },
  // Trái Vĩnh Viễn (ảnh chính thức & ảnh thật in-game của từng trái tiêu biểu)
  "bf-perm-control": {
    thumbnailUrl: "/images/catalog/bf-perm-fruits-3.webp",
    galleryUrls: [
      "/images/catalog/bf-perm-fruits-2.webp",
      "/images/catalog/bf-item-perm-gift-ui.webp",
      "/images/catalog/bf-perm-fruits.webp",
    ],
  },
  "bf-perm-kitsune": {
    thumbnailUrl: "/images/catalog/bf-perm-fruits-4.webp",
    galleryUrls: [
      "/images/catalog/bf-perm-fruits-2.webp",
      "/images/catalog/bf-item-perm-gift-ui.webp",
      "/images/catalog/bf-perm-fruits.webp",
    ],
  },
  "bf-perm-yeti": {
    thumbnailUrl: "/images/catalog/bf-acc-random-pro-2.webp",
    galleryUrls: [
      "/images/catalog/bf-perm-fruits-2.webp",
      "/images/catalog/bf-item-perm-gift-ui.webp",
      "/images/catalog/bf-perm-fruits.webp",
    ],
  },
  "bf-perm-leopard": {
    thumbnailUrl: "/images/catalog/bf-acc-random-pro.webp",
    galleryUrls: [
      "/images/catalog/bf-perm-fruits-2.webp",
      "/images/catalog/bf-item-perm-gift-ui.webp",
      "/images/catalog/bf-perm-fruits.webp",
    ],
  },
  "bf-perm-venom": {
    thumbnailUrl: "/images/catalog/bf-acc-random.webp",
    galleryUrls: [
      "/images/catalog/bf-perm-fruits-2.webp",
      "/images/catalog/bf-item-perm-gift-ui.webp",
      "/images/catalog/bf-perm-fruits.webp",
    ],
  },
  "bf-perm-shadow": {
    thumbnailUrl: "/images/catalog/bf-item-perm-gift-ui.webp",
    galleryUrls: [
      "/images/catalog/bf-perm-fruits-2.webp",
      "/images/catalog/bf-perm-fruits.webp",
      "/images/catalog/bf-perm-fruits-4.webp",
    ],
  },
  "bf-perm-flame": {
    thumbnailUrl: "/images/catalog/bf-acc-random-mini.webp",
    galleryUrls: [
      "/images/catalog/bf-perm-fruits-2.webp",
      "/images/catalog/bf-item-perm-gift-ui.webp",
      "/images/catalog/bf-perm-fruits.webp",
    ],
  },
};

export const BLOX_FRUITS_ALL_PACKAGES: readonly (BloxFruitsServicePackageSeed & {
  groupId: string;
  groupTitle: string;
  groupMinPrice: number;
  groupPackageCount: number;
  thumbnailUrl: string;
  galleryUrls: readonly string[];
  variantGroup: string | null;
  sortOrder: number;
})[] = BLOX_FRUITS_TEMPLATE_GROUPS.flatMap((group) => {
  const { min } = getBloxFruitsGroupPriceRange(group);
  const groupPackageCount = group.packages.length;
  return group.packages.map((pkg, idx) => {
    const mediaOverride = BLOX_FRUITS_PACKAGE_REAL_MEDIA_OVERRIDES[pkg.slug];
    return {
      ...pkg,
      groupId: group.id,
      groupTitle: group.title,
      groupMinPrice: min,
      groupPackageCount,
      thumbnailUrl:
        mediaOverride?.thumbnailUrl ?? pkg.thumbnailUrl ?? group.thumbnailUrl,
      galleryUrls:
        mediaOverride?.galleryUrls ?? pkg.galleryUrls ?? group.galleryUrls,
      variantGroup: group.variantGroup,
      sortOrder: group.sortOrderBase + idx,
    };
  });
});

export const BLOX_FRUITS_TEMPLATE_SLUGS: ReadonlySet<string> = new Set(
  BLOX_FRUITS_ALL_PACKAGES.map((pkg) => pkg.slug)
);

export function getBloxFruitsGroupPriceRange(
  group: BloxFruitsServiceGroupSeed
): { min: number; max: number } {
  let min = Infinity;
  let max = 0;
  for (const pkg of group.packages) {
    if (pkg.price < min) min = pkg.price;
    if (pkg.price > max) max = pkg.price;
  }
  return {
    min: Number.isFinite(min) ? min : 0,
    max,
  };
}

export interface BloxFruitsGroupInstalledStatus {
  groupId: string;
  installedCount: number;
  activeCount: number;
  totalCount: number;
  outdatedCount: number;
}

export function computeBloxFruitsTemplateStatuses(
  existingProducts: ReadonlyArray<{
    slug?: string | null;
    is_visible?: boolean | null;
    is_on_sale?: boolean | null;
    price?: number | null;
    variant_group?: string | null;
    product_specs?: unknown;
  }>
): Record<string, BloxFruitsGroupInstalledStatus> {
  const bySlug = new Map<
    string,
    {
      is_visible: boolean;
      is_on_sale: boolean;
      price?: number;
      variant_group?: string | null;
      template_version?: string | null;
    }
  >();
  for (const row of existingProducts) {
    if (typeof row.slug !== "string" || !row.slug) continue;
    const specsObj =
      row.product_specs &&
      typeof row.product_specs === "object" &&
      !Array.isArray(row.product_specs)
        ? (row.product_specs as Record<string, unknown>)
        : null;
    bySlug.set(row.slug.toLowerCase(), {
      is_visible: Boolean(row.is_visible),
      is_on_sale: Boolean(row.is_on_sale),
      price: typeof row.price === "number" ? row.price : undefined,
      variant_group:
        row.variant_group !== undefined ? row.variant_group : undefined,
      template_version:
        specsObj && typeof specsObj.template_version === "string"
          ? specsObj.template_version
          : specsObj
            ? null
            : undefined,
    });
  }

  const statuses: Record<string, BloxFruitsGroupInstalledStatus> = {};
  for (const group of BLOX_FRUITS_TEMPLATE_GROUPS) {
    let installedCount = 0;
    let activeCount = 0;
    let outdatedCount = 0;
    for (const pkg of group.packages) {
      const hit = bySlug.get(pkg.slug.toLowerCase());
      if (hit) {
        installedCount += 1;
        if (hit.is_visible && hit.is_on_sale) {
          activeCount += 1;
        }
        const isCurrentVersion =
          hit.template_version === BLOX_FRUITS_CATALOG_VERSION;
        const priceMismatch =
          !isCurrentVersion &&
          hit.price !== undefined &&
          hit.price !== pkg.price;
        const groupMismatch =
          !isCurrentVersion &&
          hit.variant_group !== undefined &&
          (hit.variant_group ?? null) !== (group.variantGroup ?? null);
        const versionMismatch =
          hit.template_version !== undefined && !isCurrentVersion;
        if (priceMismatch || groupMismatch || versionMismatch) {
          outdatedCount += 1;
        }
      }
    }
    statuses[group.id] = {
      groupId: group.id,
      installedCount,
      activeCount,
      totalCount: group.packages.length,
      outdatedCount,
    };
  }
  return statuses;
}

import type {
  GameServiceType,
  ProductCustomSpecItem,
  ServiceFieldConfig,
  VolumeTierConfig,
} from "@/lib/supabase/types";

export const BLOX_FRUITS_CATEGORY_SLUG = "roblox-blox-fruits";
export const BLOX_FRUITS_CATALOG_VERSION = "2026-12-28-r20";
export const ROBUX_RATE_VND_PER_100 = 22_000;
export const ROBUX_HIGH_TIER_RATE_VND_PER_100 = 22_000;
export const ROBUX_RATE_VND_PER_UNIT = 220;

/**
 * Quy đổi vật phẩm Robux (Gamepass / Scrolls / 2x EXP / Bundle / Perm Fruit)
 * theo đồng giá phẳng 22K / 100R$ (220đ/R$), làm tròn sạch về đuôi 5K hoặc 0K.
 * Gift trực tiếp qua Username trong game không bị Roblox trừ thuế 30%.
 */
export function calcRobuxItemVnd(robuxCost: number): number {
  return Math.round((robuxCost * ROBUX_RATE_VND_PER_UNIT) / 5_000) * 5_000;
}

function getGiftRateText(_robuxCost: number): string {
  void _robuxCost;
  return "Rate 22K/100R$";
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
  | "bounty"
  | "update_quests"
  | "haki_ken"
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
    label: "Mã dự phòng 2FA (3–5 Backup Codes)",
    placeholder: "Nhập 3–5 mã dự phòng nếu bật 2FA (tùy chọn)",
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
      "https://www.roblox.com/game-pass/... (đặt đúng giá gói Robux mua — chưa qua thuế)",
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
  "Robux 120h CHƯA QUA THUẾ: tạo Gamepass đúng bằng số Robux mua và bật Item for Sale (Roblox trừ thuế 30%, bạn thực nhận 70% sau 120 giờ). Không hỏi mật khẩu.";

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
  robuxGross: number;
  robuxNet: number;
  rateLabel: string;
  extraNote?: string;
}): string {
  const grossFmt = opts.robuxGross.toLocaleString("vi-VN");
  const netFmt = opts.robuxNet.toLocaleString("vi-VN");
  return [
    `**${grossFmt} Robux chưa qua thuế (Thực nhận ${netFmt} R$) · ${opts.rateLabel}**`,
    `- Tạo Gamepass giá đúng **${grossFmt} Robux** và bật *Item for Sale* (Roblox trừ 30% thuế → bạn thực nhận **${netFmt} Robux**).`,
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
    `**${opts.title} (${robuxFmt} Robux · ${getGiftRateText(opts.robuxCost)})**`,
    `- Gift qua **Username Roblox** (có nút Kiểm tra Avatar trực tiếp), không hỏi mật khẩu.`,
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
      { label: "Giá game", value: `${robuxFmt} Robux (${getGiftRateText(opts.robuxCost)})` },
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
 * 14 nhóm mẫu Blox Fruits (16 thẻ trên /store · 185 gói đầy đủ), chia chuẩn 3 mục dọc:
 * - Mục 1 · Robux, Gamepass & Trái (4 thẻ · 81 gói):
 *   Robux 120h (7) · Gamepass & Vật Phẩm Robux Giftable (18) · Trái Vĩnh Viễn tròn 5/0 bỏ Spike (35) · Trái Rương min 20K (21)
 * - Mục 2 · Cày Thuê Blox Fruits (9 thẻ · 101 gói):
 *   Level & NV Ẩn (5) · Beli & Fragment (9) · Mastery & Raid (8) · Vũ Khí/Võ/Boss (41) · Tộc Race V1–V4 (7) · Draco & Dojo (14) · Cày Bounty (5) · Quest Update 26/27 (6) · Haki & Điểm Né (6)
 * - Mục 3 · Random Acc (3 thẻ riêng · 3 gói): Mini (9K) · Pro (29K) · Ultra (49K) giao tự động 24/7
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
        "Đủ 5 mốc cày cấp kèm tặng thêm Beli (10M → 80M Beli): Lv 1→700 (45K), 700→1500 (55K), Sea 3 · 1500→2800 (100K), trọn gói Lv 1→Max (170K) & NV Ẩn 2800→3000 (105K).",
      accentTone: "blue",
      sortOrderBase: 500,
      packages: [
        {
          slug: "bf-cay-level-1-max",
          name: "Cày Level Blox Fruits · Level 1 → Max (2800)",
          variantLabel: "Level 1 → Max (170K · +80M Beli)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 170_000,
          originalPrice: 200_000,
          badgeText: "5 GÓI · +80M BELI",
          isFeatured: true,
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 165_000 },
            { min_qty: 3, unit_price: 160_000 },
          ],
          shortDescription:
            "Cày xuyên suốt Lv 1 → Max 2800 qua đủ 3 Sea, tặng kèm +80M Beli (trị giá thêm ~280K). Đặt nhiều acc còn 165K (x2) / 160K (x3).",
          description: buildBoostingDescription({
            summary: "Cày cấp liền mạch từ Lv 1 lên mốc Max 2800 (Sea 1 → Sea 3)",
            highlights: [
              "**Bonus tặng kèm +80M Beli** trong quá trình cày *(trị giá thêm ~280K so với đặt farm Beli lẻ)*.",
              "Bao gồm toàn bộ nhiệm vụ mở qua Sea 2 & Sea 3, giữ nguyên Beli, Fragment và trái trong rương.",
              "Gói trọn bộ tiết kiệm 30K so với đặt từng Sea; đặt nhiều tài khoản giảm còn **165K (x2)** · **160K (x3)**.",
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
            { label: "Bonus Beli", value: "+80M Beli (trị giá ~280K)" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-level-1-700",
          name: "Cày Level Blox Fruits · Lv 1 → 700 (Mở Sea 2)",
          variantLabel: "Lv 1 → 700 (45K · +10M Beli)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 45_000,
          shortDescription:
            "Cày từ Lv 1 lên Lv 700 tại Sea 1, mở khóa sang Sea 2 & tặng kèm +10M Beli (trị giá thêm ~50K).",
          description: buildBoostingDescription({
            summary: "Cày cấp Sea 1 lên Lv 700 & mở khóa sang Sea 2",
            highlights: [
              "**Bonus tặng kèm +10M Beli** *(trị giá thêm ~50K theo giá farm Beli)*.",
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
            { label: "Bonus Beli", value: "+10M Beli (trị giá ~50K)" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-level-700-1500",
          name: "Cày Level Blox Fruits · Lv 700 → 1500 (Mở Sea 3)",
          variantLabel: "Lv 700 → 1500 (55K · +20M Beli)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 55_000,
          shortDescription:
            "Cày trọn Sea 2 từ Lv 700 lên 1500, mở khóa Sea 3 & tặng kèm +20M Beli (trị giá thêm ~95K).",
          description: buildBoostingDescription({
            summary: "Cày cấp Sea 2 lên Lv 1500 & hoàn tất mở khóa Sea 3",
            highlights: [
              "**Bonus tặng kèm +20M Beli** *(trị giá thêm ~95K theo giá farm Beli)*.",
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
            { label: "Bonus Beli", value: "+20M Beli (trị giá ~95K)" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-level-1500-max",
          name: "Cày Level Blox Fruits · Sea 3 (Lv 1500 → 2800)",
          variantLabel: "Sea 3 · 1500 → 2800 (100K · +50M Beli)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 100_000,
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 95_000 },
            { min_qty: 3, unit_price: 92_000 },
          ],
          shortDescription:
            "Cày trọn Sea 3 từ Lv 1500 lên Max 2800, tặng kèm +50M Beli (trị giá thêm ~190K). Đặt nhiều acc còn 95K (x2) / 92K (x3).",
          description: buildBoostingDescription({
            summary: "Cày trọn cấp độ Sea 3 từ Lv 1500 lên Max 2800",
            highlights: [
              "**Bonus tặng kèm +50M Beli** trong quá trình cày *(trị giá thêm ~190K so với farm Beli lẻ)*.",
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
            { label: "Bonus Beli", value: "+50M Beli (trị giá ~190K)" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-nhiem-vu-an-2800-3000",
          name: "Cày Level Blox Fruits · Nhiệm Vụ Ẩn 2800 → 3000",
          variantLabel: "NV Ẩn 2800 → 3000 (105K)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 105_000,
          badgeText: "2800–3000",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 100_000 }],
          shortDescription:
            "Hoàn thành 40 bí mật đảo (Island Secrets) tại Sea 1 tăng cấp từ Lv 2800 lên Lv 3000. Đặt từ x2 acc còn 100K/acc.",
          description: buildBoostingDescription({
            summary: "Nhiệm vụ ẩn tăng cấp độ 2800 → 3000",
            highlights: [
              "Hoàn thành đủ **40 bí mật đảo (Island Secrets)** tại Sea 1 (+5 cấp/bí mật) đạt trọn **Lv 3000**.",
              "Đặt nhiều tài khoản giảm còn **100K/acc (x2+)**.",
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
            { label: "Mua nhiều", value: "x2+: 100K/acc" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
      ],
    },

    // 2. CÀY BELI & FRAGMENT — 9 gói (5M/10M/20M/50M/100M Beli & 10K/20K/50K/100K Fragment)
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
        "9 gói farm Beli & Fragment sạch (sát giá thị trường): 5M/10M/20M/50M/100M Beli (25K–330K) & 10K/20K/50K/100K Fragment (35K–235K).",
      accentTone: "amber",
      sortOrderBase: 600,
      packages: [
        {
          slug: "bf-cay-5m-beli",
          name: "Cày Beli & Fragment · 5M Beli",
          variantLabel: "5M Beli (25K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 25_000,
          badgeText: "9 GÓI",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 24_000 },
            { min_qty: 5, unit_price: 22_000 },
          ],
          shortDescription:
            "Cày cộng thêm 5.000.000 Beli sạch. Mua nhiều tự giảm còn 24K/suất (x2) · 22K/suất (x5).",
          description: buildBoostingDescription({
            summary: "Cày cộng thêm +5.000.000 Beli sạch",
            highlights: [
              "Săn Sea Beast / Sự kiện biển tích lũy đủ **+5M Beli** (đủ phí mua võ hoặc nâng cấp Tộc V3).",
              "Ưu đãi mua nhiều suất: **x2 còn 24K/suất** · **x5 còn 22K/suất**.",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Beli", value: "5M (25K) · 10M (50K) · 20M (95K) · 50M (190K) · 100M (330K)" },
            { label: "Fragment", value: "10K (35K) · 20K (65K) · 50K (135K) · 100K (235K)" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-10m-beli",
          name: "Cày Beli & Fragment · 10M Beli",
          variantLabel: "10M Beli (50K)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 50_000,
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 47_500 },
            { min_qty: 5, unit_price: 45_000 },
          ],
          shortDescription:
            "Cày cộng thêm 10.000.000 Beli sạch chỉ 50K — mua nhiều còn 47.5K (x2) / 45K (x5).",
          description: buildBoostingDescription({
            summary: "Cày cộng thêm +10.000.000 Beli sạch",
            highlights: [
              "Cộng đủ **+10M Beli** sạch (đủ 8M ghép True Triple Katana + dư 2M up Tộc V3).",
              "Mua nhiều giảm thêm: **x2 còn 47.5K/suất** · **x5 còn 45K/suất**.",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "4 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "4 – 10 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+10.000.000 Beli" },
            { label: "Mua nhiều", value: "x2: 47.5K · x5: 45K/suất" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-20m-beli",
          name: "Cày Beli & Fragment · 20M Beli (-5%)",
          variantLabel: "20M Beli (95K · -5%)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 95_000,
          originalPrice: 100_000,
          badgeText: "-5%",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 92_000 }],
          shortDescription:
            "Cày cộng thêm 20.000.000 Beli chỉ 95K (gốc 100K) — đặt x2 còn 92K/suất.",
          description: buildBoostingDescription({
            summary: "Cày cộng thêm +20.000.000 Beli (Giảm 5% gói lớn)",
            highlights: [
              "Cộng đủ **+20M Beli** sạch, giữ nguyên toàn bộ đồ đạc & trái ác quỷ trong kho.",
              "Đặt từ **x2 suất** giảm còn **92K/suất**.",
            ],
            requirement: "Đã mở Sea 2/3 (Lv 700+).",
            slaLabel: "6 – 16 giờ",
          }),
          slaHours: 16,
          slaLabel: "6 – 16 giờ",
          servicePrerequisite: "Đã mở Sea 2/3 (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+20.000.000 Beli (-5%)" },
            { label: "Mua nhiều", value: "x2+: 92K/suất" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-50m-beli",
          name: "Cày Beli & Fragment · 50M Beli (-24%)",
          variantLabel: "50M Beli (190K · -24%)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 190_000,
          originalPrice: 250_000,
          badgeText: "-24%",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 180_000 }],
          shortDescription:
            "Gói lớn cộng thêm 50.000.000 Beli chỉ 190K (gốc 250K, tiết kiệm 60K). Đặt x2 còn 180K/suất.",
          description: buildBoostingDescription({
            summary: "Gói lớn cộng thêm +50.000.000 Beli (Tiết kiệm 60.000 ₫)",
            highlights: [
              "Gói lớn tiết kiệm mạnh so với đặt lẻ từng mốc 5M–10M; cày sạch giữ nguyên vật phẩm trong kho.",
              "Mua **x2 suất** tự động giảm còn **180K/suất**.",
            ],
            requirement: "Đã mở Sea 2/3 (khuyến nghị Lv 1500+).",
            slaLabel: "12 – 36 giờ",
          }),
          slaHours: 36,
          slaLabel: "12 – 36 giờ",
          servicePrerequisite: "Đã mở Sea 2/3 (khuyến nghị Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+50.000.000 Beli" },
            { label: "Mua nhiều", value: "x2+: 180K/suất" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-100m-beli",
          name: "Cày Beli & Fragment · 100M Beli (-34%)",
          variantLabel: "100M Beli (330K · -34%)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 330_000,
          originalPrice: 500_000,
          badgeText: "-34%",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 315_000 }],
          shortDescription:
            "Gói đại gia cộng thêm 100.000.000 Beli chỉ 330K (tiết kiệm 170K). Đặt x2 còn 315K/suất.",
          description: buildBoostingDescription({
            summary: "Gói lớn cộng thêm +100.000.000 Beli (Ưu đãi gói lớn nhất)",
            highlights: [
              "Mức ưu đãi gói lớn tốt nhất cho nhu cầu tích trữ Beli dài hạn.",
              "Đặt từ **x2 suất** giảm thêm còn **315K/suất**.",
            ],
            requirement: "Đã mở Sea 3 (khuyến nghị Lv 1500+).",
            slaLabel: "24 – 72 giờ",
          }),
          slaHours: 72,
          slaLabel: "24 – 72 giờ",
          servicePrerequisite: "Đã mở Sea 3 (khuyến nghị Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+100.000.000 Beli" },
            { label: "Mua nhiều", value: "x2+: 315K/suất" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-10k-fragment",
          name: "Cày Beli & Fragment · 10K Fragment",
          variantLabel: "10K Fragment (35K)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 35_000,
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 32_500 },
            { min_qty: 5, unit_price: 30_000 },
          ],
          shortDescription:
            "Kéo Raid cộng thêm 10.000 Fragment (bao chip Raid). Mua nhiều giảm còn 32.5K/suất (x2) · 30K/suất (x5).",
          description: buildBoostingDescription({
            summary: "Kéo Raid tích lũy +10.000 Fragment sạch (Bao chip Raid)",
            highlights: [
              "Phù hợp chế Soul Guitar (5K), học Godhuman/Sanguine (5K), đổi tộc hoặc train Gear V4.",
              "Ưu đãi mua nhiều suất: **x2 còn 32.5K/suất** · **x5 còn 30K/suất**.",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "2 – 5 giờ",
          }),
          slaHours: 5,
          slaLabel: "2 – 5 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+10.000 Fragment (Bao chip)" },
            { label: "Mua nhiều", value: "x2: 32.5K · x5: 30K/suất" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-20k-fragment",
          name: "Cày Beli & Fragment · 20K Fragment (-7%)",
          variantLabel: "20K Fragment (65K · -7%)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 65_000,
          originalPrice: 70_000,
          badgeText: "-7%",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 62_000 },
            { min_qty: 3, unit_price: 60_000 },
          ],
          shortDescription:
            "Kéo Raid cộng thêm 20.000 Fragment chỉ 65K (gốc 70K) — mua nhiều còn 62K (x2) / 60K (x3).",
          description: buildBoostingDescription({
            summary: "Kéo Raid tích lũy +20.000 Fragment (Giảm 7% gói lớn)",
            highlights: [
              "Đủ thức tỉnh trọn trái Mochi V2 (18.5K Frag) hoặc chuẩn bị train Gear V4; shop tự mở chip Raid.",
              "Mua nhiều giảm thêm: **x2 còn 62K/suất** · **x3 còn 60K/suất**.",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "3 – 8 giờ",
          }),
          slaHours: 8,
          slaLabel: "3 – 8 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+20.000 Fragment (-7%)" },
            { label: "Mua nhiều", value: "x2: 62K · x3: 60K/suất" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-50k-fragment",
          name: "Cày Beli & Fragment · 50K Fragment (-23%)",
          variantLabel: "50K Fragment (135K · -23%)",
          variantSortOrder: 7,
          isPrimaryCard: false,
          price: 135_000,
          originalPrice: 175_000,
          badgeText: "-23%",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 125_000 }],
          shortDescription:
            "Gói lớn kéo Raid cộng thêm 50.000 Fragment chỉ 135K (tiết kiệm 40K). Đặt x2 còn 125K/suất.",
          description: buildBoostingDescription({
            summary: "Gói lớn tích lũy +50.000 Fragment (Tiết kiệm 40.000 ₫)",
            highlights: [
              "Đủ train Full Gear V4 (26.750 Frag) cho gần 2 tộc hoặc thức tỉnh nhiều trái V2 liên tiếp.",
              "Đặt **x2 suất** tự giảm còn **125K/suất**.",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "6 – 18 giờ",
          }),
          slaHours: 18,
          slaLabel: "6 – 18 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+50.000 Fragment" },
            { label: "Mua nhiều", value: "x2+: 125K/suất" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-100k-fragment",
          name: "Cày Beli & Fragment · 100K Fragment (-33%)",
          variantLabel: "100K Fragment (235K · -33%)",
          variantSortOrder: 8,
          isPrimaryCard: false,
          price: 235_000,
          originalPrice: 350_000,
          badgeText: "-33%",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 225_000 }],
          shortDescription:
            "Gói lớn nhất cộng thêm 100.000 Fragment chỉ 235K (tiết kiệm 115K). Đặt x2 còn 225K/suất.",
          description: buildBoostingDescription({
            summary: "Gói lớn nhất tích lũy +100.000 Fragment (Tiết kiệm 115.000 ₫)",
            highlights: [
              "Mức ưu đãi gói lớn tốt nhất cho nhu cầu train nhiều tộc V4 & thức tỉnh mọi trái.",
              "Đặt từ **x2 suất** giảm thêm còn **225K/suất**.",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "12 – 36 giờ",
          }),
          slaHours: 36,
          slaLabel: "12 – 36 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+100.000 Fragment" },
            { label: "Mua nhiều", value: "x2+: 225K/suất" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
      ],
    },

    // 3. CÀY MASTERY & RAID THỨC TỈNH — 8 gói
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
        "Đủ 8 gói nâng cấp chiêu thức kèm bonus Beli (+5M → +20M Beli): Mastery Vũ Khí 1→300 (35K) / 300→600 (50K) / 1→600 (85K), Trái 1→300 (40K) / 1→600 (100K), Raid Thường (35K–60K) & Raid Đặc Biệt (80K).",
      accentTone: "indigo",
      sortOrderBase: 700,
      packages: [
        {
          slug: "bf-mastery-1-600-vu-khi",
          name: "Mastery & Raid · Mastery 1 → 600 (Vũ Khí / Võ)",
          variantLabel: "Mas 1→600 Vũ Khí (85K · +15M Beli)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 85_000,
          badgeText: "8 GÓI · BONUS BELI",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 80_000 },
            { min_qty: 4, unit_price: 75_000 },
          ],
          shortDescription:
            "Đẩy mốc tối đa 600 Mastery cho Kiếm, Súng hoặc Võ — tặng kèm +15M Beli. Cày nhiều món còn 80K (x2) / 75K (x4).",
          description: buildBoostingDescription({
            summary: "Cày Max 600 Mastery cho 1 món Kiếm, Súng hoặc Võ",
            highlights: [
              "**Bonus tặng kèm +15M Beli** thu được khi cày.",
              "Giữ nguyên trái đang ăn và tài nguyên; acc có 2x Mastery hoàn thành nhanh hơn.",
              "Đặt từ **2 món** còn **80K**, từ **4 món** còn **75K/món**.",
            ],
            requirement: "Đã có sẵn Vũ khí / Võ cần cày và mở Sea 2 hoặc Sea 3.",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite: "Đã có sẵn Vũ khí / Võ cần cày · Sea 2+",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mastery", value: "Vũ Khí 35K/50K/85K · Trái 40K/100K" },
            { label: "Bonus Beli", value: "+5M → +20M Beli" },
          ],
          serviceFields: BLOX_FRUITS_MASTERY_FIELDS,
        },
        {
          slug: "bf-mastery-1-300-vu-khi",
          name: "Mastery & Raid · Mastery 1 → 300 (Vũ Khí / Võ)",
          variantLabel: "Mas 1→300 Vũ Khí (35K · +5M Beli)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 35_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 3, unit_price: 33_000 }],
          shortDescription:
            "Cày mốc 300 Mastery mở đủ chiêu cơ bản cho Kiếm, Súng hoặc Võ — tặng kèm +5M Beli. Cày từ 3 món còn 33K/món.",
          description: buildBoostingDescription({
            summary: "Cày 300 Mastery cho 1 món Kiếm, Súng hoặc Võ",
            highlights: [
              "**Bonus tặng kèm +5M Beli** thu được khi cày.",
              "Mở khóa trọn chiêu thức cơ bản (phù hợp ghép TTK hoặc chuẩn bị lên 350/400).",
              "Đặt từ **3 món** giảm nhẹ còn **33K/món**.",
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
            { label: "Bonus Beli", value: "+5M Beli" },
          ],
          serviceFields: BLOX_FRUITS_MASTERY_FIELDS,
        },
        {
          slug: "bf-mastery-300-600",
          name: "Mastery & Raid · Mastery 300 → 600 (Vũ Khí / Võ / Trái)",
          variantLabel: "Mas 300→600 (50K · +10M Beli)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 50_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 47_000 }],
          shortDescription:
            "Đẩy nốt mốc 300 → 600 Mastery cho Kiếm, Súng, Võ hoặc Trái đã có sẵn 300+ Mastery — tặng kèm +10M Beli.",
          description: buildBoostingDescription({
            summary: "Cày đẩy tiếp từ 300 lên Max 600 Mastery (Vũ Khí / Võ / Trái)",
            highlights: [
              "**Bonus tặng kèm +10M Beli** thu được khi cày.",
              "Tiết kiệm chi phí cho tài khoản đã đạt sẵn từ **300+ Mastery**.",
              "Đặt từ **2 món** còn **47K/món**.",
            ],
            requirement: "Món cần cày đã đạt sẵn **300+ Mastery** và mở Sea 2/3.",
            slaLabel: "3 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "3 – 10 giờ",
          servicePrerequisite: "Món cần cày đã đạt sẵn 300+ Mastery · Sea 2+",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc Mastery", value: "300 → 600 (Vũ Khí / Võ / Trái)" },
            { label: "Bonus Beli", value: "+10M Beli" },
          ],
          serviceFields: BLOX_FRUITS_MASTERY_FIELDS,
        },
        {
          slug: "bf-mastery-1-300-trai",
          name: "Mastery & Raid · Mastery 1 → 300 (Trái Ác Quỷ)",
          variantLabel: "Mas 1→300 Trái (40K · +8M Beli)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 40_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 3, unit_price: 37_000 }],
          shortDescription:
            "Cày đủ 300 Mastery mở trọn bộ chiêu Z, X, C, V, F cho Trái Ác Quỷ — tặng kèm +8M Beli. Đặt từ 3 gói còn 37K.",
          description: buildBoostingDescription({
            summary: "Cày 300 Mastery cho Trái Ác Quỷ đang sử dụng",
            highlights: [
              "**Bonus tặng kèm +8M Beli** thu được khi cày.",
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
            { label: "Bonus Beli", value: "+8M Beli" },
          ],
          serviceFields: BLOX_FRUITS_MASTERY_FIELDS,
        },
        {
          slug: "bf-mastery-1-600-trai",
          name: "Mastery & Raid · Mastery 1 → 600 (Trái Ác Quỷ)",
          variantLabel: "Mas 1→600 Trái (100K · +20M Beli)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 100_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 95_000 }],
          shortDescription:
            "Đẩy mốc tối đa 600 Mastery cho Trái Ác Quỷ tại Sea 3 — tặng kèm +20M Beli. Đặt từ 2 gói giảm còn 95K/gói.",
          description: buildBoostingDescription({
            summary: "Cày Max 600 Mastery cho Trái Ác Quỷ tại Sea 3",
            highlights: [
              "**Bonus tặng kèm +20M Beli** thu được khi cày.",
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
            { label: "Bonus Beli", value: "+20M Beli" },
          ],
          serviceFields: BLOX_FRUITS_MASTERY_FIELDS,
        },
        {
          slug: "bf-raid-thuong-du-frag",
          name: "Mastery & Raid · Raid Thường V2 Full (Đã đủ Fragment)",
          variantLabel: "Raid Thường đủ Frag (35K)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 35_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 33_000 }],
          shortDescription:
            "Kéo Raid thức tỉnh trọn bộ chiêu V2 cho tài khoản đã có sẵn đủ Fragment thức tỉnh (shop mở chip). Đặt x2 còn 33K/trái.",
          description: buildBoostingDescription({
            summary: "Kéo Raid thức tỉnh full chiêu V2 (Acc đã có sẵn đủ Fragment)",
            highlights: [
              "Áp dụng cho **Buddha, Magma, Light, Ice, Flame, Rumble, Dark, Quake, Sand, Spider**.",
              "Shop tự mở chip Raid kéo trọn chiêu V2; đặt **x2 trái** còn **33K/trái**.",
            ],
            requirement: "Đã mở Sea 2 (Lv 700+), đang ăn sẵn Trái & đã có đủ Fragment thức tỉnh.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite: "Sea 2 · Đang ăn sẵn Trái & đã có sẵn đủ Fragment",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Phạm vi", value: "Full V2 · Đã đủ Fragment" },
            { label: "Mua nhiều", value: "x2+: 33K/trái" },
          ],
          serviceFields: BLOX_FRUITS_RAID_FIELDS,
        },
        {
          slug: "bf-raid-thuong-v2-full",
          name: "Mastery & Raid · Raid Thường V2 Full (Bao Chip & Fragment)",
          variantLabel: "Raid Thường Full (60K)",
          variantSortOrder: 6,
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
          variantSortOrder: 7,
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

    // 4. SĂN VŨ KHÍ, VÕ, LEVIATHAN & BOSS QUEST — 41 gói đầy đủ
    {
      id: "bf_vu_khi_quest",
      variantGroup: "bf-vu-khi-quest",
      title: "Săn Vũ Khí, Võ, Leviathan & Boss Quest",
      shortTitle: "Vũ Khí, Võ & Quest",
      icon: "weapons",
      thumbnailUrl: "/images/catalog/bf-vu-khi-vo.webp",
      galleryUrls: [
        "/images/catalog/bf-vu-khi-vo-2.webp",
        "/images/catalog/bf-vu-khi-vo-3.webp",
        "/images/catalog/bf-vu-khi-vo-4.webp",
      ],
      summary:
        "Đủ 41 gói Quest trang bị, Võ, Leviathan & Boss: CDK (50K–120K), TTK (50K–115K), Yama, Tushita, Mỏ Neo (85K), Soul Guitar (60K), Fox Lamp (95K), Yoru V2/V3, Godhuman, Sanguine, Tim/Vảy/Khiên/Thuyền Leviathan, Dark Coat, Dark Dagger, Hallow Scythe & Melee.",
      accentTone: "rose",
      sortOrderBase: 800,
      packages: [
        {
          slug: "bf-lay-cdk",
          name: "Vũ Khí & Quest · Song Kiếm Oden Full (CDK A–Z)",
          variantLabel: "CDK Full A–Z (120K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 120_000,
          badgeText: "41 GÓI",
          isFeatured: true,
          shortDescription:
            "Trọn gói cày lấy Yama & Tushita + hoàn thành 6 cuộn giấy nhận Song Kiếm Oden (CDK) từ A–Z.",
          description: buildBoostingDescription({
            summary: "Trọn gói lấy Song Kiếm Oden — Cursed Dual Katana (CDK A–Z)",
            highlights: [
              "Hỗ trợ hoàn thiện đủ **Yama + Tushita (350+ Mas)**, làm trọn 6 cuộn giấy & hạ **Cursed Skeleton** nhận **CDK**.",
            ],
            requirement: "Sea 3 (**Lv 2200+**).",
            slaLabel: "8 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "8 – 24 giờ",
          servicePrerequisite: "Sea 3 (Lv 2200+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Trang bị", value: "CDK · Mỏ Neo · TTK · Yoru · Dark Coat" },
            { label: "Quest", value: "Võ · Leviathan · Boss" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-cdk-co-yama-tushita",
          name: "Vũ Khí & Quest · CDK (Đã có Yama & Tushita 350+ Mas)",
          variantLabel: "CDK đã đủ Yama+Tushita (50K)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 50_000,
          shortDescription:
            "Làm trọn 6 cuộn giấy & hạ Cursed Skeleton nhận CDK cho acc đã có sẵn Yama & Tushita đạt 350+ Mastery.",
          description: buildBoostingDescription({
            summary: "Lấy Song Kiếm Oden (CDK) khi đã có sẵn Yama & Tushita",
            highlights: [
              "Hoàn thành đủ **3 cuộn giấy Yama + 3 cuộn giấy Tushita**, hạ **Cursed Skeleton** nhận kiếm **CDK**.",
            ],
            requirement:
              "Sea 3 (**Lv 2200+**) và đã có sẵn **Yama & Tushita đạt 350+ Mastery**.",
            slaLabel: "3 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "3 – 10 giờ",
          servicePrerequisite:
            "Sea 3 (Lv 2200+) · Đã có Yama & Tushita đạt 350+ Mastery",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "Song Kiếm Oden (CDK)" },
            { label: "Yêu cầu", value: "Sẵn Yama & Tushita 350+ Mas" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-yama",
          name: "Vũ Khí & Quest · Kiếm Yama",
          variantLabel: "Yama (50K)",
          variantSortOrder: 2,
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
          variantSortOrder: 3,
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
          slug: "bf-lay-tam-bao-kiem-ttk-co-3-kiem",
          name: "Vũ Khí & Quest · TTK (Đã có đủ 3 kiếm Zoro)",
          variantLabel: "TTK đủ 3 kiếm Zoro (50K)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 50_000,
          shortDescription:
            "Cày đủ 300 Mastery cho 3 thanh Shisui, Saddi, Wando đã có sẵn và ghép Tam Bảo Kiếm (TTK).",
          description: buildBoostingDescription({
            summary: "Cày Mastery & ghép Tam Bảo Kiếm (acc đã có sẵn 3 kiếm Zoro)",
            highlights: [
              "Đẩy đủ **300 Mastery** cả 3 thanh kiếm Zoro đã có và ghép **True Triple Katana** tại Sea 2.",
            ],
            requirement:
              "Sea 2 · Đã có sẵn **Shisui, Saddi, Wando** và **2.000.000 Beli** phí ghép.",
            slaLabel: "3 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "3 – 10 giờ",
          servicePrerequisite: "Sea 2 · Đã có sẵn 3 kiếm Zoro + 2M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "True Triple Katana (Mythical)" },
            { label: "Beli sẵn", value: "2.000.000 Beli" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-tam-bao-kiem-ttk",
          name: "Vũ Khí & Quest · Tam Bảo Kiếm Full (TTK thiếu 3 kiếm)",
          variantLabel: "Tam Bảo Kiếm Full (115K)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 115_000,
          shortDescription:
            "Săn đủ 3 thanh Shisui, Saddi, Wando, cày 300 Mastery cả 3 và ghép True Triple Katana.",
          description: buildBoostingDescription({
            summary: "Săn 3 kiếm huyền thoại & ghép Tam Bảo Kiếm (TTK Full)",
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
          slug: "bf-lay-mo-neo-shark-anchor",
          name: "Vũ Khí & Quest · Mỏ Neo (Shark Anchor)",
          variantLabel: "Mỏ Neo (85K)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 85_000,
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
          slug: "bf-lay-soul-guitar",
          name: "Vũ Khí & Quest · Súng Soul Guitar / Skull Guitar",
          variantLabel: "Soul Guitar (60K)",
          variantSortOrder: 7,
          isPrimaryCard: false,
          price: 60_000,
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
          variantLabel: "Fox Lamp (95K)",
          variantSortOrder: 8,
          isPrimaryCard: false,
          price: 95_000,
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
          variantLabel: "Full Đảo Cáo (130K)",
          variantSortOrder: 9,
          isPrimaryCard: false,
          price: 130_000,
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
          variantLabel: "Yoru V2 (60K)",
          variantSortOrder: 10,
          isPrimaryCard: false,
          price: 60_000,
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
          variantSortOrder: 11,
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
          slug: "bf-combo-yoru-v1-v3",
          name: "Vũ Khí & Quest · Combo Up Yoru V1 → V3",
          variantLabel: "Combo Yoru V1→V3 (150K)",
          variantSortOrder: 12,
          isPrimaryCard: false,
          price: 150_000,
          originalPrice: 190_000,
          badgeText: "COMBO",
          shortDescription:
            "Trọn gói nâng cấp Dark Blade từ V1 → V2 → V3 (Slayer Skin) tiết kiệm 40K so với làm lẻ.",
          description: buildBoostingDescription({
            summary: "Combo nâng cấp trọn gói Dark Blade V1 → V2 → V3 Slayer Skin",
            highlights: [
              "Hoàn thành cả chuỗi Love Letter (V2) lẫn săn Fist of Darkness mở **Slayer Skin (V3)**.",
            ],
            requirement: "Đã sở hữu **Dark Blade V1**, mở **Sea 2** & đã có **Tộc V3**.",
            slaLabel: "8 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "8 – 24 giờ",
          servicePrerequisite: "Đã có Dark Blade V1 + Sea 2 + Tộc V3",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Phạm vi", value: "Yoru V1 → V2 → V3 Slayer Skin" },
            { label: "Tiết kiệm", value: "40.000 ₫ so với làm lẻ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-vo-godhuman-du-melee",
          name: "Vũ Khí & Quest · Võ Godhuman (Đã đủ Full Melee 400 Mas)",
          variantLabel: "Godhuman đủ Melee (60K)",
          variantSortOrder: 13,
          isPrimaryCard: false,
          price: 60_000,
          shortDescription:
            "Farm nguyên liệu (Dragon Scale, Magma Ore, Mystic Droplet, Fish Tail) và mở Võ Godhuman cho acc đã đủ 5 võ 400 Mastery.",
          description: buildBoostingDescription({
            summary: "Farm nguyên liệu & mở khóa Võ Godhuman (Acc đã đủ Full Melee)",
            highlights: [
              "Farm đủ **10 Dragon Scales, 20 Magma Ores, 10 Mystic Droplets, 20 Fish Tails** và mua **Godhuman**.",
            ],
            requirement:
              "Sea 3 · Đã có đủ **5 võ tiền đề đạt 400+ Mastery** + sẵn **5M Beli & 5K Frag**.",
            slaLabel: "3 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "3 – 10 giờ",
          servicePrerequisite: "Sea 3 · Đã đủ 5 võ 400+ Mas + 5M Beli & 5K Frag",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Môn võ", value: "Godhuman (Đã đủ Melee)" },
            { label: "Phí mua game", value: "5M Beli + 5K Frag" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-vo-godhuman",
          name: "Vũ Khí & Quest · Lấy Võ Godhuman (Chưa đủ Melee)",
          variantLabel: "Godhuman chưa đủ Melee (115K)",
          variantSortOrder: 14,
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
          name: "Vũ Khí & Quest · Lấy Võ Sanguine Art (Chưa bao Tim Levi)",
          variantLabel: "Sanguine Art (35K)",
          variantSortOrder: 15,
          isPrimaryCard: false,
          price: 35_000,
          shortDescription:
            "Farm 20 Demonic Wisps, 20 Vampire Fangs, 2 Dark Fragments và mua Sanguine Art (chưa gồm kéo Tim).",
          description: buildBoostingDescription({
            summary: "Farm nguyên liệu & mua Võ Sanguine Art (chưa gồm Tim Leviathan)",
            highlights: [
              "Farm đủ **20 Demonic Wisps, 20 Vampire Fangs, 2 Dark Fragments** và mua **Sanguine Art** tại Tiki Outpost.",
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
          slug: "bf-combo-sanguine-tim-levi",
          name: "Vũ Khí & Quest · Combo Sanguine Art + Tim Leviathan + 2 Nguyệt Thạch",
          variantLabel: "Combo Sanguine + Tim Levi (150K)",
          variantSortOrder: 16,
          isPrimaryCard: false,
          price: 150_000,
          badgeText: "COMBO HOT",
          shortDescription:
            "Trọn gói săn Tim Leviathan về Tiki + 2 Nguyệt Thạch/Bóng Tối + farm nguyên liệu & mở khóa Võ Sanguine Art.",
          description: buildBoostingDescription({
            summary: "Combo trọn gói Võ Sanguine Art + Kéo Tim Leviathan Tiki + 2 Nguyệt Thạch",
            highlights: [
              "Kéo **Tim Leviathan về Tiki Outpost**, săn nguyên liệu & mở khóa hoàn chỉnh **Sanguine Art**.",
            ],
            requirement: "Sea 3 (Lv 2000+) · Sẵn **5M Beli & 5K Frag** · Không cooldown Leviathan.",
            slaLabel: "8 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "8 – 24 giờ",
          servicePrerequisite: "Sea 3 (Lv 2000+) · Sẵn 5M Beli & 5K Frag",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Trọn bộ", value: "Tim Levi Tiki + 2 Nguyệt Thạch + Sanguine" },
            { label: "Phí game", value: "5M Beli + 5K Frag" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-keo-tim-leviathan-tiki",
          name: "Vũ Khí & Quest · Kéo Tim Leviathan về Tiki",
          variantLabel: "Tim Levi → Tiki (115K)",
          variantSortOrder: 17,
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
          variantLabel: "Tim Levi → Hydra (110K)",
          variantSortOrder: 18,
          isPrimaryCard: false,
          price: 110_000,
          shortDescription:
            "Săn Leviathan và kéo Tim vượt biển về tận thác Đảo Hydra để đóng băng hồ mở chuỗi Draco V4.",
          description: buildBoostingDescription({
            summary: "Săn Leviathan & kéo Tim về thác Đảo Hydra (Mở Draco V4)",
            highlights: [
              "Săn **Leviathan** tại Sea Danger 6 và kéo Tim thẳng về **thác nước Đảo Hydra** hoàn tất điều kiện Draco V4.",
            ],
            requirement:
              "Sea 3 (khuyến nghị Lv 2000+) · Đã có Draco V3 + 500M Kiếm/Súng Rồng · Không cooldown Leviathan.",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite: "Sea 3 · Phục vụ chuỗi Draco V4 (không cooldown Leviathan)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Điểm đến", value: "Đảo Hydra (Mở chuỗi Draco V4)" },
            { label: "Thời gian", value: "6 – 24 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-nguyet-thach-bong-toi",
          name: "Vũ Khí & Quest · Nguyệt Thạch / Bóng Tối (30K/Cái)",
          variantLabel: "Nguyệt Thạch (30K/cái)",
          variantSortOrder: 19,
          isPrimaryCard: false,
          price: 30_000,
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 29_000 },
            { min_qty: 5, unit_price: 27_000 },
          ],
          shortDescription:
            "Săn Nguyệt Thạch (Tyrant of the Skies) hoặc Mảnh Bóng Tối (Darkbeard) — 30K/cái, x2 còn 29K · x5 còn 27K.",
          description: buildBoostingDescription({
            summary: "Săn Nguyệt Thạch (Moonstone) hoặc Mảnh Bóng Tối (Dark Fragment)",
            highlights: [
              "Đơn giá **30.000 ₫ / cái** — mua **x2 còn 29K/cái (58K)** · **x5 còn 27K/cái**.",
              "Ghi rõ loại cần săn ở ghi chú: **Nguyệt Thạch** (Tyrant of the Skies · Sea 3) hoặc **Mảnh Bóng Tối** (Darkbeard · Sea 2+).",
            ],
            requirement: "Sea 3 (Nguyệt Thạch) hoặc Sea 2+ (Mảnh Bóng Tối).",
            slaLabel: "1 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "1 – 6 giờ",
          servicePrerequisite:
            "Sea 3 (Nguyệt Thạch) hoặc Sea 2+ (Bóng Tối) · Ghi rõ loại",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Đơn giá", value: "30.000 ₫ / cái (x2: 29K · x5: 27K)" },
            { label: "Nguồn Boss", value: "Tyrant of the Skies / Darkbeard" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-danh-boss-rip-indra",
          name: "Vũ Khí & Quest · Đánh Boss Rip Indra (True Form)",
          variantLabel: "Đánh Rip Indra (50K)",
          variantSortOrder: 20,
          isPrimaryCard: false,
          price: 50_000,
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
          variantSortOrder: 21,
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
        {
          slug: "bf-pha-idk",
          name: "Vũ Khí & Quest · Phá IDK (Mở khóa Cooldown Leviathan)",
          variantLabel: "Phá IDK (30K)",
          variantSortOrder: 22,
          isPrimaryCard: false,
          price: 30_000,
          shortDescription:
            "Xử lý phá trạng thái IDK (cooldown săn Leviathan) nhanh gọn để tiếp tục đi săn Tim & Vảy Leviathan.",
          description: buildBoostingDescription({
            summary: "Phá trạng thái IDK mở lại lượt săn Boss Leviathan",
            highlights: [
              "Hoàn thành nhanh yêu cầu săn sự kiện biển để gỡ cooldown **IDK** tại Spy NPC.",
            ],
            requirement: "Đã mở Sea 3 (Lv 1500+).",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite: "Đã mở Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Mục tiêu", value: "Gỡ Cooldown IDK Leviathan" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-vay-leviathan-15",
          name: "Vũ Khí & Quest · x15 Vảy Leviathan (Leviathan Scales)",
          variantLabel: "x15 Vảy Leviathan (45K)",
          variantSortOrder: 23,
          isPrimaryCard: false,
          price: 45_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 42_500 }],
          shortDescription:
            "Săn Boss Leviathan thu thập đủ +15 Vảy Leviathan chế tạo Khiên, Vương miện & Thuyền Beast Hunter.",
          description: buildBoostingDescription({
            summary: "Săn Boss Leviathan tích lũy +15 Vảy Leviathan",
            highlights: [
              "Ghép đội săn Leviathan Danger 6 lấy đủ **15 Leviathan Scales** (mua x2 còn **42.5K/gói**).",
            ],
            requirement: "Sea 3 (Lv 2000+) · Không bị cooldown IDK.",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite: "Sea 3 (Lv 2000+) · Không cooldown IDK",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Số lượng", value: "+15 Vảy Leviathan" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-vay-leviathan-30",
          name: "Vũ Khí & Quest · x30 Vảy Leviathan (Leviathan Scales)",
          variantLabel: "x30 Vảy Leviathan (85K)",
          variantSortOrder: 24,
          isPrimaryCard: false,
          price: 85_000,
          originalPrice: 90_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 80_000 }],
          shortDescription:
            "Săn Boss Leviathan thu thập đủ +30 Vảy Leviathan — tiết kiệm hơn so với đặt lẻ gói 15 vảy.",
          description: buildBoostingDescription({
            summary: "Săn Boss Leviathan tích lũy +30 Vảy Leviathan",
            highlights: [
              "Đủ nguyên liệu chế tạo **Leviathan Shield** hoặc **Beast Hunter Boat** ngay tại Tiki Outpost.",
            ],
            requirement: "Sea 3 (Lv 2000+) · Không bị cooldown IDK.",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite: "Sea 3 (Lv 2000+) · Không cooldown IDK",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Số lượng", value: "+30 Vảy Leviathan" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-khien-leviathan",
          name: "Vũ Khí & Quest · Khiên Leviathan (Leviathan Shield)",
          variantLabel: "Khiên Leviathan (95K)",
          variantSortOrder: 25,
          isPrimaryCard: false,
          price: 95_000,
          shortDescription:
            "Farm trọn bộ nguyên liệu (Vảy Leviathan, Electric Wings, Fool's Gold...) và chế Khiên Leviathan Mythical.",
          description: buildBoostingDescription({
            summary: "Farm đủ nguyên liệu & chế tạo Khiên Leviathan (Mythical Accessory)",
            highlights: [
              "Phụ kiện phòng thủ mạnh hàng đầu khi đi biển & PvP (giảm 90% sát thương nước biển + 30% Sea Event).",
            ],
            requirement: "Sea 3 (Lv 2000+) · Không bị cooldown IDK.",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite: "Sea 3 (Lv 2000+) · Không cooldown IDK",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Phụ kiện", value: "Leviathan Shield (Mythical)" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-thuyen-bang-leviathan",
          name: "Vũ Khí & Quest · Thuyền Băng Leviathan (Beast Hunter)",
          variantLabel: "Thuyền Beast Hunter (95K)",
          variantSortOrder: 26,
          isPrimaryCard: false,
          price: 95_000,
          shortDescription:
            "Farm trọn bộ nguyên liệu biển và chế tạo thuyền Beast Hunter có móc kéo Tim Leviathan.",
          description: buildBoostingDescription({
            summary: "Chế tạo Thuyền Băng Beast Hunter tại Tiki Outpost",
            highlights: [
              "Mở khóa vĩnh viễn tàu **Beast Hunter** có sẵn lao móc kéo **Tim Leviathan**.",
            ],
            requirement: "Sea 3 (Lv 2000+) · Không bị cooldown IDK.",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite: "Sea 3 (Lv 2000+) · Không cooldown IDK",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Trang bị", value: "Beast Hunter Boat (Tiki)" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-dark-dagger",
          name: "Vũ Khí & Quest · Dark Dagger (Yoru Mini)",
          variantLabel: "Dark Dagger (75K)",
          variantSortOrder: 27,
          isPrimaryCard: false,
          price: 75_000,
          shortDescription:
            "Săn Boss rip_indra True Form lặp lại cho tới khi rơi thanh đoản kiếm hiếm Dark Dagger (tỷ lệ rơi 2.5%).",
          description: buildBoostingDescription({
            summary: "Săn Boss rip_indra lấy Dark Dagger (Yoru Mini)",
            highlights: [
              "Săn liên tục đến khi tài khoản nhận thành công thanh kiếm hiếm **Dark Dagger**.",
            ],
            requirement: "Sea 3 (Lv 1500+).",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite: "Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Vũ khí", value: "Dark Dagger (Legendary · 2.5%)" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-hallow-scythe",
          name: "Vũ Khí & Quest · Hallow Scythe (Lưỡi Hái Bóng Tối)",
          variantLabel: "Hallow Scythe (75K)",
          variantSortOrder: 28,
          isPrimaryCard: false,
          price: 75_000,
          shortDescription:
            "Roll Bones lấy Hallow Essence, triệu hồi & hạ Boss Soul Reaper đến khi rơi lưỡi hái Mythical Hallow Scythe.",
          description: buildBoostingDescription({
            summary: "Triệu hồi Soul Reaper & săn Lưỡi Hái Hallow Scythe (Mythical)",
            highlights: [
              "Săn **Soul Reaper** tại Haunted Castle cho tới khi rớt thành công **Hallow Scythe**.",
            ],
            requirement: "Sea 3 (Lv 1500+).",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite: "Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Vũ khí", value: "Hallow Scythe (Mythical)" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-dark-coat",
          name: "Vũ Khí & Quest · Áo Choàng Râu Đen (Dark Coat)",
          variantLabel: "Dark Coat (225K)",
          variantSortOrder: 29,
          isPrimaryCard: false,
          price: 225_000,
          badgeText: "SIÊU HIẾM",
          shortDescription:
            "Săn Boss Darkbeard tại Sea 2 lặp lại đến khi rơi Áo Choàng Râu Đen Mythical (tỷ lệ rơi 2%).",
          description: buildBoostingDescription({
            summary: "Săn Boss Darkbeard lấy Áo Choàng Râu Đen (Dark Coat Mythical)",
            highlights: [
              "Săn **Fist of Darkness** & triệu hồi **Darkbeard** đến khi rớt thành công **Dark Coat** (+15% sát thương Trái, +600 Máu & Energy).",
            ],
            requirement: "Đã mở Sea 2 (Lv 700+).",
            slaLabel: "12 – 48 giờ",
          }),
          slaHours: 48,
          slaLabel: "12 – 48 giờ",
          servicePrerequisite: "Đã mở Sea 2 (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Phụ kiện", value: "Dark Coat (Mythical · 2%)" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-kitsune-ribbon",
          name: "Vũ Khí & Quest · Kitsune Ribbon (Ruy Băng Cáo)",
          variantLabel: "Kitsune Ribbon (35K)",
          variantSortOrder: 30,
          isPrimaryCard: false,
          price: 35_000,
          shortDescription:
            "Săn Miếu Cáo lúc Trăng Xanh dâng Azure Embers đến khi nhận phụ kiện Kitsune Ribbon.",
          description: buildBoostingDescription({
            summary: "Săn Miếu Cáo (Kitsune Shrine) lấy phụ kiện Kitsune Ribbon",
            highlights: [
              "Tăng tốc độ chạy, giảm 15% sát thương Trái & cộng cực lớn Energy (+2.500 Energy).",
            ],
            requirement: "Đã mở Sea 3 (Lv 1500+).",
            slaLabel: "4 – 14 giờ",
          }),
          slaHours: 14,
          slaLabel: "4 – 14 giờ",
          servicePrerequisite: "Đã mở Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Phụ kiện", value: "Kitsune Ribbon (Legendary)" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-kitsune-mask",
          name: "Vũ Khí & Quest · Mặt Nạ Kitsune (Kitsune Mask)",
          variantLabel: "Mặt Nạ Kitsune (35K)",
          variantSortOrder: 31,
          isPrimaryCard: false,
          price: 35_000,
          shortDescription:
            "Săn Miếu Cáo lúc Trăng Xanh dâng Azure Embers đến khi nhận phụ kiện Mặt Nạ Kitsune.",
          description: buildBoostingDescription({
            summary: "Săn Miếu Cáo (Kitsune Shrine) lấy Mặt Nạ Kitsune",
            highlights: [
              "Tăng 10% sát thương Trái, +750 Máu, tầm nhìn rõ hơn trong Sea Danger 6.",
            ],
            requirement: "Đã mở Sea 3 (Lv 1500+).",
            slaLabel: "4 – 14 giờ",
          }),
          slaHours: 14,
          slaLabel: "4 – 14 giờ",
          servicePrerequisite: "Đã mở Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Phụ kiện", value: "Kitsune Mask (Legendary)" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-kiem-saber",
          name: "Vũ Khí & Quest · Kiếm Saber (Lv 200+)",
          variantLabel: "Kiếm Saber (35K)",
          variantSortOrder: 32,
          isPrimaryCard: false,
          price: 35_000,
          shortDescription:
            "Giải chuỗi câu đố 5 nút bấm tại Jungle, hạ Boss Saber Expert (Shanks) nhận thanh kiếm Saber Legendary.",
          description: buildBoostingDescription({
            summary: "Hoàn thành chuỗi giải đố Shanks lấy Kiếm Saber",
            highlights: [
              "Giải trọn bộ câu đố Jungle → Desert → Frozen → Mob Leader & hạ **Saber Expert** nhận **Saber**.",
            ],
            requirement: "Đạt **Lv 200+** tại Sea 1 trở lên.",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite: "Đạt Lv 200+ tại Sea 1+",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Vũ khí", value: "Kiếm Saber (Legendary)" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-pole-v1",
          name: "Vũ Khí & Quest · Gậy Điện Pole V1",
          variantLabel: "Pole V1 (30K)",
          variantSortOrder: 33,
          isPrimaryCard: false,
          price: 30_000,
          shortDescription:
            "Săn Boss Thunder God tại Upper Skylands lặp lại đến khi rơi vũ khí Pole (1st Form).",
          description: buildBoostingDescription({
            summary: "Săn Boss Thunder God lấy vũ khí Pole V1",
            highlights: [
              "Săn **Thunder God** tại Sea 1 cho tới khi rơi thành công **Pole V1** (điều kiện lên Pole V2).",
            ],
            requirement: "Tài khoản từ Sea 1 trở lên.",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite: "Tài khoản từ Sea 1 trở lên",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Vũ khí", value: "Pole 1st Form (Legendary)" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-sword-zoro-random",
          name: "Vũ Khí & Quest · 1 Kiếm Zoro Ngẫu Nhiên (Shisui / Saddi / Wando)",
          variantLabel: "1 Kiếm Zoro Random (35K)",
          variantSortOrder: 34,
          isPrimaryCard: false,
          price: 35_000,
          shortDescription:
            "Canh NPC Legendary Sword Dealer tại Sea 2 và mua 1 thanh kiếm Zoro ngẫu nhiên chưa có trong kho.",
          description: buildBoostingDescription({
            summary: "Săn NPC Legendary Sword Dealer mua 1 Kiếm Zoro ngẫu nhiên",
            highlights: [
              "Săn NPC hiếm tại Sea 2 và mua thành công 1 thanh kiếm **Shisui / Saddi / Wando** chưa sở hữu.",
            ],
            requirement: "Đã mở Sea 2 · Sẵn **2.000.000 Beli** mua kiếm.",
            slaLabel: "2 – 8 giờ",
          }),
          slaHours: 8,
          slaLabel: "2 – 8 giờ",
          servicePrerequisite: "Sea 2 · Sẵn 2.000.000 Beli mua kiếm",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Phí game", value: "2.000.000 Beli" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-sword-zoro-tu-chon",
          name: "Vũ Khí & Quest · 1 Kiếm Zoro Tự Chọn (Shisui / Saddi / Wando)",
          variantLabel: "1 Kiếm Zoro Tự Chọn (45K)",
          variantSortOrder: 35,
          isPrimaryCard: false,
          price: 45_000,
          shortDescription:
            "Canh đúng thanh kiếm Zoro bạn còn thiếu (Shisui, Saddi hoặc Wando) tại NPC Sea 2.",
          description: buildBoostingDescription({
            summary: "Săn đúng 1 Kiếm Zoro Tự Chọn (Shisui / Saddi / Wando)",
            highlights: [
              "Ghi rõ tên thanh kiếm bạn muốn mua ở phần ghi chú (**Shisui / Saddi / Wando**).",
            ],
            requirement: "Đã mở Sea 2 · Sẵn **2.000.000 Beli** mua kiếm.",
            slaLabel: "3 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "3 – 12 giờ",
          servicePrerequisite: "Sea 2 · Sẵn 2.000.000 Beli · Ghi rõ tên kiếm",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Lựa chọn", value: "Shisui / Saddi / Wando" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-nang-cap-1-sao-vu-khi",
          name: "Vũ Khí & Quest · Nâng Cấp 1 Sao Vũ Khí (Blacksmith Upgrade)",
          variantLabel: "Nâng 1 Sao Vũ Khí (35K)",
          variantSortOrder: 36,
          isPrimaryCard: false,
          price: 35_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 3, unit_price: 32_000 }],
          shortDescription:
            "Farm đủ nguyên liệu hiếm và nâng cấp +1 Sao (+8% đến +15% sát thương) cho Kiếm hoặc Súng tại Blacksmith.",
          description: buildBoostingDescription({
            summary: "Farm nguyên liệu & Nâng cấp 1 Sao Vũ Khí tại Blacksmith",
            highlights: [
              "Ghi rõ tên **Kiếm / Súng** cần nâng cấp ở mục ghi chú (đặt x3 món còn **32K/món**).",
            ],
            requirement: "Đã sở hữu sẵn Vũ khí cần nâng cấp (Sea 2/3).",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Đã có Vũ khí cần nâng cấp · Ghi rõ tên món",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Mua nhiều", value: "x3+: 32K/vũ khí" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-melee-sea-2-dong-gia",
          name: "Vũ Khí & Quest · Melee Sea 2 Đồng Giá (Superhuman / Death Step / Sharkman)",
          variantLabel: "Melee Sea 2 Đồng Giá (30K)",
          variantSortOrder: 37,
          isPrimaryCard: false,
          price: 30_000,
          shortDescription:
            "Làm nhiệm vụ & mở khóa 1 môn võ Sea 2 bất kỳ: Superhuman, Death Step hoặc Sharkman Karate.",
          description: buildBoostingDescription({
            summary: "Mở khóa 1 môn võ Sea 2 đồng giá (Superhuman / Death Step / Sharkman Karate)",
            highlights: [
              "Ghi rõ môn võ muốn mở ở ghi chú (tài khoản cần đủ Mastery tiền đề hoặc đặt kèm gói cày Mastery).",
            ],
            requirement: "Đã mở Sea 2 · Sẵn Beli/Fragment mua võ theo quy định game.",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Sea 2 · Ghi rõ tên môn võ cần lấy",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Áp dụng", value: "Superhuman / Death Step / Sharkman" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-dragon-talon-v3",
          name: "Vũ Khí & Quest · Nâng Cấp Dragon Talon V3 (Update Dojo)",
          variantLabel: "Dragon Talon V3 (30K)",
          variantSortOrder: 38,
          isPrimaryCard: false,
          price: 30_000,
          shortDescription:
            "Hoàn thành yêu cầu nâng cấp kỹ năng Dragon Talon bản mới tại Đảo Hydra.",
          description: buildBoostingDescription({
            summary: "Mở khóa nâng cấp kỹ năng Dragon Talon bản mới tại Hydra",
            highlights: [
              "Cường hóa toàn bộ chiêu thức **Dragon Talon** phục vụ chuỗi nhiệm vụ Dojo & Draco.",
            ],
            requirement: "Sea 3 · Đã có sẵn **Dragon Talon 500+ Mastery**.",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Sea 3 · Đã có Dragon Talon 500+ Mastery",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Môn võ", value: "Dragon Talon Upgrade (Hydra)" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-electric-claw-v2",
          name: "Vũ Khí & Quest · Lấy Võ Electric Claw (V2)",
          variantLabel: "Electric Claw V2 (60K)",
          variantSortOrder: 39,
          isPrimaryCard: false,
          price: 60_000,
          shortDescription:
            "Cày đủ 400 Mastery Electric V1, hoàn thành thử thách chạy về Mansion 30 giây & mở khóa Electric Claw.",
          description: buildBoostingDescription({
            summary: "Cày điều kiện & lấy Võ Electric Claw tại Floating Turtle",
            highlights: [
              "Đủ **400 Mastery Electric**, hoàn thành Quest Previous Hero & mở khóa **Electric Claw**.",
            ],
            requirement: "Sea 3 · Sẵn **3.000.000 Beli & 5.000 Fragments**.",
            slaLabel: "3 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "3 – 10 giờ",
          servicePrerequisite: "Sea 3 · Sẵn 3M Beli & 5K Fragments",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Phí game", value: "3M Beli + 5K Frag" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-dragon-talon",
          name: "Vũ Khí & Quest · Lấy Võ Dragon Talon",
          variantLabel: "Võ Dragon Talon (60K)",
          variantSortOrder: 40,
          isPrimaryCard: false,
          price: 60_000,
          shortDescription:
            "Cày đủ 400 Mastery Dragon Breath, roll Bones lấy Fire Essence & mở khóa Võ Dragon Talon tại Haunted Castle.",
          description: buildBoostingDescription({
            summary: "Săn Fire Essence & mở khóa Võ Dragon Talon (Haunted Castle)",
            highlights: [
              "Đủ **400 Mastery Dragon Breath**, roll **Fire Essence** tại Death King & mua **Dragon Talon**.",
            ],
            requirement: "Sea 3 · Sẵn **3.000.000 Beli & 5.000 Fragments**.",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite: "Sea 3 · Sẵn 3M Beli & 5K Fragments",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Phí game", value: "3M Beli + 5K Frag" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
      ],
    },

    // 5. NÂNG TỘC V4 — MỌI TỘC (7 TỘC: NGƯỜI · THỎ · CÁ · THIÊN THẦN · QUỶ · CYBORG · DRACO) — 9 gói
    {
      id: "bf_nang_toc_v4",
      variantGroup: "bf-nang-toc-v4",
      title: "Nâng Tộc V4 (Mọi Tộc · 7 Tộc + Draco)",
      shortTitle: "Nâng Tộc V4 (7 Tộc)",
      icon: "race_v4",
      thumbnailUrl: "/images/catalog/bf-toc-race.webp",
      galleryUrls: [
        "/images/catalog/bf-toc-race-2.webp",
        "/images/catalog/bf-toc-draco-boss.webp",
        "/images/catalog/bf-toc-race-3.webp",
      ],
      summary:
        "Sản phẩm chuyên biệt Nâng Tộc V4 cho đủ 7 tộc (Human, Rabbit, Shark, Angel, Cyborg, Ghoul & Draco) tích hợp Bộ Chọn Trực Quan 7 Tộc & 5 Gear — tự động ghép Combo tiết kiệm đến 85K.",
      accentTone: "sky",
      sortOrderBase: 900,
      packages: [
        {
          slug: "bf-combo-gat-can-full-v4",
          name: "Nâng Tộc V4 · Combo Gạt Cần A–Z + Full 5 Gear V4 (Mọi Tộc)",
          variantLabel: "Combo Gạt Cần + Full V4 (170K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 170_000,
          originalPrice: 190_000,
          badgeText: "7 TỘC · BỘ CHỌN V4",
          isFeatured: true,
          shortDescription:
            "Trọn gói Gạt Cần A–Z (bao Mảnh Gương & Blue Gear) + Up Full 5 Gear V4 mọi tộc — tiết kiệm 20K so với đặt lẻ. Tích hợp bộ chọn trực quan 7 tộc.",
          description: buildBoostingDescription({
            summary: "Combo Gạt Cần A–Z + Up Full 5 Gear V4 (Tiết kiệm 20.000 ₫)",
            highlights: [
              "Áp dụng đồng giá cho **6 tộc (Người, Thỏ, Cá, Thiên Thần, Quỷ, Cyborg)** — chọn nhánh **Draco V4** ngay trong Bộ Chọn Trực Quan phía trên.",
              "Bao gồm trọn chuỗi Rip Indra, Dough King (Mirror Fractal), Mirage Blue Gear + **5 Trials & 10 bậc train V4**.",
            ],
            requirement: "Sea 3 (Lv 1500+) · Đã có **Tộc V3** & sẵn **26.750 Fragments**.",
            slaLabel: "16 – 36 giờ",
          }),
          slaHours: 36,
          slaLabel: "16 – 36 giờ",
          servicePrerequisite: "Sea 3 · Đã có Tộc V3 & sẵn 26.750 Fragments",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Đủ 7 tộc", value: "6 Tộc thường/đặc biệt + Draco V4" },
            { label: "Bộ chọn V4", value: "Tự ghép Combo tiết kiệm 20K–85K" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-gat-can-a-z",
          name: "Nâng Tộc V4 · Gạt Cần A–Z (Mở Khóa Trial V4)",
          variantLabel: "Gạt Cần A–Z (50K)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 50_000,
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
            { label: "Phạm vi", value: "Rip Indra + Dough King + Mirage Blue Gear" },
            { label: "Thời gian", value: "4 – 16 giờ" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-v4-1-gear",
          name: "Nâng Tộc V4 · Up 1 Gear V4 (6 Tộc)",
          variantLabel: "Up 1 Gear V4 (35K)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 35_000,
          shortDescription:
            "Đi Trial Trăng Tròn & train Ancient One lắp thêm 1 Gear V4 (áp dụng đồng giá 6 tộc: Người, Thỏ, Cá, Thiên Thần, Quỷ, Cyborg).",
          description: buildBoostingDescription({
            summary: "Đi Trial Trăng Tròn & lắp thêm +1 Gear V4 (Đồng giá 6 tộc)",
            highlights: [
              "Áp dụng đồng giá cho **Người, Thỏ, Cá, Thiên Thần, Quỷ, Cyborg** — không phụ thu phân biệt tộc.",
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
            { label: "Mốc nâng", value: "+1 Gear V4 (Đồng giá 6 tộc)" },
            { label: "Thời gian", value: "2 – 6 giờ" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-v4-2-gear",
          name: "Nâng Tộc V4 · Up 2 Gear V4 (6 Tộc · -7%)",
          variantLabel: "Up 2 Gear V4 (65K · -7%)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 65_000,
          originalPrice: 70_000,
          badgeText: "-7%",
          shortDescription:
            "Đi 2 lượt Trial Trăng Tròn & train Ancient One lắp thêm 2 Gear V4 chỉ 65K (gốc 70K · đồng giá 6 tộc).",
          description: buildBoostingDescription({
            summary: "Đi 2 lượt Trial Trăng Tròn & lắp thêm +2 Gear V4 (6 tộc · -7%)",
            highlights: [
              "Áp dụng đồng giá cho cả Cyborg & Ghoul; lắp đúng nhánh Gear yêu cầu của bạn.",
            ],
            requirement: "Đã gạt cần V4 và sẵn đủ Fragment theo bậc train.",
            slaLabel: "4 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "4 – 10 giờ",
          servicePrerequisite: "Đã gạt cần V4 · Sẵn Fragment theo bậc train",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc nâng", value: "+2 Gear V4 (6 tộc · -7%)" },
            { label: "Thời gian", value: "4 – 10 giờ" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-v4-full-gear-toc-thuong",
          name: "Nâng Tộc V4 · Full 5 Gear V4 (6 Tộc · 5 Trials)",
          variantLabel: "Full 5 Gear V4 (140K)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 140_000,
          originalPrice: 175_000,
          badgeText: "5 TRIALS",
          shortDescription:
            "Trọn bộ Full Gear V4 (5 Trial · 10 bậc train) đồng giá 140K cho cả 6 tộc (Người, Thỏ, Cá, Thiên Thần, Quỷ, Cyborg).",
          description: buildBoostingDescription({
            summary: "Full Gear V4 đồng giá cho 6 tộc (Human / Mink / Shark / Angel / Ghoul / Cyborg)",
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
            { label: "Áp dụng", value: "6 tộc (kể cả Cyborg & Ghoul)" },
            { label: "Chi phí game", value: "26.750 Fragments (10 bậc)" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-draco-v4-1-gear",
          name: "Nâng Tộc V4 · Draco V4 · 1 Gear (Tộc Rồng)",
          variantLabel: "Draco V4 · 1 Gear (50K)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 50_000,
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
          slug: "bf-draco-v4-2-gear",
          name: "Nâng Tộc V4 · Draco V4 · 2 Gear (Tộc Rồng)",
          variantLabel: "Draco V4 · 2 Gear (75K)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 75_000,
          originalPrice: 100_000,
          shortDescription:
            "Đi 2 lượt Prehistoric Island vượt Trial of Flames và lắp thêm +2 Gear cho Tộc Draco V4.",
          description: buildBoostingDescription({
            summary: "Vượt 2 lượt Trial of Flames lắp +2 Gear Draco V4",
            highlights: [
              "Tiết kiệm 25K so với đặt lẻ 2 lượt 1 Gear; lắp đúng nhánh Gear yêu cầu.",
            ],
            requirement:
              "Draco V3 · Đủ 500 Mastery Dragonheart & Dragonstorm · Đã kéo Tim về Hydra · Sẵn Fragment.",
            slaLabel: "6 – 18 giờ",
          }),
          slaHours: 18,
          slaLabel: "6 – 18 giờ",
          servicePrerequisite: "Đủ điều kiện Trial of Flames · Sẵn Fragment",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "+2 Gear Draco V4 (Trial of Flames)" },
            { label: "Thời gian", value: "6 – 18 giờ" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-draco-v4-full-gear",
          name: "Nâng Tộc V4 · Draco V4 Full 5 Gear (Tộc Rồng)",
          variantLabel: "Draco V4 Full (160K)",
          variantSortOrder: 7,
          isPrimaryCard: false,
          price: 160_000,
          originalPrice: 175_000,
          badgeText: "DRACO V4",
          shortDescription:
            "Săn Prehistoric Island vượt chuỗi Trial of Flames và nâng trọn bộ Draco V4 Full 5 Gear — 160K.",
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
            { label: "Tộc áp dụng", value: "Tộc Rồng Draco V4 (Full 5 Gear)" },
            { label: "Thời gian", value: "18 – 48 giờ" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-combo-draco-full-az",
          name: "Nâng Tộc V4 · Combo Draco V1→V4 Full + Kiếm Súng 500M + Tim Hydra",
          variantLabel: "Combo Draco Full A–Z (385K)",
          variantSortOrder: 8,
          isPrimaryCard: false,
          price: 385_000,
          badgeText: "VIP A–Z",
          shortDescription:
            "Trọn gói VIP từ đầu tới cuối: Draco V1→V3, lấy & cày 500 Mastery Kiếm + Súng Rồng, kéo Tim Leviathan về Hydra & Up Full 5 Gear Draco V4.",
          description: buildBoostingDescription({
            summary: "Combo VIP Draco V1 → V4 Full Gear + Vũ khí Rồng 500M + Kéo Tim Hydra",
            highlights: [
              "Bao gồm **Draco V1→V3**, **Kiếm & Súng Rồng đạt 500 Mastery**, **Kéo Tim Leviathan về Hydra** và **Draco V4 Full 5 Gear**.",
            ],
            requirement:
              "Sea 3 · Đã có **Full 8 Đai Dojo** + **Rainbow Haki** + sẵn Fragment & Beli.",
            slaLabel: "24 – 72 giờ",
          }),
          slaHours: 72,
          slaLabel: "24 – 72 giờ",
          servicePrerequisite: "Sea 3 · Đã có Full 8 Đai + Rainbow Haki",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Trọn gói", value: "Draco V1→V4 + 2 Vũ khí 500M + Tim Hydra" },
            { label: "Thời gian", value: "24 – 72 giờ" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
      ],
    },

    // 6. LẤY & UP TỘC RACE V1 → V3 — 2 gói gọn
    {
      id: "bf_toc_race",
      variantGroup: "bf-toc-race",
      title: "Lấy & Up Tộc Race (V1 → V3)",
      shortTitle: "Tộc Race V1–V3",
      icon: "race_v4",
      thumbnailUrl: "/images/catalog/bf-toc-race-4.webp",
      galleryUrls: [
        "/images/catalog/bf-toc-race.webp",
        "/images/catalog/bf-toc-race-2.webp",
        "/images/catalog/bf-toc-race-3.webp",
      ],
      summary:
        "2 gói gộp trọn V1→V3 trước khi lên V4: Tộc Thường (Người / Thỏ / Cá / Thiên Thần · 50K) & Tộc Đặc Biệt (Cyborg / Quỷ · 105K).",
      accentTone: "sky",
      sortOrderBase: 950,
      packages: [
        {
          slug: "bf-toc-thuong-v1-v3",
          name: "Tộc Race V1–V3 · Up Trọn V1 → V3 Tộc Thường (Người / Thỏ / Cá / Thiên Thần)",
          variantLabel: "Tộc Thường V1→V3 (50K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 50_000,
          badgeText: "V1 → V3",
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
            { label: "Tộc thường", value: "Người · Thỏ · Cá · Thiên Thần (50K)" },
            { label: "Tộc đặc biệt", value: "Cyborg · Quỷ V1→V3 (105K)" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-dac-biet-v1-v3",
          name: "Tộc Race V1–V3 · Lấy & Up Trọn V1 → V3 Tộc Đặc Biệt (Cyborg / Quỷ)",
          variantLabel: "Cyborg / Quỷ V1→V3 (105K)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 105_000,
          badgeText: "CYBORG / QUỶ",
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
      ],
    },

    // 7. ĐAI DOJO, VŨ KHÍ RỒNG & DRACO V1–V3 (UPDATE RỒNG) — 10 gói
    {
      id: "bf_draco_dojo",
      variantGroup: "bf-draco-dojo",
      title: "Đai Dojo, Vũ Khí Rồng & Draco V1–V3",
      shortTitle: "Dojo & Draco V1–V3",
      icon: "draco",
      thumbnailUrl: "/images/catalog/bf-toc-draco-boss.webp",
      galleryUrls: [
        "/images/catalog/bf-toc-draco-boss-2.webp",
        "/images/catalog/bf-toc-draco-boss-3.webp",
        "/images/catalog/bf-toc-draco-boss-4.webp",
      ],
      summary:
        "10 gói chuẩn bị nhánh Update Rồng: Full 8 Đai Dojo (120K), Đai Đen (35K), Draco V1/V2/V3 lẻ hoặc gộp V1→V3 (75K), Kiếm/Súng Rồng (55K/65K/Combo 115K) & Trứng Rồng (35K).",
      accentTone: "rose",
      sortOrderBase: 1000,
      packages: [
        {
          slug: "bf-lay-full-8-dai-dojo",
          name: "Đai Dojo & Rồng · Full 8 Đai Dojo (Trắng → Đen)",
          variantLabel: "Full 8 Đai Dojo (120K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 120_000,
          badgeText: "10 GÓI DOJO",
          isFeatured: true,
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
            { label: "Dojo & Vũ khí", value: "8 Đai (120K) · Kiếm/Súng Rồng (115K)" },
            { label: "Draco V1–V3", value: "Gộp V1→V3 (75K) · Trứng Rồng (35K)" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-draco-v1-v3-gop",
          name: "Đai Dojo & Rồng · Gộp Tộc Draco V1 → V3 (Đủ 8 Đai + Rainbow Haki)",
          variantLabel: "Gộp Draco V1→V3 (75K)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 75_000,
          originalPrice: 110_000,
          badgeText: "TIẾT KIỆM 35K",
          shortDescription:
            "Gói gộp mở khóa Draco V1 và up liền mạch V2 → V3 chỉ 75K (tiết kiệm 35K so với làm lẻ 40K+40K+30K).",
          description: buildBoostingDescription({
            summary: "Trọn gói mở khóa Draco V1 & nâng cấp thẳng lên Draco V3",
            highlights: [
              "Săn **Prehistoric Island** lấy Dragon Egg mở **V1**, tìm 5 Fire Flowers lên **V2** và hạ Terrorshark lên **V3**.",
            ],
            requirement:
              "Sea 3 · Đã có **Full 8 Đai Dojo**, **Rainbow Haki** và sẵn **4.000.000 Beli**.",
            slaLabel: "4 – 14 giờ",
          }),
          slaHours: 14,
          slaLabel: "4 – 14 giờ",
          servicePrerequisite: "Sea 3 · Đủ 8 Đai Dojo + Rainbow Haki + 4M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Phạm vi", value: "Draco V1 → V2 → V3 trọn gói" },
            { label: "Tiết kiệm", value: "35.000 ₫ so với làm lẻ" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-draco-v1",
          name: "Đai Dojo & Rồng · Lấy Tộc Draco V1",
          variantLabel: "Draco V1 (40K)",
          variantSortOrder: 2,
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
          name: "Đai Dojo & Rồng · Up Tộc Draco V2",
          variantLabel: "Draco V2 (40K)",
          variantSortOrder: 3,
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
          name: "Đai Dojo & Rồng · Up Tộc Draco V3",
          variantLabel: "Draco V3 (30K)",
          variantSortOrder: 4,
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
          slug: "bf-lay-kiem-rong-dragonheart",
          name: "Đai Dojo & Rồng · Lấy Kiếm Rồng (Dragonheart)",
          variantLabel: "Kiếm Rồng (55K)",
          variantSortOrder: 5,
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
          slug: "bf-lay-sung-rong-dragonstorm",
          name: "Đai Dojo & Rồng · Lấy Súng Rồng (Dragonstorm)",
          variantLabel: "Súng Rồng (65K)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 65_000,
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
          slug: "bf-combo-kiem-sung-rong",
          name: "Đai Dojo & Rồng · Combo Kiếm Rồng + Súng Rồng (Đủ 8 Đai)",
          variantLabel: "Combo Kiếm + Súng Rồng (115K)",
          variantSortOrder: 7,
          isPrimaryCard: false,
          price: 115_000,
          originalPrice: 120_000,
          shortDescription:
            "Farm đủ nguyên liệu Prehistoric Island và chế trọn cặp Kiếm Rồng (Dragonheart) + Súng Rồng (Dragonstorm).",
          description: buildBoostingDescription({
            summary: "Combo chế tạo trọn bộ Kiếm Rồng & Súng Rồng tại Đảo Hydra",
            highlights: [
              "Săn trọn **3 Dragon Eggs, 16 Dinosaur Bones, 45 Blaze Embers & Dragon Scales** chế đủ 2 vũ khí Rồng.",
            ],
            requirement: "Sea 3 · Đã có **Full 8 Đai Dojo**.",
            slaLabel: "6 – 20 giờ",
          }),
          slaHours: 20,
          slaLabel: "6 – 20 giờ",
          servicePrerequisite: "Sea 3 · Đã có Full 8 Đai Dojo",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Trọn bộ", value: "Dragonheart + Dragonstorm" },
            { label: "Thời gian", value: "6 – 20 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-dai-den-dojo",
          name: "Đai Dojo & Rồng · Lấy Đai Đen Dojo (Đã có 7 Đai)",
          variantLabel: "Đai Đen Dojo (35K)",
          variantSortOrder: 8,
          isPrimaryCard: false,
          price: 35_000,
          shortDescription:
            "Hoàn thành nhiệm vụ Đai Đen (Black Belt) cuối cùng cho tài khoản đã hoàn tất sẵn 7 đai trước đó.",
          description: buildBoostingDescription({
            summary: "Hoàn thành nhiệm vụ Đai Đen Dojo cuối cùng (Black Belt)",
            highlights: [
              "Hoàn tất nhiệm vụ Đai Đen mở khóa Dragon Tether & nhận Trứng Rồng tại Prehistoric Island.",
            ],
            requirement: "Sea 3 · Đã có sẵn **7 Đai Dojo (tới Đai Đỏ)**.",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Sea 3 · Đã có sẵn 7 Đai Dojo",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Mốc nâng", value: "Đai Đen Dojo (Đai thứ 8)" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-1-trung-rong",
          name: "Đai Dojo & Rồng · x1 Trứng Rồng (Dragon Egg · Đủ 8 Đai)",
          variantLabel: "x1 Trứng Rồng (35K)",
          variantSortOrder: 9,
          isPrimaryCard: false,
          price: 35_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 33_000 }],
          shortDescription:
            "Săn Prehistoric Island bảo vệ di tích nhặt +1 Trứng Rồng (Dragon Egg) cho acc đã đủ 8 Đai Dojo.",
          description: buildBoostingDescription({
            summary: "Săn Prehistoric Island lấy +1 Trứng Rồng (Dragon Egg)",
            highlights: [
              "Dùng để mở khóa Draco V1 hoặc chế tạo Kiếm Rồng / Súng Rồng (mua **x2 còn 33K/quả**).",
            ],
            requirement: "Sea 3 · Đã đạt **Đai Đen Dojo (Full 8 Đai)**.",
            slaLabel: "2 – 8 giờ",
          }),
          slaHours: 8,
          slaLabel: "2 – 8 giờ",
          servicePrerequisite: "Sea 3 · Đã có Full 8 Đai Dojo",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Mua nhiều", value: "x2+: 33K/quả" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
      ],
    },

    // 7. CÀY BOUNTY BLOX FRUITS — 5 gói mới
    {
      id: "bf_bounty",
      variantGroup: "bf-bounty",
      title: "Cày Bounty / Honor Blox Fruits (1M – 30M)",
      shortTitle: "Cày Bounty",
      icon: "bounty",
      thumbnailUrl: "/images/catalog/bf-bounty.webp",
      galleryUrls: [
        "/images/catalog/bf-bounty-2.webp",
        "/images/catalog/bf-bounty-3.webp",
        "/images/catalog/bf-bounty-4.webp",
      ],
      summary:
        "5 mốc săn Bounty / Honor tăng lực chiến PvP: 1M (45K), 5M (190K), 10M (385K), 20M (765K) & Max 30M Bounty (990K).",
      accentTone: "amber",
      sortOrderBase: 1100,
      packages: [
        {
          slug: "bf-bounty-1m",
          name: "Cày Bounty Blox Fruits · +1M Bounty / Honor",
          variantLabel: "1M Bounty (45K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 45_000,
          badgeText: "5 MỐC BOUNTY",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 42_500 }],
          shortDescription:
            "Cày tăng thêm +1.000.000 Bounty (Hải Tặc) hoặc Honor (Hải Quân) — nhận ảnh bàn giao đầy đủ.",
          description: buildBoostingDescription({
            summary: "Cày tăng thêm +1.000.000 Bounty / Honor",
            highlights: [
              "Cày an toàn tăng thêm **+1M Bounty/Honor**; ghi rõ phe **Pirate (Bounty)** hoặc **Marine (Honor)**.",
            ],
            requirement: "Đạt **Lv 2000+ (Sea 3)** · Có trái PvP ổn định.",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite: "Sea 3 (Lv 2000+) · Ghi rõ Pirate hay Marine",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "5 mốc", value: "1M (45K) → 30M (990K)" },
            { label: "Áp dụng", value: "Hải Tặc (Bounty) / Hải Quân (Honor)" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-bounty-5m",
          name: "Cày Bounty Blox Fruits · +5M Bounty / Honor",
          variantLabel: "5M Bounty (190K)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 190_000,
          originalPrice: 225_000,
          badgeText: "-16%",
          shortDescription:
            "Cày tăng thêm +5.000.000 Bounty / Honor — mở khóa triệu hồi Sea Beast (mốc 10M) & buff PvP rõ rệt.",
          description: buildBoostingDescription({
            summary: "Cày tăng thêm +5.000.000 Bounty / Honor (Tiết kiệm 35K)",
            highlights: [
              "Đẩy nhanh cột mốc Bounty lấy **Buff công thủ PvP** và danh hiệu cao cấp.",
            ],
            requirement: "Sea 3 (Lv 2400+ khuyến nghị).",
            slaLabel: "12 – 36 giờ",
          }),
          slaHours: 36,
          slaLabel: "12 – 36 giờ",
          servicePrerequisite: "Sea 3 (Lv 2400+) · Ghi rõ phe Pirate / Marine",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Mốc tăng", value: "+5.000.000 Bounty / Honor" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-bounty-10m",
          name: "Cày Bounty Blox Fruits · +10M Bounty / Honor",
          variantLabel: "10M Bounty (385K)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 385_000,
          shortDescription:
            "Cày tăng thêm +10.000.000 Bounty / Honor — mở kỹ năng gọi Sea Beast đồng minh & danh hiệu Warlord of the Sea.",
          description: buildBoostingDescription({
            summary: "Cày tăng thêm +10.000.000 Bounty / Honor",
            highlights: [
              "Mở khóa kỹ năng **Triệu hồi Sea Beast** khi chạm mốc 10M và buff sát thương/phòng thủ mạnh.",
            ],
            requirement: "Sea 3 · Đã đạt Max Level hoặc Lv 2500+.",
            slaLabel: "24 – 72 giờ",
          }),
          slaHours: 72,
          slaLabel: "24 – 72 giờ",
          servicePrerequisite: "Sea 3 (Lv 2500+) · Ghi rõ phe Pirate / Marine",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Mốc tăng", value: "+10.000.000 Bounty / Honor" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-bounty-20m",
          name: "Cày Bounty Blox Fruits · +20M Bounty / Honor",
          variantLabel: "20M Bounty (765K)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 765_000,
          shortDescription:
            "Cày tăng thêm +20.000.000 Bounty / Honor — đạt danh hiệu Emperor of the Sea / Fleet Admiral.",
          description: buildBoostingDescription({
            summary: "Cày tăng thêm +20.000.000 Bounty / Honor",
            highlights: [
              "Chinh phục danh hiệu **Emperor of the Sea** và buff PvP vượt trội.",
            ],
            requirement: "Sea 3 · Max Level · Trang bị PvP cơ bản.",
            slaLabel: "3 – 6 ngày",
          }),
          slaHours: 120,
          slaLabel: "3 – 6 ngày",
          servicePrerequisite: "Sea 3 · Max Level · Ghi rõ phe Pirate / Marine",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Mốc tăng", value: "+20.000.000 Bounty / Honor" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-bounty-30m",
          name: "Cày Bounty Blox Fruits · Full 30M Bounty / Honor (Max)",
          variantLabel: "Full 30M Bounty (990K)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 990_000,
          badgeText: "MAX 30M",
          shortDescription:
            "Cày chạm trần tối đa 30.000.000 Bounty / Honor — mở khóa danh hiệu Pirate King / Grand Admiral & Buff PvP cực đại.",
          description: buildBoostingDescription({
            summary: "Đẩy chạm mốc tối đa 30.000.000 Bounty / Honor",
            highlights: [
              "Mốc tối đa trong Blox Fruits với **Buff công +22.5% / thủ +24.5%** trong giao tranh PvP.",
            ],
            requirement: "Sea 3 · Max Level · Có trang bị PvP.",
            slaLabel: "4 – 8 ngày",
          }),
          slaHours: 168,
          slaLabel: "4 – 8 ngày",
          servicePrerequisite: "Sea 3 · Max Level · Ghi rõ phe Pirate / Marine",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Mốc tối đa", value: "30.000.000 Bounty / Honor" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
      ],
    },

    // 8. QUEST UPDATE 26/27 & BOSS MỚI — 6 gói mới
    {
      id: "bf_update_quests",
      variantGroup: "bf-update-quests",
      title: "Quest Update 26/27 & Boss Tyrant",
      shortTitle: "Quest Update 26/27",
      icon: "update_quests",
      thumbnailUrl: "/images/catalog/bf-update-quests.webp",
      galleryUrls: [
        "/images/catalog/bf-update-quests-2.webp",
        "/images/catalog/bf-update-quests-3.webp",
        "/images/catalog/bf-update-quests-4.webp",
      ],
      summary:
        "6 gói bắt trend Update 26 & 27 mới nhất: Full NV Trái Eagle, Gravity, Lightning, Pain, Control (đồng giá 75K) & Đánh Boss Tyrant of the Skies (30K).",
      accentTone: "indigo",
      sortOrderBase: 1200,
      packages: [
        {
          slug: "bf-quest-control-u27",
          name: "Quest Update 26/27 · Full Nhiệm Vụ Trái Control (>500M)",
          variantLabel: "NV Trái Control (75K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 75_000,
          badgeText: "UPDATE 27",
          isFeatured: true,
          shortDescription:
            "Hoàn thành trọn bộ chuỗi nhiệm vụ nâng cấp Trái Control Rework (Update 27) tại Admin Panel.",
          description: buildBoostingDescription({
            summary: "Full chuỗi nhiệm vụ nâng cấp Trái Control Rework (Update 27)",
            highlights: [
              "Mở khóa trọn bộ cường hóa kỹ năng bản **Control Rework** mới nhất.",
            ],
            requirement:
              "Sea 3 · Đang ăn sẵn **Trái Control đạt >500 Mastery** (hoặc có Perm Control).",
            slaLabel: "4 – 14 giờ",
          }),
          slaHours: 14,
          slaLabel: "4 – 14 giờ",
          servicePrerequisite: "Sea 3 · Đang ăn Trái Control >500 Mastery",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "5 Trái Update", value: "Control · Eagle · Gravity · Lightning · Pain" },
            { label: "Boss mới", value: "Tyrant of the Skies (30K)" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-quest-eagle-u26",
          name: "Quest Update 26/27 · Full Nhiệm Vụ Trái Eagle (>500M)",
          variantLabel: "NV Trái Eagle (75K)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 75_000,
          shortDescription:
            "Hoàn thành trọn bộ chuỗi nhiệm vụ nâng cấp Trái Eagle (Update 26) tại Admin Panel.",
          description: buildBoostingDescription({
            summary: "Full chuỗi nhiệm vụ nâng cấp Trái Eagle (Update 26)",
            highlights: [
              "Mở khóa trọn bộ cường hóa chiêu thức cho **Trái Eagle**.",
            ],
            requirement: "Sea 3 · Đang ăn sẵn **Trái Eagle đạt >500 Mastery**.",
            slaLabel: "4 – 14 giờ",
          }),
          slaHours: 14,
          slaLabel: "4 – 14 giờ",
          servicePrerequisite: "Sea 3 · Đang ăn Trái Eagle >500 Mastery",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Cập nhật", value: "Update 26 · Admin Panel" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-quest-gravity-u26",
          name: "Quest Update 26/27 · Full Nhiệm Vụ Trái Gravity (>500M)",
          variantLabel: "NV Trái Gravity (75K)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 75_000,
          shortDescription:
            "Hoàn thành trọn bộ chuỗi nhiệm vụ nâng cấp Trái Gravity Rework (Update 26) tại Admin Panel.",
          description: buildBoostingDescription({
            summary: "Full chuỗi nhiệm vụ nâng cấp Trái Gravity Rework (Update 26)",
            highlights: [
              "Mở khóa trọn bộ hiệu ứng thiên thạch & trọng lực nâng cao của **Gravity**.",
            ],
            requirement: "Sea 3 · Đang ăn sẵn **Trái Gravity đạt >500 Mastery**.",
            slaLabel: "4 – 14 giờ",
          }),
          slaHours: 14,
          slaLabel: "4 – 14 giờ",
          servicePrerequisite: "Sea 3 · Đang ăn Trái Gravity >500 Mastery",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Cập nhật", value: "Update 26 · Admin Panel" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-quest-lightning-u26",
          name: "Quest Update 26/27 · Full Nhiệm Vụ Trái Lightning (>500M)",
          variantLabel: "NV Trái Lightning (75K)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 75_000,
          shortDescription:
            "Hoàn thành trọn bộ chuỗi nhiệm vụ nâng cấp Trái Lightning / Rumble (Update 26) tại Admin Panel.",
          description: buildBoostingDescription({
            summary: "Full chuỗi nhiệm vụ nâng cấp Trái Lightning / Rumble",
            highlights: [
              "Mở khóa trọn bộ nâng cấp kỹ năng **Lightning / Rumble** bản mới.",
            ],
            requirement: "Sea 3 · Đang ăn sẵn **Trái Lightning đạt >500 Mastery**.",
            slaLabel: "4 – 14 giờ",
          }),
          slaHours: 14,
          slaLabel: "4 – 14 giờ",
          servicePrerequisite: "Sea 3 · Đang ăn Trái Lightning >500 Mastery",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Cập nhật", value: "Update 26 · Admin Panel" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-quest-pain-u26",
          name: "Quest Update 26/27 · Full Nhiệm Vụ Trái Pain (>500M)",
          variantLabel: "NV Trái Pain (75K)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 75_000,
          shortDescription:
            "Hoàn thành trọn bộ chuỗi nhiệm vụ nâng cấp Trái Pain Rework (Update 26) tại Admin Panel.",
          description: buildBoostingDescription({
            summary: "Full chuỗi nhiệm vụ nâng cấp Trái Pain Rework",
            highlights: [
              "Mở khóa trọn bộ nâng cấp chiêu thức **Pain** tại Admin Panel.",
            ],
            requirement: "Sea 3 · Đang ăn sẵn **Trái Pain đạt >500 Mastery**.",
            slaLabel: "4 – 14 giờ",
          }),
          slaHours: 14,
          slaLabel: "4 – 14 giờ",
          servicePrerequisite: "Sea 3 · Đang ăn Trái Pain >500 Mastery",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Cập nhật", value: "Update 26 · Admin Panel" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-boss-tyrant-of-the-skies",
          name: "Quest Update 26/27 · Đánh Boss Tyrant of the Skies",
          variantLabel: "Boss Tyrant Skies (30K)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 30_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 3, unit_price: 28_000 }],
          shortDescription:
            "Kích hoạt 4 tượng chim ưng tại Tiki Outpost, triệu hồi & hạ Boss Tyrant of the Skies nhận Moonstone & Fire Feathers.",
          description: buildBoostingDescription({
            summary: "Triệu hồi & hạ Boss Raid Tyrant of the Skies (Tiki Outpost)",
            highlights: [
              "Hạ Boss nhận **Nguyệt Thạch (Moonstone)**, Fire Feathers, Fragment & danh hiệu *Liberator of the Sky*.",
            ],
            requirement: "Đã mở Sea 3 (Lv 2000+ khuyến nghị).",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite: "Đã mở Sea 3 (Lv 2000+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Boss Raid", value: "Tyrant of the Skies (Tiki)" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
      ],
    },

    // 9. HAKI & ĐIỂM NÉ (KEN / OBSERVATION) — 6 gói mới
    {
      id: "bf_haki_ken",
      variantGroup: "bf-haki-ken",
      title: "Haki Màu Hiếm & Điểm Né (Ken V2)",
      shortTitle: "Haki & Điểm Né",
      icon: "haki_ken",
      thumbnailUrl: "/images/catalog/bf-haki-ken.webp",
      galleryUrls: [
        "/images/catalog/bf-haki-ken-2.webp",
        "/images/catalog/bf-haki-ken-3.webp",
        "/images/catalog/bf-haki-ken-4.webp",
      ],
      summary:
        "6 gói Haki & Quan Sát: x1 Haki Legend (30K), Haki Dragon (50K), Haki Rainbow (60K), 5.000 Điểm Né (50K), Quan Sát V2 (15K) & Combo 5.000 Né + Quan Sát V2 (60K).",
      accentTone: "sky",
      sortOrderBase: 1300,
      packages: [
        {
          slug: "bf-combo-5000-ne-ken-v2",
          name: "Haki & Điểm Né · Combo 5.000 Điểm Né + Quan Sát V2",
          variantLabel: "Combo 5K Né + Ken V2 (60K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 60_000,
          originalPrice: 65_000,
          badgeText: "6 GÓI HAKI",
          shortDescription:
            "Cày đủ 5.000 điểm né (Ken EXP) + làm chuỗi Hungry Man mở Quan Sát V2 (nhìn đồ & năng lượng đối thủ).",
          description: buildBoostingDescription({
            summary: "Combo cày đủ 5.000 Điểm Né + Mở khóa Quan Sát V2 (Instinct V2)",
            highlights: [
              "Cày trọn **5.000 Ken EXP**, làm nhiệm vụ Hungry Man & mở khóa **Observation V2** tại Floating Turtle.",
            ],
            requirement: "Sea 3 (Lv 1800+) · Đã có Quan Sát V1 & sẵn **5.000.000 Beli**.",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite: "Sea 3 (Lv 1800+) · Sẵn Ken V1 & 5M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Haki màu", value: "Legend 30K · Dragon 50K · Rainbow 60K" },
            { label: "Quan sát", value: "5K Né 50K · Ken V2 15K · Combo 60K" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-haki-legend",
          name: "Haki & Điểm Né · x1 Haki Legend (Snow White / Pure Red / Winter Sky)",
          variantLabel: "x1 Haki Legend (30K)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 30_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 3, unit_price: 28_000 }],
          shortDescription:
            "Canh NPC Barista Cousin săn & mua 1 màu Haki Legendary (Snow White, Pure Red hoặc Winter Sky) để triệu hồi Rip Indra.",
          description: buildBoostingDescription({
            summary: "Săn NPC Barista Cousin mua 1 màu Haki Legendary",
            highlights: [
              "Ghi rõ màu cần mua (**Snow White / Pure Red / Winter Sky**); mua đủ 3 màu còn **28K/màu**.",
            ],
            requirement: "Sea 2/3 · Sẵn **7.500 Fragments** mỗi màu.",
            slaLabel: "2 – 8 giờ",
          }),
          slaHours: 8,
          slaLabel: "2 – 8 giờ",
          servicePrerequisite: "Sea 2/3 · Sẵn 7.500 Fragments · Ghi rõ màu",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Phí game", value: "7.500 Fragments / màu" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-haki-dragon",
          name: "Haki & Điểm Né · Haki Dragon (Màu Haki Rồng)",
          variantLabel: "Haki Dragon (50K)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 50_000,
          shortDescription:
            "Hoàn thành điều kiện săn & mở khóa màu Haki Dragon đặc biệt nhánh Update Rồng.",
          description: buildBoostingDescription({
            summary: "Mở khóa màu Haki Dragon nhánh Update Rồng",
            highlights: [
              "Hoàn tất nhiệm vụ mở khóa màu Haki đặc biệt thuộc chuỗi nhiệm vụ Rồng.",
            ],
            requirement: "Đã mở Sea 3 (Lv 1500+).",
            slaLabel: "3 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "3 – 10 giờ",
          servicePrerequisite: "Đã mở Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Haki", value: "Màu Haki Dragon" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-haki-rainbow",
          name: "Haki & Điểm Né · Haki Rainbow (Haki Cầu Vồng · Horned Man)",
          variantLabel: "Haki Rainbow (60K)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 60_000,
          shortDescription:
            "Hoàn thành chuỗi săn 5 Boss của Horned Man tại Floating Turtle mở khóa Haki Cầu Vồng (điều kiện lên Draco V3).",
          description: buildBoostingDescription({
            summary: "Hoàn thành Horned Man Quest mở khóa Rainbow Haki",
            highlights: [
              "Hạ tuần tự **Stone, Island Empress, Kilo Admiral, Captain Elephant & Beautiful Pirate** mở **Rainbow Saviour**.",
            ],
            requirement: "Đã mở Sea 3 (**Lv 1950+**).",
            slaLabel: "3 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "3 – 10 giờ",
          servicePrerequisite: "Sea 3 (Lv 1950+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Phần thưởng", value: "Rainbow Saviour Haki" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-5000-diem-ne",
          name: "Haki & Điểm Né · Cày 5.000 Điểm Né (Ken EXP)",
          variantLabel: "5.000 Điểm Né (50K)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 50_000,
          shortDescription:
            "Cày max 5.000 điểm né Quan Sát (tăng tối đa 8 lượt né) đủ điều kiện mở Quan Sát V2.",
          description: buildBoostingDescription({
            summary: "Cày tối đa 5.000 Điểm Né Quan Sát (Instinct EXP)",
            highlights: [
              "Đạt đủ **5.000 điểm né** mở 8 lần né liên tiếp và mở khóa yêu cầu nhận Quest Quan Sát V2.",
            ],
            requirement: "Đã mua sẵn **Quan Sát V1 (Instinct)**.",
            slaLabel: "3 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "3 – 10 giờ",
          servicePrerequisite: "Đã có sẵn Quan Sát V1",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Mốc nâng", value: "5.000 Ken EXP (8 lần né)" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-quan-sat-v2",
          name: "Haki & Điểm Né · Up Quan Sát V2 (Observation V2 · Đã đủ 5K Né)",
          variantLabel: "Up Quan Sát V2 (15K)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 15_000,
          shortDescription:
            "Tìm đủ 3 trái (Chuối, Táo, Dứa) làm Quest Hungry Man mở khóa Quan Sát V2 cho acc đã đạt 5.000 điểm né.",
          description: buildBoostingDescription({
            summary: "Hoàn thành Hungry Man Quest mở khóa Quan Sát V2",
            highlights: [
              "Tìm đủ **Banana, Apple, Pineapple** ép bát trái cây giao Hungry Man và mua **Instinct V2**.",
            ],
            requirement:
              "Sea 3 (**Lv 1800+**) · Đã đủ **5.000 Điểm Né** + xong Citizen Quest + sẵn **5.000.000 Beli**.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite: "Sea 3 (Lv 1800+) · Đủ 5K Né & sẵn 5M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Phí game", value: "5.000.000 Beli" }],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
      ],
    },

    // 10. RANDOM ACC BLOX FRUITS (3 THẺ RIÊNG: MINI 9K · PRO 29K · ULTRA 49K · GIAO TỰ ĐỘNG 24/7) — 3 sản phẩm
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
      sortOrderBase: 1400,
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

    // 11. NẠP ROBUX 120H CHƯA QUA THUẾ (100–500R$ RATE 22K · 1K–2K RATE 21K · 5K–10K RATE 20K) — 7 gói
    {
      id: "bf_robux_120h",
      variantGroup: "bf-robux-120h",
      title: "Nạp Robux 120h Chưa Qua Thuế (22K → 20K)",
      shortTitle: "Robux 120h",
      icon: "robux",
      thumbnailUrl: "/images/catalog/bf-robux-120h.webp",
      galleryUrls: [
        "/images/catalog/bf-robux-120h-2.webp",
        "/images/catalog/bf-robux-120h-3.webp",
        "/images/catalog/bf-robux-120h-4.webp",
      ],
      summary:
        "Robux 120h CHƯA QUA THUẾ (tạo GP đúng số Robux mua, nhận thực 70% sau thuế Roblox, không hỏi MK): 100R$ (22K) · 200R$ (44K) · 500R$ (110K) · 1K–2K rate 21K · 5K–10K rate 20K.",
      accentTone: "emerald",
      sortOrderBase: 100,
      packages: [
        {
          slug: "bf-robux-120h-100",
          name: "Robux 120h (Chưa thuế) · 100 Robux",
          variantLabel: "100 Robux (22K · Nhận 70R$)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 22_000,
          badgeText: "22K→20K CHƯA THUẾ",
          isFeatured: true,
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 10, unit_price: 21_000 },
            { min_qty: 50, unit_price: 20_000 },
          ],
          shortDescription:
            "100 Robux chưa qua thuế (tạo GP 100 R$ → nhận thực 70 R$ sau 120h) — 22K. Mua x10 còn 21K · x50 còn 20K/100R$.",
          description: buildRobux120hDescription({
            robuxGross: 100,
            robuxNet: 70,
            rateLabel: "Rate 22K / 100R$ chưa thuế",
            extraNote:
              "Mua nhiều giảm tự động: **x10 (1.000R$) còn 21K/100R$** · **x50 (5.000R$) còn 20K/100R$**.",
          }),
          slaHours: 2,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite:
            "Tạo sẵn Gamepass giá 100 Robux (chưa qua thuế · nhận thực 70 R$) · Không cần MK",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Bảng rate", value: "22K (100–500R$) · 21K (1K–2K) · 20K (5K+)" },
            { label: "Hình thức", value: "Chưa qua thuế (nhận 70%) · Không cần MK" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-200",
          name: "Robux 120h (Chưa thuế) · 200 Robux",
          variantLabel: "200 Robux (44K · Nhận 140R$)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 44_000,
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 5, unit_price: 42_000 },
            { min_qty: 25, unit_price: 40_000 },
          ],
          shortDescription:
            "200 Robux chưa qua thuế (tạo GP 200 R$ → nhận thực 140 R$ sau 120h) — 44K. Mua x5 còn 42K · x25 còn 40K/gói.",
          description: buildRobux120hDescription({
            robuxGross: 200,
            robuxNet: 140,
            rateLabel: "Rate 22K / 100R$ chưa thuế",
            extraNote:
              "Mua **x5 (1.000R$)** giảm còn **42K/gói (21K/100R$)** · **x25 (5.000R$)** còn **40K/gói (20K/100R$)**.",
          }),
          slaHours: 2,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass 200 Robux (nhận thực 140 R$) · Không cần MK",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Giá Gamepass", value: "200 Robux (Chưa thuế)" },
            { label: "Thực nhận", value: "140 Robux sau 120h (-30% thuế Roblox)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-500",
          name: "Robux 120h (Chưa thuế) · 500 Robux (Rate 22K)",
          variantLabel: "500 Robux (110K · Nhận 350R$)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 110_000,
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 105_000 },
            { min_qty: 10, unit_price: 100_000 },
          ],
          shortDescription:
            "500 Robux chưa qua thuế (tạo GP 500 R$ → nhận thực 350 R$ sau 120h) — 110K (Rate 22K/100R$). Mua x2 còn 210K · x10 còn 1.000K.",
          description: buildRobux120hDescription({
            robuxGross: 500,
            robuxNet: 350,
            rateLabel: "Rate 22K / 100R$ chưa thuế",
            extraNote:
              "Mua **x2 (1.000R$)** giảm còn **105K/gói (21K/100R$)** · **x10 (5.000R$)** còn **100K/gói (20K/100R$)**.",
          }),
          slaHours: 2,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass 500 Robux (nhận thực 350 R$) · Không cần MK",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Giá Gamepass", value: "500 Robux (Rate 22K/100R$)" },
            { label: "Thực nhận", value: "350 Robux sau 120h (-30% thuế Roblox)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-1000",
          name: "Robux 120h (Chưa thuế) · 1.000 Robux (Rate 21K · -5%)",
          variantLabel: "1.000 Robux (210K · Nhận 700R$)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 210_000,
          originalPrice: 220_000,
          badgeText: "21K · -5%",
          isFeatured: true,
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 5, unit_price: 200_000 }],
          shortDescription:
            "1.000 Robux chưa qua thuế (tạo GP 1.000 R$ → nhận thực 700 R$ sau 120h) — 210K (rate 21K/100R$, tiết kiệm 10K). Mua x5 còn 200K/gói.",
          description: buildRobux120hDescription({
            robuxGross: 1_000,
            robuxNet: 700,
            rateLabel: "Rate ưu đãi 21K / 100R$ chưa thuế (-5%)",
            extraNote:
              "Tiết kiệm **10.000 ₫** so với rate 22K; mua **x5 (5.000R$)** giảm tiếp còn **200K/gói (rate 20K/100R$)**.",
          }),
          slaHours: 2,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass 1.000 Robux (nhận thực 700 R$) · Không cần MK",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Giá Gamepass", value: "1.000 Robux (Rate 21K/100R$)" },
            { label: "Thực nhận", value: "700 Robux sau 120h (-30% thuế Roblox)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-2000",
          name: "Robux 120h (Chưa thuế) · 2.000 Robux (Rate 21K · -5%)",
          variantLabel: "2.000 Robux (420K · Nhận 1.400R$)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 420_000,
          originalPrice: 440_000,
          badgeText: "21K · -5%",
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 3, unit_price: 400_000 }],
          shortDescription:
            "2.000 Robux chưa qua thuế (tạo GP 2.000 R$ → nhận thực 1.400 R$ sau 120h) — 420K (rate 21K/100R$, tiết kiệm 20K). Mua x3 còn 400K/gói.",
          description: buildRobux120hDescription({
            robuxGross: 2_000,
            robuxNet: 1_400,
            rateLabel: "Rate ưu đãi 21K / 100R$ chưa thuế (-5%)",
            extraNote:
              "Tiết kiệm **20.000 ₫** so với rate 22K; mua **x3 (6.000R$)** giảm tiếp còn **400K/gói (rate 20K/100R$)**.",
          }),
          slaHours: 3,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass 2.000 Robux (nhận thực 1.400 R$) · Không cần MK",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Giá Gamepass", value: "2.000 Robux (Rate 21K/100R$)" },
            { label: "Thực nhận", value: "1.400 Robux sau 120h (-30% thuế Roblox)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-5000",
          name: "Robux 120h (Chưa thuế) · 5.000 Robux (Rate 20K · -9%)",
          variantLabel: "5.000 Robux (1.000K · Nhận 3.500R$)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 1_000_000,
          originalPrice: 1_100_000,
          badgeText: "20K · -9%",
          gameServiceType: "item",
          allowMultiQuantity: true,
          shortDescription:
            "5.000 Robux chưa qua thuế (tạo GP 5.000 R$ → nhận thực 3.500 R$ sau 120h) — 1.000K (rate tốt nhất 20K/100R$, tiết kiệm 100K).",
          description: buildRobux120hDescription({
            robuxGross: 5_000,
            robuxNet: 3_500,
            rateLabel: "Rate gói lớn 20K / 100R$ chưa thuế (-9%)",
            extraNote: "Tiết kiệm **100.000 ₫** so với rate 22K/100R$.",
          }),
          slaHours: 4,
          slaLabel: "30 phút – 3 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass 5.000 Robux (nhận thực 3.500 R$) · Không cần MK",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Giá Gamepass", value: "5.000 Robux (Rate 20K/100R$)" },
            { label: "Thực nhận", value: "3.500 Robux sau 120h (-30% thuế Roblox)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-10000",
          name: "Robux 120h (Chưa thuế) · 10.000 Robux (Rate 20K · -9%)",
          variantLabel: "10.000 Robux (2.000K · Nhận 7.000R$)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 2_000_000,
          originalPrice: 2_200_000,
          badgeText: "20K · -9%",
          gameServiceType: "item",
          allowMultiQuantity: true,
          shortDescription:
            "10.000 Robux chưa qua thuế (tạo GP 10.000 R$ → nhận thực 7.000 R$ sau 120h) — 2.000K (rate 20K/100R$, tiết kiệm 200K).",
          description: buildRobux120hDescription({
            robuxGross: 10_000,
            robuxNet: 7_000,
            rateLabel: "Rate gói lớn 20K / 100R$ chưa thuế (-9%)",
            extraNote: "Tiết kiệm **200.000 ₫** so với rate 22K/100R$.",
          }),
          slaHours: 4,
          slaLabel: "30 phút – 4 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass 10.000 Robux (nhận thực 7.000 R$) · Không cần MK",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Giá Gamepass", value: "10.000 Robux (Rate 20K/100R$)" },
            { label: "Thực nhận", value: "7.000 Robux sau 120h (-30% thuế Roblox)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
      ],
    },

    // 12. GAMEPASS, VẬT PHẨM ROBUX GIFTABLE & GÓI UPDATE 2026 (ĐỒNG GIÁ 22K/100R$ · TRÒN 5/0 · KHÔNG THUẾ) — 18 gói
    {
      id: "bf_gamepass",
      variantGroup: "bf-gamepass",
      title: "Gamepass, Scrolls & Gói Update (Gift)",
      shortTitle: "Gamepass & Gói Gift",
      icon: "gamepass",
      thumbnailUrl: "/images/catalog/bf-gamepass.webp",
      galleryUrls: [
        "/images/catalog/bf-gamepass-2.webp",
        "/images/catalog/bf-gamepass-3.webp",
        "/images/catalog/bf-gamepass-4.webp",
      ],
      summary:
        "18 món 100% Gift trực tiếp qua Username (đồng giá 22K/100R$ tròn 5/0 · không bị thuế 30% · nhận ngay): 7 Gamepass, 5 gói Scrolls & 2x EXP, 3 Gói Bundle Update 2026 & 3 Hộp Quay Sắc Màu.",
      accentTone: "emerald",
      sortOrderBase: 200,
      packages: [
        {
          slug: "bf-gp-dark-blade-yoru",
          name: "Gamepass Blox Fruits · Dark Blade (Kiếm Yoru · 1.200 R$)",
          variantLabel: "GP Dark Blade (265K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: calcRobuxItemVnd(1_200),
          badgeText: "18 MÓN GIFT",
          isFeatured: true,
          gameServiceType: "item",
          shortDescription:
            "Gift Gamepass Dark Blade (Kiếm Yoru · 1.200 R$) qua Username — giá tròn 265K, không cần mật khẩu.",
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
            { label: "Đủ 18 món", value: "7 GP · Scrolls · 2x EXP · Update 2026" },
            { label: "Hình thức", value: "Gift Username · Không cần MK" },
          ],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-2x-mastery",
          name: "Gamepass Blox Fruits · 2x Mastery (450 R$)",
          variantLabel: "GP 2x Mastery (100K)",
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
            { label: "Giá game", value: "450 Robux (Rate 22K/100R$)" },
            { label: "Hiệu lực", value: "Vĩnh viễn" },
          ],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-2x-money",
          name: "Gamepass Blox Fruits · 2x Money (450 R$)",
          variantLabel: "GP 2x Money (100K)",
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
            { label: "Giá game", value: "450 Robux (Rate 22K/100R$)" },
            { label: "Hiệu lực", value: "Vĩnh viễn" },
          ],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-fruit-storage",
          name: "Gamepass Blox Fruits · +1 Fruit Storage (400 R$)",
          variantLabel: "GP +1 Storage (90K)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(400),
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 3, unit_price: 88_000 },
            { min_qty: 5, unit_price: 85_000 },
          ],
          shortDescription:
            "Gift +1 Fruit Storage (400 R$) tăng slot rương trái chỉ 90K. Mua từ x3 còn 88K, x5 còn 85K/slot.",
          description: buildGiftItemDescription({
            title: "Gamepass +1 Fruit Storage",
            robuxCost: 400,
            highlights: [
              "Tăng thêm **+1 sức chứa** cho mỗi loại Trái trong rương (mua nhiều: **x3 còn 88K**, **x5 còn 85K/slot**).",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [
            { label: "Giá game", value: "400 Robux (Rate 22K/100R$)" },
            { label: "Mua nhiều", value: "x3: 88K · x5: 85K/slot" },
          ],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-2x-boss-drops",
          name: "Gamepass Blox Fruits · 2x Boss Drops (350 R$)",
          variantLabel: "GP 2x Boss Drops (75K)",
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
          customSpecs: [{ label: "Giá game", value: "350 Robux (Rate 22K/100R$)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-fast-boats",
          name: "Gamepass Blox Fruits · Fast Boats (350 R$)",
          variantLabel: "GP Fast Boats (75K)",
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
          customSpecs: [{ label: "Giá game", value: "350 Robux (Rate 22K/100R$)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-fruit-notifier",
          name: "Gamepass Blox Fruits · Fruit Notifier (2.700 R$)",
          variantLabel: "GP Fruit Notifier (595K)",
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
          customSpecs: [{ label: "Giá game", value: "2.700 Robux (Rate 22K/100R$)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-item-legendary-scrolls-5x",
          name: "Vật Phẩm Robux · 5x Legendary Scrolls (800 R$)",
          variantLabel: "5x Legendary Scrolls (175K)",
          variantSortOrder: 7,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(800),
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 170_000 },
            { min_qty: 3, unit_price: 165_000 },
          ],
          shortDescription:
            "Gift gói 5x Legendary Scrolls (800 R$) ép phù phép Enchant vũ khí tại Sea 3. Mua nhiều còn 170K (x2) / 165K (x3).",
          description: buildGiftItemDescription({
            title: "5x Legendary Scrolls (Cuộn Phù Phép Huyền Thoại · Gói Robux Shop)",
            robuxCost: 800,
            highlights: [
              "Gói Robux Shop hỗ trợ **Gift trực tiếp qua Username**; dùng tại Dragon Talon Sage (Sea 3) roll Enchant hiếm.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Dùng tại Sea 3",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "800 Robux (Gift được)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-item-mythical-scrolls-3x",
          name: "Vật Phẩm Robux · 3x Mythical Scrolls (1.500 R$)",
          variantLabel: "3x Mythical Scrolls (330K)",
          variantSortOrder: 8,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(1_500),
          badgeText: "MYTHICAL",
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 320_000 },
            { min_qty: 3, unit_price: 310_000 },
          ],
          shortDescription:
            "Gift gói 3x Mythical Scrolls (1.500 R$) tỷ lệ cao ra Blessing / Curse cực mạnh cho Kiếm & Súng. Mua nhiều còn 320K (x2) / 310K (x3).",
          description: buildGiftItemDescription({
            title: "3x Mythical Scrolls (Cuộn Phù Phép Thần Thoại · Gói Robux Shop)",
            robuxCost: 1_500,
            highlights: [
              "Gói Robux Shop hỗ trợ **Gift trực tiếp qua Username** — tăng mạnh cơ hội ra **Blessing / Curse** tại Tiki Outpost.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Dùng tại Sea 3",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "1.500 Robux (Gift được)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-item-2x-exp-1h",
          name: "Vật Phẩm Robux · 2x EXP (1 Giờ · 99 R$)",
          variantLabel: "2x EXP 1 Giờ (20K)",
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
              "Hỗ trợ Gift trực tiếp hoặc Store in Inventory; nhân đôi kinh nghiệm trong **60 phút**.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "99 Robux (Gift được)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-item-2x-exp-6h",
          name: "Vật Phẩm Robux · 2x EXP (6 Giờ · 450 R$)",
          variantLabel: "2x EXP 6 Giờ (100K)",
          variantSortOrder: 10,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(450),
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 95_000 }],
          shortDescription:
            "Gift 2x EXP trong 6 giờ (450 R$) — tối ưu cho các phiên cày cấp liên tục. Mua x2 còn 95K/gói.",
          description: buildGiftItemDescription({
            title: "2x EXP · 6 Giờ",
            robuxCost: 450,
            highlights: [
              "Nhân đôi kinh nghiệm suốt **6 giờ** cày quái & nhiệm vụ (hỗ trợ Gift cất Rương để dùng dần).",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "450 Robux (Gift được)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-item-2x-exp-12h",
          name: "Vật Phẩm Robux · 2x EXP (12 Giờ · 850 R$)",
          variantLabel: "2x EXP 12 Giờ (185K)",
          variantSortOrder: 11,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(850),
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 178_000 }],
          shortDescription:
            "Gift 2x EXP trong 12 giờ (850 R$) — gói x2 kinh nghiệm dài nhất trong shop. Mua x2 còn 178K/gói.",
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
          customSpecs: [{ label: "Giá game", value: "850 Robux (Gift được)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-bundle-ultimate-2026",
          name: "Gói Update 2026 · Gói Tối Thượng 2026 (Ultimate Bundle · 9.999 R$)",
          variantLabel: "Gói Tối Thượng 2026 (2.200K)",
          variantSortOrder: 12,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(9_999),
          badgeText: "HOT 2026",
          isFeatured: true,
          gameServiceType: "item",
          shortDescription:
            "Gift trọn bộ Ultimate Bundle 2026 (9.999 R$) qua Username — đồng giá 22K/100R$ (2.200K, không hỏi mật khẩu).",
          description: buildGiftItemDescription({
            title: "Gói Tối Thượng 2026 (Ultimate Bundle)",
            robuxCost: 9_999,
            highlights: [
              "Gói Bundle giới hạn mùa Update 2026 kèm loạt Trái Vĩnh Viễn cao cấp & tài nguyên tặng thêm.",
            ],
          }),
          slaHours: 2,
          slaLabel: "15 – 60 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "9.999 Robux (Rate 22K/100R$)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-bundle-venom-2026",
          name: "Gói Update 2026 · Gói Độc (Venom Bundle · 4.999 R$)",
          variantLabel: "Gói Độc / Venom Bundle (1.100K)",
          variantSortOrder: 13,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(4_999),
          badgeText: "UPDATE",
          gameServiceType: "item",
          shortDescription:
            "Gift trọn bộ Gói Độc — Venom Bundle (4.999 R$) qua Username, giá tròn 1.100K (Rate 22K/100R$).",
          description: buildGiftItemDescription({
            title: "Gói Độc (Venom Bundle Update)",
            robuxCost: 4_999,
            highlights: [
              "Trọn bộ gói Update Venom Rework (Perm Venom + vật phẩm đi kèm theo gói game hiện hành).",
            ],
          }),
          slaHours: 2,
          slaLabel: "15 – 60 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "4.999 Robux (Rate 22K/100R$)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-bundle-elemental-2026",
          name: "Gói Update 2026 · Gói Nguyên Tố (Elemental Bundle · 2.999 R$)",
          variantLabel: "Gói Nguyên Tố (660K)",
          variantSortOrder: 14,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(2_999),
          gameServiceType: "item",
          shortDescription:
            "Gift trọn bộ Gói Nguyên Tố — Elemental Bundle (2.999 R$: Perm Flame, Ice, Dark, Light + Fragment).",
          description: buildGiftItemDescription({
            title: "Gói Nguyên Tố (Elemental Bundle)",
            robuxCost: 2_999,
            highlights: [
              "Gồm loạt **Perm Elemental** (Flame, Ice, Dark, Light) kèm **Fragment** tặng thêm trong game.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "2.999 Robux (Rate 22K/100R$)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-chromatic-box-x1",
          name: "Gói Update 2026 · Hộp Quay Thưởng Sắc Màu x1 Lượt (199 R$)",
          variantLabel: "Hộp Quay Sắc Màu x1 (45K)",
          variantSortOrder: 15,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(199),
          gameServiceType: "item",
          allowMultiQuantity: true,
          shortDescription:
            "Gift 1 lượt quay Hộp Thưởng Sắc Màu (Premium Chromatic Box · 199 R$) qua Username.",
          description: buildGiftItemDescription({
            title: "Hộp Quay Thưởng Sắc Màu x1 Lượt",
            robuxCost: 199,
            highlights: [
              "Mở quay thưởng vật phẩm & sắc màu hiếm ngay trong giao diện Shop game.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "199 Robux (Rate 22K)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-chromatic-box-x3",
          name: "Gói Update 2026 · Hộp Quay Thưởng Sắc Màu x3 Lượt (575 R$)",
          variantLabel: "Hộp Quay Sắc Màu x3 (125K)",
          variantSortOrder: 16,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(575),
          gameServiceType: "item",
          allowMultiQuantity: true,
          shortDescription:
            "Gift 3 lượt quay Hộp Thưởng Sắc Màu (575 R$) qua Username — giá tròn 125K.",
          description: buildGiftItemDescription({
            title: "Hộp Quay Thưởng Sắc Màu x3 Lượt",
            robuxCost: 575,
            highlights: [
              "Gói 3 lượt quay Hộp Sắc Màu tiết kiệm hơn so với mua từng lượt lẻ.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "575 Robux (Rate 22K)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-chromatic-box-x10",
          name: "Gói Update 2026 · Hộp Quay Thưởng Sắc Màu x10 Lượt (1.699 R$)",
          variantLabel: "Hộp Quay Sắc Màu x10 (375K)",
          variantSortOrder: 17,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(1_699),
          gameServiceType: "item",
          allowMultiQuantity: true,
          shortDescription:
            "Gift 10 lượt quay Hộp Thưởng Sắc Màu (1.699 R$) qua Username — giá tròn 375K.",
          description: buildGiftItemDescription({
            title: "Hộp Quay Thưởng Sắc Màu x10 Lượt",
            robuxCost: 1_699,
            highlights: [
              "Gói 10 lượt quay tối ưu nhất cho người chơi săn thưởng hiếm.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [{ label: "Giá game", value: "1.699 Robux (Rate 22K)" }],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
      ],
    },

    // 13. TRÁI ÁC QUỶ VĨNH VIỄN (35 TRÁI TỪ FLAME 550R$ → DRAGON 5.000R$ · BỎ SPIKE · ĐỒNG GIÁ 22K/100R$ TRÒN 5/0 · KHÔNG THUẾ) — 35 gói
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
        "Đủ 35 Trái Vĩnh Viễn mới nhất (từ Flame 120K → Dragon 1.100K, Perm Venom Rework 3.500R$ = 770K, đồng giá phẳng 22K/100R$ tròn 5/0 · Gift nhận ngay không thuế).",
      accentTone: "indigo",
      sortOrderBase: 300,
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
          badgeText: "35 TRÁI PERM",
          isFeatured: true,
          customSpecs: [
            { label: "35 Trái Perm", value: "Flame 120K → Dragon 1.100K" },
            { label: "Hình thức", value: "Gift nhận ngay · Đồng giá 22K/100R$" },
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
          vnLabel: "Nam Châm · Update mới",
          rarity: "Mythical",
          robuxCost: 3_500,
          roleSummary: "Trái Mythical mới nhất tích tụ kim loại & từ trường diện rộng",
          variantSortOrder: 3,
          isFeatured: true,
        }),
        createPermFruitPackage({
          slug: "bf-perm-venom",
          fruitLabel: "Venom",
          vnLabel: "Độc Dược · Rework",
          rarity: "Mythical",
          robuxCost: 3_500,
          roleSummary: "Bản Venom Rework 3.500 R$ hóa hình Rồng Độc sát thương độc diện rộng cực mạnh",
          variantSortOrder: 4,
          isFeatured: true,
        }),
        createPermFruitPackage({
          slug: "bf-perm-yeti",
          fruitLabel: "Yeti",
          vnLabel: "Người Tuyết",
          rarity: "Mythical",
          robuxCost: 3_000,
          roleSummary: "Hóa hình Yeti công thủ toàn diện, đi trên mặt nước khỏe săn biển",
          variantSortOrder: 5,
        }),
        createPermFruitPackage({
          slug: "bf-perm-leopard",
          fruitLabel: "Tiger / Leopard",
          vnLabel: "Hổ / Báo",
          rarity: "Mythical",
          robuxCost: 3_000,
          roleSummary: "Chuyên spam chiêu tốc độ cao trong PvP và săn Bounty",
          variantSortOrder: 6,
        }),
        createPermFruitPackage({
          slug: "bf-perm-spirit",
          fruitLabel: "Spirit",
          vnLabel: "Linh Hồn",
          rarity: "Mythical",
          robuxCost: 2_550,
          roleSummary: "Dồn sát thương băng/lửa diện rộng kèm tinh linh hồi máu & tăng tốc",
          variantSortOrder: 7,
        }),
        createPermFruitPackage({
          slug: "bf-perm-gas",
          fruitLabel: "Gas",
          vnLabel: "Khí Gas",
          rarity: "Mythical",
          robuxCost: 2_500,
          roleSummary: "Trái Elemental Mythical có dạng biến hình đánh tay mạnh",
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
      ],
    },

    // 14. TRÁI LƯU TRỮ TRONG RƯƠNG (21 TRÁI VẬT LÝ TỪ 20K ĐỔ LÊN · BỎ QUAKE / SPIDER / LOVE) — 21 gói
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
        "21 Trái Ác Quỷ vật lý lưu sẵn trong rương từ 20K – 550K (xếp theo giá Beli, độ hiếm & nhu cầu Trade): Dragon, Magnet, Kitsune, Venom Rework, Yeti, Tiger, Control, Gas, Dough, Spirit, Pain, Shadow...",
      accentTone: "amber",
      sortOrderBase: 400,
      packages: [
        createChestFruitPackage({
          slug: "bf-ruong-dragon",
          fruitLabel: "Dragon",
          vnLabel: "Rồng Đông / Tây",
          rarity: "Mythical",
          price: 550_000,
          beliValueLabel: "15.000.000 Beli",
          roleSummary: "Trái vật lý giá trị cao nhất Blox Fruits — ăn hoặc giữ Trade cực giá trị",
          variantSortOrder: 0,
          isPrimaryCard: true,
          badgeText: "21 TRÁI RƯƠNG",
          isFeatured: true,
          customSpecs: [
            { label: "21 Trái hot", value: "Từ 20K → Dragon 550K" },
            { label: "Giao hàng", value: "Trade Sea 2/3 · Không cần MK" },
          ],
        }),
        createChestFruitPackage({
          slug: "bf-ruong-magnet",
          fruitLabel: "Magnet",
          vnLabel: "Nam Châm · Update mới",
          rarity: "Mythical",
          price: 215_000,
          beliValueLabel: "6.000.000 Beli",
          roleSummary: "Trái Mythical mới nhất Update 30 (3.500 R$), độ hiếm và nhu cầu Trade cực cao",
          variantSortOrder: 1,
          isFeatured: true,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-kitsune",
          fruitLabel: "Kitsune",
          vnLabel: "Cáo Chín Đuôi",
          rarity: "Mythical",
          price: 165_000,
          beliValueLabel: "8.000.000 Beli",
          roleSummary: "Tốc độ chạy & spam combo top đầu, độ thanh khoản Trade rất cao",
          variantSortOrder: 2,
          isFeatured: true,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-venom",
          fruitLabel: "Venom",
          vnLabel: "Độc Dược · Rework",
          rarity: "Mythical",
          price: 135_000,
          beliValueLabel: "6.000.000 Beli",
          roleSummary: "Bản Venom Rework (6M Beli / 3.500 R$) sát thương độc diện rộng cực hot",
          variantSortOrder: 3,
          isFeatured: true,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-yeti",
          fruitLabel: "Yeti",
          vnLabel: "Người Tuyết",
          rarity: "Mythical",
          price: 105_000,
          beliValueLabel: "5.000.000 Beli",
          roleSummary: "Hóa hình Yeti công thủ toàn diện, đi trên mặt nước khỏe săn biển",
          variantSortOrder: 4,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-leopard",
          fruitLabel: "Tiger / Leopard",
          vnLabel: "Hổ / Báo",
          rarity: "Mythical",
          price: 105_000,
          beliValueLabel: "5.000.000 Beli",
          roleSummary: "Trái Beast PvP spam chiêu tốc độ cao, luôn giữ giá tốt khi Trade",
          variantSortOrder: 5,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-control",
          fruitLabel: "Control",
          vnLabel: "Kiểm Soát · Rework",
          rarity: "Mythical",
          price: 100_000,
          beliValueLabel: "9.000.000 Beli",
          roleSummary: "Trái Mythical giá trị NPC 9M Beli, dễ ghép Trade lấy trái cao cấp",
          variantSortOrder: 6,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-gas",
          fruitLabel: "Gas",
          vnLabel: "Khí Gas",
          rarity: "Mythical",
          price: 70_000,
          beliValueLabel: "3.200.000 Beli",
          roleSummary: "Trái Elemental Mythical có dạng biến hình đánh tay farm & săn biển mượt",
          variantSortOrder: 7,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-dough",
          fruitLabel: "Dough",
          vnLabel: "Mochi / Bột",
          rarity: "Mythical",
          price: 65_000,
          beliValueLabel: "2.800.000 Beli",
          roleSummary: "Top đầu combo PvP sau khi thức tỉnh đủ 6 chiêu Dough V2",
          variantSortOrder: 8,
          isFeatured: true,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-rumble",
          fruitLabel: "Rumble / Lightning",
          vnLabel: "Sấm Sét",
          rarity: "Legendary",
          price: 50_000,
          beliValueLabel: "2.100.000 Beli",
          roleSummary: "Khống chế choáng diện rộng cực ưa chuộng cho build Kiếm PvP",
          variantSortOrder: 9,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-trex",
          fruitLabel: "T-Rex",
          vnLabel: "Khủng Long",
          rarity: "Mythical",
          price: 45_000,
          beliValueLabel: "2.700.000 Beli",
          roleSummary: "Đánh thường M1 diện rộng + vết cắn đốt máu mạnh cả farm lẫn PvP",
          variantSortOrder: 10,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-spirit",
          fruitLabel: "Spirit",
          vnLabel: "Linh Hồn",
          rarity: "Mythical",
          price: 45_000,
          beliValueLabel: "3.400.000 Beli",
          roleSummary: "Dồn sát thương diện rộng mạnh kèm tinh linh hồi máu / tăng tốc",
          variantSortOrder: 11,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-buddha",
          fruitLabel: "Buddha",
          vnLabel: "Phật Tổ",
          rarity: "Legendary",
          price: 40_000,
          beliValueLabel: "1.200.000 Beli",
          roleSummary: "Trái farm Level, kéo Raid & săn Boss số 1 trong Blox Fruits",
          variantSortOrder: 12,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-portal",
          fruitLabel: "Portal",
          vnLabel: "Cổng Dịch Chuyển",
          rarity: "Legendary",
          price: 40_000,
          beliValueLabel: "1.900.000 Beli",
          roleSummary: "Dịch chuyển tức thời khắp đảo, cực hot với người chơi săn Bounty",
          variantSortOrder: 13,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-mammoth",
          fruitLabel: "Mammoth",
          vnLabel: "Voi Ma Mút",
          rarity: "Mythical",
          price: 40_000,
          beliValueLabel: "2.700.000 Beli",
          roleSummary: "Hóa hình Voi giảm sát thương nhận vào, đi săn Sea Beast bền bỉ",
          variantSortOrder: 14,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-gravity",
          fruitLabel: "Gravity",
          vnLabel: "Trọng Lực",
          rarity: "Mythical",
          price: 40_000,
          beliValueLabel: "2.500.000 Beli",
          roleSummary: "Trái Mythical thả thiên thạch diện rộng sau Rework, tiện ghép Trade",
          variantSortOrder: 15,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-pain",
          fruitLabel: "Pain",
          vnLabel: "Đau Đớn / Paw",
          rarity: "Legendary",
          price: 40_000,
          beliValueLabel: "2.300.000 Beli",
          roleSummary: "Trái Legendary cấu rỉa & combo tầm xa rất hot sau bản Update 26",
          variantSortOrder: 16,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-shadow",
          fruitLabel: "Shadow",
          vnLabel: "Bóng Tối",
          rarity: "Mythical",
          price: 35_000,
          beliValueLabel: "2.900.000 Beli",
          roleSummary: "Trái Mythical hút máu & khóa chiêu tầm gần, giá NPC 2.9M Beli tiện ghép Trade",
          variantSortOrder: 17,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-blizzard",
          fruitLabel: "Blizzard",
          vnLabel: "Bão Tuyết",
          rarity: "Legendary",
          price: 25_000,
          beliValueLabel: "2.400.000 Beli",
          roleSummary: "Logia bão tuyết diện rộng dễ farm quái, kéo Raid và săn Sea Beast",
          variantSortOrder: 18,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-phoenix",
          fruitLabel: "Phoenix",
          vnLabel: "Phượng Hoàng",
          rarity: "Legendary",
          price: 20_000,
          beliValueLabel: "1.800.000 Beli",
          roleSummary: "Trái Legendary hồi máu & bay lửa diện rộng sau thức tỉnh V2",
          variantSortOrder: 19,
        }),
        createChestFruitPackage({
          slug: "bf-ruong-sound",
          fruitLabel: "Sound",
          vnLabel: "Âm Thanh",
          rarity: "Legendary",
          price: 20_000,
          beliValueLabel: "1.700.000 Beli",
          roleSummary: "Tích nhịp Tempo buff tốc chạy & sát thương diện rộng, farm & PvP đều tốt",
          variantSortOrder: 20,
        }),
      ],
    },
  ] as const;

/**
 * Các slug cũ đã được bỏ (Combo, 5K Fragment, các gói Tộc lẻ đã gộp, Up 3 Gear V4,
 * các Trái Perm <550R$ gồm cả Spike, và 2 vật phẩm không Gift được Stat Refund / Race Reroll).
 */
export const RETIRED_BLOX_FRUITS_TEMPLATE_SLUGS: readonly string[] = [
  "bf-combo-tron-goi-70k",
  "bf-cay-5k-fragment",
  "bf-v4-full-gear-cyborg",
  "bf-v4-3-gear",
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
  // Các Trái Vĩnh Viễn nhỏ (bao gồm Spike đã bỏ theo yêu cầu v22)
  "bf-perm-rocket",
  "bf-perm-spin",
  "bf-perm-blade",
  "bf-perm-spring",
  "bf-perm-bomb",
  "bf-perm-smoke",
  "bf-perm-spike",
  // 2 vật phẩm Robux không hỗ trợ Gift trong Blox Fruits
  "bf-item-stat-refund",
  "bf-item-race-reroll",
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
  // Gói Update 2026 & Hộp Quay Sắc Màu (ảnh thật từ shop Blox Fruits)
  "bf-bundle-ultimate-2026": {
    thumbnailUrl: "/images/catalog/bf-item-ultimate-bundle.webp",
    galleryUrls: [
      "/images/catalog/bf-gamepass-2.webp",
      "/images/catalog/bf-perm-fruits.webp",
      "/images/catalog/bf-gamepass.webp",
    ],
  },
  "bf-bundle-venom-2026": {
    thumbnailUrl: "/images/catalog/bf-item-ultimate-bundle.webp",
    galleryUrls: [
      "/images/catalog/bf-acc-random.webp",
      "/images/catalog/bf-gamepass-2.webp",
      "/images/catalog/bf-perm-fruits-2.webp",
    ],
  },
  "bf-bundle-elemental-2026": {
    thumbnailUrl: "/images/catalog/bf-item-ultimate-bundle.webp",
    galleryUrls: [
      "/images/catalog/bf-perm-fruits-2.webp",
      "/images/catalog/bf-gamepass-2.webp",
      "/images/catalog/bf-gamepass-3.webp",
    ],
  },
  "bf-chromatic-box-x1": {
    thumbnailUrl: "/images/catalog/bf-item-chromatic-box.webp",
    galleryUrls: [
      "/images/catalog/bf-item-ultimate-bundle.webp",
      "/images/catalog/bf-gamepass-2.webp",
      "/images/catalog/bf-gamepass-3.webp",
    ],
  },
  "bf-chromatic-box-x3": {
    thumbnailUrl: "/images/catalog/bf-item-chromatic-box.webp",
    galleryUrls: [
      "/images/catalog/bf-item-ultimate-bundle.webp",
      "/images/catalog/bf-gamepass-2.webp",
      "/images/catalog/bf-gamepass-3.webp",
    ],
  },
  "bf-chromatic-box-x10": {
    thumbnailUrl: "/images/catalog/bf-item-chromatic-box.webp",
    galleryUrls: [
      "/images/catalog/bf-item-ultimate-bundle.webp",
      "/images/catalog/bf-gamepass-2.webp",
      "/images/catalog/bf-gamepass-3.webp",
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

import type {
  GameServiceType,
  ProductCustomSpecItem,
  ServiceFieldConfig,
  VolumeTierConfig,
} from "@/lib/supabase/types";

export const BLOX_FRUITS_CATEGORY_SLUG = "roblox-blox-fruits";
export const BLOX_FRUITS_CATALOG_VERSION = "2026-12-25-r8";
export const ROBUX_RATE_VND_PER_100 = 25_000;
export const ROBUX_RATE_VND_PER_UNIT = 250;

export function calcRobuxItemVnd(robuxCost: number): number {
  return Math.ceil((robuxCost * ROBUX_RATE_VND_PER_UNIT) / 1_000) * 1_000;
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
    shortDescription: `Perm ${opts.fruitLabel} (${opts.vnLabel} · ${robuxFmt}R$) — Gift trực tiếp qua Username, đổi trái vĩnh viễn mọi lúc.`,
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
    shortDescription: `Trái vật lý ${opts.fruitLabel} (${opts.vnLabel}) lưu sẵn trong rương — Trade trực tiếp Sea 2/3 qua Username, không cần mật khẩu.`,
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
 * 11 nhóm mẫu Blox Fruits (13 thẻ trên /store · 115 gói đầy đủ), chia chuẩn 3 mục dọc:
 * - Mục 1 · Robux, Gamepass & Trái (4 thẻ — PC 4×1 · Mobile 2×2):
 *   Robux 120h (7) · Gamepass & Vật Phẩm Robux (14) · Trái Ác Quỷ Vĩnh Viễn (13) · Trái Lưu Trữ Trong Rương (16)
 * - Mục 2 · Cày Thuê Chất Lượng (6 thẻ — PC 3×2 · Mobile 2×3):
 *   Level & NV Ẩn (5) · Beli & Fragment (7) · Mastery & Raid (6) · Vũ Khí/Võ/Boss (17) · Tộc Race V1–V4 (19) · Draco & Dojo (8)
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
      summary:
        "Đủ 5 mốc cày cấp chất lượng: Lv 1→700 (30K), 700→1500 (40K), 1500→Max 2800 (40K), trọn gói Lv 1→Max (85K) & Nhiệm vụ ẩn 2800→3000 (85K).",
      accentTone: "blue",
      sortOrderBase: 100,
      packages: [
        {
          slug: "bf-cay-level-1-max",
          name: "Cày Level Blox Fruits · Level 1 → Max (2800)",
          variantLabel: "Level 1 → Max (85K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 85_000,
          originalPrice: 110_000,
          badgeText: "5 GÓI",
          isFeatured: true,
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 80_000 },
            { min_qty: 3, unit_price: 78_000 },
          ],
          shortDescription:
            "Cày xuyên suốt Lv 1 → Max 2800 qua đủ 3 Sea, giữ nguyên kho đồ & tài nguyên. Đặt nhiều acc còn 80K (x2) / 78K (x3).",
          description: buildBoostingDescription({
            summary: "Cày cấp liền mạch từ Lv 1 lên mốc Max 2800 (Sea 1 → Sea 3)",
            highlights: [
              "Bao gồm toàn bộ nhiệm vụ mở qua Sea 2 & Sea 3, giữ nguyên Beli, Fragment và trái trong rương.",
              "Gói trọn bộ tiết kiệm hơn đặt từng Sea; đặt nhiều tài khoản giảm còn **80K (x2)** · **78K (x3)**.",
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
            { label: "Dự kiến", value: "6 – 24 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-level-1-700",
          name: "Cày Level Blox Fruits · Lv 1 → 700 (Mở Sea 2)",
          variantLabel: "Lv 1 → 700 (30K)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 30_000,
          shortDescription:
            "Cày từ Lv 1 lên Lv 700 tại Sea 1 và làm nhiệm vụ hạ Ice Admiral mở khóa sang Sea 2.",
          description: buildBoostingDescription({
            summary: "Cày cấp Sea 1 lên Lv 700 & mở khóa sang Sea 2",
            highlights: [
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
            { label: "Thời gian", value: "2 – 6 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-level-700-1500",
          name: "Cày Level Blox Fruits · Lv 700 → 1500 (Mở Sea 3)",
          variantLabel: "Lv 700 → 1500 (40K)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 40_000,
          shortDescription:
            "Cày trọn Sea 2 từ Lv 700 lên 1500 kèm chuỗi nhiệm vụ Bartilo, Don Swan & rip_indra mở khóa Sea 3.",
          description: buildBoostingDescription({
            summary: "Cày cấp Sea 2 lên Lv 1500 & hoàn tất mở khóa Sea 3",
            highlights: [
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
            { label: "Thời gian", value: "4 – 12 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-level-1500-max",
          name: "Cày Level Blox Fruits · Lv 1500 → Max (2800)",
          variantLabel: "Lv 1500 → Max (40K)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 40_000,
          shortDescription:
            "Cày trọn Sea 3 từ Lv 1500 lên mốc Max 2800, giữ nguyên Beli, Fragment và vật phẩm sẵn có.",
          description: buildBoostingDescription({
            summary: "Cày trọn cấp độ Sea 3 từ Lv 1500 lên Max 2800",
            highlights: [
              "Đẩy cấp nhanh từ **Lv 1500 → 2800** tại Sea 3, bảo toàn toàn bộ đồ đạc & tài nguyên.",
            ],
            requirement: "Đã mở Sea 3 (Lv 1500 – 2799).",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite: "Đã mở Sea 3 (Lv 1500 – 2799)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc cày", value: "Lv 1500 → Max 2800 (Sea 3)" },
            { label: "Thời gian", value: "4 – 12 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-nhiem-vu-an-2800-3000",
          name: "Cày Level Blox Fruits · Nhiệm Vụ Ẩn 2800 → 3000",
          variantLabel: "NV Ẩn 2800 → 3000 (85K)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 85_000,
          badgeText: "2800–3000",
          shortDescription:
            "Hoàn thành 40 bí mật đảo (Island Secrets) tại Sea 1 tăng cấp từ Lv 2800 lên Lv 3000.",
          description: buildBoostingDescription({
            summary: "Nhiệm vụ ẩn tăng cấp độ 2800 → 3000",
            highlights: [
              "Hoàn thành đủ **40 bí mật đảo (Island Secrets)** tại Sea 1 (+5 cấp/bí mật) đạt trọn **Lv 3000**.",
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
            { label: "Thời gian", value: "6 – 24 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
      ],
    },

    // 2. CÀY BELI & FRAGMENT — 7 gói
    {
      id: "bf_beli_fragment",
      variantGroup: "bf-beli-fragment",
      title: "Cày Beli (Money) & Cày Fragment",
      shortTitle: "Beli & Fragment",
      icon: "beli",
      thumbnailUrl: "/images/catalog/bf-beli-fragment.webp",
      summary:
        "Đủ 7 mốc tiền & điểm Raid: 5M / 10M / 50M / 100M Beli (25K–460K) & 5K / 10K / 20K Fragment (15K–55K) — gói càng lớn giảm càng hời.",
      accentTone: "amber",
      sortOrderBase: 110,
      packages: [
        {
          slug: "bf-cay-5m-beli",
          name: "Cày Beli & Fragment · 5M Beli",
          variantLabel: "5M Beli (25K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 25_000,
          badgeText: "7 GÓI",
          allowMultiQuantity: true,
          shortDescription:
            "Cày cộng thêm 5.000.000 Beli sạch bằng săn Sea Beast / Sự kiện biển, giữ nguyên tài nguyên sẵn có.",
          description: buildBoostingDescription({
            summary: "Cày cộng thêm +5.000.000 Beli sạch",
            highlights: [
              "Săn Sea Beast / Sự kiện biển tích lũy đủ **+5M Beli** (đủ phí mua võ hoặc nâng cấp Tộc V3).",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Beli", value: "5M · 10M · 50M · 100M" },
            { label: "Fragment", value: "5K · 10K · 20K" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-10m-beli",
          name: "Cày Beli & Fragment · 10M Beli (-4%)",
          variantLabel: "10M Beli (48K · -4%)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 48_000,
          originalPrice: 50_000,
          badgeText: "-4%",
          allowMultiQuantity: true,
          shortDescription:
            "Cày cộng thêm 10.000.000 Beli chỉ 48K (gốc 50K) — dư dả ghép TTK (8M) hoặc mua 2 môn võ lớn.",
          description: buildBoostingDescription({
            summary: "Cày cộng thêm +10.000.000 Beli (giảm 4% gói lớn)",
            highlights: [
              "Cộng đủ **+10M Beli** sạch (đủ 8M ghép True Triple Katana + dư 2M up Tộc V3).",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "4 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "4 – 10 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+10.000.000 Beli (-4%)" },
            { label: "Thời gian", value: "4 – 10 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-50m-beli",
          name: "Cày Beli & Fragment · 50M Beli (-6%)",
          variantLabel: "50M Beli (235K · -6%)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 235_000,
          originalPrice: 250_000,
          badgeText: "-6%",
          allowMultiQuantity: true,
          shortDescription:
            "Gói lớn cộng thêm 50.000.000 Beli chỉ 235K (gốc 250K, tiết kiệm 15K) — thoải mái roll trái & mua full đồ.",
          description: buildBoostingDescription({
            summary: "Gói lớn cộng thêm +50.000.000 Beli (tiết kiệm 15.000 ₫)",
            highlights: [
              "Giá gói lớn giảm **6%** so với đặt lẻ 5M Beli; cày sạch giữ nguyên vật phẩm trong kho.",
            ],
            requirement: "Đã mở Sea 2/3 (khuyến nghị Lv 1500+).",
            slaLabel: "12 – 36 giờ",
          }),
          slaHours: 36,
          slaLabel: "12 – 36 giờ",
          servicePrerequisite: "Đã mở Sea 2/3 (khuyến nghị Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+50.000.000 Beli (-6%)" },
            { label: "Thời gian", value: "12 – 36 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-100m-beli",
          name: "Cày Beli & Fragment · 100M Beli (-8%)",
          variantLabel: "100M Beli (460K · -8%)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 460_000,
          originalPrice: 500_000,
          badgeText: "-8%",
          shortDescription:
            "Gói đại gia cộng thêm 100.000.000 Beli chỉ 460K (gốc 500K, tiết kiệm 40K).",
          description: buildBoostingDescription({
            summary: "Gói lớn cộng thêm +100.000.000 Beli (tiết kiệm 40.000 ₫)",
            highlights: [
              "Mức ưu đãi tốt nhất **-8%** cho nhu cầu tích trữ Beli lớn lâu dài.",
            ],
            requirement: "Đã mở Sea 3 (khuyến nghị Lv 1500+).",
            slaLabel: "24 – 72 giờ",
          }),
          slaHours: 72,
          slaLabel: "24 – 72 giờ",
          servicePrerequisite: "Đã mở Sea 3 (khuyến nghị Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+100.000.000 Beli (-8%)" },
            { label: "Thời gian", value: "24 – 72 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-5k-fragment",
          name: "Cày Beli & Fragment · 5K Fragment",
          variantLabel: "5K Fragment (15K)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 15_000,
          allowMultiQuantity: true,
          shortDescription:
            "Kéo Raid tích lũy cộng thêm 5.000 Fragment — đủ chế Soul Guitar, học võ, đổi tộc hoặc reset chỉ số.",
          description: buildBoostingDescription({
            summary: "Kéo Raid tích lũy +5.000 Fragment sạch",
            highlights: [
              "Đủ chi phí chế Soul Guitar (5K), mua Godhuman/Sanguine (5K), đổi tộc (3K) hoặc reset chỉ số.",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "1 – 3 giờ",
          }),
          slaHours: 3,
          slaLabel: "1 – 3 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+5.000 Fragment" },
            { label: "Thời gian", value: "1 – 3 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-10k-fragment",
          name: "Cày Beli & Fragment · 10K Fragment (-7%)",
          variantLabel: "10K Fragment (28K · -7%)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 28_000,
          originalPrice: 30_000,
          badgeText: "-7%",
          allowMultiQuantity: true,
          shortDescription:
            "Kéo Raid cộng thêm 10.000 Fragment chỉ 28K (gốc 30K) — tiết kiệm hơn đặt lẻ 5K.",
          description: buildBoostingDescription({
            summary: "Kéo Raid tích lũy +10.000 Fragment (giảm 7% gói lớn)",
            highlights: [
              "Phù hợp train bậc V4 hoặc thức tỉnh trái; shop tự mở chip Raid.",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "2 – 5 giờ",
          }),
          slaHours: 5,
          slaLabel: "2 – 5 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+10.000 Fragment (-7%)" },
            { label: "Thời gian", value: "2 – 5 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-20k-fragment",
          name: "Cày Beli & Fragment · 20K Fragment (-8%)",
          variantLabel: "20K Fragment (55K · -8%)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 55_000,
          originalPrice: 60_000,
          badgeText: "-8%",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 53_000 }],
          shortDescription:
            "Gói lớn cộng thêm 20.000 Fragment chỉ 55K (gốc 60K) — thoải mái thức tỉnh trái hoặc train Gear V4.",
          description: buildBoostingDescription({
            summary: "Gói lớn kéo Raid tích lũy +20.000 Fragment (-8%)",
            highlights: [
              "Đáp ứng nhu cầu thức tỉnh trái V2 hoặc chuẩn bị train Gear V4.",
              "Đặt từ **2 gói (40K Frag)** giảm tiếp còn **53K/gói**.",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "3 – 8 giờ",
          }),
          slaHours: 8,
          slaLabel: "3 – 8 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+20.000 Fragment (-8%)" },
            { label: "Mua nhiều", value: "x2+: 53K/gói" },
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
      summary:
        "Đủ 6 gói nâng cấp chiêu thức: Mastery 1→300 / 1→600 cho Vũ Khí & Trái (20K–100K), Raid Thường V2 Full (40K) & Raid Mochi Full (55K).",
      accentTone: "indigo",
      sortOrderBase: 120,
      packages: [
        {
          slug: "bf-mastery-1-600-vu-khi",
          name: "Mastery & Raid · Mastery 1 → 600 (Vũ Khí / Võ)",
          variantLabel: "Mas 1→600 Vũ Khí (55K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 55_000,
          badgeText: "6 GÓI",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 52_000 },
            { min_qty: 4, unit_price: 50_000 },
          ],
          shortDescription:
            "Đẩy mốc tối đa 600 Mastery cho Kiếm, Súng hoặc Võ. Cày nhiều món giảm nhẹ (x2: 52K · x4: 50K).",
          description: buildBoostingDescription({
            summary: "Cày Max 600 Mastery cho 1 món Kiếm, Súng hoặc Võ",
            highlights: [
              "Giữ nguyên trái đang ăn và tài nguyên; acc có 2x Mastery hoàn thành nhanh hơn.",
              "Đặt từ **2 món** còn **52K**, từ **4 món** còn **50K/món**.",
            ],
            requirement: "Đã có sẵn Vũ khí / Võ cần cày và mở Sea 2 hoặc Sea 3.",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite: "Đã có sẵn Vũ khí / Võ cần cày · Sea 2+",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mastery", value: "Vũ Khí & Trái (300 / 600)" },
            { label: "Raid V2", value: "Thường 40K · Mochi 55K" },
          ],
          serviceFields: BLOX_FRUITS_MASTERY_FIELDS,
        },
        {
          slug: "bf-mastery-1-300-vu-khi",
          name: "Mastery & Raid · Mastery 1 → 300 (Vũ Khí / Võ)",
          variantLabel: "Mas 1→300 Vũ Khí (20K)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 20_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 3, unit_price: 18_000 }],
          shortDescription:
            "Cày mốc 300 Mastery mở đủ chiêu cơ bản cho Kiếm, Súng hoặc Võ. Cày từ 3 món còn 18K/món.",
          description: buildBoostingDescription({
            summary: "Cày 300 Mastery cho 1 món Kiếm, Súng hoặc Võ",
            highlights: [
              "Mở khóa trọn chiêu thức cơ bản (phù hợp ghép TTK hoặc chuẩn bị lên 350/400).",
              "Đặt từ **3 món** giảm nhẹ còn **18K/món**.",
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
            { label: "Mua nhiều", value: "x3+: 18K/món" },
          ],
          serviceFields: BLOX_FRUITS_MASTERY_FIELDS,
        },
        {
          slug: "bf-mastery-1-300-trai",
          name: "Mastery & Raid · Mastery 1 → 300 (Trái Ác Quỷ)",
          variantLabel: "Mas 1→300 Trái (30K)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 30_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 3, unit_price: 28_000 }],
          shortDescription:
            "Cày đủ 300 Mastery mở trọn bộ chiêu Z, X, C, V, F cho Trái Ác Quỷ đang ăn. Đặt từ 3 gói còn 28K.",
          description: buildBoostingDescription({
            summary: "Cày 300 Mastery cho Trái Ác Quỷ đang sử dụng",
            highlights: [
              "Mở khóa đầy đủ kỹ năng chiến đấu & di chuyển của trái đang ăn hoặc Perm Fruit.",
              "Đặt từ **3 gói** giảm nhẹ còn **28K/gói**.",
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
            { label: "Mua nhiều", value: "x3+: 28K/gói" },
          ],
          serviceFields: BLOX_FRUITS_MASTERY_FIELDS,
        },
        {
          slug: "bf-mastery-1-600-trai",
          name: "Mastery & Raid · Mastery 1 → 600 (Trái Ác Quỷ)",
          variantLabel: "Mas 1→600 Trái (100K)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 100_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 95_000 }],
          shortDescription:
            "Đẩy mốc tối đa 600 Mastery cho Trái Ác Quỷ tại Sea 3. Đặt từ 2 gói giảm còn 95K/gói.",
          description: buildBoostingDescription({
            summary: "Cày Max 600 Mastery cho Trái Ác Quỷ tại Sea 3",
            highlights: [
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
            { label: "Mua nhiều", value: "x2+: 95K/gói" },
          ],
          serviceFields: BLOX_FRUITS_MASTERY_FIELDS,
        },
        {
          slug: "bf-raid-thuong-v2-full",
          name: "Mastery & Raid · Raid Thường V2 Full Chiêu (Bao Chip)",
          variantLabel: "Raid Thường Full (40K)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 40_000,
          badgeText: "BAO CHIP",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 38_000 }],
          shortDescription:
            "Thức tỉnh trọn bộ chiêu V2 cho Trái thường (Buddha, Magma, Light, Ice, Rumble...). Đặt x2 còn 38K/trái.",
          description: buildBoostingDescription({
            summary: "Kéo Raid thức tỉnh trọn bộ chiêu V2 (Shop tự mở chip Raid)",
            highlights: [
              "Áp dụng cho **Buddha, Magma, Light, Ice, Flame, Rumble, Dark, Quake, Sand, Spider**.",
              "Shop tự mở chip & kéo đủ Fragment trong quá trình thức tỉnh; đặt **x2 trái** còn **38K/trái**.",
            ],
            requirement: "Đã mở Sea 2 (Lv 700+) và đang ăn sẵn Trái cần thức tỉnh.",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite: "Sea 2 (Lv 700+) · Đang ăn sẵn Trái cần thức tỉnh",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Phạm vi", value: "Full chiêu V2 · Shop tự mở chip" },
            { label: "Mua nhiều", value: "x2+: 38K/trái" },
          ],
          serviceFields: BLOX_FRUITS_RAID_FIELDS,
        },
        {
          slug: "bf-raid-mochi-v2-full",
          name: "Mastery & Raid · Raid Mochi (Dough) V2 Full Chiêu",
          variantLabel: "Raid Mochi Full (55K)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 55_000,
          badgeText: "MOCHI V2",
          shortDescription:
            "Thức tỉnh đủ 6/6 chiêu Mochi V2 (18.500 Frag) — shop tự mở Raid Mochi, không yêu cầu acc có Red Key.",
          description: buildBoostingDescription({
            summary: "Kéo Raid đặc biệt thức tỉnh trọn bộ 6/6 chiêu Dough / Mochi V2",
            highlights: [
              "Shop tự mở chip **Dough Raid** (không cần acc mở sẵn) và kéo đủ **18.500 Fragments**.",
            ],
            requirement: "Đã mở Sea 2 (Lv 700+) và đang ăn sẵn Trái Mochi (Dough).",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Sea 2 (Lv 700+) · Đang ăn sẵn Trái Mochi (Dough)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Trái áp dụng", value: "Dough / Mochi V2 (6 chiêu · 18.5K Frag)" },
            { label: "Chip Raid", value: "Shop tự mở Raid Mochi" },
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

    // 5. TỘC RACE V1–V3 & UP V4 GEAR — 19 gói đầy đủ từng tộc & từng mốc Gear
    {
      id: "bf_toc_race",
      variantGroup: "bf-toc-race",
      title: "Tộc Race (V1–V3) & Up V4 Gear",
      shortTitle: "Tộc Race & V4 Gear",
      icon: "race_v4",
      thumbnailUrl: "/images/catalog/bf-toc-race.webp",
      summary:
        "Đủ 19 gói nâng tộc: Mở Cyborg V1 / Quỷ V1 (55K), đủ 6 Tộc V2–V3 từ 8K (Người, Thỏ, Cá, Thiên Thần, Quỷ, Cyborg), Gạt Cần A–Z (50K), Up 1/2/3 Gear & Full Gear V4.",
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
          badgeText: "19 GÓI",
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
            { label: "Tộc V1–V3", value: "Đủ 6 tộc từ 8K" },
            { label: "Up V4", value: "Gạt cần · 1–3 & Full Gear" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-v4-1-gear",
          name: "Tộc Race & V4 · Up 1 Gear V4",
          variantLabel: "Up 1 Gear (35K)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 35_000,
          shortDescription:
            "Đi Trial Trăng Tròn & train Ancient One lắp thêm 1 Gear V4 đúng nhánh kỹ năng yêu cầu.",
          description: buildBoostingDescription({
            summary: "Đi Trial Trăng Tròn & lắp thêm +1 Gear V4",
            highlights: [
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
            { label: "Mốc nâng", value: "+1 Gear V4 (Trial + Train)" },
            { label: "Thời gian", value: "2 – 6 giờ" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-v4-2-gear",
          name: "Tộc Race & V4 · Up 2 Gear V4 (-7%)",
          variantLabel: "Up 2 Gear (65K · -7%)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 65_000,
          originalPrice: 70_000,
          badgeText: "-7%",
          shortDescription:
            "Đi 2 lượt Trial Trăng Tròn & train Ancient One lắp thêm 2 Gear V4 chỉ 65K (gốc 70K).",
          description: buildBoostingDescription({
            summary: "Đi 2 lượt Trial Trăng Tròn & lắp thêm +2 Gear V4 (-7%)",
            highlights: [
              "Tiết kiệm hơn đặt lẻ 1 Gear; lắp đúng nhánh Gear yêu cầu của bạn.",
            ],
            requirement: "Đã gạt cần V4 và sẵn đủ Fragment theo bậc train.",
            slaLabel: "4 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "4 – 10 giờ",
          servicePrerequisite: "Đã gạt cần V4 · Sẵn Fragment theo bậc train",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc nâng", value: "+2 Gear V4 (-7%)" },
            { label: "Thời gian", value: "4 – 10 giờ" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-v4-3-gear",
          name: "Tộc Race & V4 · Up 3 Gear V4 (-10%)",
          variantLabel: "Up 3 Gear (95K · -10%)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 95_000,
          originalPrice: 105_000,
          badgeText: "-10%",
          shortDescription:
            "Đi 3 lượt Trial Trăng Tròn & train Ancient One lắp thêm 3 Gear V4 chỉ 95K (gốc 105K).",
          description: buildBoostingDescription({
            summary: "Đi 3 lượt Trial Trăng Tròn & lắp thêm +3 Gear V4 (-10%)",
            highlights: [
              "Hoàn thiện 3 lần Trial liên tiếp & train bậc tương ứng, lắp Gear đúng ghi chú.",
            ],
            requirement: "Đã gạt cần V4 và sẵn đủ Fragment theo bậc train.",
            slaLabel: "6 – 16 giờ",
          }),
          slaHours: 16,
          slaLabel: "6 – 16 giờ",
          servicePrerequisite: "Đã gạt cần V4 · Sẵn Fragment theo bậc train",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc nâng", value: "+3 Gear V4 (-10%)" },
            { label: "Thời gian", value: "6 – 16 giờ" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-v4-full-gear-toc-thuong",
          name: "Tộc Race & V4 · Full Gear V4 (Tộc Thường · 5 Trials)",
          variantLabel: "Full Gear Thường (135K)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 135_000,
          originalPrice: 175_000,
          badgeText: "5 TRIALS",
          shortDescription:
            "Trọn bộ Full Gear V4 (5 Trial · 10 bậc train) cho Người, Thỏ, Cá, Thiên Thần, Quỷ — gói lớn 135K.",
          description: buildBoostingDescription({
            summary: "Full Gear V4 cho Tộc Thường (Human / Mink / Shark / Angel / Ghoul)",
            highlights: [
              "Hoàn thành đủ **5 Trial Trăng Tròn** và **10 bậc train** (Stage 1→5), lắp Gear đúng ghi chú.",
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
            { label: "Áp dụng", value: "Người / Thỏ / Cá / Thiên Thần / Quỷ" },
            { label: "Chi phí game", value: "26.750 Fragments (10 bậc)" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-v4-full-gear-cyborg",
          name: "Tộc Race & V4 · Full Gear V4 (Tộc Cyborg · 5 Trials)",
          variantLabel: "Full Gear Cyborg (155K)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 155_000,
          originalPrice: 175_000,
          shortDescription:
            "Trọn bộ Full Gear V4 (5 Trial né bom · 10 bậc train) cho Tộc Cyborg — gói lớn 155K.",
          description: buildBoostingDescription({
            summary: "Full Gear V4 cho Tộc Cyborg (5 Trial né bom + 10 bậc train)",
            highlights: [
              "Vượt đủ **5 lượt Trial Cyborg** và hoàn thành toàn bộ **10 bậc train** tại Ancient One.",
            ],
            requirement:
              "Cyborg V3 đã gạt cần và sẵn **26.750 Fragments** cho đủ 10 bậc train.",
            slaLabel: "12 – 30 giờ",
          }),
          slaHours: 30,
          slaLabel: "12 – 30 giờ",
          servicePrerequisite: "Cyborg V3 đã gạt cần · Sẵn 26.750 Fragments",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Áp dụng", value: "Tộc Cyborg" },
            { label: "Chi phí game", value: "26.750 Fragments (10 bậc)" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-lay-toc-cyborg-v1",
          name: "Tộc Race & V4 · Mở Tộc Cyborg V1",
          variantLabel: "Lấy Cyborg V1 (55K)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 55_000,
          shortDescription:
            "Săn Fist of Darkness, đi Law Raid lấy Core Brain và mở khóa Tộc Cyborg V1 tại Sea 2.",
          description: buildBoostingDescription({
            summary: "Mở khóa Tộc Cyborg V1 (Fist of Darkness + Core Brain)",
            highlights: [
              "Nạp Fist of Darkness, đi Law Raid đến khi rớt **Core Brain** và mở cửa bí mật mua **Cyborg V1**.",
            ],
            requirement: "Đã mở Sea 2 và có sẵn **2.500 Fragments** để mua tộc.",
            slaLabel: "4 – 16 giờ",
          }),
          slaHours: 16,
          slaLabel: "4 – 16 giờ",
          servicePrerequisite: "Sea 2 · Sẵn 2.500 Fragments",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Tộc mở khóa", value: "Cyborg V1 (Sea 2)" },
            { label: "Phí game", value: "2.500 Fragments" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-lay-toc-quy-v1",
          name: "Tộc Race & V4 · Mở Tộc Quỷ (Ghoul V1)",
          variantLabel: "Lấy Quỷ V1 (55K)",
          variantSortOrder: 7,
          isPrimaryCard: false,
          price: 55_000,
          shortDescription:
            "Farm 100 Ectoplasm và săn Boss Cursed Captain lấy Hellfire Torch đổi sang Tộc Quỷ (Ghoul V1).",
          description: buildBoostingDescription({
            summary: "Mở khóa Tộc Quỷ — Ghoul V1 trên Tàu Ma Sea 2",
            highlights: [
              "Farm đủ **100 Ectoplasm** và săn **Hellfire Torch** từ Cursed Captain để đổi tộc **Ghoul V1**.",
            ],
            requirement: "Đã mở Sea 2 và đạt **Lv 1000+** (điều kiện vào Tàu Ma).",
            slaLabel: "3 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "3 – 12 giờ",
          servicePrerequisite: "Sea 2 · Đạt Lv 1000+",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Tộc mở khóa", value: "Ghoul V1 (Tộc Quỷ)" },
            { label: "Yêu cầu", value: "Sea 2 · Lv 1000+" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-nguoi-v2",
          name: "Tộc Race & V4 · Tộc Người V2 (Human V2)",
          variantLabel: "Người V2 (8K)",
          variantSortOrder: 8,
          isPrimaryCard: false,
          price: 8_000,
          badgeText: "TỪ 8K",
          shortDescription:
            "Tìm đủ 3 bông hoa nâng cấp Tộc Người (Human) lên V2 tại Sea 2.",
          description: buildBoostingDescription({
            summary: "Nâng cấp Tộc Người (Human) lên V2",
            highlights: [
              "Tìm 3 bông hoa (Đỏ, Xanh, Vàng) theo nhiệm vụ Alchemist nâng cấp **Human V2**.",
            ],
            requirement: "Đang mang Tộc Người · Sea 2 (Lv 850+) · Xong Bartilo · Sẵn **500.000 Beli**.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite: "Tộc Người · Sea 2 (Lv 850+) · Xong Bartilo · 500K Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Human V2 (Tộc Người)" },
            { label: "Phí game", value: "500.000 Beli" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-nguoi-v3",
          name: "Tộc Race & V4 · Tộc Người V3 (Human V3)",
          variantLabel: "Người V3 (8K)",
          variantSortOrder: 9,
          isPrimaryCard: false,
          price: 8_000,
          shortDescription:
            "Đánh 3 Boss Sea 2 (Diamond, Jeremy, Orbitus) mở khóa kỹ năng Last Resort cho Người V3.",
          description: buildBoostingDescription({
            summary: "Nâng cấp Tộc Người (Human) lên V3",
            highlights: [
              "Hoàn thành nhiệm vụ Arowe hạ 3 Boss Sea 2 mở khóa **Last Resort (Human V3)**.",
            ],
            requirement: "Human V2 · Lv 1000+ · Hạ Don Swan · Sẵn **2.000.000 Beli**.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite: "Human V2 · Lv 1000+ · Hạ Don Swan · 2M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Human V3 (Last Resort)" },
            { label: "Phí game", value: "2.000.000 Beli" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-tho-v2",
          name: "Tộc Race & V4 · Tộc Thỏ V2 (Mink V2)",
          variantLabel: "Thỏ V2 (8K)",
          variantSortOrder: 10,
          isPrimaryCard: false,
          price: 8_000,
          shortDescription:
            "Tìm đủ 3 bông hoa nâng cấp Tộc Thỏ (Mink / Rabbit) lên V2 tăng tốc chạy & giảm tiêu hao Dash.",
          description: buildBoostingDescription({
            summary: "Nâng cấp Tộc Thỏ (Mink) lên V2",
            highlights: [
              "Hoàn tất nhiệm vụ 3 bông hoa Alchemist lên **Mink V2**.",
            ],
            requirement: "Đang mang Tộc Thỏ · Sea 2 (Lv 850+) · Xong Bartilo · Sẵn **500.000 Beli**.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite: "Tộc Thỏ · Sea 2 (Lv 850+) · Xong Bartilo · 500K Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Mink V2 (Tộc Thỏ)" },
            { label: "Phí game", value: "500.000 Beli" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-tho-v3",
          name: "Tộc Race & V4 · Tộc Thỏ V3 (Mink V3)",
          variantLabel: "Thỏ V3 (8K)",
          variantSortOrder: 11,
          isPrimaryCard: false,
          price: 8_000,
          shortDescription:
            "Nhặt đủ 30 rương tại Sea 2 hoàn thành nhiệm vụ Arowe mở kỹ năng Agility cho Thỏ V3.",
          description: buildBoostingDescription({
            summary: "Nâng cấp Tộc Thỏ (Mink) lên V3",
            highlights: [
              "Nhặt đủ 30 rương mở khóa kỹ năng tăng tốc **Agility (Mink V3)**.",
            ],
            requirement: "Mink V2 · Lv 1000+ · Hạ Don Swan · Sẵn **2.000.000 Beli**.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite: "Mink V2 · Lv 1000+ · Hạ Don Swan · 2M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Mink V3 (Agility)" },
            { label: "Phí game", value: "2.000.000 Beli" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-ca-v2",
          name: "Tộc Race & V4 · Tộc Cá V2 (Shark V2)",
          variantLabel: "Cá V2 (8K)",
          variantSortOrder: 12,
          isPrimaryCard: false,
          price: 8_000,
          shortDescription:
            "Tìm đủ 3 bông hoa nâng cấp Tộc Cá (Shark) lên V2 miễn nhiễm sát thương nước biển.",
          description: buildBoostingDescription({
            summary: "Nâng cấp Tộc Cá (Shark) lên V2 (Miễn nhiễm nước)",
            highlights: [
              "Tìm đủ 3 bông hoa mở khóa **Shark V2** đi biển săn Sea Beast không mất máu.",
            ],
            requirement: "Đang mang Tộc Cá · Sea 2 (Lv 850+) · Xong Bartilo · Sẵn **500.000 Beli**.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite: "Tộc Cá · Sea 2 (Lv 850+) · Xong Bartilo · 500K Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Shark V2 (Tộc Cá)" },
            { label: "Phí game", value: "500.000 Beli" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-ca-v3",
          name: "Tộc Race & V4 · Tộc Cá V3 (Shark V3)",
          variantLabel: "Cá V3 (15K)",
          variantSortOrder: 13,
          isPrimaryCard: false,
          price: 15_000,
          shortDescription:
            "Săn 1 Sea Beast tại Sea 2 hoàn thành nhiệm vụ Arowe mở khiên Water Body cho Tộc Cá V3.",
          description: buildBoostingDescription({
            summary: "Nâng cấp Tộc Cá (Shark) lên V3 — Water Body",
            highlights: [
              "Săn hạ 1 Sea Beast mở khóa khiên giảm 80% sát thương **Water Body (Shark V3)**.",
            ],
            requirement: "Shark V2 · Lv 1000+ · Hạ Don Swan · Sẵn **2.000.000 Beli**.",
            slaLabel: "1 – 3 giờ",
          }),
          slaHours: 3,
          slaLabel: "1 – 3 giờ",
          servicePrerequisite: "Shark V2 · Lv 1000+ · Hạ Don Swan · 2M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Shark V3 (Water Body)" },
            { label: "Phí game", value: "2.000.000 Beli" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-thien-than-v2",
          name: "Tộc Race & V4 · Tộc Thiên Thần V2 (Angel V2)",
          variantLabel: "Thiên Thần V2 (8K)",
          variantSortOrder: 14,
          isPrimaryCard: false,
          price: 8_000,
          shortDescription:
            "Tìm đủ 3 bông hoa nâng cấp Tộc Thiên Thần (Angel) lên V2 tăng nhảy cao & giảm năng lượng nhảy.",
          description: buildBoostingDescription({
            summary: "Nâng cấp Tộc Thiên Thần (Angel) lên V2",
            highlights: [
              "Tìm đủ 3 bông hoa Alchemist nâng cấp **Angel V2**.",
            ],
            requirement: "Đang mang Tộc Thiên Thần · Sea 2 (Lv 850+) · Xong Bartilo · Sẵn **500.000 Beli**.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite: "Tộc Thiên Thần · Sea 2 (Lv 850+) · Xong Bartilo · 500K Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Angel V2 (Tộc Thiên Thần)" },
            { label: "Phí game", value: "500.000 Beli" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-thien-than-v3",
          name: "Tộc Race & V4 · Tộc Thiên Thần V3 (Angel V3)",
          variantLabel: "Thiên Thần V3 (15K)",
          variantSortOrder: 15,
          isPrimaryCard: false,
          price: 15_000,
          shortDescription:
            "Hạ 1 người chơi cùng tộc Angel mở khóa kỹ năng hồi máu Heavenly Blood (Thiên Thần V3).",
          description: buildBoostingDescription({
            summary: "Nâng cấp Tộc Thiên Thần (Angel) lên V3 — Heavenly Blood",
            highlights: [
              "Hoàn thành thử thách Arowe hạ 1 người chơi cùng tộc mở khóa **Heavenly Blood**.",
            ],
            requirement: "Angel V2 · Lv 1000+ · Hạ Don Swan · Sẵn **2.000.000 Beli**.",
            slaLabel: "1 – 3 giờ",
          }),
          slaHours: 3,
          slaLabel: "1 – 3 giờ",
          servicePrerequisite: "Angel V2 · Lv 1000+ · Hạ Don Swan · 2M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Angel V3 (Heavenly Blood)" },
            { label: "Phí game", value: "2.000.000 Beli" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-quy-v2",
          name: "Tộc Race & V4 · Tộc Quỷ V2 (Ghoul V2)",
          variantLabel: "Quỷ V2 (8K)",
          variantSortOrder: 16,
          isPrimaryCard: false,
          price: 8_000,
          shortDescription:
            "Tìm đủ 3 bông hoa nâng cấp Tộc Quỷ (Ghoul) lên V2 kích hoạt hút máu khi đánh tay.",
          description: buildBoostingDescription({
            summary: "Nâng cấp Tộc Quỷ (Ghoul) lên V2",
            highlights: [
              "Tìm 3 bông hoa Alchemist nâng cấp **Ghoul V2** (hút máu Melee cực khỏe khi farm/Raid).",
            ],
            requirement: "Đang mang Tộc Quỷ · Sea 2 (Lv 850+) · Xong Bartilo · Sẵn **500.000 Beli**.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite: "Tộc Quỷ · Sea 2 (Lv 850+) · Xong Bartilo · 500K Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Ghoul V2 (Tộc Quỷ)" },
            { label: "Phí game", value: "500.000 Beli" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-quy-v3",
          name: "Tộc Race & V4 · Tộc Quỷ V3 (Ghoul V3)",
          variantLabel: "Quỷ V3 (20K)",
          variantSortOrder: 17,
          isPrimaryCard: false,
          price: 20_000,
          shortDescription:
            "Hoàn thành nhiệm vụ hạ 5 người chơi tại Sea 2 nâng cấp Ghoul V3 (Heightened Senses).",
          description: buildBoostingDescription({
            summary: "Nâng cấp Tộc Quỷ (Ghoul) lên V3 — Heightened Senses",
            highlights: [
              "Hoàn tất thử thách Arowe hạ 5 người chơi và kích hoạt kỹ năng **Heightened Senses**.",
            ],
            requirement:
              "Ghoul V2 · **Lv 1000+** · Hạ Don Swan · Sẵn **2.000.000 Beli**.",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite: "Ghoul V2 · Lv 1000+ · Hạ Don Swan · Sẵn 2M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Ghoul V3 (Heightened Senses)" },
            { label: "Phí game", value: "2.000.000 Beli" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-cyborg-v2-free-v3",
          name: "Tộc Race & V4 · Tộc Cyborg V2 (Tặng Công V3)",
          variantLabel: "Cyborg V2 · Free V3 (8K)",
          variantSortOrder: 18,
          isPrimaryCard: false,
          price: 8_000,
          badgeText: "FREE V3",
          shortDescription:
            "Up Cyborg V2 (3 bông hoa) và miễn phí công kích hoạt Cyborg V3 (Energy Core) nếu acc có sẵn 2.5M Beli & 1 trái vật lý.",
          description: buildBoostingDescription({
            summary: "Nâng cấp Cyborg V2 & Tặng kèm công mở Cyborg V3",
            highlights: [
              "Tìm 3 bông hoa lên **Cyborg V2** và kích hoạt miễn phí công **Cyborg V3 (Energy Core)** nếu acc đủ điều kiện.",
            ],
            requirement:
              "Cyborg V1 · Sea 2 (Lv 1000+) · Xong Bartilo & Don Swan · Sẵn **2.5M Beli + 1 trái vật lý** (nếu làm luôn V3).",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite: "Cyborg V1 · Sea 2 · Sẵn 500K (hoặc 2.5M Beli + 1 trái cho V3)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Cyborg V2 (Free công lên V3)" },
            { label: "Phí game", value: "500K Beli (V2) / +2M Beli (V3)" },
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
          shortDescription:
            "Gift gói 5x Legendary Scrolls (800 R$) ép phù phép Enchant vũ khí tại Dragon Talon Sage (Sea 3).",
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
          shortDescription:
            "Gift gói 3x Mythical Scrolls (1.500 R$) tỷ lệ cao ra Blessing / Curse cực mạnh cho Kiếm & Súng.",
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
          shortDescription:
            "Gift 2x EXP trong 6 giờ (450 R$) — tối ưu cho các phiên cày cấp liên tục.",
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
          shortDescription:
            "Gift 2x EXP trong 12 giờ (850 R$) — gói x2 kinh nghiệm dài nhất trong shop.",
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
          shortDescription:
            "Gift Stat Refund (75 R$) — hoàn lại toàn bộ điểm chỉ số để build lại Trái / Kiếm / Súng.",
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
          shortDescription:
            "Gift Race Reroll (90 R$) — xoay ngẫu nhiên sang Human, Rabbit (Mink), Shark hoặc Angel.",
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

    // 10. TRÁI ÁC QUỶ VĨNH VIỄN (13 TRÁI HOT NHẤT · GIFT QUA USERNAME · RATE 25K/100R$) — 13 gói
    {
      id: "bf_perm_fruits",
      variantGroup: "bf-perm-fruits",
      title: "Trái Ác Quỷ Vĩnh Viễn (Perm Fruit)",
      shortTitle: "Trái Vĩnh Viễn",
      icon: "perm_fruit",
      thumbnailUrl: "/images/catalog/bf-perm-fruits.webp",
      summary:
        "13 Trái Vĩnh Viễn hot nhất theo rate 25K/100R$ (13K – 1.250K): Rocket, Ice, Light, Magma, Buddha, Portal, T-Rex, Dough, Gas, Leopard/Tiger, Yeti, Kitsune & Dragon.",
      accentTone: "indigo",
      sortOrderBase: 40,
      packages: [
        createPermFruitPackage({
          slug: "bf-perm-dragon",
          fruitLabel: "Dragon",
          vnLabel: "Rồng Đông / Tây",
          rarity: "Mythical",
          robuxCost: 5_000,
          roleSummary: "Trái Mythical đỉnh cao Update Rồng (hóa thân Đông / Tây)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          badgeText: "13 TRÁI PERM",
          isFeatured: true,
          customSpecs: [
            { label: "13 Trái hot", value: "Rocket 13K → Dragon 1.250K" },
            { label: "Hình thức", value: "Gift Username · Không cần MK" },
          ],
        }),
        createPermFruitPackage({
          slug: "bf-perm-kitsune",
          fruitLabel: "Kitsune",
          vnLabel: "Cáo Chín Đuôi",
          rarity: "Mythical",
          robuxCost: 4_000,
          roleSummary: "Tốc độ chạy nhanh hàng đầu, cực mạnh cả PvP lẫn săn biển",
          variantSortOrder: 1,
          isFeatured: true,
        }),
        createPermFruitPackage({
          slug: "bf-perm-yeti",
          fruitLabel: "Yeti",
          vnLabel: "Người Tuyết",
          rarity: "Mythical",
          robuxCost: 3_000,
          roleSummary: "Hóa hình Yeti công thủ toàn diện, đi trên mặt nước",
          variantSortOrder: 2,
        }),
        createPermFruitPackage({
          slug: "bf-perm-leopard",
          fruitLabel: "Leopard / Tiger",
          vnLabel: "Báo",
          rarity: "Mythical",
          robuxCost: 3_000,
          roleSummary: "Chuyên spam chiêu tốc độ cao trong PvP và săn Bounty",
          variantSortOrder: 3,
        }),
        createPermFruitPackage({
          slug: "bf-perm-gas",
          fruitLabel: "Gas",
          vnLabel: "Khí Gas",
          rarity: "Mythical",
          robuxCost: 2_500,
          roleSummary: "Trái Elemental Mythical có dạng biến hình đánh tay mạnh",
          variantSortOrder: 4,
        }),
        createPermFruitPackage({
          slug: "bf-perm-dough",
          fruitLabel: "Dough",
          vnLabel: "Mochi / Bột",
          rarity: "Mythical",
          robuxCost: 2_400,
          roleSummary: "Top đầu combo PvP khi thức tỉnh đủ 6 chiêu V2",
          variantSortOrder: 5,
        }),
        createPermFruitPackage({
          slug: "bf-perm-trex",
          fruitLabel: "T-Rex",
          vnLabel: "Khủng Long",
          rarity: "Mythical",
          robuxCost: 2_350,
          roleSummary: "Đánh thường M1 diện rộng, khỏe cả farm lẫn PvP",
          variantSortOrder: 6,
        }),
        createPermFruitPackage({
          slug: "bf-perm-portal",
          fruitLabel: "Portal",
          vnLabel: "Cổng Dịch Chuyển",
          rarity: "Legendary",
          robuxCost: 2_000,
          roleSummary: "Dịch chuyển tức thời khắp đảo & cực mạnh săn Bounty",
          variantSortOrder: 7,
          isFeatured: true,
        }),
        createPermFruitPackage({
          slug: "bf-perm-buddha",
          fruitLabel: "Buddha",
          vnLabel: "Phật Tổ",
          rarity: "Legendary",
          robuxCost: 1_650,
          roleSummary: "Trái farm Level, kéo Raid & săn Boss số 1 Blox Fruits",
          variantSortOrder: 8,
          isFeatured: true,
        }),
        createPermFruitPackage({
          slug: "bf-perm-magma",
          fruitLabel: "Magma",
          vnLabel: "Dung Nham",
          rarity: "Rare",
          robuxCost: 1_300,
          roleSummary: "Vua săn Sea Beast & kiếm Beli nhanh nhất khi thức tỉnh V2",
          variantSortOrder: 9,
        }),
        createPermFruitPackage({
          slug: "bf-perm-light",
          fruitLabel: "Light",
          vnLabel: "Ánh Sáng",
          rarity: "Rare",
          robuxCost: 1_100,
          roleSummary: "Bay nhanh nhất Sea 1–2, có kiếm ánh sáng M1 farm mượt",
          variantSortOrder: 10,
        }),
        createPermFruitPackage({
          slug: "bf-perm-ice",
          fruitLabel: "Ice",
          vnLabel: "Băng",
          rarity: "Uncommon",
          robuxCost: 750,
          roleSummary: "Đóng băng mặt nước đi bộ & combo mặt đất dễ chơi",
          variantSortOrder: 11,
        }),
        createPermFruitPackage({
          slug: "bf-perm-rocket",
          fruitLabel: "Rocket",
          vnLabel: "Tên Lửa",
          rarity: "Common",
          robuxCost: 50,
          roleSummary: "Trái Vĩnh Viễn rẻ nhất (50 R$) dùng đổi nhanh hoặc Trade",
          variantSortOrder: 12,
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
      summary:
        "16 Trái Ác Quỷ vật lý lưu sẵn trong rương (20K – 580K): Dragon, Kitsune, Yeti, Control, Leopard/Tiger, Gas, Venom, Dough, Spirit, Rumble/Lightning, Mammoth, Gravity, T-Rex, Portal, Buddha & Blizzard.",
      accentTone: "amber",
      sortOrderBase: 60,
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
 * Các slug cũ đã được bỏ (Combo và nhóm Trái Perm ít giao dịch).
 * Khi Admin bấm "Đồng bộ giá & mẫu mới ngay", hệ thống tự xóa (nếu chưa có đơn)
 * hoặc ẩn an toàn (nếu đã có lịch sử đơn) để Cửa hàng luôn sạch gọn 13 thẻ / 115 gói.
 */
export const RETIRED_BLOX_FRUITS_TEMPLATE_SLUGS: readonly string[] = [
  "bf-combo-tron-goi-70k",
  "bf-perm-control",
  "bf-perm-spirit",
  "bf-perm-venom",
  "bf-perm-shadow",
  "bf-perm-mammoth",
  "bf-perm-gravity",
  "bf-perm-blizzard",
  "bf-perm-pain",
  "bf-perm-rumble",
  "bf-perm-phoenix",
  "bf-perm-sound",
  "bf-perm-spider",
  "bf-perm-creation",
  "bf-perm-love",
  "bf-perm-quake",
  "bf-perm-ghost",
  "bf-perm-rubber",
  "bf-perm-dark",
  "bf-perm-flame",
  "bf-perm-blade",
] as const;

export const BLOX_FRUITS_ALL_PACKAGES: readonly (BloxFruitsServicePackageSeed & {
  groupId: string;
  groupTitle: string;
  groupMinPrice: number;
  groupPackageCount: number;
  thumbnailUrl: string;
  variantGroup: string | null;
  sortOrder: number;
})[] = BLOX_FRUITS_TEMPLATE_GROUPS.flatMap((group) => {
  const { min } = getBloxFruitsGroupPriceRange(group);
  const groupPackageCount = group.packages.length;
  return group.packages.map((pkg, idx) => ({
    ...pkg,
    groupId: group.id,
    groupTitle: group.title,
    groupMinPrice: min,
    groupPackageCount,
    thumbnailUrl: pkg.thumbnailUrl ?? group.thumbnailUrl,
    variantGroup: group.variantGroup,
    sortOrder: group.sortOrderBase + idx,
  }));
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

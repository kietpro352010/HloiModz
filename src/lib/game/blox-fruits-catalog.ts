import type {
  GameServiceType,
  ProductCustomSpecItem,
  ServiceFieldConfig,
  VolumeTierConfig,
} from "@/lib/supabase/types";

export const BLOX_FRUITS_CATEGORY_SLUG = "roblox-blox-fruits";
export const BLOX_FRUITS_CATALOG_VERSION = "2026-12-25-r4";
export const ROBUX_RATE_VND_PER_100 = 25_000;
export const ROBUX_RATE_VND_PER_UNIT = 250;

export function calcRobuxItemVnd(robuxCost: number): number {
  return Math.ceil((robuxCost * ROBUX_RATE_VND_PER_UNIT) / 1_000) * 1_000;
}

export type BloxFruitsGroupIconKey =
  | "combo"
  | "level"
  | "mastery"
  | "currency"
  | "weapons"
  | "race_v1_v3"
  | "race_v4"
  | "raid"
  | "items_martial"
  | "draco"
  | "acc_random"
  | "robux"
  | "gamepass"
  | "perm_fruit";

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
  gameServiceType?: Extract<GameServiceType, "boosting" | "item" | "account_random">;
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
    label: "Tộc hiện tại & Số Gear đang có (nếu có)",
    placeholder: "VD: Tộc Cá V3 đã gạt cần / đang có 1 Gear",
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
    placeholder: "https://www.roblox.com/game-pass/... (đã đặt đúng giá sau thuế 30%)",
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

const DEFAULT_ACC_RANDOM_NOTE =
  "Nhận TK|MK tự động 24/7 ngay tại mục Đơn hàng. Quay video khi mở acc và đổi mật khẩu bảo mật ngay sau khi đăng nhập.";

const DEFAULT_ROBUX_120H_NOTE =
  "Tạo sẵn Gamepass đúng giá yêu cầu (đã tính thuế 30%) và bật Item for Sale. Không cần mật khẩu; Robux về sau 120 giờ (5 ngày).";

const DEFAULT_GIFT_ITEM_NOTE =
  "Chỉ cần đúng Username Roblox nhận quà — không hỏi mật khẩu. Giao trực tiếp 08:00 – 23:00 (GMT+7).";

function buildRobux120hDescription(opts: {
  robuxReceive: number;
  gamepassPrice: number;
  priceVnd: number;
  discountLabel?: string;
}): string {
  const receiveFmt = opts.robuxReceive.toLocaleString("vi-VN");
  const gpFmt = opts.gamepassPrice.toLocaleString("vi-VN");
  return [
    `- Nhận thực **${receiveFmt} Robux** sau 120 giờ (5 ngày Pending chuẩn Roblox).`,
    `- Tạo sẵn Gamepass giá **${gpFmt} Robux** (đã tính thuế 30%), bật *Item for Sale*.`,
    `- Không cần mật khẩu${opts.discountLabel ? ` · ${opts.discountLabel}` : ""}.`,
  ].join("\n");
}

function buildGiftItemDescription(opts: {
  itemTitle: string;
  robuxCost: number;
  priceVnd: number;
  highlights: readonly string[];
}): string {
  const robuxFmt = opts.robuxCost.toLocaleString("vi-VN");
  return [
    `- Giá game **${robuxFmt} Robux** (rate 25K / 100R$) · Gift trực tiếp qua Username, không cần mật khẩu.`,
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
}): BloxFruitsServicePackageSeed {
  const price = calcRobuxItemVnd(opts.robuxCost);
  const robuxFmt = opts.robuxCost.toLocaleString("vi-VN");
  return {
    slug: opts.slug,
    name: `Trái Vĩnh Viễn Blox Fruits · Perm ${opts.fruitLabel} (${opts.vnLabel})`,
    variantLabel: `${opts.fruitLabel} (${robuxFmt}R$)`,
    variantSortOrder: opts.variantSortOrder,
    isPrimaryCard: Boolean(opts.isPrimaryCard),
    price,
    badgeText: opts.badgeText ?? null,
    isFeatured: Boolean(opts.isFeatured),
    gameServiceType: "item",
    shortDescription: `Perm ${opts.fruitLabel} (${opts.vnLabel} · ${robuxFmt} Robux) — Gift trực tiếp qua Username, đổi trái vĩnh viễn.`,
    description: buildGiftItemDescription({
      itemTitle: `Perm ${opts.fruitLabel} (${opts.vnLabel})`,
      robuxCost: opts.robuxCost,
      priceVnd: price,
      highlights: [
        `Độ hiếm **${opts.rarity}** · ${opts.roleSummary}.`,
        "Chọn Gift dùng ngay hoặc cất Rương để Trade.",
      ],
    }),
    slaHours: 2,
    slaLabel: "10 – 45 phút",
    servicePrerequisite: "Chỉ cần Username Roblox · Không cần mật khẩu",
    prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
    customSpecs: [
      { label: "Giá game", value: `${robuxFmt} Robux (Rate 25K/100R$)` },
      { label: "Độ hiếm", value: opts.rarity },
      { label: "Hình thức", value: "Gift qua Username · Không cần MK" },
    ],
    serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
  };
}

const DEFAULT_BOOSTING_NOTE =
  "Không vào game khi đơn đang xử lý. Xong đơn nhớ đổi mật khẩu tài khoản Roblox.";

function buildBoostingDescription(opts: {
  headline: string;
  bullets: readonly string[];
  requirement: string;
  slaLabel: string;
}): string {
  return [
    ...opts.bullets.map((line) => `- ${line}`),
    `- **Yêu cầu:** ${opts.requirement}`,
    `- **Thời gian dự kiến:** ${opts.slaLabel}`,
  ].join("\n");
}

const RAW_BLOX_FRUITS_TEMPLATE_GROUPS: readonly BloxFruitsServiceGroupSeed[] =
  [
    // 1. COMBO 160K (Cày thuê +50%, làm tròn đẹp)
    {
      id: "bf_combo_70k",
      variantGroup: null,
      title: "Combo Cày Thuê Trọn Gói 160K",
      shortTitle: "Combo 160K",
      icon: "combo",
      summary:
        "Lv 1→Max (2800) + Soul Guitar + CDK + Godhuman + Gạt Cần + 1 Tộc V4 Full Gear (tộc thường ngẫu nhiên).",
      accentTone: "amber",
      sortOrderBase: 10,
      packages: [
        {
          slug: "bf-combo-tron-goi-70k",
          name: "Combo Blox Fruits A–Z 160K (Max Lv + CDK + Soul Guitar + Godhuman + V4 Full Gear)",
          variantLabel: "Combo A–Z 160K",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 160_000,
          originalPrice: 360_000,
          badgeText: "COMBO 160K",
          isFeatured: true,
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 155_000 },
            { min_qty: 3, unit_price: 150_000 },
          ],
          shortDescription:
            "Trọn gói Lv 1→Max (2800), CDK, Soul Guitar, Godhuman, Gạt cần & 1 Tộc V4 Full Gear (tộc thường). Đặt nhiều acc giảm nhẹ.",
          description: buildBoostingDescription({
            headline: "Combo Cày Thuê Blox Fruits A–Z (160.000 ₫)",
            bullets: [
              "Cày **Lv 1 → Max 2800** qua đủ Sea 1–3 (chưa gồm nhiệm vụ ẩn 2800→3000).",
              "Lấy trọn bộ **CDK**, **Soul Guitar**, **Võ Godhuman**, **Gạt cần V4** và **1 Tộc V4 Full Gear** (tộc thường ngẫu nhiên).",
              "Gói gộp tiết kiệm hơn đặt lẻ; đặt từ 2 đơn giảm nhẹ còn **155K**, từ 3 đơn còn **150K**.",
            ],
            requirement:
              "Nhận từ Lv 1. Nếu bật 2FA vui lòng điền thêm 2–3 Mã dự phòng.",
            slaLabel: "24 – 72 giờ",
          }),
          slaHours: 72,
          slaLabel: "24 – 72 giờ",
          servicePrerequisite:
            "Nhận từ Lv 1 · Tắt PIN phụ & điền Mã dự phòng nếu bật 2FA",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc cấp", value: "Lv 1 → Max 2800" },
            { label: "Trang bị", value: "CDK + Soul Guitar + Godhuman" },
            { label: "Tộc V4", value: "Gạt cần + 1 V4 Full Gear (tộc thường)" },
            { label: "Mua nhiều", value: "x2: 155K · x3: 150K/đơn" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
      ],
    },

    // 2. CÀY LEVEL
    {
      id: "bf_cay_level",
      variantGroup: "bf-cay-level",
      title: "Cày Level Blox Fruits",
      shortTitle: "Cày Level",
      icon: "level",
      summary:
        "5 mốc: Lv 1→700 (25k), 700→1500 (35k), 1500→Max (35k), Lv 1→Max gói gộp (70k) và NV Ẩn 2800→3000 (70k).",
      accentTone: "blue",
      sortOrderBase: 20,
      packages: [
        {
          slug: "bf-cay-level-1-max",
          name: "Cày Level Blox Fruits · Level 1 → Max (2800)",
          variantLabel: "Level 1 → Max",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 70_000,
          originalPrice: 95_000,
          badgeText: "5 MỐC CẤP",
          isFeatured: true,
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 67_000 },
            { min_qty: 3, unit_price: 65_000 },
          ],
          shortDescription:
            "Cày liền mạch Lv 1 → Max (2800) qua 3 Sea, giữ nguyên kho đồ. Gói gộp rẻ hơn đặt lẻ; đặt nhiều acc có giảm nhẹ.",
          description: buildBoostingDescription({
            headline: "Cày Level Blox Fruits — Mốc Level 1 → Max (Lv 2800)",
            bullets: [
              "Cày xuyên suốt **Sea 1 → Sea 2 → Sea 3 (Lv 2800)**, bao gồm nhiệm vụ mở Sea.",
              "Giữ nguyên Beli, Fragment và trái trong rương (mốc ẩn **2800→3000** đặt gói riêng).",
              "Đặt từ 2 đơn giảm còn **67K**, từ 3 đơn còn **65K/đơn**.",
            ],
            requirement:
              "Nhận từ Lv 1 trở lên (có sẵn trái farm như Buddha / Light sẽ xong nhanh hơn).",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite:
            "Nhận từ Lv 1 · Mốc cày thường đến Lv 2800 (2800→3000 đặt gói riêng)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc cày", value: "Lv 1 → Max 2800 (5 tùy chọn)" },
            { label: "Mua nhiều", value: "x2: 67K · x3: 65K/đơn" },
            { label: "Thời gian", value: "6 – 24 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-level-1-700",
          name: "Cày Level Blox Fruits · Lv 1 → 700 (Mở Sea 2)",
          variantLabel: "Lv 1 → 700",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 25_000,
          shortDescription:
            "Cày cấp Lv 1 → 700 tại Sea 1 và làm nhiệm vụ mở khóa sang Sea 2.",
          description: buildBoostingDescription({
            headline: "Cày Level Lv 1 → 700 (Mở Sea 2)",
            bullets: [
              "Cày lên đủ **Level 700** tại Sea 1 và đánh Boss **Ice Admiral** mở khóa **Sea 2**.",
            ],
            requirement: "Tài khoản đang ở Sea 1 (Lv 1 – 699).",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Tài khoản đang ở Sea 1 (Lv < 700)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc cày", value: "Lv 1 → 700" },
            { label: "Khu vực", value: "Sea 1 → Mở Sea 2" },
            { label: "Thời gian", value: "2 – 6 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-level-700-1500",
          name: "Cày Level Blox Fruits · Lv 700 → 1500 (Mở Sea 3)",
          variantLabel: "Lv 700 → 1500",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 35_000,
          shortDescription:
            "Cày Lv 700 → 1500 tại Sea 2 kèm chuỗi nhiệm vụ Bartilo, Don Swan & rip_indra mở Sea 3.",
          description: buildBoostingDescription({
            headline: "Cày Level Lv 700 → 1500 (Mở Sea 3)",
            bullets: [
              "Cày từ **Level 700 → 1500** tại Sea 2 và hoàn thành chuỗi nhiệm vụ mở **Sea 3**.",
            ],
            requirement:
              "Đã mở Sea 2 (Lv 700+); nên có sẵn 1 trái 1M Beli trong rương để mở phòng Don Swan.",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite: "Tài khoản đã mở Sea 2 (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc cày", value: "Lv 700 → 1500" },
            { label: "Khu vực", value: "Sea 2 → Mở Sea 3" },
            { label: "Thời gian", value: "4 – 12 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-level-1500-max",
          name: "Cày Level Blox Fruits · Lv 1500 → Max (2800)",
          variantLabel: "Lv 1500 → Max",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 35_000,
          shortDescription:
            "Cày Lv 1500 → Max 2800 tại Sea 3, giữ nguyên Beli và vật phẩm.",
          description: buildBoostingDescription({
            headline: "Cày Level Lv 1500 → Max 2800 (Sea 3)",
            bullets: [
              "Cày cấp **Lv 1500 → 2800** tại Sea 3, giữ nguyên Beli, Fragment và trái trong kho.",
            ],
            requirement: "Đã mở Sea 3 (Lv 1500+).",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite: "Tài khoản đã mở Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc cày", value: "Lv 1500 → Max 2800" },
            { label: "Khu vực", value: "Sea 3" },
            { label: "Thời gian", value: "4 – 12 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-nhiem-vu-an-2800-3000",
          name: "Cày Level Blox Fruits · Làm Nhiệm Vụ Ẩn 2800 → 3000",
          variantLabel: "NV Ẩn 2800–3000",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 70_000,
          badgeText: "2800–3000",
          shortDescription:
            "Làm chuỗi nhiệm vụ ẩn mở giới hạn cấp từ Lv 2800 lên Lv 3000.",
          description: buildBoostingDescription({
            headline: "Làm Nhiệm Vụ Ẩn Mở Cấp 2800 → 3000",
            bullets: [
              "Hoàn thành chuỗi **nhiệm vụ ẩn (Island Secrets)** mở giới hạn cấp và đẩy lên **Lv 3000**.",
            ],
            requirement: "Đã đạt mốc Lv 2800 tại Sea 3.",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite: "Tài khoản đã đạt Lv 2800 tại Sea 3",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc cày", value: "Nhiệm vụ ẩn 2800 → 3000" },
            { label: "Khu vực", value: "Sea 3" },
            { label: "Thời gian", value: "6 – 24 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
      ],
    },

    // 3. CÀY MASTERY
    {
      id: "bf_cay_mastery",
      variantGroup: "bf-cay-mastery",
      title: "Cày Mastery Vũ Khí & Trái Ác Quỷ",
      shortTitle: "Cày Mastery",
      icon: "mastery",
      summary:
        "4 mốc Mastery: 1→300 & 1→600 cho Vũ khí / Võ (15k / 45k) và Trái Ác Quỷ (25k / 90k). Đặt nhiều món có giảm nhẹ.",
      accentTone: "indigo",
      sortOrderBase: 30,
      packages: [
        {
          slug: "bf-mastery-1-600-vu-khi",
          name: "Cày Mastery · 1 → 600 (Vũ khí / Kiếm / Súng / Võ)",
          variantLabel: "1 → 600 (Vũ khí)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 45_000,
          badgeText: "4 MỐC",
          isFeatured: true,
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 43_000 },
            { min_qty: 4, unit_price: 42_000 },
          ],
          shortDescription:
            "Đẩy Mastery tối đa 600 cho Kiếm, Súng hoặc Võ có sẵn. Cày nhiều món giảm nhẹ (x2: 43K · x4: 42K).",
          description: buildBoostingDescription({
            headline: "Cày Mastery 1 → 600 (Kiếm / Súng / Võ)",
            bullets: [
              "Cày Mastery lên mốc tối đa **600** cho 1 món Kiếm, Súng hoặc Võ bạn ghi rõ khi đặt.",
              "Không đổi trái đang ăn. Cày từ 2 món còn **43K**, từ 4 món còn **42K/món**.",
            ],
            requirement:
              "Đã có sẵn vũ khí/võ cần cày và mở Sea 2 hoặc Sea 3.",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite:
            "Đã có sẵn Vũ khí / Võ cần cày · Ghi đúng tên khi đặt",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Tùy chọn", value: "4 mốc (300/600 Vũ khí & Trái)" },
            { label: "Mua nhiều", value: "x2: 43K · x4: 42K/món" },
            { label: "Thời gian", value: "4 – 12 giờ" },
          ],
          serviceFields: BLOX_FRUITS_MASTERY_FIELDS,
        },
        {
          slug: "bf-mastery-1-300-vu-khi",
          name: "Cày Mastery · 1 → 300 (Vũ khí / Kiếm / Súng / Võ)",
          variantLabel: "1 → 300 (Vũ khí)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 15_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 3, unit_price: 14_000 }],
          shortDescription:
            "Cày mốc 300 Mastery mở đủ chiêu cho Kiếm, Súng hoặc Võ. Cày từ 3 món còn 14K/món.",
          description: buildBoostingDescription({
            headline: "Cày Mastery 1 → 300 (Vũ Khí)",
            bullets: [
              "Cày đủ **300 Mastery** mở khóa chiêu thức cơ bản (phù hợp ghép TTK hoặc chuẩn bị lên 350/400).",
              "Đặt từ 3 món giảm nhẹ còn **14K/món**.",
            ],
            requirement: "Đã sở hữu sẵn vũ khí / võ cần cày.",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite: "Đã sở hữu sẵn Vũ khí / Võ cần cày",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc Mastery", value: "1 → 300 (Vũ khí)" },
            { label: "Mua nhiều", value: "x3 trở lên: 14K/món" },
          ],
          serviceFields: BLOX_FRUITS_MASTERY_FIELDS,
        },
        {
          slug: "bf-mastery-1-300-trai",
          name: "Cày Mastery · 1 → 300 (Cày Trái Ác Quỷ)",
          variantLabel: "1 → 300 (Cày Trái)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 25_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 3, unit_price: 24_000 }],
          shortDescription:
            "Cày 300 Mastery mở đủ chiêu Z, X, C, V, F cho Trái Ác Quỷ đang ăn. Đặt từ 3 trái còn 24K.",
          description: buildBoostingDescription({
            headline: "Cày Mastery 1 → 300 (Trái Ác Quỷ)",
            bullets: [
              "Cày đủ **300 Mastery** mở trọn bộ kỹ năng cho Trái đang ăn hoặc Trái Vĩnh Viễn.",
              "Đặt từ 3 gói giảm nhẹ còn **24K/gói**.",
            ],
            requirement:
              "Đang ăn sẵn Trái cần cày (hoặc có Perm Fruit). Khuyến nghị Sea 2/3.",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Đang ăn sẵn Trái cần cày (hoặc có Perm Fruit)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc Mastery", value: "1 → 300 (Trái Ác Quỷ)" },
            { label: "Mua nhiều", value: "x3 trở lên: 24K/gói" },
          ],
          serviceFields: BLOX_FRUITS_MASTERY_FIELDS,
        },
        {
          slug: "bf-mastery-1-600-trai",
          name: "Cày Mastery · 1 → 600 (Cày Trái Ác Quỷ)",
          variantLabel: "1 → 600 (Cày Trái)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 90_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 86_000 }],
          shortDescription:
            "Đẩy mốc tối đa 600 Mastery cho Trái Ác Quỷ tại Sea 3. Đặt từ 2 trái còn 86K/trái.",
          description: buildBoostingDescription({
            headline: "Cày Mastery 1 → 600 (Trái Ác Quỷ)",
            bullets: [
              "Cày mốc tối đa **600 Mastery** cho Trái Ác Quỷ đang sử dụng tại Sea 3.",
              "Đặt từ 2 gói giảm nhẹ còn **86K/gói**.",
            ],
            requirement:
              "Đang ăn sẵn Trái cần cày và đã mở Sea 3 (Lv 1500+).",
            slaLabel: "8 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "8 – 24 giờ",
          servicePrerequisite:
            "Đang ăn sẵn Trái cần cày · Khuyến nghị đã mở Sea 3",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc Mastery", value: "1 → 600 (Trái Ác Quỷ)" },
            { label: "Mua nhiều", value: "x2 trở lên: 86K/gói" },
          ],
          serviceFields: BLOX_FRUITS_MASTERY_FIELDS,
        },
      ],
    },

    // 4. CÀY BELI & CÀY FRAGMENT
    {
      id: "bf_beli_fragment",
      variantGroup: "bf-beli-fragment",
      title: "Cày Beli & Cày Fragment",
      shortTitle: "Beli & Fragment",
      icon: "currency",
      summary:
        "Beli 5M (25k), 10M (48k), 50M (235k), 100M (460k) · Fragment 5K (15k), 10K (28k), 20K (55k) — gói lớn & mua nhiều giảm nhẹ.",
      accentTone: "emerald",
      sortOrderBase: 40,
      packages: [
        {
          slug: "bf-cay-5m-beli",
          name: "Cày Beli & Fragment · 5M Beli",
          variantLabel: "5M Beli",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 25_000,
          badgeText: "7 GÓI",
          volumeTiers: [{ min_qty: 2, unit_price: 24_000 }],
          shortDescription:
            "Cày cộng thêm 5M Beli qua Sea Beast / Boss. Mua từ x2 giảm nhẹ còn 24K/gói.",
          description: buildBoostingDescription({
            headline: "Cày 5M Beli Blox Fruits",
            bullets: [
              "Cày cộng thêm **+5.000.000 Beli**, không dùng vật phẩm sẵn có.",
              "Mua từ 2 gói giảm nhẹ còn **24K/gói** (tiết kiệm hơn khi chọn gói 10M / 50M / 100M).",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Gói Beli", value: "5M / 10M / 50M / 100M Beli" },
            { label: "Gói Fragment", value: "5K / 10K / 20K Fragment" },
            { label: "Mua nhiều", value: "x2 trở lên: 24K/gói" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
          allowMultiQuantity: true,
        },
        {
          slug: "bf-cay-10m-beli",
          name: "Cày Beli & Fragment · 10M Beli (Giảm 4%)",
          variantLabel: "10M Beli (-4%)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 48_000,
          originalPrice: 50_000,
          volumeTiers: [{ min_qty: 5, unit_price: 47_000 }],
          shortDescription:
            "Cày cộng thêm 10M Beli — gói lớn 48K (gốc 50K), đủ mua võ hoặc ghép Tam Bảo Kiếm.",
          description: buildBoostingDescription({
            headline: "Cày 10M Beli Blox Fruits",
            bullets: [
              "Cày cộng đủ **+10.000.000 Beli** (giảm nhẹ 4% so với đặt lẻ 5M).",
              "Mua từ 5 gói giảm thêm còn **47K/gói**.",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "3 – 8 giờ",
          }),
          slaHours: 8,
          slaLabel: "3 – 8 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+10.000.000 Beli (-4%)" },
            { label: "Mua nhiều", value: "x5 trở lên: 47K/gói" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
          allowMultiQuantity: true,
        },
        {
          slug: "bf-cay-50m-beli",
          name: "Cày Beli & Fragment · 50M Beli (Giảm 6%)",
          variantLabel: "50M Beli (-6%)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 235_000,
          originalPrice: 250_000,
          badgeText: "-6%",
          volumeTiers: [{ min_qty: 2, unit_price: 230_000 }],
          shortDescription:
            "Cày cộng thêm 50M Beli — gói lớn 235K (gốc 250K, tiết kiệm 15K).",
          description: buildBoostingDescription({
            headline: "Cày 50M Beli Blox Fruits",
            bullets: [
              "Cày cộng đủ **+50.000.000 Beli** (gói lớn giảm 6%, tiết kiệm 15.000 ₫).",
              "Mua từ 2 gói giảm còn **230K/gói**.",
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
            { label: "Mua nhiều", value: "x2 trở lên: 230K/gói" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
          allowMultiQuantity: true,
        },
        {
          slug: "bf-cay-100m-beli",
          name: "Cày Beli & Fragment · 100M Beli (Giảm 8%)",
          variantLabel: "100M Beli (-8%)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 460_000,
          originalPrice: 500_000,
          badgeText: "-8%",
          shortDescription:
            "Cày cộng thêm 100M Beli tại Sea 3 — gói lớn 460K (gốc 500K, tiết kiệm 40K).",
          description: buildBoostingDescription({
            headline: "Cày 100M Beli Blox Fruits",
            bullets: [
              "Cày cộng đủ **+100.000.000 Beli** (gói lớn giảm 8%, tiết kiệm 40.000 ₫).",
            ],
            requirement: "Đã mở Sea 3 (Lv 1500+).",
            slaLabel: "24 – 60 giờ",
          }),
          slaHours: 60,
          slaLabel: "24 – 60 giờ",
          servicePrerequisite: "Đã mở Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+100.000.000 Beli (-8%)" },
            { label: "Thời gian", value: "24 – 60 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
          allowMultiQuantity: true,
        },
        {
          slug: "bf-cay-5k-fragment",
          name: "Cày Beli & Fragment · 5K Fragment",
          variantLabel: "5K Fragment",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 15_000,
          volumeTiers: [{ min_qty: 2, unit_price: 14_000 }],
          shortDescription:
            "Kéo Raid cộng thêm 5.000 Fragment. Mua từ x2 giảm nhẹ còn 14K/gói.",
          description: buildBoostingDescription({
            headline: "Cày 5K Fragment Blox Fruits",
            bullets: [
              "Kéo Raid cộng đủ **+5.000 Fragment** (đủ chế Soul Guitar, mua võ hoặc đổi tộc).",
              "Mua từ 2 gói giảm nhẹ còn **14K/gói**.",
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
            { label: "Mua nhiều", value: "x2 trở lên: 14K/gói" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
          allowMultiQuantity: true,
        },
        {
          slug: "bf-cay-10k-fragment",
          name: "Cày Beli & Fragment · 10K Fragment (Giảm 7%)",
          variantLabel: "10K Fragment (-7%)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 28_000,
          originalPrice: 30_000,
          volumeTiers: [{ min_qty: 3, unit_price: 27_000 }],
          shortDescription:
            "Kéo Raid cộng thêm 10.000 Fragment — gói lớn 28K (gốc 30K), mua từ x3 còn 27K.",
          description: buildBoostingDescription({
            headline: "Cày 10K Fragment Blox Fruits",
            bullets: [
              "Kéo Raid cộng thêm **+10.000 Fragment** (giảm nhẹ 7% so với đặt lẻ).",
              "Mua từ 3 gói giảm thêm còn **27K/gói**.",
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
            { label: "Mua nhiều", value: "x3 trở lên: 27K/gói" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
          allowMultiQuantity: true,
        },
        {
          slug: "bf-cay-20k-fragment",
          name: "Cày Beli & Fragment · 20K Fragment (Giảm 8%)",
          variantLabel: "20K Fragment (-8%)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 55_000,
          originalPrice: 60_000,
          badgeText: "-8%",
          volumeTiers: [{ min_qty: 2, unit_price: 53_000 }],
          shortDescription:
            "Kéo Raid cộng thêm 20.000 Fragment — gói lớn 55K (gốc 60K), mua từ x2 còn 53K.",
          description: buildBoostingDescription({
            headline: "Cày 20K Fragment Blox Fruits",
            bullets: [
              "Kéo Raid cộng thêm **+20.000 Fragment** (gói lớn giảm 8%, dùng thức tỉnh trái hoặc train V4).",
              "Mua từ 2 gói giảm còn **53K/gói**.",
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
            { label: "Mua nhiều", value: "x2 trở lên: 53K/gói" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
          allowMultiQuantity: true,
        },
      ],
    },

    // 5. LẤY KIẾM / SÚNG & ĐẢO CÁO (10 gói)
    {
      id: "bf_vu_khi_dao_cao",
      variantGroup: "bf-vu-khi-dao-cao",
      title: "Lấy Kiếm / Súng Hiếm & Đảo Cáo",
      shortTitle: "Kiếm & Đảo Cáo",
      icon: "weapons",
      summary:
        "Yama, Tushita, CDK, Mỏ Neo, Tam Bảo Kiếm, Soul Guitar, Fox Lamp, Full Đảo Cáo, Yoru V2/V3.",
      accentTone: "rose",
      sortOrderBase: 50,
      packages: [
        {
          slug: "bf-lay-cdk",
          name: "Lấy Vũ Khí Hiếm · Song Kiếm Oden (CDK)",
          variantLabel: "CDK (70k)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 70_000,
          badgeText: "10 GÓI",
          isFeatured: true,
          shortDescription:
            "Hoàn thành 6 cuộn giấy Yama & Tushita và lấy Song Kiếm Oden (CDK).",
          description: buildBoostingDescription({
            headline: "Lấy Song Kiếm Oden — Cursed Dual Katana (CDK)",
            bullets: [
              "Hoàn thành **3 cuộn giấy Yama** + **3 cuộn giấy Tushita**, hạ **Cursed Skeleton** nhận **CDK**.",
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
            { label: "Tùy chọn", value: "10 gói Kiếm / Súng / Đảo Cáo" },
            { label: "Yêu cầu", value: "Lv 2200+ · Yama & Tushita 350 Mas" },
            { label: "Thời gian", value: "4 – 12 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-yama",
          name: "Lấy Vũ Khí Hiếm · Kiếm Yama",
          variantLabel: "Yama",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 45_000,
          shortDescription:
            "Săn đủ 30 Elite Hunter tại Sea 3 và rút Kiếm Yama ở Đảo Hydra.",
          description: buildBoostingDescription({
            headline: "Lấy Kiếm Yama (30 Elite Hunter)",
            bullets: [
              "Săn đủ **30 Elite / Player Hunter** tại Sea 3 và rút **Kiếm Yama** ở đền Đảo Hydra.",
            ],
            requirement: "Đã mở Sea 3 (Lv 1500+).",
            slaLabel: "3 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "3 – 10 giờ",
          servicePrerequisite: "Tài khoản đã mở Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "Kiếm Yama (Legendary)" },
            { label: "Điều kiện game", value: "30 Elite Hunter · Sea 3" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-tushita",
          name: "Lấy Vũ Khí Hiếm · Kiếm Tushita",
          variantLabel: "Tushita",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 45_000,
          shortDescription:
            "Đốt 5 đuốc trên Floating Turtle khi có Rip Indra và hạ Longma lấy Tushita.",
          description: buildBoostingDescription({
            headline: "Lấy Kiếm Tushita (Sea 3)",
            bullets: [
              "Vào cổng bí mật khi có **rip_indra True Form**, đốt đủ **5 đuốc** và hạ **Longma** nhận **Tushita**.",
            ],
            requirement: "Đạt **Lv 2000+** tại Sea 3.",
            slaLabel: "3 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "3 – 12 giờ",
          servicePrerequisite: "Tài khoản đạt Lv 2000+ tại Sea 3",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "Kiếm Tushita (Legendary)" },
            { label: "Điều kiện game", value: "Lv 2000+ · Đốt 5 đuốc + Longma" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-mo-neo-shark-anchor",
          name: "Lấy Vũ Khí Hiếm · Mỏ Neo (Shark Anchor)",
          variantLabel: "Mỏ Neo",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 70_000,
          shortDescription:
            "Chế tạo Monster Magnet tại Tiki Outpost và hạ Anchored Terrorshark lấy Shark Anchor.",
          description: buildBoostingDescription({
            headline: "Lấy Mỏ Neo — Shark Anchor (Sea 3)",
            bullets: [
              "Farm nguyên liệu biển chế tạo **Monster Magnet** và hạ **Anchored Terrorshark** nhận **Shark Anchor**.",
            ],
            requirement: "Đã mở Sea 3 (khuyến nghị Lv 2000+).",
            slaLabel: "6 – 18 giờ",
          }),
          slaHours: 18,
          slaLabel: "6 – 18 giờ",
          servicePrerequisite: "Tài khoản ở Sea 3 (khuyến nghị Lv 2000+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "Shark Anchor (Legendary)" },
            { label: "Khu vực", value: "Sea 3 · Tiki Outpost & Sea Events" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-tam-bao-kiem-ttk",
          name: "Lấy Vũ Khí Hiếm · Tam Bảo Kiếm (TTK)",
          variantLabel: "Tam Bảo Kiếm",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 70_000,
          shortDescription:
            "Săn đủ 3 thanh Shisui, Saddi, Wando, cày 300 Mastery cả 3 và ghép TTK.",
          description: buildBoostingDescription({
            headline: "Lấy Tam Bảo Kiếm — True Triple Katana (TTK)",
            bullets: [
              "Mua đủ **Shisui, Saddi, Wando**, cày **300 Mastery** cả 3 cây và ghép **True Triple Katana**.",
            ],
            requirement:
              "Đã mở Sea 2 và **có sẵn tối thiểu 8.000.000 Beli** trong acc (6M mua 3 kiếm + 2M ghép).",
            slaLabel: "8 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "8 – 24 giờ",
          servicePrerequisite:
            "Đã mở Sea 2 · Có sẵn 8.000.000 Beli trong acc (6M mua 3 kiếm + 2M ghép)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "True Triple Katana (Mythical)" },
            { label: "Beli yêu cầu", value: "8.000.000 Beli sẵn trong acc" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-soul-guitar",
          name: "Lấy Vũ Khí Hiếm · Súng Soul Guitar",
          variantLabel: "Soul Guitar",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 35_000,
          shortDescription:
            "Giải câu đố Trăng Tròn tại Haunted Castle và farm đủ nguyên liệu chế Soul Guitar.",
          description: buildBoostingDescription({
            headline: "Lấy Súng Soul Guitar / Skull Guitar (Sea 3)",
            bullets: [
              "Giải trọn chuỗi câu đố **Trăng Tròn** tại Haunted Castle, farm **500 Bones + 250 Ectoplasm + 1 Dark Fragment** và chế **Soul Guitar**.",
            ],
            requirement:
              "Đạt **Lv 2300+ (Sea 3)** và có sẵn **5.000 Fragments**.",
            slaLabel: "3 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "3 – 12 giờ",
          servicePrerequisite: "Sea 3 (Lv 2300+) · Có sẵn 5.000 Fragments",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "Soul Guitar (Mythical)" },
            { label: "Nguyên liệu", value: "500 Bones · 250 Ecto · 1 Dark Frag · 5K Frag" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-fox-lamp",
          name: "Lấy Vũ Khí Hiếm · Fox Lamp (Đèn Cáo)",
          variantLabel: "Fox Lamp",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 45_000,
          shortDescription:
            "Săn Kitsune Island (Trăng Xanh), dâng Azure Embers lặp lại đến khi ra Fox Lamp.",
          description: buildBoostingDescription({
            headline: "Lấy Kiếm Fox Lamp — Kitsune Shrine (Sea 3)",
            bullets: [
              "Săn **Kitsune Island** lúc Trăng Xanh, dâng 15+ Azure Embers mỗi lượt đến khi ra **Fox Lamp**.",
            ],
            requirement: "Đã mở Sea 3 (khuyến nghị Lv 2000+).",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite: "Tài khoản đã mở Sea 3 (khuyến nghị Lv 2000+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "Fox Lamp (Legendary)" },
            { label: "Sự kiện", value: "Kitsune Island · Blue Moon (Sea 3)" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-full-dao-cao",
          name: "Lấy Vũ Khí Hiếm · Full Đảo Cáo (Kitsune Shrine)",
          variantLabel: "Full Đảo Cáo",
          variantSortOrder: 7,
          isPrimaryCard: false,
          price: 90_000,
          shortDescription:
            "Săn Kitsune Shrine lấy đủ bộ: Fox Lamp, Kitsune Mask, Kitsune Ribbon & Danh hiệu.",
          description: buildBoostingDescription({
            headline: "Full Đảo Cáo — Trọn bộ vật phẩm Kitsune Shrine",
            bullets: [
              "Săn lặp Miếu Cáo đến khi đủ bộ: **Fox Lamp, Kitsune Mask, Kitsune Ribbon và Danh hiệu** (không gồm Trái Kitsune vật lý).",
            ],
            requirement: "Đã mở Sea 3 (khuyến nghị Lv 2000+).",
            slaLabel: "12 – 36 giờ",
          }),
          slaHours: 36,
          slaLabel: "12 – 36 giờ",
          servicePrerequisite: "Tài khoản đã mở Sea 3 (khuyến nghị Lv 2000+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "Fox Lamp + Mask + Ribbon + Title" },
            { label: "Thời gian", value: "12 – 36 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-up-yoru-v2",
          name: "Lấy Vũ Khí Hiếm · Up Yoru V2 (Dark Blade V2)",
          variantLabel: "Yoru V2",
          variantSortOrder: 8,
          isPrimaryCard: false,
          price: 45_000,
          shortDescription:
            "Làm chuỗi nhiệm vụ Thư tình nâng cấp Gamepass Dark Blade lên Yoru V2.",
          description: buildBoostingDescription({
            headline: "Nâng Cấp Yoru V2 (Dark Blade V2)",
            bullets: [
              "Hoàn thành chuỗi nhiệm vụ Love Letter để mở nâng cấp **Dark Blade V2**.",
            ],
            requirement:
              "Đã sở hữu sẵn **Gamepass Dark Blade (Yoru V1)**.",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite:
            "Bắt buộc đã sở hữu sẵn Gamepass Yoru (Dark Blade V1)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Dark Blade V2 (Yoru V2)" },
            { label: "Điều kiện", value: "Đã có sẵn Gamepass Yoru" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-up-yoru-v3",
          name: "Lấy Vũ Khí Hiếm · Up Yoru V3 (Slayer Skin)",
          variantLabel: "Yoru V3",
          variantSortOrder: 9,
          isPrimaryCard: false,
          price: 115_000,
          shortDescription:
            "Săn Fist of Darkness & triệu hồi Râu Đen tại Sea 2 mở Skin trắng Slayer Skin (Yoru V3).",
          description: buildBoostingDescription({
            headline: "Mở Khóa Yoru V3 — Slayer Skin (Dark Blade)",
            bullets: [
              "Săn **Fist of Darkness**, triệu hồi **Darkbeard** và kích hoạt nút ẩn Graveyard mở **Slayer Skin (Yoru V3)**.",
            ],
            requirement:
              "Đã có **Dark Blade V2**, mở **Sea 2** và đã lên **Tộc V3**.",
            slaLabel: "8 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "8 – 24 giờ",
          servicePrerequisite:
            "Đã có Yoru V2 + Sea 2 + đã mở Tộc V3 (Human/Mink/Shark/Angel)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Slayer Skin (Yoru V3)" },
            { label: "Thời gian", value: "8 – 24 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
      ],
    },

    // 6. LẤY TỘC V1 / V2 / V3 (13 gói)
    {
      id: "bf_lay_toc_v1_v3",
      variantGroup: "bf-lay-toc-v1-v3",
      title: "Lấy Tộc V1 / V2 / V3 (Tất Cả Tộc)",
      shortTitle: "Tộc V1 / V2 / V3",
      icon: "race_v1_v3",
      summary:
        "Người, Thỏ, Cá, Thiên Thần, Quỷ, Cyborg (V2/V3 từ 5k; Cyborg V2 kèm công V3) · Mở Cyborg V1 & Quỷ V1 (45k).",
      accentTone: "amber",
      sortOrderBase: 60,
      packages: [
        {
          slug: "bf-lay-toc-cyborg-v1",
          name: "Lấy Tộc V1/V2/V3 · Lấy Tộc Cyborg V1",
          variantLabel: "Lấy Cyborg V1",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 45_000,
          badgeText: "13 GÓI",
          shortDescription:
            "Nạp Fist of Darkness, đi Law Raid lấy Core Brain và mở Tộc Cyborg V1.",
          description: buildBoostingDescription({
            headline: "Lấy Tộc Cyborg V1 (Sea 2)",
            bullets: [
              "Nạp **Fist of Darkness** tại Hot & Cold, đi **Law Raid** săn **Core Brain** và mở **Tộc Cyborg V1**.",
            ],
            requirement:
              "Đã mở Sea 2 và có sẵn tối thiểu **2.500 Fragments** để mua tộc.",
            slaLabel: "4 – 16 giờ",
          }),
          slaHours: 16,
          slaLabel: "4 – 16 giờ",
          servicePrerequisite: "Đã mở Sea 2 · Có sẵn tối thiểu 2.500 Fragments",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Tùy chọn", value: "13 gói Tộc V1 / V2 / V3" },
            { label: "Giá từ", value: "5.000 ₫ (V2/V3) · 45.000 ₫ (V1)" },
            { label: "Cyborg", value: "Đặt Cyborg V2 (5k) kèm công V3" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-lay-toc-quy-v1",
          name: "Lấy Tộc V1/V2/V3 · Lấy Tộc Quỷ (Ghoul V1)",
          variantLabel: "Lấy Quỷ V1",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 45_000,
          shortDescription:
            "Farm 100 Ectoplasm và săn Cursed Captain lấy Hellfire Torch đổi Tộc Quỷ V1.",
          description: buildBoostingDescription({
            headline: "Lấy Tộc Quỷ — Ghoul V1 (Sea 2)",
            bullets: [
              "Farm **100 Ectoplasm** + săn **Hellfire Torch** (Cursed Captain) và đổi **Ghoul V1** trên Tàu Ma.",
            ],
            requirement: "Đạt **Lv 1000+** tại Sea 2.",
            slaLabel: "3 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "3 – 12 giờ",
          servicePrerequisite: "Đã mở Sea 2 (Lv 1000+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Tộc mở khóa", value: "Ghoul V1 (Tộc Quỷ)" },
            { label: "Nguyên liệu", value: "100 Ectoplasm + 1 Hellfire Torch" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-nguoi-v2",
          name: "Lấy Tộc V1/V2/V3 · Tộc Người (Human) V2",
          variantLabel: "Người V2 (5k)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 5_000,
          shortDescription:
            "Tìm 3 bông hoa tại Alchemist nâng cấp Tộc Người lên V2.",
          description: buildBoostingDescription({
            headline: "Up Tộc Người (Human) V2",
            bullets: [
              "Thu thập đủ **3 bông hoa** (Đỏ, Xanh, Vàng) cho NPC Alchemist nâng lên **Human V2**.",
            ],
            requirement:
              "Human V1, **Lv 850+**, xong Bartilo Quest và sẵn **500.000 Beli**.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite:
            "Human V1 · Sea 2 (Lv 850+) · Xong Bartilo Quest · Sẵn 500K Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Human V2 (500K Beli)" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-nguoi-v3",
          name: "Lấy Tộc V1/V2/V3 · Tộc Người (Human) V3",
          variantLabel: "Người V3 (5k)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 5_000,
          shortDescription:
            "Hạ 3 Boss Sea 2 (Diamond, Jeremy, Orbitus) mở khóa Human V3.",
          description: buildBoostingDescription({
            headline: "Up Tộc Người (Human) V3",
            bullets: [
              "Hoàn thành nhiệm vụ Arowe hạ 3 Boss Sea 2 mở kỹ năng **Last Resort (Human V3)**.",
            ],
            requirement:
              "Human V2, **Lv 1000+**, đã hạ Don Swan và sẵn **2.000.000 Beli**.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite:
            "Human V2 · Lv 1000+ · Đã hạ Don Swan · Sẵn 2M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Human V3 (2M Beli)" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-tho-v2",
          name: "Lấy Tộc V1/V2/V3 · Tộc Thỏ (Mink) V2",
          variantLabel: "Thỏ V2 (5k)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 5_000,
          shortDescription:
            "Tìm 3 bông hoa nâng cấp Tộc Thỏ (Mink) lên V2.",
          description: buildBoostingDescription({
            headline: "Up Tộc Thỏ (Mink) V2",
            bullets: [
              "Thu thập 3 bông hoa cho NPC Alchemist nâng cấp **Mink V2**.",
            ],
            requirement:
              "Mink V1, Lv 850+, xong Bartilo Quest và sẵn **500.000 Beli**.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite:
            "Mink V1 · Sea 2 (Lv 850+) · Xong Bartilo Quest · Sẵn 500K Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Mink V2 (500K Beli)" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-tho-v3",
          name: "Lấy Tộc V1/V2/V3 · Tộc Thỏ (Mink) V3",
          variantLabel: "Thỏ V3 (5k)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 5_000,
          shortDescription:
            "Nhặt 30 rương theo nhiệm vụ Arowe mở khóa Agility (Mink V3).",
          description: buildBoostingDescription({
            headline: "Up Tộc Thỏ (Mink) V3",
            bullets: [
              "Nhặt đủ **30 rương** theo nhiệm vụ Arowe mở kỹ năng **Agility (Mink V3)**.",
            ],
            requirement:
              "Mink V2, Lv 1000+, đã hạ Don Swan và sẵn **2.000.000 Beli**.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite:
            "Mink V2 · Lv 1000+ · Đã hạ Don Swan · Sẵn 2M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Mink V3 (2M Beli)" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-ca-v2",
          name: "Lấy Tộc V1/V2/V3 · Tộc Cá (Shark) V2",
          variantLabel: "Cá V2 (5k)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 5_000,
          shortDescription:
            "Làm nhiệm vụ 3 bông hoa nâng cấp Tộc Cá lên V2 (miễn sát thương nước).",
          description: buildBoostingDescription({
            headline: "Up Tộc Cá (Shark) V2",
            bullets: [
              "Hoàn thành nhiệm vụ Alchemist mở **Shark V2** (bơi nước không mất máu).",
            ],
            requirement:
              "Shark V1, Lv 850+, xong Bartilo Quest và sẵn **500.000 Beli**.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite:
            "Shark V1 · Sea 2 (Lv 850+) · Xong Bartilo Quest · Sẵn 500K Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Shark V2 (500K Beli)" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-ca-v3",
          name: "Lấy Tộc V1/V2/V3 · Tộc Cá (Shark) V3",
          variantLabel: "Cá V3 (10k)",
          variantSortOrder: 7,
          isPrimaryCard: false,
          price: 10_000,
          shortDescription:
            "Săn 1 Sea Beast mở khóa kỹ năng Water Body (Shark V3).",
          description: buildBoostingDescription({
            headline: "Up Tộc Cá (Shark) V3",
            bullets: [
              "Hạ **1 Sea Beast** tại Sea 2 theo nhiệm vụ Arowe mở kỹ năng **Water Body (Shark V3)**.",
            ],
            requirement:
              "Shark V2, Lv 1000+, đã hạ Don Swan và sẵn **2.000.000 Beli**.",
            slaLabel: "1 – 3 giờ",
          }),
          slaHours: 3,
          slaLabel: "1 – 3 giờ",
          servicePrerequisite:
            "Shark V2 · Lv 1000+ · Đã hạ Don Swan · Sẵn 2M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Shark V3 (2M Beli)" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-thien-than-v2",
          name: "Lấy Tộc V1/V2/V3 · Tộc Thiên Thần (Angel) V2",
          variantLabel: "Thiên Thần V2 (5k)",
          variantSortOrder: 8,
          isPrimaryCard: false,
          price: 5_000,
          shortDescription:
            "Làm nhiệm vụ 3 bông hoa nâng cấp Tộc Thiên Thần lên V2.",
          description: buildBoostingDescription({
            headline: "Up Tộc Thiên Thần (Angel) V2",
            bullets: [
              "Hoàn thành nhiệm vụ 3 bông hoa mở khóa **Angel V2**.",
            ],
            requirement:
              "Angel V1, Lv 850+, xong Bartilo Quest và sẵn **500.000 Beli**.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite:
            "Angel V1 · Sea 2 (Lv 850+) · Xong Bartilo Quest · Sẵn 500K Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Angel V2 (500K Beli)" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-thien-than-v3",
          name: "Lấy Tộc V1/V2/V3 · Tộc Thiên Thần (Angel) V3",
          variantLabel: "Thiên Thần V3 (10k)",
          variantSortOrder: 9,
          isPrimaryCard: false,
          price: 10_000,
          shortDescription:
            "Hạ 1 người chơi cùng tộc Angel mở khóa Heavenly Blood (Angel V3).",
          description: buildBoostingDescription({
            headline: "Up Tộc Thiên Thần (Angel) V3",
            bullets: [
              "Hoàn thành nhiệm vụ Arowe hạ 1 người chơi cùng tộc mở **Heavenly Blood (Angel V3)**.",
            ],
            requirement:
              "Angel V2, Lv 1000+, đã hạ Don Swan và sẵn **2.000.000 Beli**.",
            slaLabel: "1 – 3 giờ",
          }),
          slaHours: 3,
          slaLabel: "1 – 3 giờ",
          servicePrerequisite:
            "Angel V2 · Lv 1000+ · Đã hạ Don Swan · Sẵn 2M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Angel V3 (2M Beli)" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-quy-v2",
          name: "Lấy Tộc V1/V2/V3 · Tộc Quỷ (Ghoul) V2",
          variantLabel: "Quỷ V2 (5k)",
          variantSortOrder: 10,
          isPrimaryCard: false,
          price: 5_000,
          shortDescription:
            "Làm nhiệm vụ 3 bông hoa nâng cấp Tộc Quỷ lên V2 (hút máu cận chiến).",
          description: buildBoostingDescription({
            headline: "Up Tộc Quỷ (Ghoul) V2",
            bullets: [
              "Hoàn thành nhiệm vụ 3 bông hoa mở nội tại hút máu **Ghoul V2**.",
            ],
            requirement:
              "Ghoul V1, Lv 850+, xong Bartilo Quest và sẵn **500.000 Beli**.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite:
            "Ghoul V1 · Sea 2 (Lv 850+) · Xong Bartilo Quest · Sẵn 500K Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Ghoul V2 (500K Beli)" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-quy-v3",
          name: "Lấy Tộc V1/V2/V3 · Tộc Quỷ (Ghoul) V3",
          variantLabel: "Quỷ V3 (15k)",
          variantSortOrder: 11,
          isPrimaryCard: false,
          price: 15_000,
          shortDescription:
            "Hạ 5 người chơi tại Sea 2 nâng cấp Ghoul V3 (Heightened Senses).",
          description: buildBoostingDescription({
            headline: "Up Tộc Quỷ (Ghoul) V3",
            bullets: [
              "Hoàn thành thử thách Arowe hạ 5 người chơi mở kỹ năng **Heightened Senses (Ghoul V3)**.",
            ],
            requirement:
              "Ghoul V2, Lv 1000+, đã hạ Don Swan và sẵn **2.000.000 Beli**.",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite:
            "Ghoul V2 · Lv 1000+ · Đã hạ Don Swan · Sẵn 2M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Ghoul V3 (2M Beli)" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-cyborg-v2-free-v3",
          name: "Lấy Tộc V1/V2/V3 · Tộc Cyborg V2 (+ Kèm Công V3)",
          variantLabel: "Cyborg V2 (Free V3)",
          variantSortOrder: 12,
          isPrimaryCard: false,
          price: 5_000,
          badgeText: "KÈM V3",
          shortDescription:
            "Nâng Cyborg V2 (5k) kèm hỗ trợ làm nhiệm vụ Cyborg V3 miễn phí công khi acc đủ điều kiện.",
          description: buildBoostingDescription({
            headline: "Up Tộc Cyborg V2 + Hỗ Trợ Công Cyborg V3",
            bullets: [
              "Nâng **Cyborg V2** và hỗ trợ mở luôn **Cyborg V3** không tính thêm công khi acc có sẵn 2.5M Beli & 1 trái vật lý bất kỳ.",
            ],
            requirement:
              "Cyborg V1, Sea 2 (Lv 1000+), đã hạ Don Swan & sẵn **2.500.000 Beli**.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite:
            "Cyborg V1 · Sea 2 (Lv 1000+) · Đã hạ Don Swan · Sẵn 2.5M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Gói nâng cấp", value: "Cyborg V2 + Hỗ trợ công V3" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
      ],
    },

    // 7. V4 - GEAR & ĐÁNH BOSS (8 gói)
    {
      id: "bf_toc_v4_boss",
      variantGroup: "bf-toc-v4-boss",
      title: "Up Tộc V4 – Gear & Đánh Boss",
      shortTitle: "Tộc V4 & Boss",
      icon: "race_v4",
      summary:
        "Gạt cần A–Z (45k), 1/2/3 Gear (25k / 48k / 70k), Full Gear thường (95k) / Cyborg (115k), Rip Indra & Dough King (25k).",
      accentTone: "sky",
      sortOrderBase: 70,
      packages: [
        {
          slug: "bf-gat-can-a-z",
          name: "Tộc V4 & Boss · Gạt Cần A–Z (Mở Khóa Trial V4)",
          variantLabel: "Gạt Cần A–Z",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 45_000,
          badgeText: "V4 · 8 GÓI",
          isFeatured: true,
          shortDescription:
            "Hạ Rip Indra & Dough King lấy Mirror Fractal, săn Mirage tìm Blue Gear và gạt cần mở cửa Trial V4.",
          description: buildBoostingDescription({
            headline: "Gạt Cần A–Z — Mở Khóa Temple of Time (V4)",
            bullets: [
              "Hỗ trợ hạ **rip_indra** & **Dough King** lấy **Mirror Fractal** nếu acc chưa có.",
              "Tìm **Mirage Island**, cộng hưởng mặt trăng nhặt **Blue Gear** và gạt cần tại Great Tree.",
            ],
            requirement: "Đã mở **Sea 3 (Lv 1500+)** và đã lên **Tộc V3**.",
            slaLabel: "4 – 16 giờ",
          }),
          slaHours: 16,
          slaLabel: "4 – 16 giờ",
          servicePrerequisite: "Sea 3 (Lv 1500+) · Đã nâng Tộc lên V3",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Tùy chọn", value: "8 gói V4, Gear & Đánh Boss" },
            { label: "Khu vực", value: "Sea 3 · Mirage & Temple of Time" },
            { label: "Thời gian", value: "4 – 16 giờ" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-v4-1-gear",
          name: "Tộc V4 & Boss · Up 1 Gear V4",
          variantLabel: "Up 1 Gear",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 25_000,
          shortDescription:
            "Đi Trial Trăng Tròn và train Ancient One lắp thêm 1 Gear V4.",
          description: buildBoostingDescription({
            headline: "Up 1 Gear Tộc V4",
            bullets: [
              "Đi Trial Trăng Tròn và train Ancient One lắp thêm **+1 Gear V4** theo ghi chú.",
            ],
            requirement:
              "Đã gạt cần V4 và sẵn Fragment theo bậc train (Stage 2: 1K · Stage 3: 1.5K · Stage 4: 6.75K · Stage 5: 17.5K).",
            slaLabel: "2 – 8 giờ",
          }),
          slaHours: 8,
          slaLabel: "2 – 8 giờ",
          servicePrerequisite:
            "Đã gạt cần V4 · Sẵn Fragment theo bậc train hiện tại",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Nâng cấp", value: "+1 Gear V4" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-v4-2-gear",
          name: "Tộc V4 & Boss · Up 2 Gear V4 (Giảm 4%)",
          variantLabel: "Up 2 Gear (-4%)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 48_000,
          originalPrice: 50_000,
          shortDescription:
            "Đi Trial Trăng Tròn & train mở thêm 2 Gear V4 — gói lớn giảm nhẹ 48K (gốc 50K).",
          description: buildBoostingDescription({
            headline: "Up 2 Gear Tộc V4",
            bullets: [
              "Hoàn thành 2 lượt Trial Trăng Tròn + train mở **+2 Gear V4** (giảm nhẹ 4% so với đặt lẻ).",
            ],
            requirement:
              "Đã gạt cần V4 và đủ Fragment cho các bậc train tương ứng.",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite: "Đã gạt cần V4 · Đủ Fragment train Gear",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Nâng cấp", value: "+2 Gear V4 (-4%)" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-v4-3-gear",
          name: "Tộc V4 & Boss · Up 3 Gear V4 (Giảm 7%)",
          variantLabel: "Up 3 Gear (-7%)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 70_000,
          originalPrice: 75_000,
          shortDescription:
            "Đi Trial & train nâng thêm 3 Gear V4 — gói lớn giảm nhẹ 70K (gốc 75K).",
          description: buildBoostingDescription({
            headline: "Up 3 Gear Tộc V4",
            bullets: [
              "Hoàn thành 3 lượt Trial + train mở **+3 Gear V4** (giảm nhẹ 7% so với đặt lẻ).",
            ],
            requirement:
              "Đã gạt cần V4 và đủ Fragment train theo bậc hiện tại.",
            slaLabel: "6 – 18 giờ",
          }),
          slaHours: 18,
          slaLabel: "6 – 18 giờ",
          servicePrerequisite: "Đã gạt cần V4 · Đủ Fragment train Gear",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Nâng cấp", value: "+3 Gear V4 (-7%)" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-v4-full-gear-toc-thuong",
          name: "Tộc V4 & Boss · Full Gear V4 (Tộc Thường)",
          variantLabel: "Full Gear (Thường)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 95_000,
          originalPrice: 125_000,
          badgeText: "5 TRIALS",
          shortDescription:
            "Trọn bộ Full Gear V4 (5 Trial · 10 bậc train) cho Người, Thỏ, Cá, Thiên Thần, Quỷ — gói lớn 95K.",
          description: buildBoostingDescription({
            headline:
              "Full Gear V4 (Tộc Thường: Người / Thỏ / Cá / Thiên Thần / Quỷ)",
            bullets: [
              "Hoàn thành đủ **5 Trial Trăng Tròn** và **10 bậc train** (Stage 1→5), lắp Gear đúng ghi chú.",
            ],
            requirement:
              "Đã gạt cần V4 và sẵn **26.750 Fragments** cho đủ 10 bậc train.",
            slaLabel: "12 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "12 – 24 giờ",
          servicePrerequisite:
            "Đã gạt cần V4 · Sẵn 26.750 Fragments để train đủ 10 bậc",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Áp dụng", value: "Human / Mink / Shark / Angel / Ghoul" },
            { label: "Chi phí game", value: "Tổng 26.750 Fragments (10 bậc)" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-v4-full-gear-cyborg",
          name: "Tộc V4 & Boss · Full Gear V4 (Tộc Cyborg)",
          variantLabel: "Full Gear (Cyborg)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 115_000,
          originalPrice: 125_000,
          shortDescription:
            "Trọn bộ Full Gear V4 (5 Trial né bom · 10 bậc train) cho Tộc Cyborg — gói lớn 115K.",
          description: buildBoostingDescription({
            headline: "Full Gear V4 (Tộc Cyborg)",
            bullets: [
              "Vượt đủ **5 lượt Trial né bom Cyborg** và hoàn thành **10 bậc train** tại Ancient One.",
            ],
            requirement:
              "Cyborg V3 đã gạt cần và sẵn **26.750 Fragments** cho đủ 10 bậc train.",
            slaLabel: "12 – 30 giờ",
          }),
          slaHours: 30,
          slaLabel: "12 – 30 giờ",
          servicePrerequisite:
            "Cyborg V3 đã gạt cần · Sẵn 26.750 Fragments để train full",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Áp dụng", value: "Tộc Cyborg" },
            { label: "Chi phí game", value: "Tổng 26.750 Fragments (10 bậc)" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-danh-boss-rip-indra",
          name: "Tộc V4 & Boss · Đánh Boss Rip Indra",
          variantLabel: "Đánh Rip Indra",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 25_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 24_000 }],
          shortDescription:
            "Triệu hồi & hạ Boss rip_indra True Form lấy Mũ Valkyrie và mở cổng dịch chuyển Sea 3.",
          description: buildBoostingDescription({
            headline: "Đánh Boss rip_indra True Form (Sea 3)",
            bullets: [
              "Triệu hồi & hạ **rip_indra True Form** nhận **Valkyrie Helm**, mở **Portal Sea 3** và điều kiện V4.",
              "Đặt từ 2 lượt giảm nhẹ còn **24K/lượt**.",
            ],
            requirement: "Đã mở Sea 3 (Lv 1500+).",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite: "Tài khoản đã mở Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Boss", value: "rip_indra (True Form)" },
            { label: "Mua nhiều", value: "x2 trở lên: 24K/lượt" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-danh-boss-dough-king",
          name: "Tộc V4 & Boss · Đánh Boss Dough King (Bột V2)",
          variantLabel: "Đánh Dough King",
          variantSortOrder: 7,
          isPrimaryCard: false,
          price: 25_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 24_000 }],
          shortDescription:
            "Chế Sweet Chalice & hạ Dough King lấy Mirror Fractal, Red Key và Pale Scarf.",
          description: buildBoostingDescription({
            headline: "Đánh Boss Dough King (Lấy Mirror Fractal & Red Key)",
            bullets: [
              "Chế **Sweet Chalice** và hạ **Dough King** nhận **Mirror Fractal**, **Red Key** và **Pale Scarf**.",
              "Đặt từ 2 lượt giảm nhẹ còn **24K/lượt**.",
            ],
            requirement: "Đã mở Sea 3 (Lv 1500+).",
            slaLabel: "1 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "1 – 6 giờ",
          servicePrerequisite: "Tài khoản đã mở Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Boss", value: "Dough King (Cake Land)" },
            { label: "Mua nhiều", value: "x2 trở lên: 24K/lượt" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
      ],
    },

    // 8. RAID TRÁI ÁC QUỶ (2 gói)
    {
      id: "bf_raid_trai",
      variantGroup: "bf-raid-trai",
      title: "Raid Trái Ác Quỷ Full Chiêu (V2)",
      shortTitle: "Raid Trái V2",
      icon: "raid",
      summary:
        "Raid Thường V2 Full chiêu (35k) và Raid Mochi / Dough V2 Full chiêu (45k) — shop tự mở chip Raid.",
      accentTone: "emerald",
      sortOrderBase: 80,
      packages: [
        {
          slug: "bf-raid-thuong-v2-full",
          name: "Raid Trái Ác Quỷ · Raid Thường V2 Full Chiêu",
          variantLabel: "Raid Thường Full",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 35_000,
          badgeText: "BAO CHIP",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 33_000 }],
          shortDescription:
            "Kéo Raid thức tỉnh đủ chiêu V2 cho Trái thường (Buddha, Magma, Light, Ice, Rumble...). Đặt từ 2 trái còn 33K.",
          description: buildBoostingDescription({
            headline: "Raid Thường V2 Full Chiêu (Awakening)",
            bullets: [
              "Shop tự mở chip Raid, kéo đủ Fragment và thức tỉnh toàn bộ chiêu V2 (Buddha, Magma, Light, Ice, Flame, Rumble, Dark, Quake, Sand, Spider).",
              "Thức tỉnh từ 2 trái giảm nhẹ còn **33K/trái**.",
            ],
            requirement:
              "Đã mở **Sea 2 (Lv 700+)** và đang ăn sẵn Trái cần thức tỉnh.",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite:
            "Đã mở Sea 2 (Lv 700+) · Đang ăn sẵn Trái cần thức tỉnh",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Phạm vi", value: "Thức tỉnh đủ chiêu V2 (Trái thường)" },
            { label: "Mua nhiều", value: "x2 trở lên: 33K/trái" },
            { label: "Thời gian", value: "1 – 4 giờ" },
          ],
          serviceFields: BLOX_FRUITS_RAID_FIELDS,
        },
        {
          slug: "bf-raid-mochi-v2-full",
          name: "Raid Trái Ác Quỷ · Raid Mochi (Dough) V2 Full Chiêu",
          variantLabel: "Raid Mochi Full",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 45_000,
          badgeText: "MOCHI V2",
          shortDescription:
            "Kéo Raid đặc biệt thức tỉnh đủ 6 chiêu Mochi V2 (shop tự mở Raid, không cần Red Key).",
          description: buildBoostingDescription({
            headline: "Raid Mochi / Dough V2 Full Chiêu",
            bullets: [
              "Shop tự mở **Raid Mochi**, kéo đủ **18.500 Fragments** và thức tỉnh trọn bộ **6/6 chiêu Dough V2**.",
            ],
            requirement:
              "Đã mở **Sea 2 (Lv 700+)** và đang ăn sẵn Trái Mochi (Dough).",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite:
            "Đã mở Sea 2 (Lv 700+) · Đang ăn sẵn Trái Mochi (Dough)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Trái áp dụng", value: "Dough / Mochi V2 (6 chiêu · 18.5K Frag)" },
            { label: "Chip Raid", value: "Shop tự mở Raid Mochi" },
          ],
          serviceFields: BLOX_FRUITS_RAID_FIELDS,
        },
      ],
    },

    // 9. NHIỆM VỤ - VẬT PHẨM (5 gói)
    {
      id: "bf_nhiem_vu_vat_pham",
      variantGroup: "bf-nhiem-vu-vat-pham",
      title: "Nhiệm Vụ Võ & Săn Tim Leviathan",
      shortTitle: "Võ & Vật Phẩm",
      icon: "items_martial",
      summary:
        "Sanguine Art (25k), Godhuman (90k), Kéo Tim về Tiki (90k) / Hydra (115k), Nguyệt Thạch / Bóng Tối (15k/cái · x5 còn 14k).",
      accentTone: "indigo",
      sortOrderBase: 90,
      packages: [
        {
          slug: "bf-lay-vo-godhuman",
          name: "Nhiệm Vụ & Vật Phẩm · Lấy Võ Godhuman",
          variantLabel: "Godhuman (90k)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 90_000,
          badgeText: "5 GÓI",
          isFeatured: true,
          shortDescription:
            "Cày đủ 400 Mastery các môn võ yêu cầu, farm nguyên liệu và mua Võ Godhuman.",
          description: buildBoostingDescription({
            headline: "Lấy Võ Godhuman (Sea 3)",
            bullets: [
              "Cày **400+ Mastery** các môn võ điều kiện, farm đủ **20 Dragon Scales, 20 Magma Ores, 10 Mystic Droplets, 10 Fish Tails** và mua **Godhuman**.",
            ],
            requirement:
              "Đã mở Sea 3 và có sẵn **5.000.000 Beli + 5.000 Fragments**.",
            slaLabel: "12 – 36 giờ",
          }),
          slaHours: 36,
          slaLabel: "12 – 36 giờ",
          servicePrerequisite:
            "Sea 3 · Sẵn 5M Beli & 5K Fragments (hoặc đặt kèm gói Beli/Frag)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Tùy chọn", value: "5 gói Võ, Leviathan & Nguyên liệu" },
            { label: "Điều kiện", value: "400 Mas các võ · 5M Beli · 5K Frag" },
            { label: "Thời gian", value: "12 – 36 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-vo-sanguine-art",
          name: "Nhiệm Vụ & Vật Phẩm · Sanguine Art (Không Gồm Tim Leviathan)",
          variantLabel: "Sanguine Art",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 25_000,
          shortDescription:
            "Farm 20 Demonic Wisps, 20 Vampire Fangs, 2 Dark Fragments và mua Sanguine Art (chưa gồm kéo Tim).",
          description: buildBoostingDescription({
            headline: "Lấy Võ Sanguine Art (Không bao gồm kéo Tim Leviathan)",
            bullets: [
              "Farm đủ **20 Demonic Wisps, 20 Vampire Fangs, 2 Dark Fragments** và mua **Sanguine Art** tại Tiki Outpost.",
            ],
            requirement:
              "Sea 3 (**Lv 2000+**), đã có **1 Leviathan Heart (về Tiki)** + **5M Beli & 5K Fragments**.",
            slaLabel: "3 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "3 – 10 giờ",
          servicePrerequisite:
            "Lv 2000+ · Đã có Tim Leviathan (về Tiki) + 5M Beli & 5K Frag",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Lưu ý", value: "Không bao gồm kéo Tim Leviathan" },
            { label: "Phí mua game", value: "5M Beli + 5.000 Fragments" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-keo-tim-leviathan-tiki",
          name: "Nhiệm Vụ & Vật Phẩm · Kéo Tim Leviathan Về Tiki",
          variantLabel: "Kéo Tim về Tiki",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 90_000,
          shortDescription:
            "Ghép team săn Leviathan tại Danger 6 và kéo Tim về Tiki Outpost (mở Sanguine Art).",
          description: buildBoostingDescription({
            headline: "Kéo Tim Leviathan Về Tiki Outpost (Mở Sanguine Art)",
            bullets: [
              "Ghép nhóm 5+ người cùng tàu **Beast Hunter** săn **Leviathan** và kéo **Leviathan Heart** về đảo **Tiki Outpost**.",
            ],
            requirement:
              "Đã mở Sea 3 (khuyến nghị Lv 2000+) và không đang bị cooldown săn Leviathan.",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite:
            "Sea 3 (Lv 2000+) · Không đang bị cooldown săn Leviathan",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mục tiêu", value: "Kéo Leviathan Heart → Tiki Outpost" },
            { label: "Công dụng", value: "Điều kiện mua Sanguine Art / Khiên" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-keo-tim-leviathan-hydra",
          name: "Nhiệm Vụ & Vật Phẩm · Kéo Tim Leviathan Về Hydra",
          variantLabel: "Kéo Tim về Hydra",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 115_000,
          shortDescription:
            "Săn Leviathan và kéo Tim vượt biển về thác Đảo Hydra đóng băng hồ mở chuỗi Draco V4.",
          description: buildBoostingDescription({
            headline: "Kéo Tim Leviathan Về Đảo Hydra (Điều Kiện Draco V4)",
            bullets: [
              "Săn **Leviathan** tại Danger 6 và kéo Tim về thẳng **thác Đảo Hydra** đóng băng hồ mở chuỗi **Draco V4**.",
            ],
            requirement:
              "Đã mở Sea 3 (khuyến nghị Lv 2000+) và không đang bị cooldown săn Leviathan.",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite:
            "Sea 3 (Lv 2000+) · Phục vụ chuỗi nhiệm vụ Draco V4",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mục tiêu", value: "Kéo Leviathan Heart → Đảo Hydra" },
            { label: "Công dụng", value: "Đóng băng Hydra mở chuỗi Draco V4" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-nguyet-thach-bong-toi",
          name: "Nhiệm Vụ & Vật Phẩm · Lấy Nguyệt Thạch / Bóng Tối (15k / 1 Cái)",
          variantLabel: "Nguyệt Thạch (15k/cái)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 15_000,
          volumeTiers: [{ min_qty: 5, unit_price: 14_000 }],
          shortDescription:
            "Săn Nguyệt Thạch (Moonstone) hoặc Mảnh Bóng Tối (Dark Fragment) — 15k/cái. Đặt từ 5 cái còn 14K.",
          description: buildBoostingDescription({
            headline: "Lấy Nguyệt Thạch (Moonstone) / Mảnh Bóng Tối (15.000 ₫ / cái)",
            bullets: [
              "**15.000 ₫ / cái** — chọn số lượng tùy nhu cầu; từ **5 cái trở lên giảm nhẹ còn 14K/cái**.",
              "Ghi rõ ở ghi chú đơn loại cần lấy: **Nguyệt Thạch** (Tyrant of the Skies · Sea 3) hoặc **Mảnh Bóng Tối** (Darkbeard · Sea 2+).",
            ],
            requirement:
              "Sea 3 cho Nguyệt Thạch hoặc Sea 2+ cho Mảnh Bóng Tối.",
            slaLabel: "1 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "1 – 6 giờ",
          servicePrerequisite:
            "Sea 3 (Nguyệt Thạch) hoặc Sea 2+ (Bóng Tối) · Ghi rõ loại cần lấy",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Đơn giá", value: "15.000 ₫ / cái (x5+: 14K/cái)" },
            { label: "Nguồn Boss", value: "Tyrant of the Skies / Darkbeard" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
          allowMultiQuantity: true,
        },
      ],
    },

    // 10. TỘC DRACO & DRAGON DOJO (8 gói)
    {
      id: "bf_toc_draco",
      variantGroup: "bf-toc-draco",
      title: "Tộc Draco & Dragon Dojo (Update Rồng)",
      shortTitle: "Tộc Draco",
      icon: "draco",
      summary:
        "Draco V1 (35k), V2 (35k), V3 (25k), V4 1 Gear (25k), V4 Full Gear (115k), Súng Rồng (35k), Kiếm Rồng (45k), Full 8 Đai (90k).",
      accentTone: "amber",
      sortOrderBase: 100,
      packages: [
        {
          slug: "bf-draco-v4-full-gear",
          name: "Tộc Draco & Dojo · Up Draco V4 Full Gear",
          variantLabel: "Draco V4 Full Gear",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 115_000,
          originalPrice: 125_000,
          badgeText: "DRACO · 8 GÓI",
          isFeatured: true,
          shortDescription:
            "Săn Prehistoric Island vượt chuỗi Trial of Flames và nâng Draco V4 Full Gear — gói lớn 115K.",
          description: buildBoostingDescription({
            headline: "Up Tộc Draco V4 Full Gear (Update Rồng)",
            bullets: [
              "Săn **Prehistoric Island** hoàn thành chuỗi **Trial of Flames** và nâng **Draco V4 Full Gear** đúng ghi chú.",
            ],
            requirement:
              "Đã có **Draco V3**, **500 Mastery Dragonheart & Dragonstorm**, đã kéo **Tim Leviathan về Hydra** và sẵn Fragment.",
            slaLabel: "18 – 48 giờ",
          }),
          slaHours: 48,
          slaLabel: "18 – 48 giờ",
          servicePrerequisite:
            "Draco V3 + 500 Mas Dragonheart & Dragonstorm + Tim về Hydra + Frag",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Tùy chọn", value: "8 gói Draco V1–V4, Vũ khí & 8 Đai" },
            { label: "Yêu cầu game", value: "Draco V3 · 500 Mas 2 vũ khí Rồng · Tim Hydra" },
            { label: "Thời gian", value: "18 – 48 giờ" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-draco-v1",
          name: "Tộc Draco & Dojo · Lấy Tộc Draco V1",
          variantLabel: "Draco V1 (35k)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 35_000,
          shortDescription:
            "Học Dragon Tether, săn Prehistoric Island lấy Dragon Egg và đổi Tộc Draco V1.",
          description: buildBoostingDescription({
            headline: "Lấy Tộc Draco V1 (Sea 3)",
            bullets: [
              "Học **Dragon Tether**, đi **Prehistoric Island** lấy **Dragon Egg** và đổi **Draco V1**.",
            ],
            requirement:
              "Đã có **Full 8 Đai Dojo (Đai Đen)** và **Dragon Talon 500+ Mastery**.",
            slaLabel: "3 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "3 – 12 giờ",
          servicePrerequisite:
            "Đã có Full 8 Đai Dojo (Black Belt) + Dragon Talon 500 Mastery",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mở khóa", value: "Tộc Draco V1" },
            { label: "Điều kiện", value: "Đai Đen Dojo + Dragon Talon 500 Mas" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-draco-v2",
          name: "Tộc Draco & Dojo · Up Tộc Draco V2",
          variantLabel: "Draco V2 (35k)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 35_000,
          shortDescription:
            "Thu thập 5 Fire Flowers và nâng cấp Tộc Draco lên V2 tại Dragon Wizard.",
          description: buildBoostingDescription({
            headline: "Up Tộc Draco V2",
            bullets: [
              "Thu thập đủ **5 Fire Flowers** và nâng cấp **Draco V2** tại Dragon Wizard.",
            ],
            requirement:
              "Đang là **Draco V1** và sẵn **1.000.000 Beli**.",
            slaLabel: "2 – 8 giờ",
          }),
          slaHours: 8,
          slaLabel: "2 – 8 giờ",
          servicePrerequisite: "Đang là Tộc Draco V1 · Sẵn 1.000.000 Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Draco V2 (5 Fire Flowers · 1M Beli)" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-draco-v3",
          name: "Tộc Draco & Dojo · Up Tộc Draco V3",
          variantLabel: "Draco V3 (25k)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 25_000,
          shortDescription:
            "Săn hạ Terrorshark tại Sea 3 nâng cấp kỹ năng Primordial Reign (Draco V3).",
          description: buildBoostingDescription({
            headline: "Up Tộc Draco V3 (Primordial Reign)",
            bullets: [
              "Hạ **Terrorshark** theo nhiệm vụ Dragon Wizard và nâng cấp **Draco V3**.",
            ],
            requirement:
              "Đang là **Draco V2** và sẵn **3.000.000 Beli**.",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Đang là Tộc Draco V2 · Sẵn 3.000.000 Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Draco V3 (Hạ Terrorshark · 3M Beli)" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-draco-v4-1-gear",
          name: "Tộc Draco & Dojo · Up Draco V4 · 1 Gear",
          variantLabel: "Draco V4 · 1 Gear",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 25_000,
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 24_000 }],
          shortDescription:
            "Hoàn thành 1 lượt Trial of Flames & lắp thêm 1 Gear Draco V4. Đặt từ 2 Gear còn 24K/Gear.",
          description: buildBoostingDescription({
            headline: "Up Draco V4 — 1 Gear",
            bullets: [
              "Vượt 1 lượt **Trial of Flames** tại Prehistoric Island & lắp **+1 Gear Draco V4**.",
              "Đặt từ 2 Gear giảm nhẹ còn **24K/Gear**.",
            ],
            requirement:
              "Đã có **Draco V3**, **500 Mas Dragonheart & Dragonstorm**, đã kéo Tim về Hydra & đủ Fragment.",
            slaLabel: "3 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "3 – 12 giờ",
          servicePrerequisite:
            "Draco V3 + 500 Mas 2 vũ khí Rồng + Tim về Hydra + Frag",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "+1 Gear Draco V4" },
            { label: "Mua nhiều", value: "x2 trở lên: 24K/Gear" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-lay-sung-rong-dragonstorm",
          name: "Tộc Draco & Dojo · Lấy Súng Rồng (Dragonstorm)",
          variantLabel: "Lấy Súng Rồng",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 35_000,
          shortDescription:
            "Farm đủ 2 Dragon Eggs, 10 Dinosaur Bones, 5 Dragon Scales & 30 Blaze Embers chế Súng Rồng.",
          description: buildBoostingDescription({
            headline: "Lấy Súng Rồng — Dragonstorm (Legendary Gun)",
            bullets: [
              "Farm đủ nguyên liệu (2 Dragon Eggs, 10 Dinosaur Bones, 5 Dragon Scales, 30 Blaze Embers) và chế **Dragonstorm**.",
            ],
            requirement:
              "Sea 3 · Đã đạt **Đai Đỏ / Đai Đen Dojo**.",
            slaLabel: "4 – 14 giờ",
          }),
          slaHours: 14,
          slaLabel: "4 – 14 giờ",
          servicePrerequisite:
            "Sea 3 · Đã đạt Đai Đỏ / Đai Đen Dojo để mở công thức & lấy Trứng",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vũ khí", value: "Dragonstorm (Legendary Gun)" },
            { label: "Công thức", value: "2 Egg · 10 Bones · 5 Scales · 30 Embers" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-kiem-rong-dragonheart",
          name: "Tộc Draco & Dojo · Lấy Kiếm Rồng (Dragonheart)",
          variantLabel: "Lấy Kiếm Rồng",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 45_000,
          shortDescription:
            "Farm đủ 1 Dragon Egg, 6 Dinosaur Bones & 15 Blaze Embers chế Kiếm Rồng.",
          description: buildBoostingDescription({
            headline: "Lấy Kiếm Rồng — Dragonheart (Legendary Sword)",
            bullets: [
              "Farm đủ nguyên liệu (1 Dragon Egg, 6 Dinosaur Bones, 15 Blaze Embers) và chế **Dragonheart**.",
            ],
            requirement:
              "Sea 3 · Đã đạt **Đai Đỏ / Đai Đen Dojo**.",
            slaLabel: "4 – 14 giờ",
          }),
          slaHours: 14,
          slaLabel: "4 – 14 giờ",
          servicePrerequisite:
            "Sea 3 · Đã đạt Đai Đỏ / Đai Đen Dojo để mở công thức & lấy Trứng",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vũ khí", value: "Dragonheart (Legendary Sword)" },
            { label: "Công thức", value: "1 Egg · 6 Bones · 15 Blaze Embers" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-full-8-dai-dojo",
          name: "Tộc Draco & Dojo · Lấy Full 8 Đai Dojo (Trắng → Đen)",
          variantLabel: "Full 8 Đai Dojo",
          variantSortOrder: 7,
          isPrimaryCard: false,
          price: 90_000,
          badgeText: "8 ĐAI",
          shortDescription:
            "Hoàn thành trọn 8 nhiệm vụ Dojo Trainer (Trắng → Đen). Game giới hạn tối đa 3 đai / 12 giờ.",
          description: buildBoostingDescription({
            headline: "Lấy Full 8 Đai Dojo (White → Black Belt)",
            bullets: [
              "Làm tuần tự đủ **8 Đai Dojo** (Trắng → Đen) mở khóa **Draco V1, Súng Rồng và Kiếm Rồng**.",
              "Game giới hạn tối đa **3 đai / 12 giờ**, nên hoàn tất đủ 8 đai mất khoảng 24–48 giờ.",
            ],
            requirement:
              "Đã mở **Sea 3** và **Dragon Talon 500+ Mastery**.",
            slaLabel: "24 – 48 giờ",
          }),
          slaHours: 48,
          slaLabel: "24 – 48 giờ",
          servicePrerequisite:
            "Sea 3 · Dragon Talon 500+ Mastery (game giới hạn 3 đai / 12 giờ)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Hoàn thiện", value: "8 Đai (White → Black Belt)" },
            { label: "Giới hạn game", value: "Tối đa 3 đai / 12 giờ · 24–48h" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
      ],
    },

    // 11. NẠP ROBUX 120H (RATE 25K / 100 ROBUX · MUA NHIỀU GIẢM NHẸ TỐI ĐA ~5%)
    {
      id: "bf_robux_120h",
      variantGroup: "bf-robux-120h",
      title: "Nạp Robux 120h Chính Hãng (Rate 25K / 100R$)",
      shortTitle: "Robux 120h",
      icon: "robux",
      summary:
        "Rate gốc 25K = 100 Robux (chịu thuế 30%, chờ 120h về acc · không hỏi mật khẩu). Gói lớn & mua nhiều giảm nhẹ 1%–4.8%.",
      accentTone: "emerald",
      sortOrderBase: 110,
      packages: [
        {
          slug: "bf-robux-120h-100",
          name: "Robux 120h Chính Hãng · 100 Robux (Rate 25K)",
          variantLabel: "100 Robux",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 25_000,
          badgeText: "25K / 100R$",
          isFeatured: true,
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 50, unit_price: 24_000 }],
          shortDescription:
            "Nhận thực 100 Robux sau 120h (tạo Gamepass 143 R$) — rate chuẩn 25K/100R$. Chọn gói lớn 500R–10.000R giảm nhẹ 1%–4.8%.",
          description: buildRobux120hDescription({
            robuxReceive: 100,
            gamepassPrice: 143,
            priceVnd: 25_000,
            discountLabel: "Rate 25K / 100R$ (mua x50 gói giảm còn 24K/gói)",
          }),
          slaHours: 2,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite:
            "Tạo sẵn Gamepass giá 143 Robux (đã tính thuế 30%) · Không cần mật khẩu",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Rate gốc", value: "25.000 ₫ / 100 Robux" },
            { label: "Giá Gamepass tạo", value: "143 Robux (nhận thực 100 R$)" },
            { label: "Ưu đãi gói lớn", value: "Giảm nhẹ 1% – 4.8% (500R – 10.000R)" },
            { label: "Thời gian về", value: "120 giờ (5 ngày Pending)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-200",
          name: "Robux 120h Chính Hãng · 200 Robux",
          variantLabel: "200 Robux",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 50_000,
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 5, unit_price: 49_000 },
            { min_qty: 25, unit_price: 48_000 },
          ],
          shortDescription:
            "Nhận thực 200 Robux sau 120h (tạo Gamepass 286 R$) — 50K. Mua x5 còn 49K, x25 còn 48K/gói.",
          description: buildRobux120hDescription({
            robuxReceive: 200,
            gamepassPrice: 286,
            priceVnd: 50_000,
            discountLabel: "Mua x5 giảm nhẹ còn 49K · x25 còn 48K/gói",
          }),
          slaHours: 2,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass giá 286 Robux · Không cần mật khẩu",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Nhận thực", value: "200 Robux (Rate 25K/100R$)" },
            { label: "Giá Gamepass tạo", value: "286 Robux (đã trừ thuế 30%)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-500",
          name: "Robux 120h Chính Hãng · 500 Robux (Giảm nhẹ 1%)",
          variantLabel: "500 Robux (-1%)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 124_000,
          originalPrice: 125_000,
          badgeText: "-1%",
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 123_000 },
            { min_qty: 4, unit_price: 122_000 },
          ],
          shortDescription:
            "Nhận thực 500 Robux sau 120h (tạo Gamepass 715 R$) — 124K (gốc 125K). Mua x2 còn 123K, x4 còn 122K.",
          description: buildRobux120hDescription({
            robuxReceive: 500,
            gamepassPrice: 715,
            priceVnd: 124_000,
            discountLabel: "Gói lớn giảm nhẹ 1% (x2 còn 123K · x4 còn 122K/gói)",
          }),
          slaHours: 2,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass giá 715 Robux · Không cần mật khẩu",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Nhận thực", value: "500 Robux (Rate 24.8K/100R$)" },
            { label: "Giá Gamepass tạo", value: "715 Robux (đã trừ thuế 30%)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-1000",
          name: "Robux 120h Chính Hãng · 1.000 Robux (Giảm 2%)",
          variantLabel: "1.000 Robux (-2%)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 245_000,
          originalPrice: 250_000,
          badgeText: "-2%",
          isFeatured: true,
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 243_000 },
            { min_qty: 5, unit_price: 240_000 },
          ],
          shortDescription:
            "Nhận thực 1.000 Robux sau 120h (tạo Gamepass 1.429 R$) — 245K (gốc 250K). Mua x2 còn 243K, x5 còn 240K.",
          description: buildRobux120hDescription({
            robuxReceive: 1_000,
            gamepassPrice: 1_429,
            priceVnd: 245_000,
            discountLabel: "Giảm nhẹ 2% còn 24.5K/100R$ (x2: 243K · x5: 240K)",
          }),
          slaHours: 2,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass giá 1.429 Robux · Không cần mật khẩu",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Nhận thực", value: "1.000 Robux (Rate 24.5K/100R$)" },
            { label: "Giá Gamepass tạo", value: "1.429 Robux (đã trừ thuế 30%)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-2000",
          name: "Robux 120h Chính Hãng · 2.000 Robux (Giảm 3%)",
          variantLabel: "2.000 Robux (-3%)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 485_000,
          originalPrice: 500_000,
          badgeText: "-3%",
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 3, unit_price: 480_000 }],
          shortDescription:
            "Nhận thực 2.000 Robux sau 120h (tạo Gamepass 2.858 R$) — 485K (gốc 500K). Mua x3 còn 480K/gói.",
          description: buildRobux120hDescription({
            robuxReceive: 2_000,
            gamepassPrice: 2_858,
            priceVnd: 485_000,
            discountLabel: "Giảm nhẹ 3% còn 24.25K/100R$ (x3 còn 480K/gói)",
          }),
          slaHours: 3,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass giá 2.858 Robux · Không cần mật khẩu",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Nhận thực", value: "2.000 Robux (Rate 24.25K/100R$)" },
            { label: "Giá Gamepass tạo", value: "2.858 Robux (đã trừ thuế 30%)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-5000",
          name: "Robux 120h Chính Hãng · 5.000 Robux (Giảm 4%)",
          variantLabel: "5.000 Robux (-4%)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 1_200_000,
          originalPrice: 1_250_000,
          badgeText: "-4%",
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 1_190_000 }],
          shortDescription:
            "Nhận thực 5.000 Robux sau 120h (tạo Gamepass 7.143 R$) — 1.200K (gốc 1.250K). Mua x2 còn 1.190K/gói.",
          description: buildRobux120hDescription({
            robuxReceive: 5_000,
            gamepassPrice: 7_143,
            priceVnd: 1_200_000,
            discountLabel: "Giảm nhẹ 4% còn 24K/100R$ (x2 còn 1.190K/gói)",
          }),
          slaHours: 4,
          slaLabel: "30 phút – 3 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass giá 7.143 Robux · Không cần mật khẩu",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Nhận thực", value: "5.000 Robux (Rate 24K/100R$)" },
            { label: "Giá Gamepass tạo", value: "7.143 Robux (đã trừ thuế 30%)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-10000",
          name: "Robux 120h Chính Hãng · 10.000 Robux (Giảm 4.8%)",
          variantLabel: "10.000 Robux (-4.8%)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 2_380_000,
          originalPrice: 2_500_000,
          badgeText: "-4.8%",
          gameServiceType: "item",
          shortDescription:
            "Nhận thực 10.000 Robux sau 120h (tạo Gamepass 14.286 R$) — 2.380K (gốc 2.500K, rate 23.8K/100R$).",
          description: buildRobux120hDescription({
            robuxReceive: 10_000,
            gamepassPrice: 14_286,
            priceVnd: 2_380_000,
            discountLabel: "Giảm 4.8% còn 23.8K/100R$ (tiết kiệm 120.000 ₫)",
          }),
          slaHours: 4,
          slaLabel: "30 phút – 4 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass giá 14.286 Robux · Không cần mật khẩu",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Nhận thực", value: "10.000 Robux (Rate 23.8K/100R$)" },
            { label: "Giá Gamepass tạo", value: "14.286 Robux (đã trừ thuế 30%)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
      ],
    },

    // 12. GAMEPASS BLOX FRUITS (7 GAMEPASS CHÍNH HÃNG · THEO RATE 25K / 100 ROBUX)
    {
      id: "bf_gamepass",
      variantGroup: "bf-gamepass",
      title: "Gamepass Blox Fruits (Gift Trực Tiếp · Rate Robux)",
      shortTitle: "Gamepass BF",
      icon: "gamepass",
      summary:
        "Đủ 7 Gamepass Blox Fruits theo rate 25K/100R$: 2x Boss/Fast Boats (88k), +1 Storage (100k), 2x Money/Mastery (113k), Dark Blade (300k), Fruit Notifier (675k).",
      accentTone: "sky",
      sortOrderBase: 120,
      packages: [
        {
          slug: "bf-gp-dark-blade-yoru",
          name: "Gamepass Blox Fruits · Dark Blade (Kiếm Yoru · 1.200 R$)",
          variantLabel: "Dark Blade (1.200R$)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: calcRobuxItemVnd(1_200),
          badgeText: "7 GAMEPASS",
          isFeatured: true,
          gameServiceType: "item",
          shortDescription:
            "Gift Gamepass Dark Blade (Kiếm Yoru · 1.200 R$) qua Username — không cần mật khẩu.",
          description: buildGiftItemDescription({
            itemTitle: "Gamepass Dark Blade (Kiếm Yoru)",
            robuxCost: 1_200,
            priceVnd: calcRobuxItemVnd(1_200),
            highlights: [
              "Mở khóa kiếm Mythical **Dark Blade (Yoru)** (nâng được Yoru V2 / V3).",
              "Chọn Gift dùng ngay hoặc cất Rương để Trade.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite:
            "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [
            { label: "Đủ 7 Gamepass", value: "88K – 675K (Rate 25K / 100R$)" },
            { label: "Giá gốc game", value: "1.200 Robux" },
            { label: "Hình thức", value: "Gift trực tiếp · Không cần mật khẩu" },
          ],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-2x-mastery",
          name: "Gamepass Blox Fruits · 2x Mastery (450 R$)",
          variantLabel: "2x Mastery (450R$)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(450),
          gameServiceType: "item",
          shortDescription:
            "Gift Gamepass 2x Mastery (450 R$) — nhân đôi tốc độ cày Mastery cho Trái, Kiếm, Súng, Võ.",
          description: buildGiftItemDescription({
            itemTitle: "Gamepass 2x Mastery",
            robuxCost: 450,
            priceVnd: calcRobuxItemVnd(450),
            highlights: [
              "Nhân đôi EXP Mastery vĩnh viễn cho mọi Trái, Kiếm, Súng và Võ.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [
            { label: "Giá gốc game", value: "450 Robux (Rate 25K / 100R$)" },
            { label: "Hiệu lực", value: "Vĩnh viễn trên tài khoản" },
          ],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-2x-money",
          name: "Gamepass Blox Fruits · 2x Money (450 R$)",
          variantLabel: "2x Money (450R$)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(450),
          gameServiceType: "item",
          shortDescription:
            "Gift Gamepass 2x Money (450 R$) — nhân đôi Beli từ Quest, Boss và Sea Beast.",
          description: buildGiftItemDescription({
            itemTitle: "Gamepass 2x Money",
            robuxCost: 450,
            priceVnd: calcRobuxItemVnd(450),
            highlights: [
              "Nhân đôi lượng Beli nhận từ Quest, Boss, Rương và Sea Beast.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [
            { label: "Giá gốc game", value: "450 Robux (Rate 25K / 100R$)" },
            { label: "Hiệu lực", value: "Vĩnh viễn trên tài khoản" },
          ],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-fruit-storage",
          name: "Gamepass Blox Fruits · +1 Fruit Storage (400 R$)",
          variantLabel: "+1 Storage (400R$)",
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
            itemTitle: "Gamepass +1 Fruit Storage",
            robuxCost: 400,
            priceVnd: calcRobuxItemVnd(400),
            highlights: [
              "Tăng thêm **+1 sức chứa** cho mỗi loại Trái trong rương.",
              "Mua nhiều giảm nhẹ: **x3 còn 98K/slot**, **x5 còn 96K/slot**.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [
            { label: "Giá gốc game", value: "400 Robux (Rate 25K / 100R$)" },
            { label: "Mua nhiều", value: "x3: 98K/slot · x5: 96K/slot" },
          ],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-2x-boss-drops",
          name: "Gamepass Blox Fruits · 2x Boss Drops (350 R$)",
          variantLabel: "2x Boss Drops (350R$)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(350),
          gameServiceType: "item",
          shortDescription:
            "Gift Gamepass 2x Boss Drops (350 R$) — nhân đôi tỷ lệ rơi đồ hiếm từ Boss.",
          description: buildGiftItemDescription({
            itemTitle: "Gamepass 2x Boss Drops Chance",
            robuxCost: 350,
            priceVnd: calcRobuxItemVnd(350),
            highlights: [
              "Nhân đôi tỷ lệ rơi vũ khí và phụ kiện hiếm từ Boss trên cả 3 Sea.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [
            { label: "Giá gốc game", value: "350 Robux (Rate 25K / 100R$)" },
          ],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-fast-boats",
          name: "Gamepass Blox Fruits · Fast Boats (350 R$)",
          variantLabel: "Fast Boats (350R$)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(350),
          gameServiceType: "item",
          shortDescription:
            "Gift Gamepass Fast Boats (350 R$) — mở khóa thuyền Miracle & Sentinel siêu tốc.",
          description: buildGiftItemDescription({
            itemTitle: "Gamepass Fast Boats (Thuyền Nhanh)",
            robuxCost: 350,
            priceVnd: calcRobuxItemVnd(350),
            highlights: [
              "Mở thuyền tốc độ cao (Miracle & The Sentinel) săn Sea Event, Mirage & Đảo Cáo cực nhanh.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [
            { label: "Giá gốc game", value: "350 Robux (Rate 25K / 100R$)" },
          ],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-fruit-notifier",
          name: "Gamepass Blox Fruits · Fruit Notifier (2.700 R$)",
          variantLabel: "Fruit Notifier (2.700R$)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: calcRobuxItemVnd(2_700),
          badgeText: "2.700 R$",
          gameServiceType: "item",
          shortDescription:
            "Gift Gamepass Fruit Notifier (2.700 R$) — định vị khoảng cách khi Trái Ác Quỷ xuất hiện.",
          description: buildGiftItemDescription({
            itemTitle: "Gamepass Fruit Notifier (Định Vị Trái Ác Quỷ)",
            robuxCost: 2_700,
            priceVnd: calcRobuxItemVnd(2_700),
            highlights: [
              "Báo âm thanh & khoảng cách (mét) ngay khi Trái Ác Quỷ mọc trên bản đồ.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [
            { label: "Giá gốc game", value: "2.700 Robux (Rate 25K / 100R$)" },
          ],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
      ],
    },

    // 13. TRÁI ÁC QUỶ VĨNH VIỄN MYTHICAL (13 TRÁI · THEO RATE 25K / 100 ROBUX)
    {
      id: "bf_perm_fruits_mythical",
      variantGroup: "bf-perm-fruits-mythical",
      title: "Trái Vĩnh Viễn Mythical (Dragon, Kitsune, Yeti, Dough...)",
      shortTitle: "Perm Mythical",
      icon: "perm_fruit",
      summary:
        "13 Trái Vĩnh Viễn Mythical theo rate 25K/100R$: Gravity (575k) đến Kitsune/Control (1.000k) và Dragon (1.250k).",
      accentTone: "rose",
      sortOrderBase: 130,
      packages: [
        createPermFruitPackage({
          slug: "bf-perm-dragon",
          fruitLabel: "Dragon",
          vnLabel: "Rồng Đông / Tây",
          rarity: "Mythical",
          robuxCost: 5_000,
          roleSummary: "Trái Mythical đỉnh cao Update Rồng (chọn hóa thân Đông / Tây)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          isFeatured: true,
          badgeText: "MYTHICAL · 13 TRÁI",
        }),
        createPermFruitPackage({
          slug: "bf-perm-kitsune",
          fruitLabel: "Kitsune",
          vnLabel: "Cáo Chín Đuôi",
          rarity: "Mythical",
          robuxCost: 4_000,
          roleSummary: "Tốc độ chạy cực nhanh, PvP & săn biển hàng đầu",
          variantSortOrder: 1,
          isFeatured: true,
        }),
        createPermFruitPackage({
          slug: "bf-perm-control",
          fruitLabel: "Control",
          vnLabel: "Kiểm Soát",
          rarity: "Mythical",
          robuxCost: 4_000,
          roleSummary: "Trái Mythical khống chế vùng Room đặc trưng",
          variantSortOrder: 2,
        }),
        createPermFruitPackage({
          slug: "bf-perm-yeti",
          fruitLabel: "Yeti",
          vnLabel: "Người Tuyết",
          rarity: "Mythical",
          robuxCost: 3_000,
          roleSummary: "Hóa hình Yeti công thủ toàn diện, đi trên mặt nước",
          variantSortOrder: 3,
        }),
        createPermFruitPackage({
          slug: "bf-perm-leopard",
          fruitLabel: "Leopard / Tiger",
          vnLabel: "Báo",
          rarity: "Mythical",
          robuxCost: 3_000,
          roleSummary: "Chuyên spam chiêu tốc độ cao trong PvP và săn Bounty",
          variantSortOrder: 4,
        }),
        createPermFruitPackage({
          slug: "bf-perm-spirit",
          fruitLabel: "Spirit",
          vnLabel: "Linh Hồn",
          rarity: "Mythical",
          robuxCost: 2_550,
          roleSummary: "Sát thương nổ diện rộng kèm triệu hồi tinh linh hỗ trợ",
          variantSortOrder: 5,
        }),
        createPermFruitPackage({
          slug: "bf-perm-gas",
          fruitLabel: "Gas",
          vnLabel: "Khí Gas",
          rarity: "Mythical",
          robuxCost: 2_500,
          roleSummary: "Trái hệ Elemental Mythical có dạng biến hình đánh tay mạnh",
          variantSortOrder: 6,
        }),
        createPermFruitPackage({
          slug: "bf-perm-venom",
          fruitLabel: "Venom",
          vnLabel: "Độc",
          rarity: "Mythical",
          robuxCost: 2_450,
          roleSummary: "Rút máu độc liên tục, mạnh cả farm Boss lẫn PvP",
          variantSortOrder: 7,
        }),
        createPermFruitPackage({
          slug: "bf-perm-shadow",
          fruitLabel: "Shadow",
          vnLabel: "Bóng Tối",
          rarity: "Mythical",
          robuxCost: 2_425,
          roleSummary: "Combo dồn sát thương cao kết hợp hồi máu từ thanh Umbra",
          variantSortOrder: 8,
        }),
        createPermFruitPackage({
          slug: "bf-perm-dough",
          fruitLabel: "Dough",
          vnLabel: "Mochi / Bột",
          rarity: "Mythical",
          robuxCost: 2_400,
          roleSummary: "Ông vua combo PvP khi thức tỉnh đủ chiêu V2",
          variantSortOrder: 9,
        }),
        createPermFruitPackage({
          slug: "bf-perm-trex",
          fruitLabel: "T-Rex",
          vnLabel: "Khủng Long",
          rarity: "Mythical",
          robuxCost: 2_350,
          roleSummary: "Đánh thường M1 diện rộng, cực khỏe cả farm lẫn PvP",
          variantSortOrder: 10,
        }),
        createPermFruitPackage({
          slug: "bf-perm-mammoth",
          fruitLabel: "Mammoth",
          vnLabel: "Voi Ma Mút",
          rarity: "Mythical",
          robuxCost: 2_350,
          roleSummary: "Giảm sát thương cực trâu, chuyên săn Sea Beast & Leviathan",
          variantSortOrder: 11,
        }),
        createPermFruitPackage({
          slug: "bf-perm-gravity",
          fruitLabel: "Gravity",
          vnLabel: "Trọng Lực",
          rarity: "Mythical",
          robuxCost: 2_300,
          roleSummary: "Gọi thiên thạch diện rộng sau bản cập nhật làm lại Gravity",
          variantSortOrder: 12,
        }),
      ],
    },

    // 14. TRÁI ÁC QUỶ VĨNH VIỄN FARM & PHỔ THÔNG (20 TRÁI · THEO RATE 25K / 100 ROBUX)
    {
      id: "bf_perm_fruits_farm",
      variantGroup: "bf-perm-fruits-farm",
      title: "Trái Vĩnh Viễn Farm & Legendary (Buddha, Portal, Magma, Light...)",
      shortTitle: "Perm Farm & Legend",
      icon: "perm_fruit",
      summary:
        "20 Trái Vĩnh Viễn từ Rocket (13k), Flame (138k), Magma (325k), Buddha (413k), Portal (500k) đến Blizzard (563k) — theo rate 25K/100R$.",
      accentTone: "indigo",
      sortOrderBase: 150,
      packages: [
        createPermFruitPackage({
          slug: "bf-perm-buddha",
          fruitLabel: "Buddha",
          vnLabel: "Phật Tổ",
          rarity: "Legendary",
          robuxCost: 1_650,
          roleSummary: "Trái farm Level, kéo Raid & săn Boss số 1 Blox Fruits",
          variantSortOrder: 0,
          isPrimaryCard: true,
          isFeatured: true,
          badgeText: "20 TRÁI PERM",
        }),
        createPermFruitPackage({
          slug: "bf-perm-portal",
          fruitLabel: "Portal",
          vnLabel: "Cổng Dịch Chuyển",
          rarity: "Legendary",
          robuxCost: 2_000,
          roleSummary: "Dịch chuyển tức thời khắp đảo & trùm đi săn Bounty PvP",
          variantSortOrder: 1,
          isFeatured: true,
        }),
        createPermFruitPackage({
          slug: "bf-perm-magma",
          fruitLabel: "Magma",
          vnLabel: "Dung Nham",
          rarity: "Rare",
          robuxCost: 1_300,
          roleSummary: "Vua săn Sea Beast & kiếm Beli nhanh nhất game khi thức tỉnh V2",
          variantSortOrder: 2,
        }),
        createPermFruitPackage({
          slug: "bf-perm-light",
          fruitLabel: "Light",
          vnLabel: "Ánh Sáng",
          rarity: "Rare",
          robuxCost: 1_100,
          roleSummary: "Bay nhanh nhất Sea 1–2, có kiếm ánh sáng M1 farm cực mượt",
          variantSortOrder: 3,
        }),
        createPermFruitPackage({
          slug: "bf-perm-blizzard",
          fruitLabel: "Blizzard",
          vnLabel: "Bão Tuyết",
          rarity: "Legendary",
          robuxCost: 2_250,
          roleSummary: "Chiêu V gọi bão tuyết diện rộng cực mạnh khi đi Raid & Trial",
          variantSortOrder: 4,
        }),
        createPermFruitPackage({
          slug: "bf-perm-pain",
          fruitLabel: "Pain",
          vnLabel: "Đau Đớn / Paw",
          rarity: "Legendary",
          robuxCost: 2_200,
          roleSummary: "Sát thương tầm xa tốc độ cao cho người chơi kỹ năng",
          variantSortOrder: 5,
        }),
        createPermFruitPackage({
          slug: "bf-perm-rumble",
          fruitLabel: "Rumble / Lightning",
          vnLabel: "Sấm Sét",
          rarity: "Legendary",
          robuxCost: 2_100,
          roleSummary: "Khống chế choáng mạnh, ghép Sword Main PvP cực tốt",
          variantSortOrder: 6,
        }),
        createPermFruitPackage({
          slug: "bf-perm-phoenix",
          fruitLabel: "Phoenix",
          vnLabel: "Phượng Hoàng",
          rarity: "Legendary",
          robuxCost: 2_000,
          roleSummary: "Hồi máu đồng đội, bay vô hạn khi thức tỉnh V2",
          variantSortOrder: 7,
        }),
        createPermFruitPackage({
          slug: "bf-perm-sound",
          fruitLabel: "Sound",
          vnLabel: "Âm Thanh",
          rarity: "Legendary",
          robuxCost: 1_900,
          roleSummary: "Buff tốc độ & sát thương toàn đội khi đi Raid / Sea Event",
          variantSortOrder: 8,
        }),
        createPermFruitPackage({
          slug: "bf-perm-spider",
          fruitLabel: "Spider",
          vnLabel: "Nhện",
          rarity: "Legendary",
          robuxCost: 1_800,
          roleSummary: "Đu tơ linh hoạt và chiêu V2 tầm bắn rất xa",
          variantSortOrder: 9,
        }),
        createPermFruitPackage({
          slug: "bf-perm-creation",
          fruitLabel: "Creation",
          vnLabel: "Kiến Tạo / Barrier",
          rarity: "Legendary",
          robuxCost: 1_750,
          roleSummary: "Bản nâng cấp tạo công trình phòng thủ & combo thú vị",
          variantSortOrder: 10,
        }),
        createPermFruitPackage({
          slug: "bf-perm-love",
          fruitLabel: "Love",
          vnLabel: "Tình Yêu",
          rarity: "Legendary",
          robuxCost: 1_700,
          roleSummary: "Gọi bạn đồng hành Besto Friendo & cưỡi Hồng Hạc né đòn",
          variantSortOrder: 11,
        }),
        createPermFruitPackage({
          slug: "bf-perm-quake",
          fruitLabel: "Quake",
          vnLabel: "Chấn Động",
          rarity: "Legendary",
          robuxCost: 1_500,
          roleSummary: "Gọi sóng thần diện rộng, phá Ken cực khỏe ở dạng V2",
          variantSortOrder: 12,
        }),
        createPermFruitPackage({
          slug: "bf-perm-ghost",
          fruitLabel: "Ghost",
          vnLabel: "Ma / Revive",
          rarity: "Rare",
          robuxCost: 1_275,
          roleSummary: "Tự hồi sinh 50% máu một lần kèm gọi phân thân Ghost Busters",
          variantSortOrder: 13,
        }),
        createPermFruitPackage({
          slug: "bf-perm-rubber",
          fruitLabel: "Rubber",
          vnLabel: "Cao Su",
          rarity: "Rare",
          robuxCost: 1_200,
          roleSummary: "Miễn nhiễm sát thương súng & điện (Rumble), có dạng Gear 2",
          variantSortOrder: 14,
        }),
        createPermFruitPackage({
          slug: "bf-perm-dark",
          fruitLabel: "Dark",
          vnLabel: "Bóng Đêm",
          rarity: "Uncommon",
          robuxCost: 950,
          roleSummary: "Hỗ trợ giữ chân đối thủ cho combo Sword Main PvP",
          variantSortOrder: 15,
        }),
        createPermFruitPackage({
          slug: "bf-perm-ice",
          fruitLabel: "Ice",
          vnLabel: "Băng",
          rarity: "Uncommon",
          robuxCost: 750,
          roleSummary: "Đóng băng toàn bộ combo mặt đất & tự đóng băng nước để đi bộ",
          variantSortOrder: 16,
        }),
        createPermFruitPackage({
          slug: "bf-perm-flame",
          fruitLabel: "Flame",
          vnLabel: "Lửa",
          rarity: "Uncommon",
          robuxCost: 550,
          roleSummary: "Dễ chơi, chiêu rộng & thức tỉnh V2 giá rẻ cho người mới",
          variantSortOrder: 17,
        }),
        createPermFruitPackage({
          slug: "bf-perm-blade",
          fruitLabel: "Blade",
          vnLabel: "Lưỡi Kiếm / Chop",
          rarity: "Common",
          robuxCost: 100,
          roleSummary: "Miễn nhiễm hoàn toàn sát thương Kiếm — chuyên chống Sword Main",
          variantSortOrder: 18,
        }),
        createPermFruitPackage({
          slug: "bf-perm-rocket",
          fruitLabel: "Rocket",
          vnLabel: "Tên Lửa",
          rarity: "Common",
          robuxCost: 50,
          roleSummary: "Trái Vĩnh Viễn giá rẻ nhất (50 Robux) để đổi nhanh hoặc làm quà Trade",
          variantSortOrder: 19,
        }),
      ],
    },
    // 15. ACC RANDOM BLOX FRUITS (3 PHÂN KHÚC MINI 9K · PRO 29K · ULTRA 49K · GIAO TỰ ĐỘNG 24/7)
    {
      id: "bf_acc_random",
      variantGroup: "bf-acc-random",
      title: "Acc Random Blox Fruits (Mini · Pro · Ultra)",
      shortTitle: "Acc Random BF",
      icon: "acc_random",
      summary:
        "3 hạng túi mù Acc Blox Fruits giao tự động TK|MK 24/7 từ kho: Mini (9K), Pro (29K), Ultra (49K) — mua nhiều giảm nhẹ.",
      accentTone: "emerald",
      sortOrderBase: 90,
      packages: [
        {
          slug: "bf-acc-random-mini-9k",
          name: "Acc Random Blox Fruits · Hạng Mini (9K)",
          variantLabel: "Mini (9K)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 9_000,
          badgeText: "3 HẠNG · 24/7",
          isFeatured: true,
          productMode: "paid_auto",
          gameServiceType: "account_random",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 10, unit_price: 8_000 }],
          shortDescription:
            "Acc Random Blox Fruits hạng Mini (9K) — nhận TK|MK tự động 24/7 ngay sau khi thanh toán. Mua từ x10 còn 8K/acc.",
          description: [
            "- Giao **TK | MK tự động 24/7** ngay trong mục Đơn hàng sau khi thanh toán.",
            "- Hạng **Mini (9K)** phù hợp thử vận may acc phụ / khởi đầu theo lô kho shop nạp.",
            "- Mua từ **10 acc trở lên** giảm nhẹ còn **8.000 ₫/acc**.",
          ].join("\n"),
          slaHours: 0,
          slaLabel: "",
          servicePrerequisite: "",
          prePurchaseNote: DEFAULT_ACC_RANDOM_NOTE,
          customSpecs: [
            { label: "Phân khúc", value: "Mini (9K) · Pro (29K) · Ultra (49K)" },
            { label: "Giao hàng", value: "Tự động TK|MK 24/7 từ kho" },
            { label: "Mua nhiều", value: "x10 trở lên: 8K/acc" },
          ],
          serviceFields: [],
        },
        {
          slug: "bf-acc-random-pro-29k",
          name: "Acc Random Blox Fruits · Hạng Pro (29K)",
          variantLabel: "Pro (29K)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 29_000,
          badgeText: "PHỔ BIẾN",
          isFeatured: true,
          productMode: "paid_auto",
          gameServiceType: "account_random",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 3, unit_price: 28_000 },
            { min_qty: 5, unit_price: 27_000 },
          ],
          shortDescription:
            "Acc Random Blox Fruits hạng Pro (29K) — phân khúc tầm trung giao tự động TK|MK 24/7. Mua x3 còn 28K, x5 còn 27K.",
          description: [
            "- Giao **TK | MK tự động 24/7** ngay trong mục Đơn hàng sau khi thanh toán.",
            "- Hạng **Pro (29K)** thuộc phân khúc tầm trung (acc có sẵn Level / Võ / Kiếm hoặc Trái tùy lô kho shop nạp).",
            "- Mua nhiều giảm nhẹ: **x3 còn 28K/acc**, **x5 còn 27K/acc**.",
          ].join("\n"),
          slaHours: 0,
          slaLabel: "",
          servicePrerequisite: "",
          prePurchaseNote: DEFAULT_ACC_RANDOM_NOTE,
          customSpecs: [
            { label: "Phân khúc", value: "Acc Random Pro (29K)" },
            { label: "Giao hàng", value: "Tự động TK|MK 24/7 từ kho" },
            { label: "Mua nhiều", value: "x3: 28K · x5: 27K/acc" },
          ],
          serviceFields: [],
        },
        {
          slug: "bf-acc-random-ultra-49k",
          name: "Acc Random Blox Fruits · Hạng Ultra (49K)",
          variantLabel: "Ultra (49K)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 49_000,
          badgeText: "ULTRA",
          productMode: "paid_auto",
          gameServiceType: "account_random",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 3, unit_price: 47_000 },
            { min_qty: 5, unit_price: 46_000 },
          ],
          shortDescription:
            "Acc Random Blox Fruits hạng Ultra (49K) — phân khúc cao cấp giao tự động TK|MK 24/7. Mua x3 còn 47K, x5 còn 46K.",
          description: [
            "- Giao **TK | MK tự động 24/7** ngay trong mục Đơn hàng sau khi thanh toán.",
            "- Hạng **Ultra (49K)** là phân khúc cao cấp nhất (tùy lô kho shop nạp: acc Max Level, CDK / Godhuman / V4 hoặc Trái giá trị).",
            "- Mua nhiều giảm nhẹ: **x3 còn 47K/acc**, **x5 còn 46K/acc**.",
          ].join("\n"),
          slaHours: 0,
          slaLabel: "",
          servicePrerequisite: "",
          prePurchaseNote: DEFAULT_ACC_RANDOM_NOTE,
          customSpecs: [
            { label: "Phân khúc", value: "Acc Random Ultra (49K)" },
            { label: "Giao hàng", value: "Tự động TK|MK 24/7 từ kho" },
            { label: "Mua nhiều", value: "x3: 47K · x5: 46K/acc" },
          ],
          serviceFields: [],
        },
      ],
    },
  ] as const;

const RAW_GROUP_BY_ID = new Map<string, BloxFruitsServiceGroupSeed>(
  RAW_BLOX_FRUITS_TEMPLATE_GROUPS.map((g) => [g.id, g])
);

function mustRawGroup(id: string): BloxFruitsServiceGroupSeed {
  const found = RAW_GROUP_BY_ID.get(id);
  if (!found) {
    throw new Error(`Missing raw Blox Fruits template group: ${id}`);
  }
  return found;
}

function mergeTemplateGroups(opts: {
  id: string;
  variantGroup: string;
  title: string;
  shortTitle: string;
  icon: BloxFruitsGroupIconKey;
  summary: string;
  accentTone: BloxFruitsServiceGroupSeed["accentTone"];
  sortOrderBase: number;
  primarySlug: string;
  badgeText?: string;
  sourceGroupIds: readonly string[];
}): BloxFruitsServiceGroupSeed {
  const allPackages = opts.sourceGroupIds.flatMap((gid) => mustRawGroup(gid).packages);
  const primary = allPackages.find((p) => p.slug === opts.primarySlug);
  const ordered = primary
    ? [primary, ...allPackages.filter((p) => p.slug !== opts.primarySlug)]
    : [...allPackages];

  return {
    id: opts.id,
    variantGroup: opts.variantGroup,
    title: opts.title,
    shortTitle: opts.shortTitle,
    icon: opts.icon,
    summary: opts.summary,
    accentTone: opts.accentTone,
    sortOrderBase: opts.sortOrderBase,
    packages: ordered.map((pkg, idx) => ({
      ...pkg,
      variantSortOrder: idx,
      isPrimaryCard: idx === 0,
      ...(idx === 0 && opts.badgeText ? { badgeText: opts.badgeText } : {}),
    })),
  };
}

/**
 * 6 thẻ siêu gọn chuẩn lưới 3×2 (PC) / 2×3 (Mobile) — 0 thẻ lẻ hàng:
 * - Hàng 1 (3 thẻ Cày Thuê): Cày Cơ Bản (19 gói) · Vũ Khí & Võ (15 gói) · Tộc V1–V4, Draco & Boss (29 gói)
 * - Hàng 2 (3 thẻ Acc & Robux/Gift): Acc Random Mini/Pro/Ultra (3 gói) · Robux 120h (7 gói) · Gamepass & Trái Vĩnh Viễn (40 gói)
 * Toàn bộ 110 slug cũ được giữ nguyên 100% + thêm 3 slug Acc Random mới = 113 gói.
 */
export const BLOX_FRUITS_TEMPLATE_GROUPS: readonly BloxFruitsServiceGroupSeed[] = [
  // Hàng 1 — Cày Thuê Blox Fruits (Gom gọn chỉ còn 3 mục lớn rõ ràng)
  mergeTemplateGroups({
    id: "bf_cay_co_ban",
    variantGroup: "bf-cay-co-ban",
    title: "Cày Cơ Bản (Combo · Level · Mastery · Beli · Raid)",
    shortTitle: "Cày Cơ Bản",
    icon: "level",
    summary:
      "19 gói: Combo A–Z 160K, 5 mốc Cày Level (25k–70k), 4 mốc Mastery (15k–90k), Beli 5M–100M, Fragment 5K–20K & Raid V2 (35k–45k).",
    accentTone: "blue",
    sortOrderBase: 10,
    primarySlug: "bf-combo-tron-goi-70k",
    badgeText: "19 GÓI",
    sourceGroupIds: [
      "bf_combo_70k",
      "bf_cay_level",
      "bf_cay_mastery",
      "bf_beli_fragment",
      "bf_raid_trai",
    ],
  }),
  mergeTemplateGroups({
    id: "bf_vu_khi_vo_levi",
    variantGroup: "bf-vu-khi-vo-levi",
    title: "Cày Vũ Khí Hiếm, Võ & Săn Tim Leviathan",
    shortTitle: "Vũ Khí, Võ & Tim",
    icon: "weapons",
    summary:
      "15 gói: CDK, Yama, Tushita, Mỏ Neo, TTK, Soul Guitar, Fox Lamp, Full Đảo Cáo, Yoru V2/V3, Godhuman, Sanguine Art, Kéo Tim Tiki/Hydra & Nguyệt Thạch.",
    accentTone: "rose",
    sortOrderBase: 40,
    primarySlug: "bf-lay-cdk",
    badgeText: "15 GÓI",
    sourceGroupIds: ["bf_vu_khi_dao_cao", "bf_nhiem_vu_vat_pham"],
  }),
  mergeTemplateGroups({
    id: "bf_toc_boss_draco",
    variantGroup: "bf-toc-boss-draco",
    title: "Up Tộc V1–V4, Tộc Draco & Đánh Boss",
    shortTitle: "Tộc, Draco & Boss",
    icon: "race_v4",
    summary:
      "29 gói: Đủ Tộc V1/V2/V3 từ 5k, Gạt cần A–Z (45k), 1–3 Gear & Full Gear Thường/Cyborg, Rip Indra, Dough King + trọn bộ Tộc Draco V1–V4, Súng/Kiếm Rồng & 8 Đai Dojo.",
    accentTone: "sky",
    sortOrderBase: 70,
    primarySlug: "bf-gat-can-a-z",
    badgeText: "29 GÓI",
    sourceGroupIds: ["bf_toc_v4_boss", "bf_lay_toc_v1_v3", "bf_toc_draco"],
  }),

  // Hàng 2 — Acc Random (Giao Tự Động 24/7) · Robux 120h · Gamepass & Trái Vĩnh Viễn
  mustRawGroup("bf_acc_random"),
  mustRawGroup("bf_robux_120h"),
  mergeTemplateGroups({
    id: "bf_gamepass_perm",
    variantGroup: "bf-gamepass-perm",
    title: "Gamepass & Trái Vĩnh Viễn Blox Fruits",
    shortTitle: "Gamepass & Perm",
    icon: "perm_fruit",
    summary:
      "40 món Gift qua Username theo rate 25K/100R$: đủ 7 Gamepass (88k–675k) + 33 Trái Vĩnh Viễn từ Rocket (13k), Buddha (413k) đến Kitsune (1.000k), Dragon (1.250k).",
    accentTone: "indigo",
    sortOrderBase: 130,
    primarySlug: "bf-gp-dark-blade-yoru",
    badgeText: "40 MÓN GIFT",
    sourceGroupIds: [
      "bf_gamepass",
      "bf_perm_fruits_mythical",
      "bf_perm_fruits_farm",
    ],
  }),
] as const;

export const BLOX_FRUITS_ALL_PACKAGES: readonly (BloxFruitsServicePackageSeed & {
  groupId: string;
  groupTitle: string;
  groupMinPrice: number;
  groupPackageCount: number;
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

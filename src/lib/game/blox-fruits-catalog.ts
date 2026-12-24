import type {
  GameServiceType,
  ProductCustomSpecItem,
  ServiceFieldConfig,
  VolumeTierConfig,
} from "@/lib/supabase/types";

export const BLOX_FRUITS_CATEGORY_SLUG = "roblox-blox-fruits";
export const ROBUX_RATE_VND_PER_100 = 20_000;
export const ROBUX_RATE_VND_PER_UNIT = 200;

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
  gameServiceType?: Extract<GameServiceType, "boosting" | "item">;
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

const DEFAULT_ROBUX_120H_NOTE =
  "Vui lòng tạo sẵn Gamepass đúng giá yêu cầu (đã tính thuế 30% của Roblox) và bật công khai (Item for Sale) trước khi đặt. Shop mua Gamepass trong 15 phút – 2 giờ; Roblox tự duyệt và cộng Robux về tài khoản sau đúng 120 giờ (5 ngày). Không cần mật khẩu tài khoản.";

const DEFAULT_GIFT_ITEM_NOTE =
  "Đơn Gift Gamepass / Trái Vĩnh Viễn chỉ cần đúng Username Roblox — tuyệt đối KHÔNG hỏi mật khẩu. Shop sẽ kết bạn / gửi link VIP server hoặc giao trực tiếp trong khung 08:00 – 23:00 (GMT+7) và chụp ảnh bàn giao tại Hóa đơn.";

function buildRobux120hDescription(opts: {
  robuxReceive: number;
  gamepassPrice: number;
  priceVnd: number;
  discountLabel?: string;
}): string {
  const receiveFmt = opts.robuxReceive.toLocaleString("vi-VN");
  const gpFmt = opts.gamepassPrice.toLocaleString("vi-VN");
  const vndFmt = opts.priceVnd.toLocaleString("vi-VN");
  return [
    `## Nạp ${receiveFmt} Robux 120h Chính Hãng (${vndFmt} ₫)`,
    "",
    `- Nhận thực tế **${receiveFmt} Robux** vào tài khoản Roblox sau 120 giờ (5 ngày Pending chuẩn của Roblox).`,
    `- **Chịu thuế 30%:** Khách tạo 1 Gamepass trong game của mình với giá bán đúng **${gpFmt} Robux** (Roblox trừ 30% thuế, bạn nhận trọn **${receiveFmt} Robux**).`,
    `- Rate gốc **20.000 ₫ / 100 Robux** (${ROBUX_RATE_VND_PER_UNIT.toLocaleString("vi-VN")} ₫ / 1 Robux)${opts.discountLabel ? ` · **${opts.discountLabel}**` : ""}.`,
    "- **An toàn 100%:** Không cần mật khẩu, không đăng nhập vào tài khoản Roblox của bạn.",
    "",
    "### Hướng dẫn đặt hàng nhanh",
    `1. Vào **Create → Experiences → Passes** trên Roblox và tạo 1 Gamepass đặt giá **${gpFmt} Robux** (bật *Item for Sale*).`,
    "2. Dán đúng **Username Roblox** và **Link Gamepass** vào form đặt đơn.",
    "3. Shop mua Gamepass trong **15 phút – 2 giờ** và gửi ảnh xác nhận tại Hóa đơn. Kiểm tra tại mục *My Transactions → Pending Robux*.",
  ].join("\n");
}

function buildGiftItemDescription(opts: {
  itemTitle: string;
  robuxCost: number;
  priceVnd: number;
  highlights: readonly string[];
}): string {
  const robuxFmt = opts.robuxCost.toLocaleString("vi-VN");
  const vndFmt = opts.priceVnd.toLocaleString("vi-VN");
  return [
    `## ${opts.itemTitle} — ${robuxFmt} Robux (${vndFmt} ₫)`,
    "",
    `- Giá niêm yết trong game: **${robuxFmt} Robux** · Tính đúng theo rate **20K / 100 Robux** (**${vndFmt} ₫**).`,
    ...opts.highlights.map((line) => `- ${line}`),
    "",
    "### Quy trình Gift an toàn (Không hỏi mật khẩu)",
    "- Chỉ cần điền đúng **Username Roblox** nhận quà và ghi chú chọn **Gift dùng ngay** hay **Cất rương (Store in Inventory)**.",
    "- Shop liên hệ qua **Chat hỗ trợ / Hóa đơn** để vào chung server Gift trực tiếp trong **10 – 45 phút** (khung giờ 08:00 – 23:00 GMT+7).",
    "- Hoàn tất có **ảnh chụp màn hình Gift thành công** lưu vĩnh viễn tại Hóa đơn.",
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
  const price = opts.robuxCost * ROBUX_RATE_VND_PER_UNIT;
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
    shortDescription: `Gift Trái Vĩnh Viễn Perm ${opts.fruitLabel} (${opts.vnLabel} · ${robuxFmt} Robux) trực tiếp qua Username — đổi trái không giới hạn vĩnh viễn.`,
    description: buildGiftItemDescription({
      itemTitle: `Trái Vĩnh Viễn Perm ${opts.fruitLabel} (${opts.vnLabel})`,
      robuxCost: opts.robuxCost,
      priceVnd: price,
      highlights: [
        `Độ hiếm: **${opts.rarity}** · ${opts.roleSummary}.`,
        "Sở hữu **Permanent Fruit** cho phép trang bị lại bất kỳ lúc nào tại Blox Fruit Dealer mà không bị mất trái khi đổi sang trái khác.",
        "Hỗ trợ **Gift kích hoạt trực tiếp** hoặc **Store vào Rương để Trade** theo yêu cầu.",
      ],
    }),
    slaHours: 2,
    slaLabel: "10 – 45 phút",
    servicePrerequisite:
      "Chỉ cần Username Roblox · Không hỏi mật khẩu (ghi rõ Gift thẳng hay bỏ Rương)",
    prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
    customSpecs: [
      { label: "Giá gốc game", value: `${robuxFmt} Robux (Rate 20K/100R$)` },
      { label: "Độ hiếm", value: opts.rarity },
      { label: "Hình thức", value: "Gift trực tiếp · Không cần mật khẩu" },
      { label: "Thời gian", value: "10 – 45 phút (08:00 – 23:00)" },
    ],
    serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
  };
}

const DEFAULT_BOOSTING_NOTE =
  "Không đăng nhập vào game khi đơn đang ở trạng thái Đang xử lý để tránh văng phiên cày. Sau khi nhận ảnh bàn giao tại mục Đơn hàng, hãy đổi mật khẩu tài khoản Roblox.";

function buildBoostingDescription(opts: {
  headline: string;
  bullets: readonly string[];
  requirement: string;
  slaLabel: string;
}): string {
  return [
    `## ${opts.headline}`,
    "",
    ...opts.bullets.map((line) => `- ${line}`),
    "",
    "### Điều kiện trước khi đặt",
    `- ${opts.requirement}`,
    `- Thời gian xử lý dự kiến: **${opts.slaLabel}** (có thể thay đổi tùy lịch đơn trong ngày hoặc sự kiện xuất hiện trong game).`,
    "",
    "### Lưu ý bàn giao & bảo mật",
    "- Mật khẩu và mã dự phòng 2FA được che kín, không lưu tạm trên trình duyệt.",
    "- Không đăng nhập vào game trong lúc đơn đang ở trạng thái **Đang xử lý**.",
    "- Khi hoàn tất, shop gửi **ảnh chụp kết quả trực tiếp tại Hóa đơn** để bạn đối chiếu và đổi mật khẩu.",
  ].join("\n");
}

const RAW_BLOX_FRUITS_TEMPLATE_GROUPS: readonly BloxFruitsServiceGroupSeed[] =
  [
    // 1. COMBO 105K (+50% từ 70K)
    {
      id: "bf_combo_70k",
      variantGroup: null,
      title: "Combo Cày Thuê Trọn Gói 105K",
      shortTitle: "Combo 105K",
      icon: "combo",
      summary:
        "Lv 1→Max (2800) + Soul Guitar + CDK + Godhuman + Gạt Cần + 1 Tộc V4 Full Gear (tộc thường ngẫu nhiên).",
      accentTone: "amber",
      sortOrderBase: 10,
      packages: [
        {
          slug: "bf-combo-tron-goi-70k",
          name: "Combo Blox Fruits A–Z 105K (Max Lv + CDK + Soul Guitar + Godhuman + V4 Full Gear)",
          variantLabel: "Combo A–Z 105K",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 105_000,
          originalPrice: 230_000,
          badgeText: "COMBO 105K",
          isFeatured: true,
          shortDescription:
            "Trọn gói Lv 1 → Max (2800), Soul Guitar, CDK, Godhuman, Gạt cần và 1 Tộc V4 Full Gear (tộc thường ngẫu nhiên).",
          description: buildBoostingDescription({
            headline: "Combo Cày Thuê Blox Fruits A–Z (105.000 ₫)",
            bullets: [
              "Cày cấp từ **Lv 1 → Lv Max 2800** qua đủ Sea 1, Sea 2 và Sea 3 (chưa bao gồm nhiệm vụ ẩn 2800→3000).",
              "Hoàn thiện bộ trang bị cơ bản cuối game: **Song Kiếm Oden (CDK)**, **Soul Guitar** và **Võ Godhuman**.",
              "Thực hiện **Gạt cần mở Temple of Time** và nâng **1 Tộc V4 Full Gear** (áp dụng cho tộc thường ngẫu nhiên: Người / Thỏ / Cá / Thiên Thần).",
              "Mức giá gộp tiết kiệm hơn so với đặt riêng lẻ từng hạng mục.",
            ],
            requirement:
              "Nhận tài khoản từ Lv 1 trở lên. Nếu bật xác minh 2 bước (2FA), vui lòng điền 2–3 Mã dự phòng (Backup Code).",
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
            { label: "Thời gian", value: "24 – 72 giờ · Gửi ảnh bàn giao" },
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
        "5 mốc: Lv 1→700 (15k), 700→1500 (23k), 1500→Max 2800 (23k), Lv 1→Max (45k) và Nhiệm vụ ẩn 2800→3000 (45k).",
      accentTone: "blue",
      sortOrderBase: 20,
      packages: [
        {
          slug: "bf-cay-level-1-max",
          name: "Cày Level Blox Fruits · Level 1 → Max (2800)",
          variantLabel: "Level 1 → Max",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 45_000,
          originalPrice: 60_000,
          badgeText: "5 MỐC CẤP",
          isFeatured: true,
          shortDescription:
            "Cày cấp từ Lv 1 lên mốc Max thường (Lv 2800) qua Sea 1 → Sea 2 → Sea 3, giữ nguyên kho đồ sẵn có.",
          description: buildBoostingDescription({
            headline: "Cày Level Blox Fruits — Mốc Level 1 → Max (Lv 2800)",
            bullets: [
              "Cày xuyên suốt từ **Sea 1 (Lv 1–700) → Sea 2 (Lv 700–1500) → Sea 3 (Lv 1500–2800)**.",
              "Bao gồm nhiệm vụ mở khóa qua Sea (Ice Admiral ở Sea 1; Bartilo, Don Swan và rip_indra ở Sea 2).",
              "Giữ nguyên Beli, Fragment và Trái ác quỷ trong rương. Mốc nhiệm vụ ẩn **2800 → 3000** nằm ở gói riêng cùng nhóm này.",
            ],
            requirement:
              "Tài khoản từ Lv 1 trở lên. Có sẵn trái hỗ trợ farm (Buddha / Light / Magma) sẽ giúp xử lý nhanh hơn.",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite:
            "Nhận từ Lv 1 · Mốc cày thường đến Lv 2800 (2800→3000 đặt gói riêng)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc cày", value: "Lv 1 → Max 2800 (5 tùy chọn)" },
            { label: "Khu vực", value: "Sea 1 → Sea 2 → Sea 3" },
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
          price: 15_000,
          shortDescription:
            "Cày cấp từ Lv 1 lên Lv 700 và làm nhiệm vụ Military Detective / Ice Admiral để mở khóa Sea 2.",
          description: buildBoostingDescription({
            headline: "Cày Level Lv 1 → 700 (Mở Sea 2)",
            bullets: [
              "Cày tài khoản lên đủ **Level 700** tại Sea 1.",
              "Thực hiện nhiệm vụ Military Detective, đánh Boss **Ice Admiral** để mở khóa sang **Sea 2**.",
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
          price: 23_000,
          shortDescription:
            "Cày từ Lv 700 lên Lv 1500 tại Sea 2 kèm nhiệm vụ Bartilo, Don Swan và rip_indra để mở Sea 3.",
          description: buildBoostingDescription({
            headline: "Cày Level Lv 700 → 1500 (Mở Sea 3)",
            bullets: [
              "Cày từ **Level 700 lên Level 1500** tại Sea 2.",
              "Hoàn thành chuỗi nhiệm vụ mở **Sea 3** (Bartilo Quest, hạ Don Swan và đánh Boss rip_indra tại Sea 2).",
            ],
            requirement:
              "Tài khoản đã mở Sea 2 (Lv 700+); nếu chưa có trái 1M Beli nộp mở phòng Don Swan shop sẽ dùng trái rương hoặc báo trước.",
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
          price: 23_000,
          shortDescription:
            "Cày từ Lv 1500 lên mốc Max thường (Lv 2800) tại Sea 3, giữ nguyên Beli và vật phẩm.",
          description: buildBoostingDescription({
            headline: "Cày Level Lv 1500 → Max 2800 (Sea 3)",
            bullets: [
              "Cày cấp từ **Lv 1500 lên mốc Lv 2800** tại Sea 3.",
              "Giữ nguyên Beli, Fragment và trái trong kho đồ; mốc nhiệm vụ ẩn 2800→3000 đặt gói riêng.",
            ],
            requirement: "Tài khoản đã mở Sea 3 (Lv 1500+).",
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
          price: 45_000,
          badgeText: "2800–3000",
          shortDescription:
            "Hoàn thành chuỗi nhiệm vụ ẩn mở giới hạn cấp (Island Secrets) từ Lv 2800 lên mốc Lv 3000.",
          description: buildBoostingDescription({
            headline: "Làm Nhiệm Vụ Ẩn Mở Cấp 2800 → 3000",
            bullets: [
              "Thực hiện chuỗi **nhiệm vụ ẩn (Island Secrets)** để mở giới hạn cấp vượt mốc 2800 và đẩy lên **Lv 3000**.",
              "Chụp ảnh cấp độ hoàn tất gửi trực tiếp tại Hóa đơn.",
            ],
            requirement: "Tài khoản đã đạt mốc Lv 2800 tại Sea 3.",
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
        "4 mốc Mastery: 1→300 & 1→600 cho Vũ khí / Võ (8k / 30k) và Trái Ác Quỷ (15k / 60k).",
      accentTone: "indigo",
      sortOrderBase: 30,
      packages: [
        {
          slug: "bf-mastery-1-600-vu-khi",
          name: "Cày Mastery · 1 → 600 (Vũ khí / Kiếm / Súng / Võ)",
          variantLabel: "1 → 600 (Vũ khí)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 30_000,
          badgeText: "4 MỐC",
          isFeatured: true,
          shortDescription:
            "Đẩy Mastery tối đa 600 cho Kiếm, Súng hoặc Võ đã có sẵn trong túi đồ.",
          description: buildBoostingDescription({
            headline: "Cày Mastery 1 → 600 (Kiếm / Súng / Võ)",
            bullets: [
              "Cày Mastery lên mốc tối đa **600** cho 1 món Kiếm, Súng hoặc Võ bạn ghi rõ khi đặt.",
              "Không đổi Trái đang ăn, không tiêu Beli/Fragment cá nhân. Tài khoản có Gamepass 2x Mastery sẽ hoàn tất nhanh hơn.",
            ],
            requirement:
              "Đã sở hữu sẵn vũ khí/võ cần cày và mở Sea 2 hoặc Sea 3 (khuyến nghị Sea 3 để farm Boss & quái Đảo Bánh hiệu quả).",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite:
            "Đã có sẵn Vũ khí / Võ cần cày · Ghi đúng tên khi đặt",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Tùy chọn", value: "4 mốc (300/600 Vũ khí & Trái)" },
            { label: "Phạm vi", value: "Kiếm / Súng / Võ / Trái Ác Quỷ" },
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
          price: 8_000,
          shortDescription:
            "Cày mốc 300 Mastery để mở đủ chiêu thức cho Kiếm, Súng hoặc Võ.",
          description: buildBoostingDescription({
            headline: "Cày Mastery 1 → 300 (Vũ Khí)",
            bullets: [
              "Cày lên đủ **300 Mastery** để mở khóa đầy đủ chiêu thức cơ bản của Kiếm, Súng hoặc Võ.",
              "Thích hợp khi cần đủ điều kiện Mastery mở khóa Tam Bảo Kiếm (300) hoặc chuẩn bị lên 350/400.",
            ],
            requirement: "Tài khoản đã sở hữu sẵn vũ khí / võ cần cày.",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite: "Đã sở hữu sẵn Vũ khí / Võ cần cày",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc Mastery", value: "1 → 300 (Vũ khí)" },
            { label: "Thời gian", value: "1 – 4 giờ" },
          ],
          serviceFields: BLOX_FRUITS_MASTERY_FIELDS,
        },
        {
          slug: "bf-mastery-1-300-trai",
          name: "Cày Mastery · 1 → 300 (Cày Trái Ác Quỷ)",
          variantLabel: "1 → 300 (Cày Trái)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 15_000,
          shortDescription:
            "Cày mốc 300 Mastery để mở khóa đủ chiêu Z, X, C, V, F cho Trái Ác Quỷ đang ăn.",
          description: buildBoostingDescription({
            headline: "Cày Mastery 1 → 300 (Trái Ác Quỷ)",
            bullets: [
              "Cày lên đủ **300 Mastery** cho Trái Ác Quỷ bạn đang ăn (hoặc Trái Vĩnh Viễn đã sở hữu).",
              "Mở đủ bộ kỹ năng chiến đấu và di chuyển của trái.",
            ],
            requirement:
              "Đang ăn sẵn Trái cần cày (hoặc có Perm Fruit tương ứng). Khuyến nghị đã lên Sea 2/3.",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Đang ăn sẵn Trái cần cày (hoặc có Perm Fruit)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc Mastery", value: "1 → 300 (Trái Ác Quỷ)" },
            { label: "Thời gian", value: "2 – 6 giờ" },
          ],
          serviceFields: BLOX_FRUITS_MASTERY_FIELDS,
        },
        {
          slug: "bf-mastery-1-600-trai",
          name: "Cày Mastery · 1 → 600 (Cày Trái Ác Quỷ)",
          variantLabel: "1 → 600 (Cày Trái)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 60_000,
          shortDescription:
            "Đẩy mốc tối đa 600 Mastery cho Trái Ác Quỷ đang ăn tại Sea 3.",
          description: buildBoostingDescription({
            headline: "Cày Mastery 1 → 600 (Trái Ác Quỷ)",
            bullets: [
              "Cày lên mốc **600 Mastery (Max)** cho Trái Ác Quỷ đang sử dụng.",
              "Một số trái ít chiêu diện rộng (như Control, Paw, Barrier...) có thể cần thêm thời gian trong khung dự kiến.",
            ],
            requirement:
              "Đang ăn sẵn Trái cần cày và đã mở Sea 3 (khuyến nghị Lv 1500+).",
            slaLabel: "8 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "8 – 24 giờ",
          servicePrerequisite:
            "Đang ăn sẵn Trái cần cày · Khuyến nghị đã mở Sea 3",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc Mastery", value: "1 → 600 (Trái Ác Quỷ)" },
            { label: "Thời gian", value: "8 – 24 giờ" },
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
        "Beli từ 5M (15k) đến 100M (300k) · Fragment 5K (8k), 10K (15k), 20K (30k).",
      accentTone: "emerald",
      sortOrderBase: 40,
      packages: [
        {
          slug: "bf-cay-5m-beli",
          name: "Cày Beli & Fragment · 5M Beli",
          variantLabel: "5M Beli",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 15_000,
          badgeText: "7 GÓI",
          shortDescription:
            "Cày cộng thêm 5.000.000 Beli qua Sea Beast / Boss — không dùng tài nguyên sẵn có.",
          description: buildBoostingDescription({
            headline: "Cày 5M Beli Blox Fruits",
            bullets: [
              "Cày cộng thêm đúng **5.000.000 Beli** qua săn Sea Beast, Boss hoặc Sự kiện biển (hỗ trợ chọn nhiều gói).",
              "Gửi ảnh chụp số dư Beli đối chiếu trong Hóa đơn sau khi hoàn tất. Có Gamepass 2x Money sẽ xong nhanh hơn.",
            ],
            requirement: "Tài khoản đã mở Sea 2 hoặc Sea 3 (Lv 700+).",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Gói Beli", value: "5M / 10M / 50M / 100M Beli" },
            { label: "Gói Fragment", value: "5K / 10K / 20K Fragment" },
            { label: "Bàn giao", value: "Ảnh số dư trước & sau" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
          allowMultiQuantity: true,
        },
        {
          slug: "bf-cay-10m-beli",
          name: "Cày Beli & Fragment · 10M Beli",
          variantLabel: "10M Beli",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 30_000,
          shortDescription:
            "Cày cộng thêm 10.000.000 Beli tại Sea 2 / Sea 3 (đủ mua các môn võ hoặc ghép Tam Bảo Kiếm).",
          description: buildBoostingDescription({
            headline: "Cày 10M Beli Blox Fruits",
            bullets: [
              "Cày cộng đủ **10.000.000 Beli**, giữ nguyên vật phẩm và trái trong kho.",
              "Đủ ngân sách mua võ Godhuman (5M), Sanguine Art (5M) hoặc ghép Tam Bảo Kiếm (8M).",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "3 – 8 giờ",
          }),
          slaHours: 8,
          slaLabel: "3 – 8 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+10.000.000 Beli" },
            { label: "Thời gian", value: "3 – 8 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
          allowMultiQuantity: true,
        },
        {
          slug: "bf-cay-50m-beli",
          name: "Cày Beli & Fragment · 50M Beli",
          variantLabel: "50M Beli",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 150_000,
          shortDescription:
            "Cày cộng thêm 50.000.000 Beli qua săn Sea Beast / Sự kiện biển tại Sea 2–3.",
          description: buildBoostingDescription({
            headline: "Cày 50M Beli Blox Fruits",
            bullets: [
              "Cày cộng đủ **50.000.000 Beli**, giữ nguyên toàn bộ tài nguyên khác trong tài khoản.",
            ],
            requirement: "Đã mở Sea 2/3 (khuyến nghị Lv 1500+ để săn Sea Event Sea 3).",
            slaLabel: "12 – 36 giờ",
          }),
          slaHours: 36,
          slaLabel: "12 – 36 giờ",
          servicePrerequisite: "Đã mở Sea 2/3 (khuyến nghị Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+50.000.000 Beli" },
            { label: "Thời gian", value: "12 – 36 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
          allowMultiQuantity: true,
        },
        {
          slug: "bf-cay-100m-beli",
          name: "Cày Beli & Fragment · 100M Beli",
          variantLabel: "100M Beli",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 300_000,
          shortDescription:
            "Cày cộng thêm 100.000.000 Beli tại Sea 3, gửi ảnh kiểm chứng khi xong.",
          description: buildBoostingDescription({
            headline: "Cày 100M Beli Blox Fruits",
            bullets: [
              "Cày cộng đủ **100.000.000 Beli**, không tiêu dùng trái hay vật phẩm sẵn có.",
            ],
            requirement: "Đã mở Sea 3 (Lv 1500+).",
            slaLabel: "24 – 60 giờ",
          }),
          slaHours: 60,
          slaLabel: "24 – 60 giờ",
          servicePrerequisite: "Đã mở Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+100.000.000 Beli" },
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
          price: 8_000,
          shortDescription:
            "Kéo Raid cộng thêm 5.000 Fragment — dùng reset chỉ số (2.5k), đổi tộc (3k) hoặc mua võ/súng.",
          description: buildBoostingDescription({
            headline: "Cày 5K Fragment Blox Fruits",
            bullets: [
              "Kéo Raid (1.000 Fragment/lượt) tích lũy đủ **+5.000 Fragment** vào tài khoản.",
              "Đủ chi phí chế tạo Soul Guitar (5K), mua Godhuman/Sanguine Art (5K) hoặc đổi tộc.",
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
          allowMultiQuantity: true,
        },
        {
          slug: "bf-cay-10k-fragment",
          name: "Cày Beli & Fragment · 10K Fragment",
          variantLabel: "10K Fragment",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 15_000,
          shortDescription: "Kéo Raid tích lũy đủ 10.000 Fragment vào tài khoản.",
          description: buildBoostingDescription({
            headline: "Cày 10K Fragment Blox Fruits",
            bullets: [
              "Kéo Raid tích lũy cộng thêm **+10.000 Fragment**, không tiêu Fragment sẵn có.",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "2 – 5 giờ",
          }),
          slaHours: 5,
          slaLabel: "2 – 5 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+10.000 Fragment" },
            { label: "Thời gian", value: "2 – 5 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
          allowMultiQuantity: true,
        },
        {
          slug: "bf-cay-20k-fragment",
          name: "Cày Beli & Fragment · 20K Fragment",
          variantLabel: "20K Fragment",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 30_000,
          shortDescription:
            "Kéo Raid tích lũy 20.000 Fragment — dùng thức tỉnh trái hoặc train Gear V4.",
          description: buildBoostingDescription({
            headline: "Cày 20K Fragment Blox Fruits",
            bullets: [
              "Kéo Raid tích lũy cộng thêm **+20.000 Fragment** (lưu ý: train Full Gear V4 cần tổng 26.750 Fragment).",
            ],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "3 – 8 giờ",
          }),
          slaHours: 8,
          slaLabel: "3 – 8 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+20.000 Fragment" },
            { label: "Thời gian", value: "3 – 8 giờ" },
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
          variantLabel: "CDK (45k)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 45_000,
          badgeText: "10 GÓI",
          isFeatured: true,
          shortDescription:
            "Làm trọn 6 cuộn giấy Yama & Tushita tại Floating Turtle Mansion và lấy Song Kiếm Oden (CDK).",
          description: buildBoostingDescription({
            headline: "Lấy Song Kiếm Oden — Cursed Dual Katana (CDK)",
            bullets: [
              "Nhận nhiệm vụ tại Crypt Master (Floating Turtle Mansion), hoàn thành **3 thử thách Cuộn giấy Yama** và **3 thử thách Cuộn giấy Tushita**.",
              "Đánh Boss **Cursed Skeleton** và nhận kiếm Mythical **Cursed Dual Katana (CDK)**.",
            ],
            requirement:
              "Tài khoản **Lv 2200+ (Sea 3)**, đã có sẵn **Yama và Tushita đạt tối thiểu 350 Mastery mỗi cây** (nếu chưa có hãy đặt thêm gói Yama / Tushita trong nhóm này).",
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
          price: 30_000,
          shortDescription:
            "Săn đủ 30 nhiệm vụ Elite Hunter tại Sea 3 và rút Kiếm Yama ở đền thác nước Đảo Hydra.",
          description: buildBoostingDescription({
            headline: "Lấy Kiếm Yama (30 Elite Hunter)",
            bullets: [
              "Săn đủ **30 nhiệm vụ Elite / Player Hunter** tại Sea 3 (từ 20 có tỷ lệ ngẫu nhiên, đủ 30 rút chắc chắn).",
              "Vào đền bí mật sau thác nước Đảo Hydra rút **Kiếm Yama** và gửi ảnh kho đồ.",
            ],
            requirement: "Tài khoản đã mở Sea 3 (Lv 1500+).",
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
          price: 30_000,
          shortDescription:
            "Vào cổng bí mật khi Rip Indra True Form xuất hiện, đốt 5 đuốc trên Floating Turtle và đánh Longma lấy Tushita.",
          description: buildBoostingDescription({
            headline: "Lấy Kiếm Tushita (Sea 3)",
            bullets: [
              "Vào cửa ẩn sau thác nước Đảo Hydra khi Boss **rip_indra True Form** đang xuất hiện.",
              "Đốt đủ **5 ngọn đuốc** trên Floating Turtle trong 5 phút, sau đó hạ Boss **Longma (Lv 2000)** để nhận **Kiếm Tushita**.",
            ],
            requirement: "Tài khoản đạt **Lv 2000+** tại Sea 3.",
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
          price: 45_000,
          shortDescription:
            "Farm nguyên liệu biển chế tạo Monster Magnet tại Tiki Outpost và hạ Anchored Terrorshark lấy Shark Anchor.",
          description: buildBoostingDescription({
            headline: "Lấy Mỏ Neo — Shark Anchor (Sea 3)",
            bullets: [
              "Farm nguyên liệu biển (Shark Teeth, Mutant Teeth, Fool's Gold, Electric Wings, Terror Eyes) chế tạo **Shark Tooth Necklace → Terror Jaw → Monster Magnet** tại Tiki Outpost.",
              "Dùng Monster Magnet gọi **Anchored Terrorshark** và gây đủ sát thương (>=10%) nhận **Shark Anchor**.",
            ],
            requirement: "Tài khoản đã mở Sea 3 (khuyến nghị Lv 2000+).",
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
          price: 45_000,
          shortDescription:
            "Săn NPC Legendary Sword Dealer mua Shisui, Saddi, Wando, cày 300 Mastery cả 3 thanh và ghép TTK.",
          description: buildBoostingDescription({
            headline: "Lấy Tam Bảo Kiếm — True Triple Katana (TTK)",
            bullets: [
              "Săn NPC Legendary Sword Dealer tại Sea 2 mua đủ 3 thanh **Shisui, Saddi, Wando** (2.000.000 Beli/thanh).",
              "Cày đủ **300 Mastery** cả 3 thanh, sau đó gặp Mysterious Man mua ghép **True Triple Katana** (2.000.000 Beli).",
            ],
            requirement:
              "Tài khoản đã mở Sea 2 và **có sẵn tối thiểu 8.000.000 Beli** (6M mua 3 kiếm + 2M phí ghép TTK; nếu thiếu hãy đặt kèm gói Beli).",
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
          price: 23_000,
          shortDescription:
            "Giải chuỗi câu đố Trăng Tròn tại Haunted Castle và farm đủ nguyên liệu chế tạo Soul Guitar (Skull Guitar).",
          description: buildBoostingDescription({
            headline: "Lấy Súng Soul Guitar / Skull Guitar (Sea 3)",
            bullets: [
              "Cầu nguyện tại bia mộ Đảo Ma (Haunted Castle) vào đêm **Trăng Tròn (Full Moon)** và giải đủ các bước câu đố (6 Living Zombies, bia mộ, cúp, bảng màu, ống nước).",
              "Farm đủ **500 Bones + 250 Ectoplasm + 1 Dark Fragment** và chế tạo tại Weird Machine.",
            ],
            requirement:
              "Tài khoản đạt **Lv 2300+ (Sea 3)** và có sẵn **5.000 Fragments** để chế tạo súng.",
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
          price: 30_000,
          shortDescription:
            "Săn Kitsune Island (Danger 6 · Trăng Xanh), gom 15+ Azure Embers mỗi lượt dâng Miếu Cáo đến khi ra Fox Lamp.",
          description: buildBoostingDescription({
            headline: "Lấy Kiếm Fox Lamp — Kitsune Shrine (Sea 3)",
            bullets: [
              "Đi thuyền vào **Sea Danger Level 6** lúc **Trăng Xanh (Blue Moon)** tìm Đảo Cáo (Kitsune Island).",
              "Thu thập từ **15 Azure Embers** trở lên mỗi lượt dâng Miếu Cáo (vì phần thưởng rơi ngẫu nhiên, shop chạy lặp đến khi nhận được **Fox Lamp**).",
            ],
            requirement: "Tài khoản đã mở Sea 3 (khuyến nghị Lv 2000+).",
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
          price: 60_000,
          shortDescription:
            "Săn Kitsune Shrine lấy đủ bộ vật phẩm Đảo Cáo: Fox Lamp, Kitsune Mask, Kitsune Ribbon và Danh hiệu.",
          description: buildBoostingDescription({
            headline: "Full Đảo Cáo — Trọn bộ vật phẩm Kitsune Shrine",
            bullets: [
              "Săn lặp Đảo Cáo & Azure Embers (15+ ngọn/lượt) cho đến khi đủ bộ phần thưởng Miếu Cáo.",
              "Bao gồm: **Fox Lamp, Kitsune Mask, Kitsune Ribbon và Danh hiệu** (không bao gồm tỷ lệ ra Trái Kitsune vật lý).",
            ],
            requirement: "Tài khoản đã mở Sea 3 (khuyến nghị Lv 2000+).",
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
          price: 30_000,
          shortDescription:
            "Làm chuỗi nhiệm vụ Thư tình (Love Letter Quest) nâng cấp Gamepass Dark Blade lên Yoru V2.",
          description: buildBoostingDescription({
            headline: "Nâng Cấp Yoru V2 (Dark Blade V2)",
            bullets: [
              "Thực hiện chuỗi nhiệm vụ gặp NPC Son và thu thập các lá thư tình tại Sea 1 / Sea 2.",
              "Mở khóa nâng cấp **Dark Blade V2** (tăng tầm đánh và sát thương chiêu Z, X).",
            ],
            requirement:
              "Tài khoản **đã sở hữu sẵn Gamepass Dark Blade (Yoru V1)** và khuyến nghị đạt 300+ Mastery.",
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
          price: 75_000,
          shortDescription:
            "Săn Fist of Darkness, phối hợp triệu hồi Râu Đen tại Sea 2 và mở khóa Skin trắng Slayer Skin cho Dark Blade.",
          description: buildBoostingDescription({
            headline: "Mở Khóa Yoru V3 — Slayer Skin (Dark Blade)",
            bullets: [
              "Săn đủ điều kiện **Fist of Darkness**, triệu hồi Boss Darkbeard tại Dark Arena và kích hoạt nút ẩn ở Graveyard (Sea 2).",
              "Mở khóa **Slayer Skin (Yoru V3 hiệu ứng màu trắng)** cho Dark Blade.",
            ],
            requirement:
              "Đã sở hữu **Dark Blade V2**, mở **Sea 2** và đã nâng **Tộc V3** (Human / Mink / Shark / Angel).",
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
        "Người, Thỏ, Cá, Thiên Thần, Quỷ, Cyborg (V2/V3 từ 3k; Cyborg V2 tặng công V3) · Mở Cyborg V1 & Quỷ V1 (30k).",
      accentTone: "amber",
      sortOrderBase: 60,
      packages: [
        {
          slug: "bf-lay-toc-cyborg-v1",
          name: "Lấy Tộc V1/V2/V3 · Lấy Tộc Cyborg V1",
          variantLabel: "Lấy Cyborg V1",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 30_000,
          badgeText: "13 GÓI",
          shortDescription:
            "Săn Fist of Darkness nạp máy Hot & Cold, đi Raid Law (Order) lấy Core Brain (5%) và mua Cyborg V1 (2.500 Frag).",
          description: buildBoostingDescription({
            headline: "Lấy Tộc Cyborg V1 (Sea 2)",
            bullets: [
              "Săn **Fist of Darkness** nạp vào máy phòng thí nghiệm tại đảo Hot & Cold (Sea 2).",
              "Đi **Law Raid (Order)** săn **Core Brain** (tỷ lệ rơi 5%) và vào phòng bí mật kích hoạt **Tộc Cyborg V1**.",
            ],
            requirement:
              "Đã mở Sea 2 và có sẵn tối thiểu **2.500 Fragments** để mua Tộc Cyborg (cộng thêm Fragment mua chip Law nếu cần).",
            slaLabel: "4 – 16 giờ",
          }),
          slaHours: 16,
          slaLabel: "4 – 16 giờ",
          servicePrerequisite: "Đã mở Sea 2 · Có sẵn tối thiểu 2.500 Fragments",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Tùy chọn", value: "13 gói Tộc V1 / V2 / V3" },
            { label: "Giá từ", value: "3.000 ₫ (V2/V3) · 30.000 ₫ (V1)" },
            { label: "Cyborg", value: "Đặt Cyborg V2 (3k) hỗ trợ thêm V3" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-lay-toc-quy-v1",
          name: "Lấy Tộc V1/V2/V3 · Lấy Tộc Quỷ (Ghoul V1)",
          variantLabel: "Lấy Quỷ V1",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 30_000,
          shortDescription:
            "Farm 100 Ectoplasm và săn Boss Cursed Captain lấy Hellfire Torch đổi Tộc Quỷ (Ghoul V1) trên Tàu Ma.",
          description: buildBoostingDescription({
            headline: "Lấy Tộc Quỷ — Ghoul V1 (Sea 2)",
            bullets: [
              "Farm đủ **100 Ectoplasm** trên Tàu Ma (Cursed Ship) và hạ Boss **Cursed Captain** đến khi rơi **Hellfire Torch**.",
              "Đổi **Tộc Quỷ (Ghoul V1)** tại NPC Experimic trong khu bếp Tàu Ma.",
            ],
            requirement: "Tài khoản đạt **Lv 1000+** tại Sea 2.",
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
          variantLabel: "Người V2 (3k)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 3_000,
          shortDescription:
            "Làm nhiệm vụ Alchemist tìm 3 bông hoa (Đỏ, Xanh, Vàng) nâng cấp Tộc Người lên V2.",
          description: buildBoostingDescription({
            headline: "Up Tộc Người (Human) V2",
            bullets: [
              "Gặp NPC **Alchemist** (Green Zone, Sea 2), thu thập đủ **3 bông hoa** (Đỏ ban ngày, Xanh ban đêm, Vàng rơi từ quái Sea 2) và nâng lên **Human V2**.",
            ],
            requirement:
              "Đang là Tộc Người V1, **Lv 850+**, đã hoàn thành **Colosseum (Bartilo) Quest** và có sẵn **500.000 Beli**.",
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
          variantLabel: "Người V3 (3k)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 3_000,
          shortDescription:
            "Nhận nhiệm vụ Arowe hạ 3 Boss Sea 2 (Diamond, Jeremy, Orbitus) để mở khóa Human V3 (Last Resort).",
          description: buildBoostingDescription({
            headline: "Up Tộc Người (Human) V3",
            bullets: [
              "Nhận nhiệm vụ từ NPC **Arowe**, đánh 3 Boss Sea 2 (Diamond, Jeremy, Orbitus) và mở kỹ năng **Last Resort (Human V3)**.",
            ],
            requirement:
              "Đã có Human V2, **Lv 1000+**, đã hạ Don Swan và có sẵn **2.000.000 Beli**.",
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
          variantLabel: "Thỏ V2 (3k)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 3_000,
          shortDescription:
            "Hoàn thành nhiệm vụ Alchemist tìm 3 bông hoa nâng cấp Tộc Thỏ (Mink) lên V2.",
          description: buildBoostingDescription({
            headline: "Up Tộc Thỏ (Mink) V2",
            bullets: [
              "Thu thập 3 bông hoa cho NPC Alchemist tại Sea 2 và nâng cấp **Mink V2** (tăng tốc độ chạy và giảm tiêu hao né).",
            ],
            requirement:
              "Đang là Tộc Thỏ V1, Lv 850+, xong Colosseum (Bartilo) Quest và có sẵn **500.000 Beli**.",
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
          variantLabel: "Thỏ V3 (3k)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 3_000,
          shortDescription:
            "Thu thập 30 rương theo nhiệm vụ Arowe để mở khóa kỹ năng Agility (Mink V3).",
          description: buildBoostingDescription({
            headline: "Up Tộc Thỏ (Mink) V3",
            bullets: [
              "Nhận nhiệm vụ tại Arowe, nhặt đủ **30 rương** và kích hoạt kỹ năng **Agility (Mink V3)**.",
            ],
            requirement:
              "Đã có Mink V2, Lv 1000+, đã hạ Don Swan và có sẵn **2.000.000 Beli**.",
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
          variantLabel: "Cá V2 (3k)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 3_000,
          shortDescription:
            "Hoàn thành nhiệm vụ 3 bông hoa nâng cấp Tộc Cá lên V2 (miễn sát thương nước).",
          description: buildBoostingDescription({
            headline: "Up Tộc Cá (Shark) V2",
            bullets: [
              "Hoàn thành nhiệm vụ Alchemist mở khóa **Shark V2** (bơi dưới nước không mất máu).",
            ],
            requirement:
              "Đang là Tộc Cá V1, Lv 850+, xong Colosseum (Bartilo) Quest và có sẵn **500.000 Beli**.",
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
          variantLabel: "Cá V3 (5k)",
          variantSortOrder: 7,
          isPrimaryCard: false,
          price: 5_000,
          shortDescription:
            "Săn 1 Sea Beast theo nhiệm vụ Arowe để mở khóa Water Body (Shark V3).",
          description: buildBoostingDescription({
            headline: "Up Tộc Cá (Shark) V3",
            bullets: [
              "Nhận nhiệm vụ từ Arowe, hạ **1 Sea Beast** tại Sea 2 và mở khóa kỹ năng giảm sát thương **Water Body (Shark V3)**.",
            ],
            requirement:
              "Đã có Shark V2, Lv 1000+, đã hạ Don Swan và có sẵn **2.000.000 Beli**.",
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
          variantLabel: "Thiên Thần V2 (3k)",
          variantSortOrder: 8,
          isPrimaryCard: false,
          price: 3_000,
          shortDescription:
            "Làm nhiệm vụ 3 bông hoa tại Alchemist nâng cấp Tộc Thiên Thần lên V2.",
          description: buildBoostingDescription({
            headline: "Up Tộc Thiên Thần (Angel) V2",
            bullets: [
              "Hoàn thành nhiệm vụ 3 bông hoa nâng cấp **Angel V2** (tăng độ cao nhảy trên không và giảm tiêu hao năng lượng nhảy).",
            ],
            requirement:
              "Đang là Tộc Thiên Thần V1, Lv 850+, xong Colosseum (Bartilo) Quest và có sẵn **500.000 Beli**.",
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
          variantLabel: "Thiên Thần V3 (5k)",
          variantSortOrder: 9,
          isPrimaryCard: false,
          price: 5_000,
          shortDescription:
            "Hoàn thành nhiệm vụ hạ 1 người chơi cùng tộc Angel để mở khóa kỹ năng hồi máu Heavenly Blood (Angel V3).",
          description: buildBoostingDescription({
            headline: "Up Tộc Thiên Thần (Angel) V3",
            bullets: [
              "Hoàn thành nhiệm vụ Arowe hạ 1 người chơi cùng tộc Thiên Thần và kích hoạt **Heavenly Blood (Angel V3)**.",
            ],
            requirement:
              "Đã có Angel V2, Lv 1000+, đã hạ Don Swan và có sẵn **2.000.000 Beli**.",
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
          variantLabel: "Quỷ V2 (3k)",
          variantSortOrder: 10,
          isPrimaryCard: false,
          price: 3_000,
          shortDescription:
            "Hoàn thành nhiệm vụ 3 bông hoa nâng cấp Tộc Quỷ lên V2 (hút máu khi đánh cận chiến).",
          description: buildBoostingDescription({
            headline: "Up Tộc Quỷ (Ghoul) V2",
            bullets: [
              "Hoàn thành nhiệm vụ 3 bông hoa mở khóa nội tại hút máu **Ghoul V2**.",
            ],
            requirement:
              "Đang là Tộc Quỷ V1, Lv 850+, xong Colosseum (Bartilo) Quest và có sẵn **500.000 Beli**.",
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
          variantLabel: "Quỷ V3 (8k)",
          variantSortOrder: 11,
          isPrimaryCard: false,
          price: 8_000,
          shortDescription:
            "Hoàn thành nhiệm vụ hạ 5 người chơi tại Sea 2 để nâng cấp Ghoul V3 (Heightened Senses).",
          description: buildBoostingDescription({
            headline: "Up Tộc Quỷ (Ghoul) V3",
            bullets: [
              "Hoàn thành thử thách Arowe hạ 5 người chơi và mở khóa kỹ năng **Heightened Senses (Ghoul V3)**.",
            ],
            requirement:
              "Đã có Ghoul V2, Lv 1000+, đã hạ Don Swan và có sẵn **2.000.000 Beli**.",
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
          price: 3_000,
          badgeText: "KÈM V3",
          shortDescription:
            "Nâng cấp Cyborg V2 (3k) kèm hỗ trợ hoàn thành nhiệm vụ Cyborg V3 miễn phí công khi acc đủ điều kiện.",
          description: buildBoostingDescription({
            headline: "Up Tộc Cyborg V2 + Hỗ Trợ Công Cyborg V3",
            bullets: [
              "Làm nhiệm vụ 3 bông hoa lên **Cyborg V2** (phí trong game 500.000 Beli).",
              "Hỗ trợ hoàn thành luôn nhiệm vụ **Cyborg V3 (Energy Core)** không tính thêm công khi tài khoản có sẵn 2.000.000 Beli và 1 trái vật lý bất kỳ để đưa NPC Arowe xem (không mất trái).",
            ],
            requirement:
              "Đang là Cyborg V1, Sea 2 (Lv 1000+), đã hạ Don Swan & có sẵn **2.500.000 Beli** (500k V2 + 2M V3).",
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
        "Gạt cần A–Z (30k), 1/2/3 Gear (15k–45k), Full Gear thường (60k) / Cyborg (75k), Rip Indra & Dough King (15k).",
      accentTone: "sky",
      sortOrderBase: 70,
      packages: [
        {
          slug: "bf-gat-can-a-z",
          name: "Tộc V4 & Boss · Gạt Cần A–Z (Mở Khóa Trial V4)",
          variantLabel: "Gạt Cần A–Z",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 30_000,
          badgeText: "V4 · 8 GÓI",
          isFeatured: true,
          shortDescription:
            "Hạ Rip Indra & Dough King lấy Mirror Fractal, săn Mirage Island tìm Blue Gear và gạt cần mở cửa Trial V4.",
          description: buildBoostingDescription({
            headline: "Gạt Cần A–Z — Mở Khóa Temple of Time (V4)",
            bullets: [
              "Hỗ trợ điều kiện Boss **rip_indra True Form** và **Dough King** lấy **Mirror Fractal (Mảnh Gương)** nếu acc chưa có.",
              "Tìm **Mirage Island** vào ban đêm (Sea Danger 4–5), cộng hưởng Mirror Fractal với mặt trăng để nhặt **Blue Gear (Bánh Răng Xanh)** và gạt cần tại Great Tree.",
            ],
            requirement: "Tài khoản đã mở **Sea 3 (Lv 1500+)** và đã lên **Tộc V3**.",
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
          price: 15_000,
          shortDescription:
            "Đi Trial Trăng Tròn và train Ancient One để lắp thêm 1 Gear V4 theo yêu cầu.",
          description: buildBoostingDescription({
            headline: "Up 1 Gear Tộc V4",
            bullets: [
              "Tham gia Trial V4 vào đêm **Trăng Tròn (Full Moon)** và hoàn thành phần train Ancient One để lắp thêm **1 Gear**.",
              "Ghi rõ loại Gear muốn chọn ở phần ghi chú đơn.",
            ],
            requirement:
              "Đã gạt cần mở cửa Trial V4 và có sẵn Fragment theo bậc train (Stage 2: 1.000 · Stage 3: 1.500 · Stage 4: 6.750 · Stage 5: 17.500).",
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
          name: "Tộc V4 & Boss · Up 2 Gear V4",
          variantLabel: "Up 2 Gear",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 30_000,
          shortDescription:
            "Đi Trial Trăng Tròn và train Ancient One hoàn tất thêm 2 Gear V4.",
          description: buildBoostingDescription({
            headline: "Up 2 Gear Tộc V4",
            bullets: [
              "Hoàn thành 2 lượt Trial Trăng Tròn + các buổi train tương ứng để mở **2 Gear V4**.",
            ],
            requirement:
              "Đã gạt cần V4 và có đủ Fragment cho các bậc train tương ứng.",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite: "Đã gạt cần V4 · Đủ Fragment train Gear",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Nâng cấp", value: "+2 Gear V4" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-v4-3-gear",
          name: "Tộc V4 & Boss · Up 3 Gear V4",
          variantLabel: "Up 3 Gear",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 45_000,
          shortDescription:
            "Đi Trial và hoàn thành các bài train nâng cấp thêm 3 Gear V4.",
          description: buildBoostingDescription({
            headline: "Up 3 Gear Tộc V4",
            bullets: [
              "Đi Trial Trăng Tròn và hoàn thành train Ancient One cho đủ **3 Gear V4**.",
            ],
            requirement:
              "Đã gạt cần V4 và có đủ Fragment train theo bậc hiện tại.",
            slaLabel: "6 – 18 giờ",
          }),
          slaHours: 18,
          slaLabel: "6 – 18 giờ",
          servicePrerequisite: "Đã gạt cần V4 · Đủ Fragment train Gear",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Nâng cấp", value: "+3 Gear V4" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-v4-full-gear-toc-thuong",
          name: "Tộc V4 & Boss · Full Gear V4 (Tộc Thường)",
          variantLabel: "Full Gear (Thường)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 60_000,
          badgeText: "5 TRIALS",
          shortDescription:
            "Up trọn bộ Full Gear V4 (5 Trial · 10 bậc train) cho tộc Người, Thỏ, Cá, Thiên Thần, Quỷ.",
          description: buildBoostingDescription({
            headline:
              "Full Gear V4 (Tộc Thường: Người / Thỏ / Cá / Thiên Thần / Quỷ)",
            bullets: [
              "Hoàn thành đủ **5 lượt Trial Trăng Tròn** và toàn bộ **10 bậc train** tại Ancient One (Stage 1 → Stage 5).",
              "Ghi rõ tổ hợp Gear mong muốn (VD: 2 đỏ 1 xanh) ở phần ghi chú để lắp đúng cấu hình.",
            ],
            requirement:
              "Đã gạt cần V4 và có sẵn **26.750 Fragments** cho toàn bộ 10 bậc train (1.000 + 1.500 + 6.750 + 17.500; thiếu hãy đặt kèm gói Fragment).",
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
          price: 75_000,
          shortDescription:
            "Up trọn bộ Full Gear V4 (5 Trial né bom · 10 bậc train) cho Tộc Cyborg.",
          description: buildBoostingDescription({
            headline: "Full Gear V4 (Tộc Cyborg)",
            bullets: [
              "Vượt đủ **5 lượt Trial né bom Cyborg** và hoàn thành toàn bộ **10 bậc train** tại Ancient One.",
              "Lắp Gear Energy Control / Aftershock đúng theo ghi chú của bạn.",
            ],
            requirement:
              "Đang là **Cyborg V3 đã gạt cần** và có sẵn **26.750 Fragments** cho đủ 10 bậc train.",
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
          price: 15_000,
          shortDescription:
            "Triệu hồi & hạ Boss rip_indra True Form (Castle on the Sea) lấy Mũ Valkyrie và mở cổng dịch chuyển Sea 3.",
          description: buildBoostingDescription({
            headline: "Đánh Boss rip_indra True Form (Sea 3)",
            bullets: [
              "Triệu hồi Boss **rip_indra True Form** bằng God's Chalice + 3 màu Haki Huyền thoại (Pure Red, Snow White, Winter Sky).",
              "Gây đủ sát thương nhận phần thưởng (Mũ **Valkyrie Helm**, mở hệ thống **Portal Sea 3** và điều kiện V4 / Tushita).",
            ],
            requirement: "Tài khoản đã mở Sea 3 (Lv 1500+).",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite: "Tài khoản đã mở Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Boss", value: "rip_indra (True Form)" },
            { label: "Phần thưởng", value: "Valkyrie Helm + Mở Portal Sea 3" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-danh-boss-dough-king",
          name: "Tộc V4 & Boss · Đánh Boss Dough King (Bột V2)",
          variantLabel: "Đánh Dough King",
          variantSortOrder: 7,
          isPrimaryCard: false,
          price: 15_000,
          shortDescription:
            "Chế Sweet Chalice triệu hồi & hạ Dough King tại Cake Land lấy Mirror Fractal, Red Key và Pale Scarf.",
          description: buildBoostingDescription({
            headline: "Đánh Boss Dough King (Lấy Mirror Fractal & Red Key)",
            bullets: [
              "Chế tạo **Sweet Chalice** (God's Chalice + 10 Conjured Cocoa), farm đủ 500 quái Đảo Bánh và triệu hồi **Dough King**.",
              "Đảm bảo đủ sát thương nhận **Mirror Fractal (Mảnh Gương)**, **Red Key** (mở Raid Mochi) và **Pale Scarf**.",
            ],
            requirement: "Tài khoản đã mở Sea 3 (Lv 1500+).",
            slaLabel: "1 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "1 – 6 giờ",
          servicePrerequisite: "Tài khoản đã mở Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Boss", value: "Dough King (Cake Land)" },
            { label: "Vật phẩm nhận", value: "Mirror Fractal + Red Key + Pale Scarf" },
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
        "Raid Thường V2 Full chiêu (23k) và Raid Mochi / Dough V2 Full chiêu (30k) — shop tự mở chip Raid.",
      accentTone: "emerald",
      sortOrderBase: 80,
      packages: [
        {
          slug: "bf-raid-thuong-v2-full",
          name: "Raid Trái Ác Quỷ · Raid Thường V2 Full Chiêu",
          variantLabel: "Raid Thường Full",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 23_000,
          badgeText: "BAO CHIP",
          shortDescription:
            "Kéo Raid thức tỉnh toàn bộ chiêu V2 cho Trái thường (Buddha, Magma, Ice, Flame, Light, Rumble, Dark, Quake, Sand, Spider).",
          description: buildBoostingDescription({
            headline: "Raid Thường V2 Full Chiêu (Awakening)",
            bullets: [
              "Kéo đủ lượt Raid và thức tỉnh toàn bộ chiêu V2 cho trái bạn đang ăn (tổng khoảng 14.500 – 17.300 Fragments tùy từng trái).",
              "Áp dụng cho nhóm trái Raid thường: **Buddha, Magma, Light, Ice, Flame, Rumble, Dark, Quake, Sand, Spider**.",
              "Shop tự mở chip Raid và kéo đủ Fragment trong quá trình thức tỉnh.",
            ],
            requirement:
              "Tài khoản đã mở **Sea 2 (Lv 700+)** và đang ăn sẵn Trái cần thức tỉnh.",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite:
            "Đã mở Sea 2 (Lv 700+) · Đang ăn sẵn Trái cần thức tỉnh",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Phạm vi", value: "Thức tỉnh đủ chiêu V2 (Trái thường)" },
            { label: "Chip Raid", value: "Shop tự mở Raid & kéo đủ Frag" },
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
          price: 30_000,
          badgeText: "MOCHI V2",
          shortDescription:
            "Kéo Raid đặc biệt thức tỉnh đủ 6 chiêu Mochi (Dough) V2 (18.500 Fragments) — không yêu cầu acc mở sẵn Raid Mochi.",
          description: buildBoostingDescription({
            headline: "Raid Mochi / Dough V2 Full Chiêu",
            bullets: [
              "Shop tự mở **Raid Mochi (Dough Raid)** — không yêu cầu tài khoản của bạn phải có sẵn Red Key.",
              "Kéo đủ **18.500 Fragments** và thức tỉnh trọn bộ **6/6 chiêu Dough V2**.",
            ],
            requirement:
              "Tài khoản đã mở **Sea 2 (Lv 700+)** và đang ăn sẵn Trái Mochi (Dough).",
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
        "Sanguine Art (15k), Godhuman (60k), Kéo Tim về Tiki (60k) / Hydra (75k), Nguyệt Thạch / Bóng Tối (8k/cái).",
      accentTone: "indigo",
      sortOrderBase: 90,
      packages: [
        {
          slug: "bf-lay-vo-godhuman",
          name: "Nhiệm Vụ & Vật Phẩm · Lấy Võ Godhuman",
          variantLabel: "Godhuman (60k)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 60_000,
          badgeText: "5 GÓI",
          isFeatured: true,
          shortDescription:
            "Cày đủ 400 Mastery các môn võ yêu cầu, farm nguyên liệu (Dragon Scale, Magma Ore, Mystic Droplet, Fish Tail) và mua Godhuman.",
          description: buildBoostingDescription({
            headline: "Lấy Võ Godhuman (Sea 3)",
            bullets: [
              "Cày đủ **400+ Mastery** các môn võ điều kiện: Superhuman, Death Step, Sharkman Karate, Electric Claw, Dragon Talon (cùng các môn võ V1 liên quan).",
              "Farm đủ nguyên liệu yêu cầu: **20 Dragon Scales, 20 Magma Ores, 10 Mystic Droplets, 10 Fish Tails** và mua **Godhuman** tại Floating Turtle.",
            ],
            requirement:
              "Tài khoản đã mở Sea 3 và **có sẵn 5.000.000 Beli + 5.000 Fragments** để mua võ (nếu chưa có sẵn hãy đặt kèm gói Beli / Fragment).",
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
          price: 15_000,
          shortDescription:
            "Farm 20 Demonic Wisps, 20 Vampire Fangs, 2 Dark Fragments và mua Sanguine Art tại NPC Shafi (chưa gồm kéo Tim).",
          description: buildBoostingDescription({
            headline: "Lấy Võ Sanguine Art (Không bao gồm kéo Tim Leviathan)",
            bullets: [
              "Farm đủ **20 Demonic Wisps** + **20 Vampire Fangs** (Haunted Castle) + **2 Dark Fragments** (Darkbeard Sea 2).",
              "Mua **Sanguine Art** tại NPC **Shafi** (Tiki Outpost) khi acc đã có Tim Leviathan.",
            ],
            requirement:
              "Tài khoản **Lv 2000+ (Sea 3)**, **đã có sẵn 1 Leviathan Heart (đã kéo về Tiki)** + **5.000.000 Beli & 5.000 Fragments**. Nếu chưa có Tim hãy đặt thêm gói Kéo Tim về Tiki.",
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
          price: 60_000,
          shortDescription:
            "Ghép nhóm 5+ người săn Boss Leviathan tại Frozen Dimension (Danger 6), bắn lao Beast Hunter và kéo Tim về Tiki Outpost.",
          description: buildBoostingDescription({
            headline: "Kéo Tim Leviathan Về Tiki Outpost (Mở Sanguine Art)",
            bullets: [
              "Ghép nhóm đủ 5+ người cùng tàu **Beast Hunter** vào **Frozen Dimension (Sea Danger Level 6)** hạ Boss **Leviathan**.",
              "Bắn lao đóng băng và kéo **Leviathan Heart** về đảo **Tiki Outpost** để nhận Tim vào túi đồ.",
            ],
            requirement:
              "Tài khoản đã mở Sea 3 (khuyến nghị Lv 2000+) và **không đang bị cooldown săn Leviathan** (nếu mới đánh cần farm qua 20 Sea Events).",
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
          price: 75_000,
          shortDescription:
            "Săn Leviathan và kéo Tim vượt biển về tận thác Đảo Hydra để đóng băng hồ mở chuỗi Draco V4.",
          description: buildBoostingDescription({
            headline: "Kéo Tim Leviathan Về Đảo Hydra (Điều Kiện Draco V4)",
            bullets: [
              "Ghép nhóm 5+ người săn **Leviathan** tại Sea Danger 6, bắn lao bằng tàu Beast Hunter và kéo Tim về thẳng **thác nước Đảo Hydra**.",
              "Hoàn tất điều kiện đóng băng hồ Hydra để mở đường nâng cấp **Tộc Draco V4**.",
            ],
            requirement:
              "Tài khoản đã mở Sea 3 (khuyến nghị Lv 2000+) và không đang bị cooldown săn Leviathan.",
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
          name: "Nhiệm Vụ & Vật Phẩm · Lấy Nguyệt Thạch / Bóng Tối (8k / 1 Cái)",
          variantLabel: "Nguyệt Thạch (8k/cái)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 8_000,
          shortDescription:
            "Săn Nguyệt Thạch (Moonstone từ Boss Tyrant of the Skies) hoặc Mảnh Bóng Tối (Dark Fragment từ Darkbeard) — 8k/cái.",
          description: buildBoostingDescription({
            headline: "Lấy Nguyệt Thạch (Moonstone) / Mảnh Bóng Tối (8.000 ₫ / cái)",
            bullets: [
              "Đơn giá **8.000 ₫ / 1 cái** — chọn số lượng `x2`, `x5`, `x10` tùy nhu cầu trước khi đặt.",
              "**Nguyệt Thạch (Moonstone):** Rơi từ Boss Raid **Tyrant of the Skies** tại Tiki Outpost (Sea 3), dùng nghiên cứu nâng cấp Gravity.",
              "**Mảnh Bóng Tối (Dark Fragment):** Rơi từ Boss **Darkbeard** tại Dark Arena (Sea 2), dùng chế tạo Soul Guitar / học Sanguine Art.",
              "Vui lòng ghi rõ ở ô ghi chú đơn loại bạn cần lấy (Nguyệt Thạch hoặc Bóng Tối).",
            ],
            requirement:
              "Sea 3 cho Nguyệt Thạch (Moonstone) hoặc Sea 2 trở lên cho Mảnh Bóng Tối (Dark Fragment).",
            slaLabel: "1 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "1 – 6 giờ",
          servicePrerequisite:
            "Sea 3 (Nguyệt Thạch) hoặc Sea 2+ (Bóng Tối) · Ghi rõ loại cần lấy",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Đơn giá", value: "8.000 ₫ / 1 cái (hỗ trợ số lượng)" },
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
        "Draco V1 (23k), V2 (23k), V3 (15k), V4 1 Gear (15k), V4 Full Gear (75k), Súng Rồng (23k), Kiếm Rồng (30k), Full 8 Đai (60k).",
      accentTone: "amber",
      sortOrderBase: 100,
      packages: [
        {
          slug: "bf-draco-v4-full-gear",
          name: "Tộc Draco & Dojo · Up Draco V4 Full Gear",
          variantLabel: "Draco V4 Full Gear",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 75_000,
          badgeText: "DRACO · 8 GÓI",
          isFeatured: true,
          shortDescription:
            "Săn Prehistoric Island hoàn thành chuỗi Trial of Flames và nâng Draco V4 Full Gear.",
          description: buildBoostingDescription({
            headline: "Up Tộc Draco V4 Full Gear (Update Rồng)",
            bullets: [
              "Thắp đèn lồng tại Dragon Dojo, săn **Prehistoric Island** vào phòng núi lửa thực hiện chuỗi **Trial of Flames** và nâng **Draco V4 Full Gear**.",
              "Lắp kỹ năng Thorn Mail / Cometic Field đúng theo ghi chú của bạn.",
            ],
            requirement:
              "Bắt buộc đã có **Draco V3**, đạt **500 Mastery cả Dragonheart (Kiếm Rồng) và Dragonstorm (Súng Rồng)**, đã **kéo Tim Leviathan về Hydra** và có sẵn Fragment train Gear.",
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
          variantLabel: "Draco V1 (23k)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 23_000,
          shortDescription:
            "Học Dragon Tether, săn Prehistoric Island vượt sự kiện núi lửa lấy Dragon Egg và đổi Tộc Draco V1.",
          description: buildBoostingDescription({
            headline: "Lấy Tộc Draco V1 (Sea 3)",
            bullets: [
              "Học kỹ năng **Dragon Tether** từ Dragon Wizard tại Đảo Hydra.",
              "Đi Sea Danger Level 6 tìm **Prehistoric Island**, bảo vệ di tích trong sự kiện núi lửa lấy **Dragon Egg** và đổi **Draco V1**.",
            ],
            requirement:
              "Đã hoàn thành **Full 8 Đai Dojo (Đai Đen)** và có **Dragon Talon 500+ Mastery** tại Sea 3.",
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
          variantLabel: "Draco V2 (23k)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 23_000,
          shortDescription:
            "Thu thập 5 Fire Flowers (Hoa Lửa) và nâng cấp Tộc Draco lên V2 tại Dragon Wizard.",
          description: buildBoostingDescription({
            headline: "Up Tộc Draco V2",
            bullets: [
              "Nhận nhiệm vụ từ **Dragon Wizard** (Hydra), thu thập đủ **5 Fire Flowers** và nâng cấp **Draco V2**.",
            ],
            requirement:
              "Đang là **Tộc Draco V1** và có sẵn **1.000.000 Beli** phí nâng cấp trong game.",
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
          variantLabel: "Draco V3 (15k)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 15_000,
          shortDescription:
            "Hoàn thành nhiệm vụ săn Terrorshark tại Sea 3 để nâng cấp kỹ năng Primordial Reign (Draco V3).",
          description: buildBoostingDescription({
            headline: "Up Tộc Draco V3 (Primordial Reign)",
            bullets: [
              "Nhận nhiệm vụ từ Dragon Wizard, săn hạ **Terrorshark** tại Sea 3 và nâng cấp **Draco V3**.",
            ],
            requirement:
              "Đang là **Tộc Draco V2** và có sẵn **3.000.000 Beli** phí nâng cấp trong game.",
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
          price: 15_000,
          shortDescription:
            "Hoàn thành 1 lượt Trial of Flames tại Prehistoric Island & nâng thêm 1 Gear Draco V4.",
          description: buildBoostingDescription({
            headline: "Up Draco V4 — 1 Gear",
            bullets: [
              "Săn Prehistoric Island hoàn thành 1 lượt **Trial of Flames** và lắp thêm **1 Gear Draco V4**.",
            ],
            requirement:
              "Đã có **Draco V3**, **500 Mastery Dragonheart & Dragonstorm**, đã kéo Tim Leviathan về Hydra & đủ Fragment train.",
            slaLabel: "3 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "3 – 12 giờ",
          servicePrerequisite:
            "Draco V3 + 500 Mas 2 vũ khí Rồng + Tim về Hydra + Frag",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Nâng cấp", value: "+1 Gear Draco V4" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-lay-sung-rong-dragonstorm",
          name: "Tộc Draco & Dojo · Lấy Súng Rồng (Dragonstorm)",
          variantLabel: "Lấy Súng Rồng",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 23_000,
          shortDescription:
            "Farm đủ 2 Dragon Eggs, 10 Dinosaur Bones, 5 Dragon Scales & 30 Blaze Embers chế tạo Súng Rồng (Dragonstorm).",
          description: buildBoostingDescription({
            headline: "Lấy Súng Rồng — Dragonstorm (Legendary Gun)",
            bullets: [
              "Farm trọn bộ nguyên liệu chế tạo tại Dragon Hunter (Hydra): **2 Dragon Eggs, 10 Dinosaur Bones, 5 Dragon Scales và 30 Blaze Embers**.",
              "Chế tạo thành công **Dragonstorm** vào kho đồ.",
            ],
            requirement:
              "Sea 3 · Đã đạt **Đai Đỏ (Red Belt)** mở công thức và **Đai Đen (Black Belt)** để lấy Dragon Egg.",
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
          price: 30_000,
          shortDescription:
            "Farm đủ 1 Dragon Egg, 6 Dinosaur Bones & 15 Blaze Embers chế tạo Kiếm Rồng (Dragonheart).",
          description: buildBoostingDescription({
            headline: "Lấy Kiếm Rồng — Dragonheart (Legendary Sword)",
            bullets: [
              "Farm trọn bộ nguyên liệu chế tạo tại Dragon Hunter (Hydra): **1 Dragon Egg, 6 Dinosaur Bones và 15 Blaze Embers**.",
              "Chế tạo thành công **Dragonheart** vào kho đồ.",
            ],
            requirement:
              "Sea 3 · Đã đạt **Đai Đỏ (Red Belt)** mở công thức và **Đai Đen (Black Belt)** để lấy Dragon Egg.",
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
          price: 60_000,
          badgeText: "8 ĐAI",
          shortDescription:
            "Hoàn thành lần lượt 8 nhiệm vụ Dojo Trainer (Trắng → Đen). Lưu ý game giới hạn tối đa 3 đai mỗi 12 giờ.",
          description: buildBoostingDescription({
            headline: "Lấy Full 8 Đai Dojo (White → Black Belt)",
            bullets: [
              "Hoàn thành tuần tự **8 thử thách Dojo Trainer** tại Đảo Hydra: Trắng (20 NPC), Vàng (5 quái biển), Cam (Trade), Xanh lá (5 phút Sea Danger 5), Xanh dương (tương tác Trái), Tím (3 Elite Boss), Đỏ (Terrorshark/Sea Beast) và Đen (3 Dinosaur Bones tại Prehistoric Island).",
              "Mở khóa quyền lấy **Draco V1, Súng Rồng và Kiếm Rồng**.",
              "**Lưu ý thực tế từ game:** Dojo Trainer giới hạn tối đa **3 nhiệm vụ đai trong mỗi 12 giờ**, vì vậy hoàn thành đủ 8 đai cần tối thiểu 24 – 48 giờ thực tế.",
            ],
            requirement:
              "Tài khoản đã mở **Sea 3** và sở hữu võ **Dragon Talon đạt 500+ Mastery**.",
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

    // 11. NẠP ROBUX 120H (RATE 20K / 100 ROBUX · MUA NHIỀU GIẢM GIÁ)
    {
      id: "bf_robux_120h",
      variantGroup: "bf-robux-120h",
      title: "Nạp Robux 120h Chính Hãng (Rate 20K / 100R$)",
      shortTitle: "Robux 120h",
      icon: "robux",
      summary:
        "Rate gốc 20K = 100 Robux (chịu thuế 30%, chờ 120h về acc · không hỏi mật khẩu). Mua nhiều giảm dần đến 15% (còn 17K/100R$).",
      accentTone: "emerald",
      sortOrderBase: 110,
      packages: [
        {
          slug: "bf-robux-120h-100",
          name: "Robux 120h Chính Hãng · 100 Robux (Rate 20K · Mua Nhiều Giảm Giá)",
          variantLabel: "100 Robux",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 20_000,
          badgeText: "20K / 100R$",
          isFeatured: true,
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 3, unit_price: 19_500 },
            { min_qty: 5, unit_price: 19_000 },
            { min_qty: 10, unit_price: 18_500 },
            { min_qty: 20, unit_price: 18_000 },
            { min_qty: 50, unit_price: 17_500 },
          ],
          shortDescription:
            "Nhận thực 100 Robux sau 120h (tạo Gamepass 143 R$). Mua nhiều giảm sâu: x3 còn 19.5K · x5 còn 19K · x10 còn 18.5K · x20 còn 18K · x50 còn 17.5K.",
          description: buildRobux120hDescription({
            robuxReceive: 100,
            gamepassPrice: 143,
            priceVnd: 20_000,
            discountLabel:
              "Mua nhiều giảm tự động: x3 còn 19.5K · x5 còn 19K · x10 còn 18.5K · x20 còn 18K · x50 còn 17.5K/gói",
          }),
          slaHours: 2,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite:
            "Tạo sẵn Gamepass giá 143 Robux (đã tính thuế 30%) · Không cần mật khẩu",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Rate gốc", value: "20.000 ₫ / 100 Robux" },
            { label: "Giá Gamepass tạo", value: "143 Robux (nhận thực 100 R$)" },
            { label: "Ưu đãi mua nhiều", value: "x5: 19K · x10: 18.5K · x20: 18K · x50: 17.5K" },
            { label: "Thời gian về", value: "120 giờ (5 ngày Pending chuẩn Roblox)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-200",
          name: "Robux 120h Chính Hãng · 200 Robux (Giảm nhẹ 2.5%)",
          variantLabel: "200 Robux (-2.5%)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 39_000,
          originalPrice: 40_000,
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 3, unit_price: 38_000 },
            { min_qty: 5, unit_price: 37_000 },
            { min_qty: 10, unit_price: 36_000 },
          ],
          shortDescription:
            "Nhận thực 200 Robux sau 120h (tạo Gamepass 286 R$) — 39K (rate 19.5K/100R$). Mua x3 còn 38K, x5 còn 37K, x10 còn 36K.",
          description: buildRobux120hDescription({
            robuxReceive: 200,
            gamepassPrice: 286,
            priceVnd: 39_000,
            discountLabel:
              "Rate còn 19.5K / 100R$ (mua x3 còn 38K · x5 còn 37K · x10 còn 36K/gói)",
          }),
          slaHours: 2,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass giá 286 Robux · Không cần mật khẩu",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Nhận thực", value: "200 Robux (Rate 19.5K/100R$)" },
            { label: "Giá Gamepass tạo", value: "286 Robux (đã trừ thuế 30%)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-500",
          name: "Robux 120h Chính Hãng · 500 Robux (Giảm 5%)",
          variantLabel: "500 Robux (-5%)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 95_000,
          originalPrice: 100_000,
          badgeText: "-5%",
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 92_000 },
            { min_qty: 4, unit_price: 90_000 },
          ],
          shortDescription:
            "Nhận thực 500 Robux sau 120h (tạo Gamepass 715 R$) — chỉ 95K (rate 19K/100R$, gốc 100K).",
          description: buildRobux120hDescription({
            robuxReceive: 500,
            gamepassPrice: 715,
            priceVnd: 95_000,
            discountLabel: "Giảm 5% còn 19K / 100R$ (mua x2 còn 92K · x4 còn 90K/gói)",
          }),
          slaHours: 2,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass giá 715 Robux · Không cần mật khẩu",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Nhận thực", value: "500 Robux (Rate 19K/100R$)" },
            { label: "Giá Gamepass tạo", value: "715 Robux (đã trừ thuế 30%)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-1000",
          name: "Robux 120h Chính Hãng · 1.000 Robux (Giảm 7.5%)",
          variantLabel: "1.000 Robux (-7.5%)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 185_000,
          originalPrice: 200_000,
          badgeText: "-7.5%",
          isFeatured: true,
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 180_000 },
            { min_qty: 5, unit_price: 175_000 },
          ],
          shortDescription:
            "Nhận thực 1.000 Robux sau 120h (tạo Gamepass 1.429 R$) — chỉ 185K (rate 18.5K/100R$, tiết kiệm 15K).",
          description: buildRobux120hDescription({
            robuxReceive: 1_000,
            gamepassPrice: 1_429,
            priceVnd: 185_000,
            discountLabel: "Giảm 7.5% còn 18.5K / 100R$ (tiết kiệm 15.000 ₫ · x2 còn 180K)",
          }),
          slaHours: 2,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass giá 1.429 Robux · Không cần mật khẩu",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Nhận thực", value: "1.000 Robux (Rate 18.5K/100R$)" },
            { label: "Giá Gamepass tạo", value: "1.429 Robux (đã trừ thuế 30%)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-2000",
          name: "Robux 120h Chính Hãng · 2.000 Robux (Giảm 10%)",
          variantLabel: "2.000 Robux (-10%)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 360_000,
          originalPrice: 400_000,
          badgeText: "-10%",
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 2, unit_price: 352_000 },
            { min_qty: 5, unit_price: 345_000 },
          ],
          shortDescription:
            "Nhận thực 2.000 Robux sau 120h (tạo Gamepass 2.858 R$) — chỉ 360K (rate 18K/100R$, tiết kiệm 40K).",
          description: buildRobux120hDescription({
            robuxReceive: 2_000,
            gamepassPrice: 2_858,
            priceVnd: 360_000,
            discountLabel: "Giảm 10% còn 18K / 100 Robux (tiết kiệm 40.000 ₫)",
          }),
          slaHours: 3,
          slaLabel: "15 phút – 2 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass giá 2.858 Robux · Không cần mật khẩu",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Nhận thực", value: "2.000 Robux (Rate 18K/100R$)" },
            { label: "Giá Gamepass tạo", value: "2.858 Robux (đã trừ thuế 30%)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-5000",
          name: "Robux 120h Chính Hãng · 5.000 Robux (Giảm 12.5%)",
          variantLabel: "5.000 Robux (-12.5%)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 875_000,
          originalPrice: 1_000_000,
          badgeText: "-12.5%",
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [{ min_qty: 2, unit_price: 850_000 }],
          shortDescription:
            "Nhận thực 5.000 Robux sau 120h (tạo Gamepass 7.143 R$) — chỉ 875K (rate 17.5K/100R$, tiết kiệm 125K).",
          description: buildRobux120hDescription({
            robuxReceive: 5_000,
            gamepassPrice: 7_143,
            priceVnd: 875_000,
            discountLabel: "Giảm 12.5% còn 17.5K / 100 Robux (tiết kiệm 125.000 ₫)",
          }),
          slaHours: 4,
          slaLabel: "30 phút – 3 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass giá 7.143 Robux · Không cần mật khẩu",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Nhận thực", value: "5.000 Robux (Rate 17.5K/100R$)" },
            { label: "Giá Gamepass tạo", value: "7.143 Robux (đã trừ thuế 30%)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
        {
          slug: "bf-robux-120h-10000",
          name: "Robux 120h Chính Hãng · 10.000 Robux (Giảm 15%)",
          variantLabel: "10.000 Robux (-15%)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 1_700_000,
          originalPrice: 2_000_000,
          badgeText: "-15%",
          gameServiceType: "item",
          shortDescription:
            "Nhận thực 10.000 Robux sau 120h (tạo Gamepass 14.286 R$) — chỉ 1.700K (rate 17K/100R$, tiết kiệm 300K).",
          description: buildRobux120hDescription({
            robuxReceive: 10_000,
            gamepassPrice: 14_286,
            priceVnd: 1_700_000,
            discountLabel: "Giảm 15% còn 17K / 100 Robux (tiết kiệm 300.000 ₫)",
          }),
          slaHours: 4,
          slaLabel: "30 phút – 4 giờ (về sau 120h)",
          servicePrerequisite: "Tạo sẵn Gamepass giá 14.286 Robux · Không cần mật khẩu",
          prePurchaseNote: DEFAULT_ROBUX_120H_NOTE,
          customSpecs: [
            { label: "Nhận thực", value: "10.000 Robux (Rate 17K/100R$)" },
            { label: "Giá Gamepass tạo", value: "14.286 Robux (đã trừ thuế 30%)" },
          ],
          serviceFields: BLOX_FRUITS_ROBUX_120H_FIELDS,
        },
      ],
    },

    // 12. GAMEPASS BLOX FRUITS (7 GAMEPASS CHÍNH HÃNG · THEO RATE 20K / 100 ROBUX)
    {
      id: "bf_gamepass",
      variantGroup: "bf-gamepass",
      title: "Gamepass Blox Fruits (Gift Trực Tiếp · Rate Robux)",
      shortTitle: "Gamepass BF",
      icon: "gamepass",
      summary:
        "Đủ 7 Gamepass Blox Fruits tính chuẩn rate 20K/100R$: 2x Boss/Fast Boats (70k), +1 Storage (80k), 2x Money/Mastery (90k), Dark Blade (240k), Fruit Notifier (540k).",
      accentTone: "sky",
      sortOrderBase: 120,
      packages: [
        {
          slug: "bf-gp-dark-blade-yoru",
          name: "Gamepass Blox Fruits · Dark Blade (Kiếm Yoru · 1.200 R$)",
          variantLabel: "Dark Blade (1.200R$)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 1_200 * ROBUX_RATE_VND_PER_UNIT,
          badgeText: "7 GAMEPASS",
          isFeatured: true,
          gameServiceType: "item",
          shortDescription:
            "Gift trực tiếp Gamepass Dark Blade (Kiếm Yoru Mythical · 1.200 Robux) qua Username — không cần mật khẩu.",
          description: buildGiftItemDescription({
            itemTitle: "Gamepass Dark Blade (Kiếm Yoru)",
            robuxCost: 1_200,
            priceVnd: 1_200 * ROBUX_RATE_VND_PER_UNIT,
            highlights: [
              "Mở khóa thanh kiếm Mythical **Dark Blade (Yoru)** có thể nâng cấp lên Yoru V2 và Yoru V3 Slayer Skin.",
              "Chọn **Gift dùng ngay** hoặc **Store vào Rương** để giao dịch Trade với người chơi khác.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite:
            "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [
            { label: "Đủ 7 Gamepass", value: "70K – 540K (Rate 20K / 100R$)" },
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
          price: 450 * ROBUX_RATE_VND_PER_UNIT,
          gameServiceType: "item",
          shortDescription:
            "Gift trực tiếp Gamepass 2x Mastery (450 Robux) — nhân đôi tốc độ cày Mastery cho Trái, Kiếm, Súng và Võ.",
          description: buildGiftItemDescription({
            itemTitle: "Gamepass 2x Mastery",
            robuxCost: 450,
            priceVnd: 450 * ROBUX_RATE_VND_PER_UNIT,
            highlights: [
              "Nhân đôi lượng EXP Mastery vĩnh viễn cho mọi Trái Ác Quỷ, Kiếm, Súng và Võ.",
              "Rút ngắn một nửa thời gian mở chiêu cuối và điều kiện CDK / Godhuman / Draco.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [
            { label: "Giá gốc game", value: "450 Robux (Rate 20K / 100R$)" },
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
          price: 450 * ROBUX_RATE_VND_PER_UNIT,
          gameServiceType: "item",
          shortDescription:
            "Gift trực tiếp Gamepass 2x Money (450 Robux) — nhân đôi Beli nhận từ nhiệm vụ, Boss và Sea Beast.",
          description: buildGiftItemDescription({
            itemTitle: "Gamepass 2x Money",
            robuxCost: 450,
            priceVnd: 450 * ROBUX_RATE_VND_PER_UNIT,
            highlights: [
              "Nhân đôi toàn bộ lượng Beli từ Quest, Boss, Rương và săn Sea Beast.",
              "Cực kỳ hữu ích khi gom Beli mua Võ, Kiếm huyền thoại hoặc quay Random Trái.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [
            { label: "Giá gốc game", value: "450 Robux (Rate 20K / 100R$)" },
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
          price: 400 * ROBUX_RATE_VND_PER_UNIT,
          gameServiceType: "item",
          allowMultiQuantity: true,
          volumeTiers: [
            { min_qty: 3, unit_price: 78_000 },
            { min_qty: 5, unit_price: 76_000 },
          ],
          shortDescription:
            "Gift +1 Fruit Storage (400 Robux) tăng sức chứa rương trái. Mua từ x3 còn 78K, x5 còn 76K/slot.",
          description: buildGiftItemDescription({
            itemTitle: "Gamepass +1 Fruit Storage (Thêm 1 Slot Rương Trái)",
            robuxCost: 400,
            priceVnd: 400 * ROBUX_RATE_VND_PER_UNIT,
            highlights: [
              "Tăng thêm **+1 sức chứa** cho mỗi loại Trái Ác Quỷ trùng nhau trong rương (hỗ trợ mua nhiều slot cùng lúc).",
              "Mua nhiều có giảm nhẹ: **x3 còn 78.000 ₫/slot**, **x5 còn 76.000 ₫/slot**.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [
            { label: "Giá gốc game", value: "400 Robux (Rate 20K / 100R$)" },
            { label: "Mua nhiều", value: "x3: 78K/slot · x5: 76K/slot" },
          ],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-2x-boss-drops",
          name: "Gamepass Blox Fruits · 2x Boss Drops (350 R$)",
          variantLabel: "2x Boss Drops (350R$)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 350 * ROBUX_RATE_VND_PER_UNIT,
          gameServiceType: "item",
          shortDescription:
            "Gift Gamepass 2x Boss Drops (350 Robux) — nhân đôi tỷ lệ rơi vũ khí, phụ kiện và vật phẩm hiếm từ Boss.",
          description: buildGiftItemDescription({
            itemTitle: "Gamepass 2x Boss Drops Chance",
            robuxCost: 350,
            priceVnd: 350 * ROBUX_RATE_VND_PER_UNIT,
            highlights: [
              "Nhân đôi xác suất rơi trang bị, kiếm và phụ kiện hiếm từ toàn bộ Boss trong 3 Sea.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [
            { label: "Giá gốc game", value: "350 Robux (Rate 20K / 100R$)" },
          ],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-fast-boats",
          name: "Gamepass Blox Fruits · Fast Boats (350 R$)",
          variantLabel: "Fast Boats (350R$)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 350 * ROBUX_RATE_VND_PER_UNIT,
          gameServiceType: "item",
          shortDescription:
            "Gift Gamepass Fast Boats (350 Robux) — mở khóa thuyền Miracle & The Sentinel siêu tốc đi săn Sea Event.",
          description: buildGiftItemDescription({
            itemTitle: "Gamepass Fast Boats (Thuyền Nhanh)",
            robuxCost: 350,
            priceVnd: 350 * ROBUX_RATE_VND_PER_UNIT,
            highlights: [
              "Mở khóa các dòng thuyền tốc độ cao (Miracle & The Sentinel) giúp săn Sea Beast, Mirage Island và Đảo Cáo nhanh vượt trội.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [
            { label: "Giá gốc game", value: "350 Robux (Rate 20K / 100R$)" },
          ],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
        {
          slug: "bf-gp-fruit-notifier",
          name: "Gamepass Blox Fruits · Fruit Notifier (2.700 R$)",
          variantLabel: "Fruit Notifier (2.700R$)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 2_700 * ROBUX_RATE_VND_PER_UNIT,
          badgeText: "2.700 R$",
          gameServiceType: "item",
          shortDescription:
            "Gift Gamepass Fruit Notifier (2.700 Robux) — định vị chính xác khoảng cách (mét) mỗi khi Trái Ác Quỷ xuất hiện.",
          description: buildGiftItemDescription({
            itemTitle: "Gamepass Fruit Notifier (Định Vị Trái Ác Quỷ)",
            robuxCost: 2_700,
            priceVnd: 2_700 * ROBUX_RATE_VND_PER_UNIT,
            highlights: [
              "Thông báo ngay bằng âm thanh và hiển thị khoảng cách theo mét mỗi khi Trái Ác Quỷ mọc trên bản đồ.",
            ],
          }),
          slaHours: 1,
          slaLabel: "10 – 45 phút",
          servicePrerequisite: "Chỉ cần Username Roblox · Không hỏi mật khẩu",
          prePurchaseNote: DEFAULT_GIFT_ITEM_NOTE,
          customSpecs: [
            { label: "Giá gốc game", value: "2.700 Robux (Rate 20K / 100R$)" },
          ],
          serviceFields: BLOX_FRUITS_GIFT_UID_FIELDS,
        },
      ],
    },

    // 13. TRÁI ÁC QUỶ VĨNH VIỄN MYTHICAL (13 TRÁI · THEO RATE 20K / 100 ROBUX)
    {
      id: "bf_perm_fruits_mythical",
      variantGroup: "bf-perm-fruits-mythical",
      title: "Trái Vĩnh Viễn Mythical (Dragon, Kitsune, Yeti, Dough...)",
      shortTitle: "Perm Mythical",
      icon: "perm_fruit",
      summary:
        "13 Trái Vĩnh Viễn Mythical tính đúng theo rate 20K/100R$: Gravity (460k) đến Kitsune/Control (800k) và Dragon (1.000k).",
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

    // 14. TRÁI ÁC QUỶ VĨNH VIỄN FARM & PHỔ THÔNG (20 TRÁI · THEO RATE 20K / 100 ROBUX)
    {
      id: "bf_perm_fruits_farm",
      variantGroup: "bf-perm-fruits-farm",
      title: "Trái Vĩnh Viễn Farm & Legendary (Buddha, Portal, Magma, Light...)",
      shortTitle: "Perm Farm & Legend",
      icon: "perm_fruit",
      summary:
        "20 Trái Vĩnh Viễn từ Rocket (10k), Flame (110k), Magma (260k), Buddha (330k), Portal (400k) đến Blizzard (450k) — tính chuẩn rate 20K/100R$.",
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
 * 9 thẻ gọn đẹp chuẩn lưới 3×3 (6 thẻ Cày Thuê + 3 thẻ Robux/Gift) chứa trọn 110 gói con bên trong.
 * Toàn bộ 110 slug được giữ nguyên 100% để Admin bấm "Đồng bộ giá mới" cập nhật đè sạch không trùng dòng.
 */
export const BLOX_FRUITS_TEMPLATE_GROUPS: readonly BloxFruitsServiceGroupSeed[] = [
  // Hàng 1 — Cày Cơ Bản & Combo
  mustRawGroup("bf_combo_70k"),
  mergeTemplateGroups({
    id: "bf_cay_level_mastery",
    variantGroup: "bf-cay-level-mastery",
    title: "Cày Level & Mastery Blox Fruits",
    shortTitle: "Level & Mastery",
    icon: "level",
    summary:
      "9 gói: 5 mốc Cày Level (1→700, 700→1500, 1500→Max, 1→Max, NV Ẩn 2800–3000) + 4 mốc Cày Mastery Vũ khí & Trái (300/600).",
    accentTone: "blue",
    sortOrderBase: 20,
    primarySlug: "bf-cay-level-1-max",
    badgeText: "9 GÓI",
    sourceGroupIds: ["bf_cay_level", "bf_cay_mastery"],
  }),
  mergeTemplateGroups({
    id: "bf_beli_frag_raid",
    variantGroup: "bf-beli-frag-raid",
    title: "Cày Beli, Fragment & Raid Trái V2",
    shortTitle: "Beli, Frag & Raid",
    icon: "currency",
    summary:
      "9 gói: Beli 5M–100M (15k–300k), Fragment 5K–20K (8k–30k), Raid Thường V2 Full (23k) và Raid Mochi V2 Full (30k).",
    accentTone: "emerald",
    sortOrderBase: 35,
    primarySlug: "bf-cay-5m-beli",
    badgeText: "9 GÓI",
    sourceGroupIds: ["bf_beli_fragment", "bf_raid_trai"],
  }),

  // Hàng 2 — Trang Bị, Võ, Tộc & Rồng
  mergeTemplateGroups({
    id: "bf_vu_khi_vo_levi",
    variantGroup: "bf-vu-khi-vo-levi",
    title: "Lấy Vũ Khí Hiếm, Võ & Tim Leviathan",
    shortTitle: "Vũ Khí, Võ & Tim",
    icon: "weapons",
    summary:
      "15 gói: CDK, Yama, Tushita, Mỏ Neo, TTK, Soul Guitar, Fox Lamp, Full Đảo Cáo, Yoru V2/V3, Godhuman, Sanguine Art, Kéo Tim Tiki/Hydra & Nguyệt Thạch.",
    accentTone: "rose",
    sortOrderBase: 50,
    primarySlug: "bf-lay-cdk",
    badgeText: "15 GÓI",
    sourceGroupIds: ["bf_vu_khi_dao_cao", "bf_nhiem_vu_vat_pham"],
  }),
  mergeTemplateGroups({
    id: "bf_toc_v1_v4_boss",
    variantGroup: "bf-toc-v1-v4-boss",
    title: "Up Tộc V1–V4, Gear & Đánh Boss",
    shortTitle: "Tộc V1–V4 & Boss",
    icon: "race_v4",
    summary:
      "21 gói: Đủ Tộc V1/V2/V3 từ 3k (Cyborg V2 kèm V3), Gạt cần A–Z (30k), 1–3 Gear, Full Gear Thường (60k) / Cyborg (75k), Rip Indra & Dough King (15k).",
    accentTone: "sky",
    sortOrderBase: 70,
    primarySlug: "bf-gat-can-a-z",
    badgeText: "21 GÓI",
    sourceGroupIds: ["bf_toc_v4_boss", "bf_lay_toc_v1_v3"],
  }),
  mustRawGroup("bf_toc_draco"),

  // Hàng 3 — Robux 120h, Gamepass & Trái Vĩnh Viễn (Không hỏi mật khẩu)
  mustRawGroup("bf_robux_120h"),
  mustRawGroup("bf_gamepass"),
  mergeTemplateGroups({
    id: "bf_perm_fruits",
    variantGroup: "bf-perm-fruits",
    title: "Trái Ác Quỷ Vĩnh Viễn Blox Fruits (33 Trái)",
    shortTitle: "Trái Vĩnh Viễn",
    icon: "perm_fruit",
    summary:
      "Đủ 33 Trái Vĩnh Viễn (Mythical, Legendary, Farm) tính đúng rate 20K/100R$: Rocket (10k), Magma (260k), Buddha (330k), Portal (400k), Dough (480k), Kitsune (800k), Dragon (1.000k).",
    accentTone: "indigo",
    sortOrderBase: 130,
    primarySlug: "bf-perm-buddha",
    badgeText: "33 TRÁI PERM",
    sourceGroupIds: ["bf_perm_fruits_mythical", "bf_perm_fruits_farm"],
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
}

export function computeBloxFruitsTemplateStatuses(
  existingProducts: ReadonlyArray<{
    slug?: string | null;
    is_visible?: boolean | null;
    is_on_sale?: boolean | null;
  }>
): Record<string, BloxFruitsGroupInstalledStatus> {
  const bySlug = new Map<
    string,
    { is_visible: boolean; is_on_sale: boolean }
  >();
  for (const row of existingProducts) {
    if (typeof row.slug !== "string" || !row.slug) continue;
    bySlug.set(row.slug.toLowerCase(), {
      is_visible: Boolean(row.is_visible),
      is_on_sale: Boolean(row.is_on_sale),
    });
  }

  const statuses: Record<string, BloxFruitsGroupInstalledStatus> = {};
  for (const group of BLOX_FRUITS_TEMPLATE_GROUPS) {
    let installedCount = 0;
    let activeCount = 0;
    for (const pkg of group.packages) {
      const hit = bySlug.get(pkg.slug.toLowerCase());
      if (hit) {
        installedCount += 1;
        if (hit.is_visible && hit.is_on_sale) {
          activeCount += 1;
        }
      }
    }
    statuses[group.id] = {
      groupId: group.id,
      installedCount,
      activeCount,
      totalCount: group.packages.length,
    };
  }
  return statuses;
}

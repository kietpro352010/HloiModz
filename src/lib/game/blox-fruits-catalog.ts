import type {
  ProductCustomSpecItem,
  ServiceFieldConfig,
} from "@/lib/supabase/types";

export const BLOX_FRUITS_CATEGORY_SLUG = "roblox-blox-fruits";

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
  | "draco";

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
    placeholder: "Nhập chính xác tên đăng nhập Roblox (không nhập tên hiển thị)",
    required: true,
  },
  {
    id: "game_password",
    label: "Mật khẩu Roblox",
    placeholder: "Phân biệt chữ HOA / thường (ô nhập tự động che kín)",
    required: true,
  },
  {
    id: "backup_code",
    label: "Mã dự phòng 2FA (Backup Code)",
    placeholder:
      "Điền 2–3 mã dự phòng nếu acc bật xác minh 2 bước (để trống nếu chưa bật)",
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

export const BLOX_FRUITS_TEMPLATE_GROUPS: readonly BloxFruitsServiceGroupSeed[] =
  [
    // 1. COMBO 70K
    {
      id: "bf_combo_70k",
      variantGroup: null,
      title: "Combo Cày Thuê Trọn Gói 70K",
      shortTitle: "Combo 70K",
      icon: "combo",
      summary:
        "Lv 1→Max (2800) + Soul Guitar + CDK + Godhuman + Gạt Cần + 1 Tộc V4 Full Gear (tộc thường ngẫu nhiên).",
      accentTone: "amber",
      sortOrderBase: 10,
      packages: [
        {
          slug: "bf-combo-tron-goi-70k",
          name: "Combo Blox Fruits A–Z 70K (Max Lv + CDK + Soul Guitar + Godhuman + V4 Full Gear)",
          variantLabel: "Combo A–Z 70K",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 70_000,
          originalPrice: 155_000,
          badgeText: "COMBO 70K",
          isFeatured: true,
          shortDescription:
            "Trọn gói Lv 1 → Max (2800), Soul Guitar, CDK, Godhuman, Gạt cần và 1 Tộc V4 Full Gear (tộc thường ngẫu nhiên).",
          description: buildBoostingDescription({
            headline: "Combo Cày Thuê Blox Fruits A–Z (70.000 ₫)",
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
        "5 mốc: Lv 1→700 (10k), 700→1500 (15k), 1500→Max 2800 (15k), Lv 1→Max (30k) và Nhiệm vụ ẩn 2800→3000 (30k).",
      accentTone: "blue",
      sortOrderBase: 20,
      packages: [
        {
          slug: "bf-cay-level-1-max",
          name: "Cày Level Blox Fruits · Level 1 → Max (2800)",
          variantLabel: "Level 1 → Max",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 30_000,
          originalPrice: 40_000,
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
          price: 10_000,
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
          price: 15_000,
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
          price: 15_000,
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
          price: 30_000,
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
        "4 mốc Mastery: 1→300 & 1→600 cho Vũ khí / Võ (5k / 20k) và Trái Ác Quỷ (10k / 40k).",
      accentTone: "indigo",
      sortOrderBase: 30,
      packages: [
        {
          slug: "bf-mastery-1-600-vu-khi",
          name: "Cày Mastery · 1 → 600 (Vũ khí / Kiếm / Súng / Võ)",
          variantLabel: "1 → 600 (Vũ khí)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 20_000,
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
          price: 5_000,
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
          price: 10_000,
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
          price: 40_000,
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
        "Beli từ 5M (10k) đến 100M (200k) · Fragment 5K (5k), 10K (10k), 20K (20k).",
      accentTone: "emerald",
      sortOrderBase: 40,
      packages: [
        {
          slug: "bf-cay-5m-beli",
          name: "Cày Beli & Fragment · 5M Beli",
          variantLabel: "5M Beli",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 10_000,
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
          price: 20_000,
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
          price: 100_000,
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
          price: 200_000,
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
          price: 5_000,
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
          price: 10_000,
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
          price: 20_000,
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
          variantLabel: "CDK (30k)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 30_000,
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
          price: 20_000,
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
          price: 20_000,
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
          price: 30_000,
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
          price: 30_000,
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
          price: 15_000,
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
          price: 20_000,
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
          price: 40_000,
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
          price: 20_000,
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
          price: 50_000,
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
        "Người, Thỏ, Cá, Thiên Thần, Quỷ, Cyborg (V2/V3 từ 2k; Cyborg V2 tặng công V3) · Mở Cyborg V1 & Quỷ V1 (20k).",
      accentTone: "amber",
      sortOrderBase: 60,
      packages: [
        {
          slug: "bf-lay-toc-cyborg-v1",
          name: "Lấy Tộc V1/V2/V3 · Lấy Tộc Cyborg V1",
          variantLabel: "Lấy Cyborg V1",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 20_000,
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
            { label: "Giá từ", value: "2.000 ₫ (V2/V3) · 20.000 ₫ (V1)" },
            { label: "Cyborg", value: "Đặt Cyborg V2 (2k) hỗ trợ thêm V3" },
          ],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-lay-toc-quy-v1",
          name: "Lấy Tộc V1/V2/V3 · Lấy Tộc Quỷ (Ghoul V1)",
          variantLabel: "Lấy Quỷ V1",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 20_000,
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
          variantLabel: "Người V2 (2k)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 2_000,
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
          variantLabel: "Người V3 (2k)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 2_000,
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
          variantLabel: "Thỏ V2 (2k)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 2_000,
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
          variantLabel: "Thỏ V3 (2k)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 2_000,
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
          variantLabel: "Cá V2 (2k)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 2_000,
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
          variantLabel: "Cá V3 (3k)",
          variantSortOrder: 7,
          isPrimaryCard: false,
          price: 3_000,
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
          variantLabel: "Thiên Thần V2 (2k)",
          variantSortOrder: 8,
          isPrimaryCard: false,
          price: 2_000,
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
          variantLabel: "Thiên Thần V3 (3k)",
          variantSortOrder: 9,
          isPrimaryCard: false,
          price: 3_000,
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
          variantLabel: "Quỷ V2 (2k)",
          variantSortOrder: 10,
          isPrimaryCard: false,
          price: 2_000,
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
          variantLabel: "Quỷ V3 (5k)",
          variantSortOrder: 11,
          isPrimaryCard: false,
          price: 5_000,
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
          price: 2_000,
          badgeText: "KÈM V3",
          shortDescription:
            "Nâng cấp Cyborg V2 (2k) kèm hỗ trợ hoàn thành nhiệm vụ Cyborg V3 miễn phí công khi acc đủ điều kiện.",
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
        "Gạt cần A–Z (20k), 1/2/3 Gear (10k–30k), Full Gear thường (40k) / Cyborg (50k), Rip Indra & Dough King (10k).",
      accentTone: "sky",
      sortOrderBase: 70,
      packages: [
        {
          slug: "bf-gat-can-a-z",
          name: "Tộc V4 & Boss · Gạt Cần A–Z (Mở Khóa Trial V4)",
          variantLabel: "Gạt Cần A–Z",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 20_000,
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
          price: 10_000,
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
          price: 20_000,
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
          price: 30_000,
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
          price: 40_000,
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
          price: 50_000,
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
          price: 10_000,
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
          price: 10_000,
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
        "Raid Thường V2 Full chiêu (15k) và Raid Mochi / Dough V2 Full chiêu (20k) — shop tự mở chip Raid.",
      accentTone: "emerald",
      sortOrderBase: 80,
      packages: [
        {
          slug: "bf-raid-thuong-v2-full",
          name: "Raid Trái Ác Quỷ · Raid Thường V2 Full Chiêu",
          variantLabel: "Raid Thường Full",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 15_000,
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
          price: 20_000,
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
      variantGroup: "bf-nhiem_vu_vat_pham".replace(/_/g, "-"),
      title: "Nhiệm Vụ Võ & Săn Tim Leviathan",
      shortTitle: "Võ & Vật Phẩm",
      icon: "items_martial",
      summary:
        "Sanguine Art (10k), Godhuman (40k), Kéo Tim về Tiki (40k) / Hydra (50k), Nguyệt Thạch / Bóng Tối (5k/cái).",
      accentTone: "indigo",
      sortOrderBase: 90,
      packages: [
        {
          slug: "bf-lay-vo-godhuman",
          name: "Nhiệm Vụ & Vật Phẩm · Lấy Võ Godhuman",
          variantLabel: "Godhuman (40k)",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 40_000,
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
          price: 10_000,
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
          price: 40_000,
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
          price: 50_000,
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
          name: "Nhiệm Vụ & Vật Phẩm · Lấy Nguyệt Thạch / Bóng Tối (5k / 1 Cái)",
          variantLabel: "Nguyệt Thạch (5k/cái)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 5_000,
          shortDescription:
            "Săn Nguyệt Thạch (Moonstone từ Boss Tyrant of the Skies) hoặc Mảnh Bóng Tối (Dark Fragment từ Darkbeard) — 5k/cái.",
          description: buildBoostingDescription({
            headline: "Lấy Nguyệt Thạch (Moonstone) / Mảnh Bóng Tối (5.000 ₫ / cái)",
            bullets: [
              "Đơn giá **5.000 ₫ / 1 cái** — chọn số lượng `x2`, `x5`, `x10` tùy nhu cầu trước khi đặt.",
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
            { label: "Đơn giá", value: "5.000 ₫ / 1 cái (hỗ trợ số lượng)" },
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
        "Draco V1 (15k), V2 (15k), V3 (10k), V4 1 Gear (10k), V4 Full Gear (50k), Súng Rồng (15k), Kiếm Rồng (20k), Full 8 Đai (40k).",
      accentTone: "amber",
      sortOrderBase: 100,
      packages: [
        {
          slug: "bf-draco-v4-full-gear",
          name: "Tộc Draco & Dojo · Up Draco V4 Full Gear",
          variantLabel: "Draco V4 Full Gear",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 50_000,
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
          variantLabel: "Draco V1 (15k)",
          variantSortOrder: 1,
          isPrimaryCard: false,
          price: 15_000,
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
          variantLabel: "Draco V2 (15k)",
          variantSortOrder: 2,
          isPrimaryCard: false,
          price: 15_000,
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
          variantLabel: "Draco V3 (10k)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 10_000,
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
          price: 10_000,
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
          price: 15_000,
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
          price: 20_000,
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
          price: 40_000,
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
  ] as const;

export const BLOX_FRUITS_ALL_PACKAGES: readonly (BloxFruitsServicePackageSeed & {
  groupId: string;
  groupTitle: string;
  variantGroup: string | null;
  sortOrder: number;
})[] = BLOX_FRUITS_TEMPLATE_GROUPS.flatMap((group) =>
  group.packages.map((pkg, idx) => ({
    ...pkg,
    groupId: group.id,
    groupTitle: group.title,
    variantGroup: group.variantGroup,
    sortOrder: group.sortOrderBase + idx,
  }))
);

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

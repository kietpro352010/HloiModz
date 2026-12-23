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
    placeholder: "Điền 2–3 mã dự phòng nếu acc bật xác minh 2 bước (để trống nếu không bật)",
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
  "Không đăng nhập vào game trong lúc đơn đang ở trạng thái Đang xử lý để tránh văng phiên cày. Sau khi nhận ảnh bàn giao tại mục Đơn hàng, hãy đổi mật khẩu ngay.";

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
    `- Thời gian hoàn thành dự kiến: **${opts.slaLabel}** (tùy lượng đơn trong ngày).`,
    "",
    "### Quy trình bảo mật & bàn giao",
    "- Thông tin mật khẩu và mã dự phòng 2FA được che kín, chỉ thợ cày phụ trách đơn mới xem được.",
    "- Tuyệt đối **không đăng nhập vào game** khi trạng thái đơn đang là **Đang xử lý**.",
    "- Hoàn thành sẽ gửi **ảnh chụp kết quả trực tiếp tại Hóa đơn** để bạn kiểm tra.",
  ].join("\n");
}

export const BLOX_FRUITS_TEMPLATE_GROUPS: readonly BloxFruitsServiceGroupSeed[] =
  [
    // 1. SUPER COMBO 70K
    {
      id: "bf_combo_70k",
      variantGroup: null,
      title: "Combo Cày Thuê Trọn Gói 70K",
      shortTitle: "Combo 70K",
      icon: "combo",
      summary:
        "Lv 1→Max + Soul Guitar + CDK + Godhuman + Gạt Cần + 1 Tộc V4 Full Gear (tộc thường ngẫu nhiên).",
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
            "Trọn gói Lv 1 → Max + Soul Guitar + CDK + Godhuman + Gạt cần + 1 Tộc V4 Full Gear (tộc thường ngẫu nhiên).",
          description: buildBoostingDescription({
            headline: "Combo Siêu Hời Blox Fruits A–Z — Chỉ 70.000 ₫",
            bullets: [
              "Cày cấp độ **Lv 1 → Lv Max** (mở đầy đủ Sea 1, Sea 2, Sea 3).",
              "Lấy đầy đủ **Soul Guitar** + **Song Kiếm Oden (CDK)** + **Võ Godhuman**.",
              "Thực hiện **Gạt cần A–Z** và nâng **1 Tộc V4 Full Gear** (tộc thường ngẫu nhiên: Người / Thỏ / Cá / Thiên Thần).",
              "Tiết kiệm hơn 50% so với đặt lẻ từng gói riêng.",
            ],
            requirement:
              "Tài khoản từ Lv 1 trở lên đều đặt được; chuẩn bị Mã dự phòng 2FA nếu có bật xác minh 2 bước.",
            slaLabel: "24 – 72 giờ",
          }),
          slaHours: 72,
          slaLabel: "24 – 72 giờ",
          servicePrerequisite:
            "Nhận từ Lv 1 trở lên · Nên tắt PIN phụ & điền Mã dự phòng nếu bật 2FA",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Bao gồm Level", value: "Lv 1 → Lv Max" },
            { label: "Vũ khí & Võ", value: "CDK + Soul Guitar + Godhuman" },
            { label: "Tộc V4", value: "Gạt cần + 1 V4 Full Gear (tộc thường)" },
            { label: "Thời gian", value: "24 – 72 giờ · Có ảnh bàn giao" },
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
        "5 mốc từ Lv 1→700 (10k), 700→1500 (15k), 1500→Max (15k), Lv 1→Max (30k) & Nhiệm vụ ẩn 2800→3000 (30k).",
      accentTone: "blue",
      sortOrderBase: 20,
      packages: [
        {
          slug: "bf-cay-level-1-max",
          name: "Cày Level Blox Fruits · Level 1 → Max",
          variantLabel: "Level 1 → Max",
          variantSortOrder: 0,
          isPrimaryCard: true,
          price: 30_000,
          originalPrice: 40_000,
          badgeText: "BÁN CHẠY",
          isFeatured: true,
          shortDescription:
            "Cày cấp trọn gói từ Lv 1 lên Max Level qua Sea 1 → Sea 2 → Sea 3, giữ nguyên Beli & Trái ác quỷ.",
          description: buildBoostingDescription({
            headline: "Cày Level Blox Fruits — Mốc Level 1 → Max",
            bullets: [
              "Cày xuyên suốt từ **Sea 1 → Sea 2 → Sea 3** đến mốc Level tối đa.",
              "Tự động mở khóa các nhiệm vụ qua Sea (Boss Ice Admiral, Don Swan, rip_indra…).",
              "Giữ nguyên Beli, Fragment và Trái ác quỷ có trong rương của bạn.",
            ],
            requirement:
              "Tài khoản đang ở bất kỳ cấp độ nào từ Lv 1; khuyên dùng trái dễ farm (Buddha / Light / Magma) nếu có.",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite:
            "Nhận từ Lv 1 · Không vào game trong lúc đơn đang xử lý",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc cày", value: "Level 1 → Max (5 tùy chọn)" },
            { label: "Khu vực", value: "Sea 1 → Sea 2 → Sea 3" },
            { label: "Hình thức", value: "Cày an toàn · Giữ nguyên kho đồ" },
            { label: "Dự kiến xong", value: "6 – 24 giờ" },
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
            "Cày nhanh từ Lv 1 lên Lv 700 và hỗ trợ làm nhiệm vụ mở khóa sang Sea 2.",
          description: buildBoostingDescription({
            headline: "Cày Level Lv 1 → 700 (Lên Sea 2)",
            bullets: [
              "Đưa tài khoản lên đủ **Level 700** nhanh gọn.",
              "Hoàn thành nhiệm vụ đánh Ice Admiral để mở khóa **Sea 2**.",
            ],
            requirement: "Tài khoản ở Sea 1 (Lv 1 – 699).",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Tài khoản đang ở Sea 1 (Lv < 700)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc cày", value: "Lv 1 → 700" },
            { label: "Khu vực", value: "Sea 1 → Mở Sea 2" },
            { label: "Dự kiến xong", value: "2 – 6 giờ" },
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
            "Cày từ Lv 700 lên Lv 1500 tại Sea 2 và làm nhiệm vụ qua Sea 3.",
          description: buildBoostingDescription({
            headline: "Cày Level Lv 700 → 1500 (Lên Sea 3)",
            bullets: [
              "Cày từ **Level 700 lên Level 1500** tại Sea 2.",
              "Hỗ trợ hoàn thành nhiệm vụ qua **Sea 3** để sẵn sàng săn Boss & V4.",
            ],
            requirement: "Tài khoản đã mở Sea 2 (Lv 700+).",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite: "Tài khoản đã lên Sea 2 (từ Lv 700 trở lên)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc cày", value: "Lv 700 → 1500" },
            { label: "Khu vực", value: "Sea 2 → Mở Sea 3" },
            { label: "Dự kiến xong", value: "4 – 12 giờ" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-cay-level-1500-max",
          name: "Cày Level Blox Fruits · Lv 1500 → Max",
          variantLabel: "Lv 1500 → Max",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 15_000,
          shortDescription:
            "Cày từ Lv 1500 lên cấp độ tối đa tại Sea 3 nhanh gọn, giữ nguyên tài nguyên.",
          description: buildBoostingDescription({
            headline: "Cày Level Lv 1500 → Max (Sea 3)",
            bullets: [
              "Cày thẳng từ **Lv 1500 lên Max Level** tại Sea 3.",
              "Tích lũy thêm Beli và Mastery võ/trái trong quá trình farm.",
            ],
            requirement: "Tài khoản đã ở Sea 3 (từ Lv 1500 trở lên).",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite: "Tài khoản đã mở Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc cày", value: "Lv 1500 → Max" },
            { label: "Khu vực", value: "Sea 3" },
            { label: "Dự kiến xong", value: "4 – 12 giờ" },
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
          badgeText: "UPDATE MỚI",
          shortDescription:
            "Hoàn thành chuỗi nhiệm vụ ẩn mở cấp và đẩy Level từ 2800 lên 3000 bản cập nhật mới.",
          description: buildBoostingDescription({
            headline: "Làm Nhiệm Vụ Ẩn & Cày Mốc 2800 → 3000",
            bullets: [
              "Thực hiện đầy đủ chuỗi **nhiệm vụ ẩn mốc 2800 – 3000**.",
              "Đảm bảo bàn giao đủ cấp và chụp ảnh xác nhận tại Hóa đơn.",
            ],
            requirement: "Tài khoản đã đạt mốc Lv 2800 tại Sea 3.",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite: "Tài khoản đã đạt Lv 2800 trở lên tại Sea 3",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc cày", value: "Nhiệm vụ ẩn 2800 → 3000" },
            { label: "Khu vực", value: "Sea 3 · Update mới" },
            { label: "Dự kiến xong", value: "6 – 24 giờ" },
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
        "Cày Mastery 1→300 & 1→600 cho Vũ khí (5k / 20k) và Trái Ác Quỷ (10k / 40k).",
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
          badgeText: "MASTERY",
          isFeatured: true,
          shortDescription:
            "Đẩy Mastery tối đa 600 cho Kiếm, Súng hoặc Võ bất kỳ đã có sẵn trong túi đồ.",
          description: buildBoostingDescription({
            headline: "Cày Mastery 1 → 600 (Vũ Khí / Kiếm / Súng / Võ)",
            bullets: [
              "Nhận cày Mastery từ 1 lên **600 (Max)** cho Kiếm, Súng hoặc Võ bạn chỉ định.",
              "Không đổi Trái đang ăn, không tiêu tài nguyên cá nhân.",
            ],
            requirement:
              "Tài khoản đã sở hữu sẵn vũ khí / võ cần cày và mở khóa Sea 2/3 để farm nhanh.",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite:
            "Đã sở hữu sẵn Vũ khí cần cày · Ghi rõ tên vũ khí khi đặt",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Tùy chọn", value: "4 mốc (300/600 Vũ khí & Trái)" },
            { label: "Áp dụng", value: "Kiếm / Súng / Võ / Trái Ác Quỷ" },
            { label: "Dự kiến xong", value: "4 – 12 giờ" },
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
            "Mở full chiêu Mastery 300 cho Kiếm, Súng hoặc Võ với giá siêu rẻ chỉ 5k.",
          description: buildBoostingDescription({
            headline: "Cày Mastery 1 → 300 (Vũ Khí)",
            bullets: [
              "Cày nhanh lên **300 Mastery** để mở khóa đủ chiêu thức.",
              "Phù hợp cày điều kiện mở khóa CDK, Soul Guitar hoặc Godhuman.",
            ],
            requirement: "Tài khoản đã có sẵn vũ khí cần cày.",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite: "Đã sở hữu sẵn Vũ khí cần cày",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc Mastery", value: "1 → 300 (Vũ khí)" },
            { label: "Dự kiến xong", value: "1 – 4 giờ" },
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
            "Mở khóa đầy đủ chiêu thức Trái Ác Quỷ (Mastery 300) an toàn, nhanh gọn.",
          description: buildBoostingDescription({
            headline: "Cày Mastery 1 → 300 (Trái Ác Quỷ)",
            bullets: [
              "Cày lên đủ **300 Mastery** cho Trái Ác Quỷ bạn đang ăn (hoặc Trái Vĩnh Viễn).",
              "Mở khóa đầy đủ chiêu Z, X, C, V, F.",
            ],
            requirement:
              "Tài khoản đang ăn sẵn Trái cần cày (hoặc có Perm Fruit tương ứng).",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Đang ăn sẵn Trái cần cày (hoặc có Perm Fruit)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc Mastery", value: "1 → 300 (Trái Ác Quỷ)" },
            { label: "Dự kiến xong", value: "2 – 6 giờ" },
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
            "Đẩy Max 600 Mastery cho Trái Ác Quỷ để đạt tối đa sát thương PvP / săn Boss.",
          description: buildBoostingDescription({
            headline: "Cày Mastery 1 → 600 (Trái Ác Quỷ)",
            bullets: [
              "Cày thẳng lên **600 Mastery (Max)** cho Trái Ác Quỷ đang ăn.",
              "Tăng tối đa sát thương kỹ năng khi đánh PvP và sự kiện biển.",
            ],
            requirement:
              "Đang ăn sẵn Trái cần cày & đã mở Sea 3 (khuyến nghị Lv 1500+).",
            slaLabel: "8 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "8 – 24 giờ",
          servicePrerequisite:
            "Đang ăn sẵn Trái cần cày · Khuyến nghị đã mở Sea 3",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mốc Mastery", value: "1 → 600 (Trái Ác Quỷ)" },
            { label: "Dự kiến xong", value: "8 – 24 giờ" },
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
          badgeText: "BELI / FRAG",
          shortDescription:
            "Cày đủ 5.000.000 Beli sạch bằng săn Sea Beast / Boss — không tiêu tài nguyên sẵn có.",
          description: buildBoostingDescription({
            headline: "Cày 5M Beli Blox Fruits",
            bullets: [
              "Cày cộng thêm đúng **5.000.000 Beli** vào tài khoản (có thể đặt nhiều gói).",
              "Chụp ảnh số dư Beli trước & sau khi hoàn tất gửi vào Hóa đơn.",
            ],
            requirement: "Khuyến nghị đã mở Sea 2 hoặc Sea 3 (Lv 700+).",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Gói Beli", value: "5M / 10M / 50M / 100M Beli" },
            { label: "Gói Fragment", value: "5K / 10K / 20K Fragment" },
            { label: "Minh bạch", value: "Chụp ảnh số dư trước & sau" },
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
          shortDescription: "Cày cộng thêm 10.000.000 Beli sạch tại Sea 2 / Sea 3.",
          description: buildBoostingDescription({
            headline: "Cày 10M Beli Blox Fruits",
            bullets: ["Cày đủ **10.000.000 Beli** sạch, giữ nguyên vật phẩm rương."],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "3 – 8 giờ",
          }),
          slaHours: 8,
          slaLabel: "3 – 8 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+10.000.000 Beli" },
            { label: "Dự kiến xong", value: "3 – 8 giờ" },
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
          shortDescription: "Cày cộng thêm 50.000.000 Beli sạch (săn Sea Beast / Event Sea 3).",
          description: buildBoostingDescription({
            headline: "Cày 50M Beli Blox Fruits",
            bullets: ["Cày cộng đủ **50.000.000 Beli** sạch, phù hợp mua võ/trái/kiếm."],
            requirement: "Đã mở Sea 2/3 (khuyến nghị Lv 1500+).",
            slaLabel: "12 – 36 giờ",
          }),
          slaHours: 36,
          slaLabel: "12 – 36 giờ",
          servicePrerequisite: "Đã mở Sea 2/3 (khuyến nghị Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+50.000.000 Beli" },
            { label: "Dự kiến xong", value: "12 – 36 giờ" },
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
          shortDescription: "Gói lớn cày đủ 100.000.000 Beli sạch, bàn giao ảnh chụp chi tiết.",
          description: buildBoostingDescription({
            headline: "Cày 100M Beli Blox Fruits",
            bullets: ["Cày cộng đủ **100.000.000 Beli** an toàn, giữ nguyên kho trái."],
            requirement: "Đã mở Sea 3 (Lv 1500+).",
            slaLabel: "24 – 60 giờ",
          }),
          slaHours: 60,
          slaLabel: "24 – 60 giờ",
          servicePrerequisite: "Đã mở Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+100.000.000 Beli" },
            { label: "Dự kiến xong", value: "24 – 60 giờ" },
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
          shortDescription: "Cày 5.000 Fragment qua Raid — dùng reset chỉ số, random tộc hoặc thức tỉnh.",
          description: buildBoostingDescription({
            headline: "Cày 5K Fragment Blox Fruits",
            bullets: ["Kéo Raid tích lũy đủ **+5.000 Fragment** sạch vào tài khoản."],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "1 – 3 giờ",
          }),
          slaHours: 3,
          slaLabel: "1 – 3 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+5.000 Fragment" },
            { label: "Dự kiến xong", value: "1 – 3 giờ" },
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
          shortDescription: "Cày 10.000 Fragment qua Raid nhanh gọn trong vài giờ.",
          description: buildBoostingDescription({
            headline: "Cày 10K Fragment Blox Fruits",
            bullets: ["Kéo Raid tích lũy đủ **+10.000 Fragment** vào tài khoản."],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "2 – 5 giờ",
          }),
          slaHours: 5,
          slaLabel: "2 – 5 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+10.000 Fragment" },
            { label: "Dự kiến xong", value: "2 – 5 giờ" },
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
          shortDescription: "Cày 20.000 Fragment đủ dùng Up V4, thức tỉnh Trái và mua Võ.",
          description: buildBoostingDescription({
            headline: "Cày 20K Fragment Blox Fruits",
            bullets: ["Kéo Raid tích lũy đủ **+20.000 Fragment** an toàn."],
            requirement: "Đã mở Sea 2 trở lên (Lv 700+).",
            slaLabel: "3 – 8 giờ",
          }),
          slaHours: 8,
          slaLabel: "3 – 8 giờ",
          servicePrerequisite: "Đã mở Sea 2 trở lên (Lv 700+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Định mức", value: "+20.000 Fragment" },
            { label: "Dự kiến xong", value: "3 – 8 giờ" },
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
          badgeText: "HOT · 10 GÓI",
          isFeatured: true,
          shortDescription:
            "Làm trọn bộ 6 cuộn giấy Yama & Tushita để mở khóa Song Kiếm Oden (Cursed Dual Katana).",
          description: buildBoostingDescription({
            headline: "Lấy Kiếm CDK (Cursed Dual Katana — Song Kiếm Oden)",
            bullets: [
              "Hoàn thành đầy đủ 6 thử thách Cuộn giấy Yama & Tushita tại Sea 3.",
              "Đánh Boss Cursed Skeleton và nhận **Cursed Dual Katana** vào rương.",
            ],
            requirement:
              "Tài khoản Lv 2200+ (Sea 3), đã có sẵn Yama & Tushita 350 Mastery (nếu chưa có hãy đặt thêm gói Yama/Tushita trong nhóm này).",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite:
            "Sea 3 (Lv 2200+) · Đã có Yama & Tushita (hoặc đặt kèm trong giỏ)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Số lựa chọn", value: "10 gói Kiếm / Súng / Đảo Cáo" },
            { label: "Khu vực", value: "Sea 2 & Sea 3" },
            { label: "Dự kiến xong", value: "4 – 12 giờ" },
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
          shortDescription: "Săn đủ 30 Elite Hunter tại Sea 3 và rút Kiếm Yama vào kho đồ.",
          description: buildBoostingDescription({
            headline: "Lấy Kiếm Yama (30 Elite Hunter)",
            bullets: [
              "Săn đủ 30 nhiệm vụ Elite Hunter tại Sea 3.",
              "Rút thành công **Kiếm Yama** và bàn giao ảnh kho đồ.",
            ],
            requirement: "Tài khoản đã mở Sea 3 (Lv 1500+).",
            slaLabel: "3 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "3 – 10 giờ",
          servicePrerequisite: "Tài khoản đã lên Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "Kiếm Yama (Mythical / Legendary)" },
            { label: "Khu vực", value: "Sea 3" },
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
          shortDescription: "Đốt 5 đuốc trong sự kiện Rip Indra, đánh Longma và nhận Kiếm Tushita.",
          description: buildBoostingDescription({
            headline: "Lấy Kiếm Tushita (Sea 3)",
            bullets: [
              "Vào cửa ẩn khi Boss Rip Indra xuất hiện, thắp đủ 5 ngọn đuốc.",
              "Tiêu diệt Boss Longma và nhận **Kiếm Tushita**.",
            ],
            requirement: "Tài khoản đã đạt Lv 2000+ tại Sea 3.",
            slaLabel: "3 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "3 – 12 giờ",
          servicePrerequisite: "Tài khoản Lv 2000+ tại Sea 3",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "Kiếm Tushita" },
            { label: "Khu vực", value: "Sea 3 (Lv 2000+)" },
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
            "Chế tạo Monster Magnet, săn Terror Shark giữ Mỏ Neo và lấy Shark Anchor.",
          description: buildBoostingDescription({
            headline: "Lấy Mỏ Neo (Shark Anchor)",
            bullets: [
              "Farm nguyên liệu biển chế tạo Shark Tooth Necklace, Terror Jaw & Monster Magnet.",
              "Tiêu diệt Terror Shark đặc biệt để nhận **Mỏ Neo (Shark Anchor)**.",
            ],
            requirement: "Tài khoản đã mở Sea 3 (khuyến nghị Lv 2000+).",
            slaLabel: "6 – 18 giờ",
          }),
          slaHours: 18,
          slaLabel: "6 – 18 giờ",
          servicePrerequisite: "Tài khoản ở Sea 3 (khuyến nghị Lv 2000+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "Mỏ Neo (Shark Anchor)" },
            { label: "Khu vực", value: "Sea 3 · Sea Events" },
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
            "Săn đủ 3 thanh kiếm Huyền thoại (Shisui, Saddi, Wando), cày 300 Mastery và ghép Tam Bảo Kiếm.",
          description: buildBoostingDescription({
            headline: "Lấy Tam Bảo Kiếm (True Triple Katana — TTK)",
            bullets: [
              "Săn NPC Legendary Sword Dealer mua đủ 3 thanh Shisui, Saddi, Wando.",
              "Luyện đủ 300 Mastery mỗi thanh và ghép **Tam Bảo Kiếm (TTK)**.",
            ],
            requirement:
              "Tài khoản đã mở Sea 2 và có sẵn khoảng 8M Beli để mua kiếm (hoặc đặt kèm gói 10M Beli).",
            slaLabel: "8 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "8 – 24 giờ",
          servicePrerequisite: "Đã mở Sea 2 · Có sẵn ~8M Beli để mua 3 kiếm + ghép",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "True Triple Katana (TTK)" },
            { label: "Yêu cầu Beli", value: "~8M Beli sẵn trong acc" },
          ],
          serviceFields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
        },
        {
          slug: "bf-lay-soul-guitar",
          name: "Lấy Vũ Khí Hiếm · Đàn Soul Guitar",
          variantLabel: "Soul Guitar",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 15_000,
          shortDescription:
            "Giải mã đầy đủ câu đố Trăng Tròn tại Haunted Castle và chế tạo súng Soul Guitar.",
          description: buildBoostingDescription({
            headline: "Lấy Súng Soul Guitar (Sea 3)",
            bullets: [
              "Giải toàn bộ Puzzle Trăng Tròn tại Đảo Ma (Haunted Castle).",
              "Farm đủ xương, Ectoplasm, Dark Fragment & chế tạo **Soul Guitar**.",
            ],
            requirement: "Tài khoản Lv 2300+ (Sea 3) và có sẵn 5.000 Fragment.",
            slaLabel: "3 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "3 – 12 giờ",
          servicePrerequisite: "Sea 3 (Lv 2300+) · Có sẵn 5.000 Fragment",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "Súng Soul Guitar (Mythical)" },
            { label: "Yêu cầu", value: "Lv 2300+ & 5.000 Fragment" },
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
            "Săn Đảo Cáo (Kitsune Island), thu thập Lửa Xanh (Azure Ember) và đổi Đèn Cáo (Fox Lamp).",
          description: buildBoostingDescription({
            headline: "Lấy Kiếm Fox Lamp (Đèn Cáo — Kitsune Shrine)",
            bullets: [
              "Săn Đảo Cáo tại Sea Danger 6 và nhặt Azure Ember dâng Miếu Cáo.",
              "Đổi thành công kiếm **Fox Lamp** vào kho đồ.",
            ],
            requirement: "Tài khoản đã mở Sea 3 (khuyến nghị Lv 2000+).",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite: "Tài khoản đã mở Sea 3 (khuyến nghị Lv 2000+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vật phẩm", value: "Fox Lamp (Đèn Cáo)" },
            { label: "Sự kiện", value: "Kitsune Island (Sea 3)" },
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
            "Lấy trọn bộ vật phẩm Đảo Cáo: Fox Lamp, Kitsune Mask, Kitsune Ribbon, Danh hiệu & Haki.",
          description: buildBoostingDescription({
            headline: "Full Đảo Cáo (Trọn bộ vật phẩm Kitsune Shrine)",
            bullets: [
              "Săn liên tục Đảo Cáo & Azure Ember cho đến khi đủ trọn bộ vật phẩm Miếu Cáo.",
              "Bao gồm **Fox Lamp + Mặt nạ Cáo (Mask) + Dải ruy băng Cáo (Ribbon) + Danh hiệu**.",
            ],
            requirement: "Tài khoản đã mở Sea 3 (khuyến nghị Lv 2000+).",
            slaLabel: "12 – 36 giờ",
          }),
          slaHours: 36,
          slaLabel: "12 – 36 giờ",
          servicePrerequisite: "Tài khoản đã mở Sea 3 (khuyến nghị Lv 2000+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Trọn bộ", value: "Fox Lamp + Mask + Ribbon + Title" },
            { label: "Dự kiến xong", value: "12 – 36 giờ" },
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
            "Làm chuỗi nhiệm vụ Thư tình (Love Letter Quest) nâng cấp Dark Blade lên Yoru V2.",
          description: buildBoostingDescription({
            headline: "Nâng Cấp Yoru V2 (Dark Blade V2)",
            bullets: [
              "Thực hiện đầy đủ chuỗi nhiệm vụ Thư tình nâng cấp **Yoru V2**.",
              "Mở hiệu ứng chiêu thức lớn hơn và sát thương cao hơn.",
            ],
            requirement: "Tài khoản đã sở hữu sẵn Gamepass Yoru (Dark Blade).",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Tài khoản BẮT BUỘC đã có sẵn Yoru (Dark Blade)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Yoru V2 (Dark Blade V2)" },
            { label: "Điều kiện", value: "Đã có sẵn Yoru V1" },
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
            "Săn 2 Fist of Darkness + đánh Râu Đen để mở khóa Skin trắng Yoru V3 (Slayer Skin).",
          description: buildBoostingDescription({
            headline: "Nâng Cấp Yoru V3 (Slayer Skin — Kiếm Trắng)",
            bullets: [
              "Tìm đủ điều kiện Fist of Darkness, triệu hồi Râu Đen và kích hoạt **Yoru V3 (Slayer Skin)**.",
              "Hiệu ứng kiếm màu trắng cực hiếm tại Sea 2.",
            ],
            requirement:
              "Đã có Yoru V2, mở Sea 2 và đã lên Tộc V3 (Người/Thỏ/Cá/Thiên thần).",
            slaLabel: "8 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "8 – 24 giờ",
          servicePrerequisite:
            "Đã có Yoru V2 + Sea 2 + đã mở Tộc V3 thường (Human/Mink/Shark/Angel)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Nâng cấp", value: "Yoru V3 (Slayer Skin)" },
            { label: "Dự kiến xong", value: "8 – 24 giờ" },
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
        "Người, Thỏ, Cá, Thiên Thần, Quỷ, Cyborg (V2/V3 từ 2k, Cyborg V3 Free) · Lấy Cyborg V1 & Quỷ V1 (20k).",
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
          badgeText: "TỪ 2K · 13 GÓI",
          shortDescription:
            "Săn Fist of Darkness + Core Brain (Raid Law) để mở khóa Tộc Cyborg V1 tại Sea 2.",
          description: buildBoostingDescription({
            headline: "Lấy Tộc Cyborg V1 (Sea 2)",
            bullets: [
              "Săn Fist of Darkness nạp vào máy Raid Law, sau đó đi Raid Law lấy **Core Brain**.",
              "Mở phòng bí mật và kích hoạt **Tộc Cyborg V1** cho tài khoản.",
            ],
            requirement: "Đã mở Sea 2 và có sẵn tối thiểu 2.500 Fragment.",
            slaLabel: "4 – 16 giờ",
          }),
          slaHours: 16,
          slaLabel: "4 – 16 giờ",
          servicePrerequisite: "Đã mở Sea 2 · Có sẵn tối thiểu 2.500 Fragment",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Số tùy chọn", value: "13 gói Tộc V1 / V2 / V3" },
            { label: "Giá từ", value: "2.000 ₫ (V2/V3) · 20.000 ₫ (V1)" },
            { label: "Ưu đãi Cyborg", value: "Cyborg V2 (2k) tặng Free V3" },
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
            "Săn Hellfire Torch (Boss Cursed Captain) + 100 Ectoplasm để mở khóa Tộc Quỷ (Ghoul V1).",
          description: buildBoostingDescription({
            headline: "Lấy Tộc Quỷ (Ghoul V1)",
            bullets: [
              "Farm đủ 100 Ectoplasm và săn Boss Cursed Captain rớt **Hellfire Torch**.",
              "Đổi **Tộc Quỷ (Ghoul V1)** tại NPC Experimic trên Tàu Ma (Cursed Ship).",
            ],
            requirement: "Tài khoản Lv 1000+ tại Sea 2.",
            slaLabel: "3 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "3 – 12 giờ",
          servicePrerequisite: "Đã mở Sea 2 (Lv 1000+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Tộc mở khóa", value: "Ghoul V1 (Tộc Quỷ)" },
            { label: "Khu vực", value: "Sea 2 · Cursed Ship" },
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
          shortDescription: "Làm nhiệm vụ 3 bông hoa nâng cấp Tộc Người lên V2.",
          description: buildBoostingDescription({
            headline: "Up Tộc Người (Human) V2",
            bullets: ["Hoàn thành nhiệm vụ Alchemist 3 bông hoa lên **Human V2**."],
            requirement: "Đang là Tộc Người V1, Lv 850+, đã làm Colosseum Quest & có 500k Beli.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite: "Đang là Tộc Người V1 · Sea 2 (Lv 850+) · Có sẵn 500k Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Tộc Người V2" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-nguoi-v3",
          name: "Lấy Tộc V1/V2/V3 · Tộc Người (Human) V3",
          variantLabel: "Người V3 (2k)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 2_000,
          shortDescription: "Đánh 3 Boss Sea 2 nâng cấp Tộc Người lên V3 (Last Resort).",
          description: buildBoostingDescription({
            headline: "Up Tộc Người (Human) V3",
            bullets: ["Đánh Boss Diamond, Jeremy, Orbitus và mở khóa **Human V3**."],
            requirement: "Đã có Human V2, Lv 1000+ & có sẵn 2M Beli.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite: "Đã có Tộc Người V2 · Lv 1000+ · Có sẵn 2M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Tộc Người V3" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-tho-v2",
          name: "Lấy Tộc V1/V2/V3 · Tộc Thỏ (Mink) V2",
          variantLabel: "Thỏ V2 (2k)",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 2_000,
          shortDescription: "Hoàn thành nhiệm vụ 3 bông hoa nâng cấp Tộc Thỏ lên V2.",
          description: buildBoostingDescription({
            headline: "Up Tộc Thỏ (Mink) V2",
            bullets: ["Hoàn thành nhiệm vụ 3 bông hoa nâng cấp **Mink V2**."],
            requirement: "Đang là Tộc Thỏ V1, Sea 2 (Lv 850+) & có 500k Beli.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite: "Đang là Tộc Thỏ V1 · Sea 2 (Lv 850+) · Có sẵn 500k Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Tộc Thỏ V2" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-tho-v3",
          name: "Lấy Tộc V1/V2/V3 · Tộc Thỏ (Mink) V3",
          variantLabel: "Thỏ V3 (2k)",
          variantSortOrder: 5,
          isPrimaryCard: false,
          price: 2_000,
          shortDescription: "Thu thập 30 rương nâng cấp Tộc Thỏ lên V3 (Agility).",
          description: buildBoostingDescription({
            headline: "Up Tộc Thỏ (Mink) V3",
            bullets: ["Nhặt đủ 30 rương tại Sea 2 mở khóa kỹ năng tốc biến **Mink V3**."],
            requirement: "Đã có Mink V2, Lv 1000+ & có sẵn 2M Beli.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite: "Đã có Tộc Thỏ V2 · Lv 1000+ · Có sẵn 2M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Tộc Thỏ V3" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-ca-v2",
          name: "Lấy Tộc V1/V2/V3 · Tộc Cá (Shark) V2",
          variantLabel: "Cá V2 (2k)",
          variantSortOrder: 6,
          isPrimaryCard: false,
          price: 2_000,
          shortDescription: "Nâng cấp Tộc Cá lên V2 (bơi nước không mất máu).",
          description: buildBoostingDescription({
            headline: "Up Tộc Cá (Shark) V2",
            bullets: ["Làm nhiệm vụ 3 bông hoa mở khóa **Shark V2** miễn sát thương nước."],
            requirement: "Đang là Tộc Cá V1, Sea 2 (Lv 850+) & có 500k Beli.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite: "Đang là Tộc Cá V1 · Sea 2 (Lv 850+) · Có sẵn 500k Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Tộc Cá V2" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-ca-v3",
          name: "Lấy Tộc V1/V2/V3 · Tộc Cá (Shark) V3",
          variantLabel: "Cá V3 (3k)",
          variantSortOrder: 7,
          isPrimaryCard: false,
          price: 3_000,
          shortDescription: "Săn Sea Beast nâng cấp Tộc Cá lên V3 (Water Body giảm 80% sát thương).",
          description: buildBoostingDescription({
            headline: "Up Tộc Cá (Shark) V3",
            bullets: ["Săn Sea Beast tại Sea 2 và mở khóa giáp nước **Shark V3**."],
            requirement: "Đã có Shark V2, Lv 1000+ & có sẵn 2M Beli.",
            slaLabel: "1 – 3 giờ",
          }),
          slaHours: 3,
          slaLabel: "1 – 3 giờ",
          servicePrerequisite: "Đã có Tộc Cá V2 · Lv 1000+ · Có sẵn 2M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Tộc Cá V3" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-thien-than-v2",
          name: "Lấy Tộc V1/V2/V3 · Tộc Thiên Thần (Angel) V2",
          variantLabel: "Thiên Thần V2 (2k)",
          variantSortOrder: 8,
          isPrimaryCard: false,
          price: 2_000,
          shortDescription: "Làm nhiệm vụ 3 bông hoa nâng cấp Tộc Thiên Thần lên V2.",
          description: buildBoostingDescription({
            headline: "Up Tộc Thiên Thần (Angel) V2",
            bullets: ["Hoàn thành nhiệm vụ Alchemist nâng cấp **Angel V2**."],
            requirement: "Đang là Tộc Thiên Thần V1, Sea 2 (Lv 850+) & có 500k Beli.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite: "Đang là Thiên Thần V1 · Sea 2 (Lv 850+) · Có sẵn 500k Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Tộc Thiên Thần V2" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-thien-than-v3",
          name: "Lấy Tộc V1/V2/V3 · Tộc Thiên Thần (Angel) V3",
          variantLabel: "Thiên Thần V3 (3k)",
          variantSortOrder: 9,
          isPrimaryCard: false,
          price: 3_000,
          shortDescription: "Hoàn thành nhiệm vụ hạ gục người chơi cùng tộc mở khóa Angel V3.",
          description: buildBoostingDescription({
            headline: "Up Tộc Thiên Thần (Angel) V3",
            bullets: ["Hỗ trợ hoàn thành nhiệm vụ PvP cùng tộc mở khóa hồi máu **Angel V3**."],
            requirement: "Đã có Angel V2, Lv 1000+ & có sẵn 2M Beli.",
            slaLabel: "1 – 3 giờ",
          }),
          slaHours: 3,
          slaLabel: "1 – 3 giờ",
          servicePrerequisite: "Đã có Thiên Thần V2 · Lv 1000+ · Có sẵn 2M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Tộc Thiên Thần V3" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-quy-v2",
          name: "Lấy Tộc V1/V2/V3 · Tộc Quỷ (Ghoul) V2",
          variantLabel: "Quỷ V2 (2k)",
          variantSortOrder: 10,
          isPrimaryCard: false,
          price: 2_000,
          shortDescription: "Hoàn thành nhiệm vụ 3 bông hoa nâng cấp Tộc Quỷ lên V2 (hút máu).",
          description: buildBoostingDescription({
            headline: "Up Tộc Quỷ (Ghoul) V2",
            bullets: ["Làm nhiệm vụ 3 bông hoa kích hoạt hút máu **Ghoul V2**."],
            requirement: "Đang là Tộc Quỷ V1, Sea 2 (Lv 850+) & có 500k Beli.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite: "Đang là Tộc Quỷ V1 · Sea 2 (Lv 850+) · Có sẵn 500k Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Tộc Quỷ V2" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-quy-v3",
          name: "Lấy Tộc V1/V2/V3 · Tộc Quỷ (Ghoul) V3",
          variantLabel: "Quỷ V3 (5k)",
          variantSortOrder: 11,
          isPrimaryCard: false,
          price: 5_000,
          shortDescription: "Hoàn thành hạ 5 người chơi tại Sea 2 nâng cấp Ghoul V3 (Heightened Senses).",
          description: buildBoostingDescription({
            headline: "Up Tộc Quỷ (Ghoul) V3",
            bullets: ["Hoàn thành thử thách hạ 5 người chơi và mở khóa kỹ năng **Ghoul V3**."],
            requirement: "Đã có Ghoul V2, Lv 1000+ & có sẵn 2M Beli.",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite: "Đã có Tộc Quỷ V2 · Lv 1000+ · Có sẵn 2M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Gói nâng cấp", value: "Tộc Quỷ V3" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-toc-cyborg-v2-free-v3",
          name: "Lấy Tộc V1/V2/V3 · Tộc Cyborg V2 (+ Tặng Free V3)",
          variantLabel: "Cyborg V2 (Free V3)",
          variantSortOrder: 12,
          isPrimaryCard: false,
          price: 2_000,
          badgeText: "FREE V3",
          shortDescription: "Nâng cấp Cyborg V2 chỉ 2k — hỗ trợ lên luôn Cyborg V3 miễn phí!",
          description: buildBoostingDescription({
            headline: "Up Tộc Cyborg V2 + Tặng Miễn Phí Cyborg V3",
            bullets: [
              "Làm nhiệm vụ 3 bông hoa lên **Cyborg V2**.",
              "Tặng miễn phí công nâng luôn **Cyborg V3** (Energy Core) khi tài khoản đủ 2M Beli & 1 trái thường.",
            ],
            requirement: "Đang là Tộc Cyborg V1, Sea 2 (Lv 1000+) & có sẵn 2.5M Beli.",
            slaLabel: "30 phút – 2 giờ",
          }),
          slaHours: 2,
          slaLabel: "30 phút – 2 giờ",
          servicePrerequisite: "Đang là Cyborg V1 · Sea 2 · Có sẵn 2.5M Beli (500k V2 + 2M V3)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Gói nâng cấp", value: "Cyborg V2 + Tặng Free V3" },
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
            "Đánh Rip Indra + Dough King lấy Mảnh Gương, tìm Đảo Bí Ẩn (Mirage), tìm Bánh Răng Xanh và gạt cần A–Z.",
          description: buildBoostingDescription({
            headline: "Gạt Cần A–Z (Mở Khóa Đền Thờ Thời Gian V4)",
            bullets: [
              "Săn **Mảnh Gương (Mirror Fractal)** (nếu chưa có) & **Mũ Valkyrie**.",
              "Tìm **Đảo Bí Ẩn (Mirage Island)**, ngắm Trăng Tròn nhặt **Bánh Răng Xanh (Blue Gear)** và gạt cần mở cửa Trial V4.",
            ],
            requirement: "Tài khoản ở Sea 3 (Lv 1500+) và đã nâng Tộc lên V3.",
            slaLabel: "4 – 16 giờ",
          }),
          slaHours: 16,
          slaLabel: "4 – 16 giờ",
          servicePrerequisite: "Sea 3 (Lv 1500+) · Đã nâng Tộc lên V3",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Số lựa chọn", value: "8 gói V4, Gear & Đánh Boss" },
            { label: "Khu vực", value: "Sea 3 · Temple of Time" },
            { label: "Dự kiến xong", value: "4 – 16 giờ" },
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
          shortDescription: "Đi Trial Trăng Tròn + Train tộc mở khóa thêm 1 Gear V4.",
          description: buildBoostingDescription({
            headline: "Up 1 Gear Tộc V4",
            bullets: ["Kéo Trial V4 vào đêm Trăng Tròn và lắp thêm **1 Gear** theo yêu cầu."],
            requirement: "Đã gạt cần mở cửa Trial V4 và có sẵn Fragment để train Gear.",
            slaLabel: "2 – 8 giờ",
          }),
          slaHours: 8,
          slaLabel: "2 – 8 giờ",
          servicePrerequisite: "Đã gạt cần V4 · Đủ Fragment để train Gear",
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
          shortDescription: "Đi Trial + Train tộc nâng cấp 2 Gear V4 an toàn, đúng kỹ năng mong muốn.",
          description: buildBoostingDescription({
            headline: "Up 2 Gear Tộc V4",
            bullets: ["Kéo Trial và train hoàn tất **2 Gear V4** cho tài khoản."],
            requirement: "Đã gạt cần V4 và có sẵn Fragment để train.",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite: "Đã gạt cần V4 · Đủ Fragment để train Gear",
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
          shortDescription: "Đi Trial + Train tộc nâng cấp 3 Gear V4 liên tục, cập nhật tiến độ rõ ràng.",
          description: buildBoostingDescription({
            headline: "Up 3 Gear Tộc V4",
            bullets: ["Kéo Trial và train hoàn tất **3 Gear V4**."],
            requirement: "Đã gạt cần V4 và có sẵn Fragment để train.",
            slaLabel: "6 – 18 giờ",
          }),
          slaHours: 18,
          slaLabel: "6 – 18 giờ",
          servicePrerequisite: "Đã gạt cần V4 · Đủ Fragment để train Gear",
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
          badgeText: "PHỔ BIẾN",
          shortDescription:
            "Up trọn bộ Full Gear V4 (5 bậc) cho các tộc thường: Người, Thỏ, Cá, Thiên Thần, Quỷ.",
          description: buildBoostingDescription({
            headline: "Full Gear V4 (Tộc Thường: Người / Thỏ / Cá / Thiên Thần / Quỷ)",
            bullets: [
              "Đi toàn bộ Trial và hoàn thành train **Full Gear V4**.",
              "Ghi chú loại Gear bạn muốn chọn (VD: 2 đỏ 1 xanh) để thợ cày lắp chuẩn.",
            ],
            requirement: "Đã gạt cần V4 & có sẵn khoảng 26.750 Fragment để train full.",
            slaLabel: "12 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "12 – 24 giờ",
          servicePrerequisite: "Đã gạt cần V4 · Đủ Fragment train full (~27K Frag)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Áp dụng", value: "Human / Mink / Shark / Angel / Ghoul" },
            { label: "Hoàn thiện", value: "Full Gear V4" },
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
          shortDescription: "Up trọn bộ Full Gear V4 chuyên biệt cho Tộc Cyborg (Trial né bom).",
          description: buildBoostingDescription({
            headline: "Full Gear V4 (Tộc Cyborg)",
            bullets: [
              "Vượt Trial Cyborg chuẩn xác và hoàn thành train **Full Gear V4**.",
              "Tối ưu kỹ năng Energy Control / Aftershock theo yêu cầu.",
            ],
            requirement: "Đang là Tộc Cyborg V3 đã gạt cần & có sẵn ~27K Fragment.",
            slaLabel: "12 – 30 giờ",
          }),
          slaHours: 30,
          slaLabel: "12 – 30 giờ",
          servicePrerequisite: "Đang là Cyborg V3 đã gạt cần · Có sẵn ~27K Fragment",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Áp dụng", value: "Tộc Cyborg" },
            { label: "Hoàn thiện", value: "Full Gear V4" },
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
            "Triệu hồi & hạ gục Boss Rip Indra (True Form) lấy Mũ Valkyrie, Dark Dagger & mở cổng dịch chuyển.",
          description: buildBoostingDescription({
            headline: "Đánh Boss Rip Indra (Sea 3)",
            bullets: [
              "Triệu hồi Boss **Rip Indra** bằng God's Chalice + 3 màu Haki Huyền thoại.",
              "Đảm bảo đủ sát thương nhận phần thưởng (Mũ Valkyrie, mở Portal Sea 3).",
            ],
            requirement: "Tài khoản đã mở Sea 3 (Lv 1500+).",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite: "Tài khoản đã mở Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Boss", value: "Rip Indra (True Form)" }],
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
            "Triệu hồi & tiêu diệt Boss Dough King lấy Mảnh Gương (Mirror Fractal) và Chìa Khóa Đỏ mở Raid Mochi.",
          description: buildBoostingDescription({
            headline: "Đánh Boss Dough King (Bột V2 — Lấy Mảnh Gương)",
            bullets: [
              "Chế tạo Sweet Chalice, farm 500 quái Đảo Bánh và triệu hồi **Dough King**.",
              "Nhận **Mirror Fractal (Mảnh Gương)** + **Red Key** mở Raid Mochi + Khăn quàng Pale Scarf.",
            ],
            requirement: "Tài khoản đã mở Sea 3 (Lv 1500+).",
            slaLabel: "1 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "1 – 6 giờ",
          servicePrerequisite: "Tài khoản đã mở Sea 3 (Lv 1500+)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Boss", value: "Dough King (Dunghen King)" },
            { label: "Vật phẩm nhận", value: "Mirror Fractal + Red Key" },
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
        "Raid Thường V2 Full chiêu (15k) & Raid Mochi / Dough V2 Full chiêu (20k) — bao chip Raid.",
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
            "Kéo Raid thức tỉnh full 100% chiêu V2 cho Trái thường (Buddha, Magma, Ice, Flame, Light, Rumble, Dark, Quake, Sand, Spider).",
          description: buildBoostingDescription({
            headline: "Raid Thường V2 Full Chiêu (Awakening 100%)",
            bullets: [
              "Kéo đủ lượt Raid và thức tỉnh toàn bộ chiêu thức V2 cho trái bạn đang ăn.",
              "Áp dụng cho mọi trái Raid thường: **Buddha, Magma, Light, Ice, Flame, Rumble, Dark, Quake, Sand, Spider**.",
              "Bao gồm cả farm đủ Fragment để nâng full chiêu trong quá trình kéo.",
            ],
            requirement: "Tài khoản đã lên Sea 2 (Lv 700+) và đang ăn sẵn Trái cần Raid.",
            slaLabel: "1 – 4 giờ",
          }),
          slaHours: 4,
          slaLabel: "1 – 4 giờ",
          servicePrerequisite:
            "Đã mở Sea 2 (Lv 700+) · Đang ăn sẵn Trái cần thức tỉnh",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Phạm vi", value: "Thức tỉnh Full 100% chiêu V2" },
            { label: "Chip Raid", value: "Shop hỗ trợ kéo trọn gói" },
            { label: "Dự kiến xong", value: "1 – 4 giờ" },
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
            "Kéo Raid đặc biệt thức tỉnh full 6 chiêu Mochi (Dough) V2 — đã bao gồm chip Raid Mochi.",
          description: buildBoostingDescription({
            headline: "Raid Mochi / Dough V2 Full Chiêu",
            bullets: [
              "Shop tự mở Raid Mochi (không yêu cầu acc phải mở sẵn Raid Mochi).",
              "Thức tỉnh đủ **6/6 chiêu Dough V2** kèm đủ Fragment nâng chiêu.",
            ],
            requirement: "Tài khoản đã mở Sea 2 (Lv 700+) và đang ăn sẵn Trái Mochi (Dough).",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite:
            "Đã mở Sea 2 (Lv 700+) · Đang ăn sẵn Trái Mochi (Dough)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Trái áp dụng", value: "Mochi / Dough V2 (6/6 chiêu)" },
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
        "Sanguine Art (10k), Godhuman (40k), Kéo Tim về Tiki (40k) / Hydra (50k), Nguyệt Thạch Bóng Tối (5k/cái).",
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
            "Luyện đủ 400 Mastery các môn võ yêu cầu, farm nguyên liệu và mở khóa Võ Godhuman tại Sea 3.",
          description: buildBoostingDescription({
            headline: "Lấy Võ Godhuman (Sea 3)",
            bullets: [
              "Cày đủ điều kiện 400 Mastery các võ (Superhuman, Death Step, Sharkman Karate, Electric Claw, Dragon Talon).",
              "Farm nguyên liệu và mua **Godhuman** tại Cây Cổ Thụ (Floating Turtle).",
            ],
            requirement:
              "Tài khoản đã mở Sea 3 (khuyến nghị có sẵn 5M Beli & 5K Fragment mua võ).",
            slaLabel: "12 – 36 giờ",
          }),
          slaHours: 36,
          slaLabel: "12 – 36 giờ",
          servicePrerequisite:
            "Sea 3 · Có sẵn 5M Beli & 5K Fragment (hoặc đặt kèm gói Beli/Frag)",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Số lựa chọn", value: "5 gói Võ, Leviathan & Nguyệt Thạch" },
            { label: "Võ mở khóa", value: "Godhuman (Sea 3)" },
            { label: "Dự kiến xong", value: "12 – 36 giờ" },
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
            "Farm đủ 20 Demonic Wisp, 20 Vampire Fang, 2 Dark Fragment và mua Sanguine Art (chưa gồm kéo Tim).",
          description: buildBoostingDescription({
            headline: "Lấy Võ Sanguine Art (Không bao gồm kéo Tim Leviathan)",
            bullets: [
              "Farm đủ 20 Demonic Wisp + 20 Vampire Fang + 2 Dark Fragment.",
              "Đổi **Sanguine Art** tại NPC Shafi (Tiki Outpost) khi acc đã kéo Tim về Tiki.",
            ],
            requirement:
              "Đã kéo Tim Leviathan về Tiki + có sẵn 5M Beli & 5K Fragment (chưa có Tim hãy đặt thêm gói Kéo Tim về Tiki).",
            slaLabel: "3 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "3 – 10 giờ",
          servicePrerequisite:
            "Đã có Tim Leviathan (về Tiki) + 5M Beli & 5K Fragment",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Lưu ý", value: "Không bao gồm kéo Tim Leviathan" },
            { label: "Dự kiến xong", value: "3 – 10 giờ" },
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
            "Đi team săn Boss Leviathan vùng biển cấp 6, bắn lao đóng băng và kéo Tim về đảo Tiki Outpost.",
          description: buildBoostingDescription({
            headline: "Kéo Tim Leviathan Về Tiki Outpost (Mở Sanguine Art)",
            bullets: [
              "Đội thợ cày lập team 5 người săn **Leviathan** tại Frozen Dimension (Sea Danger 6).",
              "Đóng băng và kéo thành công **Leviathan Heart** về Tiki Outpost.",
            ],
            requirement: "Tài khoản đã mở Sea 3 (khuyến nghị Lv 2000+).",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite: "Sea 3 (Lv 2000+) · Chưa bị cooldown săn Leviathan",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mục tiêu", value: "Kéo Leviathan Heart → Tiki" },
            { label: "Mở khóa", value: "Điều kiện mua Sanguine Art" },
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
            "Săn Leviathan và kéo Tim Leviathan về đảo Hydra để làm điều kiện nâng cấp Tộc Draco V4.",
          description: buildBoostingDescription({
            headline: "Kéo Tim Leviathan Về Đảo Hydra (Điều Kiện Draco V4)",
            bullets: [
              "Lập team săn **Leviathan** tại Sea Danger 6 và kéo Tim an toàn về tận đảo **Hydra**.",
              "Đóng băng hồ Hydra mở điều kiện nâng cấp chuỗi Tộc Draco V4.",
            ],
            requirement: "Tài khoản đã mở Sea 3 (khuyến nghị Lv 2000+).",
            slaLabel: "6 – 24 giờ",
          }),
          slaHours: 24,
          slaLabel: "6 – 24 giờ",
          servicePrerequisite: "Sea 3 (Lv 2000+) · Phục vụ chuỗi nhiệm vụ Draco",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mục tiêu", value: "Kéo Leviathan Heart → Hydra" },
            { label: "Mở khóa", value: "Điều kiện chuỗi Draco V4" },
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
            "Săn nguyên liệu Nguyệt Thạch / Mảnh Bóng Tối giá 5.000 ₫ mỗi cái — chỉnh số lượng x1, x2, x5 tùy nhu cầu.",
          description: buildBoostingDescription({
            headline: "Lấy Nguyệt Thạch / Mảnh Bóng Tối (5.000 ₫ / 1 cái)",
            bullets: [
              "Đơn giá **5.000 ₫ / 1 cái** — bạn có thể chọn số lượng `x2`, `x5`, `x10` ngay bên trên.",
              "Farm sạch và bàn giao ảnh kiểm đếm túi đồ.",
            ],
            requirement: "Tài khoản đã mở Sea 2 / Sea 3.",
            slaLabel: "1 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "1 – 6 giờ",
          servicePrerequisite: "Đã mở Sea 2 / Sea 3 · Chọn số lượng cái cần lấy ở trên",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Đơn giá", value: "5.000 ₫ / 1 cái (hỗ trợ đặt nhiều)" },
            { label: "Dự kiến xong", value: "1 – 6 giờ" },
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
            "Săn Prehistoric Island hoàn thành toàn bộ Trial Draco và nâng Draco V4 Full Gear.",
          description: buildBoostingDescription({
            headline: "Up Tộc Draco V4 Full Gear (Update Rồng)",
            bullets: [
              "Săn **Prehistoric Island**, thực hiện đủ các lượt Trial lửa và nâng **Draco V4 Full Gear**.",
              "Tối ưu kỹ năng Thorn Mail / Cometic Field theo yêu cầu của bạn.",
            ],
            requirement:
              "Đã có Tộc Draco V3, đã đóng băng Đảo Hydra (kéo Tim Leviathan về Hydra) & đủ Fragment.",
            slaLabel: "12 – 36 giờ",
          }),
          slaHours: 36,
          slaLabel: "12 – 36 giờ",
          servicePrerequisite:
            "Đã có Draco V3 + Kéo Tim về Hydra + Đủ Fragment train Gear",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Số lựa chọn", value: "8 gói Draco V1–V4, Vũ khí & 8 Đai" },
            { label: "Khu vực", value: "Sea 3 · Hydra & Prehistoric Island" },
            { label: "Dự kiến xong", value: "12 – 36 giờ" },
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
            "Săn Prehistoric Island nhặt Trứng Rồng (Dragon Egg) và đổi Tộc Draco V1 tại Dragon Wizard.",
          description: buildBoostingDescription({
            headline: "Lấy Tộc Draco V1",
            bullets: [
              "Nhận Dragon Tether từ Dragon Wizard, săn Prehistoric Island lấy **Dragon Egg**.",
              "Đổi thành công **Tộc Draco V1** cho tài khoản.",
            ],
            requirement: "Đã đạt Đai Đen (Black Belt — 8 Đai Dojo) tại Sea 3.",
            slaLabel: "3 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "3 – 12 giờ",
          servicePrerequisite: "Đã hoàn thành Full 8 Đai Dojo (Đai Đen) tại Sea 3",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Mở khóa", value: "Tộc Draco V1" },
            { label: "Điều kiện", value: "Đã có Đai Đen Dojo" },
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
          shortDescription: "Thu thập đủ 5 Fire Flower (Hoa Lửa) và nâng cấp Tộc Draco lên V2.",
          description: buildBoostingDescription({
            headline: "Up Tộc Draco V2",
            bullets: [
              "Săn đủ 5 **Fire Flower** và nâng cấp **Draco V2** tại Dragon Wizard (Hydra).",
            ],
            requirement: "Đang là Tộc Draco V1 và có sẵn 1.000.000 Beli.",
            slaLabel: "2 – 8 giờ",
          }),
          slaHours: 8,
          slaLabel: "2 – 8 giờ",
          servicePrerequisite: "Đang là Tộc Draco V1 · Có sẵn 1M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Nâng cấp", value: "Draco V2 (5 Fire Flower)" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-draco-v3",
          name: "Tộc Draco & Dojo · Up Tộc Draco V3",
          variantLabel: "Draco V3 (10k)",
          variantSortOrder: 3,
          isPrimaryCard: false,
          price: 10_000,
          shortDescription: "Hoàn thành thử thách săn Terror Shark / Sea Event nâng cấp Draco V3.",
          description: buildBoostingDescription({
            headline: "Up Tộc Draco V3 (Primordial Reign)",
            bullets: [
              "Hoàn thành thử thách nâng cấp kỹ năng **Draco V3** tại Dragon Wizard.",
            ],
            requirement: "Đang là Tộc Draco V2 và có sẵn 2.000.000 Beli.",
            slaLabel: "2 – 6 giờ",
          }),
          slaHours: 6,
          slaLabel: "2 – 6 giờ",
          servicePrerequisite: "Đang là Tộc Draco V2 · Có sẵn 2M Beli",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [{ label: "Nâng cấp", value: "Draco V3 (Primordial Reign)" }],
          serviceFields: BLOX_FRUITS_RACE_FIELDS,
        },
        {
          slug: "bf-draco-v4-1-gear",
          name: "Tộc Draco & Dojo · Up Draco V4 · 1 Gear",
          variantLabel: "Draco V4 · 1 Gear",
          variantSortOrder: 4,
          isPrimaryCard: false,
          price: 10_000,
          shortDescription: "Hoàn thành 1 lượt Trial Draco V4 tại Prehistoric Island & lắp 1 Gear.",
          description: buildBoostingDescription({
            headline: "Up Draco V4 — 1 Gear",
            bullets: ["Đi Trial Draco tại Prehistoric Island và nâng thêm **1 Gear Draco V4**."],
            requirement: "Đã có Draco V3 + đã kéo Tim Leviathan về Hydra.",
            slaLabel: "3 – 10 giờ",
          }),
          slaHours: 10,
          slaLabel: "3 – 10 giờ",
          servicePrerequisite: "Đã có Draco V3 + Kéo Tim về Hydra + Đủ Fragment",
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
            "Farm nguyên liệu sự kiện Rồng / Prehistoric Island và chế tạo Súng Rồng (Dragonstorm).",
          description: buildBoostingDescription({
            headline: "Lấy Súng Rồng (Dragonstorm)",
            bullets: [
              "Farm đầy đủ Dinosaur Bones, Dragon Scales & Blaze Embers.",
              "Chế tạo thành công **Súng Rồng (Dragonstorm)** tại Dragon Dojo.",
            ],
            requirement: "Đã mở Sea 3 và đạt mốc Đai Dojo tương ứng (Đai Đỏ / Đai Đen).",
            slaLabel: "4 – 12 giờ",
          }),
          slaHours: 12,
          slaLabel: "4 – 12 giờ",
          servicePrerequisite: "Sea 3 · Đã mở công thức chế tạo tại Dragon Dojo",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vũ khí", value: "Súng Rồng (Dragonstorm)" },
            { label: "Dự kiến xong", value: "4 – 12 giờ" },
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
            "Thu thập đủ nguyên liệu Prehistoric Island & chế tạo Kiếm Rồng (Dragonheart).",
          description: buildBoostingDescription({
            headline: "Lấy Kiếm Rồng (Dragonheart)",
            bullets: [
              "Farm nguyên liệu hiếm tại Prehistoric Island & Dragon Hunter.",
              "Chế tạo thành công **Kiếm Rồng (Dragonheart)** vào kho đồ.",
            ],
            requirement: "Đã mở Sea 3 và đạt Đai Đỏ (Red Belt) trở lên tại Dragon Dojo.",
            slaLabel: "4 – 14 giờ",
          }),
          slaHours: 14,
          slaLabel: "4 – 14 giờ",
          servicePrerequisite: "Sea 3 · Đã đạt Đai Đỏ (Red Belt) trở lên",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Vũ khí", value: "Kiếm Rồng (Dragonheart)" },
            { label: "Dự kiến xong", value: "4 – 14 giờ" },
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
            "Hoàn thành trọn bộ 8 nhiệm vụ Dojo Trainer từ Đai Trắng đến Đai Đen để mở khóa Draco & Vũ khí Rồng.",
          description: buildBoostingDescription({
            headline: "Lấy Full 8 Đai Dojo (Đai Trắng → Đai Đen)",
            bullets: [
              "Thực hiện lần lượt đầy đủ **8 thử thách Dojo Trainer** tại Đảo Hydra.",
              "Tăng tốc chạy, sát thương cận chiến và mở khóa điều kiện lấy **Draco V1, Súng Rồng & Kiếm Rồng**.",
            ],
            requirement: "Sea 3 · Đã có võ Dragon Talon đạt 500 Mastery.",
            slaLabel: "12 – 30 giờ",
          }),
          slaHours: 30,
          slaLabel: "12 – 30 giờ",
          servicePrerequisite: "Sea 3 · Đã có võ Dragon Talon 500 Mastery",
          prePurchaseNote: DEFAULT_BOOSTING_NOTE,
          customSpecs: [
            { label: "Hoàn thiện", value: "Full 8 Đai (White → Black Belt)" },
            { label: "Điều kiện", value: "Dragon Talon 500 Mastery" },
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

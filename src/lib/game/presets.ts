import type {
  GameServiceType,
  ProductCustomSpecItem,
  ProductMode,
  ServiceFieldConfig,
} from "@/lib/supabase/types";

export const GAME_SERVICE_TYPE_VALUES: readonly GameServiceType[] = [
  "account",
  "account_random",
  "item",
  "boosting",
  "other",
] as const;

export const STORE_SERVICE_FILTER_VALUES = [
  "all",
  "acc",
  "item",
  "boosting",
] as const;

export type StoreServiceFilter = (typeof STORE_SERVICE_FILTER_VALUES)[number];

export interface GameServiceTypeMeta {
  value: GameServiceType;
  label: string;
  shortLabel: string;
  storeFilterGroup: Exclude<StoreServiceFilter, "all"> | null;
  defaultProductMode: ProductMode;
  summary: string;
}

export const GAME_SERVICE_TYPE_META: Record<
  GameServiceType,
  GameServiceTypeMeta
> = {
  account: {
    value: "account",
    label: "Bán Acc Tự Chọn",
    shortLabel: "Bán Acc",
    storeFilterGroup: "acc",
    defaultProductMode: "paid_auto",
    summary: "Acc có mã số #MS, ảnh kho đồ & thông số thật — tự giao TK|MK 24/7.",
  },
  account_random: {
    value: "account_random",
    label: "Acc Random / Túi Mù",
    shortLabel: "Acc Random",
    storeFilterGroup: "acc",
    defaultProductMode: "paid_auto",
    summary: "Giao ngẫu nhiên từ kho acc FIFO tự động 24/7, hỗ trợ mua nhiều.",
  },
  item: {
    value: "item",
    label: "Vật Phẩm Ingame / Gamepass",
    shortLabel: "Vật phẩm",
    storeFilterGroup: "item",
    defaultProductMode: "service",
    summary: "Gift qua Tên nhân vật / UID — không yêu cầu mật khẩu tài khoản.",
  },
  boosting: {
    value: "boosting",
    label: "Cày Thuê / Boosting",
    shortLabel: "Cày thuê",
    storeFilterGroup: "boosting",
    defaultProductMode: "service",
    summary: "Thợ cày thực hiện đúng yêu cầu, theo dõi tiến độ & nhận ảnh bàn giao.",
  },
  other: {
    value: "other",
    label: "Sản Phẩm Số Khác",
    shortLabel: "Khác",
    storeFilterGroup: null,
    defaultProductMode: "paid_auto",
    summary: "Sản phẩm số, mã quà tặng hoặc dịch vụ hỗ trợ mở rộng.",
  },
};

export interface DefaultGameCategorySeed {
  name: string;
  slug: string;
  description: string;
  sort_order: number;
  is_visible: boolean;
}

export const DEFAULT_GAME_CATEGORIES: readonly DefaultGameCategorySeed[] = [
  {
    name: "Roblox / Blox Fruits",
    slug: "roblox-blox-fruits",
    description:
      "Acc Blox Fruits tự chọn mã #MS, acc random, Gamepass, Trái ác quỷ & cày thuê Roblox.",
    sort_order: 1,
    is_visible: true,
  },
  {
    name: "Free Fire",
    slug: "free-fire",
    description:
      "Acc Free Fire nhiều skin súng, thẻ vô cực, vật phẩm ingame & cày thuê leo rank.",
    sort_order: 2,
    is_visible: true,
  },
  {
    name: "Liên Quân Mobile",
    slug: "lien-quan-mobile",
    description:
      "Acc Liên Quân trắng thông tin, nhiều tướng/skin SS & dịch vụ cày thuê rank.",
    sort_order: 3,
    is_visible: true,
  },
  {
    name: "Game khác",
    slug: "game-khac",
    description:
      "Tài khoản, vật phẩm ingame và dịch vụ hỗ trợ cho các tựa game khác.",
    sort_order: 4,
    is_visible: true,
  },
] as const;

export interface AdminGameProductPreset {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  suggestedCategorySlug: string;
  gameServiceType: GameServiceType;
  productMode: ProductMode;
  autoDeliveryKind: "key_pool" | "fixed";
  accountCodePrefix?: string;
  slaLabel: string;
  slaHours: number | null;
  servicePrerequisite: string;
  prePurchaseNote: string;
  customSpecs: readonly ProductCustomSpecItem[];
  serviceFields: readonly ServiceFieldConfig[];
}

export const ADMIN_GAME_PRODUCT_PRESETS: readonly AdminGameProductPreset[] = [
  {
    id: "acc_blox_fruits",
    label: "Acc Blox Fruits (#MS)",
    shortLabel: "Acc Blox Fruits",
    description: "Tự chọn theo mã số, tự giao TK|MK từ kho, hiện chỉ số game.",
    suggestedCategorySlug: "roblox-blox-fruits",
    gameServiceType: "account",
    productMode: "paid_auto",
    autoDeliveryKind: "key_pool",
    accountCodePrefix: "BF",
    slaLabel: "",
    slaHours: null,
    servicePrerequisite: "",
    prePurchaseNote:
      "Sau khi nhận TK|MK tự động trong mục Đơn hàng, vui lòng đổi mật khẩu, gắn Email/SĐT chính chủ và bật 2FA ngay.",
    customSpecs: [
      { label: "Level", value: "Max 2600" },
      { label: "Tộc", value: "Human / Shark V4" },
      { label: "Trái / Võ", value: "Godhuman · Trái trong rương" },
      { label: "Thông tin", value: "Trắng thông tin" },
    ],
    serviceFields: [],
  },
  {
    id: "acc_lien_quan",
    label: "Acc Liên Quân (#MS)",
    shortLabel: "Acc Liên Quân",
    description: "Hiển thị Rank, số Tướng, số Skin & trạng thái trắng thông tin.",
    suggestedCategorySlug: "lien-quan-mobile",
    gameServiceType: "account",
    productMode: "paid_auto",
    autoDeliveryKind: "key_pool",
    accountCodePrefix: "LQ",
    slaLabel: "",
    slaHours: null,
    servicePrerequisite: "",
    prePurchaseNote:
      "Quay video từ lúc nhận TK|MK đến khi đăng nhập Garena, sau đó đổi mật khẩu và gắn bảo mật chính chủ ngay.",
    customSpecs: [
      { label: "Rank", value: "Cao Thủ" },
      { label: "Tướng", value: "115 Tướng" },
      { label: "Trang phục", value: "180 Skin (có SS)" },
      { label: "Thông tin", value: "Trắng thông tin" },
    ],
    serviceFields: [],
  },
  {
    id: "acc_free_fire",
    label: "Acc Free Fire (#MS)",
    shortLabel: "Acc Free Fire",
    description: "Hiển thị Level, Skin súng nâng cấp, Thẻ vô cực & loại liên kết.",
    suggestedCategorySlug: "free-fire",
    gameServiceType: "account",
    productMode: "paid_auto",
    autoDeliveryKind: "key_pool",
    accountCodePrefix: "FF",
    slaLabel: "",
    slaHours: null,
    servicePrerequisite: "",
    prePurchaseNote:
      "Quay video khi nhận tài khoản và đăng nhập game. Đổi mật khẩu & liên kết bảo mật ngay sau khi kiểm tra đúng mô tả.",
    customSpecs: [
      { label: "Level / Rank", value: "Lv 65 · Huyền Thoại" },
      { label: "Súng nâng cấp", value: "MP40 Mãng Xà / AK Rồng Xanh" },
      { label: "Liên kết", value: "Facebook / VK sạch" },
      { label: "Thông tin", value: "Đổi được mật khẩu" },
    ],
    serviceFields: [],
  },
  {
    id: "acc_random",
    label: "Acc Random / Túi Mù",
    shortLabel: "Acc Random",
    description: "Nạp hàng loạt TK|MK vào kho FIFO, khách mua 1..N nhận ngay.",
    suggestedCategorySlug: "roblox-blox-fruits",
    gameServiceType: "account_random",
    productMode: "paid_auto",
    autoDeliveryKind: "key_pool",
    slaLabel: "",
    slaHours: null,
    servicePrerequisite: "",
    prePurchaseNote:
      "Hệ thống rút ngẫu nhiên 100% từ kho acc tự động. Vui lòng quay video mở acc và đổi mật khẩu ngay khi nhận.",
    customSpecs: [
      { label: "Hình thức", value: "Acc Random giao tức thì" },
      { label: "Đảm bảo", value: "Đúng tài khoản mật khẩu 100%" },
    ],
    serviceFields: [],
  },
  {
    id: "ingame_item",
    label: "Vật Phẩm / Gamepass",
    shortLabel: "Vật phẩm Ingame",
    description: "Gift qua Tên nhân vật / UID — tuyệt đối không đòi mật khẩu.",
    suggestedCategorySlug: "roblox-blox-fruits",
    gameServiceType: "item",
    productMode: "service",
    autoDeliveryKind: "key_pool",
    slaLabel: "Giao trong 15 phút – 6 giờ (08:00–23:00)",
    slaHours: 6,
    servicePrerequisite: "Chỉ cần nhập đúng Tên đăng nhập / UID (KHÔNG cần mật khẩu)",
    prePurchaseNote:
      "Kiểm tra thật kỹ Tên đăng nhập (Username) hoặc UID trong game. Nhập sai ID sẽ gửi nhầm sang tài khoản khác.",
    customSpecs: [
      { label: "Hình thức giao", value: "Gift trực tiếp vào game" },
      { label: "Bảo mật", value: "Không yêu cầu mật khẩu" },
    ],
    serviceFields: [
      {
        id: "game_uid",
        label: "Tên đăng nhập Game / UID",
        placeholder: "Nhập chính xác Username hoặc UID (VD: player_vn99)",
        required: true,
      },
      {
        id: "server_note",
        label: "Server / Ghi chú nhận quà",
        placeholder: "VD: Sea 2, tên hiển thị phụ hoặc khung giờ online",
        required: false,
      },
    ],
  },
  {
    id: "boosting_service",
    label: "Dịch Vụ Cày Thuê",
    shortLabel: "Cày thuê",
    description: "Tạo sẵn ô TK, Mật khẩu, Mã dự phòng 2FA (che bảo mật) & SLA.",
    suggestedCategorySlug: "roblox-blox-fruits",
    gameServiceType: "boosting",
    productMode: "service",
    autoDeliveryKind: "key_pool",
    slaLabel: "Hoàn thành trong 6–24 giờ tùy gói",
    slaHours: 24,
    servicePrerequisite: "Yêu cầu Sea 2 trở lên · Không đăng nhập khi đơn Đang cày",
    prePurchaseNote:
      "Nếu tài khoản bật 2FA, hãy tạo sẵn Mã dự phòng (Backup Code) để thợ cày đăng nhập nhanh. Tuyệt đối không vào game khi trạng thái đang là Đang xử lý.",
    customSpecs: [
      { label: "Hình thức", value: "Cày tay an toàn, theo dõi tiến độ tại Đơn hàng" },
      { label: "Bàn giao", value: "Gửi ảnh chụp kết quả khi hoàn tất" },
    ],
    serviceFields: [
      {
        id: "game_username",
        label: "Tài khoản game",
        placeholder: "Nhập chính xác tên đăng nhập game",
        required: true,
      },
      {
        id: "game_password",
        label: "Mật khẩu game",
        placeholder: "Phân biệt chữ HOA / thường",
        required: true,
      },
      {
        id: "backup_code",
        label: "Mã dự phòng / 2FA (Backup Code)",
        placeholder: "Điền mã dự phòng nếu bật 2FA (bỏ trống nếu chưa bật)",
        required: false,
      },
      {
        id: "boosting_note",
        label: "Ghi chú cho thợ cày",
        placeholder: "VD: Không tiêu Beli/Fragment, giữ nguyên trái đang ăn...",
        required: false,
      },
    ],
  },
] as const;

export function isGameServiceType(val: unknown): val is GameServiceType {
  return (
    typeof val === "string" &&
    (GAME_SERVICE_TYPE_VALUES as readonly string[]).includes(val)
  );
}

/**
 * Strips leading `#`, `#MS`, `MS:`, `MS-`, `MS `, or `MS` before digits while
 * preserving legitimate account codes that start with `MS` followed by letters
 * (e.g., `MSW-1042` stays `MSW-1042`, while `#MS: BF-1042` -> `BF-1042` and `MS1042` -> `1042`).
 */
export function stripAccountCodePrefix(raw: string | null | undefined): string {
  if (typeof raw !== "string") return "";
  return raw
    .trim()
    .replace(/^(?:#\s*)?(?:ms(?:\s*[:#-]\s*|\s+|(?=\d)))|^#\s*/i, "")
    .trim();
}

export function normalizeAccountCode(raw: string | null | undefined): string {
  const stripped = stripAccountCodePrefix(raw);
  if (!stripped) return "";
  return stripped
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 32);
}

export function generateRandomAccountCode(prefix = "KS"): string {
  const cleanPrefix =
    prefix
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 4) || "KS";
  const digits = String(Math.floor(1000 + Math.random() * 9000));
  return `${cleanPrefix}-${digits}`;
}

function unwrapProductSpecs(input: unknown): Record<string, unknown> | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return null;
  }
  const obj = input as Record<string, unknown>;
  if ("product_specs" in obj) {
    const nested = obj.product_specs;
    if (!nested || typeof nested !== "object" || Array.isArray(nested)) {
      return null;
    }
    return nested as Record<string, unknown>;
  }
  return obj;
}

export function extractAccountCode(input: unknown): string | null {
  const specs = unwrapProductSpecs(input);
  if (!specs) return null;
  const raw = specs.account_code;
  if (typeof raw !== "string") return null;
  const normalized = normalizeAccountCode(raw);
  return normalized || null;
}

export function extractExplicitGameServiceType(
  input: unknown
): GameServiceType | null {
  const specs = unwrapProductSpecs(input);
  if (!specs) return null;
  const raw = specs.game_service_type;
  return isGameServiceType(raw) ? raw : null;
}

export function resolveEffectiveGameServiceType(product: {
  product_mode?: ProductMode | string | null;
  product_specs?: unknown;
}): GameServiceType {
  const explicit = extractExplicitGameServiceType(product.product_specs);
  if (explicit) {
    return explicit;
  }
  const mode = product.product_mode ?? "paid_auto";
  if (mode === "paid_auto") return "account";
  if (mode === "service") return "boosting";
  if (mode === "paid_manual") return "item";
  return "other";
}

export function matchesStoreServiceFilter(
  product: {
    product_mode?: ProductMode | string | null;
    product_specs?: unknown;
  },
  serviceFilter: StoreServiceFilter
): boolean {
  if (serviceFilter === "all") return true;
  const resolved = resolveEffectiveGameServiceType(product);
  if (serviceFilter === "acc") {
    return resolved === "account" || resolved === "account_random";
  }
  if (serviceFilter === "item") {
    return resolved === "item";
  }
  if (serviceFilter === "boosting") {
    return resolved === "boosting";
  }
  return true;
}

export function normalizeStoreServiceFilter(
  raw: string | null | undefined
): StoreServiceFilter {
  const clean = (raw ?? "").trim().toLowerCase();
  if (clean === "acc" || clean === "account" || clean === "accounts") {
    return "acc";
  }
  if (clean === "item" || clean === "items" || clean === "gamepass") {
    return "item";
  }
  if (clean === "boosting" || clean === "cay-thue" || clean === "caythue") {
    return "boosting";
  }
  return "all";
}

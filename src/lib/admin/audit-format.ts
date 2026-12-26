import type { Json } from "@/lib/supabase/types";

export type AuditCategory =
  | "product"
  | "approval"
  | "order"
  | "finance"
  | "user"
  | "coupon"
  | "appearance"
  | "security"
  | "system";

export type AuditTone =
  | "emerald"
  | "amber"
  | "rose"
  | "violet"
  | "cyan"
  | "zinc";

export interface AuditActionMeta {
  title: string;
  category: AuditCategory;
  categoryLabel: string;
  tone: AuditTone;
}

export interface AuditChangeRow {
  key: string;
  label: string;
  before: string | null;
  after: string | null;
  kind: "added" | "removed" | "changed" | "info";
}

const ACTION_META_MAP: Record<string, AuditActionMeta> = {
  // Products & Categories & Keys & Reviews
  admin_create_product: {
    title: "Tạo sản phẩm mới",
    category: "product",
    categoryLabel: "Sản phẩm",
    tone: "emerald",
  },
  admin_update_product: {
    title: "Cập nhật thông tin sản phẩm",
    category: "product",
    categoryLabel: "Sản phẩm",
    tone: "violet",
  },
  admin_delete_product: {
    title: "Xóa sản phẩm",
    category: "product",
    categoryLabel: "Sản phẩm",
    tone: "rose",
  },
  admin_toggle_product_flag: {
    title: "Đổi trạng thái hiển thị / bán",
    category: "product",
    categoryLabel: "Sản phẩm",
    tone: "cyan",
  },
  admin_convert_products_manual: {
    title: "Chuyển đổi sản phẩm sang duyệt tay",
    category: "product",
    categoryLabel: "Sản phẩm",
    tone: "amber",
  },
  staff_submit_change_request: {
    title: "Quản trị viên gửi đề xuất chờ Admin duyệt",
    category: "approval",
    categoryLabel: "Kiểm duyệt QTV",
    tone: "amber",
  },
  staff_cancel_change_request: {
    title: "Quản trị viên hủy đề xuất chờ duyệt",
    category: "approval",
    categoryLabel: "Kiểm duyệt QTV",
    tone: "zinc",
  },
  admin_approve_staff_request: {
    title: "Admin duyệt đề xuất của Quản trị viên",
    category: "approval",
    categoryLabel: "Kiểm duyệt QTV",
    tone: "emerald",
  },
  admin_reject_staff_request: {
    title: "Admin từ chối đề xuất của Quản trị viên",
    category: "approval",
    categoryLabel: "Kiểm duyệt QTV",
    tone: "rose",
  },
  admin_update_staff_approval_policy: {
    title: "Cập nhật chế độ duyệt Quản trị viên (Thủ công / Tự động)",
    category: "approval",
    categoryLabel: "Kiểm duyệt QTV",
    tone: "violet",
  },
  admin_update_card_gateway_settings: {
    title: "Cập nhật cổng gạch thẻ cào tự động",
    category: "system",
    categoryLabel: "Hệ thống",
    tone: "amber",
  },
  card_gateway_callback_settled: {
    title: "Cổng gạch thẻ tự động chốt thẻ cào",
    category: "finance",
    categoryLabel: "Ví & Nạp tiền",
    tone: "emerald",
  },
  admin_create_category: {
    title: "Tạo danh mục sản phẩm",
    category: "product",
    categoryLabel: "Sản phẩm",
    tone: "emerald",
  },
  admin_update_category: {
    title: "Cập nhật danh mục sản phẩm",
    category: "product",
    categoryLabel: "Sản phẩm",
    tone: "violet",
  },
  admin_reorder_category: {
    title: "Sắp xếp vị trí danh mục",
    category: "product",
    categoryLabel: "Sản phẩm",
    tone: "cyan",
  },
  admin_delete_category: {
    title: "Xóa danh mục sản phẩm",
    category: "product",
    categoryLabel: "Sản phẩm",
    tone: "rose",
  },
  admin_import_keys: {
    title: "Nạp key / tài khoản vào kho tự động",
    category: "product",
    categoryLabel: "Kho hàng",
    tone: "emerald",
  },
  admin_create_key_pool: {
    title: "Tạo kho key tạo sẵn",
    category: "product",
    categoryLabel: "Kho hàng",
    tone: "emerald",
  },
  admin_update_key_pool: {
    title: "Cập nhật kho key tạo sẵn",
    category: "product",
    categoryLabel: "Kho hàng",
    tone: "violet",
  },
  admin_delete_key_pool: {
    title: "Xóa kho key tạo sẵn",
    category: "product",
    categoryLabel: "Kho hàng",
    tone: "rose",
  },
  admin_import_pool_keys: {
    title: "Nạp key vào kho tạo sẵn",
    category: "product",
    categoryLabel: "Kho hàng",
    tone: "emerald",
  },
  admin_clear_pool_keys: {
    title: "Dọn key chưa bán trong kho tạo sẵn",
    category: "product",
    categoryLabel: "Kho hàng",
    tone: "rose",
  },
  admin_link_product_key_pool: {
    title: "Gắn / gỡ kho key cho sản phẩm",
    category: "product",
    categoryLabel: "Kho hàng",
    tone: "cyan",
  },
  admin_delete_available_key: {
    title: "Xóa key chưa bán khỏi kho",
    category: "product",
    categoryLabel: "Kho hàng",
    tone: "amber",
  },
  admin_clear_available_keys: {
    title: "Dọn toàn bộ key chưa bán của sản phẩm",
    category: "product",
    categoryLabel: "Kho hàng",
    tone: "rose",
  },
  admin_toggle_review_visibility: {
    title: "Ẩn / Hiện đánh giá khách hàng",
    category: "product",
    categoryLabel: "Đánh giá",
    tone: "cyan",
  },
  admin_delete_review: {
    title: "Xóa đánh giá khách hàng",
    category: "product",
    categoryLabel: "Đánh giá",
    tone: "rose",
  },

  // Orders & Fulfillment & Seller Settlement
  admin_approve_manual_order: {
    title: "Giao hàng & hoàn tất đơn thủ công",
    category: "order",
    categoryLabel: "Đơn hàng",
    tone: "emerald",
  },
  admin_start_order_processing: {
    title: "Nhận xử lý đơn hàng thủ công",
    category: "order",
    categoryLabel: "Đơn hàng",
    tone: "cyan",
  },
  admin_replace_order_key: {
    title: "Đổi key bảo hành FIFO cho khách",
    category: "order",
    categoryLabel: "Bảo hành đơn",
    tone: "amber",
  },
  admin_refund_order: {
    title: "Hoàn tiền đơn hàng về ví khách",
    category: "order",
    categoryLabel: "Đơn hàng",
    tone: "rose",
  },

  // Finance (Deposits / Withdrawals / Balance)
  admin_approve_manual_deposit: {
    title: "Duyệt nạp tiền chuyển khoản thủ công",
    category: "finance",
    categoryLabel: "Ví & Nạp tiền",
    tone: "emerald",
  },
  admin_approve_manual_deposit_meta: {
    title: "Ghi nhận IP & thiết bị khi duyệt nạp ví",
    category: "finance",
    categoryLabel: "Ví & Nạp tiền",
    tone: "cyan",
  },
  admin_reject_manual_deposit: {
    title: "Từ chối lệnh nạp tiền thủ công",
    category: "finance",
    categoryLabel: "Ví & Nạp tiền",
    tone: "rose",
  },
  admin_reconcile_deposit: {
    title: "Đối soát & khớp giao dịch nạp treo",
    category: "finance",
    categoryLabel: "Ví & Nạp tiền",
    tone: "emerald",
  },
  admin_adjust_balance: {
    title: "Điều chỉnh số dư ví thành viên",
    category: "finance",
    categoryLabel: "Ví & Nạp tiền",
    tone: "amber",
  },
  admin_approve_withdrawal: {
    title: "Duyệt & xác nhận đã chuyển khoản rút tiền",
    category: "finance",
    categoryLabel: "Ví & Nạp tiền",
    tone: "emerald",
  },
  admin_reject_withdrawal: {
    title: "Từ chối yêu cầu rút tiền & hoàn ví",
    category: "finance",
    categoryLabel: "Ví & Nạp tiền",
    tone: "rose",
  },

  // Users & Roles & Security
  admin_update_user_role: {
    title: "Thay đổi vai trò / phân quyền tài khoản",
    category: "user",
    categoryLabel: "Tài khoản",
    tone: "violet",
  },
  admin_ban_user: {
    title: "Khóa tài khoản thành viên",
    category: "user",
    categoryLabel: "Tài khoản",
    tone: "rose",
  },
  admin_unban_user: {
    title: "Mở khóa tài khoản thành viên",
    category: "user",
    categoryLabel: "Tài khoản",
    tone: "emerald",
  },
  admin_delete_user: {
    title: "Xóa tài khoản thành viên",
    category: "user",
    categoryLabel: "Tài khoản",
    tone: "rose",
  },
  admin_reset_user_password: {
    title: "Đặt lại mật khẩu thành viên",
    category: "security",
    categoryLabel: "Bảo mật",
    tone: "amber",
  },
  member_reset_password_with_pin: {
    title: "Khách tự khôi phục mật khẩu bằng PIN 6 số",
    category: "security",
    categoryLabel: "Bảo mật",
    tone: "cyan",
  },
  license_bind_hwid: {
    title: "Gắn khóa thiết bị (HWID) lần đầu",
    category: "security",
    categoryLabel: "Bản quyền HWID",
    tone: "cyan",
  },

  // Coupons
  admin_create_coupon: {
    title: "Tạo mã giảm giá mới",
    category: "coupon",
    categoryLabel: "Mã giảm giá",
    tone: "emerald",
  },
  admin_update_coupon: {
    title: "Cập nhật mã giảm giá",
    category: "coupon",
    categoryLabel: "Mã giảm giá",
    tone: "violet",
  },
  admin_toggle_coupon: {
    title: "Bật / Tắt mã giảm giá",
    category: "coupon",
    categoryLabel: "Mã giảm giá",
    tone: "cyan",
  },
  admin_delete_coupon: {
    title: "Xóa mã giảm giá",
    category: "coupon",
    categoryLabel: "Mã giảm giá",
    tone: "rose",
  },

  // Appearance & Settings
  admin_update_appearance_settings: {
    title: "Cập nhật giao diện & nội dung cửa hàng",
    category: "appearance",
    categoryLabel: "Giao diện",
    tone: "violet",
  },
  admin_update_daily_announcement: {
    title: "Cập nhật thông báo nổi bật trên shop",
    category: "appearance",
    categoryLabel: "Giao diện",
    tone: "cyan",
  },
  admin_create_music_track: {
    title: "Thêm bài nhạc nền cửa hàng",
    category: "appearance",
    categoryLabel: "Giao diện",
    tone: "emerald",
  },
  admin_update_music_track: {
    title: "Cập nhật bài nhạc nền cửa hàng",
    category: "appearance",
    categoryLabel: "Giao diện",
    tone: "violet",
  },
  admin_delete_music_track: {
    title: "Xóa bài nhạc nền cửa hàng",
    category: "appearance",
    categoryLabel: "Giao diện",
    tone: "rose",
  },
  admin_update_general_settings: {
    title: "Cập nhật cấu hình hệ thống & thanh toán",
    category: "system",
    categoryLabel: "Hệ thống",
    tone: "amber",
  },
};

const TARGET_TYPE_LABELS: Record<string, string> = {
  product: "Sản phẩm",
  order: "Đơn hàng",
  deposit: "Lệnh nạp ví",
  withdrawal: "Lệnh rút tiền",
  withdrawal_request: "Lệnh rút tiền",
  profile: "Tài khoản",
  user: "Tài khoản",
  coupon: "Mã giảm giá",
  category: "Danh mục",
  product_key: "Kho Key",
  review: "Đánh giá",
  site_settings: "Cài đặt hệ thống",
  music_track: "Nhạc nền",
  support_ticket: "Ticket hỗ trợ",
  license_key: "Key bản quyền",
  staff_change_request: "Đề xuất kiểm duyệt",
};

const FIELD_LABELS: Record<string, string> = {
  name: "Tên hiển thị",
  slug: "Đường dẫn (Slug)",
  title: "Tiêu đề",
  code: "Mã code",
  order_code: "Mã đơn hàng",
  app_trans_id: "Mã đối soát",
  transfer_note: "Nội dung chuyển khoản",
  username: "Tên đăng nhập",
  email: "Email",
  full_name: "Họ tên",
  role: "Vai trò",
  db_role: "Vai trò DB",
  staff_permissions: "Quyền chi tiết",
  category: "Nhóm kiểm duyệt",
  action_type: "Loại đề xuất",
  review_note: "Ghi chú xét duyệt",
  key_pool_mode: "Chế độ Kho Key & Acc",
  order_delivery_mode: "Chế độ Bàn giao đơn",
  actual_card_value: "Mệnh giá thực tế thẻ",
  rate_percent: "Tỷ lệ nhận thẻ (%)",
  payout_amount: "Số tiền thanh toán",
  price: "Giá bán",
  original_price: "Giá gốc gạch ngang",
  cost_price: "Giá vốn (COGS)",
  flash_sale_price: "Giá Flash Sale",
  flash_sale_ends_at: "Kết thúc Flash Sale",
  face_value: "Mệnh giá thẻ cào",
  amount: "Số tiền",
  credited_amount: "Số tiền đã cộng",
  total_amount: "Tổng tiền",
  balance: "Số dư ví chính",
  bonus_balance: "Số dư ví thưởng",
  balance_before: "Số dư trước",
  balance_after: "Số dư sau",
  is_bonus: "Áp dụng ví thưởng",
  is_visible: "Hiển thị trên cửa hàng",
  is_on_sale: "Trạng thái mở bán",
  is_featured: "Ghim nổi bật trang chủ",
  is_active: "Đang kích hoạt",
  is_banned: "Đang bị khóa",
  banned_reason: "Lý do khóa tài khoản",
  product_mode: "Hình thức giao hàng",
  operational_status: "Tình trạng vận hành",
  allow_preorder: "Cho phép đặt trước",
  stock_limit: "Giới hạn tồn kho",
  low_stock_threshold: "Ngưỡng báo sắp hết",
  sort_order: "Thứ tự hiển thị",
  category_id: "Mã danh mục",
  badge_text: "Nhãn badge",
  short_description: "Mô tả ngắn",
  description: "Mô tả chi tiết",
  download_url: "Link tải xuống",
  download_visibility: "Quyền xem link tải",
  bypass_url: "Link vượt quảng cáo",
  free_public_code: "Mã miễn phí công khai",
  free_instruction: "Hướng dẫn sử dụng",
  sla_hours: "Cam kết SLA (giờ)",
  sla_label: "Nhãn thời gian SLA",
  discount_type: "Kiểu giảm giá",
  discount_value: "Giá trị giảm",
  max_discount_amount: "Giảm tối đa",
  min_order_amount: "Đơn tối thiểu",
  max_uses: "Số lượt dùng tối đa",
  starts_at: "Ngày bắt đầu",
  expires_at: "Ngày hết hạn",
  product_id: "Áp dụng cho sản phẩm",
  status: "Trạng thái",
  delivery_note: "Ghi chú bàn giao",
  admin_delivery_note: "Nội dung bàn giao",
  refund_reason: "Lý do hoàn tiền",
  count: "Số lượng",
  key_count: "Số lượng key",
  inserted_count: "Số key nạp mới",
  duplicate_count: "Số key trùng bỏ qua",
  deleted: "Đã xóa dữ liệu",
  mode: "Phương thức xử lý",
  tombstone_username: "Tên lưu trữ sau xóa",
  ip: "Địa chỉ IP",
  user_agent: "Trình duyệt / Thiết bị",
  hwid_hash: "Mã thiết bị HWID",
  old_key_id: "Key cũ bị thu hồi",
  new_key_id: "Key mới thay thế",
  auto_delivery_kind: "Loại giao tự động",
  hwid_lock: "Khóa thiết bị HWID",
  require_hwid: "Bắt buộc kiểm tra HWID",
  preview_video_url: "Video xem trước",
  thumbnail_url: "Ảnh đại diện",
  duration_label: "Thời hạn",
  key_type: "Loại sản phẩm",
  device_limit: "Giới hạn thiết bị",
  notes: "Ghi chú",
  reason: "Lý do",
  url: "Đường dẫn URL",
  artist: "Nghệ sĩ",
};

const VND_MONEY_KEYS = new Set([
  "price",
  "original_price",
  "cost_price",
  "flash_sale_price",
  "face_value",
  "amount",
  "credited_amount",
  "total_amount",
  "balance",
  "bonus_balance",
  "balance_before",
  "balance_after",
  "settled_amount",
  "payout_amount",
  "min_order_amount",
  "max_discount_amount",
]);

function foldVietnameseAscii(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d");
}

const SENSITIVE_KEY_RE =
  /(?:password|pass|pwd|mat[_-\s]*khau|mat[_-\s]*ma|secret|token|pin|cookie|2fa|otp|auth|webhook|key_value|raw_key|delivered_key|service_inputs)|(?:^|[^a-z0-9])mk(?:$|[^a-z0-9])/i;

function isSensitiveAuditKey(key: string): boolean {
  const leaf = key.includes(".") ? (key.split(".").pop() ?? key) : key;
  return SENSITIVE_KEY_RE.test(foldVietnameseAscii(leaf));
}

export function redactAuditJson(value: Json | null | undefined): Json {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) {
    return value.map((item) => redactAuditJson(item)) as Json;
  }
  if (typeof value === "object") {
    const out: Record<string, Json> = {};
    for (const [k, v] of Object.entries(value as Record<string, Json | undefined>)) {
      if (isSensitiveAuditKey(k)) {
        out[k] = "•••••••• (đã ẩn)";
      } else {
        out[k] = redactAuditJson(v ?? null);
      }
    }
    return out as Json;
  }
  return value;
}

const ENUM_LABELS: Record<string, string> = {
  paid_auto: "Hàng tự động",
  paid_manual: "Hàng thủ công",
  service: "Dịch vụ thủ công",
  free_link: "Miễn phí vượt link",
  free_direct: "Miễn phí trực tiếp",
  key_pool: "Kho Key (rút từng key)",
  fixed: "Link / mã dùng chung",
  pending: "Chờ duyệt",
  approved: "Đã duyệt",
  rejected: "Từ chối",
  pending_approval: "Chờ tiếp nhận",
  in_progress: "Đang xử lý",
  completed: "Hoàn tất",
  refunded: "Đã hoàn tiền",
  paid: "Đã thanh toán",
  expired: "Hết hạn",
  cancelled: "Đã hủy",
  working: "Hoạt động ổn",
  updating: "Đang cập nhật",
  maintenance: "Tạm bảo trì",
  percent: "Theo phần trăm (%)",
  fixed_amount: "Số tiền cố định",
  admin: "Admin (Chủ cửa hàng)",
  staff: "Quản trị viên",
  member: "Khách hàng",
  manual: "Chờ Admin duyệt",
  auto: "Tự động áp dụng",
  hard_delete: "Xóa hoàn toàn",
  ledger_tombstone: "Ẩn danh giữ sổ cái ví",
  buyers_only: "Chỉ người đã mua",
  public: "Công khai",
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;

function formatFieldLabel(rawKey: string): string {
  const leaf = rawKey.includes(".")
    ? (rawKey.split(".").pop() ?? rawKey)
    : rawKey;
  if (FIELD_LABELS[rawKey]) return FIELD_LABELS[rawKey];
  if (FIELD_LABELS[leaf]) return FIELD_LABELS[leaf];
  return leaf
    .replaceAll("_", " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatAuditLeafValue(key: string, val: unknown): string {
  const leaf = key.includes(".") ? (key.split(".").pop() ?? key) : key;
  if (val === null || val === undefined || val === "") return "—";
  if (isSensitiveAuditKey(key)) {
    return "•••••••• (đã ẩn)";
  }
  if (typeof val === "boolean") {
    return val ? "Bật / Có" : "Tắt / Không";
  }
  if (typeof val === "number") {
    if (VND_MONEY_KEYS.has(leaf)) {
      return `${val.toLocaleString("vi-VN")} ₫`;
    }
    return val.toLocaleString("vi-VN");
  }
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return "—";
    if (ENUM_LABELS[trimmed]) {
      return ENUM_LABELS[trimmed];
    }
    if (ISO_DATE_RE.test(trimmed)) {
      const parsed = new Date(trimmed);
      if (!Number.isNaN(parsed.getTime())) {
        return new Intl.DateTimeFormat("vi-VN", {
          dateStyle: "short",
          timeStyle: "medium",
          timeZone: "Asia/Ho_Chi_Minh",
        }).format(parsed);
      }
    }
    return trimmed.length > 160 ? `${trimmed.slice(0, 160)}…` : trimmed;
  }
  if (Array.isArray(val)) {
    if (val.length === 0) return "Trống (0 mục)";
    const preview = val
      .slice(0, 3)
      .map((item) =>
        typeof item === "string" || typeof item === "number"
          ? String(item)
          : typeof item === "object" && item !== null
            ? ((item as Record<string, unknown>).label as string | undefined) ||
              ((item as Record<string, unknown>).name as string | undefined) ||
              "1 mục"
            : String(item)
      )
      .join(", ");
    return val.length > 3
      ? `${val.length} mục (${preview}, …)`
      : `${val.length} mục (${preview})`;
  }
  if (typeof val === "object") {
    const entries = Object.entries(val as Record<string, unknown>);
    if (entries.length === 0) return "Trống";
    return entries
      .slice(0, 4)
      .map(([k, v]) => `${formatFieldLabel(k)}: ${formatAuditLeafValue(k, v)}`)
      .join(" · ");
  }
  return String(val);
}

function flattenAuditObject(
  data: Json | null | undefined
): Record<string, unknown> {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return {};
  }
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(data as Record<string, unknown>)) {
    if (key === "updated_at") continue;
    if (
      val &&
      typeof val === "object" &&
      !Array.isArray(val) &&
      (key === "product_specs" || key === "staff_permissions")
    ) {
      const nestedEntries = Object.entries(val as Record<string, unknown>);
      if (nestedEntries.length === 0) {
        out[key] = val;
      } else {
        for (const [subKey, subVal] of nestedEntries) {
          out[`${key}.${subKey}`] = subVal;
        }
      }
      continue;
    }
    out[key] = val;
  }
  return out;
}

export function getAuditActionMeta(action: string): AuditActionMeta {
  const known = ACTION_META_MAP[action];
  if (known) return known;

  if (action.startsWith("admin_patch_site_settings:")) {
    const section = action.slice("admin_patch_site_settings:".length).trim();
    const sectionLabels: Record<string, { title: string; category: AuditCategory; categoryLabel: string; tone: AuditTone }> = {
      appearance: {
        title: "Cập nhật giao diện & nội dung cửa hàng",
        category: "appearance",
        categoryLabel: "Giao diện",
        tone: "violet",
      },
      theme: {
        title: "Cập nhật màu sắc & chủ đề cửa hàng",
        category: "appearance",
        categoryLabel: "Giao diện",
        tone: "violet",
      },
      hero: {
        title: "Cập nhật banner Hero trang chủ",
        category: "appearance",
        categoryLabel: "Giao diện",
        tone: "violet",
      },
      announcement: {
        title: "Cập nhật thanh thông báo đầu trang",
        category: "appearance",
        categoryLabel: "Giao diện",
        tone: "cyan",
      },
      global_announcement: {
        title: "Cập nhật thông báo nổi bật trên shop",
        category: "appearance",
        categoryLabel: "Giao diện",
        tone: "cyan",
      },
      support: {
        title: "Cập nhật thông tin hỗ trợ & nút cộng đồng",
        category: "appearance",
        categoryLabel: "Giao diện",
        tone: "cyan",
      },
      bank_info: {
        title: "Cập nhật tài khoản ngân hàng VietQR",
        category: "system",
        categoryLabel: "Hệ thống",
        tone: "amber",
      },
      general: {
        title: "Cập nhật cài đặt chung hệ thống",
        category: "system",
        categoryLabel: "Hệ thống",
        tone: "amber",
      },
    };
    return (
      sectionLabels[section] ?? {
        title: `Cập nhật cấu hình hệ thống (${section || "chung"})`,
        category: "system",
        categoryLabel: "Hệ thống",
        tone: "amber",
      }
    );
  }

  const normalized = action
    .replace(/^(admin|staff|member)_/, "")
    .replaceAll("_", " ")
    .trim();
  const title = normalized
    ? normalized.charAt(0).toUpperCase() + normalized.slice(1)
    : action;

  return {
    title,
    category: "system",
    categoryLabel: "Hệ thống",
    tone: "zinc",
  };
}

export function getAuditTargetLabel(targetType: string): string {
  return TARGET_TYPE_LABELS[targetType] ?? targetType;
}

export function formatAuditTargetIdShort(
  targetId: string | null | undefined
): string | null {
  if (!targetId) return null;
  const trimmed = targetId.trim();
  if (!trimmed) return null;
  if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(trimmed)) {
    return `#${trimmed.slice(0, 8)}`;
  }
  return trimmed.length > 24 ? `${trimmed.slice(0, 22)}…` : trimmed;
}

export function formatAuditChanges(
  oldData: Json | null | undefined,
  newData: Json | null | undefined
): AuditChangeRow[] {
  const oldFlat = flattenAuditObject(oldData);
  const newFlat = flattenAuditObject(newData);
  const keys = Array.from(
    new Set([...Object.keys(oldFlat), ...Object.keys(newFlat)])
  );

  const rows: AuditChangeRow[] = [];
  for (const key of keys) {
    const hasOld = Object.prototype.hasOwnProperty.call(oldFlat, key);
    const hasNew = Object.prototype.hasOwnProperty.call(newFlat, key);
    const oldVal = hasOld ? oldFlat[key] : undefined;
    const newVal = hasNew ? newFlat[key] : undefined;

    if (hasOld && hasNew) {
      if (
        JSON.stringify(oldVal ?? null) === JSON.stringify(newVal ?? null) &&
        key !== "name" &&
        key !== "order_code" &&
        key !== "code"
      ) {
        continue;
      }
      rows.push({
        key,
        label: formatFieldLabel(key),
        before: formatAuditLeafValue(key, oldVal),
        after: formatAuditLeafValue(key, newVal),
        kind:
          JSON.stringify(oldVal ?? null) === JSON.stringify(newVal ?? null)
            ? "info"
            : "changed",
      });
    } else if (!hasOld && hasNew) {
      const formatted = formatAuditLeafValue(key, newVal);
      if (formatted === "—") continue;
      rows.push({
        key,
        label: formatFieldLabel(key),
        before: null,
        after: formatted,
        kind: "added",
      });
    } else if (hasOld && !hasNew) {
      const formatted = formatAuditLeafValue(key, oldVal);
      if (formatted === "—") continue;
      rows.push({
        key,
        label: formatFieldLabel(key),
        before: formatted,
        after: null,
        kind: "removed",
      });
    }
  }

  // Prioritize meaningful business fields first
  const priorityOrder = [
    "name",
    "order_code",
    "code",
    "action_type",
    "status",
    "review_note",
    "price",
    "amount",
    "actual_card_value",
    "is_visible",
    "is_on_sale",
    "role",
    "balance",
    "bonus_balance",
    "ip",
  ];
  const rank = (k: string): number => {
    const idx = priorityOrder.indexOf(k);
    return idx >= 0 ? idx : 99;
  };
  return rows.sort((a, b) => rank(a.key) - rank(b.key));
}

export function buildAuditSummaryText(
  changes: AuditChangeRow[],
  maxItems = 3
): string {
  if (changes.length === 0) return "";
  const parts = changes.slice(0, maxItems).map((item) => {
    if (item.kind === "changed" && item.before !== null && item.after !== null) {
      return `${item.label}: ${item.before} → ${item.after}`;
    }
    if (item.after !== null) {
      return `${item.label}: ${item.after}`;
    }
    return `${item.label}: ${item.before ?? "—"}`;
  });
  return changes.length > maxItems
    ? `${parts.join(" · ")} (+${changes.length - maxItems} mục)`
    : parts.join(" · ");
}

export function extractAuditIp(
  ipAddress: string | null | undefined,
  newData: Json | null | undefined
): string | null {
  if (ipAddress && ipAddress.trim()) return ipAddress.trim();
  if (newData && typeof newData === "object" && !Array.isArray(newData)) {
    const ipVal = (newData as Record<string, unknown>).ip;
    if (typeof ipVal === "string" && ipVal.trim()) {
      return ipVal.trim();
    }
  }
  return null;
}

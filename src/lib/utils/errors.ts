const RPC_ERROR_MESSAGES: Record<string, string> = {
  INSUFFICIENT_BALANCE: "Số dư ví không đủ để thực hiện giao dịch này.",
  OUT_OF_STOCK: "Sản phẩm hiện đã hết hàng hoặc không đủ số lượng key.",
  ACCOUNT_BANNED: "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ hỗ trợ.",
  PRODUCT_UNAVAILABLE: "Sản phẩm hiện không khả dụng hoặc đã ngừng bán.",
  INVALID_QUANTITY: "Số lượng mua không hợp lệ (tối thiểu 1 và không vượt quá tồn kho sản phẩm).",
  INVALID_IDEMPOTENCY_KEY: "Mã giao dịch không hợp lệ. Vui lòng tải lại trang và thử lại.",
  ALREADY_REFUNDED: "Đơn hàng này đã được hoàn tiền trước đó.",
  EMPTY_REASON: "Vui lòng nhập lý do tối thiểu 5 ký tự.",
  INVALID_ROLE: "Vai trò tài khoản không hợp lệ.",
  UNAUTHORIZED: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
  FORBIDDEN: "Bạn không có quyền thực hiện thao tác này.",
  ORDER_NOT_FOUND: "Không tìm thấy đơn hàng yêu cầu.",
  DEPOSIT_NOT_FOUND: "Không tìm thấy giao dịch nạp tiền.",
  DEPOSIT_NOT_PAYABLE: "Giao dịch nạp tiền không còn ở trạng thái hợp lệ.",
  DEPOSIT_NOT_PENDING:
    "Phiếu nạp tiền này đã được xử lý trước đó hoặc không còn ở trạng thái chờ.",
  DEPOSIT_USER_MISMATCH:
    "Phiếu nạp liên kết thuộc về tài khoản khác với người nhận đã chọn. Vui lòng xóa ô Mã UUID đơn nạp nếu muốn cộng cho người nhận mới.",
  AMOUNT_MISMATCH: "Số tiền thanh toán không khớp với giao dịch.",
  INVALID_AMOUNT: "Số tiền không hợp lệ.",
  INVALID_AMOUNT_DENOMINATION:
    "Số tiền nạp phải là bội số của 1.000 ₫ (ví dụ: 10.000 ₫, 20.000 ₫, 25.000 ₫...).",
  WITHDRAWALS_DISABLED:
    "Tính năng rút tiền hiện đã ngừng hỗ trợ trên hệ thống.",
  INVALID_PRODUCT: "Sản phẩm không tồn tại.",
  INVALID_KEYS: "Danh sách license key không hợp lệ hoặc trống.",
  USER_NOT_FOUND: "Không tìm thấy tài khoản người dùng.",
  FREE_PRODUCT_NO_ORDER: "Sản phẩm miễn phí không cần thanh toán qua ví.",
  ORDER_NOT_PENDING: "Đơn hàng này không ở trạng thái chờ duyệt.",
  INSUFFICIENT_STOCK:
    "Kho hiện không đủ số lượng License Key cho đơn hàng này. Vui lòng nạp thêm key hoặc nhập đủ số lượng key bàn giao.",
  EMPTY_DELIVERY_CONTENT: "Vui lòng nhập ít nhất 1 mã key hoặc ghi chú bàn giao (hoặc chuẩn bị sẵn key trong kho).",
  DUPLICATE_KEY_ALREADY_USED: "Có mã key đã từng được giao cho đơn hàng khác.",
  TOO_MANY_PENDING_DEPOSITS: "Bạn đang có quá nhiều yêu cầu nạp tiền chờ duyệt (tối đa 3). Vui lòng hoàn tất hoặc hủy bớt yêu cầu cũ.",
  PRODUCT_MAINTENANCE: "Sản phẩm đang tạm bảo trì / cập nhật, vui lòng quay lại sau.",
  COUPON_INVALID: "Mã giảm giá không tồn tại hoặc đã bị vô hiệu hóa.",
  COUPON_NOT_STARTED: "Mã giảm giá chưa đến thời gian bắt đầu áp dụng.",
  COUPON_EXPIRED: "Mã giảm giá đã hết hạn sử dụng.",
  COUPON_WRONG_PRODUCT: "Mã giảm giá này không áp dụng cho sản phẩm bạn chọn.",
  COUPON_MIN_ORDER_NOT_MET: "Giá trị đơn hàng chưa đạt mức tối thiểu để dùng mã này.",
  COUPON_USAGE_LIMIT_REACHED: "Mã giảm giá đã hết lượt sử dụng trên toàn hệ thống.",
  COUPON_USER_LIMIT_REACHED: "Bạn đã dùng hết số lượt cho phép của mã giảm giá này.",
  TOO_MANY_OPEN_TICKETS: "Bạn đang có quá nhiều ticket chưa đóng (tối đa 5). Vui lòng chờ xử lý hoặc đóng bớt yêu cầu cũ.",
  INVALID_TICKET_CATEGORY: "Danh mục ticket hỗ trợ không hợp lệ.",
  INVALID_TICKET_SUBJECT: "Tiêu đề ticket phải từ 3 đến 160 ký tự.",
  INVALID_TICKET_MESSAGE: "Nội dung trao đổi không hợp lệ.",
  INVALID_ATTACHMENT_URL: "Link ảnh / bằng chứng phải bắt đầu bằng https:// và tối đa 500 ký tự.",
  TICKET_NOT_FOUND: "Không tìm thấy ticket hỗ trợ tương ứng.",
  TICKET_CLOSED: "Ticket này đã được đóng vĩnh viễn. Vui lòng tạo ticket mới nếu cần hỗ trợ thêm.",
  INVALID_TICKET_STATUS: "Trạng thái ticket không hợp lệ.",
  MISSING_SERVICE_INPUT: "Vui lòng điền đầy đủ các trường thông tin bắt buộc cho dịch vụ này.",
  ORDER_ALREADY_IN_PROGRESS: "Đơn hàng đã được Admin tiếp nhận xử lý nên không thể tự hủy.",
  ORDER_NOT_CANCELLABLE: "Đơn hàng này không còn ở trạng thái có thể tự hủy.",
  SLA_NOT_EXPIRED: "Chưa quá thời hạn cam kết hoàn thành (SLA) của đơn hàng này.",
  TOO_MANY_PENDING_WITHDRAWALS: "Bạn đang có quá nhiều yêu cầu rút tiền chờ duyệt (tối đa 2). Vui lòng chờ xử lý hoặc hủy yêu cầu cũ.",
  WITHDRAWAL_NOT_PENDING: "Yêu cầu rút tiền này không còn ở trạng thái chờ xử lý.",
  BONUS_NOT_WITHDRAWABLE: "Số dư thưởng/khuyến mãi do Admin cấp chỉ dùng để mua hàng, không thể rút về ngân hàng.",
  CANNOT_APPROVE_OWN_DEPOSIT: "Nhân viên không được phép tự duyệt yêu cầu nạp tiền của chính mình.",
  CANNOT_APPROVE_OWN_ORDER: "Nhân viên không được phép tự tiếp nhận hoặc tự duyệt đơn hàng của chính mình.",
  CANNOT_REFUND_OWN_ORDER: "Nhân viên không được phép tự hoàn tiền hoặc tự đổi bảo hành cho đơn hàng của chính mình.",
  CANNOT_REVIEW_OWN_WITHDRAWAL: "Nhân viên không được phép tự duyệt yêu cầu rút tiền của chính mình.",
  PRICE_CHANGED: "Giá sản phẩm hoặc ưu đãi Flash Sale vừa thay đổi. Vui lòng kiểm tra lại tổng tiền và xác nhận lại.",
  DUPLICATE_CART_PRODUCT: "Giỏ hàng có sản phẩm bị lặp dòng. Vui lòng gộp số lượng trên cùng một sản phẩm.",
  ORDER_NOT_COMPLETED: "Đơn hàng này đang chờ xử lý, chưa hoàn tất bàn giao.",
  KEY_ALREADY_REVOKED: "Mã key này đã được thu hồi hoặc đổi bảo hành trước đó.",
  KEY_REVOKED: "Mã License Key này đã bị thu hồi hoặc đổi bảo hành.",
  KEY_NOT_ACTIVE: "Mã License Key này hiện không ở trạng thái kích hoạt hợp lệ.",
  ORDER_NOT_ACTIVE: "Đơn hàng tương ứng đã hoàn tiền hoặc không còn hiệu lực.",
  HWID_REQUIRED:
    "Sản phẩm này bắt buộc gửi kèm mã thiết bị (HWID) khi xác thực License.",
  HWID_MISMATCH:
    "Mã License Key này đã được khóa cố định trên một thiết bị (HWID) khác.",
  WITHDRAWAL_NOT_FOUND: "Không tìm thấy yêu cầu rút tiền tương ứng.",
  INVALID_WITHDRAWAL_ACTION: "Thao tác xử lý yêu cầu rút tiền không hợp lệ.",
  INVALID_BANK_INFO: "Vui lòng nhập đầy đủ tên ngân hàng, số tài khoản và tên chủ tài khoản hợp lệ.",
  INVALID_SETTINGS_PATCH: "Dữ liệu cập nhật cấu hình hệ thống không hợp lệ.",
  TOO_MANY_ITEMS: "Số lượng mục truy vấn vượt quá giới hạn cho phép (tối đa 100).",
  HWID_RESET_COOLDOWN: "Bạn vừa đặt lại thiết bị (HWID) gần đây. Mỗi key chỉ được tự reset tối đa 1 lần sau mỗi 7 ngày.",
  HWID_NOT_BOUND:
    "Mã License Key này chưa từng gắn thiết bị (HWID) nào nên không cần đặt lại (lượt reset 7 ngày của bạn vẫn được giữ nguyên).",
  INSUFFICIENT_BONUS_BALANCE:
    "Số dư Ví thưởng khuyến mãi hiện tại không đủ để thu hồi (có thể thành viên đang giữ thưởng trong đơn chờ duyệt — hãy hủy hoặc hoàn đơn trước).",
  INSUFFICIENT_CASH_BALANCE:
    "Số dư Ví tiền nạp thực hiện tại không đủ để trừ mức này (hệ thống không trừ lẹm sang Ví thưởng khuyến mãi).",
  INVALID_DEPOSIT_PROVIDER:
    "Thao tác xác nhận chuyển khoản thủ công chỉ áp dụng cho đơn nạp VietQR ngân hàng.",
  INVALID_DEPOSIT_STATUS:
    "Phiếu nạp liên kết không còn ở trạng thái chờ hoặc hết hạn nên không thể ghi đè đối soát.",
  FORBIDDEN_COST_PRICE:
    "Chỉ Chủ cửa hàng (Owner Admin) mới có quyền xem hoặc chỉnh sửa Giá vốn sản phẩm.",
  FORBIDDEN_EXPIRED_DEPOSIT_RESCUE:
    "Chỉ Chủ cửa hàng (Owner Admin) mới có quyền duyệt cứu hoặc đối soát phiếu nạp đã hết hạn.",
  INTENT_EXPIRED_CREDITED_TO_WALLET:
    "Đơn nạp tạo quá 2 giờ nên hệ thống đã cộng an toàn 100% tiền vào Ví mà không tự mua lại đơn cũ.",
  DUPLICATE_BANK_REF: "Mã tham chiếu giao dịch ngân hàng này đã được đối soát cộng ví trước đó.",
  ADMIN_ALREADY_EXISTS: "Hệ thống đã có tài khoản Quản trị viên khởi tạo.",
  INVALID_DEFAULT_ADMIN: "Tài khoản không hợp lệ để kích hoạt quyền Quản trị mặc định.",
  FORBIDDEN_PROFILE_COLUMN_UPDATE: "Bạn không được phép thay đổi thông tin nhạy cảm của hồ sơ.",
  APPEND_ONLY_TABLE: "Sổ cái đối soát là bất biến, không cho phép chỉnh sửa hoặc xóa lịch sử.",
  INVALID_RATE_LIMIT_KEY: "Khóa kiểm soát tần suất không hợp lệ.",
  DELETED_USER_IMMUTABLE:
    "Tài khoản này đã bị xóa vĩnh viễn nên không thể khóa hoặc mở khóa lại.",
  OWNER_ADMIN_ONLY:
    "Chỉ Chủ cửa hàng (Admin) mới có quyền thực hiện thao tác này.",
  MONEY_REQUIRES_ADMIN_APPROVAL:
    "Mọi thao tác liên quan đến tiền phải gửi đề xuất chờ Admin duyệt.",
  STAFF_REQUEST_NOT_FOUND:
    "Không tìm thấy đề xuất kiểm duyệt tương ứng.",
  STAFF_REQUEST_NOT_PENDING:
    "Đề xuất kiểm duyệt này đã được xử lý trước đó.",
  CARD_GATEWAY_DISABLED:
    "Cổng gạch thẻ cào tự động hiện chưa bật hoặc chưa cấu hình.",
  INVALID_CARD_GATEWAY_URL:
    "Địa chỉ API cổng gạch thẻ phải là HTTPS công khai hợp lệ.",
  INVALID_CARD_TELCO: "Loại thẻ cào không được hỗ trợ.",
  INVALID_CARD_VALUE: "Mệnh giá thẻ cào không hợp lệ.",
  INVALID_CARD_SERIAL: "Số Seri thẻ cào không hợp lệ (8–24 ký tự).",
  INVALID_CARD_PIN: "Mã thẻ cào không hợp lệ (8–24 ký tự).",
  CARD_ALREADY_SUBMITTED: "Thẻ cào này đã được gửi trước đó. Vui lòng không gửi trùng thẻ.",
  SCRATCH_CARD_NOT_CANCELLABLE: "Thẻ cào đã gửi đang chờ Admin kiểm tra nên không thể tự hủy.",
  INVALID_KEY_POOL: "Kho key không tồn tại hoặc đã bị xóa.",
  KEY_POOL_OWNER_MISMATCH: "Kho key này thuộc chủ sở hữu khác, không thể gắn vào sản phẩm này.",
  POOL_LINKED_TO_PRODUCTS: "Kho key đang được gắn với sản phẩm. Hãy gỡ liên kết trước khi xóa kho.",
  POOL_HAS_SOLD_KEYS: "Kho key đã có lịch sử key đã bán nên không thể xóa vĩnh viễn (hãy tạm tắt kho).",
};

const SORTED_RPC_ERROR_ENTRIES = Object.entries(RPC_ERROR_MESSAGES).sort(
  (a, b) => b[0].length - a[0].length
);

function extractErrorCandidates(err: unknown): string[] {
  if (!err) return [];
  if (typeof err === "string") return [err];

  const candidates: string[] = [];
  if (err instanceof Error) {
    candidates.push(err.message);
  }

  if (typeof err === "object") {
    const obj = err as Record<string, unknown>;
    if (typeof obj.code === "string") candidates.push(obj.code);
    if (typeof obj.message === "string") candidates.push(obj.message);
    if (typeof obj.details === "string") candidates.push(obj.details);
    if (typeof obj.hint === "string") candidates.push(obj.hint);
  }

  return candidates;
}

export function mapRpcErrorToVietnamese(err: unknown): string {
  const candidates = extractErrorCandidates(err);

  for (const text of candidates) {
    const normalized = text.trim();
    const directMatch = RPC_ERROR_MESSAGES[normalized];
    if (directMatch) {
      return directMatch;
    }

    for (const [code, message] of SORTED_RPC_ERROR_ENTRIES) {
      if (normalized.includes(code)) {
        return message;
      }
    }

    if (normalized === "42501" || normalized.includes("permission denied")) {
      return RPC_ERROR_MESSAGES.FORBIDDEN!;
    }
  }

  return "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.";
}

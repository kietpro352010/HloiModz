const RPC_ERROR_MESSAGES: Record<string, string> = {
  INSUFFICIENT_BALANCE: "Số dư ví không đủ để thực hiện giao dịch này.",
  OUT_OF_STOCK: "Sản phẩm hiện đã hết hàng hoặc không đủ số lượng key.",
  ACCOUNT_BANNED: "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ hỗ trợ.",
  PRODUCT_UNAVAILABLE: "Sản phẩm hiện không khả dụng hoặc đã ngừng bán.",
  INVALID_QUANTITY: "Số lượng mua không hợp lệ (từ 1 đến 10 sản phẩm/lần).",
  INVALID_IDEMPOTENCY_KEY: "Mã giao dịch không hợp lệ. Vui lòng tải lại trang và thử lại.",
  ALREADY_REFUNDED: "Đơn hàng này đã được hoàn tiền trước đó.",
  EMPTY_REASON: "Vui lòng nhập lý do tối thiểu 5 ký tự.",
  INVALID_ROLE: "Vai trò tài khoản không hợp lệ.",
  UNAUTHORIZED: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
  FORBIDDEN: "Bạn không có quyền thực hiện thao tác này.",
  ORDER_NOT_FOUND: "Không tìm thấy đơn hàng yêu cầu.",
  DEPOSIT_NOT_FOUND: "Không tìm thấy giao dịch nạp tiền.",
  DEPOSIT_NOT_PAYABLE: "Giao dịch nạp tiền không còn ở trạng thái hợp lệ.",
  AMOUNT_MISMATCH: "Số tiền thanh toán không khớp với giao dịch.",
  INVALID_AMOUNT: "Số tiền không hợp lệ.",
  INVALID_AMOUNT_DENOMINATION:
    "Mệnh giá nạp tiền phải là số chẵn bội số 10.000 ₫ (10k, 20k, 50k, 100k...).",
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
};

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

    for (const [code, message] of Object.entries(RPC_ERROR_MESSAGES)) {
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

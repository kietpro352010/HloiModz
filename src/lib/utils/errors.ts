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
  INVALID_PRODUCT: "Sản phẩm không tồn tại.",
  INVALID_KEYS: "Danh sách license key không hợp lệ hoặc trống.",
  USER_NOT_FOUND: "Không tìm thấy tài khoản người dùng.",
  FREE_PRODUCT_NO_ORDER: "Sản phẩm miễn phí không cần thanh toán qua ví.",
  ORDER_NOT_PENDING: "Đơn hàng này không ở trạng thái chờ duyệt.",
  EMPTY_DELIVERY_CONTENT: "Vui lòng nhập ít nhất 1 mã key hoặc ghi chú bàn giao (hoặc chuẩn bị sẵn key trong kho).",
  DUPLICATE_KEY_ALREADY_USED: "Có mã key đã từng được giao cho đơn hàng khác.",
  TOO_MANY_PENDING_DEPOSITS: "Bạn đang có quá nhiều yêu cầu nạp tiền chờ duyệt (tối đa 3). Vui lòng hoàn tất hoặc hủy bớt yêu cầu cũ.",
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

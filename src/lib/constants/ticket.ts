import type { TicketCategory, TicketStatus } from "@/lib/supabase/types";

/**
 * Zero-Zod ticket label & enum constants safe for Client Components.
 * Keeps Zod (~380 KB raw) out of /support, /tickets, and /admin/tickets bundles.
 */
export const TICKET_CATEGORY_VALUES = [
  "warranty",
  "key_issue",
  "deposit",
  "order_support",
  "other",
] as const satisfies readonly TicketCategory[];

export const TICKET_CATEGORY_LABELS: Record<TicketCategory, string> = {
  warranty: "Hỗ trợ key / sản phẩm",
  key_issue: "Lỗi kích hoạt / sai key",
  deposit: "Nạp ví / lỗi chuyển khoản",
  order_support: "Hỗ trợ đơn hàng / Loader",
  other: "Yêu cầu khác",
};

export const TICKET_STATUS_VALUES = [
  "open",
  "staff_replied",
  "member_replied",
  "resolved",
  "closed",
] as const satisfies readonly TicketStatus[];

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  open: "Đang chờ xử lý",
  staff_replied: "Đã phản hồi",
  member_replied: "Khách đã phản hồi",
  resolved: "Đã giải quyết",
  closed: "Đã đóng",
};

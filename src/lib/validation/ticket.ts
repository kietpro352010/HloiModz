import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";
import { z } from "@/lib/validation/zod-config";
import type { TicketCategory, TicketStatus } from "@/lib/supabase/types";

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

function isSafeHttpsAttachmentUrl(value: string): boolean {
  if (!value) return true;
  if (!isSafePublicMediaUrl(value, { allowRootRelative: false })) {
    return false;
  }
  try {
    const parsed = new URL(value);
    if (parsed.username || parsed.password) return false;
    const decodedPath = decodeURIComponent(parsed.pathname);
    if (
      decodedPath.includes("%") ||
      decodedPath.includes("..") ||
      decodedPath.includes("\\") ||
      decodedPath.includes("//") ||
      /[\u0000-\u001F\u007F]/.test(decodedPath)
    ) {
      return false;
    }
    if (/\/private-vault(?:\/|$)/i.test(decodedPath)) {
      return /^\/storage\/v1\/(?:object|render\/image)\/(?:authenticated|sign)\/private-vault\/tickets\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9._-]+$/i.test(
        decodedPath
      );
    }
    return true;
  } catch {
    return false;
  }
}

export const SafeTicketAttachmentSchema = z
  .string()
  .refine(
    (raw) => !/[\u0000-\u001F\u007F\\]/.test(raw),
    "Link ảnh / bằng chứng chứa ký tự điều khiển không hợp lệ."
  )
  .trim()
  .max(500, "Link ảnh bằng chứng tối đa 500 ký tự.")
  .refine(
    isSafeHttpsAttachmentUrl,
    "Link ảnh / bằng chứng phải bắt đầu bằng https:// hợp lệ."
  )
  .optional()
  .default("")
  .transform((v) => (v === "" ? null : v));

export const createTicketSchema = z.object({
  category: z.enum(TICKET_CATEGORY_VALUES, {
    error: "Vui lòng chọn danh mục hỗ trợ hợp lệ.",
  }),
  subject: z
    .string({ error: "Tiêu đề không hợp lệ." })
    .trim()
    .min(3, "Tiêu đề ticket tối thiểu 3 ký tự.")
    .max(160, "Tiêu đề ticket tối đa 160 ký tự."),
  message: z
    .string({ error: "Nội dung không hợp lệ." })
    .trim()
    .min(5, "Vui lòng mô tả vấn đề tối thiểu 5 ký tự.")
    .max(4000, "Nội dung ticket tối đa 4.000 ký tự."),
  orderId: z
    .union([z.string().uuid("Mã đơn hàng không hợp lệ."), z.literal(""), z.null()])
    .optional()
    .transform((v) => (!v || v === "" ? null : v)),
  attachmentUrl: SafeTicketAttachmentSchema,
});

export const replyTicketSchema = z.object({
  ticketId: z
    .string({ error: "Mã ticket không hợp lệ." })
    .trim()
    .uuid("Mã ticket không hợp lệ."),
  message: z
    .string({ error: "Nội dung phản hồi không hợp lệ." })
    .trim()
    .min(1, "Vui lòng nhập nội dung phản hồi.")
    .max(4000, "Nội dung phản hồi tối đa 4.000 ký tự."),
  attachmentUrl: SafeTicketAttachmentSchema,
});

export const setTicketStatusSchema = z.object({
  ticketId: z
    .string({ error: "Mã ticket không hợp lệ." })
    .trim()
    .uuid("Mã ticket không hợp lệ."),
  status: z.enum(TICKET_STATUS_VALUES, {
    error: "Trạng thái ticket không hợp lệ.",
  }),
});

export type CreateTicketInput = z.input<typeof createTicketSchema>;
export type ReplyTicketInput = z.input<typeof replyTicketSchema>;
export type SetTicketStatusInput = z.input<typeof setTicketStatusSchema>;

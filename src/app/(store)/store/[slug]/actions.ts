"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { getOptionalAuthContextFast } from "@/lib/auth/optional-auth";
import { formatAccountHandle } from "@/lib/auth/username";
import { invalidateProductCatalogCache } from "@/lib/catalog/store-catalog";
import { extractClientIpFromHeaders } from "@/lib/http/request-guard";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/utils/rate-limit";

const SPAM_LINK_PATTERN =
  /(https?:\/\/|www\.|zalo\.me|t\.me\/|discord\.gg|bit\.ly|tinyurl\.com)/i;

const SubmitReviewSchema = z.object({
  productId: z.string().uuid("Mã sản phẩm không hợp lệ."),
  productSlug: z.string().trim().min(1).max(200),
  orderId: z.string().uuid("Mã đơn hàng không hợp lệ.").nullable().optional(),
  orderCode: z.string().trim().max(80).optional(),
  reviewerName: z
    .string()
    .trim()
    .max(40, "Tên hiển thị tối đa 40 ký tự.")
    .optional(),
  rating: z
    .number()
    .int()
    .min(
      5,
      "Nhận xét công khai chỉ áp dụng mức 5 sao. Nếu cần góp ý hoặc xử lý sự cố, vui lòng liên hệ Zalo hỗ trợ."
    )
    .max(5, "Số sao đánh giá tối đa là 5 sao."),
  comment: z
    .string()
    .trim()
    .min(5, "Nhận xét tối thiểu 5 ký tự.")
    .max(1000, "Nhận xét tối đa 1000 ký tự."),
});

export interface SubmittedReviewPayload {
  id: string;
  rating: number;
  comment: string;
  created_at: string;
  reviewerLabel: string;
  isVerifiedBuyer: boolean;
}

export type SubmitReviewResult =
  | { ok: true; message: string; review?: SubmittedReviewPayload }
  | { ok: false; error: string };

function sanitizeDisplayName(raw: string | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/[\u0000-\u001F\u007F<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
}

export async function submitReviewAction(
  input: z.input<typeof SubmitReviewSchema>
): Promise<SubmitReviewResult> {
  const parsed = SubmitReviewSchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      ok: false,
      error: firstIssue?.message ?? "Dữ liệu nhận xét không hợp lệ.",
    };
  }

  const { productId, productSlug, orderId, orderCode, rating, comment } =
    parsed.data;

  if (SPAM_LINK_PATTERN.test(comment)) {
    return {
      ok: false,
      error: "Nhận xét không được chứa đường dẫn quảng cáo hoặc link ngoài.",
    };
  }

  const headerList = await headers();
  const clientIp = extractClientIpFromHeaders(headerList);
  const ipLimit = await checkRateLimit("deposit", `review-ip:${clientIp}`);
  if (!ipLimit.allowed) {
    return {
      ok: false,
      error: "Bạn gửi nhận xét quá nhanh. Vui lòng thử lại sau ít phút.",
    };
  }

  const ctx = await getOptionalAuthContextFast();
  if (ctx?.profile.is_banned) {
    return {
      ok: false,
      error: "Tài khoản của bạn đang bị hạn chế quyền gửi nhận xét.",
    };
  }

  const userId = ctx?.userId ?? null;
  if (userId) {
    const userLimit = await checkRateLimit("purchase", `review:${userId}`);
    if (!userLimit.allowed) {
      return {
        ok: false,
        error: "Bạn gửi nhận xét quá nhanh. Vui lòng thử lại sau ít phút.",
      };
    }
  } else {
    const guestProductLimit = await checkRateLimit(
      "auth",
      `review-guest:${clientIp}:${productId}`
    );
    if (!guestProductLimit.allowed) {
      return {
        ok: false,
        error: "Bạn vừa gửi nhận xét cho sản phẩm này. Vui lòng thử lại sau.",
      };
    }
  }

  const adminDb = tryCreateAdminClient();
  if (!adminDb) {
    return {
      ok: false,
      error: "Hệ thống chưa sẵn sàng lưu nhận xét lúc này.",
    };
  }

  // Confirm target product exists and is visible
  const { data: targetProduct, error: prodError } = await adminDb
    .from("products")
    .select("id, slug, is_visible")
    .eq("id", productId)
    .maybeSingle();

  if (prodError || !targetProduct || !targetProduct.is_visible) {
    return {
      ok: false,
      error: "Không tìm thấy sản phẩm để gửi nhận xét.",
    };
  }

  // Automatically link a completed order if the logged-in user actually bought this product
  let verifiedOrderId: string | null = null;
  if (userId) {
    if (orderId) {
      const { data: matchedOrder } = await adminDb
        .from("orders")
        .select("id")
        .eq("id", orderId)
        .eq("user_id", userId)
        .eq("product_id", productId)
        .eq("status", "completed")
        .maybeSingle();
      verifiedOrderId = matchedOrder?.id ?? null;
    }
    if (!verifiedOrderId) {
      const { data: latestOrder } = await adminDb
        .from("orders")
        .select("id")
        .eq("user_id", userId)
        .eq("product_id", productId)
        .eq("status", "completed")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      verifiedOrderId = latestOrder?.id ?? null;
    }
  }

  const customName = sanitizeDisplayName(parsed.data.reviewerName);
  const memberHandle = ctx ? formatAccountHandle(ctx.profile) : "";
  const resolvedReviewerName =
    customName || (memberHandle ? `@${memberHandle}` : "Khách ghé thăm");

  const { data: inserted, error: insertError } = await adminDb
    .from("reviews")
    .insert({
      product_id: productId,
      user_id: userId,
      order_id: verifiedOrderId,
      reviewer_name: resolvedReviewerName,
      rating,
      comment,
      is_visible: true,
    })
    .select("id, rating, comment, created_at, reviewer_name, order_id")
    .single();

  if (insertError || !inserted) {
    if (insertError?.code === "23505") {
      return {
        ok: false,
        error: "Bạn đã gửi nhận xét cho sản phẩm này trước đó.",
      };
    }
    return {
      ok: false,
      error: "Không thể lưu nhận xét. Vui lòng thử lại sau.",
    };
  }

  invalidateProductCatalogCache([targetProduct.slug || productSlug]);
  try {
    revalidatePath("/");
    revalidatePath("/proofs");
    revalidatePath(`/store/${targetProduct.slug || productSlug}`);
    revalidatePath("/admin/products");
    if (orderCode) {
      revalidatePath(`/orders/${encodeURIComponent(orderCode)}`);
    }
  } catch {
    // Ignore outside Next.js request context
  }

  return {
    ok: true,
    message: "Đã đăng nhận xét thành công! Cảm ơn bạn đã chia sẻ.",
    review: {
      id: inserted.id,
      rating: inserted.rating,
      comment: inserted.comment,
      created_at: inserted.created_at,
      reviewerLabel: inserted.reviewer_name?.trim() || resolvedReviewerName,
      isVerifiedBuyer: Boolean(inserted.order_id),
    },
  };
}

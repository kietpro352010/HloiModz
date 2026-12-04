"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/utils/rate-limit";

const SubmitReviewSchema = z.object({
  productId: z.string().uuid("Mã sản phẩm không hợp lệ."),
  productSlug: z.string().trim().min(1).max(200),
  orderId: z.string().uuid("Mã đơn hàng không hợp lệ."),
  orderCode: z.string().trim().max(80).optional(),
  rating: z.number().int().min(1, "Vui lòng chọn từ 1 đến 5 sao.").max(5),
  comment: z
    .string()
    .trim()
    .min(5, "Nhận xét tối thiểu 5 ký tự.")
    .max(1000, "Nhận xét tối đa 1000 ký tự."),
});

export type SubmitReviewResult =
  | { ok: true; message: string }
  | { ok: false; error: string };

async function safeInvalidateCatalogCache(): Promise<void> {
  try {
    const { invalidateCatalogCache } = await import("@/lib/catalog/store-catalog");
    invalidateCatalogCache();
  } catch {
    // Ignore outside Next.js cache context
  }
}

export async function submitReviewAction(
  input: z.input<typeof SubmitReviewSchema>
): Promise<SubmitReviewResult> {
  const parsed = SubmitReviewSchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      ok: false,
      error: firstIssue?.message ?? "Dữ liệu đánh giá không hợp lệ.",
    };
  }

  let userId: string;
  try {
    const ctx = await requireUser();
    userId = ctx.userId;
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, error: err.message };
    }
    return { ok: false, error: "Vui lòng đăng nhập để gửi đánh giá." };
  }

  const rateLimit = await checkRateLimit("purchase", `review:${userId}`);
  if (!rateLimit.allowed) {
    return {
      ok: false,
      error: "Bạn gửi đánh giá quá nhanh. Vui lòng thử lại sau ít phút.",
    };
  }

  const supabase = await tryCreateClient();
  if (!supabase) {
    return {
      ok: false,
      error: "Chưa cấu hình Supabase. Không thể gửi đánh giá lúc này.",
    };
  }

  const { productId, productSlug, orderId, orderCode, rating, comment } = parsed.data;

  // Verify the order belongs to the caller, matches product, and is completed
  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("id, status, product_id")
    .eq("id", orderId)
    .eq("user_id", userId)
    .eq("product_id", productId)
    .eq("status", "completed")
    .maybeSingle();

  if (orderError || !order) {
    return {
      ok: false,
      error: "Không tìm thấy đơn hàng hợp lệ để đánh giá sản phẩm này.",
    };
  }

  const { error: insertError } = await supabase.from("reviews").insert({
    product_id: productId,
    user_id: userId,
    order_id: order.id,
    rating,
    comment,
    is_visible: false,
  });

  if (insertError) {
    if (insertError.code === "23505") {
      return {
        ok: false,
        error: "Bạn đã gửi đánh giá cho sản phẩm này trước đó.",
      };
    }
    return {
      ok: false,
      error: "Không thể lưu đánh giá. Vui lòng thử lại sau.",
    };
  }

  // Pending review (`is_visible: false`) does not alter public catalog aggregates until approved by Admin.
  void safeInvalidateCatalogCache;
  try {
    revalidatePath(`/store/${productSlug}`);
    if (orderCode) {
      revalidatePath(`/orders/${encodeURIComponent(orderCode)}`);
    }
  } catch {
    // Ignore outside Next.js request context
  }

  return {
    ok: true,
    message:
      "Đánh giá của bạn đã được ghi nhận và sẽ hiển thị sau khi quản trị viên duyệt.",
  };
}

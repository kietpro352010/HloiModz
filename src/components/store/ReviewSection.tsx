"use client";

import { CheckCircle2, MessageSquarePlus, Star } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { submitReviewAction } from "@/app/(store)/store/[slug]/actions";
import { VerifiedBuyerBadge } from "@/components/shared/VerifiedBuyerBadge";

export { VerifiedBuyerBadge };

export const ACTIVATION_REVIEW_CHIPS = [
  "Cày nhanh & đúng hẹn",
  "Có ảnh bàn giao rõ ràng",
  "Nhận Acc TK|MK tức thì",
  "Shop hỗ trợ nhiệt tình",
] as const;

export interface OwnReviewSummary {
  id: string;
  rating: number;
  comment: string;
  is_visible: boolean;
  created_at: string;
}

export interface PublicReviewItem {
  id: string;
  rating: number;
  comment: string;
  created_at: string;
  reviewerLabel: string;
}

interface ReviewSectionProps {
  productId: string;
  productSlug: string;
  reviews: PublicReviewItem[];
  eligibleOrderId: string | null;
  hasAlreadyReviewed: boolean;
  ownReview?: OwnReviewSummary | null;
  isAuthenticated: boolean;
}

export function ReviewSection({
  productId,
  productSlug,
  reviews,
  eligibleOrderId,
  hasAlreadyReviewed,
  ownReview = null,
  isAuthenticated,
}: ReviewSectionProps) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const starRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const avgRating =
    reviews.length > 0
      ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
      : null;

  const handleAppendActivationChip = (chip: string) => {
    setComment((prev) => {
      const trimmed = prev.trim();
      if (trimmed.includes(chip)) return prev;
      return trimmed ? `${trimmed}. ${chip}` : `${chip}. `;
    });
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!eligibleOrderId) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    startTransition(async () => {
      const res = await submitReviewAction({
        productId,
        productSlug,
        orderId: eligibleOrderId,
        rating,
        comment,
      });

      if (!res.ok) {
        setErrorMsg(res.error);
      } else {
        setSuccessMsg(res.message);
        setComment("");
      }
    });
  };

  return (
    <section
      aria-labelledby="reviews-heading"
      className="space-y-6 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2
            id="reviews-heading"
            className="text-lg font-bold text-[var(--text-primary)]"
          >
            Đánh giá từ khách hàng
          </h2>
          <p className="text-xs text-slate-500">
            Chỉ người dùng đã mua thành công mới được gửi đánh giá và hiển thị sau khi duyệt.
          </p>
        </div>

        {reviews.length > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3.5 py-2">
            <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden="true" />
            <span className="font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
              {avgRating}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              ({reviews.length} đánh giá)
            </span>
          </div>
        )}
      </div>

      {eligibleOrderId && !hasAlreadyReviewed && !successMsg && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--bg-primary)] p-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            <MessageSquarePlus
              className="h-4 w-4 text-[var(--accent-primary)]"
              aria-hidden="true"
            />
            <span>Gửi đánh giá của bạn</span>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-600">
              Chọn số sao
            </span>
            <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Đánh giá sao">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  ref={(el) => {
                    starRefs.current[star - 1] = el;
                  }}
                  type="button"
                  role="radio"
                  tabIndex={rating === star ? 0 : -1}
                  aria-checked={rating === star}
                  aria-label={`${star} sao`}
                  onClick={() => setRating(star)}
                  onKeyDown={(e) => {
                    let target: number | null = null;
                    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                      target = star < 5 ? star + 1 : 1;
                    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                      target = star > 1 ? star - 1 : 5;
                    } else if (e.key === "Home") {
                      target = 1;
                    } else if (e.key === "End") {
                      target = 5;
                    }
                    if (target !== null) {
                      e.preventDefault();
                      setRating(target);
                      starRefs.current[target - 1]?.focus();
                    }
                  }}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-[var(--bg-secondary)] transition-colors hover:border-[var(--accent-primary)]/50 sm:h-9 sm:w-9"
                >
                  <Star
                    className={`h-4 w-4 ${
                      star <= rating
                        ? "fill-amber-400 text-amber-400"
                        : "text-slate-300 dark:text-slate-600"
                    }`}
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="review-comment"
              className="block text-xs font-medium text-slate-600"
            >
              Chia sẻ trải nghiệm mua hàng &amp; nhận bàn giao (tối thiểu 5 ký tự)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ACTIVATION_REVIEW_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => handleAppendActivationChip(chip)}
                  className="rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:border-[var(--accent-primary)]/50 hover:text-slate-900"
                >
                  + {chip}
                </button>
              ))}
            </div>
            <textarea
              id="review-comment"
              rows={3}
              required
              minLength={5}
              maxLength={1000}
              aria-invalid={Boolean(errorMsg) || undefined}
              aria-describedby={errorMsg ? "review-comment-error" : undefined}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Ví dụ: Nhận acc Blox Fruits ngay sau khi bấm mua, thông số chuẩn ảnh, cày thuê xong nhanh..."
              className="w-full rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-slate-500"
            />
          </div>

          {errorMsg && (
            <p
              id="review-comment-error"
              role="alert"
              className="text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={isPending}
            className="inline-flex min-h-11 items-center rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
          >
            {isPending ? "Đang gửi..." : "Gửi đánh giá"}
          </button>
        </form>
      )}

      {successMsg && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-500/10 p-3.5 text-xs font-medium text-emerald-700"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      {hasAlreadyReviewed && !successMsg && (
        <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-500/5 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-900">Đánh giá của bạn</span>
              <VerifiedBuyerBadge />
            </div>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                ownReview?.is_visible
                  ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300"
              }`}
            >
              {ownReview?.is_visible
                ? "Đã hiển thị công khai"
                : "Đang chờ Admin duyệt hiển thị"}
            </span>
          </div>
          {ownReview ? (
            <>
              <div className="flex items-center gap-0.5" aria-label={`${ownReview.rating} trên 5 sao`}>
                {Array.from({ length: 5 }, (_, idx) => (
                  <Star
                    key={idx}
                    className={`h-3.5 w-3.5 ${
                      idx < ownReview.rating
                        ? "fill-amber-400 text-amber-400"
                        : "text-slate-300 dark:text-slate-600"
                    }`}
                    aria-hidden="true"
                  />
                ))}
              </div>
              <p className="text-sm leading-relaxed text-slate-800">
                {ownReview.comment}
              </p>
            </>
          ) : (
            <p className="text-slate-600">
              Bạn đã gửi đánh giá cho sản phẩm này.
            </p>
          )}
        </div>
      )}

      {!eligibleOrderId && !hasAlreadyReviewed && !successMsg && (
        <p className="rounded-xl border border-slate-200 bg-[var(--bg-primary)]/60 px-4 py-3 text-xs text-slate-500">
          {isAuthenticated
            ? "Bạn cần hoàn tất ít nhất 1 đơn hàng sản phẩm này để gửi đánh giá."
            : "Đăng nhập và mua sản phẩm thành công để gửi đánh giá xác thực."}
        </p>
      )}

      {reviews.length === 0 ? (
        hasAlreadyReviewed || Boolean(ownReview) || Boolean(successMsg) ? null : (
          <p className="py-4 text-center text-sm text-slate-500">
            Chưa có đánh giá nào được hiển thị cho sản phẩm này.
          </p>
        )
      ) : (
        <ul className="space-y-3">
          {reviews.map((review) => (
            <li
              key={review.id}
              className="rounded-xl border border-slate-200 bg-[var(--bg-primary)]/80 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {review.reviewerLabel}
                  </span>
                  <VerifiedBuyerBadge />
                  <div className="flex items-center gap-0.5" aria-label={`${review.rating} trên 5 sao`}>
                    {Array.from({ length: 5 }, (_, idx) => (
                      <Star
                        key={idx}
                        className={`h-3.5 w-3.5 ${
                          idx < review.rating
                            ? "fill-amber-400 text-amber-400"
                            : "text-slate-300 dark:text-slate-600"
                        }`}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                </div>

                <time
                  dateTime={review.created_at}
                  className="font-mono text-[11px] text-slate-500"
                >
                  {(() => {
                    const d = new Date(review.created_at);
                    if (Number.isNaN(d.getTime())) return "—";
                    return new Intl.DateTimeFormat("vi-VN", {
                      dateStyle: "medium",
                      timeZone: "Asia/Ho_Chi_Minh",
                    }).format(d);
                  })()}
                </time>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {review.comment}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

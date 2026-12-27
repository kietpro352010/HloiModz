"use client";

import { CheckCircle2, MessageSquarePlus, Star, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { submitReviewAction } from "@/app/(store)/store/[slug]/actions";
import { VerifiedBuyerBadge } from "@/components/shared/VerifiedBuyerBadge";
import { formatReviewRelativeTime } from "@/lib/store/reviews-fallback";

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
  isVerifiedBuyer?: boolean;
}

interface ReviewSectionProps {
  productId: string;
  productSlug: string;
  reviews: PublicReviewItem[];
  eligibleOrderId: string | null;
  hasAlreadyReviewed: boolean;
  ownReview?: OwnReviewSummary | null;
  isAuthenticated: boolean;
  currentUserLabel?: string | null;
}

export function ReviewSection({
  productId,
  productSlug,
  reviews,
  eligibleOrderId,
  hasAlreadyReviewed,
  ownReview = null,
  isAuthenticated,
  currentUserLabel = null,
}: ReviewSectionProps) {
  const router = useRouter();
  const [rating, setRating] = useState(5);
  const [reviewerName, setReviewerName] = useState("");
  const [comment, setComment] = useState("");
  const [postedReviews, setPostedReviews] = useState<PublicReviewItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const starRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Merge freshly posted reviews cleanly without duplicating after router.refresh()
  const displayedReviews = [
    ...postedReviews.filter(
      (localItem) => !reviews.some((srvItem) => srvItem.id === localItem.id)
    ),
    ...reviews,
  ];

  const avgRating =
    displayedReviews.length > 0
      ? (
          displayedReviews.reduce((sum, r) => sum + r.rating, 0) /
          displayedReviews.length
        ).toFixed(1)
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
    setErrorMsg(null);
    setSuccessMsg(null);

    startTransition(async () => {
      const res = await submitReviewAction({
        productId,
        productSlug,
        orderId: eligibleOrderId,
        reviewerName: !isAuthenticated ? reviewerName : undefined,
        rating,
        comment,
      });

      if (!res.ok) {
        setErrorMsg(res.error);
      } else {
        setSuccessMsg(res.message);
        if (res.review) {
          setPostedReviews((prev) => [res.review!, ...prev]);
        }
        setComment("");
        router.refresh();
      }
    });
  };

  const showSubmitForm = !(isAuthenticated && hasAlreadyReviewed) && !successMsg;

  return (
    <section
      aria-labelledby="reviews-heading"
      data-testid="pdp-reviews-panel"
      className="space-y-6 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2
            id="reviews-heading"
            className="text-lg font-bold text-[var(--text-primary)]"
          >
            Đánh giá &amp; Nhận xét
          </h2>
          <p className="text-xs text-slate-500">
            Mọi khách hàng đều có thể gửi nhận xét trực tiếp — không bắt buộc phải mua trước.
          </p>
        </div>

        {displayedReviews.length > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3.5 py-2">
            <Star
              className="h-4 w-4 fill-amber-400 text-amber-400"
              aria-hidden="true"
            />
            <span className="font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
              {avgRating}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              ({displayedReviews.length} nhận xét)
            </span>
          </div>
        )}
      </div>

      {showSubmitForm && (
        <form
          onSubmit={handleSubmit}
          data-testid="open-review-form"
          className="space-y-4 rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--bg-primary)] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              <MessageSquarePlus
                className="h-4 w-4 text-[var(--accent-primary)]"
                aria-hidden="true"
              />
              <span>Viết nhận xét của bạn</span>
            </div>
            {isAuthenticated && currentUserLabel ? (
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                  {currentUserLabel}
                </span>
                {eligibleOrderId && <VerifiedBuyerBadge />}
              </div>
            ) : null}
          </div>

          {!isAuthenticated && (
            <div className="space-y-1.5">
              <label
                htmlFor="review-author-name"
                className="block text-xs font-medium text-slate-600"
              >
                Tên hiển thị / Tên Roblox (tùy chọn)
              </label>
              <input
                id="review-author-name"
                type="text"
                maxLength={40}
                value={reviewerName}
                onChange={(e) => setReviewerName(e.target.value)}
                placeholder="VD: kiet_bf99, Minh... (để trống sẽ hiện Khách ghé thăm)"
                className="min-h-10 w-full rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-slate-500 sm:max-w-sm"
              />
            </div>
          )}

          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-600">
              Chọn số sao
            </span>
            <div
              className="flex items-center gap-1.5"
              role="radiogroup"
              aria-label="Đánh giá sao"
            >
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
              Nội dung nhận xét hoặc góp ý về dịch vụ (tối thiểu 5 ký tự)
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
              placeholder="Ví dụ: Shop tư vấn nhanh, giá dễ chọn, cày thuê xong gửi ảnh rõ ràng..."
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
            data-testid="submit-review-btn"
            className="inline-flex min-h-11 items-center rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
          >
            {isPending ? "Đang gửi..." : "Gửi nhận xét"}
          </button>
        </form>
      )}

      {successMsg && (
        <div
          role="status"
          data-testid="review-submit-success"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-500/10 p-3.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      {isAuthenticated && hasAlreadyReviewed && !successMsg && (
        <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-500/5 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-900 dark:text-white">
                Nhận xét của bạn
              </span>
              {eligibleOrderId && <VerifiedBuyerBadge />}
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
                : "Đang ẩn bởi quản trị viên"}
            </span>
          </div>
          {ownReview ? (
            <>
              <div
                className="flex items-center gap-0.5"
                aria-label={`${ownReview.rating} trên 5 sao`}
              >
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
              <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                {ownReview.comment}
              </p>
            </>
          ) : (
            <p className="text-slate-600 dark:text-slate-300">
              Bạn đã gửi nhận xét cho sản phẩm này.
            </p>
          )}
        </div>
      )}

      {displayedReviews.length === 0 ? (
        hasAlreadyReviewed || Boolean(ownReview) || Boolean(successMsg) ? null : (
          <p className="py-4 text-center text-sm text-slate-500">
            Chưa có nhận xét nào cho sản phẩm này. Hãy là người đầu tiên chia sẻ!
          </p>
        )
      ) : (
        <ul className="space-y-3">
          {displayedReviews.map((review) => (
            <li
              key={review.id}
              className="rounded-xl border border-slate-200 bg-[var(--bg-primary)]/80 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                    {review.reviewerLabel}
                  </span>
                  {review.isVerifiedBuyer ? (
                    <VerifiedBuyerBadge />
                  ) : (
                    <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      Nhận xét
                    </span>
                  )}
                  <div
                    className="flex items-center gap-0.5"
                    aria-label={`${review.rating} trên 5 sao`}
                  >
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
                  className="font-mono text-[11px] text-slate-500 tabular-nums"
                >
                  {formatReviewRelativeTime(review.created_at)}
                </time>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {review.comment}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

"use client";

import { CheckCircle2, MessageSquarePlus, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { submitReviewAction } from "@/app/(store)/store/[slug]/actions";
import { ACTIVATION_REVIEW_CHIPS } from "@/components/store/ReviewSection";

export interface QuickReviewProductOption {
  id: string;
  slug: string;
  name: string;
}

interface QuickShopReviewBoxProps {
  products: QuickReviewProductOption[];
}

export function QuickShopReviewBox({ products }: QuickShopReviewBoxProps) {
  const router = useRouter();
  const [selectedProductId, setSelectedProductId] = useState(
    products[0]?.id ?? ""
  );
  const [reviewerName, setReviewerName] = useState("");
  const [comment, setComment] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (products.length === 0) return null;

  const selectedProduct =
    products.find((p) => p.id === selectedProductId) ?? products[0];

  const handleAppendChip = (chip: string) => {
    setComment((prev) => {
      const trimmed = prev.trim();
      if (trimmed.includes(chip)) return prev;
      return trimmed ? `${trimmed}. ${chip}` : `${chip}. `;
    });
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedProduct) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    startTransition(async () => {
      const res = await submitReviewAction({
        productId: selectedProduct.id,
        productSlug: selectedProduct.slug,
        orderId: null,
        reviewerName: reviewerName.trim() || undefined,
        rating: 5,
        comment,
      });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      setSuccessMsg(res.message);
      setComment("");
      router.refresh();
    });
  };

  return (
    <div
      data-testid="proofs-quick-review-box"
      className="vault-card rounded-2xl bg-[var(--bg-secondary)] p-4 sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquarePlus
            className="h-4 w-4 text-[var(--accent-primary)]"
            aria-hidden="true"
          />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Gửi nhận xét nhanh về Shop (không cần mua trước)
          </h3>
        </div>
        <div
          data-testid="proofs-locked-5-star"
          className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 dark:border-amber-500/35 dark:bg-amber-500/15"
          aria-label="Mặc định 5 trên 5 sao"
        >
          <div className="flex items-center gap-0.5" aria-hidden="true">
            {[1, 2, 3, 4, 5].map((star) => (
              <Star
                key={star}
                className="h-3.5 w-3.5 fill-amber-400 text-amber-400"
              />
            ))}
          </div>
          <span className="font-mono text-[11px] font-bold text-amber-800 dark:text-amber-300">
            5/5 sao
          </span>
        </div>
      </div>

      {successMsg ? (
        <div
          role="status"
          data-testid="proofs-review-success"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-500/10 p-3.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{successMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-300"
          >
            Viết thêm
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="proofs-review-product"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Dịch vụ / sản phẩm muốn nhận xét
              </label>
              <select
                id="proofs-review-product"
                value={selectedProduct?.id ?? ""}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-2 text-xs font-medium text-slate-900 dark:border-[#2A3245] dark:text-white"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="proofs-review-name"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Tên hiển thị / Tên Roblox (tùy chọn)
              </label>
              <input
                id="proofs-review-name"
                type="text"
                maxLength={40}
                value={reviewerName}
                onChange={(e) => setReviewerName(e.target.value)}
                placeholder="VD: kiet_bf99 (để trống nếu đã đăng nhập)"
                className="min-h-10 w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-2 text-xs text-slate-900 placeholder:text-slate-500 dark:border-[#2A3245] dark:text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {ACTIVATION_REVIEW_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => handleAppendChip(chip)}
                className="rounded-lg border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:border-[var(--accent-primary)]/50 hover:text-slate-900 dark:border-[#2A3245] dark:text-slate-300"
              >
                + {chip}
              </button>
            ))}
          </div>

          <div>
            <label htmlFor="proofs-review-comment" className="sr-only">
              Nội dung nhận xét
            </label>
            <textarea
              id="proofs-review-comment"
              rows={2}
              required
              minLength={5}
              maxLength={1000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Nhập nhận xét của bạn (tối thiểu 5 ký tự)..."
              className="w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 dark:border-[#2A3245] dark:text-white"
            />
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              {errorMsg}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Nhận xét công khai cố định 5 sao · Cần hỗ trợ đơn hàng vui lòng nhắn Zalo 0338.847.237.
            </p>
            <button
              type="submit"
              disabled={isPending}
              data-testid="proofs-submit-review-btn"
              className="inline-flex min-h-10 items-center rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
            >
              {isPending ? "Đang gửi..." : "Gửi nhận xét 5 sao"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

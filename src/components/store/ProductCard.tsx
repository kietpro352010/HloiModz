import {
  ArrowUpRight,
  ClipboardCheck,
  Gift,
  KeyRound,
  Link2,
  Package,
  ShoppingBag,
  Star,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { SaveProductButton } from "@/components/store/SaveProductButton";
import type { ProductPublic } from "@/lib/supabase/types";

interface ProductCardProps {
  product: ProductPublic;
  categoryName?: string | null;
}

export function isSafeProductImageUrl(url: string | null): url is string {
  if (!url) return false;
  if (url.startsWith("/") && !url.startsWith("//")) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function ProductCard({ product, categoryName }: ProductCardProps) {
  const mode = product.product_mode ?? "paid_auto";
  const isFreeLink = mode === "free_link";
  const isFreeDirect = mode === "free_direct";
  const isFreeMode = isFreeLink || isFreeDirect;
  const isManualMode = mode === "paid_manual";

  const isAvailable =
    mode === "paid_auto"
      ? product.is_on_sale && product.available_keys >= 1
      : product.is_on_sale;

  const hasDiscount =
    !isFreeMode &&
    typeof product.original_price === "number" &&
    product.original_price > product.price;
  const discountPercent =
    hasDiscount && product.original_price
      ? Math.round(
          ((product.original_price - product.price) / product.original_price) * 100
        )
      : 0;
  const hasReviews = product.review_count > 0;
  const hasSales = !isFreeMode && product.sold_count > 0;

  const shortDescriptionFallback = isFreeLink
    ? "Nhận key miễn phí qua liên kết vượt link, không cần đăng nhập."
    : isFreeDirect
      ? "Nhận mã miễn phí trực tiếp ngay lập tức, không cần đăng nhập."
      : isManualMode
        ? "Sản phẩm duyệt thủ công, Admin kiểm tra và cấp mã sau khi thanh toán."
        : "License Key chính hãng, giao tự động ngay sau thanh toán.";

  const ctaLabel = isFreeLink
    ? "Vượt link"
    : isFreeDirect
      ? "Nhận mã"
      : "Chi tiết";

  return (
    <article className="group commercial-card-glow flex min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] hover:-translate-y-0.5">
      <Link
        href={`/store/${product.slug}`}
        className="relative block aspect-[16/10] w-full overflow-hidden border-b border-white/[0.06] bg-[var(--bg-primary)]"
      >
        {isSafeProductImageUrl(product.thumbnail_url) ? (
          <Image
            src={product.thumbnail_url}
            alt={product.name}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_top,rgba(139,92,246,0.16),transparent_68%)]">
            <Package className="h-10 w-10 text-[var(--accent-primary)]/75" aria-hidden="true" />
          </div>
        )}

        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          {product.badge_text && (
            <span className="rounded-md border border-[var(--accent-primary)]/35 bg-[var(--bg-primary)]/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-200">
              {product.badge_text}
            </span>
          )}
          {product.is_demo && (
            <span className="rounded-md border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-200">
              MẪU
            </span>
          )}
        </div>

        <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
          {hasDiscount && discountPercent > 0 && (
            <span className="rounded-md bg-rose-500 px-2 py-1 font-mono text-[11px] font-bold text-white tabular-nums">
              -{discountPercent}%
            </span>
          )}
          <SaveProductButton
            product={{
              id: product.id,
              slug: product.slug,
              name: product.name,
              price: product.price,
              product_mode: mode,
              badge_text: product.badge_text,
            }}
          />
        </div>
      </Link>

      <div className="flex flex-1 flex-col justify-between gap-4 p-4">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {categoryName ? (
              <span className="truncate text-[11px] font-medium text-zinc-400">
                {categoryName}
              </span>
            ) : (
              <span className="text-[11px] font-medium text-zinc-500">
                Sản phẩm số
              </span>
            )}

            {isFreeMode ? (
              <span
                className={
                  product.is_on_sale
                    ? "inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300"
                    : "inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300"
                }
              >
                {isFreeLink ? (
                  <Link2 className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Gift className="h-3 w-3" aria-hidden="true" />
                )}
                {!product.is_on_sale
                  ? "Tạm ngưng"
                  : isFreeLink
                    ? "Miễn phí · Vượt link"
                    : "Miễn phí · Nhận ngay"}
              </span>
            ) : isManualMode ? (
              <span
                className={
                  product.is_on_sale
                    ? "inline-flex items-center gap-1 rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-300"
                    : "inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300"
                }
              >
                <ClipboardCheck className="h-3 w-3" aria-hidden="true" />
                {product.is_on_sale ? "Duyệt tay" : "Tạm ngưng"}
              </span>
            ) : (
              <span
                className={
                  isAvailable
                    ? "inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300 tabular-nums"
                    : "inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300"
                }
              >
                <KeyRound className="h-3 w-3" aria-hidden="true" />
                {isAvailable ? `Còn ${product.available_keys} key` : "Hết hàng"}
              </span>
            )}
          </div>

          <h3 className="line-clamp-2 text-[15px] font-bold tracking-tight text-[var(--text-primary)]">
            <Link
              href={`/store/${product.slug}`}
              className="transition-colors hover:text-[var(--accent-primary)]"
            >
              {product.name}
            </Link>
          </h3>

          <p className="line-clamp-2 text-xs leading-relaxed text-zinc-400">
            {product.short_description || shortDescriptionFallback}
          </p>

          {(hasReviews || hasSales) && (
            <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px] text-zinc-400 tabular-nums">
              {hasReviews && (
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                  <span className="font-mono font-semibold text-zinc-200">
                    {Number(product.avg_rating).toFixed(1)}
                  </span>
                  <span className="text-zinc-400">({product.review_count})</span>
                </span>
              )}
              {hasSales && (
                <span className="inline-flex items-center gap-1 text-zinc-400">
                  <ShoppingBag className="h-3 w-3 text-zinc-400" aria-hidden="true" />
                  <span>Đã giao {product.sold_count}</span>
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-end justify-between gap-3 border-t border-white/[0.06] pt-3">
          <div className="min-w-0">
            {isFreeMode ? (
              <>
                <p className="font-mono text-base font-bold tracking-wide text-emerald-400">
                  MIỄN PHÍ
                </p>
                <p className="text-[11px] text-zinc-400">Không cần đăng nhập</p>
              </>
            ) : (
              <>
                <p className="font-mono text-lg font-bold text-[var(--text-primary)] tabular-nums">
                  {product.price.toLocaleString("vi-VN")} ₫
                </p>
                {hasDiscount && product.original_price && (
                  <p className="font-mono text-xs text-zinc-500 line-through tabular-nums">
                    {product.original_price.toLocaleString("vi-VN")} ₫
                  </p>
                )}
              </>
            )}
          </div>

          <Link
            href={`/store/${product.slug}`}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition hover:brightness-110 ${
              isFreeMode
                ? "bg-emerald-500 text-zinc-950"
                : "bg-[var(--accent-primary)] text-white"
            }`}
          >
            <span>{ctaLabel}</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}

import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Database as DatabaseIcon,
  Gift,
  KeyRound,
  Link2,
  ShieldCheck,
  ShoppingBag,
  Star,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { MarkdownContent } from "@/components/shared/MarkdownContent";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { FreeProductClaimBox } from "@/components/store/FreeProductClaimBox";
import { ProductCard, isSafeProductImageUrl } from "@/components/store/ProductCard";
import { ProductGallery } from "@/components/store/ProductGallery";
import { PurchaseModal } from "@/components/store/PurchaseModal";
import { ReviewSection, type PublicReviewItem } from "@/components/store/ReviewSection";
import {
  CopyProductLinkButton,
  SaveProductButton,
} from "@/components/store/SaveProductButton";
import { getOptionalAuthContextFast } from "@/lib/auth/optional-auth";
import { getProductDetailBySlug } from "@/lib/catalog/store-catalog";
import { tryCreateClient } from "@/lib/supabase/server";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const snapshot = await getProductDetailBySlug(slug);
  if (!snapshot.product) {
    return {
      title: "Chi tiết sản phẩm",
      description:
        "Thông tin License Key, tồn kho thực tế và đánh giá từ người mua.",
    };
  }

  const product = snapshot.product;
  const title = product.name;
  const description =
    product.short_description?.trim() ||
    `Mua ${product.name} — giao tự động 24/7 tại HLoi Mods.`;
  const ogImage = isSafeProductImageUrl(product.thumbnail_url)
    ? product.thumbnail_url
    : null;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      ...(ogImage ? { images: [ogImage] } : {}),
    },
  };
}

function parseGalleryUrls(raw: unknown, thumbnailUrl: string | null): string[] {
  const urls: string[] = [];
  if (isSafeProductImageUrl(thumbnailUrl)) {
    urls.push(thumbnailUrl);
  }
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (
        typeof item === "string" &&
        isSafeProductImageUrl(item) &&
        !urls.includes(item)
      ) {
        urls.push(item);
      }
    }
  }
  return urls;
}

async function ProductDetailContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await paramsPromise;

  const [snapshot, ctx] = await Promise.all([
    getProductDetailBySlug(slug),
    getOptionalAuthContextFast(),
  ]);

  if (!snapshot.configured) {
    return (
      <EmptyState
        icon={DatabaseIcon}
        title="Hệ thống đang bảo trì"
        description="Danh mục sản phẩm đang được cập nhật. Vui lòng quay lại sau ít phút."
        actionLabel="Quay lại cửa hàng"
        actionHref="/store"
      />
    );
  }

  if (snapshot.error) {
    return (
      <ErrorState
        title="Không tải được sản phẩm"
        message={snapshot.error}
      />
    );
  }

  if (!snapshot.product) {
    notFound();
  }

  const product = snapshot.product;
  const category = snapshot.category;
  const publicReviews: PublicReviewItem[] = snapshot.reviews;
  const productMode = product.product_mode ?? "paid_auto";
  const isFreeLink = productMode === "free_link";
  const isFreeDirect = productMode === "free_direct";
  const isFreeMode = isFreeLink || isFreeDirect;
  const isManualMode = productMode === "paid_manual";

  let eligibleOrderId: string | null = null;
  let hasAlreadyReviewed = false;

  if (ctx && !isFreeMode) {
    const authSupabase = await tryCreateClient();
    if (authSupabase) {
      const [ownReviewRes, ownOrderRes] = await Promise.all([
        authSupabase
          .from("reviews")
          .select("id")
          .eq("product_id", product.id)
          .eq("user_id", ctx.userId)
          .maybeSingle(),
        authSupabase
          .from("orders")
          .select("id")
          .eq("product_id", product.id)
          .eq("user_id", ctx.userId)
          .eq("status", "completed")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      hasAlreadyReviewed = Boolean(ownReviewRes.data);
      eligibleOrderId = ownOrderRes.data?.id ?? null;
    }
  }

  const gallery = parseGalleryUrls(product.gallery_urls, product.thumbnail_url);
  const isAvailable =
    productMode === "paid_auto"
      ? product.is_on_sale && product.available_keys >= 1
      : product.is_on_sale;
  const hasDiscount =
    !isFreeMode &&
    typeof product.original_price === "number" &&
    product.original_price > product.price;
  const balanceSufficient = ctx ? ctx.profile.balance >= product.price : false;
  const shortfallAmount = ctx
    ? Math.max(0, product.price - ctx.profile.balance)
    : 0;

  const productJsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.short_description || product.name,
    sku: product.slug,
    ...(gallery.length > 0 ? { image: gallery } : {}),
    ...(category ? { category: category.name } : {}),
    offers: {
      "@type": "Offer",
      priceCurrency: "VND",
      price: isFreeMode ? 0 : product.price,
      availability: isAvailable
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
    },
    ...(product.review_count > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Number(product.avg_rating),
            reviewCount: product.review_count,
          },
        }
      : {}),
  };

  return (
    <div className="space-y-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(productJsonLd).replace(/</g, "\\u003c"),
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/store"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-3 py-1.5 font-medium text-slate-200 transition-colors hover:border-white/25"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Cửa hàng</span>
          </Link>
          {category && (
            <>
              <span aria-hidden="true">/</span>
              <Link
                href={`/store?category=${encodeURIComponent(category.slug)}`}
                className="hover:text-white"
              >
                {category.name}
              </Link>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <SaveProductButton
            variant="pill"
            product={{
              id: product.id,
              slug: product.slug,
              name: product.name,
              price: product.price,
              product_mode: productMode,
              badge_text: product.badge_text,
            }}
          />
          <CopyProductLinkButton productName={product.name} />
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <ProductGallery
            productName={product.name}
            gallery={gallery}
            slug={product.slug}
          />
        </div>

        <div className="space-y-6 lg:col-span-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {product.badge_text && (
                <span className="rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-2.5 py-0.5 font-mono text-xs font-semibold uppercase text-purple-200">
                  {product.badge_text}
                </span>
              )}
              {product.is_demo && (
                <span className="rounded-lg border border-amber-400/30 bg-amber-500/15 px-2.5 py-0.5 font-mono text-xs font-semibold uppercase text-amber-200">
                  SAMPLE / DEMO
                </span>
              )}
              {isFreeMode ? (
                <span
                  className={
                    product.is_on_sale
                      ? "inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300"
                      : "inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-xs font-medium text-rose-300"
                  }
                >
                  {isFreeLink ? (
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Gift className="h-3.5 w-3.5" aria-hidden="true" />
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
                      ? "inline-flex items-center gap-1 rounded-full border border-sky-500/35 bg-sky-500/10 px-2.5 py-0.5 text-xs font-medium text-sky-300"
                      : "inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-xs font-medium text-rose-300"
                  }
                >
                  <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {product.is_on_sale
                    ? "Mở nhận đơn (Admin duyệt tay)"
                    : "Ngừng kinh doanh"}
                </span>
              ) : (
                <span
                  className={
                    isAvailable
                      ? "inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300 tabular-nums"
                      : "inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-xs font-medium text-rose-300"
                  }
                >
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  {isAvailable
                    ? `Còn hàng (${product.available_keys} key)`
                    : product.is_on_sale
                      ? "Tạm hết hàng"
                      : "Ngừng kinh doanh"}
                </span>
              )}
              {product.review_count > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-200 tabular-nums">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                  <span>{Number(product.avg_rating).toFixed(1)}</span>
                  <span className="text-slate-400">({product.review_count})</span>
                </span>
              )}
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
              {product.name}
            </h1>

            <p className="text-sm leading-relaxed text-slate-300">
              {product.short_description ||
                (isFreeMode
                  ? "Gói miễn phí công khai, không yêu cầu đăng nhập tài khoản."
                  : isManualMode
                    ? "Sản phẩm duyệt thủ công, Admin kiểm tra và bàn giao vào hóa đơn sau khi thanh toán bằng số dư ví."
                    : "License Key kỹ thuật số, bàn giao tự động ngay sau khi thanh toán bằng số dư ví.")}
            </p>
          </div>

          {isFreeMode ? (
            <div className="space-y-4 rounded-2xl border border-emerald-500/25 bg-[var(--bg-secondary)] p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-400">Chi phí truy cập</p>
                  <div className="mt-1 flex items-baseline gap-2.5">
                    <span className="font-mono text-2xl font-bold tracking-wide text-emerald-300">
                      MIỄN PHÍ
                    </span>
                    <span className="text-xs text-slate-400">
                      Không cần đăng nhập
                    </span>
                  </div>
                </div>
              </div>

              <FreeProductClaimBox
                productName={product.name}
                productMode={isFreeLink ? "free_link" : "free_direct"}
                isOnSale={product.is_on_sale}
                bypassUrl={product.bypass_url}
                freeDirectCode={product.free_direct_code}
                freeInstruction={product.free_instruction}
              />
            </div>
          ) : (
            <div className="space-y-4 rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-400">Giá bán</p>
                  <div className="mt-1 flex items-baseline gap-2.5">
                    <span className="font-mono text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                      {product.price.toLocaleString("vi-VN")} ₫
                    </span>
                    {hasDiscount && product.original_price && (
                      <span className="font-mono text-sm text-slate-500 line-through tabular-nums">
                        {product.original_price.toLocaleString("vi-VN")} ₫
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-right">
                  <p className="text-xs text-slate-400">Đã giao</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-slate-200 tabular-nums">
                    {product.sold_count} lượt
                  </p>
                </div>
              </div>

              {ctx && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3.5 py-2.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-300">
                    <Wallet className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                    Số dư ví hiện tại:
                  </span>
                  <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                    {ctx.profile.balance.toLocaleString("vi-VN")} ₫
                  </span>
                </div>
              )}

              <div data-testid="purchase-cta" className="space-y-2.5">
                {!isAvailable ? (
                  <button
                    type="button"
                    disabled
                    className="flex min-h-11 w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-semibold text-slate-400"
                  >
                    <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {product.is_on_sale && !isManualMode
                        ? "Tạm hết hàng"
                        : "Ngừng kinh doanh"}
                    </span>
                  </button>
                ) : !ctx ? (
                  <Link
                    href={`/login?next=${encodeURIComponent(`/store/${product.slug}`)}`}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
                  >
                    <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                    <span>Đăng nhập để mua</span>
                  </Link>
                ) : (
                  <>
                    <PurchaseModal
                      productId={product.id}
                      productName={product.name}
                      productSlug={product.slug}
                      unitPrice={product.price}
                      availableKeys={product.available_keys}
                      currentBalance={ctx.profile.balance}
                      productMode={isManualMode ? "paid_manual" : "paid_auto"}
                    />
                    {!balanceSufficient && (
                      <Link
                        href={`/deposit?amount=${shortfallAmount}`}
                        className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-4 py-2 text-xs font-semibold text-purple-200 transition-colors hover:bg-[var(--accent-primary)]/25"
                      >
                        <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          Số dư chưa đủ — Nạp thêm{" "}
                          {shortfallAmount.toLocaleString("vi-VN")} ₫
                        </span>
                      </Link>
                    )}
                  </>
                )}
              </div>

              <ul className="space-y-1.5 border-t border-white/10 pt-3 text-xs text-slate-400">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                  <span>
                    {isManualMode
                      ? "Đơn hàng ở trạng thái Chờ Admin duyệt sau khi trừ ví, cấp mã trực tiếp vào hóa đơn."
                      : "Giao key tự động ngay vào hóa đơn sau khi thanh toán."}
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>
                    {isManualMode
                      ? "Hoàn tiền 100% về ví nếu hết suất hoặc không thể xử lý đơn."
                      : "Hỗ trợ hoàn tiền vào ví nếu key lỗi kỹ thuật theo chính sách."}
                  </span>
                </li>
              </ul>
            </div>
          )}
        </div>
      </div>

      <section
        aria-labelledby="product-description-heading"
        className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5 sm:p-6"
      >
        <h2
          id="product-description-heading"
          className="mb-4 border-b border-white/10 pb-3 text-lg font-bold text-[var(--text-primary)]"
        >
          Mô tả &amp; Hướng dẫn sử dụng
        </h2>
        <MarkdownContent
          content={
            product.description ||
            "Chưa có mô tả chi tiết cho sản phẩm này."
          }
        />
      </section>

      {isFreeMode ? (
        <section
          aria-labelledby="reviews-heading"
          className="space-y-4 rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <h2
                id="reviews-heading"
                className="text-lg font-bold text-[var(--text-primary)]"
              >
                Đánh giá công khai
              </h2>
              <p className="text-xs text-slate-400">
                Chức năng gửi đánh giá chỉ dành cho các đơn hàng có thanh toán.
              </p>
            </div>

            {publicReviews.length > 0 && (
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3.5 py-2">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden="true" />
                <span className="font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
                  {(
                    publicReviews.reduce((sum, r) => sum + r.rating, 0) /
                    publicReviews.length
                  ).toFixed(1)}
                </span>
                <span className="text-xs text-slate-400 tabular-nums">
                  ({publicReviews.length} đánh giá)
                </span>
              </div>
            )}
          </div>

          {publicReviews.length === 0 ? (
            <p className="py-2 text-xs text-slate-400">
              Gói miễn phí không yêu cầu đăng nhập hoặc tạo đơn hàng nên chưa có đánh giá hiển thị.
            </p>
          ) : (
            <ul className="space-y-3">
              {publicReviews.map((review) => (
                <li
                  key={review.id}
                  className="rounded-xl border border-white/10 bg-[var(--bg-primary)]/80 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        {review.reviewerLabel}
                      </span>
                      <div className="flex items-center gap-0.5" aria-label={`${review.rating} trên 5 sao`}>
                        {Array.from({ length: 5 }, (_, idx) => (
                          <Star
                            key={idx}
                            className={`h-3.5 w-3.5 ${
                              idx < review.rating
                                ? "fill-amber-400 text-amber-400"
                                : "text-slate-700"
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
                      {new Intl.DateTimeFormat("vi-VN", {
                        dateStyle: "medium",
                        timeZone: "Asia/Ho_Chi_Minh",
                      }).format(new Date(review.created_at))}
                    </time>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">
                    {review.comment}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <ReviewSection
          productId={product.id}
          productSlug={product.slug}
          reviews={publicReviews}
          eligibleOrderId={eligibleOrderId}
          hasAlreadyReviewed={hasAlreadyReviewed}
          isAuthenticated={Boolean(ctx)}
        />
      )}

      {snapshot.relatedProducts.length > 0 && (
        <section
          aria-labelledby="related-products-heading"
          className="space-y-4 border-t border-white/10 pt-8"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2
                id="related-products-heading"
                className="text-lg font-bold text-[var(--text-primary)]"
              >
                Sản phẩm gợi ý khác
              </h2>
              <p className="text-xs text-slate-400">
                Các gói liên quan cùng danh mục hoặc được quan tâm nhiều.
              </p>
            </div>
            <Link
              href={
                category
                  ? `/store?category=${encodeURIComponent(category.slug)}`
                  : "/store"
              }
              className="text-xs font-medium text-[var(--accent-primary)] hover:underline"
            >
              Xem thêm
            </Link>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {snapshot.relatedProducts.map((related) => (
              <ProductCard
                key={related.id}
                product={related}
                categoryName={category?.name ?? null}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Suspense fallback={<PageSectionSkeleton />}>
        <ProductDetailContent paramsPromise={params} />
      </Suspense>
    </div>
  );
}

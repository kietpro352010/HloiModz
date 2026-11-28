import { createClient } from "@supabase/supabase-js";
import {
  ArrowLeft,
  CheckCircle2,
  Database as DatabaseIcon,
  KeyRound,
  Package,
  ShieldCheck,
  ShoppingBag,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { MarkdownContent } from "@/components/shared/MarkdownContent";
import { isSafeProductImageUrl } from "@/components/store/ProductCard";
import { PurchaseModal } from "@/components/store/PurchaseModal";
import { ReviewSection, type PublicReviewItem } from "@/components/store/ReviewSection";
import { getAuthContext } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";

export const metadata: Metadata = {
  title: "Chi tiết sản phẩm",
  description: "Thông tin License Key, tồn kho thực tế và đánh giá từ người mua.",
};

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

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return (
      <EmptyState
        icon={DatabaseIcon}
        title="Chưa cấu hình cơ sở dữ liệu"
        description="Không thể tải chi tiết sản phẩm vì chưa cấu hình biến môi trường Supabase."
        actionLabel="Quay lại cửa hàng"
        actionHref="/store"
      />
    );
  }

  const publicSupabase = createClient<Database>(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: product, error: productError } = await publicSupabase
    .from("products_public")
    .select("*")
    .eq("slug", slug)
    .eq("is_visible", true)
    .maybeSingle();

  if (productError) {
    return (
      <ErrorState
        title="Không tải được sản phẩm"
        message="Đã xảy ra lỗi khi truy vấn thông tin sản phẩm."
      />
    );
  }

  if (!product) {
    notFound();
  }

  const [categoryRes, reviewsRes, ctx] = await Promise.all([
    product.category_id
      ? publicSupabase
          .from("categories")
          .select("name, slug")
          .eq("id", product.category_id)
          .eq("is_visible", true)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    publicSupabase
      .from("reviews")
      .select("id, rating, comment, created_at, user_id")
      .eq("product_id", product.id)
      .eq("is_visible", true)
      .order("created_at", { ascending: false })
      .limit(20),
    getAuthContext(),
  ]);

  const publicReviews: PublicReviewItem[] = (reviewsRes.data ?? []).map((r) => ({
    id: r.id,
    rating: r.rating,
    comment: r.comment,
    created_at: r.created_at,
    reviewerLabel: `Thành viên #${r.user_id.slice(0, 6).toUpperCase()}`,
  }));

  let eligibleOrderId: string | null = null;
  let hasAlreadyReviewed = false;

  if (ctx) {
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
  const isAvailable = product.is_on_sale && product.available_keys >= 1;
  const hasDiscount =
    typeof product.original_price === "number" &&
    product.original_price > product.price;
  const balanceSufficient = ctx ? ctx.profile.balance >= product.price : false;

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
        <Link
          href="/store"
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-3 py-1.5 font-medium text-slate-200 transition-colors hover:border-white/25"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Cửa hàng</span>
        </Link>
        {categoryRes.data && (
          <>
            <span aria-hidden="true">/</span>
            <Link
              href={`/store?category=${encodeURIComponent(categoryRes.data.slug)}`}
              className="hover:text-white"
            >
              {categoryRes.data.name}
            </Link>
          </>
        )}
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-6">
          <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-white/10 bg-[var(--bg-secondary)]">
            {gallery[0] ? (
              <Image
                src={gallery[0]}
                alt={product.name}
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[radial-gradient(circle_at_top,rgba(168,85,247,0.22),transparent_65%),radial-gradient(circle_at_bottom_right,rgba(59,130,246,0.16),transparent_60%)]">
                <Package
                  className="h-14 w-14 text-[var(--accent-primary)]/80"
                  aria-hidden="true"
                />
                <span className="text-xs text-slate-400">
                  Chưa có ảnh xem trước
                </span>
              </div>
            )}
          </div>

          {gallery.length > 1 && (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {gallery.slice(1).map((imgUrl, index) => (
                <div
                  key={imgUrl}
                  className="relative aspect-[16/10] overflow-hidden rounded-xl border border-white/10 bg-[var(--bg-secondary)]"
                >
                  <Image
                    src={imgUrl}
                    alt={`${product.name} ảnh ${index + 2}`}
                    fill
                    sizes="(max-width: 640px) 33vw, 150px"
                    className="object-cover"
                  />
                </div>
              ))}
            </div>
          )}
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
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
              {product.name}
            </h1>

            <p className="text-sm leading-relaxed text-slate-300">
              {product.short_description ||
                "License Key kỹ thuật số, bàn giao tự động ngay sau khi thanh toán bằng số dư ví."}
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5 space-y-4">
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
                  <span>{product.is_on_sale ? "Tạm hết hàng" : "Ngừng kinh doanh"}</span>
                </button>
              ) : !ctx ? (
                <Link
                  href={`/login?next=${encodeURIComponent(`/store/${product.slug}`)}`}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-95"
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
                  />
                  {!balanceSufficient && (
                    <Link
                      href="/deposit"
                      className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-4 py-2 text-xs font-semibold text-purple-200 transition-colors hover:bg-[var(--accent-primary)]/25"
                    >
                      <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Số dư chưa đủ — Nạp ví ZaloPay</span>
                    </Link>
                  )}
                </>
              )}
            </div>

            <ul className="space-y-1.5 border-t border-white/10 pt-3 text-xs text-slate-400">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                <span>Giao key tự động ngay vào hóa đơn sau khi thanh toán.</span>
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                <span>Hỗ trợ hoàn tiền vào ví nếu key lỗi kỹ thuật theo chính sách.</span>
              </li>
            </ul>
          </div>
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

      <ReviewSection
        productId={product.id}
        productSlug={product.slug}
        reviews={publicReviews}
        eligibleOrderId={eligibleOrderId}
        hasAlreadyReviewed={hasAlreadyReviewed}
        isAuthenticated={Boolean(ctx)}
      />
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
      <Suspense
        fallback={
          <div className="space-y-6">
            <div className="h-96 animate-pulse rounded-2xl border border-white/10 bg-[var(--bg-secondary)]" />
            <div className="h-48 animate-pulse rounded-2xl border border-white/10 bg-[var(--bg-secondary)]" />
          </div>
        }
      >
        <ProductDetailContent paramsPromise={params} />
      </Suspense>
    </div>
  );
}

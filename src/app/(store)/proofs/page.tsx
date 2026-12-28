import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Crown,
  ShieldCheck,
  Star,
  Store,
  Trophy,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BreadcrumbNav } from "@/components/shared/BreadcrumbNav";
import { VerifiedBuyerBadge } from "@/components/shared/VerifiedBuyerBadge";
import {
  QuickShopReviewBox,
  type QuickReviewProductOption,
} from "@/components/store/QuickShopReviewBox";
import { RecentDeliveredFeed } from "@/components/store/RecentDeliveredFeed";
import {
  getCachedRecentAnonymizedSales,
  getHomeCatalogSnapshot,
} from "@/lib/catalog/store-catalog";
import {
  buildPublicSubpageMetadata,
  getSiteBaseUrl,
} from "@/lib/seo/site-url";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { formatReviewRelativeTime } from "@/lib/store/reviews-fallback";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings();
  const baseUrl = getSiteBaseUrl();
  return buildPublicSubpageMetadata({
    baseUrl,
    storeName: settings.store_name,
    ogImageUrl: settings.og_image_url,
    title: "Bằng Chứng Giao Dịch, Top Thành Viên & Cảnh Báo Giả Mạo",
    description:
      "Theo dõi trực tiếp các đơn hàng hoàn tất, đánh giá từ khách đã mua, Top thành viên nổi bật và hướng dẫn nhận diện shop bẫy giá ảo tại Shop ZeroxHL.",
    pathname: "/proofs",
  });
}

export default async function ProofsAndTrustPage() {
  const [settings, homeSnapshot, recentSales] = await Promise.all([
    getSiteSettings(),
    getHomeCatalogSnapshot(),
    getCachedRecentAnonymizedSales(18),
  ]);
  const baseUrl = getSiteBaseUrl();
  const topUsers =
    homeSnapshot.configured && !homeSnapshot.error ? homeSnapshot.topUsers : [];
  const recentReviews =
    homeSnapshot.configured && !homeSnapshot.error
      ? homeSnapshot.recentReviews
      : [];
  const reviewableProducts: QuickReviewProductOption[] =
    homeSnapshot.configured && !homeSnapshot.error
      ? Array.from(
          new Map(
            [
              ...homeSnapshot.featuredProducts,
              ...homeSnapshot.trendingProducts,
              ...homeSnapshot.newestProducts,
            ].map((p) => [p.id, { id: p.id, slug: p.slug, name: p.name }])
          ).values()
        )
      : [];

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-3 py-4 sm:space-y-7 sm:px-6 sm:py-7">
      <BreadcrumbNav
        baseUrl={baseUrl}
        items={[
          { label: "Trang chủ", href: "/" },
          { label: "Bằng chứng & Uy tín" },
        ]}
        includeJsonLd
      />

      {/* Hero Header */}
      <header className="vault-card relative overflow-hidden rounded-2xl bg-[var(--bg-secondary)] p-4 sm:p-6">
        <span
          aria-hidden="true"
          className="home-shimmer-line pointer-events-none absolute inset-x-0 top-0 h-[3px]"
        />
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Minh bạch 100% · Dữ liệu giao dịch thật</span>
            </p>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              Bằng Chứng Giao Hàng &amp; Bảng Xếp Hạng Uy Tín
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-slate-300 sm:text-sm">
              Tổng hợp đơn vừa hoàn tất, đánh giá từ tài khoản đã mua thật tại{" "}
              <strong>{settings.store_name}</strong> và cẩm nang tránh bẫy lừa đảo giá ảo.
            </p>
          </div>

          <Link
            href="/store"
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-4 text-xs font-bold text-white shadow-sm transition hover:brightness-110"
          >
            <Store className="h-4 w-4" aria-hidden="true" />
            <span>Mở Cửa hàng</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </header>

      {/* 4-Metric Trust Strip */}
      <dl
        data-testid="proofs-trust-metrics"
        className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3"
      >
        <div className="vault-card rounded-xl bg-[var(--bg-secondary)] p-3.5">
          <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Danh mục Blox Fruits
          </dt>
          <dd className="mt-1 font-mono text-lg font-extrabold text-[var(--accent-primary)] tabular-nums dark:text-sky-300">
            185 gói
          </dd>
        </div>
        <div className="vault-card rounded-xl bg-[var(--bg-secondary)] p-3.5">
          <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Gift / Robux 120h
          </dt>
          <dd className="mt-1 font-mono text-lg font-extrabold text-emerald-700 dark:text-emerald-300">
            0% hỏi MK
          </dd>
        </div>
        <div className="vault-card rounded-xl bg-[var(--bg-secondary)] p-3.5">
          <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Random Acc 24/7
          </dt>
          <dd className="mt-1 font-mono text-lg font-extrabold text-amber-700 dark:text-amber-300">
            Giao &lt; 1s
          </dd>
        </div>
        <div className="vault-card rounded-xl bg-[var(--bg-secondary)] p-3.5">
          <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Giờ hỗ trợ trực tiếp
          </dt>
          <dd className="mt-1 font-mono text-lg font-extrabold text-slate-900 tabular-nums dark:text-white">
            {settings.support.working_hours_start}–{settings.support.working_hours_end}
          </dd>
        </div>
      </dl>

      {/* Anti-Scam Safety Comparison Box */}
      <section
        aria-labelledby="anti-scam-heading"
        data-testid="proofs-anti-scam-box"
        className="rounded-2xl border border-amber-300/90 bg-amber-50/75 p-4 dark:border-amber-500/35 dark:bg-amber-500/10 sm:p-5"
      >
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-300 bg-white text-amber-600 dark:border-amber-500/40 dark:bg-[#161B26] dark:text-amber-300">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 space-y-2">
            <h2
              id="anti-scam-heading"
              className="text-sm font-bold text-slate-900 dark:text-white sm:text-base"
            >
              Cảnh báo nhận diện Shop bẫy giá ảo &amp; bảo vệ tài khoản Roblox
            </h2>
            <div className="grid gap-2 text-xs text-slate-700 dark:text-slate-200 sm:grid-cols-3">
              <div className="rounded-xl border border-amber-200 bg-white/90 p-3 dark:border-amber-500/25 dark:bg-[#111622]">
                <p className="font-bold text-rose-700 dark:text-rose-300">
                  1. Tránh bẫy giá phi thực tế
                </p>
                <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                  Không có shop thật nào bán 50K = 10.000 Robux hay Perm Dragon 90K. Đó là chiêu câu nạp thẻ hoặc chiếm đoạt nick.
                </p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-white/90 p-3 dark:border-amber-500/25 dark:bg-[#111622]">
                <p className="font-bold text-emerald-700 dark:text-emerald-300">
                  2. Mua Robux / Gift không cần MK
                </p>
                <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                  Tại {settings.store_name}, Robux 120h, Gamepass, Trái Perm và Trái Rương chỉ cần Username — tuyệt đối không đòi mật khẩu hay tắt 2FA.
                </p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-white/90 p-3 dark:border-amber-500/25 dark:bg-[#111622]">
                <p className="font-bold text-[#1447E6] dark:text-sky-300">
                  3. Kênh hỗ trợ chính chủ duy nhất
                </p>
                <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                  Zalo hỗ trợ <strong>0338.847.237</strong> &amp; TikTok{" "}
                  <strong>@zeroxhl</strong>. Mọi ảnh bàn giao đều lưu trực tiếp tại mục Đơn hàng trên web.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live Delivered Feed (reusing upgraded interactive LiveFeed) */}
      <div className="-mx-3 sm:-mx-6">
        <RecentDeliveredFeed
          sales={recentSales}
          referenceNowMs={homeSnapshot.snapshotAtMs}
          showProofsLink={false}
        />
      </div>

      {/* Top Users Leaderboard */}
      {topUsers.length > 0 && (
        <section
          aria-labelledby="proofs-top-users-heading"
          className="vault-card rounded-2xl bg-[var(--bg-secondary)] p-4 sm:p-6"
        >
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
                <Trophy className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                <span>Thành viên tin tưởng nhất</span>
              </p>
              <h2
                id="proofs-top-users-heading"
                className="mt-0.5 text-base font-bold text-slate-900 dark:text-white sm:text-xl"
              >
                Top Khách Hàng Hoàn Tất Đơn
              </h2>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Cập nhật tự động từ đơn đã giao
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {topUsers.map((entry) => (
              <article
                key={`${entry.rank_position}-${entry.username}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/85 bg-slate-50/70 p-3.5 dark:border-[#272D3D] dark:bg-[#0D1321]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border font-mono text-sm font-bold tabular-nums ${
                      entry.rank_position === 1
                        ? "border-amber-300 bg-amber-50 text-amber-700"
                        : "border-blue-200 bg-blue-50 text-[var(--accent-primary)]"
                    }`}
                  >
                    {entry.rank_position === 1 ? (
                      <Crown className="h-4 w-4 text-amber-500" aria-hidden="true" />
                    ) : (
                      `#${entry.rank_position}`
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-mono text-sm font-bold text-slate-900 dark:text-white">
                      @{entry.username}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      {entry.completed_orders} đơn · {entry.total_items} SP
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300">
                  {entry.tier_label}
                </span>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Verified & Public Reviews + Quick 5-Star Review Box */}
      {(recentReviews.length > 0 || reviewableProducts.length > 0) && (
        <section
          aria-labelledby="proofs-reviews-heading"
          className="space-y-4"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Đánh giá thực tế</span>
              </p>
              <h2
                id="proofs-reviews-heading"
                className="mt-0.5 text-base font-bold text-slate-900 dark:text-white sm:text-xl"
              >
                Phản hồi &amp; Nhận xét từ khách hàng
              </h2>
            </div>
            <VerifiedBuyerBadge />
          </div>

          <QuickShopReviewBox products={reviewableProducts} />

          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {recentReviews.map((review) => (
              <article
                key={review.id}
                className="vault-card flex flex-col justify-between gap-3.5 rounded-2xl bg-[var(--bg-secondary)] p-4 sm:p-5"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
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
                    <time
                      dateTime={review.created_at}
                      className="font-mono text-[11px] text-slate-500 tabular-nums"
                    >
                      {formatReviewRelativeTime(
                        review.created_at,
                        homeSnapshot.snapshotAtMs
                      )}
                    </time>
                  </div>

                  <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                    {review.comment}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs dark:border-[#272D3D] dark:bg-[#0D1321]">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {review.reviewerLabel}
                    </span>
                    {review.isVerifiedBuyer ? (
                      <VerifiedBuyerBadge />
                    ) : (
                      <span className="inline-flex shrink-0 items-center rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        Nhận xét
                      </span>
                    )}
                  </div>
                  <Link
                    href={`/store/${encodeURIComponent(review.product_slug)}`}
                    prefetch={false}
                    className="truncate font-semibold text-[var(--accent-primary)] hover:underline"
                  >
                    {review.product_name}
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

import {
  ArrowRight,
  Clock,
  Crown,
  Flame,
  Gamepad2,
  Gift,
  KeyRound,
  QrCode,
  Radar,
  ShieldCheck,
  Star,
  Store,
  Swords,
  Trophy,
  Wallet,
  Wrench,
} from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { type ReactNode } from "react";
import { SpotlightSurface } from "@/components/motion/MotionPrimitives";
import { ErrorState } from "@/components/shared/ErrorState";
import { VerifiedBuyerBadge } from "@/components/shared/VerifiedBuyerBadge";
import { CommercialFaqSection } from "@/components/store/CommercialFaqSection";
import { GameSafetyHandbook } from "@/components/store/GameSafetyHandbook";
import { HeroLivePreview } from "@/components/store/HeroLivePreview";
import { HeroShowcase } from "@/components/store/HeroShowcase";
import {
  HomeLoopMarquee,
  HomeScrollProgressBar,
  HomeScrollReveal,
} from "@/components/store/HomeMotionEffects";
import { ProductCard } from "@/components/store/ProductCard";
import {
  QuickShopReviewBox,
  type QuickReviewProductOption,
} from "@/components/store/QuickShopReviewBox";
import { RecentDeliveredFeed } from "@/components/store/RecentDeliveredFeed";
import { getHomeCatalogSnapshot } from "@/lib/catalog/store-catalog";
import {
  buildAbsoluteUrlForBase,
  buildPublicSubpageMetadata,
  getSiteBaseUrl,
  serializeJsonLd,
} from "@/lib/seo/site-url";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { formatReviewRelativeTime } from "@/lib/store/reviews-fallback";
import { canOptimizeNextImageSrc } from "@/lib/utils/product-media";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";
import {
  countActiveCharacterSlots,
  type StorefrontContent,
} from "@/lib/validation/settings";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings();
  const baseUrl = getSiteBaseUrl();
  const titleDefault = `${settings.store_name} — ${settings.store_tagline}`;
  const baseMeta = buildPublicSubpageMetadata({
    baseUrl,
    storeName: settings.store_name,
    ogImageUrl: settings.og_image_url,
    title: titleDefault,
    description: settings.store_tagline,
    pathname: "/",
  });
  return {
    ...baseMeta,
    title: {
      absolute: titleDefault,
    },
    alternates: {
      ...baseMeta.alternates,
      types: {
        "text/plain": "/llms.txt",
      },
    },
  };
}

async function HomeCatalogSections({
  showCatalog,
  showRecentReviews,
  content,
  prefetchedSnapshot,
}: {
  showCatalog: boolean;
  showRecentReviews: boolean;
  content: StorefrontContent;
  prefetchedSnapshot?: Awaited<ReturnType<typeof getHomeCatalogSnapshot>>;
}) {
  const data = prefetchedSnapshot ?? (await getHomeCatalogSnapshot());
  const showcasePool =
    data.configured && !data.error
      ? Array.from(
          new Map(
            [...data.featuredProducts, ...data.newestProducts].map((p) => [
              p.id,
              p,
            ])
          ).values()
        )
      : [];
  const trendingProducts =
    data.configured && !data.error
      ? (data.trendingProducts.length > 0
          ? data.trendingProducts
          : showcasePool
        ).slice(0, 6)
      : [];
  const categoryNameMap = new Map(
    data.categories.map((cat) => [cat.id, cat.name])
  );
  const topUsers = data.configured && !data.error ? data.topUsers : [];
  const recentSales = data.configured && !data.error ? data.recentSales : [];
  const recentReviews = data.configured && !data.error ? data.recentReviews : [];
  const reviewableProducts: QuickReviewProductOption[] =
    data.configured && !data.error
      ? Array.from(
          new Map(
            [
              ...trendingProducts,
              ...data.featuredProducts,
              ...data.newestProducts,
            ].map((p) => [p.id, { id: p.id, slug: p.slug, name: p.name }])
          ).values()
        )
      : [];

  let catalogSection: ReactNode = null;
  if (showCatalog) {
    if (!data.configured) {
      catalogSection = (
        <section
          aria-labelledby="catalog-empty-heading"
          className="mx-auto max-w-7xl px-3 py-4 sm:px-6 sm:py-10"
        >
          <div className="vault-card flex flex-col items-start justify-between gap-3 rounded-2xl border border-slate-200/90 bg-[var(--bg-secondary)] p-4 sm:flex-row sm:items-center sm:gap-4 sm:p-8">
            <div className="flex items-start gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-50">
                <Store className="h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
              </span>
              <div>
                <h2
                  id="catalog-empty-heading"
                  className="text-lg font-bold tracking-tight text-slate-900"
                >
                  Danh mục sản phẩm đang được cập nhật
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 sm:text-sm">
                  Shop đang cập nhật thêm sản phẩm mới. Bạn quay lại sau hoặc nhắn hỗ trợ nếu cần hỏi thêm nhé.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/store"
                className="group/cta inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-4 text-xs font-semibold text-white shadow-sm transition hover:opacity-95"
              >
                <span>Xem cửa hàng</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover/cta:translate-x-0.5" aria-hidden="true" />
              </Link>
              <Link
                href="/support"
                className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-700 transition-colors hover:border-[var(--accent-primary)]/40 hover:text-[var(--accent-primary)]"
              >
                Trung tâm hỗ trợ
              </Link>
            </div>
          </div>
        </section>
      );
    } else if (data.error) {
      catalogSection = (
        <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
          <ErrorState
            title="Không tải được sản phẩm"
            message={data.error}
            showHomeLink={false}
          />
        </section>
      );
    } else if (trendingProducts.length === 0) {
      if (data.totalProductsCount === 0) {
        catalogSection = (
          <section
            aria-labelledby="featured-products-heading"
            className="mx-auto max-w-7xl px-4 py-6 sm:px-6"
          >
            <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xs sm:flex-row sm:items-center">
              <div className="min-w-0">
                <h2
                  id="featured-products-heading"
                  className="text-sm font-semibold text-slate-900 sm:text-base"
                >
                  Cửa hàng đang cập nhật thêm sản phẩm
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Nhắn hỗ trợ nếu bạn cần hỏi thêm hoặc đặt gói riêng.
                </p>
              </div>
              <Link
                href="/support"
                className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-4 text-xs font-semibold text-white transition hover:opacity-95"
              >
                <span>Liên hệ hỗ trợ</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </section>
        );
      }
    }
  }

  return (
    <>
      {trendingProducts.length > 0 && (() => {
        const totalTrendingSold = trendingProducts.reduce(
          (sum, item) => sum + (Number(item.sold_count) || 0),
          0
        );
        return (
          <HomeScrollReveal>
            <section
              aria-labelledby="trending-products-heading"
              data-testid="home-trending-section"
              className="mx-auto max-w-7xl px-3 py-5 sm:px-6 sm:py-8"
            >
              <div className="space-y-3.5 sm:space-y-5">
                <div className="relative flex flex-wrap items-end justify-between gap-3 border-b border-slate-200/85 pb-3 dark:border-[#243047] sm:pb-3.5">
                  <span
                    aria-hidden="true"
                    className="home-shimmer-line pointer-events-none absolute right-0 bottom-0 left-0 hidden h-[2px] opacity-70 sm:block"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2
                        id="trending-products-heading"
                        className="text-base font-bold tracking-tight text-slate-900 sm:text-2xl"
                      >
                        Sản phẩm thịnh hành
                      </h2>
                      <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
                        <Flame
                          className="h-3 w-3 text-[var(--accent-primary)]"
                          aria-hidden="true"
                        />
                        <span>CHỌN NHIỀU</span>
                      </span>
                      {totalTrendingSold > 0 && (
                        <span className="hidden font-mono text-[11px] font-medium text-slate-500 tabular-nums sm:inline">
                          · {totalTrendingSold.toLocaleString("vi-VN")}+ lượt giao
                        </span>
                      )}
                    </div>
                    <p className="hidden text-xs text-slate-500 sm:block">
                      Các gói Blox Fruits được đặt nhiều gần đây.
                    </p>
                  </div>

                  <Link
                    href="/store?sort=best_selling"
                    className="group/link inline-flex h-8.5 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3.5 text-[11.5px] font-semibold text-white transition hover:brightness-110 sm:h-9 sm:px-4 sm:text-xs"
                  >
                    <span>Xem tất cả</span>
                    <ArrowRight
                      className="h-3.5 w-3.5 transition-transform duration-200 group-hover/link:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </Link>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-3 lg:gap-5">
                  {trendingProducts.map((product, idx) => {
                    const rankPillCls =
                      idx === 0
                        ? "home-rank-sheen bg-[#1447E6] text-white"
                        : idx < 3
                          ? "bg-slate-800 text-white dark:bg-[#242C40]"
                          : "bg-slate-200 text-slate-700 dark:bg-[#242C40] dark:text-slate-200";

                    return (
                      <div key={`trending-${product.id}`} className="home-card-lift relative flex flex-col">
                        {idx < 3 && (
                          <span className="pointer-events-none absolute top-2 right-2 z-20 sm:top-3 sm:right-3">
                            <span
                              data-testid={`hot-rank-badge-${idx + 1}`}
                              className={`inline-flex items-center rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold shadow-xs ${rankPillCls}`}
                            >
                              #{idx + 1}
                            </span>
                          </span>
                        )}
                        <div className="flex-1">
                          <ProductCard
                            product={product}
                            categoryName={
                              product.category_id
                                ? (categoryNameMap.get(product.category_id) ?? null)
                                : null
                            }
                            referenceNowMs={data.snapshotAtMs}
                            priority={idx < 2}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                {data.totalProductsCount > trendingProducts.length && (
                  <div className="flex justify-center pt-1">
                    <Link
                      href="/store"
                      className="group/all inline-flex h-10 items-center gap-1.5 rounded-full border border-slate-200 bg-[var(--bg-secondary)] px-5 text-xs font-semibold text-slate-800 shadow-2xs transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] dark:border-[#272D3D]"
                    >
                      <span>
                        Xem toàn bộ {data.totalProductsCount} sản phẩm tại Cửa hàng
                      </span>
                      <ArrowRight
                        className="h-3.5 w-3.5 transition-transform duration-200 group-hover/all:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </Link>
                  </div>
                )}
              </div>
            </section>
          </HomeScrollReveal>
        );
      })()}

      {catalogSection && <HomeScrollReveal>{catalogSection}</HomeScrollReveal>}

      {recentSales.length > 0 && (
        <HomeScrollReveal delay={0.03}>
          <RecentDeliveredFeed
            sales={recentSales}
            referenceNowMs={data.snapshotAtMs}
          />
        </HomeScrollReveal>
      )}

      {topUsers.length > 0 && (
        <HomeScrollReveal delay={0.05}>
          <section
            aria-labelledby="top-users-heading"
            data-testid="home-top-users-section"
            className="mx-auto max-w-7xl px-4 py-8 sm:px-6"
          >
          <div className="vault-card rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-7">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
                  <Trophy className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                  <span>Bảng xếp hạng thành viên</span>
                </p>
                <h2
                  id="top-users-heading"
                  className="mt-0.5 text-base font-bold tracking-tight text-slate-900 sm:mt-1 sm:text-2xl"
                >
                  Top User Nổi Bật
                </h2>
              </div>
              <p className="text-xs text-slate-500">
                Thành viên có nhiều đơn hoàn tất nhất
              </p>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {topUsers.map((entry) => {
                const rankBadgeClass =
                  entry.rank_position === 1
                    ? "border-amber-300 bg-amber-50 text-amber-700"
                    : entry.rank_position === 2
                      ? "border-slate-300 bg-slate-100 text-slate-700"
                      : entry.rank_position === 3
                        ? "border-orange-300 bg-orange-50 text-orange-700"
                        : "border-blue-200 bg-blue-50 text-[var(--accent-primary)]";
                const rankCardSurfaceClass =
                  entry.rank_position === 1
                    ? "border-amber-200 bg-amber-50/40"
                    : entry.rank_position === 2
                      ? "border-slate-200 bg-slate-50/70"
                      : entry.rank_position === 3
                        ? "border-orange-200 bg-orange-50/40"
                        : "border-slate-200/80 bg-slate-50/50";
                return (
                  <article
                    key={`${entry.rank_position}-${entry.username}`}
                    className={`home-card-lift flex items-center justify-between gap-3 rounded-xl border p-4 transition-colors hover:border-[#1447E6]/35 ${rankCardSurfaceClass}`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border font-mono text-sm font-bold tabular-nums ${
                          entry.rank_position === 1 ? "home-rank-sheen " : ""
                        }${rankBadgeClass}`}
                      >
                        {entry.rank_position === 1 ? (
                          <Crown className="h-4 w-4 text-amber-500" aria-hidden="true" />
                        ) : (
                          `#${entry.rank_position}`
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-mono text-sm font-bold text-slate-900">
                          @{entry.username}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {entry.completed_orders} đơn · {entry.total_items} SP
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-primary)]">
                      {entry.tier_label}
                    </span>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      </HomeScrollReveal>
      )}

      {showRecentReviews &&
        (recentReviews.length > 0 || reviewableProducts.length > 0) && (
        <HomeScrollReveal>
          <section
            id="home-reviews"
            aria-labelledby="recent-reviews-heading"
            data-testid="home-recent-reviews-section"
            className="mx-auto max-w-7xl space-y-5 px-3 py-6 sm:px-6 sm:py-10"
          >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              {content.reviews_eyebrow && (
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
                  {content.reviews_eyebrow}
                </p>
              )}
              <h2
                id="recent-reviews-heading"
                className="mt-0.5 text-base font-bold tracking-tight text-slate-900 dark:text-white sm:mt-1 sm:text-2xl"
              >
                {content.reviews_title}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <VerifiedBuyerBadge />
              <Link
                href="/proofs"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-primary)] hover:underline"
              >
                <span>Xem thêm</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <QuickShopReviewBox products={reviewableProducts} />

          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-4">
            {recentReviews.map((review) => (
              <article
                key={review.id}
                className="vault-card commercial-card-glow flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-[var(--bg-secondary)] p-4 sm:p-5"
              >
                <div className="space-y-3">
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
                      {formatReviewRelativeTime(review.created_at, data.snapshotAtMs)}
                    </time>
                  </div>

                  <p className="line-clamp-3 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                    {review.comment}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2.5 text-xs dark:border-[#272D3D] dark:bg-[#0D1321]">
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
        </HomeScrollReveal>
      )}
    </>
  );
}

function isSafeMediaSrc(url: string | null | undefined): url is string {
  return Boolean(url && isSafePublicMediaUrl(url));
}

function wrapWithOptionalLink(
  rawHref: string | undefined,
  content: ReactNode
): ReactNode {
  const trimmed = rawHref?.trim() ?? "";
  if (!trimmed) return content;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return (
      <Link href={trimmed} className="block">
        {content}
      </Link>
    );
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return (
        <a
          href={trimmed}
          target="_blank"
          rel="noopener noreferrer"
          className="block"
        >
          {content}
        </a>
      );
    }
  } catch {
    return content;
  }
  return content;
}

export default async function HomePage() {
  const [settings, homeSnapshot] = await Promise.all([
    getSiteSettings(),
    getHomeCatalogSnapshot(),
  ]);
  // Use env-backed canonical base URL (never calling headers() in HomePage) so Next.js 16
  // cacheComponents/PPR statically prerenders the full Hero & catalog into index.html
  // instead of postponing <main> into an empty Suspense hole.
  const baseUrl = getSiteBaseUrl();
  const isCatalogEmpty =
    !homeSnapshot.configured ||
    (!homeSnapshot.error && homeSnapshot.totalProductsCount === 0);
  const sections = settings.homepage_sections;
  const content = settings.storefront_content;
  const rightPanelMode = settings.hero.right_panel_mode ?? "live_preview";
  const safeBannerUrl = isSafeMediaSrc(settings.hero.banner_image_url)
    ? settings.hero.banner_image_url
    : null;
  const showRightPanel = rightPanelMode !== "hidden";

  const logoAbs = isSafeMediaSrc(settings.logo_url)
    ? settings.logo_url.startsWith("/")
      ? buildAbsoluteUrlForBase(baseUrl, settings.logo_url)
      : settings.logo_url
    : undefined;
  const sameAs = [
    settings.support.discord_url,
    settings.support.telegram_url,
    settings.support.facebook_url,
    settings.support.youtube_url,
    settings.support.zalo_url,
    settings.support.tiktok_url,
  ].filter((rawUrl) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) return false;
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
      return false;
    }
  });

  const siteJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        name: settings.store_name,
        url: `${baseUrl}/`,
        ...(logoAbs ? { logo: logoAbs } : {}),
        ...(settings.support.email ? { email: settings.support.email } : {}),
        ...(sameAs.length > 0 ? { sameAs } : {}),
      },
      {
        "@type": "WebSite",
        name: settings.store_name,
        url: `${baseUrl}/`,
        inLanguage: "vi-VN",
        potentialAction: {
          "@type": "SearchAction",
          target: `${baseUrl}/store?q={search_term_string}`,
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };

  const rawMarqueeSource =
    homeSnapshot.configured && !homeSnapshot.error
      ? homeSnapshot.trendingProducts.length > 0
          ? homeSnapshot.trendingProducts
          : homeSnapshot.featuredProducts
      : [];
  const inStockMarquee = rawMarqueeSource.filter(
    (p) => p.is_on_sale !== false && (p.in_stock || p.allow_preorder)
  );
  const marqueeTrendingProducts = (
    inStockMarquee.length > 0 ? inStockMarquee : rawMarqueeSource
  ).slice(0, 6);

  return (
    <div className="pb-6 sm:pb-12">
      <HomeScrollProgressBar />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(siteJsonLd),
        }}
      />

      {/* 1. Ocean-White (Bold Dark Border) & DonAI Navy Dark Hero Stage */}
      {sections.show_hero && (
        <section
          data-testid="home-hero-stage"
          className="commercial-grid-bg relative overflow-hidden border-b border-slate-200/90 bg-white/70 dark:border-[#272D3D] dark:bg-[#111622]/65"
        >
          {/* Subtle ambient atmosphere on desktop only (clean on mobile) */}
          <div
            aria-hidden="true"
            className="hero-neon-wash pointer-events-none absolute inset-0 opacity-75"
          />
          <div
            aria-hidden="true"
            className="home-hero-orb-a pointer-events-none absolute -top-24 -right-20 hidden h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(20,71,230,0.12)_0%,rgba(56,189,248,0.04)_48%,transparent_72%)] dark:bg-[radial-gradient(circle,rgba(59,130,246,0.2)_0%,rgba(56,189,248,0.06)_48%,transparent_72%)] md:block sm:h-96 sm:w-96"
          />
          <div
            aria-hidden="true"
            className="home-hero-orb-b pointer-events-none absolute -bottom-24 -left-16 hidden h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(16,185,129,0.1)_0%,rgba(56,189,248,0.03)_50%,transparent_72%)] dark:bg-[radial-gradient(circle,rgba(16,185,129,0.14)_0%,rgba(59,130,246,0.06)_50%,transparent_72%)] md:block sm:h-80 sm:w-80"
          />
          <span
            aria-hidden="true"
            className="home-hero-beam-loop pointer-events-none absolute bottom-0 left-0 hidden h-[2px] w-1/3 bg-gradient-to-r from-transparent via-[#1447E6]/75 to-transparent dark:via-sky-400/75 sm:block"
          />

          <div className="relative z-10 mx-auto grid max-w-7xl items-center gap-3.5 px-3 py-3.5 sm:gap-8 sm:px-6 sm:py-8 lg:grid-cols-12 lg:py-10">
            <div
              className={`min-w-0 space-y-2.5 sm:space-y-4 ${
                showRightPanel ? "lg:col-span-7" : "lg:col-span-10"
              }`}
            >
              <div className="home-stagger-1 inline-flex max-w-full items-center gap-1.5 rounded-full border border-blue-200 bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-[var(--accent-primary)] shadow-xs sm:gap-2 sm:px-3.5 sm:py-1.5 sm:text-xs">
                <span className="relative flex h-2 w-2 shrink-0">
                  <span
                    aria-hidden="true"
                    className={`home-beacon-ring absolute inset-0 rounded-full ${
                      isCatalogEmpty ? "bg-amber-400" : "bg-emerald-400"
                    }`}
                  />
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-2 w-2 rounded-full ${
                      isCatalogEmpty ? "bg-amber-500" : "bg-emerald-500"
                    }`}
                  />
                </span>
                <span className="truncate sm:whitespace-normal">
                  {isCatalogEmpty
                    ? "Cửa hàng đang cập nhật thêm sản phẩm mới"
                    : settings.hero.badge}
                </span>
              </div>

              <h1 className="home-stagger-2 text-balance text-[1.42rem] font-bold leading-[1.15] tracking-tight text-slate-900 sm:text-5xl sm:leading-[1.08] lg:text-[3.25rem]">
                {settings.hero.title}
              </h1>

              <p className="home-stagger-3 hidden max-w-2xl text-pretty text-base leading-relaxed text-slate-600 sm:block">
                {settings.hero.subtitle}
              </p>

              <div className="home-stagger-4 flex flex-wrap items-center gap-2 pt-0.5 sm:gap-3">
                <Link
                  href={settings.hero.primary_cta_href || "/store"}
                  className="home-cta-sheen group/cta inline-flex h-9.5 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3.5 text-xs font-semibold text-white shadow-[0_8px_20px_-6px_rgba(20,71,230,0.45)] transition hover:opacity-95 sm:h-11 sm:gap-2 sm:px-5 sm:text-sm"
                >
                  <span>{settings.hero.primary_cta_label || "Xem cửa hàng"}</span>
                  <ArrowRight
                    className="h-3.5 w-3.5 transition-transform duration-200 group-hover/cta:translate-x-1 sm:h-4 sm:w-4"
                    aria-hidden="true"
                  />
                </Link>

                <Link
                  href={settings.hero.secondary_cta_href || "/deposit"}
                  className="vault-card group/sec inline-flex h-9.5 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:border-[var(--accent-primary)]/40 hover:text-[var(--accent-primary)] sm:h-11 sm:gap-2 sm:px-5 sm:text-sm"
                >
                  <Wallet
                    className="h-3.5 w-3.5 text-[var(--accent-primary)] transition-transform duration-200 group-hover/sec:scale-110 sm:h-4 sm:w-4"
                    aria-hidden="true"
                  />
                  <span>{settings.hero.secondary_cta_label || "Nạp ví"}</span>
                </Link>
              </div>

              {/* Compact 3-metric factual strip */}
              <div className="home-stagger-5 grid max-w-xl grid-cols-3 divide-x divide-slate-200/80 rounded-xl border border-slate-200/90 bg-white shadow-2xs dark:divide-[#272D3D] dark:border-[#272D3D] dark:bg-[#161B26] sm:rounded-2xl">
                <div className="group/m min-w-0 px-2 py-2 transition-colors hover:bg-blue-50/40 dark:hover:bg-white/[0.03] sm:px-3.5 sm:py-3">
                  <div className="flex items-center gap-1 font-mono text-[11.5px] font-bold text-[var(--accent-primary)] tabular-nums sm:text-sm">
                    <Swords className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)] transition-transform duration-200 group-hover/m:scale-110 group-hover/m:-rotate-6" aria-hidden="true" />
                    <span>Từ 9K</span>
                  </div>
                  <p className="mt-0.5 truncate text-[10.5px] font-medium text-slate-500 sm:text-[11px]">
                    <span className="sm:hidden">Acc 9K · Cày 15K</span>
                    <span className="hidden sm:inline">Acc 9K · Cày từ 15K</span>
                  </p>
                </div>

                <div className="group/m min-w-0 px-2 py-2 transition-colors hover:bg-emerald-50/40 dark:hover:bg-white/[0.03] sm:px-3.5 sm:py-3">
                  <div className="flex items-center gap-1 font-mono text-[11.5px] font-bold text-emerald-700 tabular-nums sm:text-sm">
                    <QrCode className="h-3.5 w-3.5 shrink-0 text-emerald-600 transition-transform duration-200 group-hover/m:scale-110" aria-hidden="true" />
                    <span>VietQR</span>
                  </div>
                  <p className="mt-0.5 truncate text-[10.5px] font-medium text-slate-500 sm:text-[11px]">
                    <span className="sm:hidden">Nạp ví nhanh</span>
                    <span className="hidden sm:inline">Nạp ví tự động</span>
                  </p>
                </div>

                <div className="group/m min-w-0 px-2 py-2 transition-colors hover:bg-sky-50/40 dark:hover:bg-white/[0.03] sm:px-3.5 sm:py-3">
                  <div className="flex items-center gap-1 font-mono text-[11.5px] font-bold text-slate-900 tabular-nums sm:text-sm">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-emerald-600 transition-transform duration-200 group-hover/m:scale-110" aria-hidden="true" />
                    <span className="sm:hidden">
                      {settings.support.working_hours_start.replace(/^0(\d):00$/, "$1h").replace(/:00$/, "h")}
                      –
                      {settings.support.working_hours_end.replace(/^0(\d):00$/, "$1h").replace(/:00$/, "h")}
                    </span>
                    <span className="hidden truncate sm:inline">
                      {settings.support.working_hours_start}–{settings.support.working_hours_end}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[10.5px] font-medium text-slate-500 sm:text-[11px]">
                    <span className="sm:hidden">Giờ hỗ trợ</span>
                    <span className="hidden sm:inline">Giờ hỗ trợ mỗi ngày</span>
                  </p>
                </div>
              </div>
            </div>

            {showRightPanel && (
              <div className="home-stagger-3 relative hidden min-w-0 lg:col-span-5 lg:block">
                {rightPanelMode === "custom_banner" && safeBannerUrl ? (
                  wrapWithOptionalLink(
                    settings.hero.banner_href,
                    <div className="vault-card group overflow-hidden rounded-2xl border border-slate-200 bg-white">
                      <div className="relative aspect-[16/10] w-full overflow-hidden">
                        <Image
                          src={safeBannerUrl}
                          alt={
                            settings.hero.banner_caption || settings.hero.title
                          }
                          fill
                          preload
                          fetchPriority="high"
                          unoptimized={!canOptimizeNextImageSrc(safeBannerUrl)}
                          sizes="(max-width: 1024px) 100vw, 42vw"
                          className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                        />
                      </div>
                      {settings.hero.banner_caption && (
                        <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-700">
                          {settings.hero.banner_caption}
                        </div>
                      )}
                    </div>
                  )
                ) : (
                  <HeroLivePreview
                    posterUrl={settings.hero.video_poster_url}
                    caption={settings.hero.banner_caption}
                  />
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 1.25 Dual-Direction Infinite Live Ticker Ribbon */}
      {sections.show_hero && (
        <HomeLoopMarquee
          showServiceTrack
          trendingProducts={marqueeTrendingProducts}
          referenceNowMs={homeSnapshot.snapshotAtMs}
          workingHoursStart={settings.support.working_hours_start}
          workingHoursEnd={settings.support.working_hours_end}
        />
      )}

      {/* 1.5 Game Hub (3 Game Service Pillars + Live Game Categories) */}
      <HomeScrollReveal>
      <section
        aria-labelledby="home-product-guide-heading"
        data-testid="home-product-guide-strip"
        className="mx-auto max-w-7xl px-3 pt-4 pb-1 sm:px-6 sm:pt-8 sm:pb-3"
      >
        <div
          data-testid="home-game-hub"
          className="space-y-3 sm:space-y-4"
        >
          {homeSnapshot.recentSales.length > 0 && (
            <RecentDeliveredFeed
              sales={homeSnapshot.recentSales}
              referenceNowMs={homeSnapshot.snapshotAtMs}
              variant="compact_strip"
            />
          )}

          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="hidden items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)] sm:inline-flex">
                <Gamepad2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Dịch vụ Blox Fruits</span>
              </p>
              <h2
                id="home-product-guide-heading"
                className="text-sm font-bold tracking-tight text-slate-900 sm:mt-0.5 sm:text-xl"
              >
                Chọn nhanh dịch vụ
              </h2>
            </div>
            {!isCatalogEmpty && (
              <Link
                href="/store"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-primary)] hover:underline sm:text-xs"
              >
                <span>Tất cả ({homeSnapshot.totalProductsCount})</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>

          {/* Row 1: 3 Game Service Pillars — Cày thuê spotlighted first */}
          <div className="grid grid-cols-3 gap-2 sm:gap-4">
            <Link href="/store?service=boosting" className="group block focus:outline-none">
              <SpotlightSurface className="vault-card commercial-card-glow home-card-lift relative flex h-full flex-col justify-between gap-2 overflow-hidden rounded-xl bg-white p-2.5 pt-3 ring-1 ring-[#1447E6]/25 sm:gap-3.5 sm:rounded-2xl sm:p-5 sm:pt-5.5">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-[#1447E6] via-blue-500 to-sky-400 sm:hidden"
                />
                <span
                  aria-hidden="true"
                  className="home-shimmer-line pointer-events-none absolute inset-x-0 top-0 hidden h-[3px] sm:block"
                />
                <div className="space-y-1.5 sm:space-y-2.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-[var(--accent-primary)] transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3 sm:h-10 sm:w-10 sm:rounded-xl">
                      <Swords className="h-3.5 w-3.5 sm:h-5 sm:w-5" aria-hidden="true" />
                    </span>
                    <span className="hidden rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-primary)] sm:inline-flex">
                      {homeSnapshot.serviceTypeCounts.boosting > 0
                        ? `${homeSnapshot.serviceTypeCounts.boosting} NHÓM · CHÍNH`
                        : "CHỦ LỰC"}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-[11.5px] font-bold leading-snug text-slate-900 transition-colors group-hover:text-[var(--accent-primary)] sm:text-base">
                      Cày thuê
                    </h3>
                    <p className="mt-0.5 truncate text-[10px] leading-tight text-slate-600 sm:hidden">
                      9 chủ đề · từ 15K
                    </p>
                    <p className="mt-1 hidden text-xs leading-relaxed text-slate-600 sm:block">
                      9 chủ đề cày tay từ 15K (Level, Vũ Khí, V4, Draco, Bounty) · gửi ảnh bàn giao.
                    </p>
                  </div>
                </div>
                <div className="hidden items-center justify-between border-t border-slate-100 pt-2.5 text-xs font-semibold text-[var(--accent-primary)] sm:flex">
                  <span>Xem bảng giá cày</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
                </div>
              </SpotlightSurface>
            </Link>

            <Link href="/store?service=acc" className="group block focus:outline-none">
              <SpotlightSurface className="vault-card commercial-card-glow home-card-lift relative flex h-full flex-col justify-between gap-2 overflow-hidden rounded-xl bg-white p-2.5 pt-3 sm:gap-3.5 sm:rounded-2xl sm:p-5 sm:pt-5.5">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-emerald-400 via-emerald-500 to-teal-400"
                />
                <div className="space-y-1.5 sm:space-y-2.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 transition-transform duration-200 group-hover:scale-110 group-hover:rotate-3 sm:h-10 sm:w-10 sm:rounded-xl">
                      <KeyRound className="h-3.5 w-3.5 sm:h-5 sm:w-5" aria-hidden="true" />
                    </span>
                    <span className="hidden rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-700 sm:inline-flex">
                      {homeSnapshot.serviceTypeCounts.acc > 0
                        ? `${homeSnapshot.serviceTypeCounts.acc} SP · 24/7`
                        : "TỰ ĐỘNG 24/7"}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-[11.5px] font-bold leading-snug text-slate-900 transition-colors group-hover:text-[var(--accent-primary)] sm:text-base">
                      Bán Acc
                    </h3>
                    <p className="mt-0.5 text-[10px] leading-tight text-slate-600 sm:hidden">
                      Random 9K–49K
                    </p>
                    <p className="mt-1 hidden text-xs leading-relaxed text-slate-600 sm:block">
                      Random Mini 9K · Pro 29K · Ultra 49K — trả TK | MK tự động 24/7.
                    </p>
                  </div>
                </div>
                <div className="hidden items-center justify-between border-t border-slate-100 pt-2.5 text-xs font-semibold text-emerald-700 sm:flex">
                  <span>Xem kho Acc</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
                </div>
              </SpotlightSurface>
            </Link>

            <Link href="/store?service=item" className="group block focus:outline-none">
              <SpotlightSurface className="vault-card commercial-card-glow home-card-lift relative flex h-full flex-col justify-between gap-2 overflow-hidden rounded-xl bg-white p-2.5 pt-3 sm:gap-3.5 sm:rounded-2xl sm:p-5 sm:pt-5.5">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-sky-400 via-blue-500 to-cyan-400"
                />
                <div className="space-y-1.5 sm:space-y-2.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-700 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3 sm:h-10 sm:w-10 sm:rounded-xl">
                      <Gift className="h-3.5 w-3.5 sm:h-5 sm:w-5" aria-hidden="true" />
                    </span>
                    <span className="hidden rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-700 sm:inline-flex">
                      {homeSnapshot.serviceTypeCounts.item > 0
                        ? `${homeSnapshot.serviceTypeCounts.item} SP · CHỈ CẦN UID`
                        : "CHỈ CẦN UID"}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate text-[11.5px] font-bold leading-snug text-slate-900 transition-colors group-hover:text-[var(--accent-primary)] sm:text-base">
                      <span className="sm:hidden">Robux &amp; Trái</span>
                      <span className="hidden sm:inline">Robux &amp; Vật phẩm</span>
                    </h3>
                    <p className="mt-0.5 truncate text-[10px] leading-tight text-slate-600 sm:hidden">
                      22K→20K · Gift
                    </p>
                    <p className="mt-1 hidden text-xs leading-relaxed text-slate-600 sm:block">
                      Robux 120h chưa thuế (22K→20K) · 18 Gamepass · 35 Trái Perm · 21 Trái Rương.
                    </p>
                  </div>
                </div>
                <div className="hidden items-center justify-between border-t border-slate-100 pt-2.5 text-xs font-semibold text-sky-700 sm:flex">
                  <span>Xem vật phẩm</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
                </div>
              </SpotlightSurface>
            </Link>
          </div>

          {/* Row 1.5: 4-Tile Interactive Smart Tools Hub */}
          <div
            data-testid="home-smart-tools-hub"
            className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4"
          >
            <Link
              href="/tien-ich"
              className="group flex items-center gap-2.5 rounded-xl border border-blue-200/80 bg-blue-50/55 p-2.5 transition hover:border-[var(--accent-primary)] hover:bg-blue-50 dark:border-blue-500/30 dark:bg-blue-500/10 dark:hover:border-blue-400 sm:rounded-2xl sm:p-3.5"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-solid)] text-white shadow-2xs transition-transform duration-200 group-hover:scale-105">
                <Wrench className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-slate-900 group-hover:text-[var(--accent-primary)] dark:text-white">
                  Tiện ích Roblox
                </p>
                <p className="truncate text-[10.5px] text-slate-600 dark:text-slate-300">
                  Quét nick · GP · Thuế &amp; Trade 40%
                </p>
              </div>
            </Link>

            <Link
              href="/tui-mu"
              className="group flex items-center gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/60 p-2.5 transition hover:border-amber-400 hover:bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10 dark:hover:border-amber-400 sm:rounded-2xl sm:p-3.5"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white shadow-2xs transition-transform duration-200 group-hover:scale-105">
                <Gift className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-slate-900 group-hover:text-amber-700 dark:text-white">
                  Xé Túi Mù 8 Túi
                </p>
                <p className="truncate text-[10.5px] text-slate-600 dark:text-slate-300">
                  Thử xé demo · Acc 9K–49K
                </p>
              </div>
            </Link>

            <Link
              href="/store/bf-robux-120h-1000"
              className="group flex items-center gap-2.5 rounded-xl border border-sky-200/80 bg-sky-50/60 p-2.5 transition hover:border-sky-400 hover:bg-sky-50 dark:border-sky-500/30 dark:bg-sky-500/10 dark:hover:border-sky-400 sm:rounded-2xl sm:p-3.5"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white shadow-2xs transition-transform duration-200 group-hover:scale-105">
                <Radar className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-slate-900 group-hover:text-sky-700 dark:text-white">
                  Auto-Scan GamePass
                </p>
                <p className="truncate text-[10.5px] text-slate-600 dark:text-slate-300">
                  Robux 120h · Tính thuế 30%
                </p>
              </div>
            </Link>

            <Link
              href="/proofs"
              className="group flex items-center gap-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-2.5 transition hover:border-emerald-400 hover:bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:hover:border-emerald-400 sm:rounded-2xl sm:p-3.5"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-2xs transition-transform duration-200 group-hover:scale-105">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-slate-900 group-hover:text-emerald-700 dark:text-white">
                  Bằng chứng &amp; Uy tín
                </p>
                <p className="truncate text-[10.5px] text-slate-600 dark:text-slate-300">
                  LiveFeed · Top User · Đánh giá
                </p>
              </div>
            </Link>
          </div>

          {/* Row 1.75: 1-Tap Blox Fruits Quick-Access Strip (compact 6 core pills) */}
          <nav
            aria-label="Chọn nhanh nhóm Cày Thuê Blox Fruits"
            data-testid="home-bf-quick-pills"
            className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:gap-2 sm:overflow-visible sm:pb-0"
          >
            <span className="hidden shrink-0 items-center gap-1 text-xs font-semibold text-slate-600 sm:inline-flex">
              <Flame className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
              <span>Tìm nhanh:</span>
            </span>
            {[
              { label: "Robux 120h", q: "Robux", hot: true },
              { label: "Trái Rương", q: "Trái Rương", hot: true },
              { label: "Cày Level", q: "Level", hot: false },
              { label: "Vũ Khí / CDK", q: "CDK", hot: false },
              { label: "Tộc V4 / Draco", q: "V4", hot: false },
              { label: "Bounty & Haki", q: "Bounty", hot: false },
            ].map((pill) => (
              <Link
                key={pill.label}
                href={`/store?q=${encodeURIComponent(pill.q)}`}
                className={`inline-flex h-8 shrink-0 whitespace-nowrap items-center gap-1 rounded-full border px-3 text-[11px] font-semibold transition sm:h-8.5 sm:px-3.5 sm:text-xs ${
                  pill.hot
                    ? "border-amber-300 bg-amber-50 text-amber-800 hover:border-amber-400 hover:bg-amber-100/80 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
                    : "border-slate-900/25 bg-white text-slate-700 hover:border-[var(--accent-primary)] hover:bg-blue-50/70 hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#161B26] dark:text-slate-200 dark:hover:border-[#3B82F6]"
                }`}
              >
                {pill.hot && (
                  <Flame className="h-3 w-3 shrink-0 fill-amber-500 text-amber-600" aria-hidden="true" />
                )}
                <span>{pill.label}</span>
              </Link>
            ))}
          </nav>

          {/* Row 2: Live Game Categories Hub (only show when >= 2 active games exist to avoid single-game clutter) */}
          {(() => {
            const hasCategoryCounts =
              Object.keys(homeSnapshot.categoryCounts).length > 0;
            const activeCategories = hasCategoryCounts
              ? homeSnapshot.categories.filter(
                  (cat) => (homeSnapshot.categoryCounts[cat.id] ?? 0) > 0
                )
              : homeSnapshot.categories;
            if (activeCategories.length <= 1) return null;
            return (
              <nav
                aria-label="Chọn nhanh tựa game"
                className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:gap-2 sm:overflow-visible sm:pb-0"
              >
                <span className="hidden shrink-0 items-center gap-1.5 text-xs font-semibold text-slate-600 sm:inline-flex">
                  <Gamepad2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>Tựa game:</span>
                </span>
                <Link
                  href="/store"
                  className="inline-flex h-8 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border border-slate-900/75 bg-[var(--accent-solid)] px-3 text-[11px] font-semibold text-white transition hover:brightness-110 dark:border-blue-500/40 sm:h-9 sm:px-3.5 sm:text-xs"
                >
                  <span>Tất cả game</span>
                  <span className="rounded-full bg-white/20 px-1.5 py-0.2 font-mono text-[10px] tabular-nums">
                    {homeSnapshot.totalProductsCount}
                  </span>
                </Link>
                {activeCategories.slice(0, 8).map((cat) => {
                  const count = homeSnapshot.categoryCounts[cat.id] ?? 0;
                  return (
                    <Link
                      key={cat.id}
                      href={`/store?category=${encodeURIComponent(cat.slug)}`}
                      className="inline-flex h-8 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border border-slate-900/35 bg-white px-3 text-[11px] font-semibold text-slate-700 transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#161B26] dark:text-slate-200 dark:hover:border-[#3B82F6] sm:h-9 sm:px-3.5 sm:text-xs"
                    >
                      <span>{cat.name}</span>
                      {count > 0 && (
                        <span className="rounded-full bg-slate-100 px-1.5 py-0.2 font-mono text-[10px] text-slate-600 tabular-nums dark:bg-[#242C40] dark:text-slate-300">
                          {count}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </nav>
            );
          })()}
          {/* Row 3: Compact Mythical Fruit Buyback Strip */}
          <div
            data-testid="home-fruit-buyback-strip"
            className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-200/90 bg-amber-50/70 px-3 py-2.5 text-xs dark:border-amber-500/30 dark:bg-amber-500/10 sm:rounded-2xl sm:px-4 sm:py-3"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-300 bg-white text-amber-600 dark:border-amber-500/35 dark:bg-[#161B26] dark:text-amber-300">
                <Flame className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="font-bold text-slate-900 dark:text-white">
                  Thu mua Trái Mythical giá tốt
                </p>
                <p className="text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                  Dragon · Kitsune · Magnet · Yeti · Zalo{" "}
                  <strong className="whitespace-nowrap font-semibold text-amber-800 dark:text-amber-200">
                    0338.847.237
                  </strong>
                </p>
              </div>
            </div>
            <a
              href={
                settings.support.zalo_url?.trim() || "https://zalo.me/0338847237"
              }
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-[11px] font-semibold text-white transition hover:bg-amber-700 sm:h-9 sm:px-3.5 sm:text-xs"
            >
              <span>Báo giá Zalo</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>
      </HomeScrollReveal>

      {sections.show_character_showcase &&
        countActiveCharacterSlots(settings.character_slots) > 0 && (
          <HeroShowcase
            slots={settings.character_slots}
            eyebrow={content.showcase_eyebrow}
            title={content.showcase_title}
            description={content.showcase_description}
            isCatalogEmpty={isCatalogEmpty}
          />
        )}

      {/* 2. Unified Product List + Verified "Đã mua" Reviews */}
      {(sections.show_featured_products ||
        sections.show_newest_products ||
        sections.show_recent_reviews) && (
        <HomeCatalogSections
          showCatalog={sections.show_featured_products || sections.show_newest_products}
          showRecentReviews={sections.show_recent_reviews}
          content={content}
          prefetchedSnapshot={homeSnapshot}
        />
      )}

      {/* 2.5 Compact 3-Step Game Safety Handbook */}
      <HomeScrollReveal>
        <GameSafetyHandbook />
      </HomeScrollReveal>

      {/* 3. Commercial FAQ */}
      {sections.show_faq && (
        <HomeScrollReveal>
          <div>
            <CommercialFaqSection
              items={settings.faq_items}
              supportEmail={settings.support.email}
              discordUrl={settings.support.discord_url}
              eyebrow={content.faq_eyebrow}
              title={content.faq_title}
              description={content.faq_description}
            />
          </div>
        </HomeScrollReveal>
      )}
    </div>
  );
}

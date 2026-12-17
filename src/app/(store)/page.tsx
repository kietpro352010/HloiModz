import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Crown,
  Flame,
  Layers,
  QrCode,
  ShieldCheck,
  Star,
  Store,
  Trophy,
  Wallet,
  Zap,
} from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ErrorState } from "@/components/shared/ErrorState";
import { VerifiedBuyerBadge } from "@/components/shared/VerifiedBuyerBadge";
import { CommercialFaqSection } from "@/components/store/CommercialFaqSection";
import { HeroLivePreview } from "@/components/store/HeroLivePreview";
import { HeroShowcase } from "@/components/store/HeroShowcase";
import {
  HomeScrollProgressBar,
  HomeScrollReveal,
} from "@/components/store/HomeMotionEffects";
import { ProductCard } from "@/components/store/ProductCard";
import { getHomeCatalogSnapshot } from "@/lib/catalog/store-catalog";
import {
  buildAbsoluteUrlForBase,
  buildPublicSubpageMetadata,
  resolveRuntimeSiteBaseUrl,
  serializeJsonLd,
} from "@/lib/seo/site-url";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { canOptimizeNextImageSrc } from "@/lib/utils/product-media";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";
import {
  countActiveCharacterSlots,
  type StorefrontContent,
} from "@/lib/validation/settings";

export async function generateMetadata(): Promise<Metadata> {
  const [settings, baseUrl] = await Promise.all([
    getSiteSettings(),
    resolveRuntimeSiteBaseUrl(),
  ]);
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

function formatReviewDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "medium",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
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
  const recentReviews = data.configured && !data.error ? data.recentReviews : [];

  let catalogSection: ReactNode = null;
  if (showCatalog) {
    if (!data.configured) {
      catalogSection = (
        <section
          aria-labelledby="catalog-empty-heading"
          className="mx-auto max-w-7xl px-4 py-10 sm:px-6"
        >
          <div className="vault-card flex flex-col items-start justify-between gap-4 rounded-2xl border border-slate-200/90 bg-[var(--bg-secondary)] p-6 sm:flex-row sm:items-center sm:p-8">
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
                  Các sản phẩm và gói dịch vụ mới đang được đồng bộ lên hệ thống. Vui lòng xem lại sau hoặc liên hệ bộ phận hỗ trợ.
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
                  Cửa hàng đang chuẩn bị danh mục mở bán mới
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Liên hệ đội ngũ trực hỗ trợ nếu bạn cần tư vấn hoặc đặt gói riêng.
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
              className="mx-auto max-w-7xl px-3 py-6 sm:px-6 sm:py-9"
            >
              <div className="vault-card commercial-grid-bg relative overflow-hidden rounded-2xl bg-white p-3.5 sm:rounded-3xl sm:p-6">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    backgroundImage:
                      "radial-gradient(560px 240px at 0% 0%, rgba(245, 158, 11, 0.12), transparent 68%), radial-gradient(620px 260px at 100% 0%, rgba(20, 71, 230, 0.11), transparent 70%)",
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-amber-500 via-[#1447E6] to-sky-500"
                />

                <div className="relative z-10 space-y-4 sm:space-y-5">
                  <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200/80 pb-3.5 sm:pb-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800 sm:text-[11px]">
                          <Flame
                            className="h-3 w-3 fill-amber-500 text-amber-600"
                            aria-hidden="true"
                          />
                          <span>TOP BÁN CHẠY</span>
                        </span>
                        {totalTrendingSold > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-primary)] tabular-nums sm:text-[11px]">
                            <Zap className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>
                              {totalTrendingSold.toLocaleString("vi-VN")}+ lượt đã giao
                            </span>
                          </span>
                        )}
                      </div>

                      <h2
                        id="trending-products-heading"
                        className="text-base font-bold tracking-tight text-slate-900 sm:text-2xl"
                      >
                        Sản phẩm thịnh hành
                      </h2>
                      <p className="text-[11px] text-slate-600 sm:text-xs">
                        Những gói được khách hàng tin chọn nhiều nhất — giá minh bạch, bảo hành hóa đơn 1-1.
                      </p>
                    </div>

                    <Link
                      href="/store?sort=best_selling"
                      className="group/link inline-flex h-8 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full bg-[var(--accent-solid)] px-3.5 text-[11px] font-semibold text-white shadow-xs transition hover:brightness-110 sm:h-9 sm:px-4 sm:text-xs"
                    >
                      <span>Xem bán chạy nhất</span>
                      <ArrowRight
                        className="h-3.5 w-3.5 transition-transform duration-200 group-hover/link:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </Link>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-3 lg:gap-5">
                    {trendingProducts.map((product, idx) => {
                      const rankMeta =
                        idx === 0
                          ? {
                              label: "TOP #1",
                              sub: "Bán chạy nhất",
                              barCls:
                                "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-200",
                              pillCls: "bg-amber-500 text-white",
                            }
                          : idx === 1
                            ? {
                                label: "TOP #2",
                                sub: "Xu hướng",
                                barCls:
                                  "border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-400/35 dark:bg-blue-500/15 dark:text-blue-200",
                                pillCls: "bg-[#1447E6] text-white",
                              }
                            : idx === 2
                              ? {
                                  label: "TOP #3",
                                  sub: "Tin dùng",
                                  barCls:
                                    "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-400/35 dark:bg-sky-500/15 dark:text-sky-200",
                                  pillCls: "bg-sky-600 text-white",
                                }
                              : {
                                  label: `#${idx + 1}`,
                                  sub: "Thịnh hành",
                                  barCls:
                                    "border-slate-200 bg-slate-50 text-slate-700 dark:border-[#272D3D] dark:bg-[#111622] dark:text-[#9F9FA9]",
                                  pillCls:
                                    "bg-slate-200 text-slate-700 dark:bg-[#242C40] dark:text-slate-200",
                                };

                      return (
                        <div key={`trending-${product.id}`} className="flex flex-col gap-1.5">
                          <div
                            data-testid={idx < 3 ? `hot-rank-badge-${idx + 1}` : undefined}
                            className={`flex items-center justify-between gap-1.5 rounded-xl border px-2 py-1 text-[10px] font-semibold sm:px-2.5 sm:py-1.5 sm:text-[11px] ${rankMeta.barCls}`}
                          >
                            <span className="inline-flex min-w-0 items-center gap-1.5">
                              <span
                                className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wide sm:px-2 sm:text-[10px] ${rankMeta.pillCls}`}
                              >
                                {idx === 0 && (
                                  <Crown className="h-2.5 w-2.5 sm:h-3 sm:w-3" aria-hidden="true" />
                                )}
                                {rankMeta.label}
                              </span>
                              <span className="truncate font-semibold">{rankMeta.sub}</span>
                            </span>
                            {(product.sold_count ?? 0) > 0 && (
                              <span className="hidden shrink-0 font-mono text-[10px] tabular-nums opacity-85 sm:inline">
                                {(product.sold_count ?? 0).toLocaleString("vi-VN")} đã giao
                              </span>
                            )}
                          </div>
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
                        className="group/all inline-flex h-10 items-center gap-1.5 rounded-full border border-slate-900/25 bg-[var(--bg-secondary)] px-5 text-xs font-semibold text-slate-800 shadow-xs transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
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
              </div>
            </section>
          </HomeScrollReveal>
        );
      })()}

      {catalogSection && <HomeScrollReveal>{catalogSection}</HomeScrollReveal>}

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
                    className={`flex items-center justify-between gap-3 rounded-xl border p-4 transition-colors hover:border-[#1447E6]/35 ${rankCardSurfaceClass}`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border font-mono text-sm font-bold tabular-nums ${rankBadgeClass}`}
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

      {showRecentReviews && recentReviews.length > 0 && (
        <HomeScrollReveal>
          <section
            aria-labelledby="recent-reviews-heading"
            className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10"
          >
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              {content.reviews_eyebrow && (
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
                  {content.reviews_eyebrow}
                </p>
              )}
              <h2
                id="recent-reviews-heading"
                className="mt-0.5 text-base font-bold tracking-tight text-slate-900 sm:mt-1 sm:text-2xl"
              >
                {content.reviews_title}
              </h2>
            </div>
            <VerifiedBuyerBadge />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recentReviews.map((review) => (
              <article
                key={review.id}
                className="vault-card commercial-card-glow flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5"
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
                              : "text-slate-200"
                          }`}
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                    <time
                      dateTime={review.created_at}
                      className="font-mono text-[11px] text-slate-500 tabular-nums"
                    >
                      {formatReviewDate(review.created_at)}
                    </time>
                  </div>

                  <p className="line-clamp-3 text-sm leading-relaxed text-slate-700">
                    {review.comment}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2.5 text-xs">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-semibold text-slate-800">
                      {review.reviewerLabel}
                    </span>
                    <VerifiedBuyerBadge />
                  </div>
                  <Link
                    href={`/store/${encodeURIComponent(review.product_slug)}`}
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
  const [settings, homeSnapshot, baseUrl] = await Promise.all([
    getSiteSettings(),
    getHomeCatalogSnapshot(),
    resolveRuntimeSiteBaseUrl(),
  ]);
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

  return (
    <div className="pb-12">
      <HomeScrollProgressBar />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(siteJsonLd),
        }}
      />

      {/* 1. Ocean-White (Bold Dark Border) & DonAI Navy Dark Hero Stage */}
      {sections.show_hero && (
        <section className="commercial-grid-bg relative overflow-hidden border-b-[1.5px] border-slate-900/75 bg-white/60 dark:border-b dark:border-[#272D3D] dark:bg-[#111622]/55">
          {/* Lightweight static gradient wash (zero blur-3xl GPU layer / zero 45fps canvas RAF) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                "radial-gradient(640px 360px at 92% 0%, rgba(20, 71, 230, 0.08), transparent 70%), radial-gradient(520px 300px at 8% 100%, rgba(2, 132, 199, 0.06), transparent 70%)",
            }}
          />

          <div className="relative z-10 mx-auto grid max-w-7xl items-center gap-6 px-3.5 py-6 sm:gap-10 sm:px-6 sm:py-13 lg:grid-cols-12 lg:py-16">
            <div
              className={`min-w-0 space-y-3.5 sm:space-y-6 ${
                showRightPanel ? "lg:col-span-7" : "lg:col-span-10"
              }`}
            >
              <div className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-blue-200 bg-white px-3 py-1 text-[11px] font-semibold text-[var(--accent-primary)] shadow-xs sm:gap-2 sm:px-3.5 sm:py-1.5 sm:text-xs">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    isCatalogEmpty
                      ? "bg-amber-500"
                      : "bg-emerald-500"
                  }`}
                />
                <span className="truncate sm:whitespace-normal">
                  {isCatalogEmpty
                    ? "Cổng Sản Phẩm Số Chính Thức · Đang Cập Nhật Mở Bán"
                    : settings.hero.badge}
                </span>
              </div>

              <h1 className="text-balance text-[1.6rem] font-bold leading-[1.16] tracking-tight text-slate-900 sm:text-5xl sm:leading-[1.08] lg:text-[3.25rem]">
                {settings.hero.title}
              </h1>

              <p className="max-w-2xl text-pretty text-xs leading-relaxed text-slate-600 sm:text-base">
                {settings.hero.subtitle}
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-0.5 sm:gap-3">
                <Link
                  href={
                    isCatalogEmpty
                      ? "/support"
                      : settings.hero.primary_cta_href || "/store"
                  }
                  className="group/cta inline-flex h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-4 text-xs font-semibold text-white shadow-[0_8px_20px_-6px_rgba(20,71,230,0.45)] transition hover:opacity-95 sm:h-11 sm:gap-2 sm:px-5 sm:text-sm"
                >
                  <span>
                    {isCatalogEmpty
                      ? "Liên hệ tư vấn mở bán"
                      : settings.hero.primary_cta_label}
                  </span>
                  <ArrowRight
                    className="h-3.5 w-3.5 transition-transform duration-200 group-hover/cta:translate-x-0.5 sm:h-4 sm:w-4"
                    aria-hidden="true"
                  />
                </Link>

                <Link
                  href={
                    isCatalogEmpty
                      ? "/store"
                      : settings.hero.secondary_cta_href || "/deposit"
                  }
                  className="vault-card inline-flex h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:border-[var(--accent-primary)]/40 hover:text-[var(--accent-primary)] sm:h-11 sm:gap-2 sm:px-5 sm:text-sm"
                >
                  {isCatalogEmpty ? (
                    <Store
                      className="h-4 w-4 text-[var(--accent-primary)]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Wallet
                      className="h-4 w-4 text-[var(--accent-primary)]"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {isCatalogEmpty
                      ? "Xem trạng thái cửa hàng"
                      : settings.hero.secondary_cta_label}
                  </span>
                </Link>
              </div>

              {/* Compact 3-metric architectural strip */}
              <div className="grid max-w-xl grid-cols-3 divide-x divide-slate-900/20 rounded-2xl border-[1.5px] border-slate-900/75 bg-white shadow-xs dark:divide-[#272D3D] dark:border dark:border-[#272D3D] dark:bg-[#161B26]">
                {isCatalogEmpty ? (
                  <>
                    <div className="min-w-0 px-2.5 py-2.5 sm:px-3.5 sm:py-3">
                      <div className="flex items-center gap-1 font-mono text-xs font-bold text-[var(--accent-primary)] tabular-nums sm:text-sm">
                        <QrCode className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                        <span>VietQR</span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">
                        <span className="sm:hidden">Đối soát QR</span>
                        <span className="hidden sm:inline">Đối soát mã đơn</span>
                      </p>
                    </div>

                    <div className="min-w-0 px-2.5 py-2.5 sm:px-3.5 sm:py-3">
                      <div className="flex items-center gap-1 font-mono text-xs font-bold text-emerald-700 tabular-nums sm:text-sm">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                        <span>1-1</span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">
                        <span className="sm:hidden">Hỗ trợ nhanh</span>
                        <span className="hidden sm:inline">Hỗ trợ trực tiếp</span>
                      </p>
                    </div>

                    <div className="min-w-0 px-2.5 py-2.5 sm:px-3.5 sm:py-3">
                      <div className="flex items-center gap-1 font-mono text-xs font-bold text-slate-900 tabular-nums sm:text-sm">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                        <span>100%</span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">
                        <span className="sm:hidden">Bảo hành rõ</span>
                        <span className="hidden sm:inline">Bảo hành hóa đơn</span>
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="min-w-0 px-2.5 py-2.5 sm:px-3.5 sm:py-3">
                      <div className="flex items-center gap-1 font-mono text-xs font-bold text-emerald-700 tabular-nums sm:text-sm">
                        <Zap className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                        <span>&lt; 1s</span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">
                        <span className="sm:hidden">Giao tự động</span>
                        <span className="hidden sm:inline">Giao Tự Động</span>
                      </p>
                    </div>

                    <div className="min-w-0 px-2.5 py-2.5 sm:px-3.5 sm:py-3">
                      <div className="flex items-center gap-1 font-mono text-xs font-bold text-[var(--accent-primary)] tabular-nums sm:text-sm">
                        <QrCode className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                        <span>VietQR</span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">
                        <span className="sm:hidden">Đối soát QR</span>
                        <span className="hidden sm:inline">Đối Soát Chính Xác</span>
                      </p>
                    </div>

                    <div className="min-w-0 px-2.5 py-2.5 sm:px-3.5 sm:py-3">
                      <div className="flex items-center gap-1 font-mono text-xs font-bold text-slate-900 tabular-nums sm:text-sm">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                        <span>1-1</span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">
                        <span className="sm:hidden">Bảo hành rõ</span>
                        <span className="hidden sm:inline">Bảo Hành Hóa Đơn</span>
                      </p>
                    </div>
                  </>
                )}
              </div>
            </div>

            {showRightPanel && (
              <div className="relative min-w-0 lg:col-span-5">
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

      {/* 1.5 Quick 5-Second Shop Guide (2 Product Modes + Instant Categories) */}
      <section
        aria-labelledby="home-product-guide-heading"
        data-testid="home-product-guide-strip"
        className="mx-auto max-w-7xl px-3.5 pt-6 pb-2 sm:px-6 sm:pt-9 sm:pb-3"
      >
        <div className="mb-3.5 flex flex-wrap items-end justify-between gap-2 sm:mb-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-primary)] sm:text-xs">
              Hiểu rõ trong 5 giây
            </p>
            <h2
              id="home-product-guide-heading"
              className="mt-0.5 text-base font-bold tracking-tight text-slate-900 sm:text-xl"
            >
              2 hình thức sản phẩm rõ ràng tại {settings.store_name}
            </h2>
          </div>
          {!isCatalogEmpty && (
            <Link
              href="/store"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-primary)] hover:underline sm:text-xs"
            >
              <span>Xem toàn bộ {homeSnapshot.totalProductsCount} sản phẩm</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>

        <div className="grid gap-3 sm:gap-4 md:grid-cols-2">
          <Link href="/store?mode=auto" className="group block focus:outline-none">
            <article className="vault-card commercial-card-glow flex h-full flex-col justify-between gap-3 rounded-2xl border-t-[3px] border-t-emerald-500 bg-white p-4 sm:gap-4 sm:p-6">
              <div className="space-y-2.5 sm:space-y-3">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 sm:h-11 sm:w-11">
                    <Zap className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <h3 className="text-sm font-bold text-slate-900 transition-colors group-hover:text-[var(--accent-primary)] sm:text-base">
                        Sản phẩm giao tự động 24/7
                      </h3>
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[9.5px] font-bold text-emerald-700 sm:px-2.5 sm:text-[10px]">
                        NHẬN &lt; 1 GIÂY
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-600 sm:text-xs">
                      Thanh toán bằng số dư Ví → Hệ thống tự xuất sản phẩm ngay vào mục Hóa đơn, không cần chờ duyệt.
                    </p>
                  </div>
                </div>

                <ul className="grid gap-1 border-t border-slate-100 pt-2.5 text-[11px] text-slate-700 sm:grid-cols-2 sm:gap-1.5 sm:pt-3 sm:text-xs">
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                    <span>Giao tự động 24/7 kể cả nửa đêm</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                    <span>Lưu vĩnh viễn trong Hóa đơn</span>
                  </li>
                </ul>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] font-semibold text-emerald-700 sm:pt-3 sm:text-xs">
                <span>Xem hàng giao ngay</span>
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 transition-transform duration-200 group-hover:translate-x-0.5 sm:h-7 sm:w-7">
                  <ArrowRight className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                </span>
              </div>
            </article>
          </Link>

          <Link href="/store?mode=manual" className="group block focus:outline-none">
            <article className="vault-card commercial-card-glow flex h-full flex-col justify-between gap-3 rounded-2xl border-t-[3px] border-t-[#1447E6] bg-white p-4 dark:border-t-[#3B82F6] sm:gap-4 sm:p-6">
              <div className="space-y-2.5 sm:space-y-3">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-[var(--accent-primary)] sm:h-11 sm:w-11">
                    <ClipboardCheck className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <h3 className="text-sm font-bold text-slate-900 transition-colors group-hover:text-[var(--accent-primary)] sm:text-base">
                        Sản phẩm thủ công &amp; Theo yêu cầu
                      </h3>
                      <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[9.5px] font-bold text-[var(--accent-primary)] sm:px-2.5 sm:text-[10px]">
                        HỖ TRỢ 1-1
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-600 sm:text-xs">
                      Điền thông tin cần thiết khi đặt đơn → Shop hoặc Đối tác kiểm tra, xử lý trực tiếp và bàn giao rõ ràng.
                    </p>
                  </div>
                </div>

                <ul className="grid gap-1 border-t border-slate-100 pt-2.5 text-[11px] text-slate-700 sm:grid-cols-2 sm:gap-1.5 sm:pt-3 sm:text-xs">
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                    <span>Trực xử lý {settings.support.working_hours_start}–{settings.support.working_hours_end}</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                    <span>Hoàn ví 100% nếu quá hạn</span>
                  </li>
                </ul>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] font-semibold text-[var(--accent-primary)] sm:pt-3 sm:text-xs">
                <span>Xem hàng xử lý thủ công</span>
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-blue-200 bg-blue-50 transition-transform duration-200 group-hover:translate-x-0.5 sm:h-7 sm:w-7">
                  <ArrowRight className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                </span>
              </div>
            </article>
          </Link>
        </div>

        {homeSnapshot.categories.length > 0 && (
          <nav
            aria-label="Danh mục sản phẩm nhanh"
            className="mt-4 flex flex-wrap items-center gap-2"
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <Layers className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>Danh mục:</span>
            </span>
            <Link
              href="/store"
              className="inline-flex min-h-9 items-center rounded-full border border-slate-900/75 bg-[var(--accent-solid)] px-3.5 text-xs font-semibold text-white transition hover:brightness-110 dark:border-blue-500/40"
            >
              Tất cả ({homeSnapshot.totalProductsCount})
            </Link>
            {homeSnapshot.categories.slice(0, 8).map((cat) => (
              <Link
                key={cat.id}
                href={`/store?category=${encodeURIComponent(cat.slug)}`}
                className="inline-flex min-h-9 items-center rounded-full border border-slate-900/35 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#161B26] dark:text-slate-200 dark:hover:border-[#3B82F6]"
              >
                {cat.name}
              </Link>
            ))}
          </nav>
        )}
      </section>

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
        <Suspense
          fallback={
            <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
              <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-3 lg:gap-5">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white"
                  />
                ))}
              </div>
            </section>
          }
        >
          <HomeCatalogSections
            showCatalog={sections.show_featured_products || sections.show_newest_products}
            showRecentReviews={sections.show_recent_reviews}
            content={content}
            prefetchedSnapshot={homeSnapshot}
          />
        </Suspense>
      )}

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

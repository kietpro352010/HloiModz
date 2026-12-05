import {
  ArrowRight,
  CheckCircle2,
  Crown,
  Flame,
  KeyRound,
  QrCode,
  ShieldCheck,
  Sparkles,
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
import {
  HeroLivePreview,
  HeroWorkflowVideoPanel,
} from "@/components/store/HeroLivePreview";
import { HeroShowcase } from "@/components/store/HeroShowcase";
import {
  HomeLoopMarquee,
  HomeScrollProgressBar,
  HomeScrollReveal,
} from "@/components/store/HomeMotionEffects";
import { HomeProductShowcaseTabs } from "@/components/store/HomeProductShowcaseTabs";
import { NeonParticles } from "@/components/store/NeonParticles";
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
  isCatalogEmpty,
  content,
  prefetchedSnapshot,
}: {
  showCatalog: boolean;
  showRecentReviews: boolean;
  isCatalogEmpty: boolean;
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
    data.configured && !data.error ? data.trendingProducts.slice(0, 6) : [];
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
          <div className="vault-card flex flex-col items-start justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] p-6 sm:flex-row sm:items-center sm:p-8">
            <div className="flex items-start gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/12 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                <Store className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
              </span>
              <div>
                <h2
                  id="catalog-empty-heading"
                  className="text-lg font-bold tracking-tight text-[var(--text-primary)]"
                >
                  Danh mục sản phẩm đang được cập nhật
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400 sm:text-sm">
                  Các gói License Key và công cụ mới đang được đồng bộ lên hệ thống. Vui lòng xem lại sau hoặc liên hệ bộ phận hỗ trợ.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/store"
                className="group/cta inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-[var(--accent-solid)] px-4 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition hover:opacity-95"
              >
                <span>Xem cửa hàng</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover/cta:translate-x-0.5" aria-hidden="true" />
              </Link>
              <Link
                href="/support"
                className="vault-surface inline-flex min-h-11 shrink-0 whitespace-nowrap items-center rounded-lg border border-white/[0.08] bg-[var(--bg-primary)] px-4 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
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
    } else if (showcasePool.length === 0) {
      if (data.totalProductsCount === 0) {
        catalogSection = (
          <section
            aria-labelledby="featured-products-heading"
            className="mx-auto max-w-7xl px-4 py-6 sm:px-6"
          >
            <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] px-5 py-4 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <h2
                  id="featured-products-heading"
                  className="text-sm font-semibold text-[var(--text-primary)] sm:text-base"
                >
                  Cửa hàng đang chuẩn bị danh mục mở bán mới
                </h2>
                <p className="mt-0.5 text-xs text-zinc-400">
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
    } else {
      catalogSection = (
        <HomeProductShowcaseTabs
          products={showcasePool}
          categories={data.categories}
          totalProductsCount={data.totalProductsCount}
          eyebrow={content.featured_eyebrow}
          title={content.featured_title}
          referenceNowMs={data.snapshotAtMs}
        />
      );
    }
  }

  return (
    <>
      {trendingProducts.length > 0 && (
        <HomeScrollReveal>
          <section
            aria-labelledby="trending-products-heading"
            data-testid="home-trending-section"
            className="mx-auto max-w-7xl px-4 py-8 sm:px-6"
          >
            <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-400">
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Được săn đón nhiều nhất</span>
                </p>
                <h2
                  id="trending-products-heading"
                  className="mt-1 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
                >
                  Sản phẩm thịnh hành
                </h2>
              </div>

              <Link
                href="/store?sort=best_selling"
                className="group/link vault-card inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[var(--bg-secondary)] px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:border-amber-400/40 hover:text-white"
              >
                <span>Xem bán chạy nhất</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover/link:translate-x-0.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {trendingProducts.map((product) => (
                <ProductCard
                  key={`trending-${product.id}`}
                  product={product}
                  categoryName={
                    product.category_id
                      ? (categoryNameMap.get(product.category_id) ?? null)
                      : null
                  }
                  referenceNowMs={data.snapshotAtMs}
                />
              ))}
            </div>
          </section>
        </HomeScrollReveal>
      )}

      {catalogSection && <HomeScrollReveal>{catalogSection}</HomeScrollReveal>}

      {(!isCatalogEmpty || topUsers.length > 0) && (
        <HomeScrollReveal delay={0.05}>
          <section
            aria-labelledby="top-users-heading"
            data-testid="home-top-users-section"
            className="cv-section content-visibility-auto mx-auto max-w-7xl px-4 py-8 sm:px-6"
          >
          <div className="vault-card rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] p-5 sm:p-7">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-400">
                  <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Bảng xếp hạng thành viên</span>
                </p>
                <h2
                  id="top-users-heading"
                  className="mt-1 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
                >
                  Top User Nổi Bật
                </h2>
              </div>
              <p className="text-xs text-zinc-400">
                Vinh danh thành viên có nhiều đơn hàng hoàn tất nhất
              </p>
            </div>

            {topUsers.length === 0 ? (
              <div className="vault-surface flex flex-col items-start justify-between gap-3 rounded-xl border border-white/[0.08] bg-[var(--bg-primary)]/85 px-4 py-4 text-xs text-zinc-400 sm:flex-row sm:items-center">
                <span>
                  Chưa có dữ liệu xếp hạng công khai — hoàn tất đơn hàng đầu tiên để lên bảng Top User.
                </span>
                <Link
                  href="/store"
                  className="group/cta inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-1.5 font-semibold text-amber-200 transition hover:bg-amber-500/20"
                >
                  <span>Mua ngay</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover/cta:translate-x-0.5" aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {topUsers.map((entry) => {
                  const rankBadgeClass =
                    entry.rank_position === 1
                      ? "border-amber-400/55 bg-amber-500/20 text-amber-200 shadow-[inset_0_1px_0_rgba(251,191,36,0.28)]"
                      : entry.rank_position === 2
                        ? "border-slate-300/45 bg-slate-400/15 text-slate-200 shadow-[inset_0_1px_0_rgba(226,232,240,0.22)]"
                        : entry.rank_position === 3
                          ? "border-orange-400/45 bg-orange-500/15 text-orange-200 shadow-[inset_0_1px_0_rgba(251,146,60,0.22)]"
                          : "border-indigo-400/30 bg-indigo-500/15 text-indigo-200";
                  const rankCardSurfaceClass =
                    entry.rank_position === 1
                      ? "border-amber-400/35 bg-gradient-to-br from-amber-500/[0.09] via-[var(--bg-primary)]/95 to-[var(--bg-primary)]/90 shadow-[inset_0_1px_0_rgba(251,191,36,0.18)]"
                      : entry.rank_position === 2
                        ? "border-slate-300/25 bg-gradient-to-br from-slate-300/[0.07] via-[var(--bg-primary)]/95 to-[var(--bg-primary)]/90 shadow-[inset_0_1px_0_rgba(226,232,240,0.14)]"
                        : entry.rank_position === 3
                          ? "border-orange-400/25 bg-gradient-to-br from-orange-500/[0.07] via-[var(--bg-primary)]/95 to-[var(--bg-primary)]/90 shadow-[inset_0_1px_0_rgba(251,146,60,0.14)]"
                          : "vault-surface border-white/[0.08] bg-[var(--bg-primary)]/90";
                  return (
                    <article
                      key={`${entry.rank_position}-${entry.username}`}
                      className={`vault-card flex items-center justify-between gap-3 rounded-xl border p-4 ${rankCardSurfaceClass}`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border font-mono text-sm font-bold tabular-nums ${rankBadgeClass}`}
                        >
                          {entry.rank_position === 1 ? (
                            <Crown className="h-4 w-4 text-amber-300" aria-hidden="true" />
                          ) : (
                            `#${entry.rank_position}`
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-mono text-sm font-bold text-white">
                            @{entry.username}
                          </p>
                          <p className="text-[11px] text-zinc-400 tabular-nums">
                            {entry.completed_orders} đơn hoàn tất · {entry.total_items} SP
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-text)]">
                        {entry.tier_label}
                      </span>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </HomeScrollReveal>
      )}

      {showRecentReviews && (!isCatalogEmpty || recentReviews.length > 0) && (
        <HomeScrollReveal>
          <section
            aria-labelledby="recent-reviews-heading"
            className="cv-section content-visibility-auto mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10"
          >
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              {content.reviews_eyebrow && (
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                  {content.reviews_eyebrow}
                </p>
              )}
              <h2
                id="recent-reviews-heading"
                className="mt-1 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
              >
                {content.reviews_title}
              </h2>
            </div>
            <VerifiedBuyerBadge />
          </div>

          {recentReviews.length === 0 ? (
            <div className="vault-card rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] px-5 py-6 text-xs text-zinc-400 sm:text-sm">
              Các đánh giá gắn nhãn “Đã mua” từ khách đã nhận key và hoàn tất đơn hàng sẽ được hiển thị công khai tại đây sau khi duyệt.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {recentReviews.map((review) => (
                <article
                  key={review.id}
                  className="vault-card commercial-card-glow flex flex-col justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] p-5"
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
                                : "text-zinc-700"
                            }`}
                            aria-hidden="true"
                          />
                        ))}
                      </div>
                      <time
                        dateTime={review.created_at}
                        className="font-mono text-[11px] text-zinc-400 tabular-nums"
                      >
                        {formatReviewDate(review.created_at)}
                      </time>
                    </div>

                    <p className="line-clamp-3 text-sm leading-relaxed text-zinc-200">
                      {review.comment}
                    </p>
                  </div>

                  <div className="vault-surface flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[var(--bg-primary)]/70 px-3 py-2.5 text-xs">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate font-medium text-zinc-300">
                        {review.reviewerLabel}
                      </span>
                      <VerifiedBuyerBadge />
                    </div>
                    <Link
                      href={`/store/${encodeURIComponent(review.product_slug)}`}
                      className="truncate font-semibold text-[var(--accent-text)] hover:underline"
                    >
                      {review.product_name}
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
          </section>
        </HomeScrollReveal>
      )}
    </>
  );
}

const HOW_IT_WORKS_ICONS = [Wallet, KeyRound, CheckCircle2, Sparkles] as const;

function isSafeMediaSrc(url: string | null | undefined): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    return new URL(trimmed).protocol === "https:";
  } catch {
    return false;
  }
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

      {/* 1. Flagship Obsidian Vault Hero Stage */}
      {sections.show_hero && (
        <section className="commercial-grid-bg relative overflow-hidden border-b border-white/[0.08]">
          {sections.show_neon_particles && <NeonParticles />}

          {/* Multi-layer ambient focal spotlight behind the right interactive terminal */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden"
          >
            <div
              className="absolute -top-24 right-[-8%] h-[420px] w-[520px] rounded-full opacity-45 blur-3xl"
              style={{
                background:
                  "radial-gradient(circle, color-mix(in srgb, var(--accent-primary) 34%, transparent) 0%, transparent 72%)",
              }}
            />
            <div
              className="absolute bottom-[-18%] right-[8%] h-[340px] w-[420px] rounded-full opacity-35 blur-3xl"
              style={{
                background:
                  "radial-gradient(circle, color-mix(in srgb, var(--accent-secondary) 28%, transparent) 0%, transparent 70%)",
              }}
            />
          </div>

          <div className="relative z-10 mx-auto grid max-w-7xl items-center gap-8 px-4 py-9 sm:gap-10 sm:px-6 sm:py-13 lg:grid-cols-12 lg:py-16">
            <div
              className={`min-w-0 space-y-5 sm:space-y-6 ${
                showRightPanel ? "lg:col-span-7" : "lg:col-span-10"
              }`}
            >
              <div className="vault-surface inline-flex max-w-full items-center gap-2 rounded-full border border-[var(--accent-primary)]/35 bg-[var(--bg-secondary)]/90 px-3.5 py-1.5 text-xs font-medium text-[var(--accent-text)] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    isCatalogEmpty
                      ? "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.55)]"
                      : "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.65)]"
                  }`}
                />
                <span className="truncate sm:whitespace-normal">
                  {isCatalogEmpty
                    ? "Cổng Sản Phẩm Số Chính Thức · Đang Cập Nhật Mở Bán"
                    : settings.hero.badge}
                </span>
              </div>

              <h1 className="text-balance text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-5xl sm:leading-[1.08] lg:text-[3.25rem]">
                {settings.hero.title}
              </h1>

              <p className="max-w-2xl text-pretty text-sm leading-relaxed text-zinc-300 sm:text-base">
                {settings.hero.subtitle}
              </p>

              {isCatalogEmpty && (
                <p className="inline-flex items-center gap-2 rounded-xl border border-amber-400/25 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-200">
                  <span>
                    Sắp mở bán · Đang cập nhật danh mục sản phẩm mới (tư vấn{" "}
                    {settings.support.working_hours_start}–
                    {settings.support.working_hours_end} GMT+7)
                  </span>
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-0.5">
                <Link
                  href={
                    isCatalogEmpty
                      ? "/support"
                      : settings.hero.primary_cta_href || "/store"
                  }
                  className="group/cta inline-flex h-11 shrink-0 whitespace-nowrap items-center gap-2 rounded-xl bg-[var(--accent-solid)] px-5 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_12px_28px_-12px_rgba(139,92,246,0.55)] transition hover:opacity-95"
                >
                  <span>
                    {isCatalogEmpty
                      ? "Liên hệ tư vấn mở bán"
                      : settings.hero.primary_cta_label}
                  </span>
                  <ArrowRight
                    className="h-4 w-4 transition-transform duration-200 group-hover/cta:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>

                <Link
                  href={
                    isCatalogEmpty
                      ? "/store"
                      : settings.hero.secondary_cta_href || "/deposit"
                  }
                  className="vault-card inline-flex h-11 shrink-0 whitespace-nowrap items-center gap-2 rounded-xl border border-white/[0.1] bg-[var(--bg-secondary)] px-5 text-sm font-medium text-zinc-100 transition-colors hover:border-white/25 hover:text-white"
                >
                  {isCatalogEmpty ? (
                    <Store
                      className="h-4 w-4 text-[var(--accent-text)]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Wallet
                      className="h-4 w-4 text-[var(--accent-text)]"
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
              <div className="vault-surface grid max-w-xl grid-cols-3 divide-x divide-white/[0.07] rounded-xl border border-white/[0.08] bg-[var(--bg-secondary)]/75">
                {isCatalogEmpty ? (
                  <>
                    <div className="min-w-0 px-2.5 py-2.5 sm:px-3.5 sm:py-3">
                      <div className="flex items-center gap-1 font-mono text-xs font-bold text-[var(--accent-text)] tabular-nums sm:text-sm">
                        <QrCode className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                        <span>VietQR</span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-zinc-400">
                        <span className="sm:hidden">Đối soát QR</span>
                        <span className="hidden sm:inline">Đối soát mã đơn</span>
                      </p>
                    </div>

                    <div className="min-w-0 px-2.5 py-2.5 sm:px-3.5 sm:py-3">
                      <div className="flex items-center gap-1 font-mono text-xs font-bold text-emerald-300 tabular-nums sm:text-sm">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                        <span>1-1</span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-zinc-400">
                        <span className="sm:hidden">Hỗ trợ nhanh</span>
                        <span className="hidden sm:inline">Hỗ trợ trực tiếp</span>
                      </p>
                    </div>

                    <div className="min-w-0 px-2.5 py-2.5 sm:px-3.5 sm:py-3">
                      <div className="flex items-center gap-1 font-mono text-xs font-bold text-zinc-100 tabular-nums sm:text-sm">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                        <span>100%</span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-zinc-400">
                        <span className="sm:hidden">Bảo hành rõ</span>
                        <span className="hidden sm:inline">Bảo hành hóa đơn</span>
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="min-w-0 px-2.5 py-2.5 sm:px-3.5 sm:py-3">
                      <div className="flex items-center gap-1 font-mono text-xs font-bold text-emerald-300 tabular-nums sm:text-sm">
                        <Zap className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                        <span>&lt; 1s</span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-zinc-400">
                        <span className="sm:hidden">Giao tự động</span>
                        <span className="hidden sm:inline">Cấp Key Tự Động</span>
                      </p>
                    </div>

                    <div className="min-w-0 px-2.5 py-2.5 sm:px-3.5 sm:py-3">
                      <div className="flex items-center gap-1 font-mono text-xs font-bold text-[var(--accent-text)] tabular-nums sm:text-sm">
                        <QrCode className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                        <span>VietQR</span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-zinc-400">
                        <span className="sm:hidden">Đối soát QR</span>
                        <span className="hidden sm:inline">Đối Soát Chính Xác</span>
                      </p>
                    </div>

                    <div className="min-w-0 px-2.5 py-2.5 sm:px-3.5 sm:py-3">
                      <div className="flex items-center gap-1 font-mono text-xs font-bold text-zinc-100 tabular-nums sm:text-sm">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                        <span>1-1</span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-zinc-400">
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
                    <div className="vault-card group overflow-hidden rounded-2xl border border-white/[0.1] bg-[var(--bg-secondary)] shadow-2xl shadow-black/50">
                      <div className="relative aspect-[16/10] w-full overflow-hidden">
                        <Image
                          src={safeBannerUrl}
                          alt={
                            settings.hero.banner_caption || settings.hero.title
                          }
                          fill
                          priority
                          unoptimized={!canOptimizeNextImageSrc(safeBannerUrl)}
                          sizes="(max-width: 1024px) 100vw, 42vw"
                          className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                        />
                      </div>
                      {settings.hero.banner_caption && (
                        <div className="border-t border-white/[0.08] bg-[var(--bg-primary)]/90 px-4 py-3 text-xs font-medium text-zinc-200">
                          {settings.hero.banner_caption}
                        </div>
                      )}
                    </div>
                  )
                ) : rightPanelMode === "video_loop" ? (
                  <HeroWorkflowVideoPanel
                    videoUrl={settings.hero.video_url}
                    posterUrl={settings.hero.video_poster_url}
                    caption={settings.hero.banner_caption}
                  />
                ) : (
                  <HeroLivePreview
                    videoUrl={settings.hero.video_url}
                    posterUrl={settings.hero.video_poster_url}
                  />
                )}
              </div>
            )}
          </div>
        </section>
      )}

      <HomeLoopMarquee
        trendingProducts={homeSnapshot.trendingProducts}
        workingHoursStart={settings.support.working_hours_start}
        workingHoursEnd={settings.support.working_hours_end}
      />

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

      {/* 2. Single Buying Guide */}
      {sections.show_how_it_works && content.how_it_works_steps.length > 0 && (
        <HomeScrollReveal>
          <section
            aria-labelledby="how-it-works-heading"
            className="cv-section content-visibility-auto mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-9"
          >
          <div className="vault-card rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] p-5 sm:p-7">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                {content.how_it_works_eyebrow && (
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                    {content.how_it_works_eyebrow}
                  </p>
                )}
                <h2
                  id="how-it-works-heading"
                  className="mt-1 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
                >
                  {content.how_it_works_title}
                </h2>
              </div>
              <p className="text-xs text-zinc-400">
                Hỗ trợ trực tiếp {settings.support.working_hours_start}–{settings.support.working_hours_end} (GMT+7)
              </p>
            </div>

            <div className="grid gap-3.5 sm:gap-5 md:grid-cols-3">
              {content.how_it_works_steps.map((item, idx) => {
                const StepIcon =
                  HOW_IT_WORKS_ICONS[idx % HOW_IT_WORKS_ICONS.length]!;
                const stepNum = `0${idx + 1}`;
                return (
                  <div
                    key={`${stepNum}-${item.title}`}
                    className="vault-surface relative rounded-xl border border-white/[0.08] bg-[var(--bg-primary)]/85 p-4 transition-colors hover:border-white/[0.16] sm:p-5"
                  >
                    <div className="mb-3 flex items-center justify-between sm:mb-4">
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/12 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                        <StepIcon
                          className="h-4 w-4 text-[var(--accent-text)]"
                          aria-hidden="true"
                        />
                      </span>
                      <span className="rounded-md border border-white/[0.08] bg-[var(--bg-secondary)] px-2 py-0.5 font-mono text-[11px] font-bold text-zinc-300 tabular-nums">
                        BƯỚC {stepNum}
                      </span>
                    </div>
                    <h3 className="text-base font-semibold text-[var(--text-primary)]">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
          </section>
        </HomeScrollReveal>
      )}

      {/* 3 & 4. Unified Product List + Verified "Đã mua" Reviews */}
      {(sections.show_featured_products ||
        sections.show_newest_products ||
        sections.show_recent_reviews) && (
        <Suspense
          fallback={
            <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-80 animate-pulse rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)]"
                  />
                ))}
              </div>
            </section>
          }
        >
          <HomeCatalogSections
            showCatalog={sections.show_featured_products || sections.show_newest_products}
            showRecentReviews={sections.show_recent_reviews}
            isCatalogEmpty={isCatalogEmpty}
            content={content}
            prefetchedSnapshot={homeSnapshot}
          />
        </Suspense>
      )}

      {/* 5. Commercial FAQ */}
      {sections.show_faq && (
        <HomeScrollReveal>
          <div className="cv-section content-visibility-auto">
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

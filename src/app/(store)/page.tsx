import {
  ArrowRight,
  CheckCircle2,
  Gift,
  Headphones,
  KeyRound,
  Layers,
  Link2,
  ShieldCheck,
  Sparkles,
  Star,
  Store,
  Wallet,
  Zap,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { CommercialFaqSection } from "@/components/store/CommercialFaqSection";
import {
  HeroLivePreview,
  HeroWorkflowVideoPanel,
} from "@/components/store/HeroLivePreview";
import { HeroShowcase } from "@/components/store/HeroShowcase";
import { NeonParticles } from "@/components/store/NeonParticles";
import { ProductCard } from "@/components/store/ProductCard";
import { getHomeCatalogSnapshot } from "@/lib/catalog/store-catalog";
import {
  buildAbsoluteUrl,
  getSiteBaseUrl,
  serializeJsonLd,
} from "@/lib/seo/site-url";
import { getSiteSettings } from "@/lib/settings/site-settings";
import type { StorefrontContent } from "@/lib/validation/settings";

function formatReviewDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "medium",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

async function HomeCatalogSections({
  showFeatured,
  showFree,
  showNewest,
  showRecentReviews,
  content,
}: {
  showFeatured: boolean;
  showFree: boolean;
  showNewest: boolean;
  showRecentReviews: boolean;
  content: StorefrontContent;
}) {
  const data = await getHomeCatalogSnapshot();
  const categoryMap = new Map(data.categories.map((c) => [c.id, c.name]));

  if (!data.configured) {
    if (!showFeatured && !showFree && !showNewest) {
      return null;
    }

    return (
      <section
        aria-labelledby="catalog-empty-heading"
        className="mx-auto max-w-7xl px-4 py-10 sm:px-6"
      >
        <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] p-6 sm:flex-row sm:items-center sm:p-8">
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/12">
              <Store className="h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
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
              className="inline-flex h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 text-xs font-semibold text-white transition hover:brightness-110"
            >
              <span>Xem cửa hàng</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link
              href="/support"
              className="inline-flex h-10 shrink-0 whitespace-nowrap items-center rounded-lg border border-white/[0.08] bg-[var(--bg-primary)] px-4 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
            >
              Trung tâm hỗ trợ
            </Link>
          </div>
        </div>
      </section>
    );
  }

  if (data.error) {
    return (
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <ErrorState
          title="Không tải được sản phẩm"
          message={data.error}
          showHomeLink={false}
        />
      </section>
    );
  }

  return (
    <>
      {showFeatured && (
        <section
          aria-labelledby="featured-products-heading"
          className="mx-auto max-w-7xl px-4 py-10 sm:px-6"
        >
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              {content.featured_eyebrow && (
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
                  {content.featured_eyebrow}
                </p>
              )}
              <h2
                id="featured-products-heading"
                className="mt-1 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
              >
                {content.featured_title}
              </h2>
            </div>

            <Link
              href="/store"
              className="inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[var(--bg-secondary)] px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/20 hover:text-white"
            >
              <span>
                Xem tất cả ({data.totalProductsCount})
              </span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {data.categories.length > 0 && (
            <div className="mb-6 flex-balance-row gap-2">
              {data.categories.map((cat) => (
                <Link
                  key={cat.id}
                  href={`/store?category=${encodeURIComponent(cat.slug)}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[var(--bg-secondary)] px-3.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-[var(--accent-primary)]/50 hover:text-white"
                >
                  <Layers className="h-3 w-3 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>{cat.name}</span>
                </Link>
              ))}
            </div>
          )}

          {data.featuredProducts.length === 0 ? (
            <EmptyState
              title="Chưa có sản phẩm nổi bật"
              description="Các sản phẩm nổi bật sẽ sớm được cập nhật tại đây."
              actionLabel="Khám phá cửa hàng"
              actionHref="/store"
            />
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {data.featuredProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  categoryName={
                    product.category_id
                      ? categoryMap.get(product.category_id) ?? null
                      : null
                  }
                />
              ))}
            </div>
          )}
        </section>
      )}

      {showFree && data.freeProducts.length > 0 && (
        <section
          aria-labelledby="free-products-heading"
          className="cv-section mx-auto max-w-7xl px-4 py-10 sm:px-6"
        >
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              {content.free_eyebrow && (
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                  <Gift className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{content.free_eyebrow}</span>
                </p>
              )}
              <h2
                id="free-products-heading"
                className="mt-1 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
              >
                {content.free_title}
              </h2>
              {content.free_subtitle && (
                <p className="mt-1 text-xs text-zinc-400">
                  {content.free_subtitle}
                </p>
              )}
            </div>

            <Link
              href="/store?mode=free"
              className="inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 text-xs font-medium text-emerald-200 transition-colors hover:border-emerald-400/60 hover:text-white"
            >
              <span>Xem tất cả key miễn phí</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {data.freeProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                categoryName={
                  product.category_id
                    ? categoryMap.get(product.category_id) ?? null
                    : null
                }
              />
            ))}
          </div>
        </section>
      )}

      {showNewest && data.newestProducts.length > 0 && (
        <section
          aria-labelledby="newest-products-heading"
          className="cv-section mx-auto max-w-7xl px-4 py-10 sm:px-6"
        >
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              {content.newest_eyebrow && (
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                  {content.newest_eyebrow}
                </p>
              )}
              <h2
                id="newest-products-heading"
                className="mt-1 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
              >
                {content.newest_title}
              </h2>
            </div>

            <Link
              href="/store?sort=newest"
              className="inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[var(--bg-secondary)] px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/20 hover:text-white"
            >
              <span>Xem sản phẩm mới</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {data.newestProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                categoryName={
                  product.category_id
                    ? categoryMap.get(product.category_id) ?? null
                    : null
                }
              />
            ))}
          </div>
        </section>
      )}

      {showRecentReviews && data.recentReviews.length > 0 && (
        <section
          aria-labelledby="recent-reviews-heading"
          className="cv-section mx-auto max-w-7xl px-4 py-10 sm:px-6"
        >
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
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
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.recentReviews.map((review) => (
              <article
                key={review.id}
                className="commercial-card-glow flex flex-col justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] p-5"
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
                      className="font-mono text-[11px] text-zinc-500"
                    >
                      {formatReviewDate(review.created_at)}
                    </time>
                  </div>

                  <p className="line-clamp-3 text-sm leading-relaxed text-zinc-200">
                    {review.comment}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3 text-xs">
                  <span className="truncate font-medium text-zinc-400">
                    {review.reviewerLabel}
                  </span>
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
      )}
    </>
  );
}

const TRUST_ICONS = [Zap, Wallet, ShieldCheck, Headphones] as const;
const HOW_IT_WORKS_ICONS = [Wallet, KeyRound, CheckCircle2, Sparkles] as const;
const HERO_HIGHLIGHT_ICONS = [KeyRound, Link2, ShieldCheck, Sparkles] as const;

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
  const settings = await getSiteSettings();
  const sections = settings.homepage_sections;
  const content = settings.storefront_content;
  const rightPanelMode = settings.hero.right_panel_mode ?? "live_preview";
  const safeBannerUrl = isSafeMediaSrc(settings.hero.banner_image_url)
    ? settings.hero.banner_image_url
    : null;
  const showRightPanel = rightPanelMode !== "hidden";

  const baseUrl = getSiteBaseUrl();
  const logoAbs = isSafeMediaSrc(settings.logo_url)
    ? settings.logo_url.startsWith("/")
      ? buildAbsoluteUrl(settings.logo_url)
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
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(siteJsonLd),
        }}
      />
      {sections.show_hero && (
        <section className="commercial-grid-bg relative overflow-hidden border-b border-white/[0.08]">
          {sections.show_neon_particles && <NeonParticles />}

          <div className="relative z-10 mx-auto grid max-w-7xl items-center gap-10 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-12 lg:py-16">
            <div
              className={`min-w-0 space-y-5 ${
                showRightPanel ? "lg:col-span-7" : "lg:col-span-10"
              }`}
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--accent-primary)]/30 bg-[var(--bg-secondary)] px-3.5 py-1.5 text-xs font-medium text-violet-200">
                <Sparkles
                  className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                  aria-hidden="true"
                />
                <span>{settings.hero.badge}</span>
              </div>

              <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-5xl sm:leading-[1.12]">
                {settings.hero.title}
              </h1>

              <p className="max-w-2xl text-sm leading-relaxed text-zinc-300 sm:text-base">
                {settings.hero.subtitle}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href={settings.hero.primary_cta_href || "/store"}
                  className="inline-flex h-11 shrink-0 whitespace-nowrap items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-5 text-sm font-semibold text-white transition hover:brightness-110"
                >
                  <span>{settings.hero.primary_cta_label}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>

                <Link
                  href={settings.hero.secondary_cta_href || "/deposit"}
                  className="inline-flex h-11 shrink-0 whitespace-nowrap items-center gap-2 rounded-xl border border-white/[0.1] bg-[var(--bg-secondary)] px-5 text-sm font-medium text-zinc-100 transition-colors hover:border-white/25"
                >
                  <Wallet className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>{settings.hero.secondary_cta_label}</span>
                </Link>
              </div>

              {settings.hero.highlights.length > 0 && (
                <div className="flex-balance-row items-center gap-2 pt-1">
                  {settings.hero.highlights.map((chip, idx) => {
                    const HighlightIcon =
                      HERO_HIGHLIGHT_ICONS[idx % HERO_HIGHLIGHT_ICONS.length]!;
                    const isFreeChip = idx === 1;
                    return (
                      <span
                        key={`${idx}-${chip}`}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium ${
                          isFreeChip
                            ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-200"
                            : "border-white/[0.08] bg-[var(--bg-secondary)] text-zinc-300"
                        }`}
                      >
                        <HighlightIcon
                          className={`h-3.5 w-3.5 ${
                            isFreeChip
                              ? "text-emerald-400"
                              : "text-[var(--accent-primary)]"
                          }`}
                          aria-hidden="true"
                        />
                        <span>{chip}</span>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {showRightPanel && (
              <div className="min-w-0 lg:col-span-5">
                {rightPanelMode === "custom_banner" && safeBannerUrl ? (
                  wrapWithOptionalLink(
                    settings.hero.banner_href,
                    <div className="group overflow-hidden rounded-2xl border border-white/[0.1] bg-[var(--bg-secondary)] shadow-2xl shadow-black/50">
                      <div className="relative aspect-[16/10] w-full overflow-hidden">
                        <Image
                          src={safeBannerUrl}
                          alt={
                            settings.hero.banner_caption || settings.hero.title
                          }
                          fill
                          unoptimized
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

      {sections.show_trust_bar && content.trust_items.length > 0 && (
        <section
          aria-label="Ưu điểm nền tảng"
          className="border-b border-white/[0.08] bg-[var(--bg-secondary)]/45"
        >
          <div className="mx-auto grid max-w-7xl gap-4 px-4 py-7 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
            {content.trust_items.map((item, idx) => {
              const TrustIcon = TRUST_ICONS[idx % TRUST_ICONS.length]!;
              return (
                <div
                  key={`${idx}-${item.title}`}
                  className="flex items-start gap-3 rounded-xl border border-white/[0.08] bg-[var(--bg-primary)]/75 p-4"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-primary)]/25 bg-[var(--accent-primary)]/12">
                    <TrustIcon
                      className="h-4 w-4 text-[var(--accent-primary)]"
                      aria-hidden="true"
                    />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      {item.title}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                      {item.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {(sections.show_featured_products ||
        sections.show_free_products ||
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
            showFeatured={sections.show_featured_products}
            showFree={sections.show_free_products}
            showNewest={sections.show_newest_products}
            showRecentReviews={sections.show_recent_reviews}
            content={content}
          />
        </Suspense>
      )}

      {sections.show_how_it_works && content.how_it_works_steps.length > 0 && (
        <section
          aria-labelledby="how-it-works-heading"
          className="cv-section mx-auto max-w-7xl px-4 py-10 sm:px-6"
        >
          <div className="rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] p-6 sm:p-8">
            <div className="mb-7 max-w-xl">
              {content.how_it_works_eyebrow && (
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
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

            <div className="grid gap-5 md:grid-cols-3">
              {content.how_it_works_steps.map((item, idx) => {
                const StepIcon =
                  HOW_IT_WORKS_ICONS[idx % HOW_IT_WORKS_ICONS.length]!;
                const stepNum = `0${idx + 1}`;
                return (
                  <div
                    key={`${stepNum}-${item.title}`}
                    className="rounded-xl border border-white/[0.08] bg-[var(--bg-primary)]/85 p-5"
                  >
                    <div className="mb-4 flex items-center justify-between">
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--accent-primary)]/25 bg-[var(--accent-primary)]/12">
                        <StepIcon
                          className="h-4 w-4 text-[var(--accent-primary)]"
                          aria-hidden="true"
                        />
                      </span>
                      <span className="font-mono text-xs font-bold text-zinc-500">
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
      )}

      {sections.show_character_showcase && (
        <HeroShowcase
          slots={settings.character_slots}
          eyebrow={content.showcase_eyebrow}
          title={content.showcase_title}
          description={content.showcase_description}
        />
      )}

      {sections.show_faq && (
        <div className="cv-section">
          <CommercialFaqSection
            items={settings.faq_items}
            supportEmail={settings.support.email}
            discordUrl={settings.support.discord_url}
            eyebrow={content.faq_eyebrow}
            title={content.faq_title}
            description={content.faq_description}
          />
        </div>
      )}

      {sections.show_bottom_cta && (
        <section
          aria-labelledby="bottom-cta-heading"
          className="cv-section mx-auto max-w-7xl px-4 pt-4 sm:px-6"
        >
          <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] p-6 sm:p-8">
            <div className="relative flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
              <div className="max-w-2xl space-y-2">
                {content.bottom_cta.eyebrow && (
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
                    {content.bottom_cta.eyebrow}
                  </p>
                )}
                <h2
                  id="bottom-cta-heading"
                  className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
                >
                  {content.bottom_cta.title}
                </h2>
                {content.bottom_cta.description && (
                  <p className="text-xs leading-relaxed text-zinc-300 sm:text-sm">
                    {content.bottom_cta.description}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href={content.bottom_cta.primary_cta_href || "/store"}
                  className="inline-flex h-11 shrink-0 whitespace-nowrap items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-5 text-sm font-semibold text-white transition hover:brightness-110"
                >
                  <span>{content.bottom_cta.primary_cta_label}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href={content.bottom_cta.secondary_cta_href || "/deposit"}
                  className="inline-flex h-11 shrink-0 whitespace-nowrap items-center gap-2 rounded-xl border border-white/[0.1] bg-[var(--bg-primary)] px-5 text-sm font-medium text-zinc-100 transition-colors hover:border-white/25"
                >
                  <Wallet className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>{content.bottom_cta.secondary_cta_label}</span>
                </Link>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

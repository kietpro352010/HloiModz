import {
  ArrowRight,
  CheckCircle2,
  Database as DatabaseIcon,
  Gift,
  Headphones,
  KeyRound,
  Layers,
  Link2,
  ShieldCheck,
  Sparkles,
  Star,
  Terminal,
  Wallet,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { CommercialFaqSection } from "@/components/store/CommercialFaqSection";
import { HeroLivePreview } from "@/components/store/HeroLivePreview";
import { HeroShowcase } from "@/components/store/HeroShowcase";
import { NeonParticles } from "@/components/store/NeonParticles";
import { ProductCard } from "@/components/store/ProductCard";
import { getHomeCatalogSnapshot } from "@/lib/catalog/store-catalog";
import { getSiteSettings } from "@/lib/settings/site-settings";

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
  showNewest,
  showRecentReviews,
}: {
  showFeatured: boolean;
  showNewest: boolean;
  showRecentReviews: boolean;
}) {
  const data = await getHomeCatalogSnapshot();
  const categoryMap = new Map(data.categories.map((c) => [c.id, c.name]));

  if (!data.configured) {
    if (!showFeatured && !showNewest) {
      return null;
    }

    return (
      <section
        aria-labelledby="developer-setup-heading"
        className="mx-auto max-w-6xl px-4 py-12 sm:px-6"
      >
        <div className="rounded-2xl border border-[var(--accent-primary)]/30 bg-[var(--bg-secondary)] p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15">
                <DatabaseIcon className="h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
              </span>
              <div>
                <p className="font-mono text-xs uppercase tracking-widest text-[var(--accent-primary)]">
                  Developer Setup
                </p>
                <h2
                  id="developer-setup-heading"
                  className="mt-1 text-xl font-bold tracking-tight text-[var(--text-primary)]"
                >
                  Kết Nối Supabase Để Kích Hoạt Danh Mục Sản Phẩm
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Môi trường hiện tại chưa thiết lập{" "}
                  <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-slate-200">
                    NEXT_PUBLIC_SUPABASE_URL
                  </code>{" "}
                  và{" "}
                  <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-slate-200">
                    NEXT_PUBLIC_SUPABASE_ANON_KEY
                  </code>
                  .
                </p>
              </div>
            </div>

            <Link
              href="/store"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-[var(--bg-primary)] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-[var(--accent-primary)]/50 hover:text-white"
            >
              <span>Mở trang cửa hàng</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-[var(--bg-primary)]/80 p-4">
              <div className="mb-2 flex items-center gap-2 font-mono text-xs font-semibold text-[var(--accent-primary)]">
                <Terminal className="h-4 w-4" aria-hidden="true" />
                <span>BƯỚC 01</span>
              </div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Khởi tạo Schema &amp; RPC
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Chạy file{" "}
                <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-slate-200">
                  supabase/full-setup.sql
                </code>{" "}
                trong SQL Editor để tạo bảng, RLS, views và các hàm giao dịch nguyên tử.
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[var(--bg-primary)]/80 p-4">
              <div className="mb-2 flex items-center gap-2 font-mono text-xs font-semibold text-[var(--accent-secondary)]">
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                <span>BƯỚC 02</span>
              </div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Cấu hình biến môi trường
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Điền khóa kết nối Supabase, ZaloPay Sandbox/Production và Redis vào{" "}
                <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-slate-200">
                  .env.local
                </code>
                .
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[var(--bg-primary)]/80 p-4">
              <div className="mb-2 flex items-center gap-2 font-mono text-xs font-semibold text-emerald-400">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>BƯỚC 03</span>
              </div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Bootstrap Admin đầu tiên
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Đặt{" "}
                <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-slate-200">
                  INITIAL_ADMIN_EMAIL
                </code>{" "}
                và đăng nhập để quản lý sản phẩm, kho key và giao diện từ{" "}
                <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-slate-200">
                  /admin
                </code>
                .
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (data.error) {
    return (
      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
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
          className="mx-auto max-w-6xl px-4 py-12 sm:px-6"
        >
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono text-xs uppercase tracking-widest text-[var(--accent-primary)]">
                Sản phẩm nổi bật
              </p>
              <h2
                id="featured-products-heading"
                className="mt-1 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
              >
                License Key Được Quan Tâm Nhất
              </h2>
            </div>

            <Link
              href="/store"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-[var(--accent-primary)]/50 hover:text-white"
            >
              <span>
                Xem tất cả ({data.totalProductsCount})
              </span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {data.categories.length > 0 && (
            <div className="mb-6 flex flex-wrap gap-2">
              {data.categories.map((cat) => (
                <Link
                  key={cat.id}
                  href={`/store?category=${encodeURIComponent(cat.slug)}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-[var(--accent-primary)]/50 hover:text-white"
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
              description="Quản trị viên chưa thêm sản phẩm công khai nào trong cơ sở dữ liệu."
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

      {data.freeProducts.length > 0 && (
        <section
          aria-labelledby="free-products-heading"
          className="mx-auto max-w-6xl px-4 py-12 sm:px-6"
        >
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-widest text-emerald-400">
                <Gift className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Miễn phí · Không cần đăng nhập</span>
              </p>
              <h2
                id="free-products-heading"
                className="mt-1 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
              >
                Kho Key Miễn Phí &amp; Vượt Link
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Không cần đăng nhập · Không lưu lịch sử
              </p>
            </div>

            <Link
              href="/store?mode=free"
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-200 transition-colors hover:border-emerald-400/60 hover:text-white"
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
          className="mx-auto max-w-6xl px-4 py-12 sm:px-6"
        >
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono text-xs uppercase tracking-widest text-[var(--accent-secondary)]">
                Mới cập nhật
              </p>
              <h2
                id="newest-products-heading"
                className="mt-1 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
              >
                Sản Phẩm Mới Cập Nhật
              </h2>
            </div>

            <Link
              href="/store?sort=newest"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-[var(--accent-secondary)]/50 hover:text-white"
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
          className="mx-auto max-w-6xl px-4 py-12 sm:px-6"
        >
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono text-xs uppercase tracking-widest text-amber-400">
                Phản hồi thực tế
              </p>
              <h2
                id="recent-reviews-heading"
                className="mt-1 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
              >
                Đánh Giá Từ Người Mua Đã Xác Thực
              </h2>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.recentReviews.map((review) => (
              <article
                key={review.id}
                className="commercial-card-glow flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5"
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
                              : "text-slate-700"
                          }`}
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                    <time
                      dateTime={review.created_at}
                      className="font-mono text-[11px] text-slate-500"
                    >
                      {formatReviewDate(review.created_at)}
                    </time>
                  </div>

                  <p className="line-clamp-3 text-sm leading-relaxed text-slate-200">
                    {review.comment}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs">
                  <span className="truncate font-medium text-slate-400">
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

const TRUST_HIGHLIGHTS = [
  {
    icon: Zap,
    title: "Giao Key Trong 1 Giây",
    description: "Hệ thống RPC nguyên tử cấp phát key ngay khi thanh toán ví thành công.",
  },
  {
    icon: Wallet,
    title: "Nạp Ví ZaloPay 24/7",
    description: "Xác thực chữ ký HMAC-SHA256 và đối soát chủ động chống cộng tiền trùng.",
  },
  {
    icon: ShieldCheck,
    title: "Bảo Mật 3 Lớp",
    description: "Proxy session, Server Guard theo quyền chi tiết và Row-Level Security.",
  },
  {
    icon: Headphones,
    title: "Hỗ Trợ Nhanh Chóng",
    description: "Theo dõi hóa đơn, nhật ký giao dịch minh bạch và hỗ trợ kỹ thuật trực tiếp.",
  },
] as const;

const HOW_IT_WORKS_STEPS = [
  {
    step: "01",
    icon: Wallet,
    title: "Đăng ký & Nạp ví ZaloPay",
    description:
      "Tạo tài khoản và quét mã QR ZaloPay để nạp số dư ví nhanh chóng, cập nhật tự động.",
  },
  {
    step: "02",
    icon: KeyRound,
    title: "Chọn gói License Key",
    description:
      "Tìm kiếm theo danh mục, kiểm tra tồn kho key thực tế và thông số chi tiết trước khi mua.",
  },
  {
    step: "03",
    icon: CheckCircle2,
    title: "Nhận key tức thì tại hóa đơn",
    description:
      "Sao chép key, xem hướng dẫn kích hoạt hoặc tải tệp .txt bất cứ lúc nào trong lịch sử đơn hàng.",
  },
] as const;

export default async function HomePage() {
  const settings = await getSiteSettings();
  const sections = settings.homepage_sections;

  return (
    <div className="pb-12">
      {sections.show_hero && (
        <section className="commercial-grid-bg relative overflow-hidden border-b border-white/10">
          <NeonParticles />

          <div className="relative z-10 mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-12 lg:py-20">
            <div className="min-w-0 space-y-6 lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--accent-primary)]/40 bg-[var(--bg-secondary)]/85 px-3.5 py-1.5 text-xs font-medium text-purple-200 backdrop-blur-sm">
                <Sparkles
                  className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                  aria-hidden="true"
                />
                <span>{settings.hero.badge}</span>
              </div>

              <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-5xl sm:leading-[1.12]">
                {settings.hero.title}
              </h1>

              <p className="max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
                {settings.hero.subtitle}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href={settings.hero.primary_cta_href || "/store"}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-purple-950/40 transition-opacity hover:opacity-95"
                >
                  <span>{settings.hero.primary_cta_label}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>

                <Link
                  href={settings.hero.secondary_cta_href || "/deposit"}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 bg-[var(--bg-secondary)]/90 px-5 py-2.5 text-sm font-medium text-slate-100 transition-colors hover:border-[var(--accent-primary)]/50"
                >
                  <Wallet className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>{settings.hero.secondary_cta_label}</span>
                </Link>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[var(--bg-secondary)]/80 px-3 py-1 text-[11px] font-medium text-slate-300">
                  <KeyRound className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>Trả phí tự động &amp; Duyệt tay</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-200">
                  <Link2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Kho Key Free vượt link</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[var(--bg-secondary)]/80 px-3 py-1 text-[11px] font-medium text-slate-300">
                  <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-secondary)]" aria-hidden="true" />
                  <span>Ví ZaloPay &amp; Sổ cái minh bạch</span>
                </span>
              </div>
            </div>

            <div className="min-w-0 lg:col-span-5">
              <HeroLivePreview />
            </div>
          </div>
        </section>
      )}

      {sections.show_trust_bar && (
        <section
          aria-label="Ưu điểm nền tảng"
          className="border-b border-white/10 bg-[var(--bg-secondary)]/50"
        >
          <div className="mx-auto grid max-w-6xl gap-4 px-4 py-8 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
            {TRUST_HIGHLIGHTS.map((item) => (
              <div
                key={item.title}
                className="commercial-card-glow flex items-start gap-3 rounded-2xl border border-white/10 bg-[var(--bg-primary)]/75 p-4"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15">
                  <item.icon
                    className="h-5 w-5 text-[var(--accent-primary)]"
                    aria-hidden="true"
                  />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    {item.title}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {sections.show_character_showcase && (
        <HeroShowcase slots={settings.character_slots} />
      )}

      {(sections.show_featured_products ||
        sections.show_newest_products ||
        sections.show_recent_reviews) && (
        <Suspense
          fallback={
            <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-80 animate-pulse rounded-2xl border border-white/10 bg-[var(--bg-secondary)]"
                  />
                ))}
              </div>
            </section>
          }
        >
          <HomeCatalogSections
            showFeatured={sections.show_featured_products}
            showNewest={sections.show_newest_products}
            showRecentReviews={sections.show_recent_reviews}
          />
        </Suspense>
      )}

      {sections.show_how_it_works && (
        <section
          aria-labelledby="how-it-works-heading"
          className="mx-auto max-w-6xl px-4 py-12 sm:px-6"
        >
          <div className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-6 sm:p-8">
            <div className="mb-8 max-w-xl">
              <p className="font-mono text-xs uppercase tracking-widest text-[var(--accent-secondary)]">
                Quy trình tự động
              </p>
              <h2
                id="how-it-works-heading"
                className="mt-1 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
              >
                Mua &amp; Nhận License Key Trong 3 Bước
              </h2>
            </div>

            <div className="grid gap-5 md:grid-cols-3">
              {HOW_IT_WORKS_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="commercial-card-glow rounded-2xl border border-white/10 bg-[var(--bg-primary)]/80 p-5"
                >
                  <div className="mb-4 flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15">
                      <item.icon
                        className="h-5 w-5 text-[var(--accent-primary)]"
                        aria-hidden="true"
                      />
                    </span>
                    <span className="font-mono text-xs font-bold text-slate-500">
                      BƯỚC {item.step}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-[var(--text-primary)]">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {sections.show_faq && (
        <CommercialFaqSection
          items={settings.faq_items}
          supportEmail={settings.support.email}
          discordUrl={settings.support.discord_url}
        />
      )}

      <section
        aria-labelledby="bottom-cta-heading"
        className="mx-auto max-w-6xl px-4 pt-4 sm:px-6"
      >
        <div className="relative overflow-hidden rounded-2xl border border-[var(--accent-primary)]/35 bg-[var(--bg-secondary)] p-6 sm:p-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[var(--accent-primary)]/15 via-transparent to-[var(--accent-secondary)]/15"
          />
          <div className="relative flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div className="max-w-2xl space-y-2">
              <p className="font-mono text-xs uppercase tracking-widest text-[var(--accent-primary)]">
                Sẵn sàng kích hoạt
              </p>
              <h2
                id="bottom-cta-heading"
                className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
              >
                Chọn Gói License Key Phù Hợp &amp; Nhận Mã Ngay Trong Hóa Đơn
              </h2>
              <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
                Kiểm tra tồn kho key theo thời gian thực, thanh toán bằng số dư ví an toàn và quản lý toàn bộ hóa đơn tập trung.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/store"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-95"
              >
                <span>Khám phá cửa hàng</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/deposit"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 bg-[var(--bg-primary)]/85 px-5 py-2.5 text-sm font-medium text-slate-100 transition-colors hover:border-[var(--accent-primary)]/50"
              >
                <Wallet className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                <span>Nạp ví ZaloPay</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

import { createClient } from "@supabase/supabase-js";
import {
  ArrowRight,
  CheckCircle2,
  Database as DatabaseIcon,
  Headphones,
  KeyRound,
  Layers,
  ShieldCheck,
  Sparkles,
  Wallet,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { HeroShowcase } from "@/components/store/HeroShowcase";
import { NeonParticles } from "@/components/store/NeonParticles";
import { ProductCard } from "@/components/store/ProductCard";
import { getSiteSettings } from "@/lib/settings/site-settings";
import type { Category, Database, ProductPublic } from "@/lib/supabase/types";

interface HomeCatalogData {
  configured: boolean;
  error: string | null;
  categories: Category[];
  featuredProducts: ProductPublic[];
}

async function fetchHomeCatalogData(): Promise<HomeCatalogData> {
  await connection();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return {
      configured: false,
      error: null,
      categories: [],
      featuredProducts: [],
    };
  }

  try {
    const supabase = createClient<Database>(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const [categoriesRes, featuredRes] = await Promise.all([
      supabase
        .from("categories")
        .select("*")
        .eq("is_visible", true)
        .order("sort_order", { ascending: true }),
      supabase
        .from("products_public")
        .select("*")
        .eq("is_visible", true)
        .order("is_featured", { ascending: false })
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false })
        .limit(6),
    ]);

    if (categoriesRes.error || featuredRes.error) {
      return {
        configured: true,
        error: "Không thể tải danh sách sản phẩm nổi bật từ cơ sở dữ liệu.",
        categories: [],
        featuredProducts: [],
      };
    }

    return {
      configured: true,
      error: null,
      categories: categoriesRes.data ?? [],
      featuredProducts: featuredRes.data ?? [],
    };
  } catch {
    return {
      configured: true,
      error: "Kết nối tới máy chủ dữ liệu thất bại.",
      categories: [],
      featuredProducts: [],
    };
  }
}

async function FeaturedProductsSection() {
  const data = await fetchHomeCatalogData();
  const categoryMap = new Map(data.categories.map((c) => [c.id, c.name]));

  return (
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
          <span>Xem tất cả cửa hàng</span>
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

      {!data.configured ? (
        <EmptyState
          icon={DatabaseIcon}
          title="Chưa cấu hình cơ sở dữ liệu"
          description="Cửa hàng chưa kết nối Supabase (thiếu NEXT_PUBLIC_SUPABASE_URL hoặc NEXT_PUBLIC_SUPABASE_ANON_KEY). Vui lòng cấu hình biến môi trường để hiển thị danh mục và sản phẩm thực."
          actionLabel="Mở trang cửa hàng"
          actionHref="/store"
        />
      ) : data.error ? (
        <ErrorState
          title="Không tải được sản phẩm"
          message={data.error}
          showHomeLink={false}
        />
      ) : data.featuredProducts.length === 0 ? (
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
                product.category_id ? categoryMap.get(product.category_id) ?? null : null
              }
            />
          ))}
        </div>
      )}
    </section>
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
      "Sao chép key, xem hướng dẫn kích hoạt hoặc in hóa đơn bất cứ lúc nào trong lịch sử đơn hàng.",
  },
] as const;

export default async function HomePage() {
  const settings = await getSiteSettings();
  const sections = settings.homepage_sections;

  return (
    <div className="pb-12">
      {sections.show_hero && (
        <section className="relative overflow-hidden border-b border-white/10">
          <NeonParticles />

          <div className="relative z-10 mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
            <div className="max-w-3xl space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--accent-primary)]/40 bg-[var(--bg-secondary)]/85 px-3.5 py-1.5 text-xs font-medium text-purple-200 backdrop-blur-sm">
                <Sparkles
                  className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                  aria-hidden="true"
                />
                <span>{settings.hero.badge}</span>
              </div>

              <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-5xl sm:leading-[1.15]">
                {settings.hero.title}
              </h1>

              <p className="max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
                {settings.hero.subtitle}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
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
                className="flex items-start gap-3 rounded-2xl border border-white/10 bg-[var(--bg-primary)]/70 p-4"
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

      {sections.show_featured_products && (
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
          <FeaturedProductsSection />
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
                  className="rounded-2xl border border-white/10 bg-[var(--bg-primary)]/80 p-5"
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
    </div>
  );
}

import { ArrowRight, KeyRound, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BreadcrumbNav } from "@/components/shared/BreadcrumbNav";
import { BlindBagVisualPicker } from "@/components/store/BlindBagVisualPicker";
import { getPublicProductsBySlugs } from "@/lib/catalog/store-catalog";
import { RANDOM_ACC_SLUGS } from "@/lib/game/blind-bag";
import {
  buildPublicSubpageMetadata,
  getSiteBaseUrl,
} from "@/lib/seo/site-url";
import { getSiteSettings } from "@/lib/settings/site-settings";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings();
  const baseUrl = getSiteBaseUrl();
  return buildPublicSubpageMetadata({
    baseUrl,
    storeName: settings.store_name,
    ogImageUrl: settings.og_image_url,
    title: "Xé Túi Mù 8 Túi — Random Acc Blox Fruits (Mini 9K · Pro 29K · Ultra 49K)",
    description:
      "Thử xé túi mù Blox Fruits miễn phí hoặc chọn túi thật nhận TK|MK tự động 24/7 (< 1 giây) tại Shop ZeroxHL.",
    pathname: "/tui-mu",
  });
}

export default async function TuiMuPage() {
  const [products, baseUrl] = await Promise.all([
    getPublicProductsBySlugs(RANDOM_ACC_SLUGS),
    Promise.resolve(getSiteBaseUrl()),
  ]);

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-3 py-4 sm:space-y-6 sm:px-6 sm:py-7">
      <BreadcrumbNav
        baseUrl={baseUrl}
        items={[
          { label: "Trang chủ", href: "/" },
          { label: "Cửa hàng", href: "/store" },
          { label: "Xé Túi Mù Random Acc" },
        ]}
        includeJsonLd
      />

      <header className="vault-card relative overflow-hidden rounded-2xl bg-[var(--bg-secondary)] p-4 sm:p-6">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Giao TK | MK tự động 24/7 · Dưới 1 giây</span>
            </p>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              Xé Túi Mù Random Acc Blox Fruits
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-slate-300 sm:text-sm">
              3 phân khúc minh bạch Mini 9K · Pro 29K · Ultra 49K. Bấm thử xé demo miễn phí để xem trải nghiệm hoặc chọn túi thật nhận tài khoản ngay.
            </p>
          </div>

          <Link
            href="/store#sec-random-acc"
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-700 transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-200"
          >
            <KeyRound className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
            <span>Xem kho Acc tại Cửa hàng</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <BlindBagVisualPicker products={products} />
    </div>
  );
}

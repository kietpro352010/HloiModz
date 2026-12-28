import { ArrowRight, Sparkles, Swords } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BreadcrumbNav } from "@/components/shared/BreadcrumbNav";
import { RaceV4VisualBuilder } from "@/components/store/RaceV4VisualBuilder";
import { getPublicProductsBySlugs } from "@/lib/catalog/store-catalog";
import { RACE_V4_BUILDER_SLUGS } from "@/lib/game/race-v4-builder";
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
    title: "Bộ Chọn Trực Quan Up Tộc V4 & Draco — Blox Fruits",
    description:
      "Chọn trực quan Tộc Blox Fruits (Human, Rabbit, Shark, Angel, Cyborg, Ghoul, Draco), kéo thanh 5 Gear V4, tự động tối ưu giá Combo và đặt cày 1 chạm.",
    pathname: "/up-toc-v4",
  });
}

export default async function UpTocV4BuilderPage() {
  const [products, baseUrl] = await Promise.all([
    getPublicProductsBySlugs(RACE_V4_BUILDER_SLUGS),
    Promise.resolve(getSiteBaseUrl()),
  ]);

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-3 py-4 sm:space-y-6 sm:px-6 sm:py-7">
      <BreadcrumbNav
        baseUrl={baseUrl}
        items={[
          { label: "Trang chủ", href: "/" },
          { label: "Cửa hàng", href: "/store" },
          { label: "Bộ chọn Tộc V4 & Draco" },
        ]}
        includeJsonLd
      />

      <header className="vault-card relative overflow-hidden rounded-2xl bg-[var(--bg-secondary)] p-4 sm:p-6">
        <span
          aria-hidden="true"
          className="home-shimmer-line pointer-events-none absolute inset-x-0 top-0 h-[3px]"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--accent-primary)]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Công cụ tính giá thông minh</span>
            </p>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              Bộ Chọn Trực Quan Up Tộc V4 &amp; Draco
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-slate-300 sm:text-sm">
              Chọn đúng tộc bạn đang chơi, bấm số Gear muốn nâng và đánh dấu các điều kiện chưa có — hệ thống tự động ghép gói Combo tiết kiệm nhất vào Giỏ hàng.
            </p>
          </div>

          <Link
            href="/store/bf-combo-gat-can-full-v4"
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-700 transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-200"
          >
            <Swords className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Trang sản phẩm Nâng Tộc V4</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <RaceV4VisualBuilder products={products} />
    </div>
  );
}

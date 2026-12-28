import { ArrowRight, Store, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BreadcrumbNav } from "@/components/shared/BreadcrumbNav";
import {
  RobloxUtilitiesHub,
  type UtilityGiftCatalogItem,
} from "@/components/store/RobloxUtilitiesHub";
import { BLOX_FRUITS_TEMPLATE_GROUPS } from "@/lib/game/blox-fruits-catalog";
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
    title: "Tiện Ích Roblox & Blox Fruits — Quét Tài Khoản, Check GP & Tính Thuế",
    description:
      "Bộ tiện ích miễn phí tại Shop ZeroxHL: Quét tài khoản Roblox (Avatar, ID, tuổi nick, GamePass công khai), tính thuế Robux 30% 2 chiều, quy đổi Gift 22K/100R$ và máy tính Trade 40% Blox Fruits.",
    pathname: "/tien-ich",
  });
}

function extractRobuxCostFromPackage(pkg: {
  name: string;
  variantLabel: string;
  customSpecs: readonly { label: string; value: string }[];
}): number {
  const sources = [
    pkg.name,
    pkg.variantLabel,
    ...pkg.customSpecs.map((s) => s.value),
  ];
  for (const text of sources) {
    const match = /(\d{1,3}(?:[.,]\d{3})+|\d{2,5})\s*(?:R\$|Robux)/i.exec(text);
    if (match?.[1]) {
      const n = Number.parseInt(match[1].replace(/[.,]/g, ""), 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  return 0;
}

function buildUtilityGiftCatalog(): UtilityGiftCatalogItem[] {
  const items: UtilityGiftCatalogItem[] = [];
  for (const group of BLOX_FRUITS_TEMPLATE_GROUPS) {
    if (group.id !== "bf_gamepass" && group.id !== "bf_perm_fruits") continue;
    const category = group.id === "bf_gamepass" ? "gamepass" : "perm";
    for (const pkg of group.packages) {
      items.push({
        slug: pkg.slug,
        label: pkg.variantLabel || pkg.name,
        category,
        robuxCost: extractRobuxCostFromPackage(pkg),
        priceVnd: pkg.price,
      });
    }
  }
  return items;
}

export default async function TienIchPage() {
  const baseUrl = getSiteBaseUrl();
  const giftCatalogItems = buildUtilityGiftCatalog();

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-3 py-4 sm:space-y-6 sm:px-6 sm:py-7">
      <BreadcrumbNav
        baseUrl={baseUrl}
        items={[
          { label: "Trang chủ", href: "/" },
          { label: "Tiện ích Roblox" },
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
              <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Trung tâm tiện ích miễn phí</span>
            </p>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              Tiện Ích Roblox &amp; Blox Fruits
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-slate-300 sm:text-sm">
              Quét tài khoản Roblox (Avatar, ID, tuổi nick, GamePass), tính thuế Robux 30% hai chiều, tra giá Gift 22K/100R$ và tính chênh lệch Trade 40% trong một chỗ.
            </p>
          </div>

          <Link
            href="/store"
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-700 transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-200"
          >
            <Store className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Mở Cửa hàng</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <Suspense
        fallback={
          <div className="vault-card h-80 animate-pulse rounded-2xl bg-[var(--bg-secondary)]" />
        }
      >
        <RobloxUtilitiesHub giftCatalogItems={giftCatalogItems} />
      </Suspense>
    </div>
  );
}

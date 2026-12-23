import { FileText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BreadcrumbNav } from "@/components/shared/BreadcrumbNav";
import { MarkdownContent } from "@/components/shared/MarkdownContent";
import {
  buildPublicSubpageMetadata,
  resolveRuntimeSiteBaseUrl,
} from "@/lib/seo/site-url";
import { getSiteSettings } from "@/lib/settings/site-settings";

export async function generateMetadata(): Promise<Metadata> {
  const [settings, baseUrl] = await Promise.all([
    getSiteSettings(),
    resolveRuntimeSiteBaseUrl(),
  ]);
  return buildPublicSubpageMetadata({
    baseUrl,
    storeName: settings.store_name,
    ogImageUrl: settings.og_image_url,
    title: "Điều khoản sử dụng",
    description: `Quy định sử dụng tài khoản, ví điện tử và sản phẩm tại ${settings.store_name}.`,
    pathname: "/terms",
  });
}

export default async function TermsPage() {
  const [settings, baseUrl] = await Promise.all([
    getSiteSettings(),
    resolveRuntimeSiteBaseUrl(),
  ]);

  return (
    <div className="mx-auto max-w-4xl space-y-3.5 px-3 py-4 sm:space-y-6 sm:px-6 sm:py-10">
      <BreadcrumbNav
        items={[
          { label: "Trang chủ", href: "/" },
          { label: "Điều khoản sử dụng" },
        ]}
        baseUrl={baseUrl}
        includeJsonLd
      />

      <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3.5 sm:gap-3 sm:pb-6">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 sm:h-11 sm:w-11 sm:rounded-2xl">
          <FileText className="h-4 w-4 text-[var(--accent-text)] sm:h-5 sm:w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h1 className="text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
            Điều khoản sử dụng
          </h1>
          <p className="text-[11px] text-slate-500 sm:text-xs">
            Áp dụng cho toàn bộ dịch vụ phân phối sản phẩm số tại {settings.store_name}.
          </p>
        </div>
      </div>

      <article className="rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-3.5 sm:p-8">
        <MarkdownContent content={settings.policies.terms_md} />
      </article>

      <div className="flex flex-wrap gap-3 text-xs">
        <Link
          href="/privacy"
          className="rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-4 py-2 font-medium text-slate-800 transition-colors hover:border-[var(--accent-primary)]/50"
        >
          Chính sách bảo mật
        </Link>
        <Link
          href="/refund-policy"
          className="rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-4 py-2 font-medium text-slate-800 transition-colors hover:border-[var(--accent-primary)]/50"
        >
          Chính sách hoàn tiền
        </Link>
      </div>
    </div>
  );
}

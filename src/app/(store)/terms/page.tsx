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
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6">
      <BreadcrumbNav
        items={[
          { label: "Trang chủ", href: "/" },
          { label: "Điều khoản sử dụng" },
        ]}
        baseUrl={baseUrl}
        includeJsonLd
      />

      <div className="flex items-center gap-3 border-b border-slate-200 pb-6">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15">
          <FileText className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Điều khoản sử dụng
          </h1>
          <p className="text-xs text-slate-500">
            Áp dụng cho toàn bộ dịch vụ phân phối sản phẩm số tại {settings.store_name}.
          </p>
        </div>
      </div>

      <article className="rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-6 sm:p-8">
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

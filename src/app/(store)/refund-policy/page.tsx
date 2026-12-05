import { RotateCcw } from "lucide-react";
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
    title: "Chính sách hoàn tiền",
    description: `Quy định bảo hành và hoàn tiền vào số dư ví đối với sản phẩm License Key số tại ${settings.store_name}.`,
    pathname: "/refund-policy",
  });
}

export default async function RefundPolicyPage() {
  const [settings, baseUrl] = await Promise.all([
    getSiteSettings(),
    resolveRuntimeSiteBaseUrl(),
  ]);

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6">
      <BreadcrumbNav
        items={[
          { label: "Trang chủ", href: "/" },
          { label: "Chính sách hoàn tiền" },
        ]}
        baseUrl={baseUrl}
        includeJsonLd
      />

      <div className="flex items-center gap-3 border-b border-white/10 pb-6">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15">
          <RotateCcw className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Chính sách hoàn tiền
          </h1>
          <p className="text-xs text-slate-400">
            Quy tắc xử lý hoàn tiền đối với License Key và sản phẩm kỹ thuật số.
          </p>
        </div>
      </div>

      <article className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-6 sm:p-8">
        <MarkdownContent content={settings.policies.refund_md} />

        <div className="mt-6 rounded-xl border border-white/10 bg-[var(--bg-primary)]/80 p-4 text-xs leading-relaxed text-slate-300">
          <p className="font-semibold text-[var(--text-primary)]">
            Lưu ý đặc thù đối với License Key số
          </p>
          <p className="mt-1 text-slate-400">
            Sau khi License Key đã được bàn giao và hiển thị trên hóa đơn, đơn hàng chỉ
            được hoàn tiền về số dư ví khi xác nhận key lỗi kỹ thuật từ nhà phát hành và
            không thể cấp key thay thế. Mọi giao dịch hoàn tiền được ghi nhận trong sổ cái ví.
          </p>
        </div>
      </article>

      <div className="flex flex-wrap gap-3 text-xs">
        <Link
          href="/support"
          className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-4 py-2 font-medium text-slate-200 transition-colors hover:border-[var(--accent-primary)]/50"
        >
          Gửi yêu cầu hỗ trợ
        </Link>
        <Link
          href="/store"
          className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-4 py-2 font-medium text-slate-200 transition-colors hover:border-[var(--accent-primary)]/50"
        >
          Quay lại cửa hàng
        </Link>
      </div>
    </div>
  );
}

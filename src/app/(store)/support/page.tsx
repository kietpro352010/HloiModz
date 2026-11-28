import { ExternalLink, LifeBuoy, Mail, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { MarkdownContent } from "@/components/shared/MarkdownContent";
import { getSiteSettings } from "@/lib/settings/site-settings";

export const metadata: Metadata = {
  title: "Trung tâm hỗ trợ",
  description: "Kênh liên hệ hỗ trợ khách hàng và giải đáp sự cố đơn hàng tại HLoi Mods.",
};

function isSafeExternalUrl(href: string): boolean {
  if (!href) return false;
  try {
    const parsed = new URL(href);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export default async function SupportPage() {
  const settings = await getSiteSettings();
  const { email, discord_url, telegram_url, content_md } = settings.support;

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6">
      <div className="flex items-center gap-3 border-b border-white/10 pb-6">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15">
          <LifeBuoy className="h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Trung tâm hỗ trợ
          </h1>
          <p className="text-xs text-slate-400">
            Liên hệ đội ngũ {settings.store_name} khi cần hỗ trợ nạp ví hoặc kích hoạt License Key.
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15">
            <Mail className="h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
          </div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Email hỗ trợ</h2>
          <p className="mt-1 text-xs text-slate-400">
            Phản hồi các vấn đề đơn hàng và đối soát giao dịch.
          </p>
          {email ? (
            <a
              href={`mailto:${email}`}
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-primary)] hover:underline break-all"
            >
              <span>{email}</span>
            </a>
          ) : (
            <p className="mt-3 text-xs text-slate-500">Chưa cấu hình email</p>
          )}
        </div>

        <div className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--accent-secondary)]/30 bg-[var(--accent-secondary)]/15">
            <MessageCircle className="h-5 w-5 text-[var(--accent-secondary)]" aria-hidden="true" />
          </div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Discord</h2>
          <p className="mt-1 text-xs text-slate-400">
            Kênh cộng đồng và hỗ trợ ticket nhanh.
          </p>
          {isSafeExternalUrl(discord_url) ? (
            <a
              href={discord_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-secondary)] hover:underline"
            >
              <span>Tham gia Discord</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : (
            <p className="mt-3 text-xs text-slate-500">Chưa cấu hình liên kết</p>
          )}
        </div>

        <div className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--accent-secondary)]/30 bg-[var(--accent-secondary)]/15">
            <MessageCircle className="h-5 w-5 text-[var(--accent-secondary)]" aria-hidden="true" />
          </div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Telegram</h2>
          <p className="mt-1 text-xs text-slate-400">
            Hỗ trợ trực tiếp qua tin nhắn Telegram.
          </p>
          {isSafeExternalUrl(telegram_url) ? (
            <a
              href={telegram_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-secondary)] hover:underline"
            >
              <span>Mở Telegram</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : (
            <p className="mt-3 text-xs text-slate-500">Chưa cấu hình liên kết</p>
          )}
        </div>
      </div>

      <article className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-6 sm:p-8">
        <MarkdownContent content={content_md} />
      </article>

      <div className="flex flex-wrap gap-3 text-xs">
        <Link
          href="/orders"
          className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-4 py-2 font-medium text-slate-200 transition-colors hover:border-[var(--accent-primary)]/50"
        >
          Kiểm tra lịch sử đơn hàng
        </Link>
        <Link
          href="/refund-policy"
          className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-4 py-2 font-medium text-slate-200 transition-colors hover:border-[var(--accent-primary)]/50"
        >
          Xem chính sách hoàn tiền
        </Link>
      </div>
    </div>
  );
}

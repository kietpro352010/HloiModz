import {
  ExternalLink,
  Globe,
  Landmark,
  LifeBuoy,
  Mail,
  MessageCircle,
  MessageSquare,
  PlaySquare,
} from "lucide-react";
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
  const {
    email,
    discord_url,
    telegram_url,
    facebook_url,
    youtube_url,
    zalo_url,
    tiktok_url,
    content_md,
  } = settings.support;
  const bankInfo = settings.bank_info;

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

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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

        {isSafeExternalUrl(facebook_url) && (
          <div className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-blue-500/30 bg-blue-500/15">
              <Globe className="h-5 w-5 text-blue-400" aria-hidden="true" />
            </div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Facebook</h2>
            <p className="mt-1 text-xs text-slate-400">
              Cập nhật thông báo phiên bản và tin nhắn Fanpage.
            </p>
            <a
              href={facebook_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:underline"
            >
              <span>Mở Facebook</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        )}

        {isSafeExternalUrl(youtube_url) && (
          <div className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/15">
              <PlaySquare className="h-5 w-5 text-rose-400" aria-hidden="true" />
            </div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">YouTube</h2>
            <p className="mt-1 text-xs text-slate-400">
              Video hướng dẫn cài đặt và kích hoạt sản phẩm.
            </p>
            <a
              href={youtube_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 hover:underline"
            >
              <span>Xem kênh YouTube</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        )}

        {isSafeExternalUrl(zalo_url) && (
          <div className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/15">
              <MessageSquare className="h-5 w-5 text-cyan-400" aria-hidden="true" />
            </div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Zalo</h2>
            <p className="mt-1 text-xs text-slate-400">
              Trao đổi nhanh qua kênh Zalo chính thức.
            </p>
            <a
              href={zalo_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 hover:underline"
            >
              <span>Liên hệ Zalo</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        )}

        {isSafeExternalUrl(tiktok_url) && (
          <div className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-5">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/15">
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5 text-fuchsia-400"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
              </svg>
            </div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">TikTok</h2>
            <p className="mt-1 text-xs text-slate-400">
              Theo dõi showcase mod, hướng dẫn và sự kiện mới nhất.
            </p>
            <a
              href={tiktok_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-fuchsia-400 hover:underline"
            >
              <span>Xem kênh TikTok</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        )}
      </div>

      {bankInfo.enabled && (
        <section
          aria-labelledby="bank-info-heading"
          className="rounded-2xl border border-[var(--accent-secondary)]/35 bg-[var(--bg-secondary)] p-6 space-y-4"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-secondary)]/35 bg-[var(--accent-secondary)]/15">
              <Landmark className="h-5 w-5 text-[var(--accent-secondary)]" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="bank-info-heading"
                className="text-base font-bold text-[var(--text-primary)]"
              >
                Thông tin ngân hàng tham khảo
              </h2>
              <p className="text-xs text-slate-400">
                Thông tin đối chiếu chính thức của cửa hàng khi nạp ví qua VietQR ngân hàng hoặc cổng ZaloPay.
              </p>
            </div>
          </div>

          <dl className="grid gap-3 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-slate-400">Ngân hàng</dt>
              <dd className="mt-1 font-semibold text-[var(--text-primary)]">
                {bankInfo.bank_name || "Chưa cập nhật"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Số tài khoản</dt>
              <dd className="mt-1 select-all font-mono font-semibold text-[var(--accent-primary)]">
                {bankInfo.account_number || "Chưa cập nhật"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Chủ tài khoản</dt>
              <dd className="mt-1 font-semibold text-[var(--text-primary)]">
                {bankInfo.account_holder || "Chưa cập nhật"}
              </dd>
            </div>
          </dl>

          {bankInfo.note && (
            <p className="text-xs leading-relaxed text-slate-400">
              {bankInfo.note}
            </p>
          )}
        </section>
      )}

      <article className="rounded-2xl border border-white/10 bg-[var(--bg-secondary)] p-6 sm:p-8">
        <MarkdownContent content={content_md} />
      </article>

      <div className="flex flex-wrap gap-3 text-xs">
        <Link
          href="/tickets"
          className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 font-semibold text-white transition hover:brightness-110"
        >
          Mở Ticket hỗ trợ / bảo hành
        </Link>
        <Link
          href="/status"
          className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-4 py-2 font-medium text-slate-200 transition-colors hover:border-[var(--accent-primary)]/50"
        >
          Trạng thái Mod &amp; Key
        </Link>
        <Link
          href="/deposit"
          className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-4 py-2 font-medium text-slate-200 transition-colors hover:border-[var(--accent-primary)]/50"
        >
          Nạp tiền vào ví
        </Link>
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

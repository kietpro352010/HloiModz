import { ChevronDown, LifeBuoy, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { serializeJsonLd } from "@/lib/seo/site-url";
import type { FaqItem } from "@/lib/validation/settings";

export interface CommercialFaqSectionProps {
  items: FaqItem[];
  supportEmail?: string;
  discordUrl?: string;
  eyebrow?: string;
  title?: string;
  description?: string;
  hideSupportCenterLink?: boolean;
  noOuterPadding?: boolean;
}

export function CommercialFaqSection({
  items,
  supportEmail = "",
  discordUrl = "",
  eyebrow = "Hỏi đáp nhanh",
  title = "Câu Hỏi Thường Gặp",
  description = "Giải đáp nhanh về cách nạp ví, mua hàng và liên hệ hỗ trợ khi cần.",
  hideSupportCenterLink = false,
  noOuterPadding = false,
}: CommercialFaqSectionProps) {
  if (items.length === 0) {
    return null;
  }

  const hasSafeDiscord = (() => {
    if (!discordUrl) return false;
    try {
      const parsed = new URL(discordUrl);
      if (parsed.username || parsed.password) return false;
      return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
      return false;
    }
  })();

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };

  return (
    <section
      aria-labelledby="faq-heading"
      className={noOuterPadding ? "" : "mx-auto max-w-7xl px-3 py-4 sm:px-6 sm:py-10"}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(faqJsonLd),
        }}
      />
      <div className="vault-card grid gap-4 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-3.5 sm:gap-8 sm:p-8 lg:grid-cols-12">
        <div className="space-y-2.5 sm:space-y-4 lg:col-span-5">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--accent-text)] sm:text-xs">
            {eyebrow}
          </p>
          <h2
            id="faq-heading"
            className="text-balance text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
          >
            {title}
          </h2>
          {description && (
            <p className="text-pretty text-[11.5px] leading-snug text-slate-500 sm:text-sm sm:leading-relaxed">
              {description}
            </p>
          )}

          <div className="vault-surface space-y-1.5 rounded-xl border border-slate-200 bg-[var(--bg-primary)]/85 p-3 text-[11.5px] sm:space-y-2 sm:p-4 sm:text-xs">
            <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>Gặp vấn đề? Nhắn kèm mã đơn để shop kiểm tra nhanh</span>
            </div>
            {supportEmail && (
              <p className="text-slate-500">
                Email:{" "}
                <a
                  href={`mailto:${supportEmail}`}
                  className="break-all font-medium text-[var(--accent-text)] hover:underline"
                >
                  {supportEmail}
                </a>
              </p>
            )}
          </div>

          {(!hideSupportCenterLink || hasSafeDiscord) && (
            <div className="flex flex-wrap gap-2.5 pt-1">
              {!hideSupportCenterLink && (
                <Link
                  href="/support"
                  className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-4 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition hover:opacity-95"
                >
                  <LifeBuoy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Trung tâm hỗ trợ</span>
                </Link>
              )}
              {hasSafeDiscord && (
                <a
                  href={discordUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="vault-surface inline-flex min-h-11 shrink-0 whitespace-nowrap items-center rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-4 text-xs font-medium text-slate-800 transition-colors hover:border-[var(--accent-primary)] hover:text-slate-900"
                >
                  Tham gia Discord
                </a>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2 sm:space-y-3 lg:col-span-7">
          {items.map((item, idx) => {
            const indexBadge = String(idx + 1).padStart(2, "0");
            return (
              <details
                key={`${idx}-${item.question}`}
                className="group vault-card rounded-xl border border-slate-200 bg-[var(--bg-primary)]/85 transition-colors open:border-[var(--accent-primary)]/50 open:bg-[var(--bg-secondary)]"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2.5 px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)] select-none sm:gap-3.5 sm:px-5 sm:py-4 sm:text-sm [&::-webkit-details-marker]:hidden">
                  <span className="flex min-w-0 items-start gap-2 sm:gap-3">
                    <span className="mt-0.5 inline-flex h-5 min-w-5.5 shrink-0 items-center justify-center rounded border border-slate-200 bg-[var(--bg-secondary)] px-1 font-mono text-[10px] font-bold text-slate-500 tabular-nums transition-colors group-open:border-[var(--accent-primary)]/40 group-open:bg-[var(--accent-primary)]/15 group-open:text-[var(--accent-text)] sm:min-w-6 sm:px-1.5">
                      {indexBadge}
                    </span>
                    <span className="min-w-0 leading-snug">{item.question}</span>
                  </span>
                  <ChevronDown
                    className="h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 group-open:rotate-180 group-open:text-[var(--accent-text)]"
                    aria-hidden="true"
                  />
                </summary>
                <div className="prose-pretty border-t border-slate-200 px-3 py-2.5 text-[11.5px] leading-relaxed text-slate-600 sm:px-5 sm:py-4 sm:text-sm">
                  <p>{item.answer}</p>
                </div>
              </details>
            );
          })}
        </div>
      </div>
    </section>
  );
}

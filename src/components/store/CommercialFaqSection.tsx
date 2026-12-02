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
}

export function CommercialFaqSection({
  items,
  supportEmail = "",
  discordUrl = "",
  eyebrow = "Giải đáp & Cam kết",
  title = "Câu Hỏi Thường Gặp Về Giao Key & Bảo Hành",
  description = "Thông tin minh bạch về tốc độ xử lý giao dịch, nạp ví qua VietQR ngân hàng và quyền lợi hoàn tiền vào số dư ví.",
}: CommercialFaqSectionProps) {
  if (items.length === 0) {
    return null;
  }

  const hasSafeDiscord = (() => {
    if (!discordUrl) return false;
    try {
      const parsed = new URL(discordUrl);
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
      className="mx-auto max-w-7xl px-4 py-10 sm:px-6"
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(faqJsonLd),
        }}
      />
      <div className="grid gap-8 rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] p-6 sm:p-8 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
            {eyebrow}
          </p>
          <h2
            id="faq-heading"
            className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
          >
            {title}
          </h2>
          {description && (
            <p className="text-xs leading-relaxed text-zinc-400 sm:text-sm">
              {description}
            </p>
          )}

          <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[var(--bg-primary)]/85 p-4 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
              <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <span>Hỗ trợ đối soát theo mã đơn hàng</span>
            </div>
            {supportEmail && (
              <p className="text-zinc-400">
                Email:{" "}
                <a
                  href={`mailto:${supportEmail}`}
                  className="font-medium text-[var(--accent-text)] hover:underline break-all"
                >
                  {supportEmail}
                </a>
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2.5 pt-1">
            <Link
              href="/support"
              className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-[var(--accent-solid)] px-4 text-xs font-semibold text-white transition hover:bg-violet-500"
            >
              <LifeBuoy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Trung tâm hỗ trợ</span>
            </Link>
            {hasSafeDiscord && (
              <a
                href={discordUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 shrink-0 whitespace-nowrap items-center rounded-lg border border-white/[0.08] bg-[var(--bg-primary)] px-4 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
              >
                Tham gia Discord
              </a>
            )}
          </div>
        </div>

        <div className="space-y-3 lg:col-span-7">
          {items.map((item, idx) => (
            <details
              key={`${idx}-${item.question}`}
              className="group rounded-xl border border-white/[0.08] bg-[var(--bg-primary)]/85 transition-colors open:border-[var(--accent-primary)]/45"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-sm font-semibold text-[var(--text-primary)] select-none [&::-webkit-details-marker]:hidden">
                <span>{item.question}</span>
                <ChevronDown
                  className="h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-200 group-open:rotate-180 group-open:text-[var(--accent-primary)]"
                  aria-hidden="true"
                />
              </summary>
              <div className="prose-pretty border-t border-white/[0.08] px-5 py-4 text-xs leading-relaxed text-zinc-300 sm:text-sm">
                <p>{item.answer}</p>
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

import { ChevronDown, LifeBuoy, ShieldCheck } from "lucide-react";
import Link from "next/link";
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
  description = "Thông tin minh bạch về tốc độ xử lý giao dịch, đối soát ZaloPay và quyền lợi hoàn tiền vào số dư ví.",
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

  return (
    <section
      aria-labelledby="faq-heading"
      className="mx-auto max-w-6xl px-4 py-12 sm:px-6"
    >
      <div className="grid gap-8 rounded-2xl border border-white/10 bg-[var(--bg-secondary)]/85 p-6 sm:p-8 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--accent-primary)]">
            {eyebrow}
          </p>
          <h2
            id="faq-heading"
            className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
          >
            {title}
          </h2>
          {description && (
            <p className="text-xs leading-relaxed text-slate-400 sm:text-sm">
              {description}
            </p>
          )}

          <div className="space-y-2 rounded-xl border border-white/10 bg-[var(--bg-primary)]/80 p-4 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
              <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <span>Hỗ trợ đối soát theo mã đơn hàng</span>
            </div>
            {supportEmail && (
              <p className="text-slate-400">
                Email:{" "}
                <a
                  href={`mailto:${supportEmail}`}
                  className="font-medium text-[var(--accent-primary)] hover:underline break-all"
                >
                  {supportEmail}
                </a>
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2.5 pt-1">
            <Link
              href="/support"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-95"
            >
              <LifeBuoy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Trung tâm hỗ trợ</span>
            </Link>
            {hasSafeDiscord && (
              <a
                href={discordUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center rounded-xl border border-white/10 bg-[var(--bg-primary)] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-[var(--accent-primary)]/50 hover:text-white"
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
              className="group rounded-2xl border border-white/10 bg-[var(--bg-primary)]/85 transition-colors open:border-[var(--accent-primary)]/45"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-sm font-semibold text-[var(--text-primary)] select-none [&::-webkit-details-marker]:hidden">
                <span>{item.question}</span>
                <ChevronDown
                  className="h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 group-open:rotate-180 group-open:text-[var(--accent-primary)]"
                  aria-hidden="true"
                />
              </summary>
              <div className="border-t border-white/10 px-5 py-4 text-xs leading-relaxed text-slate-300 sm:text-sm">
                {item.answer}
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

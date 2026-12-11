import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";
import Link from "next/link";

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description: string;
  headingTag?: "h1" | "h2" | "h3";
  actionLabel?: string;
  actionHref?: string;
  secondaryActionLabel?: string;
  secondaryActionHref?: string;
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  headingTag = "h2",
  actionLabel,
  actionHref,
  secondaryActionLabel,
  secondaryActionHref,
}: EmptyStateProps) {
  const HeadingTag = headingTag;

  return (
    <div className="vault-card flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] px-6 py-12 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-[var(--bg-primary)]">
        <Icon className="h-6 w-6 text-[var(--accent-text)]" aria-hidden="true" />
      </div>
      <HeadingTag className="text-lg font-semibold text-[var(--text-primary)]">
        {title}
      </HeadingTag>
      <p className="mt-1.5 max-w-md text-sm text-slate-500">{description}</p>
      {(actionLabel && actionHref) || (secondaryActionLabel && secondaryActionHref) ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {actionLabel && actionHref && (
            <Link
              href={actionHref}
              className="inline-flex min-h-11 items-center rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#1447E6]"
            >
              {actionLabel}
            </Link>
          )}
          {secondaryActionLabel && secondaryActionHref && (
            <Link
              href={secondaryActionHref}
              className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-4 py-2 text-sm font-medium text-slate-800 transition hover:border-slate-200 hover:text-slate-900"
            >
              {secondaryActionLabel}
            </Link>
          )}
        </div>
      ) : null}
    </div>
  );
}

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
    <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] px-6 py-12 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-[var(--bg-primary)]">
        <Icon className="h-6 w-6 text-[var(--accent-text)]" aria-hidden="true" />
      </div>
      <HeadingTag className="text-lg font-semibold text-[var(--text-primary)]">
        {title}
      </HeadingTag>
      <p className="mt-1.5 max-w-md text-sm text-zinc-400">{description}</p>
      {(actionLabel && actionHref) || (secondaryActionLabel && secondaryActionHref) ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {actionLabel && actionHref && (
            <Link
              href={actionHref}
              className="inline-flex min-h-11 items-center rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-violet-500"
            >
              {actionLabel}
            </Link>
          )}
          {secondaryActionLabel && secondaryActionHref && (
            <Link
              href={secondaryActionHref}
              className="inline-flex min-h-11 items-center rounded-xl border border-white/15 bg-[var(--bg-primary)] px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-white/30 hover:text-white"
            >
              {secondaryActionLabel}
            </Link>
          )}
        </div>
      ) : null}
    </div>
  );
}

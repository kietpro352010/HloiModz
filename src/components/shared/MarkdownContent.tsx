import type { Components } from "react-markdown";
import Markdown from "react-markdown";
import { cn } from "@/lib/utils/cn";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";

interface MarkdownContentProps {
  content: string;
  className?: string;
}

export function sanitizeMarkdownHref(href: string | undefined): string | null {
  if (!href) return null;
  const trimmed = href.trim();
  if (!trimmed || /[\u0000-\u001F\u007F\\]/.test(trimmed)) return null;

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  if (trimmed.startsWith("#")) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) {
      return null;
    }
    if (
      parsed.protocol === "https:" ||
      parsed.protocol === "http:" ||
      parsed.protocol === "mailto:"
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeMarkdownImageSrc(src: unknown): string | null {
  if (typeof src !== "string") return null;
  const trimmed = src.trim();
  if (!isSafePublicMediaUrl(trimmed)) return null;

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    return parsed.toString();
  } catch {
    return null;
  }
}

const markdownComponents: Components = {
  h1: ({ children }) => (
    <h2 className="mt-6 mb-3 text-xl font-bold tracking-tight text-[var(--text-primary)] first:mt-0">
      {children}
    </h2>
  ),
  h2: ({ children }) => (
    <h2 className="mt-6 mb-2.5 text-xl font-bold tracking-tight text-[var(--text-primary)] first:mt-0">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="mt-5 mb-2 text-base font-semibold text-[var(--text-primary)] first:mt-0">
      {children}
    </h3>
  ),
  p: ({ children }) => (
    <p className="mb-3 text-sm leading-relaxed text-slate-600 last:mb-0">
      {children}
    </p>
  ),
  ul: ({ children }) => (
    <ul className="mb-4 list-disc space-y-1.5 pl-5 text-sm text-slate-600">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="mb-4 list-decimal space-y-1.5 pl-5 text-sm text-slate-600">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  strong: ({ children }) => (
    <strong className="font-semibold text-[var(--text-primary)]">{children}</strong>
  ),
  em: ({ children }) => <em className="italic text-slate-800">{children}</em>,
  blockquote: ({ children }) => (
    <blockquote className="my-4 border-l-2 border-[var(--accent-primary)] bg-slate-50 py-2 pr-3 pl-4 text-sm text-slate-600">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-6 border-slate-200" />,
  code: ({ className: codeClassName, children }) => {
    const isBlock = Boolean(codeClassName?.includes("language-"));
    if (isBlock) {
      return (
        <code className="block overflow-x-auto rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3.5 font-mono text-xs text-slate-800">
          {children}
        </code>
      );
    }
    return (
      <code className="rounded bg-slate-100/80 px-1.5 py-0.5 font-mono text-xs text-[var(--accent-text)]">
        {children}
      </code>
    );
  },
  pre: ({ children }) => <pre className="my-4 overflow-x-auto">{children}</pre>,
  a: ({ href, children }) => {
    const safeHref = sanitizeMarkdownHref(href);
    if (!safeHref) {
      return <span className="text-slate-500 underline">{children}</span>;
    }
    const isExternal =
      safeHref.startsWith("https://") || safeHref.startsWith("http://");
    return (
      <a
        href={safeHref}
        target={isExternal ? "_blank" : undefined}
        rel={isExternal ? "noopener noreferrer" : undefined}
        className="font-medium text-[var(--accent-text)] underline underline-offset-4 transition-colors hover:text-slate-900"
      >
        {children}
      </a>
    );
  },
  img: ({ src, alt }) => {
    const safeSrc = sanitizeMarkdownImageSrc(src);
    if (!safeSrc) {
      return alt ? (
        <span className="text-xs text-slate-500">[{alt}]</span>
      ) : null;
    }
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={safeSrc}
        alt={typeof alt === "string" ? alt : ""}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        className="my-3 max-w-full rounded-xl border border-slate-200"
      />
    );
  },
};

export function MarkdownContent({ content, className }: MarkdownContentProps) {
  return (
    <div className={cn("prose-pretty min-w-0 break-words", className)}>
      {/* Strict Markdown only: rehype-raw is intentionally NOT enabled to prevent raw HTML/XSS */}
      <Markdown components={markdownComponents}>{content}</Markdown>
    </div>
  );
}

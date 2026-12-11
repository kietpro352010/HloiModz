interface PageSectionSkeletonProps {
  className?: string;
}

export function PageSectionSkeleton({
  className = "py-2",
}: PageSectionSkeletonProps) {
  return (
    <div
      role="status"
      aria-label="Đang tải nội dung..."
      className={`min-h-[440px] space-y-5 ${className}`}
    >
      <span className="visually-hidden">Đang tải nội dung...</span>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-7 w-56 animate-pulse rounded-xl bg-slate-100/80" />
          <div className="h-3.5 w-80 max-w-full animate-pulse rounded-lg bg-slate-100/80" />
        </div>
        <div className="h-9 w-32 animate-pulse rounded-xl bg-slate-100/80" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3].map((idx) => (
          <div
            key={idx}
            className={`h-28 animate-pulse rounded-2xl border border-slate-200 bg-[var(--bg-secondary,#121217)] p-4 ${
              idx === 2 ? "hidden sm:block" : idx === 3 ? "hidden lg:block" : ""
            }`}
          />
        ))}
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-[var(--bg-secondary,#121217)] p-5">
        <div className="h-5 w-44 animate-pulse rounded-lg bg-slate-100/80" />
        <div className="h-12 animate-pulse rounded-xl bg-slate-100/80" />
        <div className="h-12 animate-pulse rounded-xl bg-slate-100/80" />
        <div className="hidden h-12 animate-pulse rounded-xl bg-slate-100/80 lg:block" />
      </div>
    </div>
  );
}

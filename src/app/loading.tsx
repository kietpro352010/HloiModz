import { Loader2 } from "lucide-react";

export default function Loading() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[var(--bg-primary)] px-6 py-16 text-[var(--text-primary)]">
      <div
        role="status"
        aria-live="polite"
        className="ket-pop-in flex flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] px-8 py-6 shadow-lg shadow-slate-900/10"
      >
        <Loader2
          className="h-7 w-7 animate-spin text-[var(--accent-primary)]"
          aria-hidden="true"
        />
        <p className="text-sm text-slate-600">Đang tải dữ liệu...</p>
      </div>
    </div>
  );
}

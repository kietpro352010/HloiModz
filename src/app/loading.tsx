import { Loader2 } from "lucide-react";

export default function Loading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-dvh flex-col items-center justify-center bg-[#09090B] px-6 py-16 text-[#FAFAFA]"
    >
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-[#121217] px-8 py-6">
        <Loader2 className="h-7 w-7 animate-spin text-[#8B5CF6]" />
        <p className="text-sm text-slate-300">Đang tải dữ liệu...</p>
      </div>
    </div>
  );
}

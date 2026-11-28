import { Loader2 } from "lucide-react";

export default function Loading() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#06060A] px-6 py-16 text-[#F8FAFC]">
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-[#0F0B1A] px-8 py-6">
        <Loader2 className="h-7 w-7 animate-spin text-[#A855F7]" />
        <p className="text-sm text-slate-300">Đang tải dữ liệu...</p>
      </div>
    </main>
  );
}

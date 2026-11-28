"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled global error:", error);
  }, [error]);

  return (
    <html lang="vi">
      <body className="flex min-h-screen items-center justify-center bg-[#06060A] px-6 py-16 text-[#F8FAFC] antialiased">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-red-500/30 bg-[#0F0B1A] p-8 text-center">
          <h2 className="text-xl font-bold text-[#F8FAFC]">
            Hệ thống gặp sự cố nghiêm trọng
          </h2>
          <p className="text-sm text-slate-300">
            Vui lòng thử tải lại trang. Nếu lỗi tiếp diễn, hãy liên hệ quản trị
            viên HLoi Mods.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            className="inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-[#A855F7] to-[#3B82F6] px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-95"
          >
            Thử lại
          </button>
        </div>
      </body>
    </html>
  );
}

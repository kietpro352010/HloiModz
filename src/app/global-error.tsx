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
      <body className="flex min-h-screen items-center justify-center bg-[#09090B] px-6 py-16 text-[#FAFAFA] antialiased">
        <main id="main-content" className="w-full max-w-md space-y-4 rounded-2xl border border-red-500/30 bg-[#121217] p-8 text-center">
          <h2 className="text-xl font-bold text-[#FAFAFA]">
            Hệ thống gặp sự cố nghiêm trọng
          </h2>
          <p className="text-sm text-zinc-300">
            Vui lòng thử tải lại trang. Nếu lỗi tiếp diễn, hãy liên hệ quản trị
            viên HLoi Mods.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            className="inline-flex items-center justify-center rounded-xl bg-[#8B5CF6] px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 active:scale-[0.98]"
          >
            Thử lại
          </button>
        </main>
      </body>
    </html>
  );
}

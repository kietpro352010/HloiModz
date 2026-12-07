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
      <body className="flex min-h-dvh items-center justify-center bg-[var(--bg-primary,#09090B)] px-6 py-16 text-[var(--text-primary,#FAFAFA)] antialiased">
        <main
          id="main-content"
          tabIndex={-1}
          className="w-full max-w-md space-y-4 rounded-2xl border border-red-500/30 bg-[var(--bg-secondary,#121217)] p-8 text-center outline-none"
        >
          <h1 className="text-xl font-bold text-[var(--text-primary,#FAFAFA)]">
            Hệ thống gặp sự cố nghiêm trọng
          </h1>
          <p className="text-sm text-zinc-300">
            Vui lòng thử tải lại trang. Nếu lỗi tiếp diễn, hãy liên hệ quản trị
            viên HLoi Mods.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--accent-solid,#7C3AED)] px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 active:scale-[0.98]"
          >
            Thử lại
          </button>
        </main>
      </body>
    </html>
  );
}

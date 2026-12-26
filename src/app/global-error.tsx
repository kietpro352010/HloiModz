"use client";

import { useEffect } from "react";
import {
  isStaleDeploymentActionError,
  tryRecoverFromStaleDeployment,
} from "@/lib/utils/deployment-skew";

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const isSkew = isStaleDeploymentActionError(error);

  useEffect(() => {
    if (isSkew) {
      tryRecoverFromStaleDeployment();
      return;
    }
    console.error("Unhandled global error:", error);
  }, [error, isSkew]);

  return (
    <html lang="vi">
      <body className="flex min-h-dvh items-center justify-center bg-[var(--bg-primary,#EAEFF5)] px-6 py-16 text-[var(--text-primary,#09090B)] antialiased">
        <main
          id="main-content"
          tabIndex={-1}
          className="vault-card w-full max-w-md space-y-4 rounded-2xl border border-rose-200 bg-[var(--bg-secondary,#FFFFFF)] p-8 text-center outline-none"
        >
          <h1 className="text-xl font-bold text-[var(--text-primary,#09090B)]">
            {isSkew
              ? "Phiên bản web vừa được cập nhật"
              : "Hệ thống gặp sự cố nghiêm trọng"}
          </h1>
          <p className="text-sm text-slate-600">
            {isSkew
              ? "Máy chủ vừa triển khai bản cập nhật mới. Vui lòng bấm Tải lại bản mới (hoặc Ctrl + Shift + R) để đồng bộ và tiếp tục."
              : "Vui lòng thử tải lại trang. Nếu lỗi tiếp diễn, hãy liên hệ quản trị viên Shop ZeroxHL."}
          </p>
          <button
            type="button"
            onClick={() => (isSkew ? window.location.reload() : retry())}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--accent-solid,#193CB8)] px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 active:scale-[0.98]"
          >
            {isSkew ? "Tải lại bản mới" : "Thử lại"}
          </button>
        </main>
      </body>
    </html>
  );
}

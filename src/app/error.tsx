"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/shared/ErrorState";
import {
  isStaleDeploymentActionError,
  tryRecoverFromStaleDeployment,
} from "@/lib/utils/deployment-skew";

export default function ErrorPage({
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
    console.error("Unhandled route error:", error);
  }, [error, isSkew]);

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-dvh items-center justify-center bg-[var(--bg-primary)] px-6 py-16 outline-none"
    >
      <div className="w-full max-w-md">
        {isSkew ? (
          <ErrorState
            title="Phiên bản web vừa được cập nhật"
            message="Máy chủ vừa triển khai bản cập nhật mới. Vui lòng bấm Tải lại bản mới (hoặc Ctrl + Shift + R) để đồng bộ và tiếp tục."
            retryLabel="Tải lại bản mới"
            hardReloadHome
            onRetry={() => window.location.reload()}
          />
        ) : (
          <ErrorState onRetry={() => retry()} />
        )}
      </div>
    </main>
  );
}

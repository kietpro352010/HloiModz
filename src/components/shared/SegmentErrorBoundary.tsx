"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/shared/ErrorState";
import {
  isStaleDeploymentActionError,
  tryRecoverFromStaleDeployment,
} from "@/lib/utils/deployment-skew";

export function SegmentErrorBoundary({
  error,
  retry,
  homeHref = "/",
  homeLabel = "Về trang chủ",
}: {
  error: unknown;
  retry?: () => void;
  homeHref?: string;
  homeLabel?: string;
}) {
  const isSkew = isStaleDeploymentActionError(error);

  useEffect(() => {
    if (isSkew) {
      tryRecoverFromStaleDeployment();
      return;
    }
    console.error("Segment route error:", error);
  }, [error, isSkew]);

  return (
    <div className="mx-auto flex w-full max-w-md items-center justify-center px-4 py-12 sm:py-16">
      <div className="w-full">
        {isSkew ? (
          <ErrorState
            title="Phiên bản web vừa được cập nhật"
            message="Máy chủ vừa triển khai bản cập nhật mới. Vui lòng bấm Tải lại bản mới để đồng bộ và tiếp tục."
            retryLabel="Tải lại bản mới"
            homeHref={homeHref}
            homeLabel={homeLabel}
            hardReloadHome
            onRetry={() => window.location.reload()}
          />
        ) : (
          <ErrorState
            homeHref={homeHref}
            homeLabel={homeLabel}
            onRetry={() => (retry ? retry() : window.location.reload())}
          />
        )}
      </div>
    </div>
  );
}

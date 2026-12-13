"use client";

import { SegmentErrorBoundary } from "@/components/shared/SegmentErrorBoundary";

export default function StoreSegmentError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <SegmentErrorBoundary
      error={error}
      retry={reset}
      homeHref="/store"
      homeLabel="Về cửa hàng"
    />
  );
}

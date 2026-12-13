"use client";

import { SegmentErrorBoundary } from "@/components/shared/SegmentErrorBoundary";

export default function AdminSegmentError({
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
      homeHref="/admin"
      homeLabel="Về tổng quan Admin"
    />
  );
}

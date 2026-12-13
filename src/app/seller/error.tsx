"use client";

import { SegmentErrorBoundary } from "@/components/shared/SegmentErrorBoundary";

export default function SellerSegmentError({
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
      homeHref="/seller"
      homeLabel="Về kênh Seller"
    />
  );
}

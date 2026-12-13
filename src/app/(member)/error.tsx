"use client";

import { SegmentErrorBoundary } from "@/components/shared/SegmentErrorBoundary";

export default function MemberSegmentError({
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
      homeHref="/account"
      homeLabel="Về tài khoản"
    />
  );
}

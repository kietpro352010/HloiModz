"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/shared/ErrorState";

export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled route error:", error);
  }, [error]);

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-dvh items-center justify-center bg-[var(--bg-primary)] px-6 py-16 outline-none"
    >
      <div className="w-full max-w-md">
        <ErrorState onRetry={() => retry()} />
      </div>
    </main>
  );
}

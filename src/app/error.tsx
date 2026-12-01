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
    <main id="main-content" className="flex min-h-screen items-center justify-center bg-[#09090B] px-6 py-16">
      <div className="w-full max-w-md">
        <ErrorState onRetry={() => retry()} />
      </div>
    </main>
  );
}

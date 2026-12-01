import "server-only";
import { after } from "next/server";

/**
 * Schedule non-blocking post-response side effects (alerts, telemetry) using Next.js after()
 * so Serverless/Node runtimes keep the task alive after flushing the HTTP response,
 * while falling back safely outside Next.js request scope (e.g. unit tests).
 */
export function runAfterResponse(task: () => Promise<void>): void {
  const safeTask = async () => {
    try {
      await task();
    } catch {
      // Never propagate background alert/telemetry errors to callers
    }
  };

  try {
    if (typeof after === "function") {
      after(safeTask);
      return;
    }
  } catch {
    // Expected outside Next.js request scope (e.g. Vitest)
  }

  void safeTask();
}

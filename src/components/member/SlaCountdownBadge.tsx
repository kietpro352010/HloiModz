"use client";

import { AlertTriangle, Clock } from "lucide-react";
import { memo, useEffect, useState } from "react";
import type { OrderStatus } from "@/lib/supabase/types";

export interface SlaCountdownBadgeProps {
  slaDeadlineAt: string | null | undefined;
  status: OrderStatus;
  onOverdueChange?: (overdue: boolean) => void;
}

function formatRemainingDuration(diffMs: number): string {
  const totalSec = Math.max(0, Math.floor(diffMs / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export const SlaCountdownBadge = memo(function SlaCountdownBadge({
  slaDeadlineAt,
  status,
  onOverdueChange,
}: SlaCountdownBadgeProps) {
  const isActiveOrder =
    status === "pending_approval" || status === "in_progress";
  const deadlineMs =
    slaDeadlineAt && isActiveOrder ? Date.parse(slaDeadlineAt) : Number.NaN;
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    if (!Number.isFinite(deadlineMs) || !isActiveOrder) return;

    const tick = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const current = Date.now();
      setNowMs(current);
      onOverdueChange?.(
        status === "pending_approval" && current > deadlineMs
      );
    };

    const init = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);

    return () => {
      window.clearTimeout(init);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [deadlineMs, isActiveOrder, onOverdueChange, status]);

  if (!Number.isFinite(deadlineMs) || !isActiveOrder || nowMs === null) {
    return null;
  }

  const diffMs = deadlineMs - nowMs;
  const isOverdue = diffMs <= 0;

  if (isOverdue) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-200">
        <AlertTriangle className="h-3 w-3 text-rose-300" aria-hidden="true" />
        <span>
          {status === "pending_approval"
            ? "Quá hạn SLA — Có thể tự hủy hoàn ví"
            : "Đã quá thời hạn cam kết SLA"}
        </span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-cyan-200 tabular-nums">
      <Clock className="h-3 w-3 text-cyan-300" aria-hidden="true" />
      <span>Còn {formatRemainingDuration(diffMs)} SLA</span>
    </span>
  );
});

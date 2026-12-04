"use client";

import { AlertTriangle, Clock } from "lucide-react";
import Link from "next/link";
import { memo, useEffect, useRef, useState } from "react";
import type { OrderStatus } from "@/lib/supabase/types";

export interface SlaCountdownBadgeProps {
  slaDeadlineAt: string | null | undefined;
  status: OrderStatus;
  overdueHref?: string | null;
  serverNowMs?: number;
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
  overdueHref,
  serverNowMs,
  onOverdueChange,
}: SlaCountdownBadgeProps) {
  const isActiveOrder =
    status === "pending_approval" || status === "in_progress";
  const deadlineMs =
    slaDeadlineAt && isActiveOrder ? Date.parse(slaDeadlineAt) : Number.NaN;
  const [nowMs, setNowMs] = useState<number | null>(null);
  const clockOffsetRef = useRef(0);

  useEffect(() => {
    if (!Number.isFinite(deadlineMs) || !isActiveOrder) return;

    clockOffsetRef.current =
      typeof serverNowMs === "number" && Number.isFinite(serverNowMs)
        ? serverNowMs - Date.now()
        : 0;

    const tick = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const current = Date.now() + clockOffsetRef.current;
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
  }, [deadlineMs, isActiveOrder, onOverdueChange, serverNowMs, status]);

  if (!Number.isFinite(deadlineMs) || !isActiveOrder || nowMs === null) {
    return null;
  }

  const diffMs = deadlineMs - nowMs;
  const isOverdue = diffMs <= 0;

  if (isOverdue) {
    const overdueLabel =
      status === "pending_approval"
        ? "Quá hạn SLA — Có thể tự hủy hoàn ví →"
        : "Đã quá thời hạn cam kết SLA →";

    if (overdueHref) {
      return (
        <Link
          href={overdueHref}
          className="inline-flex items-center gap-1 rounded-full border border-rose-500/45 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-200 underline-offset-2 transition hover:border-rose-400 hover:bg-rose-500/25 hover:text-white hover:underline"
        >
          <AlertTriangle className="h-3 w-3 text-rose-300" aria-hidden="true" />
          <span>{overdueLabel}</span>
        </Link>
      );
    }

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

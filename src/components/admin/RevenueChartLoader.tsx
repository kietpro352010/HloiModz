"use client";

import dynamic from "next/dynamic";
import type { RevenueChartProps } from "./RevenueChart";

const RevenueChart = dynamic(() => import("./RevenueChart"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[320px] w-full items-center justify-center rounded-xl border border-white/[0.08] bg-[var(--bg-primary)]/80 text-xs text-zinc-400">
      Đang tải biểu đồ doanh thu...
    </div>
  ),
});

export function RevenueChartLoader(props: RevenueChartProps) {
  return <RevenueChart {...props} />;
}

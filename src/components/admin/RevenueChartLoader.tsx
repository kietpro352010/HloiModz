"use client";

import dynamic from "next/dynamic";
import type { DailyRevenuePoint } from "./RevenueChart";

const RevenueChart = dynamic(() => import("./RevenueChart"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[300px] w-full items-center justify-center rounded-xl border border-white/10 bg-[#06060A]/70 text-xs text-slate-400">
      Đang tải biểu đồ doanh thu 14 ngày...
    </div>
  ),
});

export function RevenueChartLoader({ data }: { data: DailyRevenuePoint[] }) {
  return <RevenueChart data={data} />;
}

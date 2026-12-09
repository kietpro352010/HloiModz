"use client";

import dynamic from "next/dynamic";
import type { DashboardBreakdownChartsProps } from "./DashboardBreakdownCharts";

const DashboardBreakdownCharts = dynamic(
  () => import("./DashboardBreakdownCharts"),
  {
    ssr: false,
    loading: () => (
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="flex h-[280px] items-center justify-center rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] text-xs text-zinc-400 lg:col-span-5">
          Đang tải biểu đồ trạng thái đơn...
        </div>
        <div className="flex h-[280px] items-center justify-center rounded-2xl border border-white/[0.08] bg-[var(--bg-secondary)] text-xs text-zinc-400 lg:col-span-7">
          Đang tải bảng xếp hạng sản phẩm...
        </div>
      </div>
    ),
  }
);

export function DashboardBreakdownChartsLoader(
  props: DashboardBreakdownChartsProps
) {
  return <DashboardBreakdownCharts {...props} />;
}

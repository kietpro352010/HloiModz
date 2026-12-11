"use client";

import { BarChart3, PieChart as PieChartIcon } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface OrderStatusChartPoint {
  name: string;
  count: number;
  color: string;
}

export interface TopProductChartPoint {
  name: string;
  revenue: number;
  units: number;
}

export interface DashboardBreakdownChartsProps {
  statusBreakdown: OrderStatusChartPoint[];
  topProducts: TopProductChartPoint[];
  statusTitle?: string;
  topProductsTitle?: string;
}

function truncateAxisLabel(value: string): string {
  const trimmed = value.trim();
  return trimmed.length > 18 ? `${trimmed.slice(0, 17)}…` : trimmed;
}

function formatAxisVnd(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (abs >= 1_000) {
    return `${Math.round(value / 1_000)}k`;
  }
  return String(value);
}

function formatNumericTooltip(
  value: number | string | readonly (number | string)[] | undefined,
  unitSuffix: string
): string {
  const raw = Array.isArray(value) ? value[0] : value;
  const num = typeof raw === "number" ? raw : Number(raw ?? 0);
  return `${(Number.isFinite(num) ? num : 0).toLocaleString("vi-VN")}${unitSuffix}`;
}

export default function DashboardBreakdownCharts({
  statusBreakdown,
  topProducts,
  statusTitle = "Tỷ lệ trạng thái đơn hàng",
  topProductsTitle = "Top sản phẩm doanh thu cao",
}: DashboardBreakdownChartsProps) {
  const nonZeroStatuses = statusBreakdown.filter((s) => s.count > 0);
  const totalOrders = nonZeroStatuses.reduce((sum, s) => sum + s.count, 0);

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Order Status Donut */}
      <section className="vault-card min-w-0 rounded-2xl p-5 lg:col-span-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              {statusTitle}
            </h2>
            <p className="text-[11px] text-slate-500 tabular-nums">
              Tổng {totalOrders.toLocaleString("vi-VN")} đơn ghi nhận
            </p>
          </div>
          <PieChartIcon className="h-4 w-4 text-[#1447E6]" aria-hidden="true" />
        </div>

        {totalOrders === 0 ? (
          <div className="flex h-[220px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-xs text-zinc-500">
            Chưa có dữ liệu đơn hàng để vẽ biểu đồ.
          </div>
        ) : (
          <div className="grid items-center gap-4 sm:grid-cols-2">
            <div className="h-[200px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={nonZeroStatuses}
                    dataKey="count"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={78}
                    paddingAngle={2}
                    stroke="none"
                  >
                    {nonZeroStatuses.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--bg-secondary)",
                      borderColor: "var(--border-subtle)",
                      borderRadius: "12px",
                      color: "var(--text-primary)",
                      fontSize: "12px",
                      boxShadow: "0 10px 25px -5px rgba(15, 23, 42, 0.2)",
                    }}
                    formatter={(value) => [
                      formatNumericTooltip(value, " đơn"),
                      "Số lượng",
                    ]}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="space-y-2 text-xs">
              {statusBreakdown.map((item) => {
                const pct =
                  totalOrders > 0
                    ? Math.round((item.count / totalOrders) * 100)
                    : 0;
                return (
                  <div
                    key={item.name}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5"
                  >
                    <span className="flex min-w-0 items-center gap-2 text-slate-800">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate">{item.name}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-slate-600 tabular-nums">
                      {item.count} ({pct}%)
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Top Products Bar Chart */}
      <section className="vault-card min-w-0 rounded-2xl p-5 lg:col-span-7">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              {topProductsTitle}
            </h2>
            <p className="text-[11px] text-slate-500">
              Xếp hạng theo doanh thu đơn hoàn tất (VND)
            </p>
          </div>
          <BarChart3 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
        </div>

        {topProducts.length === 0 || topProducts.every((p) => p.revenue <= 0) ? (
          <div className="flex h-[220px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-xs text-zinc-500">
            Chưa phát sinh đơn hàng hoàn tất cho sản phẩm nào.
          </div>
        ) : (
          <div className="h-[220px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={topProducts.slice(0, 6)}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
              >
                <CartesianGrid
                  stroke="var(--grid-line)"
                  strokeDasharray="3 3"
                  horizontal={false}
                />
                <XAxis
                  type="number"
                  stroke="var(--text-muted)"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={formatAxisVnd}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  stroke="var(--text-muted)"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  width={126}
                  tickFormatter={truncateAxisLabel}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--bg-secondary)",
                    borderColor: "var(--border-subtle)",
                    borderRadius: "12px",
                    color: "var(--text-primary)",
                    fontSize: "12px",
                    boxShadow: "0 10px 25px -5px rgba(15, 23, 42, 0.2)",
                  }}
                  formatter={(value) => [
                    formatNumericTooltip(value, " ₫"),
                    "Doanh thu",
                  ]}
                  labelFormatter={(label) => {
                    const matched = topProducts.find((p) => p.name === label);
                    return matched
                      ? `${matched.name} (${matched.units.toLocaleString("vi-VN")} SP)`
                      : String(label ?? "");
                  }}
                />
                <Bar
                  dataKey="revenue"
                  fill="#1447E6"
                  radius={[0, 6, 6, 0]}
                  barSize={18}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    </div>
  );
}

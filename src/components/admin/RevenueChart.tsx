"use client";

import { useId, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface DailyRevenuePoint {
  dateKey: string;
  label: string;
  revenue: number;
  deposits: number;
}

export interface RevenueChartProps {
  data: DailyRevenuePoint[];
  primaryLabel?: string;
  secondaryLabel?: string;
  showRangeToggle?: boolean;
  showChartTypeToggle?: boolean;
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

function formatTooltipVnd(
  value: number | string | readonly (number | string)[] | undefined
): string {
  const raw = Array.isArray(value) ? value[0] : value;
  const num = typeof raw === "number" ? raw : Number(raw ?? 0);
  return `${(Number.isFinite(num) ? num : 0).toLocaleString("vi-VN")} ₫`;
}

export default function RevenueChart({
  data,
  primaryLabel = "Doanh thu đơn hàng",
  secondaryLabel = "Tiền nạp vào ví",
  showRangeToggle = true,
  showChartTypeToggle = true,
}: RevenueChartProps) {
  const rawGradId = useId().replace(/:/g, "");
  const revGradId = `revGrad_${rawGradId}`;
  const depGradId = `depGrad_${rawGradId}`;
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(() =>
    data.length >= 30 ? 30 : 14
  );
  const [chartType, setChartType] = useState<"area" | "bar">("area");

  const availableRanges = useMemo(() => {
    const opts: Array<7 | 14 | 30> = [7, 14];
    if (data.length > 14) opts.push(30);
    return opts;
  }, [data.length]);

  const activeRange: 7 | 14 | 30 =
    rangeDays === 30 && data.length <= 14 ? 14 : rangeDays;

  const slicedData = useMemo(() => {
    if (data.length <= activeRange) return data;
    return data.slice(data.length - activeRange);
  }, [data, activeRange]);

  const periodTotals = useMemo(() => {
    let rev = 0;
    let dep = 0;
    for (const pt of slicedData) {
      rev += Number.isFinite(pt.revenue) ? pt.revenue : 0;
      dep += Number.isFinite(pt.deposits) ? pt.deposits : 0;
    }
    const dayCount = Math.max(1, slicedData.length);
    return {
      revenue: rev,
      deposits: dep,
      avgPerDay: Math.round(rev / dayCount),
    };
  }, [slicedData]);

  return (
    <div className="space-y-3">
      {(showRangeToggle || showChartTypeToggle) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {/* Period Totals Summary */}
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
            <span>
              Tổng {primaryLabel.toLowerCase()}:{" "}
              <strong className="font-mono text-[#1447E6] tabular-nums">
                {periodTotals.revenue.toLocaleString("vi-VN")} ₫
              </strong>
            </span>
            <span className="text-zinc-600">·</span>
            <span>
              Tổng {secondaryLabel.toLowerCase()}:{" "}
              <strong className="font-mono text-emerald-700 tabular-nums">
                {periodTotals.deposits.toLocaleString("vi-VN")} ₫
              </strong>
            </span>
            <span className="text-zinc-600">·</span>
            <span>
              TB/ngày:{" "}
              <strong className="font-mono text-slate-900 tabular-nums">
                {periodTotals.avgPerDay.toLocaleString("vi-VN")} ₫
              </strong>
            </span>
          </div>

          {/* Interactive Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            {showRangeToggle && availableRanges.length > 1 && (
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                {availableRanges.map((days) => (
                  <button
                    key={days}
                    type="button"
                    aria-pressed={activeRange === days}
                    onClick={() => setRangeDays(days)}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                      activeRange === days
                        ? "bg-blue-50 text-[#1447E6]"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {days} ngày
                  </button>
                ))}
              </div>
            )}

            {showChartTypeToggle && (
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  aria-pressed={chartType === "area"}
                  onClick={() => setChartType("area")}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                    chartType === "area"
                      ? "bg-blue-50 text-[#1447E6]"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Đường cong
                </button>
                <button
                  type="button"
                  aria-pressed={chartType === "bar"}
                  onClick={() => setChartType("bar")}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                    chartType === "bar"
                      ? "bg-blue-50 text-[#1447E6]"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Cột so sánh
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {slicedData.length === 0 ? (
        <div className="flex h-[300px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-xs text-zinc-500">
          Chưa có dữ liệu biểu đồ cho khoảng thời gian đã chọn.
        </div>
      ) : (
        <div className="h-[300px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            {chartType === "area" ? (
              <AreaChart
                data={slicedData}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id={revGradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1447E6" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#1447E6" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id={depGradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--grid-line)" strokeDasharray="3 3" />
                <XAxis
                  dataKey="label"
                  stroke="var(--text-muted)"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="var(--text-muted)"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={formatAxisVnd}
                  width={52}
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
                  formatter={(value, name) => [
                    formatTooltipVnd(value),
                    name === "revenue" ? primaryLabel : secondaryLabel,
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  name="revenue"
                  stroke="#1447E6"
                  strokeWidth={2}
                  fill={`url(#${revGradId})`}
                />
                <Area
                  type="monotone"
                  dataKey="deposits"
                  name="deposits"
                  stroke="#10B981"
                  strokeWidth={2}
                  fill={`url(#${depGradId})`}
                />
            </AreaChart>
          ) : (
            <BarChart
              data={slicedData}
              margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
            >
              <CartesianGrid stroke="var(--grid-line)" strokeDasharray="3 3" />
              <XAxis
                dataKey="label"
                stroke="var(--text-muted)"
                fontSize={11}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                stroke="var(--text-muted)"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                tickFormatter={formatAxisVnd}
                width={52}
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
                formatter={(value, name) => [
                  formatTooltipVnd(value),
                  name === "revenue" ? primaryLabel : secondaryLabel,
                ]}
              />
              <Bar
                dataKey="revenue"
                name="revenue"
                fill="#1447E6"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                dataKey="deposits"
                name="deposits"
                fill="#10B981"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          )}
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

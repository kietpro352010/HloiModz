"use client";

import {
  Area,
  AreaChart,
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

interface RevenueChartProps {
  data: DailyRevenuePoint[];
}

function formatAxisVnd(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (value >= 1_000) {
    return `${Math.round(value / 1_000)}k`;
  }
  return String(value);
}

function formatTooltipVnd(value: number | string | readonly (number | string)[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  const num = typeof raw === "number" ? raw : Number(raw ?? 0);
  return `${(Number.isFinite(num) ? num : 0).toLocaleString("vi-VN")} ₫`;
}

export default function RevenueChart({ data }: RevenueChartProps) {
  return (
    <div className="h-[300px] w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
        >
          <defs>
            <linearGradient id="adminRevenueGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#A855F7" stopOpacity={0.45} />
              <stop offset="95%" stopColor="#A855F7" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="adminDepositsGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.4} />
              <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
          <XAxis
            dataKey="label"
            stroke="#94A3B8"
            fontSize={11}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            stroke="#94A3B8"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            tickFormatter={formatAxisVnd}
            width={52}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0F0B1A",
              borderColor: "rgba(255,255,255,0.12)",
              borderRadius: "12px",
              color: "#F8FAFC",
              fontSize: "12px",
            }}
            formatter={(value, name) => [
              formatTooltipVnd(value),
              name === "revenue" ? "Doanh thu đơn hàng" : "Nạp ví ZaloPay",
            ]}
          />
          <Area
            type="monotone"
            dataKey="revenue"
            name="revenue"
            stroke="#A855F7"
            strokeWidth={2}
            fill="url(#adminRevenueGrad)"
          />
          <Area
            type="monotone"
            dataKey="deposits"
            name="deposits"
            stroke="#3B82F6"
            strokeWidth={2}
            fill="url(#adminDepositsGrad)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

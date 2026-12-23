"use client";

import {
  AlertTriangle,
  Clock,
  Layers,
  Package,
  TrendingUp,
} from "lucide-react";
import type { ProductCatalogSummary } from "@/lib/admin/product-analytics";

interface ProductCatalogSummaryBarProps {
  summary: ProductCatalogSummary;
  isSeller: boolean;
  activeModeFilter: string;
  onSelectMode: (mode: string) => void;
  onOpenKeysTab?: () => void;
}

export function ProductCatalogSummaryBar({
  summary,
  isSeller,
  activeModeFilter,
  onSelectMode,
  onOpenKeysTab,
}: ProductCatalogSummaryBarProps) {
  const hasStockAlert = summary.stockAlertCount > 0;
  const thirdCardTargetMode = isSeller
    ? summary.sellerPendingCount > 0
      ? "seller_pending"
      : summary.sellerRejectedCount > 0
        ? "seller_rejected"
        : "inactive"
    : summary.sellerPendingCount > 0
      ? "seller_pending"
      : "inactive";

  const thirdCardActive = activeModeFilter === thirdCardTargetMode;

  return (
    <section
      aria-label="Thống kê danh mục sản phẩm"
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      {/* Card 1: Total & Mode Breakdown */}
      <button
        type="button"
        aria-pressed={activeModeFilter === ""}
        onClick={() => onSelectMode("")}
        className={`rounded-2xl border p-3.5 text-left transition ${
          activeModeFilter === ""
            ? "border-blue-300 bg-white"
            : "border-slate-200 bg-white hover:border-[var(--accent-primary)]/45"
        }`}
      >
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>Tổng sản phẩm</span>
          <Package className="h-4 w-4 text-[#1447E6]" />
        </div>
        <p className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums">
          {summary.total.toLocaleString("vi-VN")}
        </p>
        <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
          Mở bán: <strong className="text-emerald-700">{summary.active}</strong> · Ẩn:{" "}
          <strong className="text-slate-800">{summary.inactive}</strong> · Tự động:{" "}
          {summary.autoCount} · Thủ công: {summary.manualCount}
        </p>
      </button>

      {/* Card 2: Stock Health */}
      <button
        type="button"
        aria-pressed={activeModeFilter === "stock_alert"}
        onClick={() =>
          onSelectMode(activeModeFilter === "stock_alert" ? "" : "stock_alert")
        }
        className={`rounded-2xl border p-3.5 text-left transition ${
          activeModeFilter === "stock_alert"
            ? "border-amber-400/70 bg-amber-500/10"
            : summary.outOfStockCount > 0
              ? "border-rose-500/35 bg-white hover:border-rose-400/60"
              : hasStockAlert
                ? "border-amber-500/35 bg-white hover:border-amber-400/60"
                : "border-slate-200 bg-white hover:border-[var(--accent-primary)]/45"
        }`}
      >
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>Cảnh báo kho hàng</span>
          <AlertTriangle
            className={`h-4 w-4 ${
              summary.outOfStockCount > 0
                ? "text-rose-400"
                : hasStockAlert
                  ? "text-amber-400"
                  : "text-zinc-400"
            }`}
          />
        </div>
        <p
          className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${
            summary.outOfStockCount > 0
              ? "text-rose-700 dark:text-rose-300"
              : hasStockAlert
                ? "text-amber-800 dark:text-amber-300"
                : "text-slate-900"
          }`}
        >
          {summary.stockAlertCount.toLocaleString("vi-VN")}
        </p>
        <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
          {hasStockAlert ? (
            <>
              Hết hàng:{" "}
              <strong className="text-rose-700">{summary.outOfStockCount}</strong> · Sắp
              hết: <strong className="text-amber-800">{summary.lowStockCount}</strong>
            </>
          ) : (
            "Tất cả kho đang đủ hàng"
          )}
        </p>
      </button>

      {/* Card 3: Seller Moderation & Visibility */}
      <button
        type="button"
        aria-pressed={thirdCardActive}
        onClick={() =>
          onSelectMode(activeModeFilter === thirdCardTargetMode ? "" : thirdCardTargetMode)
        }
        className={`rounded-2xl border p-3.5 text-left transition ${
          thirdCardActive
            ? "border-amber-400/60 bg-amber-500/10"
            : "border-slate-200 bg-white hover:border-[var(--accent-primary)]/45"
        }`}
      >
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>{isSeller ? "Trạng thái duyệt lên shop" : "Kiểm duyệt Đối tác"}</span>
          <Clock
            className={`h-4 w-4 ${
              summary.sellerPendingCount > 0 ? "text-amber-400" : "text-zinc-400"
            }`}
          />
        </div>
        <p
          className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${
            !isSeller && summary.sellerPendingCount > 0
              ? "text-amber-800 dark:text-amber-300"
              : "text-slate-900"
          }`}
        >
          {isSeller
            ? summary.sellerApprovedCount.toLocaleString("vi-VN")
            : summary.sellerPendingCount.toLocaleString("vi-VN")}
          <span className="ml-1.5 text-xs font-normal text-slate-500">
            {isSeller ? `/ ${summary.total} đã duyệt` : "SP chờ duyệt"}
          </span>
        </p>
        <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
          {isSeller ? (
            <>
              Chờ duyệt:{" "}
              <strong className={summary.sellerPendingCount > 0 ? "text-amber-800" : "text-slate-800"}>
                {summary.sellerPendingCount}
              </strong>{" "}
              · Từ chối:{" "}
              <strong className={summary.sellerRejectedCount > 0 ? "text-rose-700" : "text-slate-800"}>
                {summary.sellerRejectedCount}
              </strong>
            </>
          ) : (
            <>
              SP Seller:{" "}
              <strong className="text-slate-800">{summary.sellerProductCount}</strong> · Đã
              duyệt: <strong className="text-emerald-700">{summary.sellerApprovedCount}</strong>
            </>
          )}
        </p>
      </button>

      {/* Card 4: Auto Stock Pool & Cumulative Units Sold */}
      {onOpenKeysTab ? (
        <button
          type="button"
          onClick={onOpenKeysTab}
          className="rounded-2xl border border-slate-200 bg-white p-3.5 text-left transition hover:border-[var(--accent-primary)]/45"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Kho tự động &amp; Lượt bán</span>
            <TrendingUp className="h-4 w-4 text-slate-500" />
          </div>
          <p className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums">
            {summary.totalAvailableKeys.toLocaleString("vi-VN")}
            <span className="ml-1.5 text-xs font-normal text-slate-500">mục sẵn</span>
          </p>
          <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500 tabular-nums">
            <Layers className="h-3 w-3 text-slate-500" />
            <span>
              Đã bán tích lũy:{" "}
              <strong className="text-slate-900">
                {summary.totalUnitsSold.toLocaleString("vi-VN")}
              </strong>{" "}
              lượt
            </span>
          </p>
        </button>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Kho tự động &amp; Lượt bán</span>
            <TrendingUp className="h-4 w-4 text-slate-500" />
          </div>
          <p className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums">
            {summary.totalAvailableKeys.toLocaleString("vi-VN")}
            <span className="ml-1.5 text-xs font-normal text-slate-500">mục sẵn</span>
          </p>
          <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500 tabular-nums">
            <Layers className="h-3 w-3 text-slate-500" />
            <span>
              Đã bán tích lũy:{" "}
              <strong className="text-slate-900">
                {summary.totalUnitsSold.toLocaleString("vi-VN")}
              </strong>{" "}
              lượt
            </span>
          </p>
        </div>
      )}
    </section>
  );
}

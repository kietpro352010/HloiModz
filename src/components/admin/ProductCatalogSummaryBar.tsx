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
}

export function ProductCatalogSummaryBar({
  summary,
  isSeller,
  activeModeFilter,
  onSelectMode,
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
            ? "border-[#8B5CF6]/55 bg-[#121217]"
            : "border-white/10 bg-[#121217] hover:border-white/25"
        }`}
      >
        <div className="flex items-center justify-between text-xs text-zinc-400">
          <span>Tổng sản phẩm</span>
          <Package className="h-4 w-4 text-[#c084fc]" />
        </div>
        <p className="mt-1.5 font-mono text-xl font-bold text-[#FAFAFA] tabular-nums">
          {summary.total.toLocaleString("vi-VN")}
        </p>
        <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
          Mở bán: <strong className="text-emerald-300">{summary.active}</strong> · Ẩn:{" "}
          <strong className="text-zinc-200">{summary.inactive}</strong> · Tự động:{" "}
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
              ? "border-rose-500/35 bg-[#121217] hover:border-rose-400/60"
              : hasStockAlert
                ? "border-amber-500/35 bg-[#121217] hover:border-amber-400/60"
                : "border-white/10 bg-[#121217] hover:border-white/25"
        }`}
      >
        <div className="flex items-center justify-between text-xs text-zinc-400">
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
              ? "text-rose-300"
              : hasStockAlert
                ? "text-amber-300"
                : "text-[#FAFAFA]"
          }`}
        >
          {summary.stockAlertCount.toLocaleString("vi-VN")}
        </p>
        <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
          {hasStockAlert ? (
            <>
              Hết hàng:{" "}
              <strong className="text-rose-300">{summary.outOfStockCount}</strong> · Sắp
              hết: <strong className="text-amber-300">{summary.lowStockCount}</strong>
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
            : "border-white/10 bg-[#121217] hover:border-white/25"
        }`}
      >
        <div className="flex items-center justify-between text-xs text-zinc-400">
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
              ? "text-amber-300"
              : "text-[#FAFAFA]"
          }`}
        >
          {isSeller
            ? summary.sellerApprovedCount.toLocaleString("vi-VN")
            : summary.sellerPendingCount.toLocaleString("vi-VN")}
          <span className="ml-1.5 text-xs font-normal text-zinc-400">
            {isSeller ? `/ ${summary.total} đã duyệt` : "SP chờ duyệt"}
          </span>
        </p>
        <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
          {isSeller ? (
            <>
              Chờ duyệt:{" "}
              <strong className={summary.sellerPendingCount > 0 ? "text-amber-300" : "text-zinc-200"}>
                {summary.sellerPendingCount}
              </strong>{" "}
              · Từ chối:{" "}
              <strong className={summary.sellerRejectedCount > 0 ? "text-rose-300" : "text-zinc-200"}>
                {summary.sellerRejectedCount}
              </strong>
            </>
          ) : (
            <>
              SP Seller:{" "}
              <strong className="text-zinc-200">{summary.sellerProductCount}</strong> · Đã
              duyệt: <strong className="text-emerald-300">{summary.sellerApprovedCount}</strong>
            </>
          )}
        </p>
      </button>

      {/* Card 4: Auto Stock Pool & Cumulative Units Sold */}
      <div className="rounded-2xl border border-white/10 bg-[#121217] p-3.5">
        <div className="flex items-center justify-between text-xs text-zinc-400">
          <span>Kho tự động &amp; Lượt bán</span>
          <TrendingUp className="h-4 w-4 text-zinc-400" />
        </div>
        <p className="mt-1.5 font-mono text-xl font-bold text-[#FAFAFA] tabular-nums">
          {summary.totalAvailableKeys.toLocaleString("vi-VN")}
          <span className="ml-1.5 text-xs font-normal text-zinc-400">mục sẵn</span>
        </p>
        <p className="mt-1 flex items-center gap-1 text-[11px] text-zinc-400 tabular-nums">
          <Layers className="h-3 w-3 text-zinc-400" />
          <span>
            Đã bán tích lũy:{" "}
            <strong className="text-white">
              {summary.totalUnitsSold.toLocaleString("vi-VN")}
            </strong>{" "}
            lượt
          </span>
        </p>
      </div>
    </section>
  );
}

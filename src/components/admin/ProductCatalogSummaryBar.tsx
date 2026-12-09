"use client";

import {
  AlertTriangle,
  Clock,
  KeyRound,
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

  const thirdCardHelpText =
    thirdCardTargetMode === "seller_pending"
      ? "Bấm để lọc danh sách chờ Admin duyệt"
      : thirdCardTargetMode === "seller_rejected"
        ? "Bấm để lọc SP bị Admin từ chối"
        : "Bấm để lọc SP đang tạm ẩn";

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
        className={`rounded-2xl border p-4 text-left transition ${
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
          Đang bán: <strong className="text-emerald-300">{summary.active}</strong> · Tạm
          ẩn: <strong className="text-zinc-200">{summary.inactive}</strong>
        </p>
        <p className="mt-0.5 text-[10px] text-zinc-500 tabular-nums">
          Tự động: {summary.autoCount} · Thủ công: {summary.manualCount}
          {summary.freeCount > 0 ? ` · Free: ${summary.freeCount}` : ""}
        </p>
      </button>

      {/* Card 2: Stock Health */}
      <button
        type="button"
        aria-pressed={activeModeFilter === "stock_alert"}
        onClick={() =>
          onSelectMode(activeModeFilter === "stock_alert" ? "" : "stock_alert")
        }
        className={`rounded-2xl border p-4 text-left transition ${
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
                  : "text-emerald-400"
            }`}
          />
        </div>
        <p
          className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${
            summary.outOfStockCount > 0
              ? "text-rose-300"
              : hasStockAlert
                ? "text-amber-300"
                : "text-emerald-300"
          }`}
        >
          {summary.stockAlertCount.toLocaleString("vi-VN")}
        </p>
        <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
          Hết hàng:{" "}
          <strong className="text-rose-300">{summary.outOfStockCount}</strong> · Sắp
          hết: <strong className="text-amber-300">{summary.lowStockCount}</strong>
        </p>
        <p className="mt-0.5 text-[10px] text-zinc-500">
          {hasStockAlert
            ? "Bấm để lọc riêng SP cần nạp kho"
            : "Tất cả kho đang đủ hàng"}
        </p>
      </button>

      {/* Card 3: Seller Moderation & Visibility */}
      <button
        type="button"
        aria-pressed={thirdCardActive}
        onClick={() =>
          onSelectMode(activeModeFilter === thirdCardTargetMode ? "" : thirdCardTargetMode)
        }
        className={`rounded-2xl border p-4 text-left transition ${
          thirdCardActive
            ? "border-amber-400/60 bg-amber-500/10"
            : "border-white/10 bg-[#121217] hover:border-white/25"
        }`}
      >
        <div className="flex items-center justify-between text-xs text-zinc-400">
          <span>{isSeller ? "Trạng thái duyệt lên shop" : "Kiểm duyệt Đối tác"}</span>
          <Clock
            className={`h-4 w-4 ${
              summary.sellerPendingCount > 0 ? "text-amber-400" : "text-cyan-400"
            }`}
          />
        </div>
        <p className="mt-1.5 font-mono text-xl font-bold text-[#FAFAFA] tabular-nums">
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
              <strong className="text-amber-300">{summary.sellerPendingCount}</strong> · Từ
              chối: <strong className="text-rose-300">{summary.sellerRejectedCount}</strong>
            </>
          ) : (
            <>
              SP Seller:{" "}
              <strong className="text-cyan-200">{summary.sellerProductCount}</strong> · Đã
              duyệt: <strong className="text-emerald-300">{summary.sellerApprovedCount}</strong>
            </>
          )}
        </p>
        <p className="mt-0.5 text-[10px] text-zinc-500">
          {thirdCardHelpText}
        </p>
      </button>

      {/* Card 4: Available FIFO Keys & Cumulative Units Sold */}
      <div className="rounded-2xl border border-white/10 bg-[#121217] p-4">
        <div className="flex items-center justify-between text-xs text-zinc-400">
          <span>Kho Key FIFO &amp; Lượt bán</span>
          <TrendingUp className="h-4 w-4 text-emerald-400" />
        </div>
        <p className="mt-1.5 font-mono text-xl font-bold text-emerald-300 tabular-nums">
          {summary.totalAvailableKeys.toLocaleString("vi-VN")}
          <span className="ml-1.5 text-xs font-normal text-zinc-400">key sẵn</span>
        </p>
        <p className="mt-1 flex items-center gap-1 text-[11px] text-zinc-400 tabular-nums">
          <KeyRound className="h-3 w-3 text-cyan-300" />
          <span>
            Đã bán tích lũy:{" "}
            <strong className="text-white">
              {summary.totalUnitsSold.toLocaleString("vi-VN")}
            </strong>{" "}
            lượt
          </span>
        </p>
        <p className="mt-0.5 text-[10px] text-zinc-500">
          Tính trên toàn bộ {summary.total} sản phẩm trong phạm vi
        </p>
      </div>
    </section>
  );
}

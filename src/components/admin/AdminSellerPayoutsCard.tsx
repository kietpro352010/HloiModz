"use client";

import { BadgeCheck, Coins, ExternalLink, Layers, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { adminConfirmSellerOrderPayoutAction } from "@/app/admin/orders/actions";
import { adminBatchConfirmSellerPayoutAction } from "@/app/admin/sellers/actions";
import { AdminDialog } from "@/components/admin/AdminDialog";
import {
  AdminFeedbackBanner,
  type AdminFeedbackState,
} from "@/components/admin/AdminFeedbackBanner";
import { dispatchToast } from "@/components/shared/ToastProvider";

export interface AdminSellerPayoutRow {
  orderId: string;
  orderCode: string;
  productName: string;
  quantity: number;
  totalAmount: number;
  cashPaid?: number;
  bonusPaid?: number;
  buyerHandle: string;
  sellerId: string;
  sellerHandle: string;
  fulfillmentMode: string;
  completedAt: string | null;
  settlementStatus: "pending_admin_review" | "settled";
  payoutAmount: number | null;
  settledAt: string | null;
  note: string | null;
}

interface AdminSellerPayoutsCardProps {
  pendingRows: AdminSellerPayoutRow[];
  settledRows: AdminSellerPayoutRow[];
}

const PAYOUT_SHARE_PRESETS = [100, 95, 90, 85, 80] as const;

function formatShortVnTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

export function AdminSellerPayoutsCard({
  pendingRows,
  settledRows,
}: AdminSellerPayoutsCardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<AdminFeedbackState | null>(null);
  const [sellerFilter, setSellerFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Single-order payout modal
  const [selectedRow, setSelectedRow] = useState<AdminSellerPayoutRow | null>(
    null
  );
  const [payoutAmountInput, setPayoutAmountInput] = useState("");
  const [isBonus, setIsBonus] = useState(false);
  const [note, setNote] = useState("");

  // Batch payout by Seller modal
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchSellerId, setBatchSellerId] = useState("");
  const [batchPercent, setBatchPercent] = useState(100);
  const [batchIsBonus, setBatchIsBonus] = useState(false);
  const [batchNote, setBatchNote] = useState("");

  const sellerPendingGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        sellerId: string;
        sellerHandle: string;
        rows: AdminSellerPayoutRow[];
        grossTotal: number;
      }
    >();
    for (const row of pendingRows) {
      const existing = map.get(row.sellerId);
      if (existing) {
        existing.rows.push(row);
        existing.grossTotal += row.totalAmount;
      } else {
        map.set(row.sellerId, {
          sellerId: row.sellerId,
          sellerHandle: row.sellerHandle,
          rows: [row],
          grossTotal: row.totalAmount,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.grossTotal - a.grossTotal);
  }, [pendingRows]);

  const filteredPendingRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pendingRows.filter((row) => {
      if (sellerFilter !== "all" && row.sellerId !== sellerFilter) {
        return false;
      }
      if (!q) return true;
      return (
        row.orderCode.toLowerCase().includes(q) ||
        row.productName.toLowerCase().includes(q) ||
        row.sellerHandle.toLowerCase().includes(q) ||
        row.buyerHandle.toLowerCase().includes(q)
      );
    });
  }, [pendingRows, sellerFilter, searchQuery]);

  if (pendingRows.length === 0 && settledRows.length === 0) {
    return null;
  }

  const openConfirmModal = (row: AdminSellerPayoutRow) => {
    setFeedback(null);
    setSelectedRow(row);
    const hasBonusPaid = (row.bonusPaid ?? 0) > 0;
    const defaultPayout =
      hasBonusPaid && typeof row.cashPaid === "number"
        ? Math.max(0, row.cashPaid)
        : row.totalAmount;
    setPayoutAmountInput(String(defaultPayout));
    setIsBonus(false);
    setNote(`Xác nhận cộng tiền đơn Seller ${row.orderCode}`);
  };

  const openBatchModal = (preselectSellerId?: string) => {
    const targetId =
      preselectSellerId ||
      (sellerFilter !== "all" ? sellerFilter : sellerPendingGroups[0]?.sellerId) ||
      "";
    const group = sellerPendingGroups.find((g) => g.sellerId === targetId);
    setFeedback(null);
    setBatchSellerId(targetId);
    setBatchPercent(100);
    setBatchIsBonus(false);
    setBatchNote(
      group
        ? `Quyết toán gộp ${group.rows.length} đơn hoàn tất của Seller @${group.sellerHandle}`
        : "Quyết toán gộp các đơn Seller hoàn tất"
    );
    setBatchModalOpen(true);
  };

  const activeBatchGroup =
    sellerPendingGroups.find((g) => g.sellerId === batchSellerId) ?? null;
  const batchEligibleRows = activeBatchGroup ? activeBatchGroup.rows.slice(0, 50) : [];
  const batchGrossTotal = batchEligibleRows.reduce(
    (sum, r) => sum + r.totalAmount,
    0
  );
  const batchBonusTotal = batchEligibleRows.reduce(
    (sum, r) => sum + Math.max(0, r.bonusPaid ?? 0),
    0
  );
  const batchCashTotal = Math.max(0, batchGrossTotal - batchBonusTotal);
  const batchNetTotal = batchEligibleRows.reduce(
    (sum, r) => sum + Math.round((r.totalAmount * batchPercent) / 100),
    0
  );
  const batchPlatformFee = Math.max(0, batchGrossTotal - batchNetTotal);

  const handleConfirmPayout = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedRow) return;
    setFeedback(null);
    const parsedAmount = Math.trunc(Number(payoutAmountInput));
    startTransition(async () => {
      const res = await adminConfirmSellerOrderPayoutAction({
        orderId: selectedRow.orderId,
        payoutAmount: parsedAmount,
        isBonus,
        note,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setSelectedRow(null);
        setPayoutAmountInput("");
        setNote("");
        dispatchToast({
          title: "Đã cộng tiền vào ví Seller",
          description: res.message,
          tone: "success",
        });
        router.refresh();
      }
    });
  };

  const handleConfirmBatchPayout = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!activeBatchGroup || batchEligibleRows.length === 0) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await adminBatchConfirmSellerPayoutAction({
        sellerId: activeBatchGroup.sellerId,
        orderIds: batchEligibleRows.map((r) => r.orderId),
        payoutPercent: batchPercent,
        isBonus: batchIsBonus,
        note: batchNote,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setBatchModalOpen(false);
        dispatchToast({
          title: "Quyết toán gộp Seller thành công",
          description: res.message,
          tone: "success",
        });
        router.refresh();
      }
    });
  };

  return (
    <section
      aria-label="Đối soát & Cộng tiền Seller (Đối tác)"
      className="vault-card space-y-4 rounded-2xl p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <h2 className="flex flex-wrap items-center gap-2 text-base font-bold text-slate-900">
            <Coins className="h-4 w-4 text-emerald-500" />
            <span>Đối soát &amp; Cộng tiền Seller (Đối tác)</span>
            {pendingRows.length > 0 && (
              <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-800 tabular-nums">
                {pendingRows.length} đơn chờ cộng tiền
              </span>
            )}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Seller tự giao đơn thủ công hoặc bán qua kho tự động của họ. Admin có thể cộng từng đơn hoặc quyết toán gộp toàn bộ đơn theo Seller kèm chiết khấu sàn (%).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {sellerPendingGroups.length > 0 && (
            <button
              type="button"
              disabled={isPending}
              onClick={() => openBatchModal()}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cộng gộp theo Seller</span>
            </button>
          )}
          <Link
            href="/admin/transactions?tab=orders"
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-800 hover:border-blue-300"
          >
            <span>Xem tất cả đơn hàng</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      <AdminFeedbackBanner
        feedback={feedback}
        onDismiss={() => setFeedback(null)}
      />

      {pendingRows.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="Lọc đơn chờ cộng tiền theo Seller"
            value={sellerFilter}
            onChange={(e) => setSellerFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-slate-800"
          >
            <option value="all">
              Tất cả Seller ({pendingRows.length} đơn)
            </option>
            {sellerPendingGroups.map((g) => (
              <option key={g.sellerId} value={g.sellerId}>
                @{g.sellerHandle} ({g.rows.length} đơn ·{" "}
                {g.grossTotal.toLocaleString("vi-VN")} ₫)
              </option>
            ))}
          </select>

          <div className="relative min-w-[180px] flex-1 max-w-xs">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Tìm mã đơn hoặc sản phẩm chờ cộng tiền"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã đơn, sản phẩm..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-slate-900 placeholder:text-slate-500"
            />
          </div>
        </div>
      )}

      {pendingRows.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 text-center text-xs text-slate-500">
          Không có đơn Seller nào đang chờ xác nhận cộng tiền.
        </div>
      ) : filteredPendingRows.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 text-center text-xs text-slate-500">
          Không có đơn chờ cộng tiền nào khớp bộ lọc.
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="grid gap-2.5 md:hidden">
            {filteredPendingRows.map((row) => (
              <div
                key={`mob-payout-${row.orderId}`}
                className="space-y-2 rounded-xl border border-amber-200 bg-slate-50 p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-slate-900">
                      {row.orderCode}
                    </p>
                    <p className="mt-0.5 text-slate-600">
                      {row.productName} ×{row.quantity}
                    </p>
                  </div>
                  <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[11px] text-[#1447E6]">
                    @{row.sellerHandle}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500">
                  <span>Khách: @{row.buyerHandle}</span>
                  <div className="text-right font-mono tabular-nums">
                    <div className="font-semibold text-[#1447E6] whitespace-nowrap">
                      {row.totalAmount.toLocaleString("vi-VN")} ₫
                    </div>
                    {(row.bonusPaid ?? 0) > 0 && (
                      <div className="text-[10px] font-semibold text-amber-800 whitespace-nowrap">
                        Gồm {(row.bonusPaid ?? 0).toLocaleString("vi-VN")} ₫ thưởng
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-zinc-500">
                    Hoàn tất: {formatShortVnTime(row.completedAt)}
                  </span>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => openConfirmModal(row)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    <Coins className="h-3.5 w-3.5" />
                    <span>Xác nhận cộng tiền</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 uppercase text-slate-500">
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Mã đơn
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Seller
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Sản phẩm &amp; Khách
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Giá trị đơn
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Hoàn tất lúc
                  </th>
                  <th scope="col" className="py-2 text-right font-medium">
                    Đối soát
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredPendingRows.map((row) => (
                  <tr key={row.orderId} className="text-slate-800">
                    <td className="py-2.5 pr-4 font-mono font-semibold text-slate-900">
                      {row.orderCode}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span className="inline-flex rounded border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[11px] text-[#1447E6]">
                        @{row.sellerHandle}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4">
                      <p className="font-medium text-slate-900">
                        {row.productName} ×{row.quantity}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Khách: @{row.buyerHandle} ·{" "}
                        {row.fulfillmentMode === "auto"
                          ? "Kho tự động"
                          : "Giao thủ công"}
                      </p>
                    </td>
                    <td className="py-2.5 pr-4 font-mono font-semibold text-[#1447E6] tabular-nums whitespace-nowrap">
                      <div>{row.totalAmount.toLocaleString("vi-VN")} ₫</div>
                      {(row.bonusPaid ?? 0) > 0 && (
                        <div className="mt-0.5 text-[10px] font-semibold text-amber-800">
                          Thưởng: {(row.bonusPaid ?? 0).toLocaleString("vi-VN")} ₫
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 text-[11px] text-slate-500">
                      {formatShortVnTime(row.completedAt)}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => openConfirmModal(row)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                      >
                        <Coins className="h-3.5 w-3.5" />
                        <span>Cộng tiền Seller</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {settledRows.length > 0 && (
        <div className="space-y-2 border-t border-slate-200 pt-3">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <BadgeCheck className="h-3.5 w-3.5" />
            <span>Đã xác nhận cộng tiền gần đây</span>
          </h3>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            {settledRows.slice(0, 6).map((row) => (
              <div
                key={`settled-${row.orderId}`}
                className="rounded-xl border border-emerald-200 bg-slate-50 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-900">
                    {row.orderCode}
                  </span>
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    +{(row.payoutAmount ?? row.totalAmount).toLocaleString("vi-VN")} ₫
                  </span>
                </div>
                <p className="mt-1 truncate text-[11px] text-slate-600">
                  @{row.sellerHandle} · {row.productName}
                </p>
                <p className="mt-0.5 text-[10px] text-zinc-500">
                  Đã đối soát · {formatShortVnTime(row.settledAt)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Single-Order Payout Modal */}
      <AdminDialog
        open={Boolean(selectedRow)}
        onClose={() => {
          setSelectedRow(null);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        title={
          selectedRow
            ? `Cộng tiền Seller — ${selectedRow.orderCode}`
            : "Cộng tiền Seller"
        }
        subtitle="Cộng tiền vào ví Seller và đánh dấu đơn này đã thanh toán xong."
      >
        {selectedRow && (
          <form onSubmit={handleConfirmPayout} className="space-y-3 text-xs">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-slate-600">
              <p>
                Sản phẩm:{" "}
                <strong className="text-slate-900">
                  {selectedRow.productName}
                </strong>{" "}
                ×{selectedRow.quantity}
              </p>
              <p className="mt-1">
                Seller nhận:{" "}
                <strong className="font-mono text-[#1447E6]">
                  @{selectedRow.sellerHandle}
                </strong>{" "}
                · Doanh thu đơn:{" "}
                <strong className="font-mono text-[#1447E6]">
                  {selectedRow.totalAmount.toLocaleString("vi-VN")} ₫
                </strong>
              </p>
              {(selectedRow.bonusPaid ?? 0) > 0 && (
                <p className="mt-1.5 rounded-lg border border-amber-300 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                  Lưu ý đối soát: Khách dùng{" "}
                  <strong className="font-mono">
                    {(selectedRow.bonusPaid ?? 0).toLocaleString("vi-VN")} ₫
                  </strong>{" "}
                  ví Khuyến mãi và{" "}
                  <strong className="font-mono">
                    {(
                      selectedRow.cashPaid ??
                      Math.max(0, selectedRow.totalAmount - (selectedRow.bonusPaid ?? 0))
                    ).toLocaleString("vi-VN")}{" "}
                    ₫
                  </strong>{" "}
                  tiền nạp thật. Mặc định gợi ý cộng phần tiền nạp thật để tránh chi nhầm tiền thưởng.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-slate-600">
                  Số tiền cộng vào ví Seller (VND)
                </label>
                <div className="flex flex-wrap items-center gap-1">
                  {(selectedRow.bonusPaid ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setPayoutAmountInput(
                          String(
                            Math.max(
                              0,
                              selectedRow.cashPaid ??
                                selectedRow.totalAmount - (selectedRow.bonusPaid ?? 0)
                            )
                          )
                        )
                      }
                      className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      Tiền thật
                    </button>
                  )}
                  {PAYOUT_SHARE_PRESETS.map((pct) => {
                    const computed = Math.round((selectedRow.totalAmount * pct) / 100);
                    return (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setPayoutAmountInput(String(computed))}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700 hover:border-blue-300 hover:text-[#1447E6]"
                      >
                        {pct}%
                      </button>
                    );
                  })}
                </div>
              </div>
              <input
                type="number"
                min={0}
                max={500_000_000}
                step={1}
                required
                value={payoutAmountInput}
                onChange={(e) => setPayoutAmountInput(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
              />
            </div>

            <label className="flex items-center gap-2 text-slate-800">
              <input
                type="checkbox"
                checked={isBonus}
                onChange={(e) => setIsBonus(e.target.checked)}
              />
              <span>
                Cộng vào ví Khuyến mãi (bỏ chọn = cộng vào Ví Tiền thật)
              </span>
            </label>

            <div>
              <label className="mb-1 block text-slate-600">
                Ghi chú đối soát (tối thiểu 5 ký tự)
              </label>
              <input
                type="text"
                required
                minLength={5}
                maxLength={400}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {isPending ? "Đang xử lý..." : "Xác nhận cộng tiền"}
              </button>
            </div>
          </form>
        )}
      </AdminDialog>

      {/* Batch Payout by Seller Modal */}
      <AdminDialog
        open={batchModalOpen}
        onClose={() => setBatchModalOpen(false)}
        disableBackdropClose={isPending}
        title="Quyết toán & Cộng gộp theo Seller"
        subtitle="Tự động cộng tiền hàng loạt toàn bộ đơn hoàn tất chưa quyết toán của 1 Seller (tối đa 50 đơn/đợt)."
      >
        <form onSubmit={handleConfirmBatchPayout} className="space-y-3.5 text-xs">
          <div className="space-y-1">
            <label className="block font-medium text-slate-700">
              Chọn Đối tác Seller
            </label>
            <select
              value={batchSellerId}
              onChange={(e) => {
                const nextId = e.target.value;
                setBatchSellerId(nextId);
                const g = sellerPendingGroups.find((item) => item.sellerId === nextId);
                if (g) {
                  setBatchNote(
                    `Quyết toán gộp ${Math.min(50, g.rows.length)} đơn hoàn tất của Seller @${g.sellerHandle}`
                  );
                }
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
            >
              {sellerPendingGroups.map((g) => (
                <option key={g.sellerId} value={g.sellerId}>
                  @{g.sellerHandle} — {g.rows.length} đơn chờ (
                  {g.grossTotal.toLocaleString("vi-VN")} ₫)
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="font-medium text-slate-700">
                Tỷ lệ Seller nhận (%)
              </label>
              <div className="flex flex-wrap items-center gap-1">
                {PAYOUT_SHARE_PRESETS.map((pct) => (
                  <button
                    key={`batch-${pct}`}
                    type="button"
                    onClick={() => setBatchPercent(pct)}
                    className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                      batchPercent === pct
                        ? "border-[#1447E6] bg-blue-50 text-[#1447E6]"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300"
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              required
              value={batchPercent}
              onChange={(e) => {
                const parsed = Number.parseInt(e.target.value, 10);
                setBatchPercent(
                  Number.isFinite(parsed) ? Math.min(100, Math.max(0, parsed)) : 0
                );
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
            />
          </div>

          {activeBatchGroup && (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2 rounded-xl border border-emerald-200 bg-emerald-500/10 p-3 text-[11px]">
                <div>
                  <p className="text-slate-600">Tổng {batchEligibleRows.length} đơn</p>
                  <p className="mt-0.5 font-mono font-bold text-slate-900 tabular-nums">
                    {batchGrossTotal.toLocaleString("vi-VN")} ₫
                  </p>
                </div>
                <div>
                  <p className="text-slate-600">Phí sàn ({100 - batchPercent}%)</p>
                  <p className="mt-0.5 font-mono font-bold text-slate-700 tabular-nums">
                    {batchPlatformFee.toLocaleString("vi-VN")} ₫
                  </p>
                </div>
                <div>
                  <p className="text-emerald-800 dark:text-emerald-300">Thực cộng ví</p>
                  <p className="mt-0.5 font-mono font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    +{batchNetTotal.toLocaleString("vi-VN")} ₫
                  </p>
                </div>
              </div>
              {batchBonusTotal > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-900">
                  Cảnh báo đối soát: Trong đợt này có{" "}
                  <strong className="font-mono">
                    {batchBonusTotal.toLocaleString("vi-VN")} ₫
                  </strong>{" "}
                  khách trả bằng ví Khuyến mãi (tiền nạp thật:{" "}
                  <strong className="font-mono">
                    {batchCashTotal.toLocaleString("vi-VN")} ₫
                  </strong>
                  ). Hãy cân nhắc duyệt lẻ từng đơn có tiền thưởng nếu muốn trừ riêng phần khuyến mãi.
                </div>
              )}
            </div>
          )}

          <label className="flex items-center gap-2 text-slate-800">
            <input
              type="checkbox"
              checked={batchIsBonus}
              onChange={(e) => setBatchIsBonus(e.target.checked)}
            />
            <span>Cộng vào ví Khuyến mãi (bỏ chọn = Ví Tiền thật)</span>
          </label>

          <div className="space-y-1">
            <label className="block text-slate-600">
              Ghi chú đối soát (tối thiểu 5 ký tự)
            </label>
            <input
              type="text"
              required
              minLength={5}
              maxLength={400}
              value={batchNote}
              onChange={(e) => setBatchNote(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isPending}
              onClick={() => setBatchModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isPending || batchEligibleRows.length === 0}
              className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {isPending
                ? "Đang quyết toán..."
                : `Xác nhận cộng gộp (${batchEligibleRows.length} đơn)`}
            </button>
          </div>
        </form>
      </AdminDialog>
    </section>
  );
}

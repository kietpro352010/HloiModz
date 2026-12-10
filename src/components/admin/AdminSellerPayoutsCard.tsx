"use client";

import { BadgeCheck, Coins, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { adminConfirmSellerOrderPayoutAction } from "@/app/admin/orders/actions";
import { AdminDialog } from "@/components/admin/AdminDialog";
import {
  AdminFeedbackBanner,
  type AdminFeedbackState,
} from "@/components/admin/AdminFeedbackBanner";

export interface AdminSellerPayoutRow {
  orderId: string;
  orderCode: string;
  productName: string;
  quantity: number;
  totalAmount: number;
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
  const [selectedRow, setSelectedRow] = useState<AdminSellerPayoutRow | null>(
    null
  );
  const [payoutAmountInput, setPayoutAmountInput] = useState("");
  const [isBonus, setIsBonus] = useState(false);
  const [note, setNote] = useState("");

  if (pendingRows.length === 0 && settledRows.length === 0) {
    return null;
  }

  const openConfirmModal = (row: AdminSellerPayoutRow) => {
    setFeedback(null);
    setSelectedRow(row);
    setPayoutAmountInput(String(row.totalAmount));
    setIsBonus(false);
    setNote(`Xác nhận cộng tiền đơn Seller ${row.orderCode}`);
  };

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
        router.refresh();
      }
    });
  };

  return (
    <section
      aria-label="Đối soát & Cộng tiền Seller (Đối tác)"
      className="vault-card space-y-4 rounded-2xl p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-[#FAFAFA]">
            <Coins className="h-4 w-4 text-emerald-400" />
            <span>Đối soát &amp; Cộng tiền Seller (Đối tác)</span>
            {pendingRows.length > 0 && (
              <span className="inline-flex items-center rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-200 tabular-nums">
                {pendingRows.length} đơn chờ cộng tiền
              </span>
            )}
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Seller tự giao đơn thủ công hoặc bán qua kho tự động của họ. Khi đơn hoàn tất, Admin kiểm tra và bấm xác nhận cộng tiền thủ công vào ví Seller.
          </p>
        </div>
        <Link
          href="/admin/transactions?tab=orders"
          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#09090B] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-white/25"
        >
          <span>Xem tất cả đơn hàng</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      </div>

      <AdminFeedbackBanner
        feedback={feedback}
        onDismiss={() => setFeedback(null)}
      />

      {pendingRows.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#09090B] px-4 py-4 text-center text-xs text-zinc-400">
          Không có đơn Seller nào đang chờ xác nhận cộng tiền.
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="grid gap-2.5 md:hidden">
            {pendingRows.map((row) => (
              <div
                key={`mob-payout-${row.orderId}`}
                className="space-y-2 rounded-xl border border-amber-500/20 bg-[#09090B] p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-white">
                      {row.orderCode}
                    </p>
                    <p className="mt-0.5 text-zinc-300">
                      {row.productName} ×{row.quantity}
                    </p>
                  </div>
                  <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-[11px] text-indigo-200">
                    @{row.sellerHandle}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-zinc-400">
                  <span>Khách: @{row.buyerHandle}</span>
                  <span className="font-mono font-semibold text-[#c084fc] tabular-nums">
                    {row.totalAmount.toLocaleString("vi-VN")} ₫
                  </span>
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
                <tr className="border-b border-white/10 uppercase text-zinc-400">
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
              <tbody className="divide-y divide-white/5">
                {pendingRows.map((row) => (
                  <tr key={row.orderId} className="text-zinc-200">
                    <td className="py-2.5 pr-4 font-mono font-semibold text-white">
                      {row.orderCode}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span className="inline-flex rounded border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-[11px] text-indigo-200">
                        @{row.sellerHandle}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4">
                      <p className="font-medium text-white">
                        {row.productName} ×{row.quantity}
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        Khách: @{row.buyerHandle} ·{" "}
                        {row.fulfillmentMode === "auto"
                          ? "Kho key tự động"
                          : "Giao thủ công"}
                      </p>
                    </td>
                    <td className="py-2.5 pr-4 font-mono font-semibold text-[#c084fc] tabular-nums">
                      {row.totalAmount.toLocaleString("vi-VN")} ₫
                    </td>
                    <td className="py-2.5 pr-4 text-[11px] text-zinc-400">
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
        <div className="space-y-2 border-t border-white/[0.08] pt-3">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
            <BadgeCheck className="h-3.5 w-3.5" />
            <span>Đã xác nhận cộng tiền gần đây</span>
          </h3>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            {settledRows.slice(0, 6).map((row) => (
              <div
                key={`settled-${row.orderId}`}
                className="rounded-xl border border-emerald-500/20 bg-[#09090B] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-white">
                    {row.orderCode}
                  </span>
                  <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                    +{(row.payoutAmount ?? row.totalAmount).toLocaleString("vi-VN")} ₫
                  </span>
                </div>
                <p className="mt-1 truncate text-[11px] text-zinc-300">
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
        subtitle="Hành động này cộng số dư vào ví Seller qua sổ cái và đánh dấu đơn đã đối soát."
      >
        {selectedRow && (
          <form onSubmit={handleConfirmPayout} className="space-y-3 text-xs">
            <div className="rounded-xl border border-white/10 bg-[#09090B] p-3 text-zinc-300">
              <p>
                Sản phẩm:{" "}
                <strong className="text-white">
                  {selectedRow.productName}
                </strong>{" "}
                ×{selectedRow.quantity}
              </p>
              <p className="mt-1">
                Seller nhận:{" "}
                <strong className="font-mono text-indigo-300">
                  @{selectedRow.sellerHandle}
                </strong>{" "}
                · Doanh thu đơn:{" "}
                <strong className="font-mono text-[#c084fc]">
                  {selectedRow.totalAmount.toLocaleString("vi-VN")} ₫
                </strong>
              </p>
            </div>

            <div>
              <label className="mb-1 block text-zinc-300">
                Số tiền cộng vào ví Seller (VND)
              </label>
              <input
                type="number"
                min={0}
                max={500_000_000}
                step={1}
                required
                value={payoutAmountInput}
                onChange={(e) => setPayoutAmountInput(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
              />
            </div>

            <label className="flex items-center gap-2 text-zinc-200">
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
              <label className="mb-1 block text-zinc-300">
                Ghi chú đối soát (tối thiểu 5 ký tự)
              </label>
              <input
                type="text"
                required
                minLength={5}
                maxLength={400}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                className="rounded-xl border border-white/10 px-4 py-2 text-zinc-300"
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
    </section>
  );
}

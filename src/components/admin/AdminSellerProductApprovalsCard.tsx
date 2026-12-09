"use client";

import {
  Check,
  Clock,
  Eye,
  PackageCheck,
  Store,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { reviewSellerProductApprovalAction } from "@/app/admin/products/actions";
import { AdminDialog } from "@/components/admin/AdminDialog";
import {
  ProductLivePreview,
  type ProductPreviewData,
} from "@/components/admin/ProductLivePreview";
import { dispatchToast } from "@/components/shared/ToastProvider";

export interface PendingSellerProductItem {
  id: string;
  name: string;
  slug: string;
  price: number;
  productMode: ProductPreviewData["productMode"];
  isFixedAuto: boolean;
  sellerHandle: string;
  submittedAt: string;
  preview: ProductPreviewData;
}

interface AdminSellerProductApprovalsCardProps {
  pendingProducts: PendingSellerProductItem[];
}

function formatShortVnTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

export function AdminSellerProductApprovalsCard({
  pendingProducts,
}: AdminSellerProductApprovalsCardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [previewTarget, setPreviewTarget] =
    useState<PendingSellerProductItem | null>(null);
  const [rejectTarget, setRejectTarget] =
    useState<PendingSellerProductItem | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const dialogFeedback = feedback
    ? { type: (feedback.ok ? "success" : "error") as "success" | "error", text: feedback.text }
    : null;

  if (pendingProducts.length === 0 && !feedback) {
    return null;
  }

  const handleApprove = (item: PendingSellerProductItem) => {
    setFeedback(null);
    startTransition(async () => {
      try {
        const res = await reviewSellerProductApprovalAction({
          productId: item.id,
          decision: "approve",
        });
        setFeedback({ ok: res.ok, text: res.message });
        if (res.ok) {
          setPreviewTarget(null);
          dispatchToast({
            title: "Đã duyệt sản phẩm Seller lên cửa hàng",
            description: res.message,
            tone: "success",
          });
          router.refresh();
        }
      } catch {
        setFeedback({
          ok: false,
          text: "Lỗi kết nối khi duyệt sản phẩm. Vui lòng thử lại.",
        });
      }
    });
  };

  const handleRejectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setFeedback(null);
    startTransition(async () => {
      try {
        const res = await reviewSellerProductApprovalAction({
          productId: rejectTarget.id,
          decision: "reject",
          reason: rejectReason.trim(),
        });
        setFeedback({ ok: res.ok, text: res.message });
        if (res.ok) {
          setRejectTarget(null);
          setRejectReason("");
          setPreviewTarget(null);
          dispatchToast({
            title: "Đã từ chối sản phẩm Seller",
            description: res.message,
            tone: "info",
          });
          router.refresh();
        }
      } catch {
        setFeedback({
          ok: false,
          text: "Lỗi kết nối khi từ chối sản phẩm. Vui lòng thử lại.",
        });
      }
    });
  };

  return (
    <section
      aria-label="Sản phẩm Seller chờ duyệt"
      className="vault-card space-y-3 rounded-2xl border border-cyan-500/30 bg-[#121217] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-cyan-500/35 bg-cyan-500/15">
            <PackageCheck className="h-4 w-4 text-cyan-300" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-[#FAFAFA]">
              Duyệt sản phẩm Seller mới ({pendingProducts.length})
            </h2>
            <p className="text-[11px] text-zinc-400">
              Sản phẩm do Đối tác (Seller) tạo chỉ hiển thị công khai trên cửa hàng sau khi Admin xem trước và phê duyệt.
            </p>
          </div>
        </div>
        <Link
          href="/admin/products?mode=seller_pending"
          className="text-xs font-medium text-cyan-300 hover:underline"
        >
          Mở danh sách chờ duyệt →
        </Link>
      </div>

      {feedback && (
        <p
          role={feedback.ok ? "status" : "alert"}
          className={`rounded-xl border px-3 py-2 text-xs ${
            feedback.ok
              ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/35 bg-rose-500/10 text-rose-200"
          }`}
        >
          {feedback.text}
        </p>
      )}

      {pendingProducts.length === 0 ? (
        <p className="py-3 text-center text-xs text-zinc-400">
          Không còn sản phẩm Seller nào đang chờ duyệt.
        </p>
      ) : (
        <div className="space-y-2.5">
          {pendingProducts.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#09090B] p-3.5 text-xs"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-white">{item.name}</span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/35 bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] text-cyan-200">
                    <Store className="h-3 w-3" aria-hidden="true" />
                    <span>@{item.sellerHandle}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    <span>Chờ duyệt</span>
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  <span className="font-mono font-semibold text-[#c084fc] tabular-nums">
                    {item.price.toLocaleString("vi-VN")} ₫
                  </span>
                  {" · "}
                  <span>
                    {item.productMode === "free_link" || item.productMode === "free_direct"
                      ? "Miễn phí"
                      : item.productMode === "paid_auto"
                        ? "Hàng tự động"
                        : "Hàng thủ công"}
                  </span>
                  {" · "}
                  <span>Gửi lúc {formatShortVnTime(item.submittedAt)}</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setPreviewTarget(item)}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-white/15 bg-[#121217] px-3 py-1.5 font-medium text-zinc-200 hover:border-white/30 hover:text-white"
                >
                  <Eye className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
                  <span>Xem trước</span>
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleApprove(item)}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Duyệt lên shop</span>
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => {
                    setRejectTarget(item);
                    setRejectReason("");
                  }}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 font-medium text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Từ chối</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Preview + Review Dialog */}
      <AdminDialog
        open={Boolean(previewTarget)}
        onClose={() => setPreviewTarget(null)}
        feedback={dialogFeedback}
        onDismissFeedback={() => setFeedback(null)}
        maxWidthClassName="max-w-3xl"
        title={previewTarget ? `Xem trước: ${previewTarget.name}` : "Xem trước sản phẩm"}
        subtitle={
          previewTarget
            ? `Đối tác @${previewTarget.sellerHandle} · Gửi lúc ${formatShortVnTime(previewTarget.submittedAt)}`
            : undefined
        }
      >
        {previewTarget && (
          <div className="space-y-4">
            <ProductLivePreview product={previewTarget.preview} defaultTab="detail" />
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 pt-3 text-xs">
              <button
                type="button"
                onClick={() => setPreviewTarget(null)}
                className="min-h-9 rounded-xl border border-white/15 px-3.5 py-2 text-zinc-300 hover:text-white"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  const target = previewTarget;
                  setPreviewTarget(null);
                  setRejectTarget(target);
                  setRejectReason("");
                }}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
              >
                <XCircle className="h-4 w-4" />
                <span>Từ chối</span>
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleApprove(previewTarget)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                <span>Duyệt đưa lên cửa hàng</span>
              </button>
            </div>
          </div>
        )}
      </AdminDialog>

      {/* Reject Reason Dialog */}
      <AdminDialog
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        disableBackdropClose={isPending}
        feedback={dialogFeedback}
        onDismissFeedback={() => setFeedback(null)}
        maxWidthClassName="max-w-md"
        title={rejectTarget ? `Từ chối: ${rejectTarget.name}` : "Từ chối sản phẩm"}
        subtitle="Nhập lý do rõ ràng để Seller chỉnh sửa và gửi duyệt lại."
      >
        {rejectTarget && (
          <form onSubmit={handleRejectSubmit} className="space-y-3 text-xs">
            <textarea
              rows={3}
              required
              minLength={3}
              maxLength={400}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="VD: Vui lòng bổ sung ảnh minh họa và mô tả rõ điều kiện bảo hành..."
              className="w-full rounded-xl border border-white/15 bg-[#09090B] px-3 py-2 text-white focus:border-rose-400 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={isPending}
                onClick={() => setRejectTarget(null)}
                className="min-h-9 rounded-xl border border-white/10 px-3.5 py-2 text-zinc-300"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isPending || rejectReason.trim().length < 3}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
              >
                <XCircle className="h-4 w-4" />
                <span>{isPending ? "Đang gửi..." : "Xác nhận từ chối"}</span>
              </button>
            </div>
          </form>
        )}
      </AdminDialog>
    </section>
  );
}

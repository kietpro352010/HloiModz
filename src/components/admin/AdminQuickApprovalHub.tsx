"use client";

import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  ImagePlus,
  LifeBuoy,
  MessageSquare,
  Paperclip,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Wallet,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  adminApproveManualOrderAction,
  adminRefundOrderAction,
  adminStartOrderProcessingAction,
} from "@/app/admin/orders/actions";
import {
  adminApproveManualDepositAction,
  adminRejectManualDepositAction,
} from "@/app/admin/transactions/actions";
import {
  deleteAdminDraftDeliveryAssetsAction,
  uploadAdminDeliveryAssetAction,
} from "@/app/admin/upload-delivery-action";
import { AdminDialog } from "@/components/admin/AdminDialog";
import {
  AdminFeedbackBanner,
  type AdminFeedbackState,
} from "@/components/admin/AdminFeedbackBanner";
import { SCRATCH_CARD_VALUES } from "@/lib/constants/payment";
import { isSensitiveServiceField } from "@/lib/store/cart";
import type { OrderStatus, TicketStatus } from "@/lib/supabase/types";
import {
  encodeStructuredDeliveryPayload,
  type DeliveredFileItem,
} from "@/lib/utils/delivery-payload";
import { compressImageForUpload } from "@/lib/utils/image-compression";
import { measureStructuredDeliveryBudget } from "@/lib/constants/admin-upload";

export interface HubPendingOrder {
  id: string;
  order_code: string;
  buyerHandle: string;
  productName: string;
  quantity: number;
  total_amount: number;
  status: OrderStatus;
  customer_note: string | null;
  service_inputs: Record<string, string>;
  created_at: string;
}

export interface HubPendingDeposit {
  id: string;
  buyerHandle: string;
  provider?: string;
  amount: number;
  requested_amount?: number | null;
  transfer_note: string | null;
  user_note: string | null;
  app_trans_id: string;
  created_at: string;
  scratchCard?: {
    telco: string;
    card_value: number;
    credit_amount: number;
    serial_number: string;
    card_pin: string | null;
  } | null;
}

export interface HubOpenTicket {
  id: string;
  ticket_code: string;
  buyerHandle: string;
  subject: string;
  category: string;
  status: TicketStatus;
  last_message_at: string;
}

export interface AdminQuickApprovalHubProps {
  pendingOrders: HubPendingOrder[];
  pendingDeposits: HubPendingDeposit[];
  openTickets: HubOpenTicket[];
  totalPendingOrdersCount: number;
  totalPendingDepositsCount: number;
  totalOpenTicketsCount: number;
  pendingWithdrawalsCount?: number;
  unmatchedTransfersCount?: number;
  initialApproveDepositId?: string;
  initialDeliverOrderId?: string;
  isOwnerAdmin?: boolean;
  legacyAutoProductsCount?: number;
  permissions: {
    canOrders: boolean;
    canDeposits: boolean;
    canTickets: boolean;
    canProducts?: boolean;
    canKeys?: boolean;
  };
}

type HubFilterTab = "all" | "orders" | "deposits" | "tickets";

const QUICK_ORDER_DELIVERY_TEMPLATES = [
  "Đã hoàn thành gói cày thuê đúng yêu cầu. Mời bạn kiểm tra ảnh bàn giao và đổi mật khẩu tài khoản Roblox nhé.",
  "Đã gift vật phẩm / Gamepass thành công vào đúng tài khoản game bạn cung cấp.",
  "Đã kiểm tra và bàn giao đầy đủ thông tin đơn hàng. Cần hỗ trợ thêm hãy nhắn qua mục Chat hỗ trợ.",
];

const QUICK_REFUND_REASONS = [
  "Tạm hết hàng trong đợt duyệt này, hoàn 100% số dư vào ví.",
  "Thông tin dịch vụ chưa đầy đủ hoặc chưa đúng định dạng.",
  "Khách hàng yêu cầu hủy đơn trước khi xử lý.",
];

const QUICK_BANK_DEPOSIT_REJECT_REASONS = [
  "Chưa nhận được giao dịch chuyển khoản đúng số tiền & mã đối soát.",
  "Thông tin chuyển khoản không khớp với lệnh nạp trên hệ thống.",
];

const QUICK_CARD_DEPOSIT_REJECT_REASONS = [
  "Thẻ cào sai mã / sai số seri hoặc đã qua sử dụng.",
  "Thẻ cào không đúng mệnh giá đã chọn.",
];

function buildDefaultHubApproveDepositNote(dep: HubPendingDeposit): string {
  if (dep.provider === "scratch_card") {
    const telco = dep.scratchCard?.telco ? `${dep.scratchCard.telco} ` : "";
    const face = dep.requested_amount
      ? `(${dep.requested_amount.toLocaleString("vi-VN")} ₫) `
      : "";
    return `Đã kiểm tra thẻ cào ${telco}${face}— cộng 75% vào ví`;
  }
  return dep.transfer_note
    ? `Đã đối soát CK ${dep.transfer_note}`
    : "Đã đối soát giao dịch VietQR";
}

const VN_COMPACT_TIME_FMT = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Ho_Chi_Minh",
});

function formatVnCompactTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return VN_COMPACT_TIME_FMT.format(date);
}

export function AdminQuickApprovalHub({
  pendingOrders,
  pendingDeposits,
  openTickets,
  totalPendingOrdersCount,
  totalPendingDepositsCount,
  totalOpenTicketsCount,
  pendingWithdrawalsCount = 0,
  unmatchedTransfersCount = 0,
  initialApproveDepositId,
  initialDeliverOrderId,
  isOwnerAdmin = false,
  permissions,
}: AdminQuickApprovalHubProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<HubFilterTab>("all");
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<AdminFeedbackState | null>(null);
  const [revealedSecrets, setRevealedSecrets] = useState<
    Record<string, boolean>
  >({});
  const [revealedModalSecrets, setRevealedModalSecrets] = useState<
    Record<string, boolean>
  >({});

  // Order approve modal
  const [approveOrderTarget, setApproveOrderTarget] =
    useState<HubPendingOrder | null>(() => {
      if (!initialDeliverOrderId || !permissions.canOrders) return null;
      return pendingOrders.find((o) => o.id === initialDeliverOrderId) ?? null;
    });
  const [approveOrderKeys, setApproveOrderKeys] = useState("");
  const [approveOrderNote, setApproveOrderNote] = useState("");
  const [approveOrderImages, setApproveOrderImages] = useState<string[]>([]);
  const [approveOrderFiles, setApproveOrderFiles] = useState<DeliveredFileItem[]>([]);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [draftUploadedUrls, setDraftUploadedUrls] = useState<string[]>([]);
  const [uploadingHubAsset, setUploadingHubAsset] = useState(false);
  const [hubUploadError, setHubUploadError] = useState<string | null>(null);

  // Order refund modal
  const [refundOrderTarget, setRefundOrderTarget] =
    useState<HubPendingOrder | null>(null);
  const [refundOrderReason, setRefundOrderReason] = useState("");
  const [refundRevokeKeys, setRefundRevokeKeys] = useState(true);

  // Deposit approve & reject modals (supporting deep-link ?approveDeposit=<id>)
  const [approveDepositTarget, setApproveDepositTarget] =
    useState<HubPendingDeposit | null>(() => {
      if (!initialApproveDepositId || !permissions.canDeposits) return null;
      return (
        pendingDeposits.find((d) => d.id === initialApproveDepositId) ?? null
      );
    });
  const [approveDepositNote, setApproveDepositNote] = useState(() => {
    if (!initialApproveDepositId || !permissions.canDeposits) return "";
    const target = pendingDeposits.find((d) => d.id === initialApproveDepositId);
    return target ? buildDefaultHubApproveDepositNote(target) : "";
  });
  const [approveDepositActualCardValue, setApproveDepositActualCardValue] =
    useState("");
  const [rejectDepositTarget, setRejectDepositTarget] =
    useState<HubPendingDeposit | null>(null);
  const [rejectDepositReason, setRejectDepositReason] = useState("");

  const deliveryBudget = useMemo(
    () =>
      measureStructuredDeliveryBudget({
        text: approveOrderNote,
        images: approveOrderImages,
        files: approveOrderFiles,
      }),
    [approveOrderNote, approveOrderImages, approveOrderFiles]
  );

  const inHubQueueCount =
    (permissions.canOrders ? totalPendingOrdersCount : 0) +
    (permissions.canDeposits ? totalPendingDepositsCount : 0) +
    (permissions.canTickets ? totalOpenTicketsCount : 0);
  const totalActionable =
    inHubQueueCount + (permissions.canDeposits ? unmatchedTransfersCount : 0);
  void pendingWithdrawalsCount;

  const handleCopy = (token: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedToken(token);
    setTimeout(() => {
      setCopiedToken((prev) => (prev === token ? null : prev));
    }, 1600);
  };

  const cleanupDraftUrls = (urls: string[]) => {
    if (urls.length === 0) return;
    void deleteAdminDraftDeliveryAssetsAction(urls);
  };

  const handleCloseApproveOrderModal = () => {
    cleanupDraftUrls(draftUploadedUrls);
    setDraftUploadedUrls([]);
    setApproveOrderImages([]);
    setApproveOrderFiles([]);
    setApproveOrderTarget(null);
    setRevealedModalSecrets({});
    setHubUploadError(null);
    setFeedback((prev) => (prev?.type === "error" ? null : prev));
  };

  const handleQuickApproveDeposit = (dep: HubPendingDeposit) => {
    setFeedback(null);
    setApproveDepositTarget(dep);
    setApproveDepositNote(buildDefaultHubApproveDepositNote(dep));
    setApproveDepositActualCardValue("");
  };

  const handleStartOrderProcessing = (order: HubPendingOrder) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await adminStartOrderProcessingAction(order.id);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        router.refresh();
      }
    });
  };

  const handleConfirmApproveDepositSubmit = (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();
    if (!approveDepositTarget) return;
    setFeedback(null);
    const parsedActualCard =
      approveDepositTarget.provider === "scratch_card" &&
      approveDepositActualCardValue.trim()
        ? Number.parseInt(approveDepositActualCardValue, 10)
        : undefined;
    startTransition(async () => {
      const res = await adminApproveManualDepositAction({
        depositId: approveDepositTarget.id,
        note: approveDepositNote,
        actualCardValue:
          parsedActualCard && Number.isFinite(parsedActualCard)
            ? parsedActualCard
            : undefined,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setApproveDepositTarget(null);
        setApproveDepositNote("");
        setApproveDepositActualCardValue("");
        router.refresh();
      }
    });
  };

  const handleHubUploadImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setHubUploadError(null);
    setUploadingHubAsset(true);
    try {
      let count = approveOrderImages.length;
      for (const rawFile of Array.from(files)) {
        if (count >= 6) {
          setHubUploadError("Tối đa 6 ảnh bàn giao cho mỗi đơn.");
          break;
        }
        const compressed = await compressImageForUpload(rawFile, {
          maxDimension: 1280,
          quality: 0.78,
        });
        const fd = new FormData();
        fd.append("file", compressed);
        const res = await uploadAdminDeliveryAssetAction(fd);
        if (!res.ok) {
          setHubUploadError(res.error);
          break;
        }
        setPreviewUrls((prev) => ({ ...prev, [res.url]: res.previewUrl }));
        setDraftUploadedUrls((prev) =>
          prev.includes(res.url) ? prev : [...prev, res.url]
        );
        setApproveOrderImages((prev) =>
          prev.includes(res.url) || prev.length >= 6 ? prev : [...prev, res.url]
        );
        count += 1;
      }
    } finally {
      setUploadingHubAsset(false);
    }
  };

  const handleHubUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setHubUploadError(null);
    setUploadingHubAsset(true);
    try {
      let count = approveOrderFiles.length;
      for (const rawFile of Array.from(files)) {
        if (count >= 4) {
          setHubUploadError("Tối đa 4 tệp đính kèm (≤4MB/tệp).");
          break;
        }
        if (rawFile.size > 4 * 1024 * 1024) {
          setHubUploadError("Tệp vượt quá 4MB. Vui lòng dán link Drive ở ô lời nhắn.");
          break;
        }
        const fd = new FormData();
        fd.append("file", rawFile);
        const res = await uploadAdminDeliveryAssetAction(fd);
        if (!res.ok) {
          setHubUploadError(res.error);
          break;
        }
        setDraftUploadedUrls((prev) =>
          prev.includes(res.url) ? prev : [...prev, res.url]
        );
        setApproveOrderFiles((prev) =>
          prev.some((f) => f.url === res.url) || prev.length >= 4
            ? prev
            : [...prev, { url: res.url, name: res.name || rawFile.name }]
        );
        count += 1;
      }
    } finally {
      setUploadingHubAsset(false);
    }
  };

  const handleRejectDepositSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!rejectDepositTarget) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await adminRejectManualDepositAction({
        depositId: rejectDepositTarget.id,
        reason: rejectDepositReason,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setRejectDepositTarget(null);
        setRejectDepositReason("");
        router.refresh();
      }
    });
  };

  const handleApproveOrderSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!approveOrderTarget) return;
    if (!deliveryBudget.ok) {
      setHubUploadError(
        `Nội dung bàn giao vượt quá giới hạn ${deliveryBudget.overBy} ký tự. Vui lòng rút gọn lời nhắn hoặc bớt tệp đính kèm.`
      );
      return;
    }
    setFeedback(null);
    const encodedNote = encodeStructuredDeliveryPayload({
      text: approveOrderNote,
      images: approveOrderImages,
      files: approveOrderFiles,
    });
    startTransition(async () => {
      const canManageKeys = permissions.canKeys ?? true;
      const res = await adminApproveManualOrderAction({
        orderId: approveOrderTarget.id,
        rawKeys: canManageKeys ? approveOrderKeys : "",
        deliveryNote: encodedNote,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        const usedSet = new Set([
          ...approveOrderImages,
          ...approveOrderFiles.map((f) => f.url),
        ]);
        const unusedDrafts = draftUploadedUrls.filter((u) => !usedSet.has(u));
        cleanupDraftUrls(unusedDrafts);
        setDraftUploadedUrls([]);
        setApproveOrderTarget(null);
        setApproveOrderKeys("");
        setApproveOrderNote("");
        setApproveOrderImages([]);
        setApproveOrderFiles([]);
        setHubUploadError(null);
        router.refresh();
      }
    });
  };

  const handleRefundOrderSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!refundOrderTarget) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await adminRefundOrderAction({
        orderId: refundOrderTarget.id,
        reason: refundOrderReason,
        revokeKeys: isOwnerAdmin ? refundRevokeKeys : true,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setRefundOrderTarget(null);
        setRefundOrderReason("");
        router.refresh();
      }
    });
  };

  const showDeposits =
    permissions.canDeposits &&
    (activeTab === "all" || activeTab === "deposits") &&
    pendingDeposits.length > 0;
  const showOrders =
    permissions.canOrders &&
    (activeTab === "all" || activeTab === "orders") &&
    pendingOrders.length > 0;
  const showTickets =
    permissions.canTickets &&
    (activeTab === "all" || activeTab === "tickets") &&
    openTickets.length > 0;

  return (
    <section
      aria-label="Trung tâm duyệt đơn và yêu cầu thủ công"
      className="space-y-4 rounded-2xl border border-[#1447E6]/30 bg-white p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#1447E6]/35 bg-[#1447E6]/15">
            <ShieldCheck className="h-4 w-4 text-[#1447E6]" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Cần duyệt &amp; xử lý tay
              </h2>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                  totalActionable > 0
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                    : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                }`}
              >
                {totalActionable > 0
                  ? inHubQueueCount > 0 &&
                    unmatchedTransfersCount > 0 &&
                    permissions.canDeposits
                    ? `${totalActionable} mục chờ xử lý (${inHubQueueCount} duyệt · ${unmatchedTransfersCount} lệch)`
                    : `${totalActionable} mục chờ xử lý`
                  : "Sạch hàng đợi"}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Duyệt nạp tiền, nhận xử lý đơn thủ công và trả lời hỗ trợ nhanh.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isPending}
          onClick={() => router.refresh()}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-800 transition hover:border-[var(--accent-primary)]/45 hover:text-[var(--accent-primary)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isPending ? "animate-spin" : ""}`} />
          <span>Làm mới</span>
        </button>
      </div>

      <AdminFeedbackBanner
        feedback={feedback}
        onDismiss={() => setFeedback(null)}
      />

      {/* Alert Banner for Unmatched Bank Transfers */}
      {permissions.canDeposits && unmatchedTransfersCount > 0 && (
        <div className="grid gap-2">
          <Link
            href="/admin/transactions?tab=unmatched&status=unmatched"
            className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 transition hover:border-rose-400/60"
          >
            <span className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-700" />
              <span>
                Có <strong>{unmatchedTransfersCount}</strong> giao dịch ngân hàng lệch mã / lệch tiền chờ đối soát
              </span>
            </span>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-rose-700" />
          </Link>
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {(
          [
            {
              key: "all" as const,
              label: `Tất cả (${inHubQueueCount})`,
              show: true,
            },
            {
              key: "deposits" as const,
              label: `Nạp ví (${totalPendingDepositsCount})`,
              show: permissions.canDeposits,
            },
            {
              key: "orders" as const,
              label: `Đơn hàng (${totalPendingOrdersCount})`,
              show: permissions.canOrders,
            },
            {
              key: "tickets" as const,
              label: `Ticket (${totalOpenTicketsCount})`,
              show: permissions.canTickets,
            },
          ] as const
        )
          .filter((tab) => tab.show)
          .map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`rounded-xl border px-3 py-1.5 font-medium transition ${
                  active
                    ? "border-[#1447E6] bg-blue-50 text-[#1447E6]"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:border-[var(--accent-primary)]/45 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
      </div>

      {!showDeposits && !showOrders && !showTickets ? (
        <div className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-7 text-center text-xs">
          <CheckCircle2 className="h-7 w-7 text-emerald-400" aria-hidden="true" />
          <p className="font-semibold text-slate-900">
            {permissions.canDeposits && unmatchedTransfersCount > 0 && activeTab === "all"
              ? `Hàng đợi đơn & nạp ví đã sạch — còn ${unmatchedTransfersCount} chuyển khoản lệch cần đối soát ở khung đỏ phía trên.`
              : "Tuyệt vời! Hiện không có yêu cầu nào đang chờ duyệt trong bộ lọc này."}
          </p>
          <p className="text-slate-500">
            Khi khách tạo lệnh nạp ví (VietQR / Thẻ cào), đặt hàng hoặc gửi Ticket mới, mục cần duyệt sẽ hiện ngay tại đây.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Pending Deposits Queue */}
          {showDeposits && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800">
                  <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Yêu cầu nạp ví (VietQR &amp; Thẻ cào) chờ duyệt ({totalPendingDepositsCount})</span>
                </span>
                <Link
                  href="/admin/transactions?tab=deposits&status=pending"
                  className="text-[11px] font-medium text-[#1447E6] hover:underline"
                >
                  Xem tất cả →
                </Link>
              </div>

              <div className="grid gap-2.5 md:grid-cols-2">
                {pendingDeposits.map((dep) => {
                  const isScratchCard = dep.provider === "scratch_card";
                  const ckCode = dep.transfer_note || dep.app_trans_id;
                  const copyKey = `dep-${dep.id}`;
                  const pinRevealed = Boolean(revealedSecrets[`card-pin-${dep.id}`]);
                  return (
                    <div
                      key={dep.id}
                      className="flex flex-col justify-between gap-2.5 rounded-xl border border-amber-200 bg-slate-50 p-3.5 text-xs"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-mono font-bold text-emerald-700 tabular-nums">
                            {isScratchCard ? (
                              <CreditCard className="h-3.5 w-3.5 text-amber-800" aria-hidden="true" />
                            ) : (
                              <Building2 className="h-3.5 w-3.5 text-amber-800" aria-hidden="true" />
                            )}
                            +{dep.amount.toLocaleString("vi-VN")} ₫
                            {isScratchCard && dep.requested_amount ? (
                              <span className="rounded border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                                Thẻ {dep.requested_amount.toLocaleString("vi-VN")}₫ (75%)
                              </span>
                            ) : null}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {formatVnCompactTime(dep.created_at)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-slate-800">
                            @{dep.buyerHandle}
                          </span>
                          <span className="text-zinc-600">·</span>
                          <span className="rounded border border-amber-200 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-800">
                            {ckCode}
                          </span>
                          {!isScratchCard && (
                            <button
                              type="button"
                              onClick={() => handleCopy(copyKey, ckCode)}
                              aria-label={`Sao chép mã chuyển khoản ${ckCode}`}
                              className="inline-flex h-6 items-center gap-1 rounded border border-slate-200 bg-white px-1.5 text-[10px] text-slate-600 hover:border-amber-200"
                            >
                              {copiedToken === copyKey ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-400" />
                                  <span>Đã chép</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>Copy mã CK</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                        {isScratchCard && dep.scratchCard && (
                          <div
                            data-testid={`hub-scratch-card-box-${dep.id}`}
                            className="space-y-1.5 rounded-lg border border-amber-200 bg-white p-2.5 font-mono text-[11px]"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-amber-100 pb-1 font-sans">
                              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-900">
                                <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                                  {dep.scratchCard.telco}
                                </span>
                                <span>
                                  Mệnh giá {dep.scratchCard.card_value.toLocaleString("vi-VN")} ₫
                                </span>
                              </span>
                              <span className="font-mono text-[10.5px] font-bold text-emerald-700 tabular-nums">
                                Cộng 75%: +{dep.scratchCard.credit_amount.toLocaleString("vi-VN")} ₫
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-slate-500">Seri:</span>
                              <span className="font-semibold text-slate-900">
                                {dep.scratchCard.serial_number}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopy(`seri-${dep.id}`, dep.scratchCard!.serial_number)
                                }
                                className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-700 hover:border-blue-300"
                              >
                                {copiedToken === `seri-${dep.id}` ? "Đã chép" : "Copy"}
                              </button>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-slate-500">Mã thẻ (PIN):</span>
                              {dep.scratchCard.card_pin ? (
                                <>
                                  <span className="font-semibold text-slate-900">
                                    {pinRevealed ? dep.scratchCard.card_pin : "••••••••••••"}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealedSecrets((prev) => ({
                                        ...prev,
                                        [`card-pin-${dep.id}`]: !prev[`card-pin-${dep.id}`],
                                      }))
                                    }
                                    className="inline-flex items-center gap-0.5 rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-700 hover:border-blue-300"
                                  >
                                    {pinRevealed ? (
                                      <EyeOff className="h-3 w-3" />
                                    ) : (
                                      <Eye className="h-3 w-3" />
                                    )}
                                    <span>{pinRevealed ? "Ẩn" : "Hiện"}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCopy(`pin-${dep.id}`, dep.scratchCard!.card_pin!)
                                    }
                                    className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-700 hover:border-blue-300"
                                  >
                                    {copiedToken === `pin-${dep.id}` ? "Đã chép" : "Copy"}
                                  </button>
                                </>
                              ) : (
                                <span className="text-slate-500">
                                  Đã ẩn sau khi duyệt
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                        {dep.user_note && (
                          <p className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-600">
                            Ghi chú khách: {dep.user_note}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleQuickApproveDeposit(dep)}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Duyệt cộng tiền</span>
                        </button>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => {
                            setFeedback(null);
                            setRejectDepositTarget(dep);
                            setRejectDepositReason("");
                          }}
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-200 bg-red-500/10 px-3 py-1.5 font-medium text-rose-700 hover:bg-red-500/20 disabled:opacity-50"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          <span>Từ chối</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Pending & In-Progress Orders Queue */}
          {showOrders && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#1447E6]">
                  <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Đơn cần xử lý tay ({totalPendingOrdersCount})</span>
                </span>
                <Link
                  href="/admin/transactions?tab=orders&status=actionable"
                  className="text-[11px] font-medium text-[#1447E6] hover:underline"
                >
                  Xem tất cả →
                </Link>
              </div>

              <div className="space-y-2.5">
                {pendingOrders.map((order) => {
                  const serviceEntries = Object.entries(order.service_inputs);
                  return (
                    <div
                      key={order.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs md:flex-row md:items-center"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-slate-900">
                            {order.order_code}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              order.status === "pending_approval"
                                ? "border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                                : "border-cyan-500/35 bg-cyan-500/15 text-sky-700 dark:text-sky-300"
                            }`}
                          >
                            <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>
                              {order.status === "pending_approval"
                                ? "Đang chờ tiếp nhận"
                                : "Đang tiến hành"}
                            </span>
                          </span>
                          <span className="font-mono text-slate-500">
                            @{order.buyerHandle}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {formatVnCompactTime(order.created_at)}
                          </span>
                        </div>

                        <p className="text-slate-800">
                          <span className="font-semibold text-slate-900">
                            {order.productName}
                          </span>{" "}
                          <span className="font-mono text-slate-500">
                            (x{order.quantity})
                          </span>{" "}
                          ·{" "}
                          <span className="font-mono font-semibold text-[#1447E6] tabular-nums">
                            {order.total_amount.toLocaleString("vi-VN")} ₫
                          </span>
                        </p>

                        {serviceEntries.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {serviceEntries.map(([fieldKey, fieldVal]) => {
                              const token = `hub-${order.id}-${fieldKey}`;
                              const isSensitive = isSensitiveServiceField(
                                fieldKey,
                                fieldKey
                              );
                              const isRevealed = Boolean(
                                revealedSecrets[token]
                              );
                              return (
                                <span
                                  key={fieldKey}
                                  className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[11px] text-[#1447E6] hover:border-blue-200"
                                >
                                  <button
                                    type="button"
                                    onClick={() => handleCopy(token, fieldVal)}
                                    className="inline-flex items-center gap-1 text-left"
                                  >
                                    <span className="text-[#1447E6]">
                                      {fieldKey}:
                                    </span>
                                    <span>
                                      {isSensitive && !isRevealed
                                        ? "••••••••"
                                        : fieldVal}
                                    </span>
                                    {copiedToken === token ? (
                                      <Check className="h-3 w-3 text-emerald-400" />
                                    ) : (
                                      <Copy className="h-3 w-3 text-[#1447E6]" />
                                    )}
                                  </button>
                                  {isSensitive && (
                                    <button
                                      type="button"
                                      aria-label={
                                        isRevealed
                                          ? "Ẩn thông tin nhạy cảm"
                                          : "Hiện thông tin nhạy cảm"
                                      }
                                      aria-pressed={isRevealed}
                                      onClick={() =>
                                        setRevealedSecrets((prev) => ({
                                          ...prev,
                                          [token]: !prev[token],
                                        }))
                                      }
                                      className="inline-flex h-4 w-4 items-center justify-center rounded text-[#1447E6] hover:bg-slate-100/80 hover:text-slate-900"
                                    >
                                      {isRevealed ? (
                                        <EyeOff
                                          className="h-3 w-3"
                                          aria-hidden="true"
                                        />
                                      ) : (
                                        <Eye
                                          className="h-3 w-3"
                                          aria-hidden="true"
                                        />
                                      )}
                                    </button>
                                  )}
                                </span>
                              );
                            })}
                          </div>
                        )}

                        {order.customer_note && (
                          <p className="flex items-start gap-1.5 rounded-lg border border-blue-200 bg-blue-500/10 px-2.5 py-1 text-[11px] text-[#1447E6]">
                            <MessageSquare className="mt-0.5 h-3 w-3 shrink-0 text-[#1447E6]" />
                            <span>
                              <strong>Khách nhắn:</strong> {order.customer_note}
                            </span>
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {order.status === "pending_approval" && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleStartOrderProcessing(order)}
                            title="Xác nhận đã bắt đầu làm đơn (tạm khóa nút tự hủy của khách)"
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-cyan-500/15 px-2.5 py-1.5 font-medium text-sky-700 transition hover:bg-cyan-500/25 disabled:opacity-50"
                          >
                            <Play className="h-3.5 w-3.5" />
                            <span>Nhận xử lý</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => {
                            setFeedback(null);
                            setApproveOrderTarget(order);
                            setRevealedModalSecrets({});
                            setApproveOrderKeys("");
                            setApproveOrderNote("");
                            setApproveOrderImages([]);
                            setApproveOrderFiles([]);
                            setDraftUploadedUrls([]);
                            setHubUploadError(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-solid)] px-3 py-1.5 font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>Giao đơn</span>
                        </button>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => {
                            setFeedback(null);
                            setRefundOrderTarget(order);
                            setRefundOrderReason("");
                            setRefundRevokeKeys(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-red-500/10 px-2.5 py-1.5 text-rose-700 hover:bg-red-500/20 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Hoàn tiền</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Open Support Tickets Queue */}
          {showTickets && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-sky-700">
                  <LifeBuoy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ticket hỗ trợ chờ trả lời ({totalOpenTicketsCount})</span>
                </span>
                <Link
                  href="/admin/tickets?status=pending"
                  className="text-[11px] font-medium text-sky-700 hover:underline"
                >
                  Mở hộp thư Ticket →
                </Link>
              </div>

              <div className="grid gap-2 md:grid-cols-2">
                {openTickets.map((t) => (
                  <Link
                    key={t.id}
                    href={`/admin/tickets?ticketId=${encodeURIComponent(t.id)}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-sky-200 bg-slate-50 px-3.5 py-2.5 text-xs transition hover:border-sky-200"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-sky-700">
                          {t.ticket_code}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          @{t.buyerHandle}
                        </span>
                        <span className="rounded-full border border-amber-200 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-800">
                          {t.status === "open" ? "Mới gửi" : "Khách vừa nhắn"}
                        </span>
                      </div>
                      <p className="truncate font-medium text-slate-800">
                        {t.subject}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-lg border border-sky-200 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-700">
                      Trả lời
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Quick Approve Order Modal */}
      <AdminDialog
        open={Boolean(approveOrderTarget)}
        onClose={handleCloseApproveOrderModal}
        disableBackdropClose={isPending || uploadingHubAsset}
        maxWidthClassName="max-w-lg"
        feedback={feedback?.type === "error" ? feedback : null}
        onDismissFeedback={() => setFeedback(null)}
        title={`Duyệt & Giao đơn ${approveOrderTarget?.order_code ?? ""}`}
        subtitle="Tệp & ảnh bàn giao được mã hóa trong kho riêng tư private-vault."
      >
        {approveOrderTarget && (
          <form onSubmit={handleApproveOrderSubmit} className="space-y-3.5 text-xs">
            <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p>
                <span className="text-slate-500">Khách:</span>{" "}
                <span className="font-mono text-slate-900">
                  @{approveOrderTarget.buyerHandle}
                </span>
              </p>
              <p>
                <span className="text-slate-500">Sản phẩm:</span>{" "}
                <strong className="text-slate-900">
                  {approveOrderTarget.productName} (x{approveOrderTarget.quantity})
                </strong>
              </p>
              {approveOrderTarget.customer_note && (
                <div className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-white px-2.5 py-1">
                  <span className="text-[#1447E6]">
                    Ghi chú khách: {approveOrderTarget.customer_note}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        `hub-modal-note-${approveOrderTarget.id}`,
                        approveOrderTarget.customer_note ?? ""
                      )
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-600"
                  >
                    {copiedToken === `hub-modal-note-${approveOrderTarget.id}`
                      ? "Đã chép"
                      : "Copy"}
                  </button>
                </div>
              )}
              {Object.entries(approveOrderTarget.service_inputs).map(
                ([k, v]) => {
                  const isSensitive = isSensitiveServiceField(k, k);
                  const isRevealed = Boolean(revealedModalSecrets[k]);
                  return (
                    <div
                      key={k}
                      className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-white px-2.5 py-1 font-mono text-[#1447E6]"
                    >
                      <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                        {k}: {isSensitive && !isRevealed ? "••••••••" : v}
                      </span>
                      <div className="flex shrink-0 items-center gap-1 font-sans">
                        {isSensitive && (
                          <button
                            type="button"
                            aria-label={
                              isRevealed
                                ? "Ẩn thông tin nhạy cảm"
                                : "Hiện thông tin nhạy cảm"
                            }
                            aria-pressed={isRevealed}
                            onClick={() =>
                              setRevealedModalSecrets((prev) => ({
                                ...prev,
                                [k]: !prev[k],
                              }))
                            }
                            className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900"
                          >
                            {isRevealed ? (
                              <EyeOff className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <Eye className="h-3 w-3" aria-hidden="true" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              `hub-modal-svc-${approveOrderTarget.id}-${k}`,
                              v
                            )
                          }
                          className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-600"
                        >
                          {copiedToken ===
                          `hub-modal-svc-${approveOrderTarget.id}-${k}`
                            ? "Đã chép"
                            : "Copy"}
                        </button>
                      </div>
                    </div>
                  );
                }
              )}
            </div>

            {(permissions.canKeys ?? true) ? (
              <div className="space-y-1">
                <label className="block font-medium text-slate-800">
                  License Key / Tài khoản bàn giao (mỗi dòng 1 mục, tùy chọn)
                </label>
                <textarea
                  rows={3}
                  value={approveOrderKeys}
                  onChange={(e) => setApproveOrderKeys(e.target.value)}
                  placeholder="Dán Key hoặc thông tin tài khoản tại đây..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                />
              </div>
            ) : (
              <p className="rounded-xl border border-sky-200 bg-cyan-500/10 px-3 py-2 text-[11px] text-sky-700">
                Tài khoản xử lý đơn không kiêm quyền Kho Key: vui lòng nhập trực tiếp thông tin bàn giao hoặc đính kèm ảnh &amp; tệp vào ô Ghi chú bàn giao bên dưới.
              </p>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block font-medium text-slate-800">
                  Ghi chú bàn giao nhanh
                </label>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    deliveryBudget.ok ? "text-zinc-400" : "font-bold text-rose-400"
                  }`}
                >
                  {deliveryBudget.textChars}/{deliveryBudget.maxTextChars} ký tự
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_ORDER_DELIVERY_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl}
                    type="button"
                    onClick={() => setApproveOrderNote(tpl)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-left text-[11px] text-slate-600 hover:border-[#1447E6]/50 hover:text-slate-900"
                  >
                    + {tpl.slice(0, 42)}...
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                value={approveOrderNote}
                onChange={(e) => setApproveOrderNote(e.target.value)}
                placeholder="Nhập hướng dẫn kích hoạt hoặc lời nhắn bàn giao cho khách..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>

            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-slate-800">
                  Đính kèm Ảnh / Tệp kết quả (lưu private-vault, tệp ≤ 4MB)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-200 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-700 hover:bg-cyan-500/20">
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>
                      {uploadingHubAsset
                        ? "Đang tải..."
                        : `+ Ảnh (${approveOrderImages.length}/6)`}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={uploadingHubAsset || approveOrderImages.length >= 6}
                      onChange={(e) => {
                        void handleHubUploadImages(e.target.files);
                        e.target.value = "";
                      }}
                      className="sr-only"
                    />
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-500/20">
                    <Paperclip className="h-3.5 w-3.5" />
                    <span>+ Tệp ≤ 4MB ({approveOrderFiles.length}/4)</span>
                    <input
                      type="file"
                      multiple
                      disabled={uploadingHubAsset || approveOrderFiles.length >= 4}
                      onChange={(e) => {
                        void handleHubUploadFiles(e.target.files);
                        e.target.value = "";
                      }}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
              {hubUploadError && (
                <p role="alert" className="text-[11px] text-rose-700">
                  {hubUploadError}
                </p>
              )}
              {approveOrderImages.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {approveOrderImages.map((imgUrl, idx) => (
                    <div
                      key={`${imgUrl}-${idx}`}
                      className="relative aspect-video overflow-hidden rounded-lg border border-slate-200 bg-slate-900/45"
                    >
                      <Image
                        src={previewUrls[imgUrl] ?? imgUrl}
                        alt={`Ảnh bàn giao ${idx + 1}`}
                        fill
                        unoptimized
                        sizes="(max-width: 640px) 33vw, 180px"
                        className="object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (draftUploadedUrls.includes(imgUrl)) {
                            cleanupDraftUrls([imgUrl]);
                            setDraftUploadedUrls((prev) =>
                              prev.filter((u) => u !== imgUrl)
                            );
                          }
                          setApproveOrderImages((prev) =>
                            prev.filter((_, i) => i !== idx)
                          );
                        }}
                        className="absolute top-1 right-1 rounded bg-slate-900/45 p-1 text-rose-700 hover:bg-red-500 hover:text-white"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {approveOrderFiles.length > 0 && (
                <div className="space-y-1">
                  {approveOrderFiles.map((f, idx) => (
                    <div
                      key={`${f.url}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1"
                    >
                      <span className="truncate font-mono text-[11px] text-emerald-700">
                        {f.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (draftUploadedUrls.includes(f.url)) {
                            cleanupDraftUrls([f.url]);
                            setDraftUploadedUrls((prev) =>
                              prev.filter((u) => u !== f.url)
                            );
                          }
                          setApproveOrderFiles((prev) =>
                            prev.filter((_, i) => i !== idx)
                          );
                        }}
                        className="text-rose-700 hover:text-rose-700"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={handleCloseApproveOrderModal}
                className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isPending || uploadingHubAsset || !deliveryBudget.ok}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-4 py-2 font-semibold text-white hover:brightness-110 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{isPending ? "Đang duyệt..." : "Xác nhận giao đơn"}</span>
              </button>
            </div>
          </form>
        )}
      </AdminDialog>

      {/* Quick Refund Order Modal */}
      <AdminDialog
        open={Boolean(refundOrderTarget)}
        onClose={() => {
          setRefundOrderTarget(null);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-md"
        feedback={feedback?.type === "error" ? feedback : null}
        onDismissFeedback={() => setFeedback(null)}
        title={`Hoàn tiền đơn ${refundOrderTarget?.order_code ?? ""}`}
      >
        {refundOrderTarget && (
          <form onSubmit={handleRefundOrderSubmit} className="space-y-3 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_REFUND_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => setRefundOrderReason(reason)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-left text-[11px] text-slate-600 hover:border-amber-200"
                >
                  + {reason.slice(0, 38)}...
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              required
              minLength={5}
              maxLength={500}
              value={refundOrderReason}
              onChange={(e) => setRefundOrderReason(e.target.value)}
              placeholder="Nhập lý do hoàn tiền về ví khách (tối thiểu 5 ký tự)..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
            />
            <label className="flex items-center gap-2 text-slate-600">
              <input
                type="checkbox"
                checked={isOwnerAdmin ? refundRevokeKeys : true}
                disabled={!isOwnerAdmin}
                onChange={(e) => setRefundRevokeKeys(e.target.checked)}
              />
              <span>
                Thu hồi toàn bộ License Key của đơn này
                {!isOwnerAdmin ? " (bắt buộc với Nhân viên)" : ""}
              </span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setRefundOrderTarget(null);
                  setFeedback((prev) => (prev?.type === "error" ? null : prev));
                }}
                className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-xl bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-500 disabled:opacity-50"
              >
                {isPending ? "Đang hoàn..." : "Xác nhận hoàn ví"}
              </button>
            </div>
          </form>
        )}
      </AdminDialog>

      {/* Quick Approve Deposit Confirmation Modal */}
      <AdminDialog
        open={Boolean(approveDepositTarget)}
        onClose={() => {
          setApproveDepositTarget(null);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-md"
        feedback={feedback?.type === "error" ? feedback : null}
        onDismissFeedback={() => setFeedback(null)}
        title={
          approveDepositTarget
            ? approveDepositTarget.provider === "scratch_card"
              ? `Duyệt thẻ cào +${approveDepositTarget.amount.toLocaleString("vi-VN")} ₫ (75%)`
              : `Xác nhận cộng +${approveDepositTarget.amount.toLocaleString("vi-VN")} ₫`
            : "Xác nhận cộng tiền"
        }
      >
        {approveDepositTarget && (
          <form onSubmit={handleConfirmApproveDepositSubmit} className="space-y-3 text-xs">
            <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-slate-600">
                Khách hàng:{" "}
                <strong className="font-mono text-slate-900">
                  @{approveDepositTarget.buyerHandle}
                </strong>
              </p>
              {approveDepositTarget.provider === "scratch_card" &&
              approveDepositTarget.scratchCard ? (
                <div className="space-y-1.5 border-t border-slate-200 pt-2 font-mono text-[11px]">
                  <p className="text-slate-600">
                    Nhà mạng &amp; Mệnh giá:{" "}
                    <strong className="text-slate-900">
                      {approveDepositTarget.scratchCard.telco} —{" "}
                      {approveDepositTarget.scratchCard.card_value.toLocaleString("vi-VN")} ₫
                    </strong>
                  </p>
                  <p className="text-slate-600">
                    Thực cộng ví (75%):{" "}
                    <strong className="text-emerald-700">
                      +{approveDepositTarget.scratchCard.credit_amount.toLocaleString("vi-VN")} ₫
                    </strong>
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 text-slate-600">
                    <span>Seri:</span>
                    <strong className="text-slate-900">
                      {approveDepositTarget.scratchCard.serial_number}
                    </strong>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          `modal-seri-${approveDepositTarget.id}`,
                          approveDepositTarget.scratchCard!.serial_number
                        )
                      }
                      className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-700 hover:border-blue-300"
                    >
                      {copiedToken === `modal-seri-${approveDepositTarget.id}`
                        ? "Đã chép"
                        : "Copy"}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-slate-600">
                    <span>Mã thẻ (PIN):</span>
                    {approveDepositTarget.scratchCard.card_pin ? (
                      <>
                        <strong className="text-slate-900">
                          {revealedSecrets[`modal-pin-${approveDepositTarget.id}`]
                            ? approveDepositTarget.scratchCard.card_pin
                            : "••••••••••••"}
                        </strong>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedSecrets((prev) => ({
                              ...prev,
                              [`modal-pin-${approveDepositTarget.id}`]:
                                !prev[`modal-pin-${approveDepositTarget.id}`],
                            }))
                          }
                          className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-700 hover:border-blue-300"
                        >
                          {revealedSecrets[`modal-pin-${approveDepositTarget.id}`] ? (
                            <EyeOff className="h-3 w-3" />
                          ) : (
                            <Eye className="h-3 w-3" />
                          )}
                          <span>
                            {revealedSecrets[`modal-pin-${approveDepositTarget.id}`]
                              ? "Ẩn"
                              : "Hiện"}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              `modal-pin-${approveDepositTarget.id}`,
                              approveDepositTarget.scratchCard!.card_pin!
                            )
                          }
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-700 hover:border-blue-300"
                        >
                          {copiedToken === `modal-pin-${approveDepositTarget.id}`
                            ? "Đã chép"
                            : "Copy"}
                        </button>
                      </>
                    ) : (
                      <span className="text-slate-500">Đã ẩn sau khi duyệt</span>
                    )}
                  </div>
                  {approveDepositTarget.user_note && (
                    <p className="font-sans text-[11px] text-slate-600">
                      Ghi chú khách: <strong className="text-slate-900">{approveDepositTarget.user_note}</strong>
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-slate-600">
                  Mã chuyển khoản:{" "}
                  <strong className="font-mono text-amber-800">
                    {approveDepositTarget.transfer_note || approveDepositTarget.app_trans_id}
                  </strong>
                </p>
              )}
            </div>
            {!isOwnerAdmin && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                <strong>Quản trị viên:</strong> Thao tác này sẽ gửi đề xuất sang mục{" "}
                <strong>Kiểm duyệt</strong> để Admin duyệt cộng tiền.
              </div>
            )}
            {approveDepositTarget.provider === "scratch_card" && (
              <div className="space-y-1 rounded-xl border border-blue-200 bg-blue-50/70 p-2.5">
                <label className="block font-medium text-slate-800">
                  Mệnh giá thẻ thực tế (nếu khách chọn sai mệnh giá)
                </label>
                <select
                  value={approveDepositActualCardValue}
                  onChange={(e) => setApproveDepositActualCardValue(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-slate-900"
                >
                  <option value="">
                    Đúng mệnh giá khai (
                    {(
                      approveDepositTarget.requested_amount ??
                      approveDepositTarget.scratchCard?.card_value ??
                      approveDepositTarget.amount
                    ).toLocaleString("vi-VN")}{" "}
                    ₫)
                  </option>
                  {SCRATCH_CARD_VALUES.map((val) => (
                    <option key={val} value={String(val)}>
                      {val.toLocaleString("vi-VN")} ₫
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="space-y-1">
              <label className="block font-medium text-slate-800">
                Ghi chú duyệt (gửi tới chuông thông báo khách)
              </label>
              <input
                type="text"
                maxLength={500}
                value={approveDepositNote}
                onChange={(e) => setApproveDepositNote(e.target.value)}
                placeholder={
                  approveDepositTarget.provider === "scratch_card"
                    ? "VD: Đã kiểm tra thẻ cào hợp lệ — cộng 75%..."
                    : "Đã nhận chuyển khoản trên sao kê ngân hàng..."
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setApproveDepositTarget(null);
                  setFeedback((prev) => (prev?.type === "error" ? null : prev));
                }}
                className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                <span>{isPending ? "Đang cộng..." : "Xác nhận cộng ví"}</span>
              </button>
            </div>
          </form>
        )}
      </AdminDialog>

      {/* Quick Reject Deposit Modal */}
      <AdminDialog
        open={Boolean(rejectDepositTarget)}
        onClose={() => {
          setRejectDepositTarget(null);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-md"
        feedback={feedback?.type === "error" ? feedback : null}
        onDismissFeedback={() => setFeedback(null)}
        title={
          rejectDepositTarget
            ? `Từ chối nạp ${rejectDepositTarget.amount.toLocaleString("vi-VN")} ₫`
            : "Từ chối lệnh nạp"
        }
      >
        {rejectDepositTarget && (
          <form onSubmit={handleRejectDepositSubmit} className="space-y-3 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {(rejectDepositTarget.provider === "scratch_card"
                ? QUICK_CARD_DEPOSIT_REJECT_REASONS
                : QUICK_BANK_DEPOSIT_REJECT_REASONS
              ).map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => setRejectDepositReason(reason)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-left text-[11px] text-slate-600 hover:border-rose-200"
                >
                  + {reason}
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              required
              minLength={5}
              maxLength={500}
              value={rejectDepositReason}
              onChange={(e) => setRejectDepositReason(e.target.value)}
              placeholder={
                rejectDepositTarget.provider === "scratch_card"
                  ? "VD: Thẻ cào sai mã, sai mệnh giá hoặc đã qua sử dụng..."
                  : "Nhập lý do từ chối lệnh nạp (tối thiểu 5 ký tự)..."
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setRejectDepositTarget(null);
                  setFeedback((prev) => (prev?.type === "error" ? null : prev));
                }}
                className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-xl bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-500 disabled:opacity-50"
              >
                {isPending ? "Đang xử lý..." : "Xác nhận từ chối"}
              </button>
            </div>
          </form>
        )}
      </AdminDialog>
    </section>
  );
}

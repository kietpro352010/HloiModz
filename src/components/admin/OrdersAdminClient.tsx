"use client";

import {
  BadgeCheck,
  BookmarkPlus,
  Check,
  Clock,
  Coins,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileDown,
  ImagePlus,
  KeyRound,
  MessageSquare,
  Paperclip,
  Play,
  RotateCcw,
  Search,
  Send,
  Trash2,
  Zap,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  adminApproveManualOrderAction,
  adminBatchStartOrderProcessingAction,
  adminConfirmSellerOrderPayoutAction,
  adminRefundOrderAction,
  adminReplaceOrderKeyAction,
  adminStartOrderProcessingAction,
  getAdminOrderDetailAction,
  type AdminOrderDetailSnapshot,
} from "@/app/admin/orders/actions";
import { exportAdminRecordsCsvAction } from "@/app/admin/transactions/actions";
import {
  deleteAdminDraftDeliveryAssetsAction,
  uploadAdminDeliveryAssetAction,
} from "@/app/admin/upload-delivery-action";
import { AdminDialog } from "@/components/admin/AdminDialog";
import {
  AdminFeedbackBanner,
  type AdminFeedbackState,
} from "@/components/admin/AdminFeedbackBanner";
import { PaginationBar } from "@/components/shared/PaginationBar";
import type { OrderSellerSettlement } from "@/lib/auth/roles";
import { isSensitiveServiceField } from "@/lib/store/cart";
import type { Order, OrderStatus } from "@/lib/supabase/types";
import { downloadUtf8Csv } from "@/lib/utils/admin-tools";
import {
  classifySingleDeliveredItem,
  encodeStructuredDeliveryPayload,
  extractFileNameFromUrl,
  formatFileLineToken,
  isSafeDeliveryAssetUrl,
  parseStructuredDeliveryPayload,
  type DeliveredFileItem,
} from "@/lib/utils/delivery-payload";
import { compressImageForUpload } from "@/lib/utils/image-compression";
import { DEFAULT_PAGE_SIZE } from "@/lib/utils/pagination";
import { measureStructuredDeliveryBudget } from "@/lib/constants/admin-upload";
import { parseProductSnapshot } from "@/lib/constants/order";

export interface AdminOrderListItem extends Order {
  buyerEmail: string;
  productName: string;
  sellerId?: string | null;
  sellerHandle?: string | null;
  sellerSettlement?: OrderSellerSettlement | null;
}

interface OrdersAdminClientProps {
  orders: AdminOrderListItem[];
  searchQuery: string;
  statusFilter: string;
  currentPage: number;
  totalPages: number;
  totalItems: number;
  isOwnerAdmin?: boolean;
  isSeller?: boolean;
  canUsers?: boolean;
  canTickets?: boolean;
  canManageKeys?: boolean;
  embedded?: boolean;
  filterSellerId?: string;
  basePath?: string;
}

const SAVED_SNIPPETS_STORAGE_KEY = "hloi_admin_delivery_snippets_v1";

const DEFAULT_DELIVERY_SNIPPETS = [
  "Đã hoàn thành gói cày thuê, mời bạn kiểm tra ảnh bàn giao bên dưới và đổi mật khẩu Roblox ngay nhé.",
  "Đã mua Gamepass nạp Robux 120h cho tài khoản của bạn. Robux sẽ tự cộng sau đúng 120 giờ (5 ngày Pending chuẩn Roblox).",
  "Đã Gift Gamepass / Trái Vĩnh Viễn trực tiếp vào tài khoản Roblox của bạn. Mời bạn vào game kiểm tra rương đồ nhé.",
  "Đã bàn giao đầy đủ thông tin đơn hàng. Mời bạn kiểm tra và đổi mật khẩu bảo mật ngay nhé.",
];

const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; badgeClass: string }
> = {
  pending_approval: {
    label: "Đang chờ",
    badgeClass: "border-amber-200 bg-amber-500/15 text-amber-800",
  },
  in_progress: {
    label: "Đang tiến hành",
    badgeClass: "border-sky-200 bg-cyan-500/15 text-sky-700",
  },
  completed: {
    label: "Đã xong",
    badgeClass: "border-emerald-200 bg-emerald-500/10 text-emerald-700",
  },
  refunded: {
    label: "Đã hoàn tiền",
    badgeClass: "border-blue-200 bg-blue-50 text-[#1447E6]",
  },
};

function extractServiceInputEntries(order: Order): [string, string][] {
  const raw = order.service_inputs;
  const record =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : parseProductSnapshot(order.product_snapshot).service_inputs;

  return Object.entries(record).filter(
    (entry): entry is [string, string] =>
      typeof entry[1] === "string" && entry[1].trim().length > 0
  );
}

const SHORT_VN_TIME_FMT = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

function formatShortVnTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return SHORT_VN_TIME_FMT.format(d);
}

function maskDeliveredKeyValue(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 6) return "••••••••";
  return `••••••••••••${trimmed.slice(-4)}`;
}

export function OrdersAdminClient({
  orders,
  searchQuery,
  statusFilter,
  currentPage,
  totalPages,
  totalItems,
  isOwnerAdmin = false,
  isSeller = false,
  canUsers = true,
  canTickets = true,
  canManageKeys = true,
  embedded = false,
  filterSellerId = "",
  basePath = "/admin/transactions",
}: OrdersAdminClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [searchInput, setSearchInput] = useState(searchQuery);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<AdminFeedbackState | null>(null);
  const [revealedSecrets, setRevealedSecrets] = useState<
    Record<string, boolean>
  >({});
  const [revealedModalSecrets, setRevealedModalSecrets] = useState<
    Record<string, boolean>
  >({});
  const [revealedDeliveredKeys, setRevealedDeliveredKeys] = useState<
    Record<string, boolean>
  >({});

  // Saved delivery snippets
  const [savedSnippets, setSavedSnippets] = useState<string[]>(() => {
    if (typeof window === "undefined") return DEFAULT_DELIVERY_SNIPPETS;
    try {
      const raw = window.localStorage.getItem(SAVED_SNIPPETS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter(
            (s): s is string => typeof s === "string" && s.trim().length > 0
          );
          if (valid.length > 0) return valid.slice(0, 8);
        }
      }
    } catch {
      // Ignore storage read errors
    }
    return DEFAULT_DELIVERY_SNIPPETS;
  });

  // Order Detail & Inspect Keys Modal
  const [inspectOrder, setInspectOrder] = useState<AdminOrderListItem | null>(null);
  const [orderDetail, setOrderDetail] = useState<AdminOrderDetailSnapshot | null>(
    null
  );
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [confirmReplaceKeyId, setConfirmReplaceKeyId] = useState<string | null>(
    null
  );
  const [replaceReason, setReplaceReason] = useState(
    "Key lỗi kỹ thuật, đổi bảo hành 1-1 từ kho FIFO"
  );
  const [replacingKeyId, setReplacingKeyId] = useState<string | null>(null);

  // Deliver Manual Order Modal
  const [approveOrder, setApproveOrder] = useState<AdminOrderListItem | null>(null);
  const [approveRawKeys, setApproveRawKeys] = useState("");
  const [approveDeliveryNote, setApproveDeliveryNote] = useState("");
  const [approveImages, setApproveImages] = useState<string[]>([]);
  const [approveFiles, setApproveFiles] = useState<DeliveredFileItem[]>([]);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [draftUploadedUrls, setDraftUploadedUrls] = useState<string[]>([]);
  const [approveExternalFileUrl, setApproveExternalFileUrl] = useState("");
  const [approveExternalFileName, setApproveExternalFileName] = useState("");
  const [uploadingDeliveryAsset, setUploadingDeliveryAsset] = useState(false);
  const [deliveryUploadError, setDeliveryUploadError] = useState<string | null>(null);

  // Refund Modal
  const [refundOrder, setRefundOrder] = useState<AdminOrderListItem | null>(null);
  const [refundReason, setRefundReason] = useState("");
  const [revokeKeys, setRevokeKeys] = useState(true);

  // Seller Payout Settlement Modal (Admin only)
  const [payoutOrder, setPayoutOrder] = useState<AdminOrderListItem | null>(null);
  const [payoutAmountInput, setPayoutAmountInput] = useState("");
  const [payoutIsBonus, setPayoutIsBonus] = useState(false);
  const [payoutNote, setPayoutNote] = useState("");

  const deliveryBudget = useMemo(
    () =>
      measureStructuredDeliveryBudget({
        text: approveDeliveryNote,
        images: approveImages,
        files: approveFiles,
      }),
    [approveDeliveryNote, approveImages, approveFiles]
  );

  const handleCopy = (token: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedToken(token);
    setTimeout(() => {
      setCopiedToken((prev) => (prev === token ? null : prev));
    }, 1600);
  };

  const handleSaveCurrentSnippet = () => {
    const trimmed = approveDeliveryNote.trim();
    if (!trimmed) return;
    const next = Array.from(new Set([trimmed, ...savedSnippets])).slice(0, 8);
    setSavedSnippets(next);
    try {
      window.localStorage.setItem(SAVED_SNIPPETS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
    setFeedback({
      type: "success",
      text: "Đã lưu mẫu lời nhắn bàn giao nhanh.",
    });
  };

  const pushFilters = (overrides?: { q?: string; status?: string }) => {
    const params = new URLSearchParams();
    if (basePath === "/admin/transactions") {
      params.set("tab", "orders");
    }
    if (filterSellerId) {
      params.set("sellerId", filterSellerId);
    }
    const qVal = (overrides?.q ?? searchInput).trim();
    const stVal = overrides?.status ?? statusFilter;
    if (qVal) params.set("q", qVal);
    if (stVal) params.set("status", stVal);
    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `${basePath}?${qs}` : basePath, { scroll: false });
    });
  };

  const pendingManualOrderIds = useMemo(
    () =>
      orders
        .filter(
          (o) =>
            o.fulfillment_mode === "manual" && o.status === "pending_approval"
        )
        .map((o) => o.id),
    [orders]
  );

  const handleStartProcessing = (order: AdminOrderListItem) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await adminStartOrderProcessingAction(order.id);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const handleBatchStartProcessing = () => {
    if (pendingManualOrderIds.length === 0) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await adminBatchStartOrderProcessingAction(
        pendingManualOrderIds.slice(0, 30)
      );
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const handleInspectOrder = (order: AdminOrderListItem) => {
    setInspectOrder(order);
    setOrderDetail(null);
    setInspectError(null);
    setConfirmReplaceKeyId(null);
    setReplacingKeyId(null);
    setRevealedDeliveredKeys({});
    startTransition(async () => {
      const res = await getAdminOrderDetailAction(order.id);
      if (!res.ok || !res.detail) {
        setInspectError(res.message ?? "Không thể tải chi tiết đơn hàng.");
      } else {
        setOrderDetail(res.detail);
      }
    });
  };

  const handleConfirmReplaceOrderKey = (order: AdminOrderListItem, oldKeyId: string) => {
    if (replaceReason.trim().length < 3) {
      setInspectError("Vui lòng nhập lý do đổi bảo hành tối thiểu 3 ký tự.");
      return;
    }
    setInspectError(null);
    setReplacingKeyId(oldKeyId);
    startTransition(async () => {
      try {
        const res = await adminReplaceOrderKeyAction({
          orderId: order.id,
          oldKeyId,
          reason: replaceReason.trim(),
        });
        if (!res.ok) {
          setInspectError(res.message);
          return;
        }
        setFeedback({ type: "success", text: res.message });
        setConfirmReplaceKeyId(null);
        const refreshed = await getAdminOrderDetailAction(order.id);
        if (refreshed.ok && refreshed.detail) {
          setOrderDetail(refreshed.detail);
        }
        router.refresh();
      } finally {
        setReplacingKeyId(null);
      }
    });
  };

  const cleanupDrafts = (urls: string[]) => {
    if (urls.length === 0) return;
    void deleteAdminDraftDeliveryAssetsAction(urls);
  };

  const resetApproveModal = (
    nextOrder: AdminOrderListItem | null,
    discardDrafts = false
  ) => {
    if (discardDrafts) {
      if (draftUploadedUrls.length > 0) {
        cleanupDrafts(draftUploadedUrls);
      }
      setFeedback((prev) => (prev?.type === "error" ? null : prev));
    }
    setDraftUploadedUrls([]);
    setApproveOrder(nextOrder);
    setRevealedModalSecrets({});
    setApproveRawKeys("");
    setApproveDeliveryNote("");
    setApproveImages([]);
    setApproveFiles([]);
    setApproveExternalFileUrl("");
    setApproveExternalFileName("");
    setDeliveryUploadError(null);
  };

  const handleUploadDeliveryImage = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setDeliveryUploadError(null);
    setUploadingDeliveryAsset(true);
    try {
      let currentCount = approveImages.length;
      for (const rawFile of Array.from(files)) {
        if (currentCount >= 6) {
          setDeliveryUploadError("Tối đa 6 ảnh bàn giao cho mỗi đơn hàng.");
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
          setDeliveryUploadError(res.error);
          break;
        }
        setPreviewUrls((prev) => ({ ...prev, [res.url]: res.previewUrl }));
        setDraftUploadedUrls((prev) =>
          prev.includes(res.url) ? prev : [...prev, res.url]
        );
        setApproveImages((prev) =>
          prev.includes(res.url) || prev.length >= 6 ? prev : [...prev, res.url]
        );
        currentCount += 1;
      }
    } finally {
      setUploadingDeliveryAsset(false);
    }
  };

  const handleUploadDeliveryFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setDeliveryUploadError(null);
    setUploadingDeliveryAsset(true);
    try {
      let currentCount = approveFiles.length;
      for (const rawFile of Array.from(files)) {
        if (currentCount >= 4) {
          setDeliveryUploadError("Tối đa 4 tệp đính kèm cho mỗi đơn hàng.");
          break;
        }
        if (rawFile.size > 4 * 1024 * 1024) {
          setDeliveryUploadError(
            "Tệp vượt quá 4MB. Vui lòng up lên Google Drive / Mega rồi dán link ở bên dưới."
          );
          break;
        }
        const fd = new FormData();
        fd.append("file", rawFile);
        const res = await uploadAdminDeliveryAssetAction(fd);
        if (!res.ok) {
          setDeliveryUploadError(res.error);
          break;
        }
        setDraftUploadedUrls((prev) =>
          prev.includes(res.url) ? prev : [...prev, res.url]
        );
        setApproveFiles((prev) =>
          prev.some((f) => f.url === res.url) || prev.length >= 4
            ? prev
            : [...prev, { url: res.url, name: res.name || rawFile.name }]
        );
        currentCount += 1;
      }
    } finally {
      setUploadingDeliveryAsset(false);
    }
  };

  const handleAddExternalDeliveryFile = () => {
    setDeliveryUploadError(null);
    const trimmedUrl = approveExternalFileUrl.trim();
    if (!isSafeDeliveryAssetUrl(trimmedUrl)) {
      setDeliveryUploadError("Link tệp phải bắt đầu bằng https:// hoặc http://.");
      return;
    }
    if (approveFiles.length >= 4) {
      setDeliveryUploadError("Tối đa 4 tệp đính kèm cho mỗi đơn hàng.");
      return;
    }
    const displayName =
      approveExternalFileName.trim() || extractFileNameFromUrl(trimmedUrl);
    setApproveFiles((prev) =>
      prev.some((f) => f.url === trimmedUrl)
        ? prev
        : [...prev, { url: trimmedUrl, name: displayName }]
    );
    setApproveExternalFileUrl("");
    setApproveExternalFileName("");
  };

  const handleUploadKeyLineAsset = async (
    files: FileList | null,
    mode: "image" | "file"
  ) => {
    if (!files || files.length === 0) return;
    setDeliveryUploadError(null);
    setUploadingDeliveryAsset(true);
    try {
      const addedLines: string[] = [];
      for (const rawFile of Array.from(files)) {
        const prepared =
          mode === "image"
            ? await compressImageForUpload(rawFile, {
                maxDimension: 1280,
                quality: 0.78,
              })
            : rawFile;
        if (prepared.size > 4 * 1024 * 1024) {
          setDeliveryUploadError(
            "Tệp vượt quá 4MB. Vui lòng dùng link Google Drive / Mega."
          );
          break;
        }
        const fd = new FormData();
        fd.append("file", prepared);
        const res = await uploadAdminDeliveryAssetAction(fd);
        if (!res.ok) {
          setDeliveryUploadError(res.error);
          break;
        }
        setDraftUploadedUrls((prev) =>
          prev.includes(res.url) ? prev : [...prev, res.url]
        );
        addedLines.push(
          res.kind === "image"
            ? res.url
            : formatFileLineToken(res.url, res.name || rawFile.name)
        );
      }
      if (addedLines.length > 0) {
        setApproveRawKeys((prev) => {
          const base = prev.trim();
          return base ? `${base}\n${addedLines.join("\n")}` : addedLines.join("\n");
        });
      }
    } finally {
      setUploadingDeliveryAsset(false);
    }
  };

  const handleApproveSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!approveOrder) return;
    if (!deliveryBudget.ok) {
      setDeliveryUploadError(
        `Nội dung bàn giao vượt quá giới hạn ${deliveryBudget.overBy} ký tự. Vui lòng rút gọn lời nhắn hoặc bớt tệp đính kèm.`
      );
      return;
    }
    setFeedback(null);
    const serializedNote = encodeStructuredDeliveryPayload({
      text: approveDeliveryNote,
      images: approveImages,
      files: approveFiles,
    });
    startTransition(async () => {
      const res = await adminApproveManualOrderAction({
        orderId: approveOrder.id,
        rawKeys: canManageKeys ? approveRawKeys : "",
        deliveryNote: serializedNote,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        const usedSet = new Set([
          ...approveImages,
          ...approveFiles.map((f) => f.url),
        ]);
        const unused = draftUploadedUrls.filter(
          (u) => !usedSet.has(u) && !approveRawKeys.includes(u)
        );
        cleanupDrafts(unused);
        resetApproveModal(null, false);
        router.refresh();
      }
    });
  };

  const handleRefundSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!refundOrder) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await adminRefundOrderAction({
        orderId: refundOrder.id,
        reason: refundReason,
        revokeKeys: isOwnerAdmin ? revokeKeys : true,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setRefundOrder(null);
        setRefundReason("");
        router.refresh();
      }
    });
  };

  const openSellerPayoutModal = (order: AdminOrderListItem) => {
    setFeedback(null);
    setPayoutOrder(order);
    const hasBonusPaid = (order.bonus_paid ?? 0) > 0;
    const defaultPayout =
      hasBonusPaid && typeof order.cash_paid === "number"
        ? Math.max(0, order.cash_paid)
        : order.total_amount;
    setPayoutAmountInput(String(defaultPayout));
    setPayoutIsBonus(false);
    setPayoutNote(`Xác nhận cộng tiền đơn Seller ${order.order_code}`);
  };

  const handleConfirmSellerPayoutSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!payoutOrder) return;
    setFeedback(null);
    const parsedAmount = Math.trunc(Number(payoutAmountInput));
    startTransition(async () => {
      const res = await adminConfirmSellerOrderPayoutAction({
        orderId: payoutOrder.id,
        payoutAmount: parsedAmount,
        isBonus: payoutIsBonus,
        note: payoutNote,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setPayoutOrder(null);
        setPayoutAmountInput("");
        setPayoutNote("");
        router.refresh();
      }
    });
  };

  const handleExportServerOrdersCsv = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await exportAdminRecordsCsvAction({
        tab: "orders",
        q: searchQuery,
        status: statusFilter,
        sellerId: !isSeller && filterSellerId ? filterSellerId : undefined,
      });
      if (!res.ok || !res.filename || !res.headers || !res.rows) {
        setFeedback({
          type: "error",
          text: res.message ?? "Không thể xuất tệp CSV đơn hàng.",
        });
        return;
      }
      downloadUtf8Csv(res.filename, res.headers, res.rows);
    });
  };

  return (
    <div className="space-y-4">
      {!embedded && (
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {isSeller ? "Đơn hàng Sản phẩm Seller" : "Lịch sử Đơn hàng"}
          </h1>
          <p className="text-xs text-slate-500">
            {isSeller
              ? "Xử lý đơn thủ công, đổi bảo hành key cho sản phẩm của bạn và theo dõi trạng thái Admin xác nhận cộng tiền."
              : "Đơn tự động giao ngay khi mua; Admin tiếp nhận đơn thủ công, đổi bảo hành hoặc hoàn ví."}
          </p>
        </div>
      )}

      <AdminFeedbackBanner
        feedback={feedback}
        onDismiss={() => setFeedback(null)}
      />

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {[
            { value: "", label: "Tất cả" },
            { value: "actionable", label: "Hàng thủ công chờ giao" },
            { value: "pending_approval", label: "Đang chờ" },
            { value: "in_progress", label: "Đang tiến hành" },
            { value: "completed", label: "Hoàn tất" },
            { value: "refunded", label: "Đã hoàn tiền" },
          ].map((pill) => {
            const active = statusFilter === pill.value;
            return (
              <button
                key={pill.value || "all"}
                type="button"
                disabled={isPending}
                onClick={() => pushFilters({ status: pill.value })}
                className={`rounded-lg border px-3 py-1.5 font-medium transition ${
                  active
                    ? "border-[#1447E6] bg-blue-50 text-[#1447E6]"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300"
                }`}
              >
                {pill.label}
              </button>
            );
          })}
          {pendingManualOrderIds.length >= 2 && (
            <button
              type="button"
              data-testid="batch-start-orders-btn"
              disabled={isPending}
              onClick={handleBatchStartProcessing}
              title="Chuyển nhanh tất cả đơn thủ công đang chờ trên trang này sang Đang xử lý"
              className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-cyan-500/15 px-3 py-1.5 font-semibold text-sky-700 transition hover:bg-cyan-500/25 disabled:opacity-50"
            >
              <Play className="h-3 w-3" aria-hidden="true" />
              <span>Nhận xử lý tất cả ({pendingManualOrderIds.length})</span>
            </button>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            pushFilters({ q: searchInput });
          }}
          className="flex w-full flex-wrap items-center gap-2 text-xs sm:w-auto"
        >
          <div className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Mã đơn HLOI-, CART-, @username..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-slate-900 placeholder:text-slate-500"
            />
          </div>
          <button
            type="submit"
            disabled={isPending}
            className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-800 hover:border-slate-300"
          >
            Lọc
          </button>
          {!isSeller && (
            <button
              type="button"
              disabled={isPending || totalItems === 0}
              onClick={handleExportServerOrdersCsv}
              title="Xuất toàn bộ đơn hàng khớp bộ lọc hiện tại (tối đa 2.000 dòng)"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-600 hover:border-slate-300 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5 text-emerald-400" />
              <span>Xuất CSV ({totalItems > 2000 ? "2.000" : totalItems})</span>
            </button>
          )}
        </form>
      </div>

      {/* Orders List */}
      {orders.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 py-10 text-center text-xs text-slate-500">
          Không có đơn hàng nào khớp bộ lọc.
        </div>
      ) : (
        <>
          {/* Mobile Cards (320px–767px) */}
          <div className="space-y-3 md:hidden">
            {orders.map((order) => {
              const statusMeta = ORDER_STATUS_META[order.status];
              const isAuto = order.fulfillment_mode === "auto";
              const canDeliver =
                order.fulfillment_mode === "manual" &&
                (order.status === "pending_approval" ||
                  order.status === "in_progress");
              const canStartProcessing =
                order.fulfillment_mode === "manual" &&
                order.status === "pending_approval";
              const canRefund =
                !isSeller &&
                order.status !== "refunded" &&
                order.sellerSettlement?.status !== "settled";
              const sellerHandle =
                order.sellerHandle ?? order.sellerSettlement?.seller_handle ?? null;
              const hasSellerOwner = Boolean(order.sellerId || order.sellerSettlement);
              const canConfirmSellerPayout =
                isOwnerAdmin &&
                !isSeller &&
                order.status === "completed" &&
                hasSellerOwner &&
                order.sellerSettlement?.status !== "settled";
              const serviceEntries = extractServiceInputEntries(order);

              return (
                <div
                  key={`mob-order-${order.id}`}
                  className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-800"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(`code-${order.id}`, order.order_code)
                        }
                        className="inline-flex items-center gap-1 font-mono font-semibold text-slate-900 hover:text-[#1447E6]"
                      >
                        <span className="break-all">{order.order_code}</span>
                        {copiedToken === `code-${order.id}` ? (
                          <Check className="h-3 w-3 shrink-0 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3 shrink-0 text-slate-500" />
                        )}
                      </button>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-600">
                        {canUsers && !isSeller ? (
                          <Link
                            href={`/admin/users?q=${encodeURIComponent(order.buyerEmail.replace(/^@/, ""))}`}
                            className="hover:text-[#1447E6] hover:underline"
                          >
                            {order.buyerEmail}
                          </Link>
                        ) : (
                          order.buyerEmail
                        )}{" "}
                        · {formatShortVnTime(order.created_at)}
                      </p>
                      {order.batch_code && (
                        <button
                          type="button"
                          onClick={() =>
                            pushFilters({ q: order.batch_code ?? "" })
                          }
                          className="mt-1 inline-flex items-center rounded border border-sky-200 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] text-sky-700 hover:border-sky-400"
                        >
                          Lô: {order.batch_code}
                        </button>
                      )}
                    </div>
                    <span
                      className={`inline-flex shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusMeta.badgeClass}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2">
                    <div className="min-w-0 flex-1">
                      <span className="font-medium text-slate-900">
                        {order.productName}
                      </span>{" "}
                      <span className="font-mono text-slate-500">
                        ×{order.quantity}
                      </span>{" "}
                      <span
                        className={`ml-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                          isAuto
                            ? "border-violet-500/35 bg-violet-500/15 text-blue-700 dark:text-blue-300"
                            : "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                        }`}
                      >
                        {isAuto ? (
                          <Zap className="h-2.5 w-2.5" />
                        ) : (
                          <Clock className="h-2.5 w-2.5" />
                        )}
                        <span>{isAuto ? "Tự động" : "Thủ công"}</span>
                      </span>
                    </div>
                    <div className="shrink-0 text-right font-mono font-semibold text-[#1447E6] tabular-nums">
                      <div>{order.total_amount.toLocaleString("vi-VN")} ₫</div>
                      {!isSeller && (order.bonus_paid ?? 0) > 0 && (
                        <div className="text-[10px] font-normal text-amber-800">
                          Thưởng:{" "}
                          {(order.bonus_paid ?? 0).toLocaleString("vi-VN")} ₫
                        </div>
                      )}
                    </div>
                  </div>

                  {hasSellerOwner && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {sellerHandle && (
                        <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[#1447E6]">
                          Seller: @{sellerHandle}
                        </span>
                      )}
                      {order.sellerSettlement?.status === "settled" ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-700">
                          <BadgeCheck className="h-3 w-3" />
                          <span>
                            {isSeller ? "Admin đã cộng" : "Đã cộng Seller"} +
                            {(order.sellerSettlement.settled_amount ?? order.total_amount).toLocaleString("vi-VN")} ₫
                          </span>
                        </span>
                      ) : order.status === "completed" ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-500/10 px-2 py-0.5 font-medium text-amber-800">
                          <Coins className="h-3 w-3" />
                          <span>
                            {isSeller
                              ? "Chờ Admin xác nhận cộng tiền"
                              : "Chờ cộng tiền Seller"}
                          </span>
                        </span>
                      ) : null}
                    </div>
                  )}

                  {serviceEntries.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {serviceEntries.map(([k, v]) => {
                        const isSensitive = isSensitiveServiceField(k, k);
                        const secretToken = `svc-${order.id}-${k}`;
                        const isRevealed = Boolean(revealedSecrets[secretToken]);
                        return (
                          <span
                            key={k}
                            className="inline-flex max-w-full items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-sky-700"
                          >
                            <button
                              type="button"
                              onClick={() => handleCopy(secretToken, v)}
                              className="inline-flex min-w-0 items-center gap-1 text-left hover:text-slate-900"
                            >
                              <span className="shrink-0 text-slate-500">{k}:</span>
                              <span className="truncate">
                                {isSensitive && !isRevealed ? "••••••••" : v}
                              </span>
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
                                    [secretToken]: !prev[secretToken],
                                  }))
                                }
                                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-slate-100/80 hover:text-slate-900"
                              >
                                {isRevealed ? (
                                  <EyeOff className="h-3 w-3" aria-hidden="true" />
                                ) : (
                                  <Eye className="h-3 w-3" aria-hidden="true" />
                                )}
                              </button>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {order.customer_note && (
                    <p className="flex items-start gap-1 text-[11px] text-[#1447E6]">
                      <MessageSquare className="mt-0.5 h-3 w-3 shrink-0" />
                      <span className="whitespace-pre-wrap break-words">{order.customer_note}</span>
                    </p>
                  )}

                  {order.status === "refunded" && order.refund_reason && (
                    <p className="text-[11px] text-[#1447E6]">
                      Lý do hoàn: {order.refund_reason}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {canStartProcessing && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleStartProcessing(order)}
                        title="Xác nhận đang xử lý (tạm khóa nút tự hủy của khách)"
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-sky-200 bg-cyan-500/15 px-2.5 py-1.5 font-medium text-sky-700 hover:bg-cyan-500/25 disabled:opacity-50"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>Nhận xử lý</span>
                      </button>
                    )}
                    {canDeliver && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => {
                          setFeedback(null);
                          resetApproveModal(order, false);
                        }}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-[var(--accent-solid)] px-2.5 py-1.5 font-semibold text-white hover:brightness-110 disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>Giao đơn</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleInspectOrder(order)}
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-800 hover:border-slate-300"
                    >
                      <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Chi tiết / Key</span>
                    </button>
                    {canConfirmSellerPayout && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => openSellerPayoutModal(order)}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-500/15 px-2.5 py-1.5 font-medium text-emerald-700 hover:bg-emerald-500/25 disabled:opacity-50"
                      >
                        <Coins className="h-3.5 w-3.5" />
                        <span>Cộng tiền Seller</span>
                      </button>
                    )}
                    {canRefund && (
                      <button
                        type="button"
                        onClick={() => {
                          setFeedback(null);
                          setRefundOrder(order);
                          setRefundReason("");
                          setRevokeKeys(true);
                        }}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-rose-200 bg-red-500/10 px-2.5 py-1.5 text-rose-700 hover:bg-red-500/20"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Hoàn tiền</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table (md+) */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 uppercase text-slate-500">
                  <th scope="col" className="py-2.5 pr-4 font-medium">Mã đơn / Thời gian</th>
                  <th scope="col" className="py-2.5 pr-4 font-medium">Khách</th>
                  <th scope="col" className="py-2.5 pr-4 font-medium">Sản phẩm &amp; Ghi chú</th>
                  <th scope="col" className="py-2.5 pr-4 font-medium">Tổng tiền</th>
                  <th scope="col" className="py-2.5 pr-4 font-medium">Trạng thái</th>
                  <th scope="col" className="py-2.5 text-right font-medium">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {orders.map((order) => {
                  const statusMeta = ORDER_STATUS_META[order.status];
                  const isAuto = order.fulfillment_mode === "auto";
                  const canDeliver =
                    order.fulfillment_mode === "manual" &&
                    (order.status === "pending_approval" ||
                      order.status === "in_progress");
                  const canStartProcessing =
                    order.fulfillment_mode === "manual" &&
                    order.status === "pending_approval";
                  const canRefund =
                !isSeller &&
                order.status !== "refunded" &&
                order.sellerSettlement?.status !== "settled";
                  const sellerHandle =
                    order.sellerHandle ?? order.sellerSettlement?.seller_handle ?? null;
                  const hasSellerOwner = Boolean(order.sellerId || order.sellerSettlement);
                  const canConfirmSellerPayout =
                    isOwnerAdmin &&
                    !isSeller &&
                    order.status === "completed" &&
                    hasSellerOwner &&
                    order.sellerSettlement?.status !== "settled";
                  const serviceEntries = extractServiceInputEntries(order);

                  return (
                    <tr key={order.id} className="text-slate-800">
                      <td className="py-3 pr-4 align-top">
                        <button
                          type="button"
                          onClick={() => handleCopy(`code-${order.id}`, order.order_code)}
                          className="inline-flex items-center gap-1 font-mono font-semibold text-slate-900 hover:text-[#1447E6]"
                        >
                          <span>{order.order_code}</span>
                          {copiedToken === `code-${order.id}` ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3 text-slate-500" />
                          )}
                        </button>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {formatShortVnTime(order.created_at)}
                        </p>
                        {order.batch_code && (
                          <button
                            type="button"
                            onClick={() => pushFilters({ q: order.batch_code ?? "" })}
                            className="mt-1 inline-flex items-center rounded border border-sky-200 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] text-sky-700 hover:border-sky-200"
                          >
                            Lô: {order.batch_code}
                          </button>
                        )}
                      </td>

                      <td className="py-3 pr-4 align-top font-mono text-[11px] text-slate-600">
                        {canUsers && !isSeller ? (
                          <Link
                            href={`/admin/users?q=${encodeURIComponent(order.buyerEmail.replace(/^@/, ""))}`}
                            className="hover:text-[#1447E6] hover:underline"
                          >
                            {order.buyerEmail}
                          </Link>
                        ) : (
                          order.buyerEmail
                        )}
                      </td>

                      <td className="max-w-sm py-3 pr-4 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-slate-900">
                            {order.productName}
                          </span>
                          <span className="font-mono text-slate-500">
                            ×{order.quantity}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                              isAuto
                                ? "border-violet-500/35 bg-violet-500/15 text-blue-700 dark:text-blue-300"
                                : "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                            }`}
                          >
                            {isAuto ? (
                              <Zap className="h-2.5 w-2.5" />
                            ) : (
                              <Clock className="h-2.5 w-2.5" />
                            )}
                            <span>{isAuto ? "Tự động" : "Thủ công"}</span>
                          </span>
                        </div>

                        {serviceEntries.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {serviceEntries.map(([k, v]) => {
                              const isSensitive = isSensitiveServiceField(k, k);
                              const secretToken = `svc-${order.id}-${k}`;
                              const isRevealed = Boolean(
                                revealedSecrets[secretToken]
                              );
                              return (
                                <span
                                  key={k}
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-sky-700 hover:border-sky-200"
                                >
                                  <button
                                    type="button"
                                    onClick={() => handleCopy(secretToken, v)}
                                    className="inline-flex items-center gap-1 text-left"
                                  >
                                    <span className="text-slate-500">{k}:</span>
                                    <span>
                                      {isSensitive && !isRevealed
                                        ? "••••••••"
                                        : v}
                                    </span>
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
                                          [secretToken]: !prev[secretToken],
                                        }))
                                      }
                                      className="inline-flex h-4 w-4 items-center justify-center rounded text-slate-500 hover:bg-slate-100/80 hover:text-slate-900"
                                    >
                                      {isRevealed ? (
                                        <EyeOff
                                          className="h-2.5 w-2.5"
                                          aria-hidden="true"
                                        />
                                      ) : (
                                        <Eye
                                          className="h-2.5 w-2.5"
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
                          <p className="mt-1 flex items-start gap-1 text-[11px] text-[#1447E6]">
                            <MessageSquare className="mt-0.5 h-3 w-3 shrink-0" />
                            <span className="whitespace-pre-wrap break-words">{order.customer_note}</span>
                          </p>
                        )}

                        {order.status === "refunded" && order.refund_reason && (
                          <p className="mt-1 text-[11px] text-[#1447E6]">
                            Lý do hoàn: {order.refund_reason}
                          </p>
                        )}
                      </td>

                      <td className="py-3 pr-4 align-top font-mono font-semibold text-[#1447E6] tabular-nums whitespace-nowrap">
                        <div>{order.total_amount.toLocaleString("vi-VN")} ₫</div>
                        {!isSeller && (order.bonus_paid ?? 0) > 0 && (
                          <div className="mt-0.5 text-[10px] font-normal text-amber-800">
                            Thưởng: {(order.bonus_paid ?? 0).toLocaleString("vi-VN")} ₫
                          </div>
                        )}
                      </td>

                      <td className="py-3 pr-4 align-top">
                        <span
                          className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                        {hasSellerOwner && (
                          <div className="mt-1.5 space-y-1">
                            {sellerHandle && (
                              <span className="inline-flex items-center rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] text-[#1447E6]">
                                @{sellerHandle}
                              </span>
                            )}
                            {order.sellerSettlement?.status === "settled" ? (
                              <p className="text-[10px] font-medium text-emerald-700">
                                {isSeller ? "Admin đã cộng" : "Đã cộng"} +
                                {(order.sellerSettlement.settled_amount ?? order.total_amount).toLocaleString("vi-VN")} ₫
                              </p>
                            ) : order.status === "completed" ? (
                              <p className="text-[10px] font-medium text-amber-800">
                                {isSeller
                                  ? "Chờ Admin cộng tiền"
                                  : "Chờ cộng tiền Seller"}
                              </p>
                            ) : null}
                          </div>
                        )}
                      </td>

                      <td className="py-3 text-right align-top">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          {canStartProcessing && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleStartProcessing(order)}
                              title="Xác nhận đang xử lý (tạm khóa nút tự hủy của khách)"
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-cyan-500/15 px-2.5 py-1.5 font-medium text-sky-700 hover:bg-cyan-500/25 disabled:opacity-50"
                            >
                              <Play className="h-3.5 w-3.5" />
                              <span>Nhận xử lý</span>
                            </button>
                          )}
                          {canDeliver && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => {
                                setFeedback(null);
                                resetApproveModal(order, false);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-solid)] px-2.5 py-1.5 font-semibold text-white hover:brightness-110 disabled:opacity-50"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>Giao đơn</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleInspectOrder(order)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800 hover:border-slate-300"
                          >
                            <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                            <span>Chi tiết / Key</span>
                          </button>
                          {canConfirmSellerPayout && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => openSellerPayoutModal(order)}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-500/15 px-2.5 py-1.5 font-medium text-emerald-700 hover:bg-emerald-500/25 disabled:opacity-50"
                            >
                              <Coins className="h-3.5 w-3.5" />
                              <span>Cộng tiền Seller</span>
                            </button>
                          )}
                          {canRefund && (
                            <button
                              type="button"
                              onClick={() => {
                                setFeedback(null);
                                setRefundOrder(order);
                                setRefundReason("");
                                setRevokeKeys(true);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-red-500/10 px-2.5 py-1.5 text-rose-700 hover:bg-red-500/20"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Hoàn tiền</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <PaginationBar
        currentPage={currentPage}
        totalPages={totalPages}
        totalItems={totalItems}
        pageSize={DEFAULT_PAGE_SIZE}
        basePath={basePath}
        queryParams={{
          tab: basePath === "/admin/transactions" ? "orders" : undefined,
          sellerId: filterSellerId || undefined,
          q: searchQuery || undefined,
          status: statusFilter || undefined,
        }}
      />

      {/* Order 360° Detail & Warranty FIFO Key Replacement Modal */}
      <AdminDialog
        open={Boolean(inspectOrder)}
        onClose={() => {
          setInspectOrder(null);
          setConfirmReplaceKeyId(null);
          setRevealedDeliveredKeys({});
          setFeedback(null);
        }}
        maxWidthClassName="max-w-2xl"
        feedback={feedback}
        onDismissFeedback={() => setFeedback(null)}
        title={inspectOrder ? `Chi tiết đơn ${inspectOrder.order_code}` : "Chi tiết đơn"}
        subtitle={
          inspectOrder
            ? `${inspectOrder.buyerEmail} · ${inspectOrder.productName} (×${inspectOrder.quantity})`
            : undefined
        }
      >
        {inspectOrder && (
          <div className="space-y-4 text-xs">
            {/* Financial & Buyer Summary */}
            <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2">
              <div className="space-y-1">
                <p className="text-slate-500">Thanh toán:</p>
                <p className="font-mono text-sm font-bold text-[#1447E6] tabular-nums">
                  {inspectOrder.total_amount.toLocaleString("vi-VN")} ₫
                </p>
                {!isSeller && (
                  <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                    Tiền nạp: {(orderDetail?.order.cash_paid ?? inspectOrder.total_amount).toLocaleString("vi-VN")} ₫ · Thưởng:{" "}
                    {(orderDetail?.order.bonus_paid ?? 0).toLocaleString("vi-VN")} ₫
                  </p>
                )}
                {inspectOrder.coupon_code && (
                  <p className="font-mono text-[11px] text-emerald-700">
                    Mã giảm giá: {inspectOrder.coupon_code} (-{inspectOrder.discount_amount.toLocaleString("vi-VN")} ₫)
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <p className="text-slate-500">Tài khoản mua:</p>
                {orderDetail?.buyer ? (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-900">
                        @{orderDetail.buyer.username}
                      </span>
                      {canUsers && (
                        <Link
                          href={`/admin/users?q=${encodeURIComponent(orderDetail.buyer.username)}`}
                          className="inline-flex items-center gap-1 text-[11px] text-sky-700 hover:underline"
                        >
                          <span>Hồ sơ 360°</span>
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      )}
                    </div>
                    {canUsers && (
                      <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                        Số dư hiện tại: {orderDetail.buyer.balance.toLocaleString("vi-VN")} ₫
                      </p>
                    )}
                  </>
                ) : (
                  <p className="font-mono text-slate-600">{inspectOrder.buyerEmail}</p>
                )}
              </div>
            </div>

            {/* Signed Delivery Note */}
            {(orderDetail?.signedDeliveryNote ?? inspectOrder.admin_delivery_note) &&
              (() => {
                const parsedInspectNote = parseStructuredDeliveryPayload(
                  orderDetail?.signedDeliveryNote ?? inspectOrder.admin_delivery_note
                );
                return (
                  <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-500/10 p-3 text-emerald-700">
                    <p className="font-semibold">Nội dung bàn giao (private-vault):</p>
                    {parsedInspectNote.text && (
                      <p className="whitespace-pre-wrap">{parsedInspectNote.text}</p>
                    )}
                    {parsedInspectNote.images.length > 0 && (
                      <div className="grid grid-cols-3 gap-2 pt-1">
                        {parsedInspectNote.images.map((imgUrl, idx) => (
                          <a
                            key={`${imgUrl}-${idx}`}
                            href={imgUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group relative aspect-video overflow-hidden rounded-lg border border-slate-200 bg-slate-900/45"
                          >
                            <Image
                              src={imgUrl}
                              alt={`Ảnh bàn giao ${idx + 1}`}
                              fill
                              unoptimized
                              sizes="160px"
                              className="object-cover transition group-hover:scale-105"
                            />
                          </a>
                        ))}
                      </div>
                    )}
                    {parsedInspectNote.files.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {parsedInspectNote.files.map((fileItem, idx) => (
                          <a
                            key={`${fileItem.url}-${idx}`}
                            href={fileItem.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            download={fileItem.name}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-500/15"
                          >
                            <FileDown className="h-3 w-3" />
                            <span>{fileItem.name}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

            {inspectError && (
              <p role="alert" className="rounded-lg border border-rose-200 bg-rose-500/10 px-3 py-2 text-rose-700">
                {inspectError}
              </p>
            )}

            {/* Delivered Keys List + 2-Step FIFO Warranty Replacement */}
            {!orderDetail && !inspectError ? (
              <p className="py-6 text-center text-slate-500">
                Đang tải chi tiết đơn hàng &amp; kho key...
              </p>
            ) : (orderDetail?.deliveredKeys.length ?? 0) === 0 ? (
              <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center text-slate-500">
                Đơn hàng này không kèm dòng Key riêng (đã giao qua nội dung bàn giao bên trên).
              </p>
            ) : (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono">
                {orderDetail!.deliveredKeys.map((k, idx) => {
                  const singleItem = classifySingleDeliveredItem(k.key_value);
                  const isRevoked = k.status === "revoked";
                  const isConfirmingThisKey = confirmReplaceKeyId === k.key_id;
                  const isKeyRevealed = Boolean(revealedDeliveredKeys[k.key_id]);
                  return (
                    <div
                      key={k.key_id}
                      className={`space-y-2 rounded-lg border px-3 py-2 ${
                        isRevoked
                          ? "border-red-500/20 bg-red-500/5 opacity-70"
                          : "border-slate-200 bg-white"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div
                          className={`min-w-0 flex-1 break-all ${
                            isRevoked
                              ? "text-slate-400 line-through"
                              : "text-emerald-700 dark:text-emerald-300"
                          }`}
                        >
                          <span className="mr-1.5 text-slate-500">{idx + 1}.</span>
                          {singleItem.kind === "file" ? (
                            <a
                              href={singleItem.value}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline decoration-emerald-400/60 hover:text-slate-900"
                            >
                              [Tệp] {singleItem.fileName}
                            </a>
                          ) : (
                            <span>
                              {isKeyRevealed
                                ? singleItem.value
                                : maskDeliveredKeyValue(singleItem.value)}
                            </span>
                          )}
                          {isRevoked && (
                            <span className="ml-2 inline-block rounded border border-rose-200 bg-red-500/15 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-rose-700 no-underline">
                              Đã thu hồi
                            </span>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5 font-sans">
                          {singleItem.kind !== "file" && (
                            <button
                              type="button"
                              aria-label={isKeyRevealed ? "Ẩn key" : "Hiện key"}
                              aria-pressed={isKeyRevealed}
                              onClick={() =>
                                setRevealedDeliveredKeys((prev) => ({
                                  ...prev,
                                  [k.key_id]: !prev[k.key_id],
                                }))
                              }
                              className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900"
                            >
                              {isKeyRevealed ? (
                                <EyeOff className="h-3 w-3" aria-hidden="true" />
                              ) : (
                                <Eye className="h-3 w-3" aria-hidden="true" />
                              )}
                            </button>
                          )}
                          {!isRevoked && orderDetail!.canReplaceFifoKey && (
                            <button
                              type="button"
                              disabled={isPending || replacingKeyId === k.key_id}
                              onClick={() => {
                                setConfirmReplaceKeyId(
                                  isConfirmingThisKey ? null : k.key_id
                                );
                                setInspectError(null);
                              }}
                              className="rounded border border-amber-200 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-800 hover:bg-amber-500/25 disabled:opacity-50"
                            >
                              Đổi mã mới từ kho
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleCopy(`k-${k.key_id}`, singleItem.value)}
                            className="rounded border border-slate-200 px-2 py-0.5 text-[10px] text-slate-600"
                          >
                            {copiedToken === `k-${k.key_id}` ? "Đã chép" : "Copy"}
                          </button>
                        </div>
                      </div>

                      {isConfirmingThisKey && (
                        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-500/10 p-2.5 font-sans text-[11px] text-amber-800">
                          <p className="font-semibold">
                            Xác nhận thu hồi mã lỗi này và cấp 1 mã mới từ kho?
                          </p>
                          <input
                            type="text"
                            maxLength={500}
                            value={replaceReason}
                            onChange={(e) => setReplaceReason(e.target.value)}
                            placeholder="Nhập lý do đổi bảo hành (gửi thông báo tới khách)..."
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-900"
                          />
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmReplaceKeyId(null)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-slate-600"
                            >
                              Hủy
                            </button>
                            <button
                              type="button"
                              disabled={isPending || replacingKeyId === k.key_id}
                              onClick={() =>
                                handleConfirmReplaceOrderKey(inspectOrder, k.key_id)
                              }
                              className="rounded-lg bg-amber-500 px-3 py-1 font-bold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
                            >
                              {replacingKeyId === k.key_id
                                ? "Đang cấp mã mới..."
                                : "Xác nhận đổi key"}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Linked Support Tickets */}
            {(orderDetail?.supportTickets.length ?? 0) > 0 && (
              <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="font-semibold text-slate-800">
                  Ticket hỗ trợ liên quan ({orderDetail!.supportTickets.length}):
                </p>
                {orderDetail!.supportTickets.map((t) =>
                  canTickets ? (
                    <Link
                      key={t.id}
                      href={`/admin/tickets?ticketId=${encodeURIComponent(t.id)}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] hover:border-sky-200"
                    >
                      <span className="truncate text-slate-800">
                        <strong className="font-mono text-sky-700">{t.ticket_code}</strong> ·{" "}
                        {t.subject}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-slate-500">
                        {t.status}
                      </span>
                    </Link>
                  ) : (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="truncate text-slate-800">
                        <strong className="font-mono text-sky-700">{t.ticket_code}</strong> ·{" "}
                        {t.subject}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-slate-500">
                        {t.status}
                      </span>
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        )}
      </AdminDialog>

      {/* Deliver Manual Order Modal */}
      <AdminDialog
        open={Boolean(approveOrder)}
        onClose={() => resetApproveModal(null, true)}
        disableBackdropClose={isPending || uploadingDeliveryAsset}
        maxWidthClassName="max-w-xl"
        feedback={feedback?.type === "error" ? feedback : null}
        onDismissFeedback={() => setFeedback(null)}
        title={approveOrder ? `Giao đơn ${approveOrder.order_code}` : "Giao đơn"}
        subtitle="Tệp & ảnh bàn giao được bảo vệ trong kho riêng tư private-vault."
      >
        {approveOrder && (
          <form onSubmit={handleApproveSubmit} className="space-y-3.5 text-xs">
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p>
                <span className="text-slate-500">Khách:</span>{" "}
                <span className="font-mono text-slate-900">{approveOrder.buyerEmail}</span>
              </p>
              <p>
                <span className="text-slate-500">Sản phẩm:</span>{" "}
                <strong className="text-slate-900">
                  {approveOrder.productName} (×{approveOrder.quantity})
                </strong>
              </p>
              {extractServiceInputEntries(approveOrder).length > 0 && (
                <div className="space-y-1.5 border-t border-slate-200 pt-2">
                  <p className="text-[11px] font-semibold text-sky-700">
                    Thông tin khách gửi để xử lý:
                  </p>
                  {extractServiceInputEntries(approveOrder).map(([k, v]) => {
                    const isSensitive = isSensitiveServiceField(k, k);
                    const isRevealed = Boolean(revealedModalSecrets[k]);
                    return (
                      <div
                        key={k}
                        className="flex items-center justify-between gap-2 rounded-lg border border-sky-200 bg-white px-2.5 py-1.5"
                      >
                        <p className="min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-sky-700">
                          <span className="text-slate-500">{k}:</span>{" "}
                          {isSensitive && !isRevealed ? "••••••••" : v}
                        </p>
                        <div className="flex shrink-0 items-center gap-1">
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
                            onClick={() => handleCopy(`modal-svc-${k}`, v)}
                            className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] text-slate-800 hover:border-sky-200"
                          >
                            {copiedToken === `modal-svc-${k}` ? "Đã chép" : "Copy"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {approveOrder.customer_note && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-white px-2.5 py-1.5">
                  <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-[#1447E6]">
                    <span className="text-slate-500">Ghi chú khách:</span>{" "}
                    {approveOrder.customer_note}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy("modal-cust-note", approveOrder.customer_note ?? "")
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] text-slate-800"
                  >
                    {copiedToken === "modal-cust-note" ? "Đã chép" : "Copy"}
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block font-medium text-slate-800">
                  Nội dung bàn giao cho khách
                </label>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    deliveryBudget.ok ? "text-slate-400" : "font-bold text-rose-400"
                  }`}
                >
                  {deliveryBudget.textChars}/{deliveryBudget.maxTextChars} ký tự
                </span>
              </div>

              {savedSnippets.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {savedSnippets.slice(0, 3).map((tpl) => (
                    <button
                      key={tpl}
                      type="button"
                      onClick={() => setApproveDeliveryNote(tpl)}
                      className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-600 hover:border-[#1447E6]/50 hover:text-[#1447E6]"
                    >
                      + {tpl.slice(0, 34)}
                      {tpl.length > 34 ? "..." : ""}
                    </button>
                  ))}
                </div>
              )}

              <textarea
                rows={3}
                value={approveDeliveryNote}
                onChange={(e) => setApproveDeliveryNote(e.target.value)}
                placeholder="Nhập tài khoản, mã kích hoạt, link hoặc hướng dẫn bàn giao cho khách..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />

              {deliveryUploadError && (
                <p role="alert" className="text-[11px] text-rose-700">
                  {deliveryUploadError}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-200 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-medium text-sky-700 hover:bg-cyan-500/20">
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>
                    {uploadingDeliveryAsset
                      ? "Đang tải..."
                      : `+ Ảnh (${approveImages.length}/6)`}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={uploadingDeliveryAsset || approveImages.length >= 6}
                    onChange={(e) => {
                      void handleUploadDeliveryImage(e.target.files);
                      e.target.value = "";
                    }}
                    className="sr-only"
                  />
                </label>

                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-500/20">
                  <Paperclip className="h-3.5 w-3.5" />
                  <span>+ Tệp ≤4MB ({approveFiles.length}/4)</span>
                  <input
                    type="file"
                    multiple
                    disabled={uploadingDeliveryAsset || approveFiles.length >= 4}
                    onChange={(e) => {
                      void handleUploadDeliveryFile(e.target.files);
                      e.target.value = "";
                    }}
                    className="sr-only"
                  />
                </label>
              </div>

              {approveImages.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {approveImages.map((imgUrl, idx) => (
                    <div
                      key={`${imgUrl}-${idx}`}
                      className="group relative aspect-video overflow-hidden rounded-lg border border-slate-200 bg-slate-900/45"
                    >
                      <Image
                        src={previewUrls[imgUrl] ?? imgUrl}
                        alt={`Ảnh bàn giao ${idx + 1}`}
                        fill
                        unoptimized
                        sizes="160px"
                        className="object-cover"
                      />
                      <button
                        type="button"
                        aria-label={`Xóa ảnh ${idx + 1}`}
                        onClick={() => {
                          if (draftUploadedUrls.includes(imgUrl)) {
                            cleanupDrafts([imgUrl]);
                            setDraftUploadedUrls((prev) =>
                              prev.filter((u) => u !== imgUrl)
                            );
                          }
                          setApproveImages((prev) =>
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

              {approveFiles.length > 0 && (
                <div className="space-y-1.5">
                  {approveFiles.map((fileItem, idx) => (
                    <div
                      key={`${fileItem.url}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                    >
                      <span className="truncate font-mono text-[11px] text-emerald-700">
                        {fileItem.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (draftUploadedUrls.includes(fileItem.url)) {
                            cleanupDrafts([fileItem.url]);
                            setDraftUploadedUrls((prev) =>
                              prev.filter((u) => u !== fileItem.url)
                            );
                          }
                          setApproveFiles((prev) =>
                            prev.filter((_, i) => i !== idx)
                          );
                        }}
                        className="shrink-0 text-rose-700 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <details
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5"
            >
              <summary className="cursor-pointer font-medium text-slate-700 select-none">
                Tùy chọn thêm (Key riêng từng dòng / Link ngoài / Lưu mẫu)
              </summary>
              <div className="mt-3 space-y-3 border-t border-slate-200 pt-3">
                {canManageKeys && (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="font-medium text-slate-800">
                        Key / Mã riêng từng dòng (khách bấm Copy từng dòng)
                      </label>
                      <div className="flex items-center gap-1.5">
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:border-[#1447E6]/50">
                          <ImagePlus className="h-3 w-3 text-sky-700" />
                          <span>+ Ảnh</span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={uploadingDeliveryAsset}
                            onChange={(e) => {
                              void handleUploadKeyLineAsset(e.target.files, "image");
                              e.target.value = "";
                            }}
                            className="sr-only"
                          />
                        </label>
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:border-[#1447E6]/50">
                          <Paperclip className="h-3 w-3 text-emerald-700" />
                          <span>+ Tệp</span>
                          <input
                            type="file"
                            disabled={uploadingDeliveryAsset}
                            onChange={(e) => {
                              void handleUploadKeyLineAsset(e.target.files, "file");
                              e.target.value = "";
                            }}
                            className="sr-only"
                          />
                        </label>
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      value={approveRawKeys}
                      onChange={(e) => setApproveRawKeys(e.target.value)}
                      placeholder="Mỗi dòng 1 key / tài khoản (tùy chọn)..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <span className="block font-medium text-slate-800">
                    Đính kèm Link tải ngoài (Google Drive / Mega &gt;4MB)
                  </span>
                  <div className="grid gap-1.5 sm:grid-cols-[1fr_130px_auto]">
                    <input
                      type="url"
                      value={approveExternalFileUrl}
                      onChange={(e) => setApproveExternalFileUrl(e.target.value)}
                      placeholder="Dán link Drive / Mega..."
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-900"
                    />
                    <input
                      type="text"
                      value={approveExternalFileName}
                      onChange={(e) => setApproveExternalFileName(e.target.value)}
                      placeholder="Tên tệp (tuỳ chọn)"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={handleAddExternalDeliveryFile}
                      disabled={approveFiles.length >= 4}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-800 hover:border-slate-300 disabled:opacity-50"
                    >
                      + Link
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-slate-200 pt-2">
                  <span className="text-[11px] text-slate-500">
                    Lưu nội dung bàn giao hiện tại thành mẫu dùng lại
                  </span>
                  <button
                    type="button"
                    disabled={!approveDeliveryNote.trim()}
                    onClick={handleSaveCurrentSnippet}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-[#1447E6] hover:border-blue-200 disabled:opacity-40"
                  >
                    <BookmarkPlus className="h-3 w-3" />
                    <span>Lưu mẫu này</span>
                  </button>
                </div>
              </div>
            </details>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => resetApproveModal(null, true)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isPending || uploadingDeliveryAsset || !deliveryBudget.ok}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-4 py-2 font-semibold text-white hover:brightness-110 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{isPending ? "Đang giao..." : "Xác nhận giao đơn"}</span>
              </button>
            </div>
          </form>
        )}
      </AdminDialog>

      {/* Refund Order Modal */}
      <AdminDialog
        open={Boolean(refundOrder)}
        onClose={() => {
          setRefundOrder(null);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-md"
        feedback={feedback?.type === "error" ? feedback : null}
        onDismissFeedback={() => setFeedback(null)}
        title={refundOrder ? `Hoàn tiền đơn ${refundOrder.order_code}` : "Hoàn tiền"}
      >
        {refundOrder && (
          <form onSubmit={handleRefundSubmit} className="space-y-3 text-xs">
            <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-slate-600">
              Hoàn lại{" "}
              <strong className="font-mono text-emerald-700">
                +{refundOrder.total_amount.toLocaleString("vi-VN")} ₫
              </strong>{" "}
              vào ví của <span className="font-mono">{refundOrder.buyerEmail}</span>
            </p>
            <div className="flex flex-wrap gap-1.5">
              {[
                "Tạm hết hàng, hoàn tiền 100% về ví khách.",
                "Lỗi kỹ thuật / khách yêu cầu hoàn đơn.",
              ].map((tpl) => (
                <button
                  key={tpl}
                  type="button"
                  onClick={() => setRefundReason(tpl)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-600 hover:border-amber-200"
                >
                  + {tpl.slice(0, 36)}...
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              required
              minLength={5}
              maxLength={500}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="Nhập lý do hoàn tiền (tối thiểu 5 ký tự)..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
            />
            <label className="flex items-center gap-2 text-slate-800">
              <input
                type="checkbox"
                checked={isOwnerAdmin ? revokeKeys : true}
                disabled={!isOwnerAdmin}
                onChange={(e) => setRevokeKeys(e.target.checked)}
              />
              <span>
                Thu hồi key đã giao (ẩn key khỏi khách
                {!isOwnerAdmin ? " — bắt buộc với Nhân viên" : ""})
              </span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setRefundOrder(null);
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
                {isPending ? "Đang hoàn..." : "Xác nhận hoàn tiền"}
              </button>
            </div>
          </form>
        )}
      </AdminDialog>

      {/* Confirm Seller Payout Dialog (Owner Admin) */}
      <AdminDialog
        open={Boolean(payoutOrder)}
        onClose={() => {
          setPayoutOrder(null);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        title={
          payoutOrder
            ? `Xác nhận cộng tiền Seller — ${payoutOrder.order_code}`
            : "Xác nhận cộng tiền Seller"
        }
        subtitle="Hệ thống chỉ cộng 1 lần duy nhất vào ví Seller và tự động khóa chống trùng lặp."
      >
        {payoutOrder && (
          <form
            onSubmit={handleConfirmSellerPayoutSubmit}
            className="space-y-3 text-xs"
          >
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-slate-600">
              <p>
                Sản phẩm:{" "}
                <strong className="text-slate-900">{payoutOrder.productName}</strong>{" "}
                ×{payoutOrder.quantity}
              </p>
              <p className="mt-1">
                Seller phụ trách:{" "}
                <strong className="font-mono text-[#1447E6]">
                  @
                  {payoutOrder.sellerHandle ??
                    payoutOrder.sellerSettlement?.seller_handle ??
                    "seller"}
                </strong>{" "}
                · Giá trị đơn:{" "}
                <strong className="font-mono text-[#1447E6]">
                  {payoutOrder.total_amount.toLocaleString("vi-VN")} ₫
                </strong>
              </p>
              {(payoutOrder.bonus_paid ?? 0) > 0 && (
                <p className="mt-1.5 rounded-lg border border-amber-300 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                  Lưu ý đối soát: Khách dùng{" "}
                  <strong className="font-mono">
                    {(payoutOrder.bonus_paid ?? 0).toLocaleString("vi-VN")} ₫
                  </strong>{" "}
                  ví Khuyến mãi và{" "}
                  <strong className="font-mono">
                    {(
                      payoutOrder.cash_paid ??
                      Math.max(0, payoutOrder.total_amount - (payoutOrder.bonus_paid ?? 0))
                    ).toLocaleString("vi-VN")}{" "}
                    ₫
                  </strong>{" "}
                  tiền nạp thật. Mặc định gợi ý cộng phần tiền nạp thật để tránh chi nhầm tiền thưởng.
                </p>
              )}
            </div>

            <div>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <label className="block text-slate-600">
                  Số tiền cộng vào ví Seller (VND)
                </label>
                {(payoutOrder.bonus_paid ?? 0) > 0 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setPayoutAmountInput(
                          String(
                            Math.max(
                              0,
                              payoutOrder.cash_paid ??
                                payoutOrder.total_amount - (payoutOrder.bonus_paid ?? 0)
                            )
                          )
                        )
                      }
                      className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      Tiền thật
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPayoutAmountInput(String(payoutOrder.total_amount))
                      }
                      className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700 hover:border-blue-300 hover:text-[#1447E6]"
                    >
                      100% đơn
                    </button>
                  </div>
                )}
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
              <p className="mt-1 text-[11px] text-slate-500">
                {(payoutOrder.bonus_paid ?? 0) > 0
                  ? "Gợi ý mặc định bằng tiền nạp thật. Bạn có thể điều chỉnh lại trước khi xác nhận."
                  : "Gợi ý mặc định bằng 100% giá trị đơn. Bạn có thể tự trừ % hoa hồng sàn trước khi xác nhận."}
              </p>
            </div>

            <label className="flex items-center gap-2 text-slate-800">
              <input
                type="checkbox"
                checked={payoutIsBonus}
                onChange={(e) => setPayoutIsBonus(e.target.checked)}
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
                value={payoutNote}
                onChange={(e) => setPayoutNote(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayoutOrder(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {isPending ? "Đang cộng tiền..." : "Xác nhận cộng tiền"}
              </button>
            </div>
          </form>
        )}
      </AdminDialog>
    </div>
  );
}

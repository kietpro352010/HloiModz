"use client";

import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Image as ImageIcon,
  KeyRound,
  LifeBuoy,
  Loader2,
  Pencil,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Star,
  Wrench,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  ORDER_SERVICE_INPUT_EDIT_WINDOW_MS,
  cancelOverdueServiceOrderAction,
  resetOrderKeyHwidAction,
  updatePendingOrderServiceInputsAction,
} from "@/app/(member)/orders/[code]/actions";
import { submitReviewAction } from "@/app/(store)/store/[slug]/actions";
import { DeliveryImageLightbox } from "@/components/member/DeliveryImageLightbox";
import { LiveTotpBadge } from "@/components/member/LiveTotpBadge";
import { SlaCountdownBadge } from "@/components/member/SlaCountdownBadge";
import { TactileCopyIcon } from "@/components/motion/MotionPrimitives";
import { dispatchToast } from "@/components/shared/ToastProvider";
import { VerifiedBuyerBadge } from "@/components/shared/VerifiedBuyerBadge";
import {
  ACTIVATION_REVIEW_CHIPS,
  type OwnReviewSummary,
} from "@/components/store/ReviewSection";
import { isSensitiveServiceField } from "@/lib/store/cart";
import type { Order, OrderKeyRow, OrderStatus } from "@/lib/supabase/types";
import { parseStructuredCredential } from "@/lib/utils/credential-format";
import {
  classifySingleDeliveredItem,
  parseStructuredDeliveryPayload,
} from "@/lib/utils/delivery-payload";
import {
  ORDER_STATUS_LABELS,
  parseProductSnapshot,
} from "@/lib/constants/order";
import {
  validateServiceFieldValue,
} from "@/lib/validation/service-inputs";

export interface OrderInvoiceClientProps {
  order: Order;
  buyerEmail: string;
  keys: OrderKeyRow[];
  keysError: string | null;
  productSlug?: string | null;
  existingReview?: OwnReviewSummary | null;
  hwidLockEnabled?: boolean;
  serverNowMs?: number;
}

const VN_MEDIUM_DTF = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "Asia/Ho_Chi_Minh",
});

function escapeInvoiceHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function sanitizeDownloadFileName(raw: string): string {
  return raw.replace(/[^A-Za-z0-9._-]/g, "_") || "invoice";
}

function formatVnDateTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return VN_MEDIUM_DTF.format(date);
}

function maskKeyMiddle(keyValue: string): string {
  const len = keyValue.length;
  if (len <= 6) {
    return "•".repeat(Math.max(4, len));
  }
  const visibleEdge = len <= 12 ? 2 : 3;
  return Array.from(keyValue)
    .map((ch, idx) => {
      if (idx < visibleEdge || idx >= len - visibleEdge) {
        return ch;
      }
      return "•";
    })
    .join("");
}

function getOrderStatusBadgeClass(status: OrderStatus): string {
  switch (status) {
    case "pending_approval":
      return "border-amber-200 bg-amber-500/15 text-amber-800";
    case "in_progress":
      return "border-sky-200 bg-cyan-500/15 text-sky-700";
    case "completed":
      return "border-emerald-200 bg-emerald-500/15 text-emerald-700";
    case "refunded":
      return "border-blue-200 bg-blue-50 text-[#1447E6]";
  }
}

function renderOrderStatusIcon(status: OrderStatus) {
  switch (status) {
    case "pending_approval":
      return <Clock className="h-3.5 w-3.5" aria-hidden="true" />;
    case "in_progress":
      return <Wrench className="h-3.5 w-3.5" aria-hidden="true" />;
    case "completed":
      return <Check className="h-3.5 w-3.5" aria-hidden="true" />;
    case "refunded":
      return <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />;
  }
}

export function OrderInvoiceClient({
  order,
  buyerEmail,
  keys,
  keysError,
  productSlug = null,
  existingReview = null,
  hwidLockEnabled = false,
  serverNowMs,
}: OrderInvoiceClientProps) {
  const router = useRouter();
  const [isRefreshing, startRefreshTransition] = useTransition();
  const [isCancellingSla, startCancelSlaTransition] = useTransition();
  const [isSubmittingReview, startReviewTransition] = useTransition();
  const [isResettingHwid, startResetHwidTransition] = useTransition();
  const [resettingKeyId, setResettingKeyId] = useState<string | null>(null);
  const [hwidFeedback, setHwidFeedback] = useState<{
    keyId: string;
    ok: boolean;
    message: string;
  } | null>(null);
  const [hwidOverrides, setHwidOverrides] = useState<
    Record<
      string,
      {
        bound: boolean;
        resetCount?: number;
        nextResetAt?: string | null;
      }
    >
  >({});
  const [clientNowMs, setClientNowMs] = useState<number | null>(
    typeof serverNowMs === "number" && Number.isFinite(serverNowMs)
      ? serverNowMs
      : null
  );
  const [slaActionError, setSlaActionError] = useState<string | null>(null);
  const [slaActionSuccess, setSlaActionSuccess] = useState<string | null>(null);
  const [isSlaOverdue, setIsSlaOverdue] = useState<boolean>(false);
  const [pollingPaused, setPollingPaused] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  // Default `maskKeys = true` to protect passwords/2FA against shoulder-surfing & accidental screenshots
  const [maskKeys, setMaskKeys] = useState(true);
  const [revealedServiceFields, setRevealedServiceFields] = useState<
    Set<string>
  >(() => new Set());
  const starRadioRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [lightboxState, setLightboxState] = useState<{
    images: string[];
    index: number;
  } | null>(null);
  const [submittedReview, setSubmittedReview] = useState<OwnReviewSummary | null>(
    existingReview
  );
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null);
  const [isEditingServiceInputs, setIsEditingServiceInputs] = useState(false);
  const [draftServiceInputs, setDraftServiceInputs] = useState<
    Record<string, string>
  >({});
  const [isSavingServiceInputs, startSaveServiceInputsTransition] =
    useTransition();
  const [serviceEditFeedback, setServiceEditFeedback] = useState<{
    ok: boolean;
    text: string;
    suggested?: { key: string; value: string };
  } | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const snapshot = parseProductSnapshot(order.product_snapshot);
  const resolvedProductSlug = productSlug ?? snapshot.slug ?? null;
  const isRefunded = order.status === "refunded";
  const isPendingApproval = order.status === "pending_approval";
  const isInProgress = order.status === "in_progress";
  const isCompleted = order.status === "completed";
  const isDeferredOrder = isPendingApproval || isInProgress;

  // Filter out revoked keys from active buyer display (revoked keys are no longer valid)
  const activeSoldKeys = isCompleted
    ? keys.filter((k) => k.status !== "revoked")
    : [];

  const serviceInputs: Record<string, string> = { ...snapshot.service_inputs };
  if (
    order.service_inputs &&
    typeof order.service_inputs === "object" &&
    !Array.isArray(order.service_inputs)
  ) {
    for (const [k, v] of Object.entries(order.service_inputs)) {
      if (typeof v === "string" && v.trim()) {
        serviceInputs[k] = v.trim();
      }
    }
  }
  const serviceInputEntries = Object.entries(serviceInputs);

  const discountAmount = Math.max(
    0,
    order.discount_amount ?? snapshot.discount_amount ?? 0
  );
  const couponCode = order.coupon_code ?? snapshot.coupon_code ?? null;
  const batchCode = order.batch_code ?? snapshot.batch_code ?? null;
  const subtotalAmount =
    order.subtotal_amount ??
    snapshot.subtotal_amount ??
    order.total_amount + discountAmount;
  const completedDownloadUrl = isCompleted ? snapshot.download_url : null;
  const isExternalCompletedDownload = Boolean(
    completedDownloadUrl &&
      (completedDownloadUrl.startsWith("https://") ||
        completedDownloadUrl.startsWith("http://"))
  );
  const ticketHref = `/tickets?orderId=${encodeURIComponent(order.id)}&orderCode=${encodeURIComponent(order.order_code)}`;
  const customerNote = order.customer_note?.trim() ?? "";
  const adminDeliveryNote = isCompleted
    ? (order.admin_delivery_note?.trim() ?? "")
    : "";
  const parsedDeliveryNote = parseStructuredDeliveryPayload(adminDeliveryNote);

  useEffect(() => {
    const offset =
      typeof serverNowMs === "number" && Number.isFinite(serverNowMs)
        ? serverNowMs - Date.now()
        : 0;
    const syncTimer = window.setTimeout(() => {
      setClientNowMs(Date.now() + offset);
    }, 0);
    return () => {
      window.clearTimeout(syncTimer);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, [serverNowMs]);

  // Auto-poll pending/in-progress order status every 20s while tab is visible (max 15m) + refresh on return
  useEffect(() => {
    if (!isDeferredOrder) return;
    let pollCount = 0;
    let lastRefreshAt = Date.now();
    const intervalId = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      pollCount += 1;
      if (pollCount > 45) {
        setPollingPaused(true);
        window.clearInterval(intervalId);
        return;
      }
      lastRefreshAt = Date.now();
      router.refresh();
    }, 20_000);

    const handleResumeRefresh = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastRefreshAt < 8_000) return;
      lastRefreshAt = Date.now();
      router.refresh();
    };
    window.addEventListener("focus", handleResumeRefresh);
    document.addEventListener("visibilitychange", handleResumeRefresh);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", handleResumeRefresh);
      document.removeEventListener("visibilitychange", handleResumeRefresh);
    };
  }, [isDeferredOrder, router]);

  const effectiveNowMs =
    clientNowMs ?? (typeof serverNowMs === "number" ? serverNowMs : 0);
  const orderCreatedMs = Date.parse(order.created_at);
  const editWindowRemainingMs =
    effectiveNowMs > 0 && Number.isFinite(orderCreatedMs)
      ? Math.max(
          0,
          orderCreatedMs + ORDER_SERVICE_INPUT_EDIT_WINDOW_MS - effectiveNowMs
        )
      : 0;
  const editWindowRemainingMins = Math.max(
    1,
    Math.ceil(editWindowRemainingMs / 60_000)
  );
  const canEditServiceInputs =
    isPendingApproval &&
    serviceInputEntries.length > 0 &&
    editWindowRemainingMs > 0;

  const openEditServiceInputs = () => {
    setDraftServiceInputs({ ...serviceInputs });
    setServiceEditFeedback(null);
    setIsEditingServiceInputs(true);
  };

  const handleSaveServiceInputs = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setServiceEditFeedback(null);

    for (const [label] of serviceInputEntries) {
      const val = draftServiceInputs[label] ?? "";
      const check = validateServiceFieldValue(
        { id: label, label, required: true },
        val
      );
      if (!check.valid) {
        setServiceEditFeedback({
          ok: false,
          text: check.error ?? "Thông tin không hợp lệ.",
          ...(check.suggestedValue
            ? { suggested: { key: label, value: check.suggestedValue } }
            : {}),
        });
        return;
      }
    }

    startSaveServiceInputsTransition(async () => {
      const res = await updatePendingOrderServiceInputsAction({
        orderId: order.id,
        serviceInputs: draftServiceInputs,
      });
      setServiceEditFeedback({
        ok: res.ok,
        text: res.message,
      });
      if (res.ok) {
        setIsEditingServiceInputs(false);
        dispatchToast({
          title: "Đã cập nhật thông tin đơn hàng",
          description: res.message,
          tone: "success",
        });
        router.refresh();
      }
    });
  };

  const handleOverdueChange = useCallback((overdue: boolean) => {
    setIsSlaOverdue(overdue);
  }, []);

  function handleCancelOverdueSla() {
    if (!isSlaOverdue || !isPendingApproval || isCancellingSla) return;
    setSlaActionError(null);
    setSlaActionSuccess(null);
    startCancelSlaTransition(async () => {
      const res = await cancelOverdueServiceOrderAction(order.id);
      if (!res.ok) {
        setSlaActionError(res.message);
        return;
      }
      setSlaActionSuccess(res.message);
      router.refresh();
    });
  }

  function handleResetHwid(keyId: string) {
    if (isResettingHwid) return;
    setHwidFeedback(null);
    setResettingKeyId(keyId);
    startResetHwidTransition(async () => {
      try {
        const res = await resetOrderKeyHwidAction({
          orderId: order.id,
          keyId,
          orderCode: order.order_code,
        });
        setHwidFeedback({
          keyId,
          ok: res.ok,
          message: res.message,
        });
        if (res.ok) {
          setHwidOverrides((prev) => ({
            ...prev,
            [keyId]: {
              bound: false,
              resetCount: res.resetCount,
              nextResetAt: res.nextResetAvailableAt ?? null,
            },
          }));
          setClientNowMs(Date.now());
          dispatchToast({
            title: "Đã gỡ khóa thiết bị (HWID)",
            description:
              "Bạn có thể đăng nhập trên thiết bị mới ngay bây giờ.",
            tone: "success",
          });
          router.refresh();
        }
      } finally {
        setResettingKeyId(null);
      }
    });
  }

  async function copyText(text: string, targetId: string) {
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(targetId);
      dispatchToast({
        title: "Đã sao chép vào khay nhớ tạm!",
        tone: "success",
        durationMs: 2200,
      });
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopiedId(null);
      }, 2000);
    } catch {
      setCopyError(
        "Trình duyệt không cho phép sao chép tự động. Vui lòng chọn mã key và sao chép thủ công."
      );
    }
  }

  function handleDownloadKeysTxt() {
    if (
      activeSoldKeys.length === 0 &&
      !completedDownloadUrl &&
      !adminDeliveryNote
    ) {
      return;
    }
    const deliveryLines: string[] = [];
    if (parsedDeliveryNote.text) {
      deliveryLines.push(parsedDeliveryNote.text);
    }
    parsedDeliveryNote.images.forEach((imgUrl, idx) => {
      deliveryLines.push(`Ảnh ${idx + 1}: ${imgUrl}`);
    });
    parsedDeliveryNote.files.forEach((fileItem) => {
      deliveryLines.push(`Tệp (${fileItem.name}): ${fileItem.url}`);
    });

    const lines = [
      `HÓA ĐƠN ĐIỆN TỬ: ${order.order_code}`,
      ...(batchCode ? [`Lô giỏ hàng: ${batchCode}`] : []),
      `Sản phẩm: ${snapshot.name}${snapshot.variant_label ? ` (${snapshot.variant_label})` : ""}`,
      `Đơn giá × Số lượng: ${order.unit_price.toLocaleString("vi-VN")} ₫ × ${order.quantity}`,
      ...(discountAmount > 0
        ? [
            `Mã giảm giá (${couponCode || "Voucher"}): -${discountAmount.toLocaleString("vi-VN")} ₫`,
          ]
        : []),
      `Tổng thanh toán: ${order.total_amount.toLocaleString("vi-VN")} ₫`,
      `Trạng thái: ${ORDER_STATUS_LABELS[order.status]}`,
      `Ngày mua (GMT+7): ${formatVnDateTime(order.created_at)}`,
      `Khách hàng: ${buyerEmail}`,
      ...(serviceInputEntries.length > 0
        ? [
            "",
            "--- THÔNG TIN DỊCH VỤ ĐÃ GỬI ---",
            ...serviceInputEntries.map(([label, val]) => `- ${label}: ${val}`),
          ]
        : []),
      ...(customerNote
        ? ["", "--- GHI CHÚ ĐƠN HÀNG ---", customerNote]
        : []),
      ...(completedDownloadUrl
        ? ["", "--- LINK TẢI / TRUY CẬP SẢN PHẨM ---", completedDownloadUrl]
        : []),
      ...(deliveryLines.length > 0
        ? ["", "--- NỘI DUNG BÀN GIAO ---", ...deliveryLines]
        : []),
      ...(activeSoldKeys.length > 0
        ? [
            "",
            "--- DANH SÁCH MÃ / TÀI KHOẢN ---",
            ...activeSoldKeys.map((k, idx) => {
              const single = classifySingleDeliveredItem(k.key_value);
              return single.kind === "file"
                ? `${idx + 1}. [Tệp: ${single.fileName}] ${single.value}`
                : `${idx + 1}. ${single.value}`;
            }),
          ]
        : []),
    ];

    const blob = new Blob([lines.join("\n")], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${sanitizeDownloadFileName(order.order_code)}-keys.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function toggleServiceFieldSecret(fieldKey: string) {
    setRevealedServiceFields((prev) => {
      const next = new Set(prev);
      if (next.has(fieldKey)) {
        next.delete(fieldKey);
      } else {
        next.add(fieldKey);
      }
      return next;
    });
  }

  function handleDownloadInvoiceFile() {
    const serviceHtml =
      serviceInputEntries.length > 0
        ? `<h2>Thông tin yêu cầu dịch vụ đã cung cấp</h2><table><tbody>${serviceInputEntries
            .map(([label, val], sIdx) => {
              const svcKey = `svc-${sIdx}`;
              const isMasked =
                isSensitiveServiceField(label, label) &&
                maskKeys &&
                !revealedServiceFields.has(svcKey);
              const renderedVal = isMasked ? "••••••••" : val;
              return `<tr><th scope="row">${escapeInvoiceHtml(label)}</th><td><code>${escapeInvoiceHtml(renderedVal)}</code></td></tr>`;
            })
            .join("")}</tbody></table>`
        : "";

    const customerNoteHtml = customerNote
      ? `<h2>Ghi chú khách hàng</h2><div class="note">${escapeInvoiceHtml(customerNote)}</div>`
      : "";

    const refundHtml = isRefunded
      ? `<h2>Thông tin hoàn tiền</h2><div class="note"><strong>Thời điểm hoàn tiền:</strong> ${escapeInvoiceHtml(formatVnDateTime(order.refunded_at))}<br/><strong>Lý do:</strong> ${escapeInvoiceHtml(order.refund_reason || "Hoàn tiền theo yêu cầu hỗ trợ.")}</div>`
      : "";

    const deliveryBlocks: string[] = [];
    if (isCompleted && completedDownloadUrl) {
      deliveryBlocks.push(
        `<p><strong>Link tải / truy cập:</strong> <code>${escapeInvoiceHtml(completedDownloadUrl)}</code></p>`
      );
    }
    if (isCompleted && parsedDeliveryNote.text) {
      deliveryBlocks.push(
        `<div class="note">${escapeInvoiceHtml(parsedDeliveryNote.text)}</div>`
      );
    }
    if (isCompleted && parsedDeliveryNote.images.length > 0) {
      deliveryBlocks.push(
        `<p><strong>Hình ảnh bàn giao (${parsedDeliveryNote.images.length}):</strong></p><ul>${parsedDeliveryNote.images
          .map(
            (imgUrl, idx) =>
              `<li>Ảnh #${idx + 1}: <code>${escapeInvoiceHtml(imgUrl)}</code></li>`
          )
          .join("")}</ul>`
      );
    }
    if (isCompleted && parsedDeliveryNote.files.length > 0) {
      deliveryBlocks.push(
        `<p><strong>Tệp đính kèm (${parsedDeliveryNote.files.length}):</strong></p><ul>${parsedDeliveryNote.files
          .map(
            (f) =>
              `<li><strong>${escapeInvoiceHtml(f.name)}:</strong> <code>${escapeInvoiceHtml(f.url)}</code></li>`
          )
          .join("")}</ul>`
      );
    }
    const deliveryNoteHtml =
      deliveryBlocks.length > 0
        ? `<h2>Nội dung bàn giao chi tiết</h2>${deliveryBlocks.join("")}`
        : "";
    const keysHtml =
      isCompleted && activeSoldKeys.length > 0
        ? `<h2>Danh sách Key / Tài nguyên đã bàn giao</h2><ul>${activeSoldKeys
            .map((k, idx) => {
              const single = classifySingleDeliveredItem(k.key_value);
              const val =
                single.kind === "file"
                  ? `${single.fileName}: ${single.value}`
                  : single.value;
              return `<li><strong>#${idx + 1}:</strong> <code>${escapeInvoiceHtml(val)}</code></li>`;
            })
            .join("")}</ul>`
        : "";

    const html = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src https: data:;" />
<meta name="referrer" content="no-referrer" />
<title>Hóa đơn ${escapeInvoiceHtml(order.order_code)} - Shop ZeroxHL</title>
<style>
  body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; color: #0f172a; margin: 32px; line-height: 1.5; }
  .box { max-width: 720px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 12px; padding: 24px; }
  h1 { margin: 0 0 8px; font-size: 20px; }
  h2 { margin: 20px 0 8px; font-size: 16px; }
  .meta { color: #475569; font-size: 13px; margin-bottom: 16px; }
  .note { white-space: pre-wrap; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; margin: 8px 0; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 14px; }
  th, td { border-bottom: 1px solid #e2e8f0; padding: 8px 4px; text-align: left; }
  code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; font-family: ui-monospace, monospace; word-break: break-all; }
</style>
</head>
<body>
  <div class="box">
    <h1>HÓA ĐƠN ĐIỆN TỬ SHOP ZEROXHL</h1>
    <p class="meta">Mã đơn: <strong>${escapeInvoiceHtml(order.order_code)}</strong>${batchCode ? ` · Mã lô: <strong>${escapeInvoiceHtml(batchCode)}</strong>` : ""} · Trạng thái: <strong>${escapeInvoiceHtml(ORDER_STATUS_LABELS[order.status])}</strong><br/>Ngày mua (GMT+7): ${escapeInvoiceHtml(formatVnDateTime(order.created_at))} · Khách hàng: ${escapeInvoiceHtml(buyerEmail)}</p>
    <table>
      <tbody>
        <tr><th scope="row">Sản phẩm</th><td>${escapeInvoiceHtml(snapshot.name)}${snapshot.variant_label ? ` (${escapeInvoiceHtml(snapshot.variant_label)})` : ""}</td></tr>
        <tr><th scope="row">Đơn giá × Số lượng</th><td>${order.unit_price.toLocaleString("vi-VN")} ₫ × ${order.quantity}</td></tr>
        ${discountAmount > 0 ? `<tr><th scope="row">Mã giảm giá${couponCode ? ` (${escapeInvoiceHtml(couponCode)})` : ""}</th><td>-${discountAmount.toLocaleString("vi-VN")} ₫</td></tr>` : ""}
        <tr><th scope="row">Tổng thanh toán</th><td><strong>${order.total_amount.toLocaleString("vi-VN")} ₫</strong></td></tr>
      </tbody>
    </table>
    ${serviceHtml}
    ${customerNoteHtml}
    ${refundHtml}
    ${deliveryNoteHtml}
    ${keysHtml}
    <p class="meta">Tài liệu hóa đơn được tải trực tiếp từ tài khoản khách hàng trên Shop ZeroxHL.</p>
  </div>
</body>
</html>`;

    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Hoa-don-${sanitizeDownloadFileName(order.order_code)}.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function handleAppendActivationChip(chip: string) {
    setReviewComment((prev) => {
      const trimmed = prev.trim();
      if (trimmed.includes(chip)) return prev;
      return trimmed ? `${trimmed}. ${chip}` : `${chip}. `;
    });
  }

  function handleSubmitOrderReview(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!resolvedProductSlug || isSubmittingReview) return;
    setReviewError(null);
    setReviewSuccess(null);

    startReviewTransition(async () => {
      const res = await submitReviewAction({
        productId: order.product_id,
        productSlug: resolvedProductSlug,
        orderId: order.id,
        orderCode: order.order_code,
        rating: reviewRating,
        comment: reviewComment,
      });

      if (!res.ok) {
        setReviewError(res.error);
        return;
      }

      setSubmittedReview({
        id: res.review?.id ?? `local-${order.id}`,
        rating: reviewRating,
        comment: reviewComment.trim(),
        is_visible: true,
        created_at: res.review?.created_at ?? new Date().toISOString(),
      });
      setReviewSuccess(res.message);
      setReviewComment("");
      router.refresh();
    });
  }

  const isBoostingOrder =
    snapshot.game_service_type === "boosting" ||
    (snapshot.product_mode === "service" && serviceInputEntries.length > 0);

  const trackingSteps = [
    {
      label: "1. Đã thanh toán ví",
      state: "done" as const,
      hint: formatVnDateTime(order.created_at),
    },
    {
      label: isBoostingOrder ? "2. Thợ đang cày" : "2. Đang xử lý",
      state:
        isCompleted || isRefunded
          ? ("done" as const)
          : isInProgress
            ? ("active" as const)
            : ("waiting" as const),
      hint: isCompleted
        ? "Đã hoàn tất thực hiện"
        : isRefunded
          ? "Đã đóng xử lý"
          : isInProgress
            ? isBoostingOrder
              ? "Đang cày — không đăng nhập game"
              : "Shop đang thực hiện đơn"
            : "Đang chờ Shop tiếp nhận",
    },
    {
      label: isRefunded
        ? "3. Đã hoàn tiền"
        : activeSoldKeys.length > 0
          ? "3. Đã giao key"
          : isBoostingOrder
            ? "3. Xong & Ảnh bàn giao"
            : "3. Đã bàn giao",
      state: isCompleted
        ? ("done" as const)
        : isRefunded
          ? ("refunded" as const)
          : ("pending" as const),
      hint: isCompleted
        ? activeSoldKeys.length > 0
          ? `Đã bàn giao ${activeSoldKeys.length} mục`
          : isBoostingOrder
            ? "Kiểm tra ảnh & đổi mật khẩu ngay"
            : "Đã hoàn tất bàn giao"
        : isRefunded
          ? "Số dư đã hoàn lại về ví"
          : "Chờ hoàn tất bàn giao",
    },
  ];

  return (
    <div className="space-y-3 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 print:hidden">
        <Link
          href="/orders"
          className="inline-flex min-h-8.5 items-center gap-1.5 rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-medium text-slate-800 transition hover:border-slate-200 hover:text-slate-900 sm:min-h-10 sm:gap-2 sm:px-3.5 sm:py-2"
        >
          <ArrowLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
          <span>Quay lại đơn hàng</span>
        </Link>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <Link
            href="/store"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-[#1447E6] transition hover:bg-blue-100/70 dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-blue-300"
          >
            <span>Đặt thêm gói</span>
          </Link>
          <button
            type="button"
            onClick={handleDownloadInvoiceFile}
            className="hidden min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-medium text-slate-800 transition hover:border-[var(--accent-primary)]/50 hover:text-slate-900 sm:inline-flex"
          >
            <FileText className="h-3.5 w-3.5 text-[var(--accent-text,var(--accent-primary))]" aria-hidden="true" />
            <span>Tải hóa đơn (.HTML)</span>
          </button>
          {isCompleted &&
            (activeSoldKeys.length > 0 || Boolean(completedDownloadUrl)) &&
            !keysError && (
              <button
                type="button"
                onClick={handleDownloadKeysTxt}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-medium text-slate-800 transition hover:border-[var(--accent-primary)]/50 hover:text-slate-900"
              >
                <Download className="h-3.5 w-3.5 text-[var(--accent-text,var(--accent-primary))]" aria-hidden="true" />
                <span>Tải file .TXT</span>
              </button>
            )}
          {isCompleted && completedDownloadUrl && (
            isExternalCompletedDownload ? (
              <a
                href={completedDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-sky-200 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-sky-700 transition hover:bg-cyan-500/25"
              >
                <Download className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
                <span>Tải tệp</span>
              </a>
            ) : (
              <Link
                href={completedDownloadUrl}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-sky-200 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-sky-700 transition hover:bg-cyan-500/25"
              >
                <Download className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
                <span>Tải tệp</span>
              </Link>
            )
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="hidden min-h-9 items-center gap-1.5 rounded-xl bg-[var(--accent-solid,var(--accent-primary))] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 sm:inline-flex"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>In hóa đơn</span>
          </button>
        </div>
      </div>

      <article className="space-y-4 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-3.5 text-[var(--text-primary)] print:rounded-none print:border-slate-300 print:bg-white print:p-6 print:text-slate-950 print:shadow-none sm:space-y-6 sm:p-8">
        {/* Invoice Header */}
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3.5 sm:gap-4 sm:pb-6 print:border-slate-300">
          <div className="space-y-1 sm:space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text,var(--accent-primary))] sm:gap-2 sm:text-xs print:text-slate-700">
              <ShieldCheck className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              <span>Hóa đơn điện tử Shop ZeroxHL</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-lg font-bold tracking-tight sm:text-2xl">
                {order.order_code}
              </h1>
              <button
                type="button"
                onClick={() => void copyText(order.order_code, "order-code")}
                aria-label="Sao chép mã đơn hàng"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-[var(--bg-primary)] text-slate-600 transition hover:border-slate-200 hover:text-slate-900 print:hidden"
              >
                {copiedId === "order-code" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
            <p className="text-xs text-slate-500 print:text-slate-600">
              Ngày mua (GMT+7): {formatVnDateTime(order.created_at)}
            </p>
          </div>

          <div className="flex flex-col items-start gap-2 sm:items-end">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold print:border-slate-400 print:bg-slate-100 print:text-slate-950 ${getOrderStatusBadgeClass(order.status)}`}
            >
              {renderOrderStatusIcon(order.status)}
              <span>{ORDER_STATUS_LABELS[order.status]}</span>
            </span>
            <p className="max-w-full break-all text-xs text-slate-500 print:text-slate-600">
              Khách hàng:{" "}
              <span className="font-medium text-slate-800 print:text-slate-950">
                {buyerEmail}
              </span>
            </p>
          </div>
        </header>

        {/* Order Progress Tracker */}
        <section
          data-testid="order-tracking-stepper"
          aria-label="Theo dõi trạng thái đơn hàng"
          className="flex flex-wrap gap-1.5 sm:grid sm:grid-cols-3 sm:gap-2.5 print:hidden"
        >
          {trackingSteps.map((step) => {
            const cardClass =
              step.state === "done"
                ? "border-emerald-200 bg-emerald-500/10 text-emerald-700"
                : step.state === "active"
                  ? "border-sky-200 bg-cyan-500/10 text-sky-700"
                  : step.state === "waiting"
                    ? "border-amber-200 bg-amber-500/10 text-amber-800"
                    : step.state === "refunded"
                      ? "border-blue-200 bg-blue-50 text-[#1447E6]"
                      : "border-slate-200 bg-[var(--bg-primary)]/60 text-slate-500";
            return (
              <div
                key={step.label}
                className={`min-w-0 flex-1 basis-[calc(50%-0.25rem)] rounded-xl border px-2.5 py-2 sm:basis-auto sm:px-3.5 sm:py-2.5 ${cardClass}`}
              >
                <p className="text-[11px] font-bold leading-snug sm:text-xs">{step.label}</p>
                <p className="mt-0.5 hidden text-[11px] opacity-85 sm:block">{step.hint}</p>
              </div>
            );
          })}
        </section>

        {/* Product & Payment Summary */}
        <section aria-labelledby="invoice-summary-heading" className="space-y-2 sm:space-y-2.5">
          <h2
            id="invoice-summary-heading"
            className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 sm:text-xs print:text-slate-700"
          >
            Thông tin đơn hàng
          </h2>
          <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3 print:border-slate-300 print:bg-white sm:grid-cols-4 sm:gap-3 sm:p-4">
            <div className="col-span-2">
              <p className="text-[11px] text-slate-500 print:text-slate-600">
                Sản phẩm
              </p>
              {resolvedProductSlug ? (
                <Link
                  href={`/store/${encodeURIComponent(resolvedProductSlug)}`}
                  className="mt-1 inline-block text-sm font-semibold text-[var(--text-primary)] hover:text-[var(--accent-primary)] hover:underline"
                >
                  {snapshot.name}
                </Link>
              ) : (
                <p className="mt-1 text-sm font-semibold">{snapshot.name}</p>
              )}
              {(snapshot.account_code ||
                snapshot.variant_label ||
                snapshot.version_label ||
                snapshot.warranty_label ||
                order.is_preorder ||
                batchCode) && (
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
                  {snapshot.account_code && (
                    <span className="rounded bg-[#0F172A] px-2 py-0.5 font-mono font-bold text-white dark:bg-[#1E293B] print:border print:border-slate-400 print:bg-slate-100 print:text-slate-900">
                      #MS: {snapshot.account_code}
                    </span>
                  )}
                  {snapshot.variant_label && (
                    <span className="rounded border border-slate-200 bg-[var(--bg-secondary)] px-2 py-0.5 text-slate-800 print:border-slate-300 print:bg-slate-100 print:text-slate-800">
                      Gói: {snapshot.variant_label}
                    </span>
                  )}
                  {snapshot.version_label && (
                    <span className="rounded border border-sky-200 bg-cyan-500/10 px-2 py-0.5 font-mono text-sky-700 print:border-slate-300 print:bg-slate-100 print:text-slate-800">
                      {snapshot.version_label}
                    </span>
                  )}
                  {snapshot.warranty_label && (
                    <span className="rounded border border-emerald-200 bg-emerald-500/10 px-2 py-0.5 text-emerald-700 print:border-slate-300 print:bg-slate-100 print:text-slate-800">
                      {snapshot.warranty_label}
                    </span>
                  )}
                  {order.is_preorder && (
                    <span className="rounded border border-amber-200 bg-amber-500/15 px-2 py-0.5 text-amber-800">
                      Đặt trước (Pre-order)
                    </span>
                  )}
                  {batchCode && (
                    <span className="rounded border border-slate-200 bg-[var(--bg-secondary)] px-2 py-0.5 font-mono text-[var(--accent-text,var(--accent-primary))]">
                      Lô: {batchCode}
                    </span>
                  )}
                </div>
              )}
            </div>
            <div>
              <p className="text-[11px] text-slate-500 print:text-slate-600">
                Đơn giá × Số lượng
              </p>
              <p className="mt-1 font-mono text-sm font-medium tabular-nums">
                {order.unit_price.toLocaleString("vi-VN")} ₫ × {order.quantity}
              </p>
              {discountAmount > 0 && (
                <p className="mt-1 font-mono text-xs text-emerald-700 print:text-slate-700 tabular-nums">
                  Mã {couponCode || "Voucher"}: -{discountAmount.toLocaleString("vi-VN")} ₫
                </p>
              )}
            </div>
            <div className="sm:text-right">
              <p className="text-[11px] text-slate-500 print:text-slate-600">
                Tổng thanh toán
              </p>
              {discountAmount > 0 && subtotalAmount > order.total_amount && (
                <p className="mt-0.5 font-mono text-xs text-slate-500 line-through tabular-nums print:text-slate-500">
                  {subtotalAmount.toLocaleString("vi-VN")} ₫
                </p>
              )}
              <p className="mt-1 font-mono text-base font-bold text-[var(--accent-text,var(--accent-primary))] tabular-nums print:text-slate-950">
                {order.total_amount.toLocaleString("vi-VN")} ₫
              </p>
            </div>
          </div>
        </section>

        {serviceInputEntries.length > 0 && (
          <section className="space-y-2.5 rounded-xl border border-sky-200 bg-cyan-500/5 p-4 text-xs print:border-slate-300 print:bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="inline-flex items-center gap-1.5 font-bold text-sky-700 print:text-slate-900">
                <Wrench className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                <span>Thông tin yêu cầu dịch vụ đã cung cấp</span>
              </p>
              {canEditServiceInputs && !isEditingServiceInputs && (
                <button
                  type="button"
                  onClick={openEditServiceInputs}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-sky-200 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-sky-700 transition hover:bg-cyan-500/25 print:hidden"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sửa thông tin (còn {editWindowRemainingMins} phút)</span>
                </button>
              )}
            </div>

            {serviceEditFeedback && !isEditingServiceInputs && (
              <p
                role={serviceEditFeedback.ok ? "status" : "alert"}
                className={`rounded-lg border px-3 py-2 text-xs ${
                  serviceEditFeedback.ok
                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                }`}
              >
                {serviceEditFeedback.text}
              </p>
            )}

            {isEditingServiceInputs ? (
              <form
                onSubmit={handleSaveServiceInputs}
                className="space-y-3 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3.5 print:hidden"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  {serviceInputEntries.map(([label], sIdx) => {
                    const isSensitive = isSensitiveServiceField(label, label);
                    const fieldId = `edit-svc-${sIdx}`;
                    return (
                      <div key={`${label}-${sIdx}`} className="space-y-1">
                        <label
                          htmlFor={fieldId}
                          className="block text-xs font-medium text-slate-800"
                        >
                          {label}
                        </label>
                        {isSensitive ? (
                          <input
                            id={fieldId}
                            type="password"
                            required
                            maxLength={500}
                            disabled={isSavingServiceInputs}
                            value={draftServiceInputs[label] ?? ""}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftServiceInputs((prev) => ({
                                ...prev,
                                [label]: val,
                              }));
                              setServiceEditFeedback(null);
                            }}
                            className="w-full rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 py-2 text-xs text-slate-900 focus:border-[var(--accent-primary)] focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/35"
                          />
                        ) : (
                          <textarea
                            id={fieldId}
                            rows={2}
                            required
                            maxLength={500}
                            disabled={isSavingServiceInputs}
                            value={draftServiceInputs[label] ?? ""}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftServiceInputs((prev) => ({
                                ...prev,
                                [label]: val,
                              }));
                              setServiceEditFeedback(null);
                            }}
                            className="w-full resize-y rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-[var(--accent-primary)] focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/35"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                {serviceEditFeedback && !serviceEditFeedback.ok && (
                  <div role="alert" className="space-y-1 text-xs text-rose-700">
                    <p>{serviceEditFeedback.text}</p>
                    {serviceEditFeedback.suggested && (
                      <button
                        type="button"
                        onClick={() => {
                          const sug = serviceEditFeedback.suggested!;
                          setDraftServiceInputs((prev) => ({
                            ...prev,
                            [sug.key]: sug.value,
                          }));
                          setServiceEditFeedback(null);
                        }}
                        className="inline-flex min-h-8 items-center rounded-md border border-emerald-200 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-700"
                      >
                        Sửa nhanh thành {serviceEditFeedback.suggested.value}
                      </button>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isSavingServiceInputs}
                    onClick={() => {
                      setIsEditingServiceInputs(false);
                      setServiceEditFeedback(null);
                    }}
                    className="min-h-9 rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:border-slate-200"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingServiceInputs}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-1.5 text-xs font-bold text-zinc-950 hover:bg-cyan-400 disabled:opacity-50"
                  >
                    {isSavingServiceInputs
                      ? "Đang lưu..."
                      : "Lưu thông tin mới"}
                  </button>
                </div>
              </form>
            ) : (
              <dl className="grid gap-2 sm:grid-cols-2">
                {serviceInputEntries.map(([label, value], sIdx) => {
                  const isSensitive = isSensitiveServiceField(label, label);
                  const svcKey = `svc-${sIdx}`;
                  const isSvcRevealed =
                    !maskKeys || revealedServiceFields.has(svcKey);
                  const displayValue =
                    isSensitive && !isSvcRevealed ? "••••••••" : value;
                  return (
                    <div
                      key={`${label}-${sIdx}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[var(--bg-primary)] px-3 py-2 print:border-slate-300 print:bg-white"
                    >
                      <div className="min-w-0 flex-1">
                        <dt className="text-xs text-slate-500 print:text-slate-600">
                          {label}
                        </dt>
                        <dd className="mt-0.5 whitespace-pre-wrap break-words font-mono text-[13px] font-semibold text-slate-900 print:text-slate-950">
                          {displayValue}
                        </dd>
                      </div>
                      {isSensitive && (
                        <button
                          type="button"
                          onClick={() => toggleServiceFieldSecret(svcKey)}
                          aria-label={
                            isSvcRevealed ? `Ẩn ${label}` : `Hiện ${label}`
                          }
                          aria-pressed={isSvcRevealed}
                          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-[var(--bg-secondary)] text-slate-600 transition hover:border-slate-200 hover:text-slate-900 print:hidden sm:min-h-9 sm:min-w-9"
                        >
                          {isSvcRevealed ? (
                            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </dl>
            )}
          </section>
        )}

        {isDeferredOrder ? (
          <section
            aria-labelledby="pending-approval-heading"
            className={`space-y-3 rounded-xl border p-4 print:border-slate-400 print:bg-slate-50 print:text-slate-950 ${
              isInProgress
                ? "border-cyan-500/35 bg-cyan-500/10"
                : "border-amber-500/35 bg-amber-500/10"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {isInProgress ? (
                  <Wrench
                    className="h-4 w-4 shrink-0 text-sky-700 print:text-slate-800"
                    aria-hidden="true"
                  />
                ) : (
                  <Clock
                    className="h-4 w-4 shrink-0 text-amber-800 print:text-slate-800"
                    aria-hidden="true"
                  />
                )}
                <h2
                  id="pending-approval-heading"
                  className={`text-sm font-bold print:text-slate-950 ${
                    isInProgress ? "text-sky-700 dark:text-sky-300" : "text-amber-800 dark:text-amber-300"
                  }`}
                >
                  {isInProgress
                    ? "Đơn hàng đang được Shop cày / thực hiện"
                    : order.is_preorder
                      ? "Đơn Đặt trước đang chờ cấp hàng"
                      : "Đơn hàng đang chờ Shop tiếp nhận"}
                </h2>
              </div>
              <div className="flex flex-col items-end gap-1 print:hidden">
                <button
                  type="button"
                  disabled={isRefreshing}
                  onClick={() => {
                    setPollingPaused(false);
                    startRefreshTransition(() => {
                      router.refresh();
                    });
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-primary)]/70 px-3 py-1.5 text-xs font-semibold text-slate-900 transition hover:bg-slate-100/80 disabled:opacity-50 sm:min-h-9"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${isRefreshing ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  <span>
                    {isRefreshing ? "Đang cập nhật..." : "Làm mới trạng thái đơn"}
                  </span>
                </button>
                <span className="text-[11px] text-slate-500">
                  {pollingPaused
                    ? "Đã tạm dừng tự cập nhật sau 15 phút — bấm nút trên để kiểm tra"
                    : "Tự động cập nhật trạng thái mỗi 20 giây"}
                </span>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-slate-800 print:text-slate-800">
              {isInProgress
                ? serviceInputEntries.some(([label]) =>
                    isSensitiveServiceField(label, label)
                  )
                  ? "Đơn cày thuê đang được thực hiện. Vui lòng KHÔNG đăng nhập vào game cho đến khi trạng thái chuyển Hoàn tất và có ảnh bàn giao."
                  : "Đơn hàng đang được xử lý. Kết quả và ảnh bàn giao (nếu có) sẽ hiển thị ngay tại đây khi hoàn tất."
                : "Đơn hàng đã thanh toán và đang chờ shop tiếp nhận xử lý."}
            </p>

            {order.sla_deadline_at && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3.5 py-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-slate-500">
                    Thời gian dự kiến hoàn thành:{" "}
                  </span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatVnDateTime(order.sla_deadline_at)}
                  </span>
                  <SlaCountdownBadge
                    slaDeadlineAt={order.sla_deadline_at}
                    status={order.status}
                    serverNowMs={serverNowMs}
                    onOverdueChange={handleOverdueChange}
                  />
                </div>
                {isSlaOverdue && isPendingApproval && (
                  <button
                    type="button"
                    disabled={isCancellingSla}
                    onClick={handleCancelOverdueSla}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white transition hover:brightness-110 disabled:opacity-50 print:hidden"
                  >
                    {isCancellingSla ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Quá thời gian hẹn — Tự hủy &amp; Hoàn ví 100%</span>
                  </button>
                )}
              </div>
            )}

            {slaActionError && (
              <p role="alert" className="text-xs text-rose-700">
                {slaActionError}
              </p>
            )}
            {slaActionSuccess && (
              <p className="text-xs text-emerald-700">{slaActionSuccess}</p>
            )}

            {customerNote && (
              <div className="rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3 text-xs print:border-slate-300 print:bg-white">
                <p className="font-medium text-slate-500 print:text-slate-600">
                  Ghi chú đơn hàng bạn đã gửi
                </p>
                <p className="mt-1 whitespace-pre-wrap text-slate-800 print:text-slate-950">
                  {customerNote}
                </p>
              </div>
            )}
          </section>
        ) : isRefunded ? (
          <section
            aria-labelledby="refund-info-heading"
            className="space-y-3 rounded-xl border border-blue-200 bg-blue-50 p-4 print:border-slate-400 print:bg-slate-50 print:text-slate-950"
          >
            <div className="flex items-center gap-2">
              <RotateCcw
                className="h-4 w-4 text-[#1447E6] print:text-slate-800"
                aria-hidden="true"
              />
              <h2
                id="refund-info-heading"
                className="text-sm font-bold text-[#1447E6] print:text-slate-950"
              >
                Đơn hàng đã được hoàn tiền vào ví
              </h2>
            </div>

            <dl className="grid gap-3 text-xs sm:grid-cols-2">
              <div>
                <dt className="text-slate-500 print:text-slate-600">
                  Thời điểm hoàn tiền
                </dt>
                <dd className="mt-0.5 font-medium text-slate-900 print:text-slate-950">
                  {formatVnDateTime(order.refunded_at)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 print:text-slate-600">
                  Lý do hoàn tiền
                </dt>
                <dd className="mt-0.5 font-medium text-slate-900 print:text-slate-950">
                  {order.refund_reason || "Hoàn tiền theo yêu cầu hỗ trợ."}
                </dd>
              </div>
            </dl>

            <p className="text-xs text-[#1447E6] opacity-90 print:text-slate-700">
              Vì đơn hàng đã hoàn tiền, danh sách sản phẩm / mã bàn giao và tài nguyên đi kèm không còn hiệu lực và đã được thu hồi.
            </p>
          </section>
        ) : (
          <div className="space-y-5">
            {isCompleted && isBoostingOrder && (
              <div
                data-testid="order-boosting-done-reminder"
                className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-xs leading-relaxed text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-500/10 dark:text-emerald-100 print:hidden"
              >
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <div>
                  <p className="font-bold">Đơn cày thuê đã hoàn tất!</p>
                  <p className="mt-0.5 opacity-90">
                    Vui lòng đăng nhập game kiểm tra kết quả / ảnh bàn giao bên dưới, sau đó <strong>đổi mật khẩu Roblox ngay</strong> để bảo vệ tài khoản của bạn.
                  </p>
                </div>
              </div>
            )}

            {adminDeliveryNote &&
              (Boolean(parsedDeliveryNote.text) ||
                parsedDeliveryNote.images.length > 0 ||
                parsedDeliveryNote.files.length > 0) && (
                <section
                  aria-labelledby="admin-delivery-note-heading"
                  className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-500/10 p-4 print:border-slate-400 print:bg-slate-50 print:text-slate-950"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileText
                        className="h-4 w-4 shrink-0 text-emerald-700 print:text-slate-800"
                        aria-hidden="true"
                      />
                      <h2
                        id="admin-delivery-note-heading"
                        className="text-sm font-bold text-emerald-700 print:text-slate-950"
                      >
                        Nội dung &amp; Tài nguyên bàn giao
                      </h2>
                    </div>
                    {parsedDeliveryNote.text && (
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(parsedDeliveryNote.text, "delivery-note-text")
                        }
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-emerald-200 bg-[var(--bg-primary)] px-3 py-1.5 text-[11px] font-medium text-emerald-700 hover:border-emerald-300 print:hidden"
                      >
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        <span>
                          {copiedId === "delivery-note-text"
                            ? "Đã chép chữ"
                            : "Sao chép nội dung"}
                        </span>
                      </button>
                    )}
                  </div>

                  {parsedDeliveryNote.text && (
                    <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-emerald-900 dark:text-emerald-100 print:text-slate-900">
                      {parsedDeliveryNote.text}
                    </p>
                  )}

                  {parsedDeliveryNote.images.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-sky-700">
                        <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Ảnh bàn giao ({parsedDeliveryNote.images.length}) — bấm để phóng to</span>
                      </p>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                        {parsedDeliveryNote.images.map((imgUrl, idx) => (
                          <button
                            key={`${imgUrl}-${idx}`}
                            type="button"
                            onClick={() =>
                              setLightboxState({
                                images: parsedDeliveryNote.images,
                                index: idx,
                              })
                            }
                            aria-label={`Phóng to ảnh bàn giao ${idx + 1}`}
                            className="group relative aspect-video overflow-hidden rounded-lg border border-slate-200 bg-slate-900/45 text-left"
                          >
                            <Image
                              src={imgUrl}
                              alt={`Ảnh bàn giao ${idx + 1}`}
                              fill
                              unoptimized
                              sizes="(max-width: 640px) 50vw, 240px"
                              referrerPolicy="no-referrer"
                              className="object-cover transition group-hover:scale-105"
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {parsedDeliveryNote.files.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <p className="text-[11px] font-semibold text-emerald-700">
                        Tệp đính kèm ({parsedDeliveryNote.files.length})
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {parsedDeliveryNote.files.map((fileItem, idx) => (
                          <a
                            key={`${fileItem.url}-${idx}`}
                            href={fileItem.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            referrerPolicy="no-referrer"
                            download={fileItem.name}
                            className="inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-xl border border-emerald-200 bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-500/20"
                          >
                            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="break-all">{fileItem.name}</span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              )}

            {!(
              activeSoldKeys.length === 0 &&
              !keysError &&
              !completedDownloadUrl &&
              Boolean(adminDeliveryNote)
            ) && (
            <section
              aria-labelledby="delivered-keys-heading"
              className="space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <KeyRound
                    className="h-4 w-4 text-[var(--accent-text,var(--accent-primary))] print:text-slate-800"
                    aria-hidden="true"
                  />
                  <h2
                    id="delivered-keys-heading"
                    className="text-sm font-bold"
                  >
                    Sản phẩm / Mã bàn giao ({activeSoldKeys.length})
                  </h2>
                </div>

                {activeSoldKeys.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 print:hidden">
                    <button
                      type="button"
                      aria-pressed={!maskKeys}
                      onClick={() => setMaskKeys((prev) => !prev)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-medium text-slate-800 transition hover:border-slate-200 hover:text-slate-900"
                    >
                      {maskKeys ? (
                        <>
                          <Eye
                            className="h-3.5 w-3.5 text-[var(--accent-text,var(--accent-primary))]"
                            aria-hidden="true"
                          />
                          <span>Hiện key</span>
                        </>
                      ) : (
                        <>
                          <EyeOff
                            className="h-3.5 w-3.5 text-slate-500"
                            aria-hidden="true"
                          />
                          <span>Ẩn key</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void copyText(
                          activeSoldKeys.map((item) => item.key_value).join("\n"),
                          "all-keys"
                        )
                      }
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-3 py-1.5 text-xs font-semibold text-slate-900 transition hover:bg-[var(--accent-primary)]/25 active:scale-[0.98]"
                    >
                      <TactileCopyIcon
                        copied={copiedId === "all-keys"}
                        idleIcon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                        copiedIcon={
                          <Check
                            className="h-3.5 w-3.5 text-emerald-400"
                            aria-hidden="true"
                          />
                        }
                      />
                      <span>
                        {copiedId === "all-keys"
                          ? "Đã sao chép tất cả"
                          : "Copy tất cả key"}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              <span role="status" aria-live="polite" className="sr-only">
                {copiedId ? "Đã sao chép mã vào khay nhớ tạm." : ""}
              </span>

              {copyError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-500/10 p-3 text-xs text-amber-800 print:hidden"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{copyError}</span>
                </div>
              )}

              {keysError ? (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-500/10 p-3.5 text-xs text-rose-700 print:border-slate-400 print:bg-white print:text-slate-950"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{keysError}</span>
                </div>
              ) : activeSoldKeys.length === 0 ? (
                <div className="space-y-3">
                  {isCompleted && completedDownloadUrl && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-500/10 p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-emerald-700">
                          Link tải / nội dung bàn giao cố định
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(
                              completedDownloadUrl,
                              "fixed-download-url"
                            )
                          }
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-[var(--bg-primary)] px-2.5 py-1 text-[11px] font-semibold text-emerald-700 transition hover:border-emerald-300 hover:text-slate-900"
                        >
                          <TactileCopyIcon
                            copied={copiedId === "fixed-download-url"}
                            idleIcon={
                              <Copy className="h-3 w-3" aria-hidden="true" />
                            }
                            copiedIcon={
                              <Check
                                className="h-3 w-3 text-emerald-400"
                                aria-hidden="true"
                              />
                            }
                          />
                          <span>
                            {copiedId === "fixed-download-url"
                              ? "Đã copy link"
                              : "Copy link"}
                          </span>
                        </button>
                      </div>
                      <p className="mt-2 break-all font-mono text-[11px] text-slate-800">
                        {completedDownloadUrl}
                      </p>
                    </div>
                  )}
                  <div className="rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-4 text-xs text-slate-500 print:border-slate-300 print:bg-white print:text-slate-700">
                    {adminDeliveryNote
                      ? "Đơn hàng này đã được bàn giao qua nội dung phía trên."
                      : completedDownloadUrl
                        ? "Sản phẩm bàn giao qua link cố định — dùng nút Tải tệp hoặc Copy link ở trên."
                        : "Không có mã / nội dung bàn giao khả dụng cho đơn hàng này."}
                  </div>
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {activeSoldKeys.map((item, idx) => {
                    const single = classifySingleDeliveredItem(item.key_value);
                    const perKeyWarrantyHref = `${ticketHref}&keyId=${encodeURIComponent(item.key_id)}&keyIndex=${idx + 1}&intent=warranty`;

                    if (single.kind === "image") {
                      return (
                        <li
                          key={item.key_id}
                          className="space-y-2.5 rounded-xl border border-sky-200 bg-[var(--bg-primary)] p-3.5 print:border-slate-300 print:bg-white"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-sky-700">
                              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Ảnh bàn giao #{idx + 1}</span>
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxState({
                                    images: [single.value],
                                    index: 0,
                                  })
                                }
                                className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1 text-[11px] text-slate-800 hover:border-sky-200 sm:min-h-9"
                              >
                                <Eye className="h-3 w-3" aria-hidden="true" />
                                <span>Phóng to</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void copyText(single.value, item.key_id)}
                                className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1 text-[11px] text-slate-800 hover:border-[var(--accent-primary)]/50 sm:min-h-9"
                              >
                                {copiedId === item.key_id ? "Đã chép!" : "Copy link"}
                              </button>
                              <Link
                                href={perKeyWarrantyHref}
                                className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-amber-200 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:border-amber-200 sm:min-h-9"
                              >
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                <span>Bảo hành #{idx + 1}</span>
                              </Link>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxState({
                                images: [single.value],
                                index: 0,
                              })
                            }
                            className="block w-full max-w-md overflow-hidden rounded-lg border border-slate-200 bg-slate-900/45 text-left"
                          >
                            <Image
                              src={single.value}
                              alt={`Ảnh bàn giao ${idx + 1}`}
                              width={640}
                              height={360}
                              unoptimized
                              referrerPolicy="no-referrer"
                              className="max-h-64 w-full object-contain"
                            />
                          </button>
                        </li>
                      );
                    }

                    if (single.kind === "file") {
                      return (
                        <li
                          key={item.key_id}
                          className="flex flex-col justify-between gap-3 rounded-xl border border-emerald-200 bg-[var(--bg-primary)] p-3.5 print:border-slate-300 print:bg-white sm:flex-row sm:items-center"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 text-[11px] text-slate-500">
                              <span className="font-mono font-semibold text-emerald-700">
                                Tệp #{idx + 1}
                              </span>
                              {item.sold_at && (
                                <span>· Giao lúc {formatVnDateTime(item.sold_at)}</span>
                              )}
                            </div>
                            <p className="break-all font-mono text-sm font-semibold text-emerald-700 print:text-slate-950">
                              {single.fileName}
                            </p>
                          </div>
                          <div className="flex flex-wrap shrink-0 items-center gap-2 print:hidden">
                            <a
                              href={single.value}
                              target="_blank"
                              rel="noopener noreferrer"
                              referrerPolicy="no-referrer"
                              download={single.fileName}
                              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/25 sm:min-h-10"
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Tải tệp</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => void copyText(single.value, item.key_id)}
                              className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs text-slate-800 hover:border-slate-200 sm:min-h-10"
                            >
                              {copiedId === item.key_id ? "Đã chép!" : "Copy link"}
                            </button>
                            <Link
                              href={perKeyWarrantyHref}
                              className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-amber-200 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:border-amber-200 sm:min-h-10"
                            >
                              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Bảo hành #{idx + 1}</span>
                            </Link>
                          </div>
                        </li>
                      );
                    }

                    const override = hwidOverrides[item.key_id];
                    const isHwidBound = override
                      ? override.bound
                      : Boolean(item.hwid_bound);
                    const hwidResetCount =
                      override?.resetCount ?? item.hwid_reset_count ?? 0;
                    const hwidNextResetAt =
                      override !== undefined
                        ? override.nextResetAt
                        : (item.hwid_next_reset_at ?? null);
                    const nextResetMs = hwidNextResetAt
                      ? Date.parse(hwidNextResetAt)
                      : Number.NaN;
                    const isHwidCooldownActive =
                      Number.isFinite(nextResetMs) &&
                      clientNowMs !== null &&
                      nextResetMs > clientNowMs;
                    const showHwidTelemetry =
                      hwidLockEnabled ||
                      item.hwid_bound !== undefined ||
                      hwidResetCount > 0 ||
                      Boolean(hwidNextResetAt);

                    const structured = parseStructuredCredential(item.key_value);
                    if (structured.isStructured) {
                      return (
                        <li
                          key={item.key_id}
                          className="space-y-2.5 rounded-xl border border-emerald-200 bg-[var(--bg-primary)] p-3.5 print:border-slate-300 print:bg-white"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 print:text-slate-600">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono font-semibold text-emerald-700 print:text-slate-900">
                                  Tài khoản / Gói #{idx + 1}
                                </span>
                                {item.sold_at && (
                                  <span>
                                    · Giao lúc {formatVnDateTime(item.sold_at)}
                                  </span>
                                )}
                                {showHwidTelemetry && (
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold print:hidden ${
                                      isHwidBound
                                        ? "border-cyan-500/35 bg-cyan-500/12 text-sky-700 dark:text-sky-300"
                                        : "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                                    }`}
                                  >
                                    {isHwidBound
                                      ? "Đã khóa 1 thiết bị (HWID)"
                                      : "Chưa khóa máy · Sẵn sàng kích hoạt"}
                                  </span>
                                )}
                              </div>
                              {showHwidTelemetry && (
                                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 tabular-nums print:hidden">
                                  {isHwidCooldownActive && hwidNextResetAt ? (
                                    <span className="inline-flex items-center gap-1 text-amber-800">
                                      <Clock
                                        className="h-3 w-3 shrink-0 text-amber-400"
                                        aria-hidden="true"
                                      />
                                      <span>
                                        Mở chu kỳ đặt lại HWID tiếp theo lúc{" "}
                                        <strong className="font-mono">
                                          {formatVnDateTime(hwidNextResetAt)}
                                        </strong>
                                      </span>
                                    </span>
                                  ) : (
                                    <span>
                                      Chu kỳ tự gỡ khóa HWID: 1 lần / 7 ngày
                                      {hwidResetCount > 0
                                        ? ` · Đã dùng ${hwidResetCount} lần`
                                        : ""}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                              <button
                                type="button"
                                onClick={() => void copyText(item.key_value, item.key_id)}
                                className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1 text-[11px] font-medium text-slate-800 hover:border-[var(--accent-primary)]/50"
                              >
                                {copiedId === item.key_id ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                                    <span>Đã chép chuỗi</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" aria-hidden="true" />
                                    <span>Copy nguyên dòng</span>
                                  </>
                                )}
                              </button>
                              {hwidLockEnabled && (
                                <button
                                  type="button"
                                  disabled={isResettingHwid || isHwidCooldownActive}
                                  onClick={() => handleResetHwid(item.key_id)}
                                  title={
                                    isHwidCooldownActive && hwidNextResetAt
                                      ? `Mỗi Key được đặt lại HWID 1 lần / 7 ngày. Mở lại lúc ${formatVnDateTime(hwidNextResetAt)}`
                                      : "Đặt lại khóa thiết bị (HWID) khi đổi máy mới (tối đa 1 lần / 7 ngày)"
                                  }
                                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-sky-200 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-700 transition hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {resettingKeyId === item.key_id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                                  )}
                                  <span>
                                    {isHwidCooldownActive
                                      ? "Đang hồi chiêu 7 ngày"
                                      : "Đặt lại HWID"}
                                  </span>
                                </button>
                              )}
                              <Link
                                href={perKeyWarrantyHref}
                                className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-amber-200 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:border-amber-200"
                              >
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                <span>Bảo hành gói #{idx + 1}</span>
                              </Link>
                            </div>
                          </div>

                          <div className="grid gap-2 sm:grid-cols-2">
                            {structured.fields.map((field, fIdx) => {
                              const fieldCopyId = `${item.key_id}-f-${fIdx}`;
                              const displayed =
                                maskKeys && field.isSecret
                                  ? "•".repeat(Math.min(12, field.value.length))
                                  : field.value;
                              return (
                                <div
                                  key={fieldCopyId}
                                  className="space-y-1.5 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 py-2 text-xs print:border-slate-300 print:bg-slate-50"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="min-w-0 flex-1">
                                      <p className="text-[10px] text-slate-500 print:text-slate-600">
                                        {field.label}
                                      </p>
                                      <p className="select-all break-all font-mono font-semibold text-emerald-700 print:text-slate-950">
                                        <span className="print:hidden">{displayed}</span>
                                        <span className="hidden print:inline">{field.value}</span>
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => void copyText(field.value, fieldCopyId)}
                                      aria-label={`Sao chép ${field.label}`}
                                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-[var(--bg-primary)] text-slate-600 hover:text-slate-900 print:hidden"
                                    >
                                      {copiedId === fieldCopyId ? (
                                        <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                                      ) : (
                                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                      )}
                                    </button>
                                  </div>
                                  {field.totpSecret && (
                                    <div className="print:hidden">
                                      <LiveTotpBadge
                                        secret={field.totpSecret}
                                        serverNowMs={serverNowMs}
                                      />
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {hwidFeedback && hwidFeedback.keyId === item.key_id && (
                            <p
                              role={hwidFeedback.ok ? "status" : "alert"}
                              className={`text-xs font-medium print:hidden ${
                                hwidFeedback.ok ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"
                              }`}
                            >
                              {hwidFeedback.message}
                            </p>
                          )}
                        </li>
                      );
                    }

                    return (
                      <li
                        key={item.key_id}
                        className="vault-surface space-y-2.5 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3.5 print:border-slate-300 print:bg-white"
                      >
                        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 print:text-slate-600">
                              <span className="font-mono font-semibold text-slate-800 print:text-slate-900">
                                Key #{idx + 1}
                              </span>
                              {item.sold_at && (
                                <span>
                                  · Giao lúc {formatVnDateTime(item.sold_at)}
                                </span>
                              )}
                              {showHwidTelemetry && (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold print:hidden ${
                                    isHwidBound
                                      ? "border-cyan-500/35 bg-cyan-500/12 text-sky-700 dark:text-sky-300"
                                      : "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                                  }`}
                                >
                                  {isHwidBound
                                    ? "Đã khóa 1 thiết bị (HWID)"
                                    : "Chưa khóa máy · Sẵn sàng kích hoạt"}
                                </span>
                              )}
                            </div>
                            <p className="select-all break-all font-mono text-sm font-semibold text-emerald-700 print:text-slate-950">
                              <span className="print:hidden">
                                {maskKeys
                                  ? maskKeyMiddle(item.key_value)
                                  : item.key_value}
                              </span>
                              <span className="hidden print:inline">
                                {item.key_value}
                              </span>
                            </p>
                            {showHwidTelemetry && (
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 tabular-nums print:hidden">
                                {isHwidCooldownActive && hwidNextResetAt ? (
                                  <span className="inline-flex items-center gap-1 text-amber-800">
                                    <Clock
                                      className="h-3 w-3 shrink-0 text-amber-400"
                                      aria-hidden="true"
                                    />
                                    <span>
                                      Mở chu kỳ đặt lại HWID tiếp theo lúc{" "}
                                      <strong className="font-mono">
                                        {formatVnDateTime(hwidNextResetAt)}
                                      </strong>
                                    </span>
                                  </span>
                                ) : (
                                  <span>
                                    Chu kỳ tự gỡ khóa HWID: 1 lần / 7 ngày
                                    {hwidResetCount > 0
                                      ? ` · Đã dùng ${hwidResetCount} lần`
                                      : ""}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap shrink-0 items-center gap-2 print:hidden">
                            <button
                              type="button"
                              onClick={() => void copyText(item.key_value, item.key_id)}
                              aria-label={`Sao chép key ${idx + 1}`}
                              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-medium text-slate-800 transition hover:border-[var(--accent-primary)]/50 hover:text-slate-900 active:scale-[0.98] sm:min-h-10"
                            >
                              <TactileCopyIcon
                                copied={copiedId === item.key_id}
                                idleIcon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                                copiedIcon={
                                  <Check
                                    className="h-3.5 w-3.5 text-emerald-400"
                                    aria-hidden="true"
                                  />
                                }
                              />
                              <span>
                                {copiedId === item.key_id ? "Đã chép!" : "Sao chép"}
                              </span>
                            </button>

                            {hwidLockEnabled && (
                              <button
                                type="button"
                                disabled={isResettingHwid || isHwidCooldownActive}
                                onClick={() => handleResetHwid(item.key_id)}
                                title={
                                  isHwidCooldownActive && hwidNextResetAt
                                    ? `Mỗi Key được đặt lại HWID 1 lần / 7 ngày. Mở lại lúc ${formatVnDateTime(hwidNextResetAt)}`
                                    : "Đặt lại khóa thiết bị (HWID) khi đổi máy mới (tối đa 1 lần / 7 ngày)"
                                }
                                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-sky-200 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-sky-700 transition hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10"
                              >
                                {resettingKeyId === item.key_id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                                <span>
                                  {isHwidCooldownActive
                                    ? "Đang hồi chiêu 7 ngày"
                                    : "Đặt lại HWID"}
                                </span>
                              </button>
                            )}

                            <Link
                              href={perKeyWarrantyHref}
                              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-800 transition hover:border-amber-200 sm:min-h-10"
                            >
                              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Bảo hành key này</span>
                            </Link>
                          </div>
                        </div>

                        {hwidFeedback && hwidFeedback.keyId === item.key_id && (
                          <p
                            role={hwidFeedback.ok ? "status" : "alert"}
                            className={`text-xs font-medium print:hidden ${
                              hwidFeedback.ok ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"
                            }`}
                          >
                            {hwidFeedback.message}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {isCompleted && activeSoldKeys.length > 0 && (
                <div
                  data-testid="order-acc-security-reminder"
                  className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-500/10 p-3 text-xs leading-relaxed text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-100 print:hidden"
                >
                  <ShieldCheck
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-300"
                    aria-hidden="true"
                  />
                  <p>
                    <strong>Lưu ý bảo mật tài khoản:</strong> Nếu đơn hàng là{" "}
                    <strong>Acc Game (TK | MK)</strong>, hãy đăng nhập kiểm tra ngay rồi{" "}
                    <strong>đổi mật khẩu, gắn Email/SĐT chính chủ và bật 2FA</strong> để bảo vệ tài khoản của bạn.
                  </p>
                </div>
              )}
            </section>
            )}
            {/* Post-Purchase Warranty & Support Action Hub */}
            <section
              data-testid="order-warranty-action-hub"
              aria-labelledby="order-warranty-hub-heading"
              className="vault-surface flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-[var(--bg-primary)]/85 p-3.5 print:hidden sm:flex-row sm:items-center"
            >
              <div className="space-y-0.5">
                <h2
                  id="order-warranty-hub-heading"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800"
                >
                  <ShieldCheck
                    className="h-4 w-4 shrink-0 text-amber-500"
                    aria-hidden="true"
                  />
                  <span>Bảo hành &amp; Hỗ trợ đơn hàng</span>
                </h2>
                <p className="text-[11px] text-slate-600">
                  Cần đổi bảo hành hoặc hỗ trợ đơn{" "}
                  <span className="font-mono font-semibold text-slate-900">
                    {order.order_code}
                  </span>
                  ? Chọn nhanh thao tác bên cạnh.
                </p>
              </div>
              <div className="flex flex-wrap shrink-0 items-center gap-2">
                <Link
                  href={`${ticketHref}&intent=report_issue`}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-500/20"
                >
                  <AlertCircle className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
                  <span>Báo lỗi</span>
                </Link>
                <Link
                  href={
                    activeSoldKeys.length === 1 && activeSoldKeys[0]
                      ? `${ticketHref}&keyId=${encodeURIComponent(activeSoldKeys[0].key_id)}&keyIndex=1&intent=warranty`
                      : `${ticketHref}&intent=warranty`
                  }
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/25"
                >
                  <AlertTriangle
                    className="h-3.5 w-3.5 text-amber-800"
                    aria-hidden="true"
                  />
                  <span>Đổi bảo hành</span>
                </Link>
                <Link
                  href={`${ticketHref}&intent=support`}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-medium text-slate-800 transition hover:text-slate-900"
                >
                  <LifeBuoy
                    className="h-3.5 w-3.5 text-[var(--accent-text,var(--accent-primary))]"
                    aria-hidden="true"
                  />
                  <span>Chat hỗ trợ</span>
                </Link>
              </div>
            </section>
          </div>
        )}

        {isCompleted && resolvedProductSlug && (
          <section
            data-testid="order-post-purchase-review"
            aria-labelledby="order-review-heading"
            className="space-y-4 rounded-xl border border-slate-200 bg-[var(--bg-primary)]/70 p-4 print:hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2
                  id="order-review-heading"
                  className="text-sm font-bold text-slate-900"
                >
                  Đánh giá sau khi nhận đơn
                </h2>
                <p className="text-[11px] text-slate-500">
                  Đánh giá gắn nhãn “Đã mua” giúp khách sau nắm rõ tốc độ cày thuê &amp; chất lượng bàn giao thực tế.
                </p>
              </div>
              <VerifiedBuyerBadge />
            </div>

            {submittedReview ? (
              <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-500/5 p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-0.5" aria-label={`${submittedReview.rating} trên 5 sao`}>
                    {Array.from({ length: 5 }, (_, idx) => (
                      <Star
                        key={idx}
                        className={`h-3.5 w-3.5 ${
                          idx < submittedReview.rating
                            ? "fill-amber-400 text-amber-400"
                            : "text-slate-300 dark:text-slate-600"
                        }`}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                  <span className="rounded-full border border-emerald-200 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    {submittedReview.is_visible
                      ? "Đã hiển thị công khai"
                      : "Đang chờ Admin duyệt hiển thị"}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-slate-800">
                  {submittedReview.comment}
                </p>
                {reviewSuccess && (
                  <p role="status" className="text-xs font-medium text-emerald-700">
                    {reviewSuccess}
                  </p>
                )}
              </div>
            ) : (
              <form onSubmit={handleSubmitOrderReview} className="space-y-3">
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  role="radiogroup"
                  aria-label="Đánh giá sao cho đơn hàng"
                >
                  {[1, 2, 3, 4, 5].map((star, starIdx) => (
                    <button
                      key={star}
                      ref={(el) => {
                        starRadioRefs.current[starIdx] = el;
                      }}
                      type="button"
                      role="radio"
                      tabIndex={reviewRating === star ? 0 : -1}
                      aria-checked={reviewRating === star}
                      aria-label={`${star} sao`}
                      onClick={() => setReviewRating(star)}
                      onKeyDown={(e) => {
                        let nextStar: number | null = null;
                        if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                          nextStar = star >= 5 ? 1 : star + 1;
                        } else if (
                          e.key === "ArrowLeft" ||
                          e.key === "ArrowDown"
                        ) {
                          nextStar = star <= 1 ? 5 : star - 1;
                        } else if (e.key === "Home") {
                          nextStar = 1;
                        } else if (e.key === "End") {
                          nextStar = 5;
                        }
                        if (nextStar !== null) {
                          e.preventDefault();
                          setReviewRating(nextStar);
                          starRadioRefs.current[nextStar - 1]?.focus();
                        }
                      }}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-[var(--bg-secondary)] transition hover:border-[var(--accent-primary)]/50 sm:h-10 sm:w-10"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          star <= reviewRating
                            ? "fill-amber-400 text-amber-400"
                            : "text-slate-300 dark:text-slate-600"
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {ACTIVATION_REVIEW_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => handleAppendActivationChip(chip)}
                      className="min-h-8 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:border-[var(--accent-primary)]/50 hover:text-slate-900"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>

                <div>
                  <label htmlFor="order-review-comment" className="sr-only">
                    Nội dung đánh giá đơn hàng
                  </label>
                  <textarea
                    id="order-review-comment"
                    rows={2}
                    required
                    minLength={5}
                    maxLength={1000}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Ví dụ: Cày nhanh đúng hẹn, có ảnh bàn giao rõ ràng hoặc nhận acc ngay..."
                    className="w-full rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-slate-500"
                  />
                </div>

                {reviewError && (
                  <p role="alert" className="text-xs font-medium text-rose-700">
                    {reviewError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isSubmittingReview}
                  className="inline-flex min-h-10 items-center rounded-xl bg-[var(--accent-solid,var(--accent-primary))] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
                >
                  {isSubmittingReview ? "Đang gửi..." : "Gửi đánh giá đã mua"}
                </button>
              </form>
            )}
          </section>
        )}

        <footer className="space-y-3 border-t border-slate-200 pt-3 text-[11px] text-slate-500 print:border-slate-300 print:text-slate-600">
          <div className="flex flex-wrap items-center gap-2 sm:hidden print:hidden">
            <button
              type="button"
              onClick={handleDownloadInvoiceFile}
              className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-medium text-slate-800"
            >
              <FileText className="h-3.5 w-3.5 text-[var(--accent-text,var(--accent-primary))]" aria-hidden="true" />
              <span>Tải hóa đơn (.HTML)</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid,var(--accent-primary))] px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>In hóa đơn</span>
            </button>
          </div>
          <p>
            Không chia sẻ sản phẩm / mã bàn giao cho bên thứ ba. Khi cần hỗ trợ, vui lòng cung cấp mã đơn{" "}
            <span className="font-mono font-semibold text-slate-800 print:text-slate-950">
              {order.order_code}
            </span>
            .
          </p>
        </footer>
      </article>

      {lightboxState && (
        <DeliveryImageLightbox
          images={lightboxState.images}
          activeIndex={lightboxState.index}
          onClose={() => setLightboxState(null)}
          onSelectIndex={(nextIndex) =>
            setLightboxState((prev) =>
              prev ? { ...prev, index: nextIndex } : null
            )
          }
        />
      )}
    </div>
  );
}

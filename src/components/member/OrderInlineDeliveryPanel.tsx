"use client";

import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileDown,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  RotateCcw,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { resetOrderKeyHwidAction } from "@/app/(member)/orders/[code]/actions";
import { DeliveryImageLightbox } from "@/components/member/DeliveryImageLightbox";
import { LiveTotpBadge } from "@/components/member/LiveTotpBadge";
import { TactileCopyIcon } from "@/components/motion/MotionPrimitives";
import { isSensitiveServiceField } from "@/lib/store/cart";
import type { OrderKeyRow, OrderStatus } from "@/lib/supabase/types";
import { parseStructuredCredential } from "@/lib/utils/credential-format";
import {
  classifySingleDeliveredItem,
  parseStructuredDeliveryPayload,
} from "@/lib/utils/delivery-payload";

export interface OrderDeliveryVaultEntry {
  orderId?: string;
  orderCode: string;
  productName: string;
  variantLabel: string | null;
  quantity: number;
  downloadUrl: string | null;
  adminDeliveryNote: string | null;
  serviceInputs: Array<[string, string]>;
  keys: OrderKeyRow[];
  customerNote?: string | null;
  couponCode?: string | null;
  discountAmount?: number | null;
  batchCode?: string | null;
  refundReason?: string | null;
  status?: OrderStatus;
  hwidLockEnabled?: boolean;
  serverNowMs?: number;
}

const VN_INLINE_DTF = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

function formatVnDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return VN_INLINE_DTF.format(d);
}

function triggerTextDownload(filename: string, content: string) {
  const safeName = filename.replace(/[^A-Za-z0-9._-]/g, "_") || "keys.txt";
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = safeName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function buildOrderTxtContent(entries: OrderDeliveryVaultEntry[]): string {
  const lines: string[] = [
    "KETSTORE — DANH SACH SAN PHAM DA MUA",
    `Xuat luc: ${new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`,
    "============================================================",
    "",
  ];

  for (const entry of entries) {
    const batchSuffix = entry.batchCode ? ` | Lo: ${entry.batchCode}` : "";
    const couponSuffix =
      entry.couponCode && (entry.discountAmount ?? 0) > 0
        ? ` | Ma giam gia: ${entry.couponCode} (-${(entry.discountAmount ?? 0).toLocaleString("vi-VN")} ₫)`
        : "";
    lines.push(
      `Don hang: ${entry.orderCode} | San pham: ${entry.productName}${entry.variantLabel ? ` (${entry.variantLabel})` : ""} | SL: ${entry.quantity}${batchSuffix}${couponSuffix}`
    );
    if (entry.serviceInputs.length > 0) {
      lines.push("  Thong tin dich vu da gui:");
      for (const [label, value] of entry.serviceInputs) {
        lines.push(`    - ${label}: ${value}`);
      }
    }
    if (entry.customerNote && entry.customerNote.trim()) {
      lines.push(`  Ghi chu khach hang: ${entry.customerNote.trim()}`);
    }
    if (entry.downloadUrl) {
      lines.push(`  Link tai / Loader: ${entry.downloadUrl}`);
    }
    if (entry.keys.length > 0) {
      entry.keys.forEach((k, idx) => {
        const single = classifySingleDeliveredItem(k.key_value);
        if (single.kind === "file") {
          lines.push(`  [${idx + 1}] [Tệp: ${single.fileName}] ${single.value}`);
        } else {
          lines.push(`  [${idx + 1}] ${single.value}`);
        }
      });
    }
    if (entry.adminDeliveryNote) {
      const parsedNote = parseStructuredDeliveryPayload(entry.adminDeliveryNote);
      if (parsedNote.text) {
        lines.push(`  Ban giao: ${parsedNote.text}`);
      }
      parsedNote.images.forEach((imgUrl, idx) => {
        lines.push(`  Anh ${idx + 1}: ${imgUrl}`);
      });
      parsedNote.files.forEach((f) => {
        lines.push(`  Tep (${f.name}): ${f.url}`);
      });
    }
    if (entry.status === "refunded" && entry.refundReason) {
      lines.push(`  Ly do hoan tien: ${entry.refundReason}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

export function BulkOrderKeysDownloadButton({
  entries,
}: {
  entries: OrderDeliveryVaultEntry[];
}) {
  const withDeliverables = entries.filter(
    (item) =>
      (item.status === undefined || item.status === "completed") &&
      (item.keys.length > 0 ||
        Boolean(item.adminDeliveryNote) ||
        Boolean(item.downloadUrl))
  );
  if (withDeliverables.length === 0) return null;

  return (
    <button
      type="button"
      onClick={() => {
        const dateTag = new Date().toISOString().slice(0, 10);
        triggerTextDownload(
          `hloi-mods-keys-${dateTag}.txt`,
          buildOrderTxtContent(withDeliverables)
        );
      }}
      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-500/25 active:scale-[0.98]"
    >
      <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
      <span>Tải tất cả key (.TXT)</span>
    </button>
  );
}

export function OrderInlineDeliveryPanel({
  entry,
}: {
  entry: OrderDeliveryVaultEntry;
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [revealedSecrets, setRevealedSecrets] = useState<Set<string>>(
    () => new Set()
  );
  const [lightboxState, setLightboxState] = useState<{
    images: string[];
    index: number;
  } | null>(null);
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
    typeof entry.serverNowMs === "number" && Number.isFinite(entry.serverNowMs)
      ? entry.serverNowMs
      : null
  );
  const [resettingKeyId, setResettingKeyId] = useState<string | null>(null);
  const [isResettingHwid, startResetHwidTransition] = useTransition();

  useEffect(() => {
    const syncTimer = window.setTimeout(() => {
      setClientNowMs(Date.now());
    }, 0);
    return () => {
      window.clearTimeout(syncTimer);
    };
  }, []);

  const isCompleted =
    entry.status === undefined || entry.status === "completed";
  const safeKeys = isCompleted
    ? entry.keys.filter((k) => k.status !== "revoked")
    : [];
  const safeDownloadUrl = isCompleted ? entry.downloadUrl : null;
  const safeDeliveryNote = isCompleted ? entry.adminDeliveryNote : null;

  const hasContent =
    safeKeys.length > 0 ||
    Boolean(safeDownloadUrl) ||
    Boolean(safeDeliveryNote) ||
    entry.serviceInputs.length > 0;

  if (!hasContent) return null;

  async function handleCopy(text: string, id: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  }

  function toggleSecret(secretKey: string) {
    setRevealedSecrets((prev) => {
      const next = new Set(prev);
      if (next.has(secretKey)) {
        next.delete(secretKey);
      } else {
        next.add(secretKey);
      }
      return next;
    });
  }

  function handleResetHwid(keyId: string) {
    if (!entry.orderId || isResettingHwid) return;
    setHwidFeedback(null);
    setResettingKeyId(keyId);
    startResetHwidTransition(async () => {
      try {
        const res = await resetOrderKeyHwidAction({
          orderId: entry.orderId!,
          keyId,
          orderCode: entry.orderCode,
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
        }
      } finally {
        setResettingKeyId(null);
      }
    });
  }

  return (
    <div
      data-testid={`order-inline-keys-${entry.orderCode}`}
      className="space-y-2.5 rounded-xl border border-emerald-200 bg-[var(--bg-primary)]/90 p-3 text-xs"
    >
      <span role="status" aria-live="polite" className="sr-only">
        {copiedId ? "Đã sao chép vào khay nhớ tạm." : ""}
      </span>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
          <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {isCompleted
              ? `Key & Tài nguyên đã giao (${safeKeys.length > 0 ? `${safeKeys.length} mục` : "Thông tin bàn giao"})`
              : "Thông tin dịch vụ đã gửi"}
          </span>
        </span>

        <div className="flex flex-wrap items-center gap-1.5">
          {safeDownloadUrl && (
            <a
              href={safeDownloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-sky-200 bg-cyan-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-sky-700 transition hover:bg-cyan-500/25"
            >
              <Download className="h-3 w-3" aria-hidden="true" />
              <span>Tải Loader</span>
              <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
            </a>
          )}

          {(safeKeys.length > 0 ||
            Boolean(safeDeliveryNote) ||
            Boolean(safeDownloadUrl)) && (
            <button
              type="button"
              onClick={() =>
                triggerTextDownload(
                  `${entry.orderCode.toLowerCase()}-keys.txt`,
                  buildOrderTxtContent([
                    {
                      ...entry,
                      keys: safeKeys,
                      downloadUrl: safeDownloadUrl,
                      adminDeliveryNote: safeDeliveryNote,
                    },
                  ])
                )
              }
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1.5 text-[11px] font-medium text-slate-800 transition hover:border-slate-200"
            >
              <FileDown className="h-3 w-3 text-emerald-700" aria-hidden="true" />
              <span>Tải .TXT</span>
            </button>
          )}
        </div>
      </div>

      {entry.serviceInputs.length > 0 && (
        <div className="rounded-lg border border-sky-200 bg-cyan-500/5 p-2.5">
          <p className="mb-1.5 inline-flex items-center gap-1 font-semibold text-sky-700">
            <Wrench className="h-3 w-3" aria-hidden="true" />
            <span>Thông tin dịch vụ đã gửi</span>
          </p>
          <dl className="grid gap-1.5 sm:grid-cols-2">
            {entry.serviceInputs.map(([label, value], sIdx) => {
              const isSensitive = isSensitiveServiceField(label, label);
              const svcSecretKey = `svc-${entry.orderCode}-${sIdx}`;
              const isSvcRevealed = revealedSecrets.has(svcSecretKey);
              return (
                <div
                  key={`${label}-${sIdx}`}
                  className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1.5"
                >
                  <div className="min-w-0 flex-1">
                    <dt className="text-[10px] text-slate-500">{label}</dt>
                    <dd className="whitespace-pre-wrap break-words font-mono text-[11px] text-slate-900">
                      {isSensitive && !isSvcRevealed ? "••••••••" : value}
                    </dd>
                  </div>
                  {isSensitive && (
                    <button
                      type="button"
                      onClick={() => toggleSecret(svcSecretKey)}
                      aria-label={
                        isSvcRevealed ? `Ẩn ${label}` : `Hiện ${label}`
                      }
                      aria-pressed={isSvcRevealed}
                      className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100/80 hover:text-slate-900"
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
        </div>
      )}

      {safeKeys.length > 0 && (
        <div className="space-y-2">
          {safeKeys.map((item, idx) => {
            const single = classifySingleDeliveredItem(item.key_value);
            const warrantyHref = entry.orderId
              ? `/tickets?orderId=${encodeURIComponent(entry.orderId)}&orderCode=${encodeURIComponent(entry.orderCode)}&keyId=${encodeURIComponent(item.key_id)}&keyIndex=${idx + 1}&intent=warranty`
              : null;

            if (single.kind === "image") {
              return (
                <div
                  key={item.key_id}
                  className="space-y-2 rounded-lg border border-sky-200 bg-[var(--bg-secondary)] p-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-sky-700">
                      <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Ảnh bàn giao #{idx + 1}</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxState({
                            images: [single.value],
                            index: 0,
                          })
                        }
                        className="inline-flex min-h-8 items-center gap-1 rounded-md border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-1 text-[11px] text-slate-800 hover:border-sky-200"
                      >
                        <Eye className="h-3 w-3" aria-hidden="true" />
                        <span>Phóng to</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopy(single.value, item.key_id)}
                        className="inline-flex min-h-8 items-center gap-1 rounded-md border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-1 text-[11px] text-slate-800 hover:border-[var(--accent-primary)]/50"
                      >
                        {copiedId === item.key_id ? "Đã chép link" : "Copy link"}
                      </button>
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
                    className="block max-w-xs overflow-hidden rounded-lg border border-slate-200 bg-slate-900/45 text-left"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={single.value}
                      alt={`Ảnh bàn giao ${idx + 1}`}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="max-h-48 w-full object-contain"
                    />
                  </button>
                </div>
              );
            }

            if (single.kind === "file") {
              return (
                <div
                  key={item.key_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-[var(--bg-secondary)] px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <span className="mr-2 font-mono text-[10px] text-slate-500">
                      #{idx + 1}
                    </span>
                    <span className="break-all font-mono font-semibold text-emerald-700">
                      {single.fileName}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <a
                      href={single.value}
                      target="_blank"
                      rel="noopener noreferrer"
                      referrerPolicy="no-referrer"
                      download={single.fileName}
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-500/25"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      <span>Tải tệp</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopy(single.value, item.key_id)}
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-1 text-[11px] text-slate-800"
                    >
                      {copiedId === item.key_id ? "Đã chép" : "Copy"}
                    </button>
                  </div>
                </div>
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
              Boolean(entry.hwidLockEnabled) ||
              item.hwid_bound !== undefined ||
              hwidResetCount > 0 ||
              Boolean(hwidNextResetAt);

            const parsed = parseStructuredCredential(item.key_value);
            if (!parsed.isStructured) {
              return (
                <div
                  key={item.key_id}
                  className="space-y-1.5 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 py-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10px] text-slate-500">
                          #{idx + 1}
                        </span>
                        <span className="select-all break-all font-mono font-semibold text-emerald-700">
                          {item.key_value}
                        </span>
                        {showHwidTelemetry && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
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
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 tabular-nums">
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
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopy(item.key_value, item.key_id)}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-1.5 text-[11px] font-medium text-slate-800 hover:border-[var(--accent-primary)]/50 active:scale-[0.98]"
                      >
                        <TactileCopyIcon
                          copied={copiedId === item.key_id}
                          idleIcon={<Copy className="h-3 w-3" aria-hidden="true" />}
                          copiedIcon={
                            <Check
                              className="h-3 w-3 text-emerald-400"
                              aria-hidden="true"
                            />
                          }
                        />
                        <span>
                          {copiedId === item.key_id ? "Đã chép" : "Sao chép"}
                        </span>
                      </button>

                      {entry.orderId && entry.hwidLockEnabled && (
                        <button
                          type="button"
                          disabled={isResettingHwid || isHwidCooldownActive}
                          onClick={() => handleResetHwid(item.key_id)}
                          title={
                            isHwidCooldownActive && hwidNextResetAt
                              ? `Mỗi Key được đặt lại HWID 1 lần / 7 ngày. Mở lại lúc ${formatVnDateTime(hwidNextResetAt)}`
                              : "Đặt lại khóa thiết bị (HWID) khi đổi máy mới (tối đa 1 lần / 7 ngày)"
                          }
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-sky-200 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-medium text-sky-700 hover:bg-cyan-500/20 disabled:cursor-not-allowed disabled:opacity-50"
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

                      {warrantyHref && (
                        <Link
                          href={warrantyHref}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-amber-200 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 hover:border-amber-200"
                        >
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          <span>Bảo hành</span>
                        </Link>
                      )}
                    </div>
                  </div>
                  {hwidFeedback && hwidFeedback.keyId === item.key_id && (
                    <p
                      role={hwidFeedback.ok ? "status" : "alert"}
                      className={`text-[11px] font-medium ${
                        hwidFeedback.ok ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"
                      }`}
                    >
                      {hwidFeedback.message}
                    </p>
                  )}
                </div>
              );
            }

            return (
              <div
                key={item.key_id}
                className="space-y-2 rounded-lg border border-emerald-200 bg-[var(--bg-secondary)] p-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px] font-semibold text-emerald-700">
                        Tài khoản / Gói #{idx + 1}
                      </span>
                      {showHwidTelemetry && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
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
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 tabular-nums">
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
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(item.key_value, `${item.key_id}-all`)
                      }
                      className="inline-flex min-h-8 items-center gap-1 rounded-md border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-1 text-[11px] text-slate-800 hover:border-slate-200"
                    >
                      {copiedId === `${item.key_id}-all` ? (
                        <>
                          <Check
                            className="h-3 w-3 text-emerald-400"
                            aria-hidden="true"
                          />
                          <span>Đã chép chuỗi</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" aria-hidden="true" />
                          <span>Copy nguyên dòng</span>
                        </>
                      )}
                    </button>
                    {entry.orderId && entry.hwidLockEnabled && (
                      <button
                        type="button"
                        disabled={isResettingHwid || isHwidCooldownActive}
                        onClick={() => handleResetHwid(item.key_id)}
                        title={
                          isHwidCooldownActive && hwidNextResetAt
                            ? `Mỗi Key được đặt lại HWID 1 lần / 7 ngày. Mở lại lúc ${formatVnDateTime(hwidNextResetAt)}`
                            : "Đặt lại khóa thiết bị (HWID) khi đổi máy mới (tối đa 1 lần / 7 ngày)"
                        }
                        className="inline-flex min-h-8 items-center gap-1 rounded-md border border-sky-200 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-700 hover:bg-cyan-500/20 disabled:cursor-not-allowed disabled:opacity-50"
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
                    {warrantyHref && (
                      <Link
                        href={warrantyHref}
                        className="inline-flex min-h-8 items-center gap-1 rounded-md border border-amber-200 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:border-amber-200"
                      >
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        <span>Bảo hành</span>
                      </Link>
                    )}
                  </div>
                </div>

                <div className="grid gap-1.5 sm:grid-cols-2">
                  {parsed.fields.map((field, fIdx) => {
                    const secretKey = `${item.key_id}-${fIdx}`;
                    const isRevealed = revealedSecrets.has(secretKey);
                    return (
                      <div
                        key={secretKey}
                        className="space-y-1 rounded border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-[10px] text-slate-500">
                              {field.label}
                            </p>
                            <p className="truncate font-mono text-[11px] font-semibold text-slate-900">
                              {field.isSecret && !isRevealed
                                ? "•".repeat(Math.min(12, field.value.length))
                                : field.value}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {field.isSecret && (
                              <button
                                type="button"
                                onClick={() => toggleSecret(secretKey)}
                                aria-label={
                                  isRevealed
                                    ? `Ẩn ${field.label}`
                                    : `Hiện ${field.label}`
                                }
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100/80 hover:text-slate-900"
                              >
                                {isRevealed ? (
                                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopy(field.value, secretKey)
                              }
                              aria-label={`Copy ${field.label}`}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
                            >
                              {copiedId === secretKey ? (
                                <Check
                                  className="h-3.5 w-3.5 text-emerald-400"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </div>
                        {field.totpSecret && (
                          <LiveTotpBadge
                            secret={field.totpSecret}
                            serverNowMs={entry.serverNowMs}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
                {hwidFeedback && hwidFeedback.keyId === item.key_id && (
                  <p
                    role={hwidFeedback.ok ? "status" : "alert"}
                    className={`text-[11px] font-medium ${
                      hwidFeedback.ok ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"
                    }`}
                  >
                    {hwidFeedback.message}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {safeDeliveryNote &&
        (() => {
          const parsedNote = parseStructuredDeliveryPayload(safeDeliveryNote);
          const hasAnyNoteContent =
            Boolean(parsedNote.text) ||
            parsedNote.images.length > 0 ||
            parsedNote.files.length > 0;
          if (!hasAnyNoteContent) return null;

          return (
            <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-500/10 p-2.5 text-emerald-700">
              <div className="flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Kết quả bàn giao từ Admin</span>
                </p>
                {parsedNote.text && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(parsedNote.text, `note-${entry.orderCode}`)
                    }
                    className="inline-flex min-h-8 items-center gap-1 rounded border border-emerald-600/30 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    <span>
                      {copiedId === `note-${entry.orderCode}`
                        ? "Đã chép"
                        : "Copy chữ"}
                    </span>
                  </button>
                )}
              </div>

              {parsedNote.text && (
                <p className="whitespace-pre-wrap break-words text-xs leading-relaxed">
                  {parsedNote.text}
                </p>
              )}

              {parsedNote.images.length > 0 && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {parsedNote.images.map((imgUrl, idx) => (
                    <button
                      key={`${imgUrl}-${idx}`}
                      type="button"
                      onClick={() =>
                        setLightboxState({
                          images: parsedNote.images,
                          index: idx,
                        })
                      }
                      aria-label={`Phóng to ảnh kết quả ${idx + 1}`}
                      className="group relative aspect-video overflow-hidden rounded-lg border border-slate-200 bg-slate-900/45 text-left"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={imgUrl}
                        alt={`Ảnh kết quả ${idx + 1}`}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition group-hover:scale-105"
                      />
                    </button>
                  ))}
                </div>
              )}

              {parsedNote.files.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {parsedNote.files.map((fileItem, idx) => (
                    <a
                      key={`${fileItem.url}-${idx}`}
                      href={fileItem.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      referrerPolicy="no-referrer"
                      download={fileItem.name}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-[var(--bg-primary)] px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-500/20"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      <span>{fileItem.name}</span>
                    </a>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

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

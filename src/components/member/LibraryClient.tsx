"use client";

import {
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileDown,
  KeyRound,
  Search,
  ShoppingBag,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  GlidingPillIndicator,
  TactileCopyIcon,
} from "@/components/motion/MotionPrimitives";
import { isSensitiveServiceField } from "@/lib/store/cart";
import type { Order, OrderStatus, ProductKey } from "@/lib/supabase/types";
import { parseStructuredCredential } from "@/lib/utils/credential-format";
import { parseStructuredDeliveryPayload } from "@/lib/utils/delivery-payload";
import {
  ORDER_STATUS_LABELS,
  parseProductSnapshot,
} from "@/lib/constants/order";

export interface LibraryOrderWithKeys {
  order: Order;
  keys: Pick<ProductKey, "id" | "key_value" | "status" | "sold_at">[];
}

export interface LibraryClientProps {
  entries: LibraryOrderWithKeys[];
}

type LibraryFilterTab = "all" | "keys" | "downloads" | "services";

function getStatusClass(status: OrderStatus): string {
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

function resolveLibraryServiceInputs(
  order: Order,
  snapServiceInputs: Record<string, string>
): Record<string, string> {
  const merged: Record<string, string> = { ...snapServiceInputs };
  if (
    order.service_inputs &&
    typeof order.service_inputs === "object" &&
    !Array.isArray(order.service_inputs)
  ) {
    for (const [k, v] of Object.entries(order.service_inputs)) {
      if (typeof v === "string" && v.trim()) {
        merged[k] = v.trim();
      }
    }
  }
  return merged;
}

export function LibraryClient({ entries }: LibraryClientProps) {
  const [activeTab, setActiveTab] = useState<LibraryFilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [revealedSecrets, setRevealedSecrets] = useState<Set<string>>(new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const toggleSecret = (fieldKey: string) => {
    setRevealedSecrets((prev) => {
      const next = new Set(prev);
      if (next.has(fieldKey)) next.delete(fieldKey);
      else next.add(fieldKey);
      return next;
    });
  };

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard permission denials
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredEntries = entries.filter(({ order, keys }) => {
    const snap = parseProductSnapshot(order.product_snapshot);
    const hasDownload = Boolean(snap.download_url);
    const serviceInputs = resolveLibraryServiceInputs(
      order,
      snap.service_inputs
    );
    const isServiceOrPreorder =
      order.status === "pending_approval" ||
      order.status === "in_progress" ||
      order.is_preorder ||
      Object.keys(serviceInputs).length > 0;
    const hasKeys = keys.length > 0;

    if (activeTab === "keys" && !hasKeys) return false;
    if (activeTab === "downloads" && !hasDownload) return false;
    if (activeTab === "services" && !isServiceOrPreorder) return false;

    if (!normalizedQuery) return true;
    const haystack = [
      order.order_code,
      order.batch_code ?? "",
      snap.name,
      snap.variant_label ?? "",
      ...keys.map((k) => k.key_value),
    ]
      .join(" ")
      .toLowerCase();

    return haystack.includes(normalizedQuery);
  });

  const handleBulkExportTxt = () => {
    const allKeysLines: string[] = [];
    for (const { order, keys } of filteredEntries) {
      if (keys.length === 0) continue;
      const snap = parseProductSnapshot(order.product_snapshot);
      allKeysLines.push(`=== ${order.order_code} | ${snap.name} ===`);
      for (const k of keys) {
        allKeysLines.push(k.key_value);
      }
      allKeysLines.push("");
    }
    if (allKeysLines.length === 0) return;

    const blob = new Blob([allKeysLines.join("\n")], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "ketstore-library-keys.txt";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const totalKeysCount = filteredEntries.reduce(
    (sum, item) => sum + item.keys.length,
    0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">
            Kho sản phẩm đã mua
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Quản lý tập trung toàn bộ sản phẩm, tài khoản, tệp tải và đơn thủ công của bạn.
          </p>
        </div>

        {totalKeysCount > 0 && (
          <button
            type="button"
            onClick={handleBulkExportTxt}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3.5 py-2 text-xs font-semibold text-slate-900 transition hover:border-[var(--accent-primary)]/50"
          >
            <FileDown className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Tải tất cả key (.TXT)</span>
          </button>
        )}
      </div>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: "Tất cả" },
                { id: "keys", label: "Tài khoản & Mã" },
                { id: "downloads", label: "Tệp tải kèm" },
                { id: "services", label: "Dịch vụ & Đặt trước" },
              ] as const
            ).map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    isSelected
                      ? "text-white"
                      : "border border-slate-200 bg-[var(--bg-primary)] text-slate-600 hover:border-slate-200"
                  }`}
                >
                  {isSelected && (
                    <GlidingPillIndicator
                      layoutId="library-filter-tab"
                      className="absolute inset-0 rounded-xl border border-[var(--accent-primary)] bg-[var(--accent-solid)]"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
          <span role="status" aria-live="polite" className="sr-only">
            {copiedId ? "Đã sao chép vào khay nhớ tạm." : ""}
          </span>

          <div className="relative w-full sm:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên sản phẩm, mã đơn hoặc key..."
              className="min-h-9 w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-500"
            />
          </div>
        </div>
      </section>

      {filteredEntries.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-10 text-center">
          <ShoppingBag className="mx-auto h-9 w-9 text-[var(--accent-primary)]/70" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-slate-900">
            Chưa có mục nào khớp bộ lọc trong Kho đã mua
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Các đơn hàng đã thanh toán sẽ tự động xuất hiện tại đây ngay sau khi hoàn tất.
          </p>
          <Link
            href="/store"
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white hover:brightness-110"
          >
            <span>Tới Cửa hàng</span>
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredEntries.map(({ order, keys }) => {
            const snap = parseProductSnapshot(order.product_snapshot);
            const downloadUrl =
              order.status === "completed" ? snap.download_url : null;
            const serviceInputs = resolveLibraryServiceInputs(
              order,
              snap.service_inputs
            );
            const serviceInputEntries = Object.entries(serviceInputs);

            return (
              <article
                key={order.id}
                className="space-y-4 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3.5">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {snap.account_code && (
                        <span className="rounded bg-[#0F172A] px-2 py-0.5 font-mono text-[10.5px] font-bold text-white dark:bg-[#1E293B]">
                          #MS: {snap.account_code}
                        </span>
                      )}
                      <h2 className="text-base font-bold text-slate-900">
                        {snap.name}
                      </h2>
                      {snap.variant_label && (
                        <span className="rounded border border-slate-200 bg-[var(--bg-primary)] px-2 py-0.5 text-[11px] text-slate-600">
                          {snap.variant_label}
                        </span>
                      )}
                      {order.is_preorder && (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-800">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          Đặt trước
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono text-[#1447E6]">
                        {order.order_code}
                      </span>
                      {order.batch_code && (
                        <span className="font-mono text-[11px] text-slate-500">
                          · Lô {order.batch_code}
                        </span>
                      )}
                      <span>· x{order.quantity}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getStatusClass(order.status)}`}
                    >
                      {ORDER_STATUS_LABELS[order.status]}
                    </span>
                    {downloadUrl && (
                      <a
                        href={downloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-cyan-500/25"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Tải tệp</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                    <Link
                      href={`/orders/${encodeURIComponent(order.order_code)}`}
                      className="rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-slate-200 hover:text-slate-900"
                    >
                      Chi tiết hóa đơn
                    </Link>
                  </div>
                </div>

                {serviceInputEntries.length > 0 && (
                  <div className="rounded-xl border border-sky-200 bg-cyan-500/5 p-3 text-xs">
                    <p className="mb-2 inline-flex items-center gap-1.5 font-semibold text-sky-700">
                      <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Thông tin dịch vụ đã gửi</span>
                    </p>
                    <dl className="grid gap-2 sm:grid-cols-2">
                      {serviceInputEntries.map(([label, value], sIdx) => {
                        const isSensitive = isSensitiveServiceField(
                          label,
                          label
                        );
                        const svcSecretKey = `svc-${order.id}-${sIdx}`;
                        const isSvcRevealed = revealedSecrets.has(svcSecretKey);
                        return (
                          <div
                            key={`${label}-${sIdx}`}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-1.5"
                          >
                            <div className="min-w-0 flex-1">
                              <dt className="text-[10px] text-slate-500">
                                {label}
                              </dt>
                              <dd className="mt-0.5 break-all font-mono text-slate-900">
                                {isSensitive && !isSvcRevealed
                                  ? "••••••••"
                                  : value}
                              </dd>
                            </div>
                            {isSensitive && (
                              <button
                                type="button"
                                onClick={() => toggleSecret(svcSecretKey)}
                                aria-label={
                                  isSvcRevealed
                                    ? `Ẩn ${label}`
                                    : `Hiện ${label}`
                                }
                                aria-pressed={isSvcRevealed}
                                className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100/80 hover:text-slate-900"
                              >
                                {isSvcRevealed ? (
                                  <EyeOff
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Eye
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                )}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </dl>
                  </div>
                )}

                {keys.length > 0 ? (
                  <div className="space-y-2.5">
                    {keys.map((k, idx) => {
                      const parsed = parseStructuredCredential(k.key_value);
                      if (!parsed.isStructured) {
                        return (
                          <div
                            key={k.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3.5 py-2.5 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="mr-2 font-mono text-[11px] text-slate-500">
                                #{idx + 1}
                              </span>
                              <span className="select-all break-all font-mono font-semibold text-emerald-700">
                                {k.key_value}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleCopy(k.key_value, k.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1 text-[11px] font-medium text-slate-800 hover:border-[var(--accent-primary)]/50 active:scale-[0.98]"
                            >
                              <TactileCopyIcon
                                copied={copiedId === k.id}
                                idleIcon={<Copy className="h-3 w-3" aria-hidden="true" />}
                                copiedIcon={
                                  <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                                }
                              />
                              <span>{copiedId === k.id ? "Đã chép" : "Sao chép"}</span>
                            </button>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={k.id}
                          className="space-y-2 rounded-xl border border-emerald-200 bg-[var(--bg-primary)] p-3.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-emerald-700">
                              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Tài khoản / Gói #{idx + 1}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopy(k.key_value, `${k.id}-all`)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1 text-[11px] text-slate-800 hover:border-slate-200"
                            >
                              {copiedId === `${k.id}-all` ? (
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
                          </div>

                          <div className="grid gap-2 sm:grid-cols-2">
                            {parsed.fields.map((field, fIdx) => {
                              const secretKey = `${k.id}-${fIdx}`;
                              const isRevealed = revealedSecrets.has(secretKey);
                              return (
                                <div
                                  key={secretKey}
                                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 py-2"
                                >
                                  <div className="min-w-0 flex-1">
                                    <p className="text-[10px] text-slate-500">
                                      {field.label}
                                    </p>
                                    <p className="truncate font-mono text-xs font-semibold text-slate-900">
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
                                        aria-label={isRevealed ? "Ẩn" : "Hiện"}
                                        className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100/80 hover:text-slate-900"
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
                                      className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
                                    >
                                      {copiedId === secretKey ? (
                                        <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                                      ) : (
                                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                      )}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : order.status === "completed" && order.admin_delivery_note ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-500/10 p-3 text-xs text-emerald-700">
                    <p className="font-semibold text-emerald-700">
                      Kết quả bàn giao từ Admin:
                    </p>
                    <p className="mt-1 whitespace-pre-wrap">
                      {parseStructuredDeliveryPayload(order.admin_delivery_note).text ||
                        "Đã đính kèm tài nguyên bàn giao."}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    {order.status === "completed"
                      ? "Đơn đã hoàn tất (bàn giao qua dịch vụ / tài khoản)."
                      : "Đơn hàng đang chờ Admin kiểm duyệt / xử lý."}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

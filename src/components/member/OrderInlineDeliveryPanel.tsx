"use client";

import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileDown,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Wrench,
} from "lucide-react";
import { useState } from "react";
import { TactileCopyIcon } from "@/components/motion/MotionPrimitives";
import type { OrderKeyRow } from "@/lib/supabase/types";
import { parseStructuredCredential } from "@/lib/utils/credential-format";
import {
  classifySingleDeliveredItem,
  parseStructuredDeliveryPayload,
} from "@/lib/utils/delivery-payload";

export interface OrderDeliveryVaultEntry {
  orderCode: string;
  productName: string;
  variantLabel: string | null;
  quantity: number;
  downloadUrl: string | null;
  adminDeliveryNote: string | null;
  serviceInputs: Array<[string, string]>;
  keys: OrderKeyRow[];
}

function triggerTextDownload(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function buildOrderTxtContent(entries: OrderDeliveryVaultEntry[]): string {
  const lines: string[] = [
    "HLOI MODS — DANH SACH KEY & TAI KHOAN DA MUA",
    `Xuat luc: ${new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`,
    "============================================================",
    "",
  ];

  for (const entry of entries) {
    lines.push(
      `Don hang: ${entry.orderCode} | San pham: ${entry.productName}${entry.variantLabel ? ` (${entry.variantLabel})` : ""} | SL: ${entry.quantity}`
    );
    if (entry.downloadUrl) {
      lines.push(`Link tai / Loader: ${entry.downloadUrl}`);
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
    (item) => item.keys.length > 0 || Boolean(item.adminDeliveryNote)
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
      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 active:scale-[0.98]"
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

  const hasContent =
    entry.keys.length > 0 ||
    Boolean(entry.downloadUrl) ||
    Boolean(entry.adminDeliveryNote) ||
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

  return (
    <div
      data-testid={`order-inline-keys-${entry.orderCode}`}
      className="space-y-2.5 rounded-xl border border-emerald-500/25 bg-[var(--bg-primary)]/90 p-3 text-xs"
    >
      <span role="status" aria-live="polite" className="sr-only">
        {copiedId ? "Đã sao chép vào khay nhớ tạm." : ""}
      </span>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
          <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            Key &amp; Tài nguyên đã giao ({entry.keys.length > 0 ? `${entry.keys.length} mục` : "Thông tin bàn giao"})
          </span>
        </span>

        <div className="flex flex-wrap items-center gap-1.5">
          {entry.downloadUrl && (
            <a
              href={entry.downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/35 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 transition hover:bg-cyan-500/25"
            >
              <Download className="h-3 w-3" aria-hidden="true" />
              <span>Tải Loader</span>
              <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
            </a>
          )}

          {(entry.keys.length > 0 || entry.adminDeliveryNote) && (
            <button
              type="button"
              onClick={() =>
                triggerTextDownload(
                  `${entry.orderCode.toLowerCase()}-keys.txt`,
                  buildOrderTxtContent([entry])
                )
              }
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:border-white/25"
            >
              <FileDown className="h-3 w-3 text-emerald-300" aria-hidden="true" />
              <span>Tải .TXT</span>
            </button>
          )}
        </div>
      </div>

      {entry.serviceInputs.length > 0 && (
        <div className="rounded-lg border border-cyan-500/20 bg-cyan-500/5 p-2.5">
          <p className="mb-1.5 inline-flex items-center gap-1 font-semibold text-cyan-200">
            <Wrench className="h-3 w-3" aria-hidden="true" />
            <span>Thông tin dịch vụ đã gửi</span>
          </p>
          <dl className="grid gap-1.5 sm:grid-cols-2">
            {entry.serviceInputs.map(([label, value]) => (
              <div
                key={label}
                className="rounded border border-white/10 bg-[var(--bg-secondary)] px-2 py-1"
              >
                <dt className="text-[10px] text-slate-400">{label}</dt>
                <dd className="break-all font-mono text-[11px] text-white">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {entry.keys.length > 0 && (
        <div className="space-y-2">
          {entry.keys.map((item, idx) => {
            const single = classifySingleDeliveredItem(item.key_value);

            if (single.kind === "image") {
              return (
                <div
                  key={item.key_id}
                  className="space-y-2 rounded-lg border border-cyan-500/25 bg-[var(--bg-secondary)] p-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-cyan-200">
                      <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Ảnh bàn giao #{idx + 1}</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <a
                        href={single.value}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[var(--bg-primary)] px-2 py-1 text-[11px] text-slate-200 hover:border-cyan-400/50"
                      >
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        <span>Mở ảnh</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleCopy(single.value, item.key_id)}
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[var(--bg-primary)] px-2 py-1 text-[11px] text-slate-200 hover:border-[var(--accent-primary)]/50"
                      >
                        {copiedId === item.key_id ? "Đã chép link" : "Copy link"}
                      </button>
                    </div>
                  </div>
                  <a
                    href={single.value}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block max-w-xs overflow-hidden rounded-lg border border-white/10 bg-black/40"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={single.value}
                      alt={`Ảnh bàn giao ${idx + 1}`}
                      className="max-h-48 w-full object-contain"
                    />
                  </a>
                </div>
              );
            }

            if (single.kind === "file") {
              return (
                <div
                  key={item.key_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/25 bg-[var(--bg-secondary)] px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <span className="mr-2 font-mono text-[10px] text-slate-500">
                      #{idx + 1}
                    </span>
                    <span className="break-all font-mono font-semibold text-emerald-200">
                      {single.fileName}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <a
                      href={single.value}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={single.fileName}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      <span>Tải tệp</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopy(single.value, item.key_id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[var(--bg-primary)] px-2 py-1 text-[11px] text-zinc-200"
                    >
                      {copiedId === item.key_id ? "Đã chép" : "Copy"}
                    </button>
                  </div>
                </div>
              );
            }

            const parsed = parseStructuredCredential(item.key_value);
            if (!parsed.isStructured) {
              return (
                <div
                  key={item.key_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <span className="mr-2 font-mono text-[10px] text-slate-500">
                      #{idx + 1}
                    </span>
                    <span className="select-all break-all font-mono font-semibold text-emerald-300">
                      {item.key_value}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy(item.key_value, item.key_id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[var(--bg-primary)] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-[var(--accent-primary)]/50 active:scale-[0.98]"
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
                    <span>{copiedId === item.key_id ? "Đã chép" : "Sao chép"}</span>
                  </button>
                </div>
              );
            }

            return (
              <div
                key={item.key_id}
                className="space-y-1.5 rounded-lg border border-emerald-500/20 bg-[var(--bg-secondary)] p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold text-emerald-300">
                    Tài khoản / Gói #{idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(item.key_value, `${item.key_id}-all`)
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[var(--bg-primary)] px-2 py-0.5 text-[11px] text-slate-200 hover:border-white/25"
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
                </div>

                <div className="grid gap-1.5 sm:grid-cols-2">
                  {parsed.fields.map((field, fIdx) => {
                    const secretKey = `${item.key_id}-${fIdx}`;
                    const isRevealed = revealedSecrets.has(secretKey);
                    return (
                      <div
                        key={secretKey}
                        className="flex items-center justify-between gap-2 rounded border border-white/10 bg-[var(--bg-primary)] px-2.5 py-1.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-[10px] text-slate-400">
                            {field.label}
                          </p>
                          <p className="truncate font-mono text-[11px] font-semibold text-white">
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
                              className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-white/10 hover:text-white"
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
                            className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-300 hover:bg-white/10 hover:text-white"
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
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {entry.adminDeliveryNote &&
        (() => {
          const parsedNote = parseStructuredDeliveryPayload(entry.adminDeliveryNote);
          const hasAnyNoteContent =
            Boolean(parsedNote.text) ||
            parsedNote.images.length > 0 ||
            parsedNote.files.length > 0;
          if (!hasAnyNoteContent) return null;

          return (
            <div className="space-y-2 rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-2.5 text-emerald-100">
              <div className="flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Kết quả bàn giao từ Admin</span>
                </p>
                {parsedNote.text && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(parsedNote.text, `note-${entry.orderCode}`)
                    }
                    className="inline-flex items-center gap-1 rounded border border-emerald-400/30 bg-black/25 px-2 py-0.5 text-[10px] text-emerald-100 hover:bg-black/40"
                  >
                    <Copy className="h-2.5 w-2.5" aria-hidden="true" />
                    <span>
                      {copiedId === `note-${entry.orderCode}` ? "Đã chép" : "Copy chữ"}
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
                    <a
                      key={`${imgUrl}-${idx}`}
                      href={imgUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group relative aspect-video overflow-hidden rounded-lg border border-white/15 bg-black/40"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={imgUrl}
                        alt={`Ảnh kết quả ${idx + 1}`}
                        className="h-full w-full object-cover transition group-hover:scale-105"
                      />
                    </a>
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
                      download={fileItem.name}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-[var(--bg-primary)] px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20"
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
    </div>
  );
}

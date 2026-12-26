"use client";

import {
  Check,
  ChevronDown,
  Clock,
  Code2,
  Copy,
  FileText,
  Globe,
  User,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildAuditSummaryText,
  extractAuditIp,
  formatAuditChanges,
  formatAuditTargetIdShort,
  getAuditActionMeta,
  getAuditTargetLabel,
  redactAuditJson,
  type AuditCategory,
  type AuditTone,
} from "@/lib/admin/audit-format";
import type { AdminAuditLog } from "@/lib/supabase/types";

export interface AdminAuditLogEntry extends AdminAuditLog {
  actorEmail: string | null;
}

interface AdminAuditLogListProps {
  auditLogs: AdminAuditLogEntry[];
}

const TONE_CLASSES: Record<AuditTone, string> = {
  emerald: "border-emerald-200 bg-emerald-500/15 text-emerald-700",
  amber: "border-amber-200 bg-amber-500/15 text-amber-800",
  rose: "border-rose-200 bg-rose-500/15 text-rose-700",
  violet: "border-[#1447E6]/40 bg-[#1447E6]/15 text-[#1447E6]",
  cyan: "border-sky-200 bg-cyan-500/15 text-sky-700",
  zinc: "border-slate-200 bg-slate-100/80 text-slate-800",
};

type FilterBucket = "all" | "approval" | "product" | "order" | "finance" | "user" | "system";

const FILTER_BUCKETS: ReadonlyArray<{ id: FilterBucket; label: string }> = [
  { id: "all", label: "Tất cả" },
  { id: "approval", label: "Kiểm duyệt QTV" },
  { id: "product", label: "Sản phẩm & Kho" },
  { id: "order", label: "Đơn hàng" },
  { id: "finance", label: "Ví & Nạp tiền" },
  { id: "user", label: "Tài khoản & Bảo mật" },
  { id: "system", label: "Giao diện & Hệ thống" },
];

function mapCategoryToBucket(cat: AuditCategory): FilterBucket {
  if (cat === "approval") return "approval";
  if (cat === "product" || cat === "coupon") return "product";
  if (cat === "order") return "order";
  if (cat === "finance") return "finance";
  if (cat === "user" || cat === "security") return "user";
  return "system";
}

function formatVnDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "medium",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

function safeStringifyAudit(val: unknown): string {
  try {
    return JSON.stringify(val ?? null, null, 2);
  } catch {
    return "null";
  }
}

export function AdminAuditLogList({ auditLogs }: AdminAuditLogListProps) {
  const [bucket, setBucket] = useState<FilterBucket>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const enrichedLogs = useMemo(
    () =>
      auditLogs.map((log) => {
        const meta = getAuditActionMeta(log.action);
        const changes = formatAuditChanges(log.old_data, log.new_data);
        const summary = buildAuditSummaryText(changes, 3);
        const targetLabel = getAuditTargetLabel(log.target_type);
        const shortTargetId = formatAuditTargetIdShort(log.target_id);
        const ip = extractAuditIp(log.ip_address, log.new_data);
        const filterBucket = mapCategoryToBucket(meta.category);
        return {
          log,
          meta,
          changes,
          summary,
          targetLabel,
          shortTargetId,
          ip,
          filterBucket,
        };
      }),
    [auditLogs]
  );

  const bucketCounts = useMemo(() => {
    const counts: Record<FilterBucket, number> = {
      all: enrichedLogs.length,
      approval: 0,
      product: 0,
      order: 0,
      finance: 0,
      user: 0,
      system: 0,
    };
    for (const item of enrichedLogs) {
      counts[item.filterBucket] += 1;
    }
    return counts;
  }, [enrichedLogs]);

  const activeBucket: FilterBucket =
    bucket === "all" || bucketCounts[bucket] > 0 ? bucket : "all";

  const filteredLogs = useMemo(
    () =>
      activeBucket === "all"
        ? enrichedLogs
        : enrichedLogs.filter((item) => item.filterBucket === activeBucket),
    [activeBucket, enrichedLogs]
  );

  const handleCopyTargetId = async (logId: string, fullId: string) => {
    try {
      await navigator.clipboard.writeText(fullId);
      setCopiedId(logId);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedId((prev) => (prev === logId ? null : prev));
      }, 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  if (auditLogs.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-slate-500">
        Chưa có bản ghi Nhật ký hệ thống (Audit Log) nào phù hợp.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {FILTER_BUCKETS.map((b) => {
          const count = bucketCounts[b.id];
          if (b.id !== "all" && count === 0) return null;
          const active = activeBucket === b.id;
          return (
            <button
              key={b.id}
              type="button"
              aria-pressed={active}
              onClick={() => setBucket(b.id)}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition ${
                active
                  ? "border-[#1447E6] bg-blue-50 text-[#1447E6]"
                  : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-200"
              }`}
            >
              <span>{b.label}</span>
              <span className="rounded bg-slate-100/80 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-slate-600">
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {filteredLogs.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-slate-50 py-8 text-center text-xs text-slate-500">
          Không có nhật ký nào thuộc nhóm lọc này trên trang hiện tại.
        </p>
      ) : (
        <div className="space-y-3">
          {filteredLogs.map(
            ({
              log,
              meta,
              changes,
              summary,
              targetLabel,
              shortTargetId,
              ip,
            }) => (
              <article
                key={log.id}
                className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs transition hover:border-slate-200"
              >
                {/* Header: Human title + Target pill + Timestamp */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-lg border px-2.5 py-1 font-semibold ${TONE_CLASSES[meta.tone]}`}
                    >
                      {meta.title}
                    </span>
                    <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      {targetLabel}
                      {shortTargetId ? ` ${shortTargetId}` : ""}
                    </span>
                    {log.target_id && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyTargetId(log.id, log.target_id!)
                        }
                        title={`Sao chép ID đầy đủ: ${log.target_id}`}
                        className="inline-flex min-h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] text-slate-500 hover:border-slate-200 hover:text-slate-900"
                      >
                        {copiedId === log.id ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-400" />
                            <span className="text-emerald-700">Đã chép ID</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>ID</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    {log.actorEmail && (
                      <span className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-800">
                        <User className="h-3 w-3 shrink-0 text-[#1447E6]" aria-hidden="true" />
                        <span className="truncate font-mono">{log.actorEmail}</span>
                      </span>
                    )}
                    {ip && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] text-sky-700">
                        <Globe className="h-3 w-3 text-cyan-400" aria-hidden="true" />
                        <span>{ip}</span>
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="h-3 w-3 text-slate-500" aria-hidden="true" />
                      <span>{formatVnDateTime(log.created_at)}</span>
                    </span>
                  </div>
                </div>

                {/* Readable Reason Banner */}
                {log.reason && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-500/10 px-3 py-2 text-amber-800">
                    <FileText
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400"
                      aria-hidden="true"
                    />
                    <p className="leading-relaxed">
                      <span className="font-semibold text-amber-800">Lý do: </span>
                      {log.reason}
                    </p>
                  </div>
                )}

                {/* Concise 1-line Summary */}
                {summary && (
                  <p className="rounded-lg border border-slate-200 bg-white px-3 py-2 leading-relaxed text-slate-800">
                    {summary}
                  </p>
                )}

                {/* Structured Human-Readable Diff Details */}
                {(changes.length > 0 || log.old_data || log.new_data) && (
                  <details className="group rounded-lg border border-slate-200 bg-white p-2.5">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[11px] font-medium text-slate-600 hover:text-slate-900">
                      <span>
                        Xem chi tiết thay đổi{" "}
                        {changes.length > 0 ? `(${changes.length} mục)` : ""}
                      </span>
                      <ChevronDown
                        className="h-3.5 w-3.5 text-slate-500 transition-transform group-open:rotate-180"
                        aria-hidden="true"
                      />
                    </summary>

                    <div className="mt-3 space-y-3 border-t border-slate-200 pt-3">
                      {changes.length > 0 ? (
                        <div className="overflow-x-auto">
                          <table className="w-full border-collapse text-left text-[11px]">
                            <thead>
                              <tr className="border-b border-slate-200 uppercase text-slate-500">
                                <th scope="col" className="py-1.5 pr-3 font-medium">
                                  Trường thông tin
                                </th>
                                <th scope="col" className="py-1.5 pr-3 font-medium">
                                  Trước
                                </th>
                                <th scope="col" className="py-1.5 font-medium">
                                  Sau
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {changes.map((c) => (
                                <tr key={c.key}>
                                  <td className="py-2 pr-3 font-medium text-slate-800">
                                    {c.label}
                                  </td>
                                  <td className="py-2 pr-3 text-slate-500">
                                    {c.before !== null ? (
                                      <span className="inline-block rounded bg-rose-500/10 px-1.5 py-0.5 text-rose-700/90">
                                        {c.before}
                                      </span>
                                    ) : (
                                      <span className="text-slate-600">—</span>
                                    )}
                                  </td>
                                  <td className="py-2 text-slate-900">
                                    {c.after !== null ? (
                                      <span
                                        className={`inline-block rounded px-1.5 py-0.5 ${
                                          c.kind === "info"
                                            ? "bg-slate-100/80 text-slate-800"
                                            : "bg-emerald-500/15 font-medium text-emerald-700 dark:text-emerald-300"
                                        }`}
                                      >
                                        {c.after}
                                      </span>
                                    ) : (
                                      <span className="text-slate-600">—</span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-500">
                          Không có thay đổi trường dữ liệu cụ thể nào khác.
                        </p>
                      )}

                      {/* Raw JSON tucked inside for developer debugging */}
                      {(log.old_data || log.new_data) && (
                        <details className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                          <summary className="flex cursor-pointer items-center gap-1.5 text-[10px] text-slate-500 hover:text-slate-600">
                            <Code2 className="h-3 w-3" aria-hidden="true" />
                            <span>
                              Dữ liệu kỹ thuật gốc (JSON · mã hành động: {log.action})
                            </span>
                          </summary>
                          <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            <div className="min-w-0 space-y-1">
                              <p className="font-mono text-[10px] text-slate-500">
                                Trước (old_data)
                              </p>
                              <pre className="max-h-72 overflow-auto rounded bg-white p-2 font-mono text-[10px] text-slate-500">
                                {safeStringifyAudit(redactAuditJson(log.old_data))}
                              </pre>
                            </div>
                            <div className="min-w-0 space-y-1">
                              <p className="font-mono text-[10px] text-slate-500">
                                Sau (new_data)
                              </p>
                              <pre className="max-h-72 overflow-auto rounded bg-white p-2 font-mono text-[10px] text-slate-500">
                                {safeStringifyAudit(redactAuditJson(log.new_data))}
                              </pre>
                            </div>
                          </div>
                        </details>
                      )}
                    </div>
                  </details>
                )}
              </article>
            )
          )}
        </div>
      )}
    </div>
  );
}

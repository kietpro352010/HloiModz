"use client";

import {
  Check,
  Copy,
  FileCheck2,
  KeyRound,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

type PreviewTabKey = "zalopay" | "atomic" | "invoice";

const PREVIEW_TABS: readonly {
  key: PreviewTabKey;
  label: string;
  shortLabel: string;
}[] = [
  {
    key: "zalopay",
    label: "01 · Quét QR ZaloPay",
    shortLabel: "01 · QR ZaloPay",
  },
  {
    key: "atomic",
    label: "02 · Cấp phát SKIP LOCKED",
    shortLabel: "02 · SKIP LOCKED",
  },
  {
    key: "invoice",
    label: "03 · Hóa đơn & Key",
    shortLabel: "03 · Hóa đơn",
  },
] as const;

export function HeroLivePreview() {
  const [activeTab, setActiveTab] = useState<PreviewTabKey>("zalopay");
  const [copiedDemo, setCopiedDemo] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const baseId = useId();

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function handleCopySampleKey() {
    try {
      await navigator.clipboard.writeText("DEMO-XXXX-XXXX-XXXX");
      setCopiedDemo(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopiedDemo(false), 1800);
    } catch {
      // Ignore clipboard denials in restricted browser contexts
    }
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-[var(--bg-secondary)]/95 shadow-2xl shadow-black/60 backdrop-blur-md">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[var(--accent-primary)]/70 to-transparent"
      />

      {/* Window Chrome */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[var(--bg-primary)]/80 px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400/75" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400/75" />
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/75" />
          </div>
          <p className="truncate font-mono text-[11px] font-medium text-slate-300">
            Hệ thống cấp phát Key tự động
          </p>
        </div>

        <span className="shrink-0 rounded-md border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-purple-200">
          Minh họa quy trình
        </span>
      </div>

      {/* Interactive Tabs */}
      <div
        role="tablist"
        aria-label="Các bước quy trình cấp phát Key"
        className="grid grid-cols-3 gap-1 border-b border-white/10 bg-[var(--bg-primary)]/50 p-1.5"
      >
        {PREVIEW_TABS.map((tab) => {
          const isSelected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              id={`${baseId}-tab-${tab.key}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`${baseId}-panel-${tab.key}`}
              onClick={() => setActiveTab(tab.key)}
              className={`min-w-0 rounded-xl px-2 py-2 text-center font-mono text-[11px] font-semibold transition-colors ${
                isSelected
                  ? "border border-[var(--accent-primary)]/45 bg-[var(--accent-primary)]/20 text-white"
                  : "border border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200"
              }`}
            >
              <span className="hidden sm:inline">{tab.label}</span>
              <span className="sm:hidden">{tab.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Panels */}
      <div className="p-4 sm:p-5">
        {activeTab === "zalopay" && (
          <div
            id={`${baseId}-panel-zalopay`}
            role="tabpanel"
            aria-labelledby={`${baseId}-tab-zalopay`}
            className="space-y-4"
          >
            <div className="flex flex-col items-center gap-4 rounded-xl border border-white/10 bg-[var(--bg-primary)]/85 p-4 sm:flex-row">
              <div className="flex h-28 w-28 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white p-2.5 text-slate-950 shadow-inner">
                <svg
                  viewBox="0 0 100 100"
                  className="h-full w-full"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  {/* Geometric QR finder squares & matrix */}
                  <path d="M6 6h28v28H6V6zm6 6v16h16V12H12zm6 6h4v4h-4v-4z" />
                  <path d="M66 6h28v28H66V6zm6 6v16h16V12H72zm6 6h4v4h-4v-4z" />
                  <path d="M6 66h28v28H6V66zm6 6v16h16V72H12zm6 6h4v4h-4v-4z" />
                  <rect x="42" y="8" width="6" height="6" />
                  <rect x="52" y="14" width="6" height="12" />
                  <rect x="42" y="24" width="6" height="10" />
                  <rect x="8" y="42" width="12" height="6" />
                  <rect x="26" y="42" width="14" height="6" />
                  <rect x="46" y="42" width="10" height="10" />
                  <rect x="64" y="42" width="8" height="6" />
                  <rect x="80" y="42" width="14" height="6" />
                  <rect x="14" y="54" width="8" height="6" />
                  <rect x="30" y="52" width="10" height="8" />
                  <rect x="58" y="54" width="12" height="6" />
                  <rect x="78" y="54" width="10" height="12" />
                  <rect x="42" y="66" width="8" height="8" />
                  <rect x="56" y="66" width="12" height="6" />
                  <rect x="74" y="72" width="8" height="8" />
                  <rect x="44" y="82" width="14" height="12" />
                  <rect x="66" y="84" width="10" height="10" />
                  <rect x="84" y="82" width="10" height="12" />
                </svg>
              </div>

              <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                  <QrCode className="h-3 w-3" aria-hidden="true" />
                  <span>Cổng thanh toán ZaloPay v2</span>
                </div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  Xác thực chữ ký HMAC-SHA256
                </p>
                <p className="text-xs leading-relaxed text-slate-400">
                  Callback từ ZaloPay được kiểm tra MAC bằng key2 và đối soát qua{" "}
                  <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-[11px] text-slate-200">
                    /v2/query
                  </code>{" "}
                  chống cộng tiền trùng.
                </p>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[var(--bg-primary)]/60 px-3 py-2 text-xs text-slate-300">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                <span>Chữ ký HMAC hợp lệ</span>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[var(--bg-primary)]/60 px-3 py-2 text-xs text-slate-300">
                <RefreshCw className="h-4 w-4 shrink-0 text-[var(--accent-secondary)]" aria-hidden="true" />
                <span>Cộng ví tự động 24/7</span>
              </div>
            </div>
          </div>
        )}

        {activeTab === "atomic" && (
          <div
            id={`${baseId}-panel-atomic`}
            role="tabpanel"
            aria-labelledby={`${baseId}-tab-atomic`}
            className="space-y-2.5"
          >
            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[var(--bg-primary)]/85 px-3.5 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]">
                  <Lock className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    1. Khóa dòng ví người mua (FOR UPDATE)
                  </p>
                  <p className="truncate text-[11px] text-slate-400">
                    Ngăn trừ âm số dư khi gửi nhiều yêu cầu đồng thời
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                ATOMIC
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[var(--bg-primary)]/85 px-3.5 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-secondary)]/35 bg-[var(--accent-secondary)]/15 text-[var(--accent-secondary)]">
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    2. Chọn key FIFO (FOR UPDATE SKIP LOCKED)
                  </p>
                  <p className="truncate text-[11px] text-slate-400">
                    Mỗi License Key chỉ bàn giao cho duy nhất một đơn hàng
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-md border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-blue-300">
                NO RACE
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[var(--bg-primary)]/85 px-3.5 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-purple-400/35 bg-purple-500/15 text-purple-300">
                  <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    3. Ghi sổ cái ví (Append-only Ledger)
                  </p>
                  <p className="truncate text-[11px] text-slate-400">
                    Lưu vết balance_before / balance_after &amp; idempotency_key
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-md border border-purple-500/30 bg-purple-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-purple-200">
                VERIFIED
              </span>
            </div>
          </div>
        )}

        {activeTab === "invoice" && (
          <div
            id={`${baseId}-panel-invoice`}
            role="tabpanel"
            aria-labelledby={`${baseId}-tab-invoice`}
            className="space-y-3"
          >
            <div className="rounded-xl border border-white/10 bg-[var(--bg-primary)]/85 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-amber-300">
                    Hóa đơn mẫu minh họa
                  </p>
                  <p className="font-mono text-sm font-bold text-[var(--text-primary)]">
                    HLOI-DEMO-PREVIEW
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                  <Wallet className="h-3 w-3" aria-hidden="true" />
                  <span>Hoàn thành</span>
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">
                    License Key minh họa
                  </p>
                  <p className="truncate font-mono text-xs font-semibold text-emerald-300 sm:text-sm">
                    DEMO-XXXX-XXXX-XXXX
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopySampleKey()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-[var(--bg-primary)] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:border-[var(--accent-primary)]/50 hover:text-white"
                >
                  {copiedDemo ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      <span>Đã chép</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Sao chép</span>
                    </>
                  )}
                </button>
              </div>

              <p className="text-[11px] text-slate-400">
                Mẫu minh họa định dạng hóa đơn thực tế sau khi mua hàng thành công — key thật chỉ hiển thị cho chủ đơn hàng.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

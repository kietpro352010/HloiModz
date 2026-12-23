"use client";

import {
  AlertCircle,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Gift,
  Link2,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ConfettiBurst } from "@/components/motion/ConfettiBurst";
import { TactileCopyIcon } from "@/components/motion/MotionPrimitives";

export interface FreeCodeCopyBoxProps {
  code: string | null | undefined;
  emptyMessage?: string;
}

export interface FreeProductClaimBoxProps {
  productName: string;
  productMode: "free_link" | "free_direct";
  isOnSale: boolean;
  isMaintenance?: boolean;
  bypassUrl?: string | null;
  freeDirectCode?: string | null;
  freeInstruction?: string;
  renderedInstruction?: ReactNode;
}

export function sanitizeBypassUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed || /[\u0000-\u001F\u007F\\]/.test(trimmed)) return null;
  if (trimmed.startsWith("/")) {
    return trimmed.startsWith("//") ? null : trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

function legacyCopyText(text: string): boolean {
  if (typeof document === "undefined") return false;
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.cssText =
    "position:fixed;inset-block-start:0;inset-inline-start:0;opacity:0;pointer-events:none;";
  document.body.append(field);
  field.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

export function FreeCodeCopyBox({
  code,
  emptyMessage = "Mã miễn phí đang được quản trị viên cập nhật. Vui lòng quay lại sau.",
}: FreeCodeCopyBoxProps) {
  const codeId = useId();
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">("idle");
  const [celebrateTrigger, setCelebrateTrigger] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trimmedCode = code?.trim() ?? "";

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function handleCopy() {
    if (!trimmedCode) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }

    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(trimmedCode);
      } else if (!legacyCopyText(trimmedCode)) {
        throw new Error("Clipboard unavailable");
      }
      setCopyStatus("copied");
      setCelebrateTrigger((n) => n + 1);
    } catch {
      if (legacyCopyText(trimmedCode)) {
        setCopyStatus("copied");
        setCelebrateTrigger((n) => n + 1);
      } else {
        setCopyStatus("error");
      }
    }

    timerRef.current = setTimeout(() => {
      setCopyStatus("idle");
    }, 2200);
  }

  if (!trimmedCode) {
    return (
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-500/10 p-3.5 text-xs text-amber-800">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
        <span>{emptyMessage}</span>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <ConfettiBurst trigger={celebrateTrigger} />
      <div className="rounded-xl border border-emerald-200 bg-[var(--bg-primary)] p-4">
        <p className="mb-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
          Mã kích hoạt miễn phí
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <code
            id={codeId}
            className="select-all break-all font-mono text-base font-bold text-emerald-700"
          >
            {trimmedCode}
          </code>

          <button
            type="button"
            onClick={() => void handleCopy()}
            aria-label="Sao chép mã miễn phí"
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400 active:scale-[0.98]"
          >
            <TactileCopyIcon
              copied={copyStatus === "copied"}
              idleIcon={<Copy className="h-4 w-4" aria-hidden="true" />}
              copiedIcon={<Check className="h-4 w-4" aria-hidden="true" />}
            />
            <span>{copyStatus === "copied" ? "Đã sao chép" : "Sao chép Mã"}</span>
          </button>
        </div>
      </div>

      <p
        role="status"
        aria-live="polite"
        className={`min-h-4 text-xs font-medium ${
          copyStatus === "copied"
            ? "text-emerald-700 dark:text-emerald-300"
            : copyStatus === "error"
              ? "text-amber-800 dark:text-amber-300"
              : "text-transparent"
        }`}
      >
        {copyStatus === "copied"
          ? "Đã sao chép mã vào khay nhớ tạm."
          : copyStatus === "error"
            ? "Trình duyệt chặn tự động sao chép, vui lòng bôi đen mã để copy thủ công."
            : ""}
      </p>
    </div>
  );
}

export function FreeProductClaimBox({
  productName,
  productMode,
  isOnSale,
  isMaintenance = false,
  bypassUrl,
  freeDirectCode,
  freeInstruction = "",
  renderedInstruction,
}: FreeProductClaimBoxProps) {
  const safeBypassUrl = sanitizeBypassUrl(bypassUrl);
  const trimmedInstruction = freeInstruction.trim();
  const isInternalBypass =
    safeBypassUrl !== null && safeBypassUrl.startsWith("/");

  return (
    <div
      data-testid="free-product-claim-box"
      className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-500/[0.06] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700">
          {productMode === "free_link" ? (
            <Link2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          ) : (
            <Gift className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          )}
          <span>Miễn phí · Không cần đăng nhập · Không lưu lịch sử</span>
        </span>
      </div>

      {!isOnSale || isMaintenance ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-500/10 p-3.5 text-xs text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
          <span>
            Gói miễn phí <strong>{productName}</strong>{" "}
            {isMaintenance
              ? "đang tạm khóa để bảo trì kỹ thuật. Vui lòng quay lại sau."
              : "hiện đang tạm ngưng phát hành. Vui lòng quay lại sau."}
          </span>
        </div>
      ) : (
        <>
          {(renderedInstruction || trimmedInstruction) && (
            <div className="rounded-xl border border-slate-200 bg-[var(--bg-primary)]/90 p-3.5">
              <p className="mb-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Hướng dẫn nhận mã
              </p>
              {renderedInstruction ?? (
                <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--text-secondary)]">
                  {trimmedInstruction}
                </p>
              )}
            </div>
          )}

          {productMode === "free_link" ? (
            safeBypassUrl ? (
              isInternalBypass ? (
                <Link
                  href={safeBypassUrl}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-zinc-950 shadow-lg shadow-emerald-950/30 transition hover:bg-emerald-400 active:scale-[0.98]"
                >
                  <Link2 className="h-4 w-4" aria-hidden="true" />
                  <span>Vượt link nhận mã miễn phí</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <a
                  href={safeBypassUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-zinc-950 shadow-lg shadow-emerald-950/30 transition hover:bg-emerald-400 active:scale-[0.98]"
                >
                  <Link2 className="h-4 w-4" aria-hidden="true" />
                  <span>Mở liên kết vượt link nhận mã</span>
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
              )
            ) : (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-500/10 p-3.5 text-xs text-amber-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                <span>
                  Liên kết vượt link đang được quản trị viên cập nhật. Vui lòng quay lại sau.
                </span>
              </div>
            )
          ) : (
            <FreeCodeCopyBox code={freeDirectCode} />
          )}

          <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>Hoàn toàn ẩn danh, không yêu cầu tài khoản và không ghi nhật ký đơn hàng.</span>
          </p>
        </>
      )}
    </div>
  );
}

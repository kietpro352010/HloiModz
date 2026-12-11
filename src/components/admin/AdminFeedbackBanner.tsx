"use client";

import { AlertTriangle, CheckCircle2, X } from "lucide-react";

export interface AdminFeedbackState {
  type: "success" | "error";
  text: string;
}

export function AdminFeedbackBanner({
  feedback,
  onDismiss,
  inlineOnly = false,
}: {
  feedback: AdminFeedbackState | null;
  onDismiss?: () => void;
  inlineOnly?: boolean;
}) {
  if (!feedback) return null;
  const isSuccess = feedback.type === "success";

  return (
    <>
      <div
        role={isSuccess ? "status" : "alert"}
        aria-live={isSuccess ? "polite" : "assertive"}
        className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
          isSuccess
            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
            : "border-rose-500/35 bg-rose-500/10 text-rose-200"
        }`}
      >
        <div className="flex items-start gap-2.5">
          {isSuccess ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          )}
          <span className="leading-relaxed">{feedback.text}</span>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Đóng thông báo"
            className="rounded-md p-1 text-current opacity-70 hover:bg-slate-100/80 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {!inlineOnly && (
        <div
          aria-hidden="true"
          className={`pointer-events-auto fixed right-4 bottom-4 z-[100] flex max-w-md items-start gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium shadow-2xl backdrop-blur-md [body:has(dialog[open])_&:not(dialog_*)]:hidden ${
            isSuccess
              ? "border-emerald-500/40 bg-zinc-950/95 text-emerald-200"
              : "border-rose-500/45 bg-zinc-950/95 text-rose-200"
          }`}
        >
          {isSuccess ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          )}
          <span className="line-clamp-3 leading-relaxed">{feedback.text}</span>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="ml-1 rounded p-0.5 text-slate-500 hover:text-slate-900"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </>
  );
}

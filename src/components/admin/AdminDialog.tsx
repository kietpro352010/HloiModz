"use client";

import { AlertTriangle, X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import {
  AdminFeedbackBanner,
  type AdminFeedbackState,
} from "@/components/admin/AdminFeedbackBanner";

export interface AdminDialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  maxWidthClassName?: string;
  disableBackdropClose?: boolean;
  feedback?: AdminFeedbackState | null;
  onDismissFeedback?: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Accessible HTML5 `<dialog>` modal primitive for Admin Studio.
 * Uses native `.showModal()` for top-layer focus trapping, Escape key handling,
 * scroll locking (`dialog:modal`), and focus restoration.
 */
export function AdminDialog({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClassName = "max-w-lg",
  disableBackdropClose = false,
  feedback = null,
  onDismissFeedback,
  children,
  footer,
}: AdminDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const pointerDownOnBackdropRef = useRef(false);

  useEffect(() => {
    pointerDownOnBackdropRef.current = false;
    if (!open) return;

    const dialog = dialogRef.current;
    if (!dialog) return;

    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    if (!dialog.open) {
      try {
        dialog.showModal();
      } catch {
        dialog.setAttribute("open", "");
      }
    }

    return () => {
      if (dialog.open) {
        try {
          dialog.close();
        } catch {
          dialog.removeAttribute("open");
        }
      }
      if (opener && opener.isConnected) {
        opener.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!disableBackdropClose) {
          onClose();
        }
      }}
      onPointerDown={(e) => {
        pointerDownOnBackdropRef.current = e.target === dialogRef.current;
      }}
      onClick={(e) => {
        const startedOnBackdrop = pointerDownOnBackdropRef.current;
        pointerDownOnBackdropRef.current = false;
        if (
          !disableBackdropClose &&
          startedOnBackdrop &&
          e.target === dialogRef.current
        ) {
          onClose();
        }
      }}
      className={`m-auto w-[calc(100%-1.5rem)] ${maxWidthClassName} max-h-[90vh] overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/45 backdrop:backdrop-blur-sm`}
    >
      <div className="flex max-h-[90vh] flex-col">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h3 id={titleId} className="text-base font-bold text-slate-900">
              {title}
            </h3>
            {subtitle && (
              <div className="mt-0.5 text-xs text-slate-500">{subtitle}</div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={disableBackdropClose}
            aria-label="Đóng hộp thoại"
            className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="scroll-panel flex-1 overflow-y-auto px-5 py-4">
          {children}
        </div>

        {feedback && (
          <div className="border-t border-slate-200 bg-slate-50 px-5 py-2.5">
            <AdminFeedbackBanner
              feedback={feedback}
              onDismiss={onDismissFeedback}
              inlineOnly
            />
          </div>
        )}

        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
            {footer}
          </div>
        )}
      </div>
    </dialog>
  );
}

export interface AdminConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "warning" | "primary";
  isPending?: boolean;
  feedback?: AdminFeedbackState | null;
  onDismissFeedback?: () => void;
  children?: ReactNode;
}

export function AdminConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Xác nhận thực hiện",
  cancelLabel = "Hủy bỏ",
  tone = "danger",
  isPending = false,
  feedback = null,
  onDismissFeedback,
  children,
}: AdminConfirmDialogProps) {
  const toneButtonClass =
    tone === "danger"
      ? "bg-rose-600 text-white hover:bg-rose-500"
      : tone === "warning"
        ? "bg-amber-500 text-zinc-950 hover:bg-amber-400"
        : "bg-[var(--accent-solid)] text-white hover:brightness-110";

  return (
    <AdminDialog
      open={open}
      onClose={onClose}
      disableBackdropClose={isPending}
      maxWidthClassName="max-w-md"
      feedback={feedback}
      onDismissFeedback={onDismissFeedback}
      title={
        <span className="inline-flex items-center gap-2">
          <AlertTriangle
            className={`h-4 w-4 shrink-0 ${
              tone === "danger"
                ? "text-rose-400"
                : tone === "warning"
                  ? "text-amber-400"
                  : "text-[var(--accent-text)]"
            }`}
          />
          {title}
        </span>
      }
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isPending}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition disabled:opacity-50 ${toneButtonClass}`}
          >
            {isPending ? "Đang xử lý..." : confirmLabel}
          </button>
        </>
      }
    >
      <div className="space-y-3 text-sm text-slate-600">
        <div>{description}</div>
        {children}
      </div>
    </AdminDialog>
  );
}

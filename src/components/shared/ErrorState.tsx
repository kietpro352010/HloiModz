"use client";

import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import Link from "next/link";

interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  retryLabel?: string;
  showHomeLink?: boolean;
  homeHref?: string;
  homeLabel?: string;
  hardReloadHome?: boolean;
}

export function ErrorState({
  title = "Đã xảy ra sự cố",
  message = "Hệ thống gặp lỗi ngoài ý muốn. Vui lòng thử tải lại trang hoặc quay về trang chủ.",
  onRetry,
  retryLabel = "Thử lại",
  showHomeLink = true,
  homeHref = "/",
  homeLabel = "Về trang chủ",
  hardReloadHome = false,
}: ErrorStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-rose-200 bg-[var(--bg-secondary,#121217)] px-6 py-12 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-200 bg-red-500/10">
        <AlertTriangle className="h-6 w-6 text-red-400" />
      </div>
      <h2 className="text-xl font-bold text-[var(--text-primary,#FAFAFA)]">{title}</h2>
      <p className="mt-2 max-w-md text-sm text-slate-600">{message}</p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-primary,#1447E6)] px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110 active:scale-[0.98]"
          >
            <RotateCcw className="h-4 w-4" />
            <span>{retryLabel}</span>
          </button>
        )}
        {showHomeLink &&
          (hardReloadHome ? (
            <button
              type="button"
              onClick={() =>
                window.location.assign(
                  new URL(homeHref, window.location.origin).href
                )
              }
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-[var(--bg-primary,#09090B)] px-4 py-2 text-sm font-medium text-slate-800 transition hover:border-slate-200"
            >
              <Home className="h-4 w-4" />
              <span>{homeLabel}</span>
            </button>
          ) : (
            <Link
              href={homeHref}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-[var(--bg-primary,#09090B)] px-4 py-2 text-sm font-medium text-slate-800 transition hover:border-slate-200"
            >
              <Home className="h-4 w-4" />
              <span>{homeLabel}</span>
            </Link>
          ))}
      </div>
    </div>
  );
}

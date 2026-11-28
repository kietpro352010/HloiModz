"use client";

import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import Link from "next/link";

interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  showHomeLink?: boolean;
}

export function ErrorState({
  title = "Đã xảy ra sự cố",
  message = "Hệ thống gặp lỗi ngoài ý muốn. Vui lòng thử tải lại trang hoặc quay về trang chủ.",
  onRetry,
  showHomeLink = true,
}: ErrorStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-red-500/25 bg-[#0F0B1A] px-6 py-12 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-red-500/30 bg-red-500/10">
        <AlertTriangle className="h-6 w-6 text-red-400" />
      </div>
      <h2 className="text-xl font-bold text-[#F8FAFC]">{title}</h2>
      <p className="mt-2 max-w-md text-sm text-slate-300">{message}</p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#A855F7] to-[#3B82F6] px-4 py-2 text-sm font-semibold text-white transition hover:opacity-95"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Thử lại</span>
          </button>
        )}
        {showHomeLink && (
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#06060A] px-4 py-2 text-sm font-medium text-slate-200 transition hover:border-white/25"
          >
            <Home className="h-4 w-4" />
            <span>Về trang chủ</span>
          </Link>
        )}
      </div>
    </div>
  );
}

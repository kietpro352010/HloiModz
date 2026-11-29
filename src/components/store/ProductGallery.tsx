"use client";

import { Check, Link2, Package } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";

export interface ProductGalleryProps {
  productName: string;
  gallery: string[];
  slug: string;
}

export function ProductGallery({
  productName,
  gallery,
  slug,
}: ProductGalleryProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const safeIndex =
    gallery.length > 0 ? Math.min(selectedIndex, gallery.length - 1) : 0;
  const activeUrl = gallery[safeIndex] ?? null;

  async function handleCopyLink() {
    try {
      const targetUrl =
        typeof window !== "undefined"
          ? `${window.location.origin}/store/${encodeURIComponent(slug)}`
          : `/store/${encodeURIComponent(slug)}`;
      await navigator.clipboard.writeText(targetUrl);
      setCopiedLink(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  }

  return (
    <div className="space-y-3">
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-white/10 bg-[var(--bg-secondary)]">
        {activeUrl ? (
          <Image
            src={activeUrl}
            alt={`${productName} — ảnh ${safeIndex + 1}`}
            fill
            priority={safeIndex === 0}
            sizes="(max-width: 1024px) 100vw, 50vw"
            className="object-cover"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[radial-gradient(circle_at_top,rgba(168,85,247,0.22),transparent_65%),radial-gradient(circle_at_bottom_right,rgba(59,130,246,0.16),transparent_60%)]">
            <Package
              className="h-14 w-14 text-[var(--accent-primary)]/80"
              aria-hidden="true"
            />
            <span className="text-xs text-slate-400">
              Chưa có ảnh xem trước
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-[11px] text-slate-400 tabular-nums">
          {gallery.length > 0
            ? `Ảnh ${safeIndex + 1} / ${gallery.length}`
            : "Hình ảnh minh họa mặc định"}
        </p>

        <button
          type="button"
          onClick={() => void handleCopyLink()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-[var(--accent-primary)]/50 hover:text-white"
        >
          {copiedLink ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span>Đã sao chép liên kết</span>
            </>
          ) : (
            <>
              <Link2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>Sao chép liên kết</span>
            </>
          )}
        </button>
      </div>

      {gallery.length > 1 && (
        <div
          role="group"
          aria-label="Chọn ảnh xem trước sản phẩm"
          className="grid grid-cols-4 gap-2.5 sm:grid-cols-5"
        >
          {gallery.map((imgUrl, index) => {
            const isActive = index === safeIndex;
            return (
              <button
                key={imgUrl}
                type="button"
                aria-pressed={isActive}
                aria-label={`Xem ảnh ${index + 1} của ${productName}`}
                onClick={() => setSelectedIndex(index)}
                className={`relative aspect-[16/10] overflow-hidden rounded-xl border bg-[var(--bg-secondary)] transition-all ${
                  isActive
                    ? "border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/40"
                    : "border-white/10 opacity-75 hover:border-white/30 hover:opacity-100"
                }`}
              >
                <Image
                  src={imgUrl}
                  alt={`${productName} thumbnail ${index + 1}`}
                  fill
                  sizes="(max-width: 640px) 25vw, 120px"
                  className="object-cover"
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

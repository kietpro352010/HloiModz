"use client";

import { ChevronLeft, ChevronRight, ExternalLink, X } from "lucide-react";
import { useEffect, useId, useRef } from "react";

export interface DeliveryImageLightboxProps {
  images: string[];
  activeIndex: number | null;
  onClose: () => void;
  onSelectIndex: (nextIndex: number) => void;
}

export function DeliveryImageLightbox({
  images,
  activeIndex,
  onClose,
  onSelectIndex,
}: DeliveryImageLightboxProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const isOpen =
    activeIndex !== null && activeIndex >= 0 && activeIndex < images.length;
  const currentUrl = isOpen ? images[activeIndex]! : null;

  useEffect(() => {
    if (!isOpen) return;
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
        // Safe guard for non-browser SSR test environments
      }
    }

    return () => {
      if (dialog.open) {
        try {
          dialog.returnValue = "";
          dialog.close();
        } catch {
          dialog.removeAttribute("open");
        }
      }
      if (opener && opener.isConnected) {
        opener.focus();
      }
    };
  }, [isOpen]);

  // Keyboard navigation (`ArrowLeft` / `ArrowRight`) across multi-image delivery galleries
  useEffect(() => {
    if (!isOpen || images.length <= 1 || activeIndex === null) return;
    const totalCount = images.length;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        onSelectIndex((activeIndex - 1 + totalCount) % totalCount);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        onSelectIndex((activeIndex + 1) % totalCount);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [activeIndex, images.length, isOpen, onSelectIndex]);

  // Fallback light-dismiss for browsers without native `<dialog closedby="any">` support
  useEffect(() => {
    const dialog = dialogRef.current;
    if (
      !dialog ||
      typeof HTMLDialogElement === "undefined" ||
      "closedBy" in HTMLDialogElement.prototype
    ) {
      return;
    }

    const handleBackdropClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) {
        dialog.close();
      }
    };

    dialog.addEventListener("click", handleBackdropClick);
    return () => {
      dialog.removeEventListener("click", handleBackdropClick);
    };
  }, [isOpen]);

  if (!isOpen || !currentUrl) return null;

  const total = images.length;

  return (
    <dialog
      ref={dialogRef}
      aria-modal="true"
      {...({ closedby: "any" } as Record<string, unknown>)}
      aria-labelledby={titleId}
      onClose={() => {
        if (dialogRef.current) {
          dialogRef.current.returnValue = "";
        }
        onClose();
      }}
      className="vault-card m-auto w-[min(94vw,56rem)] rounded-2xl border border-[var(--border-specular,rgba(255,255,255,0.16))] bg-[var(--bg-secondary)] p-0 text-[var(--text-primary)] shadow-2xl overscroll-contain backdrop:bg-slate-900/45 backdrop:backdrop-blur-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <h2 id={titleId} className="text-xs font-bold text-slate-900">
          Ảnh bàn giao ({activeIndex + 1}/{total})
        </h2>
        <div className="flex items-center gap-2">
          <a
            href={currentUrl}
            target="_blank"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
            className="vault-surface inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-medium text-sky-700 hover:border-sky-200 sm:min-h-9"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Mở ảnh gốc</span>
          </a>
          <form method="dialog">
            <button
              type="submit"
              autoFocus
              aria-label="Đóng khung xem ảnh"
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-[var(--bg-primary)] text-slate-800 transition hover:border-slate-200 hover:text-slate-900"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      </div>

      <div className="relative flex max-h-[78vh] min-h-[240px] items-center justify-center bg-slate-900/45 p-3 sm:p-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={currentUrl}
          alt={`Ảnh bàn giao ${activeIndex + 1}`}
          referrerPolicy="no-referrer"
          decoding="async"
          className="max-h-[72vh] max-w-full rounded-lg object-contain"
        />

        {total > 1 && (
          <>
            <button
              type="button"
              aria-label="Ảnh trước"
              onClick={() =>
                onSelectIndex((activeIndex - 1 + total) % total)
              }
              className="absolute top-1/2 left-3 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-slate-900/45 text-slate-900 transition hover:bg-black/90"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Ảnh tiếp theo"
              onClick={() => onSelectIndex((activeIndex + 1) % total)}
              className="absolute top-1/2 right-3 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-slate-900/45 text-slate-900 transition hover:bg-black/90"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}

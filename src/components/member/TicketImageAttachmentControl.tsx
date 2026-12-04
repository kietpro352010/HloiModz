"use client";

import { ExternalLink, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import {
  deleteDraftTicketImageAction,
  uploadTicketImageAction,
} from "@/app/(member)/tickets/upload-action";
import { compressImageForUpload } from "@/lib/utils/image-compression";
import {
  MAX_TICKET_IMAGE_BYTES,
  isTrustedTicketStorageUrl,
} from "@/lib/utils/ticket-image";

export function isTicketAttachmentImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (
    !trimmed.startsWith("https://") &&
    !(
      process.env.NODE_ENV !== "production" &&
      /^http:\/\/(?:127\.0\.0\.1|localhost):54321\//i.test(trimmed)
    )
  ) {
    return false;
  }
  if (
    /\/storage\/v1\/object\/(?:public\/public-media|sign\/private-vault|authenticated\/private-vault)\/tickets\//i.test(
      trimmed
    )
  ) {
    return true;
  }
  return /\.(png|jpe?g|webp|gif)(?:[?#].*)?$/i.test(trimmed);
}

export async function prepareAndUploadTicketImageFile(
  file: File
): Promise<
  | { ok: true; url: string; previewUrl: string }
  | { ok: false; error: string }
> {
  if (file.size <= 0 || file.size > MAX_TICKET_IMAGE_BYTES * 2) {
    return {
      ok: false,
      error: "Ảnh gốc quá lớn (tối đa 10MB trước khi nén).",
    };
  }

  const prepared = await compressImageForUpload(file, {
    maxDimension: 1280,
    quality: 0.78,
  });

  if (prepared.size <= 0 || prepared.size > MAX_TICKET_IMAGE_BYTES) {
    return {
      ok: false,
      error: "Ảnh tải lên sau khi nén phải nhỏ hơn 5MB.",
    };
  }

  const formData = new FormData();
  formData.append("file", prepared);
  const res = await uploadTicketImageAction(formData);
  if (!res.ok) {
    return { ok: false, error: res.error };
  }
  return {
    ok: true,
    url: res.url,
    previewUrl: res.previewUrl,
  };
}

export function TicketAttachmentBubble({ url }: { url: string }) {
  const [imgFailed, setImgFailed] = useState(false);
  const trimmed = url.trim();
  if (!trimmed) return null;
  const isLocalDev =
    process.env.NODE_ENV !== "production" &&
    /^http:\/\/(?:127\.0\.0\.1|localhost):54321\//i.test(trimmed);
  if (!trimmed.startsWith("https://") && !isLocalDev) return null;

  const trustedStorage = isTrustedTicketStorageUrl(trimmed);
  const showImage =
    trustedStorage && isTicketAttachmentImageUrl(trimmed) && !imgFailed;

  return (
    <div className="mt-2.5 space-y-1.5">
      {showImage && (
        <a
          href={trimmed}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
          className="block w-fit max-w-full overflow-hidden rounded-xl border border-white/15 bg-black/40 transition hover:border-cyan-400/50"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={trimmed}
            alt="Ảnh minh họa trong chat hỗ trợ"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="max-h-64 max-w-full rounded-xl object-contain"
          />
        </a>
      )}
      <a
        href={trimmed}
        target="_blank"
        rel="noopener noreferrer nofollow"
        referrerPolicy="no-referrer"
        className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1 text-[11px] text-cyan-300 hover:border-cyan-400/50"
      >
        <ExternalLink className="h-3 w-3" aria-hidden="true" />
        <span>
          {showImage
            ? "Mở ảnh kích thước đầy đủ"
            : trustedStorage
              ? "Xem tệp đính kèm"
              : "Mở link ngoài đính kèm (tab mới)"}
        </span>
      </a>
    </div>
  );
}

export interface TicketImageAttachmentControlProps {
  url: string;
  previewUrl?: string | null;
  onChangeUrl?: (nextUrl: string) => void;
  onChangeAttachment?: (nextUrl: string, nextPreviewUrl?: string | null) => void;
  disabled?: boolean;
  externalUploading?: boolean;
  onUploadingChange?: (uploading: boolean) => void;
  onError?: (message: string | null) => void;
  inputId?: string;
}

export function TicketImageAttachmentControl({
  url,
  previewUrl = null,
  onChangeUrl,
  onChangeAttachment,
  disabled = false,
  externalUploading = false,
  onUploadingChange,
  onError,
  inputId = "ticket-attachment",
}: TicketImageAttachmentControlProps) {
  const emitAttachmentChange = (
    nextUrl: string,
    nextPreviewUrl?: string | null
  ) => {
    onChangeAttachment?.(nextUrl, nextPreviewUrl);
    onChangeUrl?.(nextUrl);
  };
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [internalUploading, setInternalUploading] = useState(false);
  const isUploading = internalUploading || externalUploading;
  const trimmedUrl = url.trim();
  const displayImgSrc = (previewUrl?.trim() || trimmedUrl).trim();
  const canRenderPreview =
    Boolean(displayImgSrc) &&
    isTicketAttachmentImageUrl(displayImgSrc) &&
    isTrustedTicketStorageUrl(displayImgSrc);

  async function cleanupPreviousDraftIfOwned(previousUrl: string) {
    const clean = previousUrl.trim();
    if (!clean) return;
    if (clean.includes("/private-vault/tickets/")) {
      await deleteDraftTicketImageAction(clean).catch(() => undefined);
    }
  }

  async function handleFileUpload(file: File | undefined) {
    if (!file) return;
    onError?.(null);

    setInternalUploading(true);
    onUploadingChange?.(true);
    try {
      const res = await prepareAndUploadTicketImageFile(file);
      if (!res.ok) {
        onError?.(res.error);
        return;
      }
      if (trimmedUrl && trimmedUrl !== res.url) {
        void cleanupPreviousDraftIfOwned(trimmedUrl);
      }
      onChangeUrl?.(res.url);
      onChangeAttachment?.(res.url, res.previewUrl);
    } catch {
      onError?.("Không thể tải ảnh lên lúc này. Vui lòng thử lại.");
    } finally {
      setInternalUploading(false);
      onUploadingChange?.(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  function handleRemoveAttachment() {
    if (trimmedUrl) {
      void cleanupPreviousDraftIfOwned(trimmedUrl);
    }
    emitAttachmentChange("", null);
  }

  return (
    <div className="space-y-2 rounded-xl border border-white/10 bg-[var(--bg-primary)]/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className="text-xs font-medium text-slate-200"
        >
          Hình ảnh đính kèm (tải lên két bảo mật hoặc dán link HTTPS)
        </label>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            disabled={disabled || isUploading}
            aria-label="Chọn ảnh tải lên khung chat hỗ trợ"
            onChange={(e) => void handleFileUpload(e.target.files?.[0])}
            className="hidden"
          />
          <button
            type="button"
            disabled={disabled || isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/15 px-3 py-1.5 text-[11px] font-semibold text-cyan-100 transition hover:bg-cyan-500/25 disabled:opacity-50"
          >
            {isUploading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Đang nén &amp; tải ảnh...</span>
              </>
            ) : (
              <>
                <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tải ảnh lên</span>
              </>
            )}
          </button>
        </div>
      </div>

      <input
        id={inputId}
        type="url"
        maxLength={500}
        disabled={disabled || isUploading}
        value={url}
        onChange={(e) => emitAttachmentChange(e.target.value, null)}
        placeholder="Hoặc dán link ảnh HTTPS (hoặc bấm Ctrl+V dán ảnh màn hình trực tiếp)"
        className="w-full rounded-lg border border-white/10 bg-[var(--bg-primary)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:font-sans placeholder:text-slate-500"
      />

      {trimmedUrl && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[var(--bg-secondary)] p-2">
          {canRenderPreview ? (
            <div className="flex items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={displayImgSrc}
                alt="Xem trước ảnh sắp gửi"
                referrerPolicy="no-referrer"
                className="h-14 w-14 rounded-lg border border-white/10 object-cover"
              />
              <span className="max-w-xs truncate font-mono text-[11px] text-emerald-300">
                Ảnh đã lưu vào két bảo mật, sẵn sàng gửi
              </span>
            </div>
          ) : (
            <span className="max-w-xs truncate font-mono text-[11px] text-slate-300">
              {trimmedUrl}
            </span>
          )}
          <button
            type="button"
            disabled={disabled || isUploading}
            onClick={handleRemoveAttachment}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-rose-200 hover:bg-rose-500/15"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Gỡ ảnh</span>
          </button>
        </div>
      )}
    </div>
  );
}

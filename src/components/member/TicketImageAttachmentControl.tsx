"use client";

import { ExternalLink, ImagePlus, Link2, Loader2, Trash2 } from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";
import {
  deleteDraftTicketImageAction,
  uploadTicketImageAction,
} from "@/app/(member)/tickets/upload-action";
import { compressImageForUpload } from "@/lib/utils/image-compression";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";
import {
  MAX_TICKET_IMAGE_BYTES,
  isTrustedTicketStorageUrl,
} from "@/lib/utils/ticket-image";

export function isTicketAttachmentImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!isSafePublicMediaUrl(trimmed, { allowRootRelative: false })) {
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

export function TicketAttachmentBubble({
  url,
  tone = "default",
}: {
  url: string;
  tone?: "default" | "outgoing";
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (!isSafePublicMediaUrl(trimmed, { allowRootRelative: false })) return null;

  const trustedStorage = isTrustedTicketStorageUrl(trimmed);
  const showImage =
    trustedStorage && isTicketAttachmentImageUrl(trimmed) && !imgFailed;
  const isOutgoing = tone === "outgoing";

  return (
    <div className="mt-2 space-y-1.5">
      {showImage && (
        <a
          href={trimmed}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
          className={`block w-fit max-w-full overflow-hidden rounded-xl border transition ${
            isOutgoing
              ? "border-white/30 bg-black/20 hover:border-white/60"
              : "border-slate-200 bg-slate-900/45 hover:border-sky-200"
          }`}
        >
          <Image
            unoptimized
            src={trimmed}
            alt="Ảnh minh họa trong chat hỗ trợ"
            width={640}
            height={480}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-auto max-h-60 w-auto max-w-full rounded-xl object-contain"
          />
        </a>
      )}
      <a
        href={trimmed}
        target="_blank"
        rel="noopener noreferrer nofollow"
        referrerPolicy="no-referrer"
        className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
          isOutgoing
            ? "border-white/30 bg-white/15 text-white hover:bg-white/25"
            : "border-slate-200 bg-slate-100/80 text-sky-700 hover:border-sky-200"
        }`}
      >
        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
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
  compact?: boolean;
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
  compact = false,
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
  const [showLinkInput, setShowLinkInput] = useState(false);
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
      setShowLinkInput(false);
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

  if (compact) {
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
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
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-[var(--surface-inset)] px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] disabled:opacity-50"
          >
            {isUploading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Đang tải...</span>
              </>
            ) : (
              <>
                <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ảnh</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={disabled || isUploading}
            onClick={() => setShowLinkInput((prev) => !prev)}
            aria-expanded={showLinkInput}
            className={`inline-flex min-h-9 items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
              showLinkInput
                ? "border-[var(--accent-primary)] bg-blue-50 text-[var(--accent-primary)]"
                : "border-slate-200 bg-[var(--surface-inset)] text-slate-600 hover:border-slate-300"
            }`}
          >
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Link</span>
          </button>
        </div>

        {showLinkInput && (
          <input
            id={inputId}
            type="url"
            maxLength={500}
            disabled={disabled || isUploading}
            value={url}
            onChange={(e) => emitAttachmentChange(e.target.value, null)}
            placeholder="Dán link ảnh HTTPS..."
            className="w-full rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-3 py-1.5 font-mono text-[11px] text-[var(--text-primary)] placeholder:font-sans placeholder:text-slate-500 sm:text-xs"
          />
        )}

        {trimmedUrl && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[var(--surface-inset)] px-2.5 py-2">
            {canRenderPreview ? (
              <div className="flex min-w-0 items-center gap-2">
                <Image
                  unoptimized
                  src={displayImgSrc}
                  alt="Xem trước ảnh sắp gửi"
                  width={40}
                  height={40}
                  referrerPolicy="no-referrer"
                  className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 object-cover"
                />
                <span className="truncate text-[11px] font-medium text-emerald-700">
                  Ảnh đã sẵn sàng gửi
                </span>
              </div>
            ) : (
              <span className="max-w-xs truncate font-mono text-[11px] text-slate-600">
                {trimmedUrl}
              </span>
            )}
            <button
              type="button"
              disabled={disabled || isUploading}
              onClick={handleRemoveAttachment}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] text-rose-700 hover:bg-rose-500/15"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Gỡ</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-[var(--surface-inset)] p-2.5 sm:p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className="text-[11px] font-medium text-slate-700 sm:text-xs"
        >
          Ảnh đính kèm (tải lên hoặc dán Ctrl+V)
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
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-primary)] transition hover:bg-blue-100/70 disabled:opacity-50"
          >
            {isUploading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Đang tải ảnh...</span>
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
        placeholder="Hoặc dán link ảnh HTTPS..."
        className="w-full rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 py-1.5 font-mono text-[11px] text-[var(--text-primary)] placeholder:font-sans placeholder:text-slate-500 sm:text-xs"
      />

      {trimmedUrl && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] p-2">
          {canRenderPreview ? (
            <div className="flex items-center gap-2.5">
              <Image
                unoptimized
                src={displayImgSrc}
                alt="Xem trước ảnh sắp gửi"
                width={56}
                height={56}
                referrerPolicy="no-referrer"
                className="h-14 w-14 rounded-lg border border-slate-200 object-cover"
              />
              <span className="max-w-xs truncate font-mono text-[11px] text-emerald-700">
                Ảnh đã lưu vào két bảo mật, sẵn sàng gửi
              </span>
            </div>
          ) : (
            <span className="max-w-xs truncate font-mono text-[11px] text-slate-600">
              {trimmedUrl}
            </span>
          )}
          <button
            type="button"
            disabled={disabled || isUploading}
            onClick={handleRemoveAttachment}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] text-rose-700 hover:bg-rose-500/15"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Gỡ ảnh</span>
          </button>
        </div>
      )}
    </div>
  );
}

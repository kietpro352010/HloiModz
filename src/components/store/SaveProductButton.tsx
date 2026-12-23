"use client";

import { Check, Copy, Heart, Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { TactileCopyIcon } from "@/components/motion/MotionPrimitives";
import { dispatchToast } from "@/components/shared/ToastProvider";
import {
  toggleSavedProduct,
  useSavedProducts,
  type SavedProductItem,
} from "@/lib/store/wishlist";

interface SaveProductButtonProps {
  product: Omit<SavedProductItem, "savedAt">;
  variant?: "icon" | "pill";
}

export function SaveProductButton({
  product,
  variant = "icon",
}: SaveProductButtonProps) {
  const savedItems = useSavedProducts();
  const isSaved = savedItems.some((item) => item.slug === product.slug);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const wasSaved = isSaved;
    toggleSavedProduct(product);
    dispatchToast({
      title: wasSaved
        ? "Đã bỏ lưu khỏi danh sách yêu thích"
        : "Đã lưu sản phẩm yêu thích",
      description: product.name,
      tone: wasSaved ? "info" : "success",
    });
  };

  if (variant === "pill") {
    return (
      <button
        type="button"
        onClick={handleClick}
        aria-pressed={isSaved}
        aria-label={isSaved ? "Bỏ lưu sản phẩm yêu thích" : "Lưu sản phẩm yêu thích"}
        className={`inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition active:scale-[0.97] sm:min-h-9 ${
          isSaved
            ? "border-rose-500/45 bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-500/25"
            : "border-slate-200 bg-[var(--bg-secondary)] text-slate-800 hover:border-slate-200 hover:text-slate-900"
        }`}
      >
        <Heart
          className={`h-3.5 w-3.5 ${isSaved ? "fill-rose-400 text-rose-400" : ""}`}
          aria-hidden="true"
        />
        <span>{isSaved ? "Đã lưu" : "Lưu yêu thích"}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-pressed={isSaved}
      aria-label={
        isSaved ? `Bỏ lưu ${product.name}` : `Lưu ${product.name} vào yêu thích`
      }
      title={isSaved ? "Bỏ khỏi danh sách đã lưu" : "Lưu xem sau"}
      className={`inline-flex h-11 w-11 items-center justify-center rounded-lg border backdrop-blur-sm transition active:scale-[0.97] sm:h-9 sm:w-9 ${
        isSaved
          ? "border-rose-400/50 bg-rose-500/20 text-rose-700 dark:text-rose-300 hover:bg-rose-500/30"
          : "border-slate-200 bg-[var(--bg-primary)]/85 text-slate-600 hover:border-slate-200 hover:text-slate-900"
      }`}
    >
      <Heart
        className={`h-3.5 w-3.5 ${isSaved ? "fill-rose-400 text-rose-400" : ""}`}
        aria-hidden="true"
      />
    </button>
  );
}

interface CopyProductLinkButtonProps {
  productName: string;
}

export function CopyProductLinkButton({
  productName,
}: CopyProductLinkButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = () => {
    if (typeof window === "undefined") return;
    void navigator.clipboard
      ?.writeText(window.location.href)
      .then(() => {
        setCopied(true);
        dispatchToast({
          title: "Đã sao chép liên kết chia sẻ",
          description: productName,
          tone: "success",
        });
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => {});
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`Sao chép liên kết chia sẻ ${productName}`}
      className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 text-xs font-medium text-slate-800 transition hover:border-slate-200 hover:text-slate-900 active:scale-[0.97] sm:min-h-9"
    >
      <TactileCopyIcon
        copied={copied}
        idleIcon={<Share2 className="h-3.5 w-3.5" aria-hidden="true" />}
        copiedIcon={
          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        }
      />
      <span className={copied ? "text-emerald-700" : undefined}>
        {copied ? "Đã chép link" : "Chia sẻ"}
      </span>
    </button>
  );
}

export function CopyAccountCodePill({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = () => {
    if (typeof window === "undefined") return;
    void navigator.clipboard
      ?.writeText(code)
      .then(() => {
        setCopied(true);
        dispatchToast({
          title: `Đã sao chép mã ${code}`,
          tone: "success",
          durationMs: 1800,
        });
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => {});
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      data-testid="pdp-account-code-pill"
      aria-label={`Sao chép mã tài khoản ${code}`}
      className="inline-flex items-center gap-1.5 rounded-full border border-slate-900/20 bg-[#0F172A] px-2.5 py-0.5 font-mono text-xs font-bold tracking-wide text-white transition hover:bg-[#1E293B] active:scale-[0.98] dark:border-blue-400/35 dark:bg-[#1E293B] dark:hover:bg-[#273449]"
    >
      <span>MS: {code}</span>
      {copied ? (
        <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
      ) : (
        <Copy className="h-3 w-3 text-slate-300" aria-hidden="true" />
      )}
    </button>
  );
}
